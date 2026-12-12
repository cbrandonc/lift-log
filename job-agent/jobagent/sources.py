"""Job sources. Only official, public APIs: no scraping of LinkedIn/Indeed,
whose terms forbid bots and which ban accounts that use them."""
from __future__ import annotations

import hashlib
import html
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import requests

UA = "job-agent/1.0 (personal job search)"
TIMEOUT = 30


@dataclass
class Job:
    source: str
    title: str
    company: str
    location: str
    url: str
    description: str
    posted: str = ""
    apply_email: str = ""
    extra: dict = field(default_factory=dict)

    @property
    def id(self) -> str:
        key = f"{self.company.lower().strip()}|{self.title.lower().strip()}|{self.location.lower().strip()}"
        return hashlib.sha1(key.encode()).hexdigest()[:16]


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def strip_html(s: str) -> str:
    s = re.sub(r"<(br|/p|/li|/div)[^>]*>", "\n", s or "", flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"[ \t]+", " ", html.unescape(s)).strip()


def find_apply_email(text: str) -> str:
    """An address the posting itself says to apply to (e.g. 'send resume to hr@x.com')."""
    for m in EMAIL_RE.finditer(text or ""):
        window = text[max(0, m.start() - 120): m.start()].lower()
        if any(w in window for w in ("resume", "apply", "application", "cv", "send", "submit", "email")):
            addr = m.group(0).rstrip(".")
            if not addr.lower().startswith(("noreply", "no-reply", "donotreply")):
                return addr
    return ""


def adzuna(cfg: dict) -> list[Job]:
    app_id, app_key = os.getenv("ADZUNA_APP_ID"), os.getenv("ADZUNA_APP_KEY")
    if not (app_id and app_key):
        print("  [adzuna] skipped: ADZUNA_APP_ID / ADZUNA_APP_KEY not set")
        return []
    s = cfg["search"]
    locations = [s["location"], *s.get("extra_locations", [])]
    km = int(s.get("radius_miles", 25) * 1.609)
    jobs: list[Job] = []
    for where in locations:
        for q in s["queries"]:
            params = {
                "app_id": app_id, "app_key": app_key, "what": q, "where": where,
                "distance": km, "max_days_old": s.get("max_age_days", 14),
                "results_per_page": 50, "sort_by": "date", "content-type": "application/json",
            }
            try:
                r = requests.get("https://api.adzuna.com/v1/api/jobs/us/search/1",
                                 params=params, headers={"User-Agent": UA}, timeout=TIMEOUT)
                r.raise_for_status()
            except requests.RequestException as e:
                print(f"  [adzuna] {q!r} in {where}: {e}")
                continue
            for it in r.json().get("results", []):
                desc = strip_html(it.get("description", ""))
                jobs.append(Job(
                    source="adzuna", title=it.get("title", ""),
                    company=(it.get("company") or {}).get("display_name", ""),
                    location=(it.get("location") or {}).get("display_name", ""),
                    url=it.get("redirect_url", ""), description=desc,
                    posted=it.get("created", ""), apply_email=find_apply_email(desc),
                ))
    return jobs


def usajobs(cfg: dict) -> list[Job]:
    key = os.getenv("USAJOBS_API_KEY")
    email = cfg["candidate"]["email"]
    if not key:
        return []
    s = cfg["search"]
    jobs: list[Job] = []
    headers = {"Host": "data.usajobs.gov", "User-Agent": email, "Authorization-Key": key}
    for q in s["queries"][:4]:
        params = {"Keyword": q, "LocationName": s["location"], "Radius": s.get("radius_miles", 25),
                  "DatePosted": s.get("max_age_days", 14), "ResultsPerPage": 50}
        try:
            r = requests.get("https://data.usajobs.gov/api/search", params=params,
                             headers=headers, timeout=TIMEOUT)
            r.raise_for_status()
        except requests.RequestException as e:
            print(f"  [usajobs] {q!r}: {e}")
            continue
        for it in r.json().get("SearchResult", {}).get("SearchResultItems", []):
            d = it.get("MatchedObjectDescriptor", {})
            summary = (d.get("UserArea", {}).get("Details", {}) or {}).get("JobSummary", "")
            jobs.append(Job(
                source="usajobs", title=d.get("PositionTitle", ""),
                company=d.get("OrganizationName", ""),
                location=d.get("PositionLocationDisplay", ""),
                url=d.get("PositionURI", ""), description=strip_html(summary),
                posted=d.get("PublicationStartDate", ""),
            ))
    return jobs


def _near(loc: str, cfg: dict) -> bool:
    s = cfg["search"]
    loc_l = (loc or "").lower()
    if s.get("include_remote") and "remote" in loc_l:
        return True
    for place in [s["location"], *s.get("extra_locations", [])]:
        city = place.split(",")[0].strip().lower()
        if city and city in loc_l:
            return True
    return False


def greenhouse(cfg: dict) -> list[Job]:
    jobs: list[Job] = []
    for slug in cfg["search"].get("greenhouse_boards", []):
        try:
            r = requests.get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs",
                             params={"content": "true"}, headers={"User-Agent": UA}, timeout=TIMEOUT)
            r.raise_for_status()
        except requests.RequestException as e:
            print(f"  [greenhouse:{slug}] {e}")
            continue
        for it in r.json().get("jobs", []):
            loc = (it.get("location") or {}).get("name", "")
            if not _near(loc, cfg):
                continue
            desc = strip_html(html.unescape(it.get("content", "")))
            jobs.append(Job(source="greenhouse", title=it.get("title", ""), company=slug,
                            location=loc, url=it.get("absolute_url", ""), description=desc,
                            posted=it.get("updated_at", ""), apply_email=find_apply_email(desc)))
    return jobs


def lever(cfg: dict) -> list[Job]:
    jobs: list[Job] = []
    for slug in cfg["search"].get("lever_boards", []):
        try:
            r = requests.get(f"https://api.lever.co/v0/postings/{slug}", params={"mode": "json"},
                             headers={"User-Agent": UA}, timeout=TIMEOUT)
            r.raise_for_status()
        except requests.RequestException as e:
            print(f"  [lever:{slug}] {e}")
            continue
        for it in r.json():
            loc = (it.get("categories") or {}).get("location", "")
            if not _near(loc, cfg):
                continue
            desc = it.get("descriptionPlain", "") + "\n" + "\n".join(
                strip_html(l.get("content", "")) for l in it.get("lists", []))
            posted = ""
            if it.get("createdAt"):
                posted = datetime.fromtimestamp(it["createdAt"] / 1000, timezone.utc).isoformat()
            jobs.append(Job(source="lever", title=it.get("text", ""), company=slug, location=loc,
                            url=it.get("hostedUrl", ""), description=desc, posted=posted,
                            apply_email=find_apply_email(desc)))
    return jobs


def _too_old(posted: str, max_days: int) -> bool:
    if not posted:
        return False
    try:
        dt = datetime.fromisoformat(posted.replace("Z", "+00:00"))
    except ValueError:
        return False
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt < datetime.now(timezone.utc) - timedelta(days=max_days)


def collect(cfg: dict) -> list[Job]:
    s = cfg["search"]
    raw = adzuna(cfg) + usajobs(cfg) + greenhouse(cfg) + lever(cfg)
    banned = [w.lower() for w in s.get("exclude_title_words", [])]
    seen: dict[str, Job] = {}
    for j in raw:
        t = f" {j.title.lower()} "
        if not j.title or any(w in t for w in banned):
            continue
        if _too_old(j.posted, s.get("max_age_days", 14)):
            continue
        seen.setdefault(j.id, j)
    return list(seen.values())
