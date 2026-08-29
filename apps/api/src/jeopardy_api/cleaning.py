"""Clue-text cleanup applied at ingest time.

The dataset is text-only but carries three kinds of noise:

- Literal backslash escapes (``\\"`` and ``\\'``) left over from scraping —
  ~94k clues. Unescaped in every text column.
- Bracketed stage directions like ``[Instrumental music plays.]`` or
  ``[Listen.]`` — the clue depends on audio/video we don't have, so the whole
  clue is dropped (~230 clues).
- Host asides like ``(Alex: Here comes the music.)`` and leading presenter
  intros like ``(Cheryl of the Clue Crew reports from Parris Island.)`` —
  stripped; the clue is dropped if nothing remains.
- Stray mid-word backslashes (``ha\\ve``) — removed.
"""

from __future__ import annotations

import re

# "(Alex: ...)" / "(Sarah: ...)" — a capitalized name followed by a colon.
_HOST_ASIDE = re.compile(r"\(\s*[A-Z][^():]{0,60}:[^()]*\)")
# A leading parenthetical that is a full sentence (ends in punctuation) is a
# presenter/Clue Crew intro, not clue content.
_LEADING_INTRO = re.compile(r"^\(\s*[^)]*[.!?]\s*\)\s*")
# Leading intros without punctuation, recognized by identity markers:
# "(Hi, I'm ...)", "(Sarah of the Clue Crew)", "(Jimmy gives the clue)".
# A short ambiguous tail (~300 clues) is deliberately left alone — e.g.
# "(2 words)" and "(Meaning nonsense)" are real clue content.
_LEADING_PRESENTER = re.compile(
    r"^\(\s*(?:hi\b|hello\b|i'?m\b|[^)]*\bclue crew\b|[^)]*\bhere at\b"
    r"|[^)]*\b(?:gives|delivers|reads|presents)\s+the\s+clue\b)[^)]*\)\s*",
    re.IGNORECASE,
)
_WHITESPACE = re.compile(r"\s+")


def unescape(text: str) -> str:
    """Remove scraping escape artifacts from any text column."""
    return text.replace('\\"', '"').replace("\\'", "'").replace("\\\\", "\\")


def clean_clue_text(text: str) -> str | None:
    """Clean a clue's text; return None if the clue should be dropped."""
    text = unescape(text)
    if "[" in text:
        # Bracketed stage directions mean the clue depends on missing media.
        return None
    text = _HOST_ASIDE.sub(" ", text)
    text = _LEADING_INTRO.sub("", text.strip())
    text = _LEADING_PRESENTER.sub("", text)
    text = text.replace("\\", "")
    text = _WHITESPACE.sub(" ", text).strip()
    return text or None
