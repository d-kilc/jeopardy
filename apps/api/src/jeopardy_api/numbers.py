"""Number-aware normalization helpers for answer judging.

Converts spelled-out numbers, year-style pairs, and ordinal words into digit
form so "fourteen ninety-two" matches "1492" and "first" matches "1st". Works
on already-normalized text (lowercase, punctuation stripped).
"""

from __future__ import annotations

import re

_SMALL = {
    "zero": 0,
    "oh": 0,  # year style: "nineteen oh five"
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
}
_TENS = {
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}
_ORDINAL_WORDS = {
    "first": "1st",
    "second": "2nd",
    "third": "3rd",
    "fourth": "4th",
    "fifth": "5th",
    "sixth": "6th",
    "seventh": "7th",
    "eighth": "8th",
    "ninth": "9th",
    "tenth": "10th",
    "eleventh": "11th",
    "twelfth": "12th",
    "thirteenth": "13th",
    "fourteenth": "14th",
    "fifteenth": "15th",
    "sixteenth": "16th",
    "seventeenth": "17th",
    "eighteenth": "18th",
    "nineteenth": "19th",
    "twentieth": "20th",
    "thirtieth": "30th",
    "fortieth": "40th",
    "fiftieth": "50th",
    "sixtieth": "60th",
    "seventieth": "70th",
    "eightieth": "80th",
    "ninetieth": "90th",
    "hundredth": "100th",
}

_NUMBER_WORDS = set(_SMALL) | set(_TENS) | {"hundred", "thousand", "and"}


def _parse_group(words: list[str]) -> int | None:
    """Parse one run of number words into an integer, or None if unparseable.

    Handles standard form ("four hundred ninety two", "two thousand one") and
    year-pair form ("fourteen ninety two" -> 1492, "nineteen oh five" -> 1905).
    """
    words = [w for w in words if w != "and"]
    if not words:
        return None

    # Standard form with multipliers.
    total = 0
    current = 0
    parts: list[int] = []  # simple values, for year-pair detection
    uses_multiplier = False
    for word in words:
        if word == "thousand":
            current = current or 1
            total += current * 1000
            current = 0
            uses_multiplier = True
        elif word == "hundred":
            current = current or 1
            current *= 100
            uses_multiplier = True
        elif word in _TENS:
            current += _TENS[word]
            parts.append(_TENS[word])
        elif word in _SMALL:
            current += _SMALL[word]
            parts.append(_SMALL[word])
        else:
            return None
    total += current

    if uses_multiplier:
        return total

    # No multipliers: decide between additive ("twenty one" -> 21) and
    # year-pair ("fourteen ninety two" -> 1492) readings. Tens followed by a
    # unit combine first (twenty + one -> 21).
    combined: list[int] = []
    for word in words:
        v = _TENS.get(word, _SMALL.get(word))
        if v is None:
            return None
        if combined and combined[-1] in _TENS.values() and 1 <= v <= 9:
            combined[-1] += v
        elif combined and combined[-1] == 0 and 1 <= v <= 9:
            # "oh five" -> 05 -> 5 (year style: "nineteen oh five" -> 1905)
            combined[-1] = v
        else:
            combined.append(v)

    if len(combined) == 1:
        return combined[0]
    if len(combined) == 2 and 10 <= combined[0] <= 99 and 0 <= combined[1] <= 99:
        # Year style: "fourteen" "ninety-two" -> 1492; "nineteen" "oh five" -> 1905.
        return combined[0] * 100 + combined[1]
    return None


def digitize(text: str) -> str:
    """Rewrite spelled numbers and ordinal words in digit form.

    "fourteen ninety two" -> "1492"; "first" -> "1st"; non-number words pass
    through untouched. Input is expected to be normalized text.
    """
    tokens = text.split()
    output: list[str] = []
    group: list[str] = []

    def flush() -> None:
        if not group:
            return
        value = _parse_group(group)
        if value is not None:
            output.append(str(value))
        else:
            output.extend(group)
        group.clear()

    for token in tokens:
        if token in _NUMBER_WORDS:
            group.append(token)
        elif token in _ORDINAL_WORDS:
            flush()
            output.append(_ORDINAL_WORDS[token])
        else:
            flush()
            output.append(token)
    flush()
    return " ".join(output)


_DIGIT_ORDINAL = re.compile(r"^(\d+)(st|nd|rd|th)$")


def strip_ordinal_suffix(text: str) -> str:
    """ "1st" -> "1", so "1st president" also matches "first president"."""
    return " ".join(_DIGIT_ORDINAL.sub(r"\1", token) for token in text.split())
