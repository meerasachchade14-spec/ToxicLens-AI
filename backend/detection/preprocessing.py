"""Reusable NLP preprocessing pipeline for ToxicLens AI.

Prepares raw user text and OCR-extracted text for downstream cyberbullying and
toxicity detection while keeping the original text intact for display/storage
and preserving offensive, contextual, negation, emoji, and Hinglish signals.
"""

from dataclasses import asdict, dataclass
import html
import re
import unicodedata
from typing import Optional

SUPPORTED_LANGUAGES = ("English", "Hindi", "Hinglish")

URL_PLACEHOLDER = "<url>"
MENTION_PLACEHOLDER = "<user>"

# Invisible formatting and zero-width characters commonly used to evade filters.
_ZERO_WIDTH_RE = re.compile(
    r"[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\xad]"
)
# Strip ZWJ (\u200d) only when placed between word characters to break tokens
# (e.g. "i\u200ddiot"), while leaving ZWJ emoji sequences intact.
_WORD_ZWJ_RE = re.compile(
    r"(?<=[A-Za-z0-9_\u0900-\u097F])\u200d(?=[A-Za-z0-9_\u0900-\u097F])"
)
_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")

_URL_RE = re.compile(r"(?i)\b(?:https?://|www\.)[^\s<>\"']+")
_TRAILING_URL_PUNCT = ".,!?;:)]}'\""

_MENTION_RE = re.compile(
    r"(?<![\w.@])@([A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)"
)
_HASHTAG_RE = re.compile(r"(?<!\w)#(?!\ufe0f?\u20e3)([A-Za-z0-9_\u0900-\u097F]+)")

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_ALPHA_WORD_RE = re.compile(r"[A-Za-z\u0900-\u097F]+")

# Emoji cluster pattern preserving variation selectors, skin-tone modifiers,
# flag pairs, keycap sequences, and ZWJ compound emojis.
_EMOJI_BASE = r"[\U0001F300-\U0001FAFF\u2600-\u27BF\u2300-\u23FF\u2B00-\u2BFF]"
_EMOJI_MOD = r"[\ufe0f\ufe0e]?[\U0001F3FB-\U0001F3FF]?"
_EMOJI_CLUSTER_RE = re.compile(
    rf"(?:[\U0001F1E6-\U0001F1FF]{{2}}"
    rf"|[0-9#*]\ufe0f?\u20e3"
    rf"|{_EMOJI_BASE}{_EMOJI_MOD}(?:\u200d(?:{_EMOJI_BASE}|\u2640|\u2642){_EMOJI_MOD})*)"
)

_REPEATED_CHAR_RE = re.compile(r"([^\W\d_])\1{2,}", re.UNICODE)
_DEVANAGARI_REPEATED_MARK_RE = re.compile(
    r"([\u0901-\u0903\u093E-\u094D\u0962-\u0963])\1+"
)
_REPEATED_BANG_RE = re.compile(r"!{3,}")
_REPEATED_QUESTION_RE = re.compile(r"\?{3,}")
_REPEATED_DOT_RE = re.compile(r"\.{4,}")
_WHITESPACE_RE = re.compile(r"\s+")

_TOKEN_RE = re.compile(
    rf"{re.escape(URL_PLACEHOLDER)}"
    rf"|{re.escape(MENTION_PLACEHOLDER)}"
    rf"|{_EMOJI_CLUSTER_RE.pattern}"
    rf"|[A-Za-z0-9\u0900-\u0963\u0966-\u097F]+(?:['’][A-Za-z0-9]+|[*@$]+[A-Za-z0-9*@$]*|![A-Za-z0-9*@$]+)*"
    rf"|!{{1,2}}|\?{{1,2}}|\.\.\.|[.,;:()\[\]\"।॥]"
)

# English contractions and unambiguous internet/toxicity shorthand.
# Negations ("not", "cannot") and target pronouns ("you", "your") are preserved.
ENGLISH_EXPRESSION_MAP: dict[str, str] = {
    "i'm": "i am",
    "im": "i am",
    "i've": "i have",
    "i'll": "i will",
    "i'd": "i would",
    "you're": "you are",
    "youre": "you are",
    "you've": "you have",
    "you'll": "you will",
    "you'd": "you would",
    "he's": "he is",
    "she's": "she is",
    "it's": "it is",
    "we're": "we are",
    "we've": "we have",
    "we'll": "we will",
    "they're": "they are",
    "they've": "they have",
    "they'll": "they will",
    "that's": "that is",
    "thats": "that is",
    "what's": "what is",
    "who's": "who is",
    "there's": "there is",
    "don't": "do not",
    "dont": "do not",
    "doesn't": "does not",
    "doesnt": "does not",
    "didn't": "did not",
    "didnt": "did not",
    "can't": "cannot",
    "cant": "cannot",
    "won't": "will not",
    "wont": "will not",
    "isn't": "is not",
    "isnt": "is not",
    "aren't": "are not",
    "arent": "are not",
    "wasn't": "was not",
    "wasnt": "was not",
    "weren't": "were not",
    "werent": "were not",
    "haven't": "have not",
    "havent": "have not",
    "hasn't": "has not",
    "hasnt": "has not",
    "hadn't": "had not",
    "hadnt": "had not",
    "shouldn't": "should not",
    "shouldnt": "should not",
    "wouldn't": "would not",
    "wouldnt": "would not",
    "couldn't": "could not",
    "couldnt": "could not",
    "mustn't": "must not",
    "mustnt": "must not",
    "let's": "let us",
    "y'all": "you all",
    "yall": "you all",
    "ain't": "is not",
    "aint": "is not",
    "gonna": "going to",
    "wanna": "want to",
    "gotta": "got to",
    "kys": "kill yourself",
    "stfu": "shut the fuck up",
    "gtfo": "get the fuck out",
    "wtf": "what the fuck",
    "lmfao": "laughing my fucking ass off",
    "lmao": "laughing my ass off",
    "smh": "shaking my head",
}

# Unambiguous Hinglish spelling variants and expressions that do not collide
# with standard English vocabulary.
HINGLISH_COMMON_MAP: dict[str, str] = {
    "nhi": "nahi",
    "nahin": "nahi",
    "naahi": "nahi",
    "bht": "bahut",
    "bohot": "bahut",
    "boht": "bahut",
    "bhut": "bahut",
    "kch": "kuch",
    "kucch": "kuch",
    "accha": "achha",
    "acha": "achha",
    "achaa": "achha",
    "achhaa": "achha",
    "firse": "phirse",
    "kro": "karo",
    "karoo": "karo",
    "rha": "raha",
    "rhi": "rahi",
    "rhe": "rahe",
    "blkl": "bilkul",
    "bilkl": "bilkul",
    "shrm": "sharam",
    "kyu": "kyun",
    "kyuki": "kyunki",
    "tjhe": "tujhe",
    "tmhe": "tumhe",
    "tmhare": "tumhare",
    "bhaai": "bhai",
    "bewkoof": "bewakoof",
    "bewakuf": "bewakoof",
    "bevkoof": "bewakoof",
    "bevkuf": "bewakoof",
    "chutia": "chutiya",
    "chutya": "chutiya",
    "chtya": "chutiya",
    "chutiyaa": "chutiya",
    "kameena": "kamina",
    "kaminaa": "kamina",
    "kmine": "kamine",
    "kaminey": "kamine",
    "haraami": "harami",
    "hrami": "harami",
    "paagal": "pagal",
    "pgl": "pagal",
    "pagl": "pagal",
    "gadhaa": "gadha",
    "gdha": "gadha",
    "bhadva": "bhadwa",
    "bhadwaa": "bhadwa",
    "bkwas": "bakwas",
    "bakwaas": "bakwas",
    "ghatia": "ghatiya",
    "ghatiyaa": "ghatiya",
    "bdtameez": "badtameez",
    "badtamiz": "badtameez",
    "besharm": "besharam",
    "aukat": "aukaat",
    "nikammaa": "nikamma",
    "kuttey": "kutte",
    "saalaa": "saala",
    "gaaali": "gaali",
    "thik": "theek",
    "shukria": "shukriya",
    "shukriyaa": "shukriya",
    "badiya": "badhiya",
    "badhiyaa": "badhiya",
    "dimag": "dimaag",
    "naalayak": "nalayak",
    "nalayk": "nalayak",
    "haramkhorr": "haramkhor",
    "smjh": "samajh",
    "kyaa": "kya",
}

# Hinglish tokens that could collide with English words ("sale", "h", "mt", "yr")
# are normalized only when Hinglish/Hindi context is active or detected.
HINGLISH_CONTEXTUAL_MAP: dict[str, str] = {
    "tm": "tum",
    "tuu": "tu",
    "yr": "yaar",
    "yar": "yaar",
    "kr": "kar",
    "krna": "karna",
    "abi": "abhi",
    "mt": "mat",
    "h": "hai",
    "sale": "saale",
    "sala": "saala",
    "mra": "mera",
    "mri": "meri",
    "tra": "tera",
    "tri": "teri",
    "tre": "tere",
}

HINGLISH_MARKERS = frozenset({
    "tu", "tera", "teri", "tere", "tum", "tumhe", "tumhara", "tumhare",
    "tujhe", "mai", "main", "mera", "meri", "mere", "hai", "hain", "nahi",
    "nhi", "nahin", "kya", "kyun", "kyu", "bahut", "bht", "bohot", "achha",
    "accha", "acha", "kuch", "kch", "karo", "kro", "raha", "rha", "rahi",
    "rhi", "rahe", "rhe", "bilkul", "sharam", "bewakoof", "bewkoof",
    "chutiya", "kamina", "kameena", "kamine", "gadha", "pagal", "harami",
    "kutta", "kutte", "saala", "saale", "bhadwa", "bakwas", "ghatiya",
    "badtameez", "aukaat", "bhai", "yaar", "jaanta", "hogaa", "hoga",
    "agar", "firse", "phirse", "liye", "aap", "aapka", "aapko", "humara",
    "kal", "subah", "baje", "rehna", "theek", "shukriya", "badhiya",
    "dimaag", "nalayak", "nikamma", "besharam", "haramkhor", "bakchodi",
    "chutiyapa", "gaali", "chup", "bhag", "nikal", "kaisa", "kaise",
    "kaun", "kahan", "abhi", "karna", "samajh", "dost",
})

_ENGLISH_WORD_RE = re.compile(
    r"(?<![A-Za-z0-9_'<>])("
    + "|".join(
        sorted((re.escape(k) for k in ENGLISH_EXPRESSION_MAP), key=len, reverse=True)
    )
    + r")(?![A-Za-z0-9_'<>])",
    re.IGNORECASE,
)

_HINGLISH_COMMON_RE = re.compile(
    r"(?<![A-Za-z0-9_'<>])("
    + "|".join(
        sorted((re.escape(k) for k in HINGLISH_COMMON_MAP), key=len, reverse=True)
    )
    + r")(?![A-Za-z0-9_'<>])",
    re.IGNORECASE,
)

_HINGLISH_CONTEXTUAL_RE = re.compile(
    r"(?<![A-Za-z0-9_'<>])("
    + "|".join(
        sorted((re.escape(k) for k in HINGLISH_CONTEXTUAL_MAP), key=len, reverse=True)
    )
    + r")(?![A-Za-z0-9_'<>])",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class PreprocessedText:
    """Structured output from the ToxicLens NLP preprocessing pipeline."""

    original_text: str
    cleaned_text: str
    tokens: list[str]
    language: str
    detected_language_hint: str
    urls: list[str]
    mentions: list[str]
    hashtags: list[str]
    emojis: list[str]
    metadata: dict[str, object]

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


def _ensure_str(text: object) -> str:
    if not isinstance(text, str):
        raise TypeError("Input text must be a string")
    return text


def remove_invisible_characters(text: str) -> str:
    """Remove zero-width evasion and control characters while keeping ZWJ emojis."""
    text = _ensure_str(text)
    cleaned = _ZERO_WIDTH_RE.sub("", text)
    cleaned = _WORD_ZWJ_RE.sub("", cleaned)
    cleaned = _CONTROL_CHAR_RE.sub("", cleaned)
    return cleaned


def normalize_unicode_and_entities(text: str) -> str:
    """Decode HTML entities and apply NFKC Unicode normalization."""
    text = _ensure_str(text)
    unescaped = html.unescape(text)
    normalized = unicodedata.normalize("NFKC", unescaped)
    return (
        normalized.replace("’", "'")
        .replace("‘", "'")
        .replace("“", '"')
        .replace("”", '"')
    )


def handle_urls(
    text: str,
    replacement: str = URL_PLACEHOLDER,
) -> tuple[str, list[str]]:
    """Replace URLs with a canonical token while preserving trailing punctuation."""
    text = _ensure_str(text)
    extracted: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        raw = match.group(0)
        stripped = raw.rstrip(_TRAILING_URL_PUNCT)
        trailing = raw[len(stripped) :]
        if stripped:
            extracted.append(stripped)
            return f"{replacement}{trailing}"
        return raw

    return _URL_RE.sub(_replace, text), extracted


def handle_mentions(
    text: str,
    replacement: str = MENTION_PLACEHOLDER,
) -> tuple[str, list[str]]:
    """Replace @username mentions with a placeholder while leaving emails intact."""
    text = _ensure_str(text)
    extracted: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        extracted.append(match.group(1))
        return replacement

    return _MENTION_RE.sub(_replace, text), extracted


def _split_hashtag_body(tag_body: str) -> str:
    spaced = tag_body.replace("_", " ")
    spaced = re.sub(r"([a-z0-9\u0900-\u097F])([A-Z])", r"\1 \2", spaced)
    spaced = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", spaced)
    return _WHITESPACE_RE.sub(" ", spaced).strip()


def handle_hashtags(text: str) -> tuple[str, list[str]]:
    """Preserve hashtag semantics by stripping '#' and splitting CamelCase/underscores."""
    text = _ensure_str(text)
    extracted: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        body = match.group(1)
        extracted.append(body)
        return _split_hashtag_body(body)

    return _HASHTAG_RE.sub(_replace, text), extracted


def normalize_repeated_characters(text: str, max_repeat: int = 2) -> str:
    """Collapse elongated letter runs (3+ repeats -> max_repeat) and repeated Devanagari marks."""
    text = _ensure_str(text)
    if max_repeat < 1:
        raise ValueError("max_repeat must be at least 1")

    text = _DEVANAGARI_REPEATED_MARK_RE.sub(r"\1", text)

    def _replace(match: re.Match[str]) -> str:
        ch = match.group(1)
        return ch * max_repeat

    return _REPEATED_CHAR_RE.sub(_replace, text)


def extract_emojis(text: str) -> list[str]:
    """Return meaningful emoji clusters in order of appearance."""
    text = _ensure_str(text)
    return _EMOJI_CLUSTER_RE.findall(text)


def normalize_punctuation_and_emojis(text: str) -> str:
    """Cap extreme punctuation repeats and space-separate emojis for clean tokenization."""
    text = _ensure_str(text)
    text = _REPEATED_BANG_RE.sub("!!", text)
    text = _REPEATED_QUESTION_RE.sub("??", text)
    text = _REPEATED_DOT_RE.sub("...", text)
    text = _EMOJI_CLUSTER_RE.sub(lambda m: f" {m.group(0)} ", text)
    return text


def normalize_whitespace(text: str) -> str:
    """Collapse redundant whitespace (spaces, tabs, newlines) and trim edges."""
    text = _ensure_str(text)
    return _WHITESPACE_RE.sub(" ", text).strip()


def normalize_english_expressions(text: str) -> str:
    """Expand English contractions and unambiguous toxic/chat acronyms without removing negations."""
    text = _ensure_str(text)
    return _ENGLISH_WORD_RE.sub(
        lambda m: ENGLISH_EXPRESSION_MAP.get(m.group(1).lower(), m.group(1)),
        text,
    )


def detect_script_and_language_hint(
    text: str,
    requested_language: Optional[str] = None,
) -> str:
    """Infer script/language hint ('English', 'Hindi', or 'Hinglish') from text."""
    text = _ensure_str(text)
    if _DEVANAGARI_RE.search(text):
        return "Hindi"

    words = {w.lower() for w in _ALPHA_WORD_RE.findall(text)}
    hinglish_hits = words.intersection(HINGLISH_MARKERS)
    if len(hinglish_hits) >= 2 or (
        len(hinglish_hits) == 1
        and any(
            w in words
            for w in (
                "bewakoof",
                "bewkoof",
                "chutiya",
                "chutia",
                "kamina",
                "kameena",
                "kamine",
                "harami",
                "haramkhor",
                "bhadwa",
                "bakwas",
                "bakchodi",
                "chutiyapa",
                "besharam",
                "nalayak",
                "nikamma",
                "aukaat",
                "badtameez",
                "shukriya",
                "badhiya",
                "dimaag",
                "nahi",
                "nhi",
                "tujhe",
                "tumhare",
            )
        )
    ):
        return "Hinglish"

    if requested_language in SUPPORTED_LANGUAGES:
        return requested_language
    return "English"


def normalize_hinglish_expressions(
    text: str,
    language: Optional[str] = None,
) -> str:
    """Canonicalize common Hinglish spelling variants while protecting English homographs."""
    text = _ensure_str(text)
    normalized = _HINGLISH_COMMON_RE.sub(
        lambda m: HINGLISH_COMMON_MAP.get(m.group(1).lower(), m.group(1)),
        text,
    )

    hint = detect_script_and_language_hint(normalized, requested_language=language)
    use_contextual = (language in ("Hinglish", "Hindi")) or (hint in ("Hinglish", "Hindi"))
    if use_contextual:
        normalized = _HINGLISH_CONTEXTUAL_RE.sub(
            lambda m: HINGLISH_CONTEXTUAL_MAP.get(m.group(1).lower(), m.group(1)),
            normalized,
        )
    return normalized


def tokenize_text(text: str) -> list[str]:
    """Tokenize cleaned text while keeping placeholders, emojis, punctuation, and masked words."""
    text = _ensure_str(text)
    return _TOKEN_RE.findall(text)


def _compute_casing_stats(text: str) -> dict[str, object]:
    alpha_chars = [c for c in text if c.isalpha()]
    upper_chars = [c for c in alpha_chars if c.isupper()]
    words = [w for w in _ALPHA_WORD_RE.findall(text) if len(w) >= 2]
    all_caps_words = [w for w in words if w.isupper()]
    ratio = round(len(upper_chars) / len(alpha_chars), 4) if alpha_chars else 0.0
    return {
        "uppercase_char_count": len(upper_chars),
        "alpha_char_count": len(alpha_chars),
        "uppercase_ratio": ratio,
        "all_caps_word_count": len(all_caps_words),
    }


def preprocess_text(
    text: str,
    language: Optional[str] = None,
    *,
    lowercase: bool = True,
    max_char_repeat: int = 2,
    url_replacement: str = URL_PLACEHOLDER,
    mention_replacement: str = MENTION_PLACEHOLDER,
) -> PreprocessedText:
    """Run the full ToxicLens NLP preprocessing pipeline while keeping original_text untouched."""
    original_text = _ensure_str(text)

    requested_lang = (
        language.strip().title()
        if isinstance(language, str) and language.strip()
        else None
    )
    if requested_lang not in SUPPORTED_LANGUAGES:
        requested_lang = None

    step = normalize_unicode_and_entities(original_text)
    step = remove_invisible_characters(step)
    casing_stats = _compute_casing_stats(step)

    step, urls = handle_urls(step, replacement=url_replacement)
    step, mentions = handle_mentions(step, replacement=mention_replacement)
    step, hashtags = handle_hashtags(step)

    if lowercase:
        step = step.lower()

    elongated_matches = _REPEATED_CHAR_RE.findall(step)
    step = normalize_repeated_characters(step, max_repeat=max_char_repeat)
    step = normalize_english_expressions(step)

    detected_hint = detect_script_and_language_hint(
        step,
        requested_language=requested_lang,
    )
    effective_language = requested_lang or detected_hint
    step = normalize_hinglish_expressions(step, language=effective_language)

    emojis = extract_emojis(step)
    step = normalize_punctuation_and_emojis(step)
    cleaned_text = normalize_whitespace(step)
    tokens = tokenize_text(cleaned_text)

    metadata: dict[str, object] = {
        "original_length": len(original_text),
        "cleaned_length": len(cleaned_text),
        "token_count": len(tokens),
        "url_count": len(urls),
        "mention_count": len(mentions),
        "hashtag_count": len(hashtags),
        "emoji_count": len(emojis),
        "had_elongation": bool(elongated_matches),
        "stopwords_removed": False,
        "lowercased": lowercase,
        **casing_stats,
    }

    return PreprocessedText(
        original_text=original_text,
        cleaned_text=cleaned_text,
        tokens=tokens,
        language=effective_language,
        detected_language_hint=detected_hint,
        urls=urls,
        mentions=mentions,
        hashtags=hashtags,
        emojis=emojis,
        metadata=metadata,
    )
