"""
Rule-based Hindi / Marathi (Devanagari) support shared by the Meeting Copilot and the Scope Creep Radar.

Scope of this module (deliberately small and transparent):
- ``dv()`` turns a Devanagari regex fragment into one that matches both spellings of nukta letters
  (precomposed U+0958-U+095F and the decomposed consonant + U+093C form) and tolerates a missing nukta.
- ``devanagari_tokens()`` extracts comparable tokens from Devanagari text: common product / software loanwords
  and native terms are mapped to the English vocabulary the rest of the rules use (so "पेमेंट" or "भुगतान"
  compares with "payment"), and other content words are kept as Devanagari tokens so Devanagari scopes
  compare with Devanagari requests. Function words are dropped.
- ``english_gloss()`` rewrites the mapped words in place so keyword tables (estimates, technical impact) can be
  reused for Devanagari text.

This is not translation. Anything the tables do not cover is left for the optional Gemini pass, and the UI
reports Hindi / Marathi rule coverage as partial.
"""

from __future__ import annotations

import re
import unicodedata

DEVANAGARI_RANGE = "\u0900-\u097F"
# Letters, signs and digits of a Devanagari word: the whole block except the danda punctuation (U+0964 / U+0965).
DV_WORD_CHARS = "\u0900-\u0963\u0966-\u097F"
DV_WORD_RE = re.compile(f"[{DV_WORD_CHARS}]+")
DV_START = f"(?<![{DV_WORD_CHARS}])"
DV_END = f"(?![{DV_WORD_CHARS}])"

# precomposed nukta letter -> base consonant
_NUKTA_PRECOMPOSED = {
    "क़": "क",  # क़
    "ख़": "ख",  # ख़
    "ग़": "ग",  # ग़
    "ज़": "ज",  # ज़
    "ड़": "ड",  # ड़
    "ढ़": "ढ",  # ढ़
    "फ़": "फ",  # फ़
    "य़": "य",  # य़
}
_BASE_TO_PRECOMPOSED = {base: pre for pre, base in _NUKTA_PRECOMPOSED.items()}
NUKTA = "़"


def normalize(text: str) -> str:
    """Canonical form for comparisons: decomposed nukta, nukta removed, lower-cased Latin."""
    s = unicodedata.normalize("NFC", text or "")
    s = "".join(_NUKTA_PRECOMPOSED.get(ch, ch) for ch in s).replace(NUKTA, "")
    # chandrabindu and anusvara are used interchangeably in everyday writing
    return s.replace("ँ", "ं").lower()


def dv(fragment: str) -> str:
    """
    Make a Devanagari regex fragment tolerant of nukta spelling variants and chandrabindu / anusvara.
    Write fragments with plain consonants (no nukta); e.g. ``dv("जोड")`` also matches "जोड़" in either encoding.
    """
    out: list[str] = []
    for ch in fragment:
        if ch in _BASE_TO_PRECOMPOSED:
            out.append(f"(?:{ch}{NUKTA}?|{_BASE_TO_PRECOMPOSED[ch]})")
        elif ch in ("ँ", "ं"):
            out.append("[ँं]")
        else:
            out.append(ch)
    return "".join(out)


def has_devanagari(text: str) -> bool:
    return bool(DV_WORD_RE.search(text or ""))


# Function words in Hindi and Marathi that carry no scope meaning (stored normalised).
_DV_STOPWORDS_RAW = """
है हैं था थी थे और के की का को में से पर यह वह ये वो भी नहीं हम आप तुम मैं क्या कि जो तो
सकते सकता सकती सकें चाहिए चाहते चाहता चाहती करना करें करो कर करके किया होना होगा होगी हो
एक कुछ सभी सब लिए साथ वाला वाली वाले जोड जोडना जोडें जोडिए दें दीजिए दो कृपया प्लीज अभी फिर
अगर लेकिन बस ही तक बहुत ज्यादा कम जैसे इस उस इसे उसे इसमें उसमें इसके उसके अपना अपनी अपने
आहे आहेत आणि चा ची चे च्या ला ना मध्ये पण नाही आम्ही तुम्ही आपण मी तो ती ते का काय
शकतो शकता शकते शकतात हवे हवी हवा हवं पाहिजे करा करणे करू करायचे काही सर्व साठी सोबत
जोडा जोडू जोडायचे नवीन नवी नवा अजून आणखी देखील सुद्धा म्हणजे आता नंतर पण जर तर हे ही
"""
DV_STOPWORDS = frozenset(normalize(w) for w in _DV_STOPWORDS_RAW.split())

# Devanagari words -> English terms already used by the rule tables. Keys are written without nukta.
_GLOSSARY_RAW: dict[str, str] = {
    # commerce / payments
    "पेमेंट": "payment", "भुगतान": "payment", "देयक": "payment", "सदस्यता": "subscription",
    "सब्सक्रिप्शन": "subscription", "वॉलेट": "wallet", "रिफंड": "refund", "धनवापसी": "refund",
    "इनवॉइस": "invoice", "इनवॉयस": "invoice", "बिल": "billing", "बिलिंग": "billing", "चालान": "invoice",
    "यूपीआई": "upi", "कार्ट": "cart", "चेकआउट": "checkout", "ऑर्डर": "order", "प्रोडक्ट": "product",
    "उत्पाद": "product", "कूपन": "coupon", "डिस्काउंट": "discount", "छूट": "discount", "सवलत": "discount",
    "बुकिंग": "booking", "आरक्षण": "booking", "अपॉइंटमेंट": "appointment", "कीमत": "price", "किंमत": "price",
    "ऑनलाइन": "online", "ऑफलाइन": "offline", "ऑफ़लाइन": "offline",
    # communication
    "चैट": "chat", "चॅट": "chat", "लाइव": "live", "मैसेज": "messaging", "मेसेज": "messaging", "संदेश": "messaging",
    "वीडियो": "video", "कॉल": "call", "ईमेल": "email", "मेल": "email", "एसएमएस": "sms", "व्हाट्सएप": "whatsapp",
    "व्हॉट्सऐप": "whatsapp", "नोटिफिकेशन": "notification", "सूचना": "notification",
    "अधिसूचना": "notification", "रिमाइंडर": "reminder", "अनुस्मारक": "reminder", "विजेट": "widget",
    # accounts / auth
    "लॉगिन": "login", "लॉग": "login", "साइनअप": "signup", "पासवर्ड": "password", "ओटीपी": "otp",
    "प्रोफाइल": "profile", "प्रोफ़ाइल": "profile", "खाता": "account", "अकाउंट": "account", "खाते": "account",
    "एडमिन": "admin", "ॲडमिन": "admin", "प्रशासक": "admin", "भूमिका": "role", "अनुमति": "permission", "परवानगी": "permission",
    # data / reporting
    "रिपोर्ट": "report", "अहवाल": "report", "डैशबोर्ड": "dashboard", "डॅशबोर्ड": "dashboard",
    "एनालिटिक्स": "analytics", "विश्लेषण": "analytics", "चार्ट": "chart", "एक्सपोर्ट": "export",
    "निर्यात": "export", "इंपोर्ट": "import", "आयात": "import", "इतिहास": "history", "डेटा": "data",
    "डाटा": "data", "रिकॉर्ड": "record", "बैकअप": "backup",
    # search / content / ui
    "सर्च": "search", "खोज": "search", "शोध": "search", "फिल्टर": "filter", "छांटना": "sort",
    "ब्लॉग": "blog", "गैलरी": "gallery", "फोटो": "image", "इमेज": "image", "चित्र": "image", "फोटोज": "image",
    "अपलोड": "upload", "डिज़ाइन": "design", "डिजाइन": "design", "थीम": "theme", "डार्क": "dark", "मोड": "mode",
    "लेआउट": "layout", "लोगो": "logo", "एनीमेशन": "animation", "पेज": "page", "स्क्रीन": "screen",
    "मेनू": "menu", "फॉर्म": "form", "कैलेंडर": "calendar", "दिनदर्शिका": "calendar",
    # platforms / integration
    "मैप": "map", "नक्शा": "map", "नकाशा": "map", "लोकेशन": "location", "ट्रैकिंग": "tracking",
    "ट्रॅकिंग": "tracking", "जीपीएस": "gps", "मोबाइल": "mobile", "एंड्रॉइड": "android", "एंड्रॉयड": "android",
    "आईओएस": "ios", "इंटीग्रेशन": "integration", "इंटिग्रेशन": "integration", "एपीआई": "api",
    "सिंक": "sync", "वेबहुक": "webhook", "सर्वर": "server", "होस्टिंग": "hosting", "क्लाउड": "cloud",
    "डेटाबेस": "database", "भाषा": "language", "अनुवाद": "translation", "भाषांतर": "translation",
    "हिंदी": "hindi", "मराठी": "marathi", "अंग्रेजी": "english", "इंग्रजी": "english",
    # quality / non-functional
    "सुरक्षा": "security", "सुरक्षितता": "security", "गोपनीयता": "privacy", "प्रदर्शन": "performance",
    "कार्यक्षमता": "performance", "वेग": "speed", "गति": "speed", "रेटिंग": "rating", "रिव्यू": "review",
    "समीक्षा": "review", "पुनरावलोकन": "review", "टिप्पणी": "comment", "कमेंट": "comment",
    # roles
    "विक्रेता": "seller", "खरीदार": "buyer", "खरेदीदार": "buyer", "ड्राइवर": "driver", "ड्रायव्हर": "driver",
    "विद्यार्थी": "student", "छात्र": "student", "शिक्षक": "teacher", "डॉक्टर": "doctor", "मरीज": "patient",
    "रुग्ण": "patient", "कर्मचारी": "employee", "सदस्य": "member", "ग्राहक": "customer",
}
GLOSSARY: dict[str, str] = {normalize(k): v for k, v in _GLOSSARY_RAW.items()}

# Common Hindi / Marathi inflections on loanwords ("पेमेंट्स", "रिपोर्टों", "चैटसाठी", "डॅशबोर्डमध्ये").
_SUFFIXES = tuple(
    normalize(s)
    for s in sorted(
        ["्स", "ों", "ें", "ाओं", "साठी", "मध्ये", "मधील", "वर", "चा", "ची", "चे", "च्या", "ला", "ने", "ना", "त", "ात",
         "ाचा", "ाची", "ाचे", "ाच्या", "ाला", "ाने", "ामध्ये", "ासाठी"],
        key=len,
        reverse=True,
    )
)


def _lookup(word: str) -> str | None:
    if word in GLOSSARY:
        return GLOSSARY[word]
    for suf in _SUFFIXES:
        if word.endswith(suf) and len(word) - len(suf) >= 2:
            base = word[: -len(suf)]
            if base in GLOSSARY:
                return GLOSSARY[base]
    return None


def devanagari_tokens(text: str) -> tuple[set[str], set[str]]:
    """
    Returns (english_terms, devanagari_terms) for the Devanagari words of ``text``.
    english_terms are glossary mappings; devanagari_terms are the remaining content words (normalised,
    at least 3 code points, not function words).
    """
    english: set[str] = set()
    native: set[str] = set()
    for raw in DV_WORD_RE.findall(normalize(text)):
        mapped = _lookup(raw)
        if mapped:
            english.update(mapped.split())
        elif len(raw) >= 3 and raw not in DV_STOPWORDS:
            native.add(raw)
    return english, native


def english_gloss(text: str) -> str:
    """Replace glossary words with their English term (word order kept), leaving everything else unchanged."""
    def sub(m: re.Match[str]) -> str:
        mapped = _lookup(m.group(0))
        return mapped if mapped else m.group(0)

    return DV_WORD_RE.sub(sub, normalize(text))
