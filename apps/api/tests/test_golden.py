import pytest

from jeopardy_api.matching import is_correct, score

from .golden_judgments import GOLDEN


@pytest.mark.parametrize(
    ("guess", "answer", "expected"),
    GOLDEN,
    ids=[f"{'ok' if e else 'NO'}:{g[:25]!r}->{a[:25]!r}" for g, a, e in GOLDEN],
)
def test_golden_judgment(guess: str, answer: str, expected: bool) -> None:
    verdict = is_correct(guess, answer)
    assert verdict == expected, (
        f"guess={guess!r} answer={answer!r}: judged {verdict} "
        f"(score {score(guess, answer):.1f}), expected {expected}"
    )
