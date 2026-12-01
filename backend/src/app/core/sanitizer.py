import re

import nh3

ALLOWED_HTML_TAGS: frozenset[str] = frozenset(
    {
        "p",
        "br",
        "strong",
        "b",
        "em",
        "i",
        "u",
        "s",
        "h2",
        "h3",
        "h4",
        "ul",
        "ol",
        "li",
        "blockquote",
        "code",
        "pre",
        "a",
    }
)

ALLOWED_HTML_ATTRIBUTES: dict[str, frozenset[str]] = {
    "a": frozenset({"href", "title", "target"}),
}

_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\s+")


def sanitize_html(raw_html: str | None) -> str | None:
    """Sanitize rich-text HTML against XSS using nh3 with an explicit allowlist."""
    if raw_html is None:
        return None
    stripped = raw_html.strip()
    if not stripped:
        return ""
    return nh3.clean(
        stripped,
        tags=set(ALLOWED_HTML_TAGS),
        attributes={tag: set(attrs) for tag, attrs in ALLOWED_HTML_ATTRIBUTES.items()},
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer",
    )


def strip_html_tags(raw_html: str | None) -> str:
    """Convert HTML content into normalized plain text for excerpts and metadata."""
    if not raw_html:
        return ""
    text = _TAG_RE.sub(" ", raw_html)
    return _WHITESPACE_RE.sub(" ", text).strip()
