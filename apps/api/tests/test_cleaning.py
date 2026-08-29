from jeopardy_api.cleaning import clean_clue_text, unescape


class TestUnescape:
    def test_escaped_quotes(self) -> None:
        assert unescape('\\"Arabian Nights\\"') == '"Arabian Nights"'
        assert unescape("It\\'s a free country") == "It's a free country"

    def test_double_backslash(self) -> None:
        assert unescape("a \\\\ b") == "a \\ b"

    def test_clean_text_untouched(self) -> None:
        assert unescape("plain clue text") == "plain clue text"


class TestCleanClueText:
    def test_plain_clue_kept(self) -> None:
        assert clean_clue_text("He was the 16th U.S. president") == "He was the 16th U.S. president"

    def test_media_clue_dropped(self) -> None:
        assert clean_clue_text("1978 hit movie: [Instrumental theme plays.]") is None
        assert clean_clue_text("This tune [Listen.]") is None

    def test_host_aside_stripped(self) -> None:
        cleaned = clean_clue_text("(Alex: Here comes the music.) Name this song")
        assert cleaned == "Name this song"

    def test_mid_text_aside_stripped(self) -> None:
        cleaned = clean_clue_text("This hull piece (Alex: I'm at the exhibit.) weighs 16 tons")
        assert cleaned == "This hull piece weighs 16 tons"

    def test_aside_only_clue_dropped(self) -> None:
        assert clean_clue_text("(Alex: Here comes the music.)") is None

    def test_escapes_unescaped(self) -> None:
        assert clean_clue_text('\\"River horse\\"') == '"River horse"'

    def test_leading_presenter_intro_stripped(self) -> None:
        cleaned = clean_clue_text(
            "(Cheryl of the Clue Crew reports from Parris Island, SC.) "
            "A lot of Marine vocabulary comes from the Navy"
        )
        assert cleaned == "A lot of Marine vocabulary comes from the Navy"

    def test_unpunctuated_presenter_intro_stripped(self) -> None:
        assert (
            clean_clue_text("(Sarah of the Clue Crew) The equipment here") == "The equipment here"
        )
        assert clean_clue_text("(Hi, I'm Al Franken) In 1996 I spoke") == "In 1996 I spoke"
        assert (
            clean_clue_text("(Jimmy gives the clue) This Mardi Gras cake") == "This Mardi Gras cake"
        )

    def test_short_content_parenthetical_kept(self) -> None:
        assert clean_clue_text('(2 words) "Goal achieved at too great a cost"') is not None
        assert clean_clue_text("(2 words) x") == "(2 words) x"

    def test_stray_backslash_removed(self) -> None:
        assert clean_clue_text("they ha\\ve no syrinx") == "they have no syrinx"

    def test_normal_parenthetical_kept(self) -> None:
        assert (
            clean_clue_text("This state (the largest by area) joined in 1959")
            == "This state (the largest by area) joined in 1959"
        )
