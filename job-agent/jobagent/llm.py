"""Claude calls: score fit, then write the cover letter and emails for good matches."""
from __future__ import annotations

from typing import Literal

import anthropic
from pydantic import BaseModel, Field

from .sources import Job

FALLBACK_BETA = "server-side-fallback-2026-07-01"


class FitScore(BaseModel):
    score: int = Field(description="0-100 fit for this candidate")
    level: Literal["internship", "entry_level", "mid_level", "senior", "unclear"]
    start_date_compatible: bool = Field(
        description="False if the role needs someone to start before the candidate graduates "
                    "(or requires a finished degree now) and offers no later start")
    reasons: list[str] = Field(description="2-4 short reasons for the score")
    hiring_contact_name: str = Field(description="Recruiter/hiring manager named in the posting, else empty")
    hiring_contact_email: str = Field(description="A real person's or HR email given in the posting, else empty")


class Materials(BaseModel):
    cover_letter: str = Field(description="Plain-text cover letter, 180-280 words, no placeholders")
    application_email_subject: str
    application_email_body: str = Field(description="Short email body that accompanies the attached resume")
    follow_up_subject: str
    follow_up_body: str = Field(description="Thank-you / follow-up note sent ~1 week later, 80-130 words")


SCORE_SYSTEM = """You screen job postings for one candidate. Be realistic: an entry-level \
candidate with no CPA cannot do a senior or CPA-required role. Roles that want 0-2 years of \
experience, new-grad / rotational / development programs, and analyst or staff-level roles in \
finance, accounting, FP&A, treasury, credit, banking, audit or financial operations are good fits. \
Sales roles dressed up as "financial advisor" trainee positions with commission-only pay score low. \
Only report a contact email the posting actually contains; never guess one."""

WRITE_SYSTEM = """You write job application materials for the candidate described below. \
Use only facts from the resume: never invent employers, GPAs, certifications, tools or numbers. \
Write in a warm, direct, professional voice, the way a strong graduating senior writes: specific, \
no clichés ("I am writing to express my interest", "passionate", "synergy"), no flattery. \
Mention the graduation date and availability to start after it. Sign with the candidate's name \
and contact details. If a hiring contact name is known, address them by name; else "Hiring Team".
The follow-up thanks them for considering the application, restates one concrete fit point in a \
sentence, and asks politely about next steps. It must not pressure or claim they've talked."""


class Writer:
    def __init__(self, cfg: dict, resume_text: str):
        self.client = anthropic.Anthropic()
        self.model = cfg["agent"].get("model", "claude-opus-5-5")
        c = cfg["candidate"]
        self.profile = (
            f"Name: {c['name']}\nEmail: {c['email']}\nPhone: {c.get('phone','')}\n"
            f"LinkedIn: {c.get('linkedin','')}\nSchool: {c['school']}\nDegree: {c['degree']}\n"
            f"Graduation: {c['graduation']}\nWork authorization: {c.get('work_authorization','')}\n"
            f"Home area: {cfg['search']['location']}\n\nRESUME:\n{resume_text}"
        )

    def _parse(self, system: str, prompt: str, schema, effort: str, max_tokens: int):
        # Candidate profile goes in a cached system block: it's identical on every call.
        resp = self.client.beta.messages.parse(
            model=self.model,
            max_tokens=max_tokens,
            betas=[FALLBACK_BETA],
            fallbacks="default",  # if a safety filter declines, retry on a fallback model
            system=[
                {"type": "text", "text": system},
                {"type": "text", "text": self.profile, "cache_control": {"type": "ephemeral"}},
            ],
            messages=[{"role": "user", "content": prompt}],
            output_config={"effort": effort},
            output_format=schema,
        )
        if resp.stop_reason == "refusal" or resp.parsed_output is None:
            raise RuntimeError(f"no usable output (stop_reason={resp.stop_reason})")
        return resp.parsed_output

    @staticmethod
    def _posting(job: Job) -> str:
        return (f"TITLE: {job.title}\nCOMPANY: {job.company}\nLOCATION: {job.location}\n"
                f"POSTED: {job.posted}\nURL: {job.url}\n\nDESCRIPTION:\n{job.description[:12000]}")

    def score(self, job: Job) -> FitScore:
        return self._parse(SCORE_SYSTEM, "Score this posting for the candidate.\n\n" + self._posting(job),
                           FitScore, effort="low", max_tokens=4000)

    def write(self, job: Job, fit: FitScore) -> Materials:
        prompt = (f"Write the materials for this posting. Hiring contact: "
                  f"{fit.hiring_contact_name or 'unknown'}. Why it fits: {'; '.join(fit.reasons)}\n\n"
                  + self._posting(job))
        return self._parse(WRITE_SYSTEM, prompt, Materials, effort="medium", max_tokens=8000)
