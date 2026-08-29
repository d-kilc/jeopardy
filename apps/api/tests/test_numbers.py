from jeopardy_api.numbers import digitize, strip_ordinal_suffix


class TestDigitize:
    def test_year_pair(self) -> None:
        assert digitize("fourteen ninety two") == "1492"
        assert digitize("seventeen seventy six") == "1776"
        assert digitize("nineteen oh five") == "1905"

    def test_multipliers(self) -> None:
        assert digitize("two thousand one") == "2001"
        assert digitize("four hundred ninety two") == "492"
        assert digitize("one hundred") == "100"

    def test_simple(self) -> None:
        assert digitize("seven") == "7"
        assert digitize("twenty one") == "21"
        assert digitize("ninety") == "90"

    def test_ordinal_words(self) -> None:
        assert digitize("first") == "1st"
        assert digitize("twelfth") == "12th"
        assert digitize("fifth amendment") == "5th amendment"

    def test_mixed_text_passes_through(self) -> None:
        assert digitize("war of eighteen twelve") == "war of 1812"
        assert digitize("abraham lincoln") == "abraham lincoln"

    def test_unparseable_group_left_alone(self) -> None:
        # "one two three" is a digit sequence, not a number phrase we parse.
        assert digitize("one two three") == "one two three"


class TestStripOrdinalSuffix:
    def test_strips(self) -> None:
        assert strip_ordinal_suffix("1st president") == "1 president"
        assert strip_ordinal_suffix("22nd") == "22"

    def test_leaves_plain_text(self) -> None:
        assert strip_ordinal_suffix("first president") == "first president"
