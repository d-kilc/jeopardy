"""Answer normalization and fuzzy matching.

Jeopardy answers should not require exact text matches. A guess is judged by:

1. Normalizing both the guess and the accepted answer(s): lowercase, strip
   diacritics and punctuation, drop the "what is / who are" question framing,
   drop leading articles, and collapse whitespace.
2. Expanding the canonical answer into acceptable variants (the dataset uses
   parentheses for optional parts, e.g. "(William) Shakespeare", and slashes
   or "or" for alternates).
3. Scoring the guess against each variant with token-based similarity
   (RapidFuzz) and accepting anything at or above the threshold.
"""

from __future__ import annotations

import re
import unicodedata

from rapidfuzz import fuzz

# "What is …", "Who are …", etc. — contestants may phrase their response as a
# question; we strip that framing before comparing.
_QUESTION_FRAMING = re.compile(
    r"^(what|who|where|when|why|how)\s*(is|are|was|were)?\s+", re.IGNORECASE
)
_LEADING_ARTICLE = re.compile(r"^(the|an|a)\s+", re.IGNORECASE)
_PUNCTUATION = re.compile(r"[^\w\s]")
_WHITESPACE = re.compile(r"\s+")

# Similarity threshold (0-100). Tuned to forgive typos and word-order
# differences without accepting genuinely different answers (e.g. "Austria"
# for "Australia" scores 87.5 and must stay below this).
DEFAULT_THRESHOLD = 90.0


def normalize(text: str) -> str:
    """Normalize free-text input for comparison."""
    # Strip diacritics: "Beyoncé" -> "Beyonce"
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().strip()
    text = _QUESTION_FRAMING.sub("", text)
    text = text.replace("&", " and ")
    text = _PUNCTUATION.sub(" ", text)
    text = _WHITESPACE.sub(" ", text).strip()
    text = _LEADING_ARTICLE.sub("", text)
    return text


def acceptable_answers(canonical: str) -> list[str]:
    """Expand a canonical answer into its acceptable variants.

    Handles the conventions used in the clue dataset:
    - Optional parts in parentheses: "(William) Shakespeare" is acceptable
      as both "Shakespeare" and "William Shakespeare".
    - Alternates: "Holland (or the Netherlands)", "car/automobile".
    """
    variants: set[str] = set()

    paren = re.search(r"\(([^)]*)\)", canonical)
    without_parens = re.sub(r"\([^)]*\)", " ", canonical)
    variants.add(without_parens)

    if paren:
        inner = paren.group(1).strip()
        # "(or X)" / "(X accepted)" introduce an alternate answer;
        # otherwise the parenthetical is an optional prefix/suffix.
        alternate = re.sub(r"^(or|also)\s+|\s+(accepted|acceptable)$", "", inner, flags=re.I)
        if alternate != inner:
            variants.add(alternate)
        else:
            variants.add(re.sub(r"\(([^)]*)\)", r"\1", canonical))

    expanded: set[str] = set()
    for variant in variants:
        for piece in variant.split("/"):
            normalized = normalize(piece)
            if normalized:
                expanded.add(normalized)
    return sorted(expanded) or [normalize(canonical)]


def _subset_score(guess: str, variant: str) -> float:
    """Credit partial answers whose every token appears in the full answer.

    Jeopardy! accepts "Lincoln" for "Abraham Lincoln". We accept a token
    subset when it includes the answer's final token (the surname/head noun in
    most answers) or covers at least half the answer's tokens — so a stray
    "of" can never match "Wizard of Oz".
    """
    guess_tokens = guess.split()
    variant_tokens = variant.split()
    if not guess_tokens or not set(guess_tokens) <= set(variant_tokens):
        return 0.0
    if variant_tokens[-1] in guess_tokens:
        return 100.0
    coverage = len(set(guess_tokens)) / len(set(variant_tokens))
    return 100.0 if coverage >= 0.5 else 0.0


def score(guess: str, canonical: str) -> float:
    """Best similarity score (0-100) of the guess against any acceptable variant."""
    normalized_guess = normalize(guess)
    if not normalized_guess:
        return 0.0
    best = 0.0
    for variant in acceptable_answers(canonical):
        if normalized_guess == variant:
            return 100.0
        best = max(
            best,
            # ratio forgives typos ("Lincon"); token_sort_ratio forgives word
            # order ("Lincoln, Abraham"); the subset rule accepts partial
            # answers ("Lincoln"). Each guard is strict on its own axis, so
            # taking the max stays safe against near-misses like "Austria"
            # for "Australia" (87.5 on every measure).
            fuzz.ratio(normalized_guess, variant),
            fuzz.token_sort_ratio(normalized_guess, variant),
            _subset_score(normalized_guess, variant),
        )
    return best


def is_correct(guess: str, canonical: str, threshold: float = DEFAULT_THRESHOLD) -> bool:
    """Judge a guess against the canonical answer."""
    return score(guess, canonical) >= threshold
