# Job agent

Runs once a day. It finds entry-level finance and accounting jobs near you, has Claude
score each one against your resume, writes a tailored cover letter for the good ones,
applies by email where the posting asks for an emailed resume, and sends one polite
thank-you / follow-up note a week later to a real contact.

## What it does each run
1. **Find jobs** from official APIs only: Adzuna (any US city + radius), USAJobs (federal),
   and the public Greenhouse / Lever job boards of companies you list. It does **not** scrape
   LinkedIn or Indeed: their terms forbid it and they ban accounts that do.
2. **Screen**: drops senior and manager titles, postings older than 14 days, and jobs it has already seen.
   Claude scores the rest from 0 to 100 for fit with a May 2027 Financial Management / Accounting grad,
   and skips roles that need someone to start before you graduate.
3. **Apply**, best match first, up to `max_applications_per_day`:
   - The posting says "email your resume to …": it emails your resume PDF and a tailored cover letter.
   - Any online form (Workday, iCIMS, Taleo, …): it saves a ready-to-paste cover letter and puts the
     link in your daily digest. Those forms have CAPTCHAs and custom questions, and bots break their
     terms, so the final click is yours. Each one takes about 2 minutes with the letter already written.
4. **Follow up** once, `follow_up_after_days` after applying, only to an address from the posting
   or one you gave with `mark-applied`. It never guesses a hiring manager's email.
5. **Digest**: emails you a summary.

## Setup (about 20 minutes)
```bash
cd job-agent
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp config.example.yaml config.yaml    # your city, radius, school; edit the search queries
cp .env.example .env                  # keys (see the links in the file)
cp ~/path/to/your/resume.pdf resume.pdf
python -m jobagent run                # mode: dry_run → writes everything to out/, sends nothing
```
Read what's in `out/`. When the letters look right, set `mode: draft` (emails go to your Gmail
Drafts for you to send). Move to `mode: send` once you trust it.

Keys: [Anthropic API](https://console.anthropic.com) (or `ant auth login` on your own machine),
[Adzuna](https://developer.adzuna.com/) (free), [USAJobs](https://developer.usajobs.gov/apirequest/) (free, optional),
and a Gmail [App Password](https://myaccount.google.com/apppasswords) (needs 2-Step Verification).

## After you apply on a website
```bash
python -m jobagent mark-applied <ID from the digest> --contact recruiter@company.com --name "Jane Doe"
python -m jobagent list --status queued_manual
```

## Run it daily
- **GitHub Actions (no computer needed):** use a **private** repo. This one is public, and your resume,
  cover letters and the companies you applied to shouldn't be. Copy `github-actions-daily.yml` to
  `.github/workflows/` there and add the secrets listed at the top of the file.
- **Your own computer:** `crontab -e` →
  `17 8 * * 1-5 cd /path/to/job-agent && .venv/bin/python -m jobagent run >> agent.log 2>&1`

## Cost
With the default model (Claude Opus 5.5), a typical day of 50–100 new postings and 5–10 letters
costs roughly $1–3 in Claude usage. Scoring runs at low effort and your resume is prompt-cached.
To cut that by about half, set `model: claude-sonnet-5-5` in config.yaml. After the first week
there are far fewer new postings each day, so it gets cheaper. Adzuna, USAJobs and Gmail are free.

## Privacy
`config.yaml`, `.env`, `resume.*`, `data/` and `out/` are gitignored, so they are never committed.
