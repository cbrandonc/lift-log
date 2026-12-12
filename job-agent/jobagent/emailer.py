"""Gmail delivery in three modes: dry_run (write .eml files), draft (Gmail Drafts), send."""
from __future__ import annotations

import imaplib
import os
import re
import smtplib
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "out"


class Mailer:
    def __init__(self, mode: str, from_name: str, reply_to: str):
        if mode not in ("dry_run", "draft", "send"):
            raise ValueError(f"agent.mode must be dry_run, draft or send, not {mode!r}")
        self.mode = mode
        self.user = os.getenv("GMAIL_ADDRESS", "")
        self.password = os.getenv("GMAIL_APP_PASSWORD", "")
        self.from_name = from_name
        self.reply_to = reply_to
        if mode != "dry_run" and not (self.user and self.password):
            raise SystemExit("GMAIL_ADDRESS and GMAIL_APP_PASSWORD are required for draft/send mode")

    def build(self, to: str, subject: str, body: str, attachments: list[Path] = ()) -> EmailMessage:
        msg = EmailMessage()
        msg["From"] = f"{self.from_name} <{self.user or self.reply_to}>"
        msg["To"] = to
        msg["Reply-To"] = self.reply_to
        msg["Subject"] = subject
        msg["Date"] = formatdate(localtime=True)
        msg["Message-ID"] = make_msgid()
        msg.set_content(body)
        for p in attachments:
            if p and Path(p).exists():
                data = Path(p).read_bytes()
                subtype = "pdf" if str(p).lower().endswith(".pdf") else "octet-stream"
                msg.add_attachment(data, maintype="application", subtype=subtype, filename=Path(p).name)
        return msg

    def deliver(self, msg: EmailMessage) -> str:
        """Returns what happened, for the log."""
        if self.mode == "dry_run":
            OUT.mkdir(exist_ok=True)
            name = re.sub(r"[^\w.-]+", "_", f"{msg['To']}_{msg['Subject']}")[:120]
            path = OUT / f"{int(time.time())}_{name}.eml"
            path.write_bytes(bytes(msg))
            return f"dry_run -> {path.name}"
        if self.mode == "draft":
            with imaplib.IMAP4_SSL("imap.gmail.com") as imap:
                imap.login(self.user, self.password)
                imap.append('"[Gmail]/Drafts"', r"(\Draft)",
                            imaplib.Time2Internaldate(time.time()), bytes(msg))
            return "saved to Gmail Drafts"
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as s:
            s.login(self.user, self.password)
            s.send_message(msg)
        time.sleep(20)  # pace sends; bursts look like spam to receiving servers
        return "sent"

    def send_to_self(self, subject: str, body: str) -> str:
        """The daily digest always goes straight to you (never to Drafts)."""
        msg = self.build(self.reply_to, subject, body)
        if self.mode == "dry_run":
            return self.deliver(msg)
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as s:
            s.login(self.user, self.password)
            s.send_message(msg)
        return "sent"
