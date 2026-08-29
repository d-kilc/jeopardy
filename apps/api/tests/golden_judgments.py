"""The golden judging test set.

The contract for the answer judge: every entry is (guess, canonical_answer,
should_be_correct). Grow this file every time a real judgment surprises
someone — that's the tuning loop. Threshold or rule changes MUST keep every
entry green; if one has to flip, that's a product decision, not a refactor.
"""

GOLDEN: list[tuple[str, str, bool]] = [
    # --- exact and near-exact ---
    ("Abraham Lincoln", "Abraham Lincoln", True),
    ("abraham lincoln", "Abraham Lincoln", True),
    ("  Abraham   Lincoln  ", "Abraham Lincoln", True),
    # --- question framing ---
    ("What is a dog?", "a dog", True),
    ("Who is Abraham Lincoln?", "Abraham Lincoln", True),
    ("what was the Titanic", "the Titanic", True),
    ("where is Paris", "Paris", True),
    # --- articles ---
    ("Great Gatsby", "The Great Gatsby", True),
    ("the mole", "a mole", True),
    # --- typos ---
    ("Abraham Lincon", "Abraham Lincoln", True),
    ("Missisippi", "Mississippi", True),
    ("Beyonce", "Beyoncé", True),
    # --- word order ---
    ("Lincoln, Abraham", "Abraham Lincoln", True),
    # --- partial answers ---
    ("Lincoln", "Abraham Lincoln", True),
    ("Shakespeare", "(William) Shakespeare", True),
    ("great wall", "The Great Wall of China", True),
    ("of", "The Wizard of Oz", False),
    ("wall", "The Great Wall of China", False),
    # --- dataset variant conventions ---
    ("william shakespeare", "(William) Shakespeare", True),
    ("holland", "Holland (or the Netherlands)", True),
    ("netherlands", "Holland (or the Netherlands)", True),
    ("automobile", "a car/automobile", True),
    # --- punctuation and symbols ---
    ("O'Brien", "O'Brien", True),
    ("simon and garfunkel", "Simon & Garfunkel", True),
    ("mother in law", "mother-in-law", True),
    # --- wrong answers stay wrong ---
    ("George Washington", "Abraham Lincoln", False),
    ("Paris", "London", False),
    ("Austria", "Australia", False),
    ("Australia", "Austria", False),
    ("Iran", "Iraq", False),
    ("", "Abraham Lincoln", False),
    ("   ", "Abraham Lincoln", False),
    # --- numbers: spelled vs digits ---
    ("fourteen ninety-two", "1492", True),
    ("1492", "fourteen ninety-two", True),
    ("seventeen seventy six", "1776", True),
    ("nineteen oh five", "1905", True),
    ("two thousand one", "2001", True),
    ("four hundred ninety two", "492", True),
    ("twenty one", "21", True),
    ("seven", "7", True),
    ("1,492", "1492", True),
    ("1493", "1492", False),
    ("fourteen ninety three", "1492", False),
    # --- ordinals ---
    ("first", "1st", True),
    ("1st", "first", True),
    ("twelfth", "12th", True),
    ("the fifth amendment", "the 5th Amendment", True),
    ("second", "third", False),
    # --- initialisms ---
    ("FDR", "Franklin D. Roosevelt", True),
    ("F.D.R.", "Franklin D. Roosevelt", True),
    ("JFK", "John F. Kennedy", True),
    ("US", "the United States", True),
    ("FBI", "the CIA", False),
    ("LBJ", "John F. Kennedy", False),
    # --- question framing is optional, not required (default behavior) ---
    ("the krebs cycle", "the Krebs Cycle", True),
    ("what is the krebs cycle", "the Krebs Cycle", True),
]
