from jeopardy_api.matching import acceptable_answers, is_correct, normalize


class TestNormalize:
    def test_lowercases_and_strips(self) -> None:
        assert normalize("  Abraham Lincoln  ") == "abraham lincoln"

    def test_strips_question_framing(self) -> None:
        assert normalize("What is a dog?") == "dog"
        assert normalize("Who are the Beatles") == "beatles"
        assert normalize("WHAT IS photosynthesis") == "photosynthesis"

    def test_strips_leading_articles(self) -> None:
        assert normalize("The Great Gatsby") == "great gatsby"
        assert normalize("a mole") == "mole"
        assert normalize("an apple") == "apple"

    def test_strips_punctuation_and_diacritics(self) -> None:
        assert normalize("Beyoncé!") == "beyonce"
        assert normalize("O'Brien") == "o brien"
        assert normalize("mother-in-law") == "mother in law"

    def test_ampersand(self) -> None:
        assert normalize("Simon & Garfunkel") == "simon and garfunkel"

    def test_does_not_strip_articles_mid_answer(self) -> None:
        assert normalize("Gone with the Wind") == "gone with the wind"


class TestAcceptableAnswers:
    def test_optional_first_name(self) -> None:
        variants = acceptable_answers("(William) Shakespeare")
        assert "shakespeare" in variants
        assert "william shakespeare" in variants

    def test_or_alternate(self) -> None:
        variants = acceptable_answers("Holland (or the Netherlands)")
        assert "holland" in variants
        assert "netherlands" in variants

    def test_slash_alternates(self) -> None:
        variants = acceptable_answers("a car/automobile")
        assert "car" in variants
        assert "automobile" in variants

    def test_plain_answer(self) -> None:
        assert acceptable_answers("Paris") == ["paris"]


class TestIsCorrect:
    def test_exact_match(self) -> None:
        assert is_correct("Abraham Lincoln", "Abraham Lincoln")

    def test_question_framing_accepted(self) -> None:
        assert is_correct("Who is Abraham Lincoln?", "Abraham Lincoln")
        assert is_correct("what is the krebs cycle", "the Krebs Cycle")

    def test_minor_typo_accepted(self) -> None:
        assert is_correct("Abraham Lincon", "Abraham Lincoln")
        assert is_correct("Missisippi", "Mississippi")

    def test_last_name_only_accepted_when_optional(self) -> None:
        assert is_correct("Shakespeare", "(William) Shakespeare")

    def test_partial_answer_with_head_token_accepted(self) -> None:
        assert is_correct("Lincoln", "Abraham Lincoln")
        assert is_correct("great wall", "The Great Wall of China")

    def test_trivial_token_subset_rejected(self) -> None:
        assert not is_correct("of", "The Wizard of Oz")
        assert not is_correct("wall", "The Great Wall of China")

    def test_word_order_forgiven(self) -> None:
        assert is_correct("Lincoln, Abraham", "Abraham Lincoln")

    def test_wrong_answer_rejected(self) -> None:
        assert not is_correct("George Washington", "Abraham Lincoln")
        assert not is_correct("Paris", "London")

    def test_close_but_different_entity_rejected(self) -> None:
        assert not is_correct("Austria", "Australia")

    def test_empty_guess_rejected(self) -> None:
        assert not is_correct("", "Abraham Lincoln")
        assert not is_correct("   ", "Abraham Lincoln")

    def test_article_differences_forgiven(self) -> None:
        assert is_correct("Great Gatsby", "The Great Gatsby")
        assert is_correct("the mole", "a mole")
