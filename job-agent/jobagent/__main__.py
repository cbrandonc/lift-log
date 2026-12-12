"""Daily job agent.

  python -m jobagent run                    # the daily job (what the scheduler calls)
  python -m jobagent list [--status S]      # see what's tracked
  python -m jobagent mark-applied ID [--contact hr@co.com] [--name "Jane Doe"]
                                            # you applied by hand: schedule the follow-up
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from datetime import date
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                if v.strip():
                    os.environ.setdefault(k.strip(), v.strip())


def load_config() -> dict:
    p = ROOT / "config.yaml"
    if not p.exists():
        sys.exit("config.yaml not found: copy config.example.yaml to config.yaml and fill it in")
    return yaml.safe_load(p.read_text())


def resume_text(cfg: dict) -> str:
    c = cfg["candidate"]
    if c.get("resume_text") and (ROOT / c["resume_text"]).exists():
        return (ROOT / c["resume_text"]).read_text()
    pdf = ROOT / c.get("resume_pdf", "resume.pdf")
    if not pdf.exists():
        sys.exit(f"Resume not found at {pdf}")
    from pypdf import PdfReader
    text = "\n".join(page.extract_text() or "" for page in PdfReader(pdf).pages).strip()
    if len(text) < 200:
        sys.exit("Couldn't read text from resume.pdf (scanned image?). Save a resume.txt and set resume_text.")
    return text


def slug(s: str) -> str:
    return re.sub(r"[^\w]+", "_", s).strip("_")[:60]


def cmd_run(cfg: dict) -> None:
    from .emailer import Mailer
    from .llm import Writer
    from .sources import collect
    from .tracker import Tracker, now

    a, c = cfg["agent"], cfg["candidate"]
    mode = a.get("mode", "dry_run")
    tracker, mailer = Tracker(), Mailer(mode, c["name"], c["email"])
    writer = Writer(cfg, resume_text(cfg))
    resume_pdf = ROOT / c.get("resume_pdf", "resume.pdf")
    day_dir = ROOT / "out" / date.today().isoformat()
    report = {"applied": [], "manual": [], "follow_ups": [], "errors": []}

    print(f"Mode: {mode}\nCollecting jobs...")
    jobs = [j for j in collect(cfg) if not tracker.known(j.id)]
    print(f"{len(jobs)} new postings")

    scored = []
    for j in jobs:
        tracker.add(j)
        try:
            fit = writer.score(j)
        except Exception as e:  # keep going: one bad posting shouldn't stop the run
            tracker.update(j.id, status="error", note=f"score: {e}")
            report["errors"].append(f"{j.title} @ {j.company}: {e}")
            continue
        ok = (fit.score >= a.get("min_fit_score", 65) and fit.start_date_compatible
              and fit.level in ("entry_level", "internship", "unclear"))
        tracker.update(j.id, score=fit.score, fit_json=fit.model_dump(),
                       contact_name=fit.hiring_contact_name,
                       contact_email=fit.hiring_contact_email or j.apply_email,
                       status="seen" if ok else "skipped")
        print(f"  {fit.score:3d} {'✓' if ok else '·'} {j.title} @ {j.company} ({j.location})")
        if ok:
            scored.append((fit.score, j, fit))

    cap = a.get("max_applications_per_day", 10)
    for _, j, fit in sorted(scored, key=lambda x: -x[0]):
        if tracker.applied_today() >= cap:
            break
        try:
            m = writer.write(j, fit)
        except Exception as e:
            tracker.update(j.id, status="error", note=f"write: {e}")
            report["errors"].append(f"{j.title} @ {j.company}: {e}")
            continue
        day_dir.mkdir(parents=True, exist_ok=True)
        (day_dir / f"{slug(j.company)}__{slug(j.title)}.txt").write_text(
            f"{j.title} — {j.company} ({j.location})\nApply: {j.url}\nFit {fit.score}: "
            f"{'; '.join(fit.reasons)}\nTracker ID: {j.id}\n\n--- COVER LETTER ---\n{m.cover_letter}\n")
        common = dict(cover_letter=m.cover_letter, follow_up_subject=m.follow_up_subject,
                      follow_up_body=m.follow_up_body)

        if j.apply_email:
            # The posting says "email your resume to ...": that we can do for you.
            body = f"{m.application_email_body}\n\n{m.cover_letter}"
            msg = mailer.build(j.apply_email, m.application_email_subject, body, [resume_pdf])
            try:
                result = mailer.deliver(msg)
            except Exception as e:
                tracker.update(j.id, status="error", note=f"email: {e}")
                report["errors"].append(f"{j.title} @ {j.company}: email failed: {e}")
                continue
            # dry_run sends nothing, so nothing counts as applied. In draft mode the
            # email sits in your Drafts and is counted as applied once drafted.
            applied = mode in ("send", "draft")
            tracker.update(j.id, status="applied" if applied else "queued_manual", apply_method="email",
                           contact_email=j.apply_email, applied_at=now() if applied else None,
                           note=result, **common)
            report["applied"].append(f"[{fit.score}] {j.title} @ {j.company} → {j.apply_email} ({result})")
        else:
            # Online application form (Workday, iCIMS, Taleo...): those need you, and
            # automating them breaks their terms and trips CAPTCHAs. You get a ready packet.
            tracker.update(j.id, status="queued_manual", apply_method="manual", **common)
            report["manual"].append(f"[{fit.score}] {j.title} @ {j.company} ({j.location})\n"
                                    f"      {j.url}\n      ID {j.id}")

    for row in tracker.due_follow_ups(a.get("follow_up_after_days", 7)):
        msg = mailer.build(row["contact_email"], row["follow_up_subject"], row["follow_up_body"])
        try:
            result = mailer.deliver(msg)
        except Exception as e:
            report["errors"].append(f"follow-up {row['company']}: {e}")
            continue
        if mode in ("send", "draft"):
            tracker.update(row["id"], followed_up_at=now())
        report["follow_ups"].append(f"{row['title']} @ {row['company']} → {row['contact_email']} ({result})")

    digest = render_digest(report, mode, day_dir)
    print("\n" + digest)
    if a.get("daily_digest", True):
        try:
            mailer.send_to_self(f"Job agent: {len(report['applied'])} applied, "
                                f"{len(report['manual'])} ready for you ({date.today():%b %d})", digest)
        except Exception as e:
            print(f"Digest email failed: {e}")


def render_digest(r: dict, mode: str, day_dir: Path) -> str:
    out = [f"Daily job run ({mode})", ""]
    sections = [("Applied by email", "applied"), ("Ready for you to apply (cover letter written)", "manual"),
                ("Follow-ups", "follow_ups"), ("Errors", "errors")]
    for title, k in sections:
        out.append(f"{title}: {len(r[k])}")
        out += [f"  • {x}" for x in r[k]]
        out.append("")
    out.append(f"Cover letters: {day_dir}")
    out.append("After applying by hand, run:  python -m jobagent mark-applied <ID> --contact <email>")
    out.append("so the agent sends a follow-up a week later.")
    return "\n".join(out)


def main() -> None:
    load_env()
    p = argparse.ArgumentParser(prog="jobagent")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("run")
    ls = sub.add_parser("list")
    ls.add_argument("--status")
    ma = sub.add_parser("mark-applied")
    ma.add_argument("id")
    ma.add_argument("--contact", default="")
    ma.add_argument("--name", default="")
    args = p.parse_args()

    if args.cmd in (None, "run"):
        cmd_run(load_config())
        return

    from .tracker import Tracker, now
    t = Tracker()
    if args.cmd == "list":
        rows = t.rows("status=?", (args.status,)) if args.status else t.rows()
        for r in rows:
            print(f"{r['id']}  {r['status']:<13} {r['score'] or '':>3}  {r['title']} @ {r['company']}"
                  f"  {r['contact_email'] or ''}")
    elif args.cmd == "mark-applied":
        row = t.get(args.id)
        if not row:
            sys.exit(f"No job with ID {args.id}")
        fields = {"status": "applied", "applied_at": now()}
        if args.contact:
            fields["contact_email"] = args.contact
        if args.name:
            fields["contact_name"] = args.name
        t.update(args.id, **fields)
        who = args.contact or row["contact_email"]
        print(f"Marked applied: {row['title']} @ {row['company']}."
              + (f" Follow-up to {who} is scheduled." if who else
                 " No contact email, so no follow-up will be sent (add one with --contact)."))


if __name__ == "__main__":
    main()
