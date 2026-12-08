#!/usr/bin/env bash
# Every customer-facing Georgian string can become English.
#
# 🔴 WHY THIS GUARD EXISTS. The shop was translated by passing every Georgian
# sentence through `t()`, and the sentences that got missed were not missed at
# random: they were the ones that are COMPOSED rather than written. A sentence
# with a number or a name interpolated into it cannot be a dictionary key, so
# it came out half translated and nothing failed. MEASURED on production after
# the English shop went live:
#
#   · „Soft furniture — მოდელები და ფასები | ენზა ჰოუმი" — the title and the
#     shared card of every one of the shop's category pages;
#   · „Soft furniture: 423 მოდელი ენზა ჰოუმისგან…" — their description;
#   · „+ პროდუქტი" under an English search, „— ანაზღაურება" in the checkout
#     modal, and every `aria-label` a screen reader reads out („სლაიდი 2").
#
# None of those are visible to a test that renders a page and looks at it; all
# of them are visible to this one, which reads the source.
#
# WHAT IS ALLOWED, and why each one is safe:
#   · a comment — it is not rendered;
#   · `t("…")` / `translate("…")`, including across several lines — that IS
#     the translation;
#   · a module-level `const UPPER_CASE = …` block — those hold the Georgian
#     KEYS that a render site then passes through `t()`; a hook cannot be
#     called at module level, which is why they look untranslated;
#   · a `title:` / `description:` value in a file that imports `localeMeta`,
#     `metaFor` or `pageMeta` — those helpers translate what they are given.
#     The import is required so the exemption cannot outlive the helper.
set -uo pipefail
cd "$(dirname "$0")/.."

python3 -I - <<'PY'
import re, pathlib, sys

GEO = re.compile(r'[Ⴀ-ჿ]')
META = re.compile(r'\b(localeMeta|metaFor|pageMeta)\b')
# a title:/description: value, or a continuation line that is only a string
META_LINE = re.compile(
    r'^\s*(title|description):'      # the field itself
    r'|^\s*"[^"]*",?\s*$'           # a value on its own line
    r'|\b(localeMeta|metaFor|pageMeta)\('  # or the whole call on one line
)
CONST_OPEN = re.compile(r'^\s*(export\s+)?const [A-Z][A-Z0-9_]*\b[^=]*=\s*[\[{(]')


def depth(line: str) -> int:
    """How many brackets this line leaves open.

    🔴 COUNTED RATHER THAN PATTERN-MATCHED, and that is a bug fix. The first
    version decided a constant had ended by matching a closing line against
    `^\s*[\]})]`, so a ONE-LINE constant — `const ICONS = { a, b };` — opened
    a block that nothing ever closed, and every line below it in the file was
    skipped. PROVEN: three planted violations in `TrustBar.tsx`, whose line 5
    is exactly that, were all reported as clean.
    """
    return sum(line.count(c) for c in "[{(") - sum(line.count(c) for c in "]})")

files = sorted(
    p for p in list(pathlib.Path("src/app").rglob("*.tsx"))
             + list(pathlib.Path("src/components").rglob("*.tsx"))
    if "/admin/" not in str(p) and "global-not-found" not in str(p)
)

bad, report = 0, []
for f in files:
    raw = f.read_text(encoding="utf-8")
    has_meta_helper = bool(META.search(raw))
    # comments and translation calls are not untranslated text. Blanked
    # rather than deleted so the line numbers stay the file's own.
    s = re.sub(r'/\*.*?\*/', lambda m: "\n" * m.group(0).count("\n"), raw, flags=re.S)
    s = re.sub(r'^[ \t]*//.*$', '', s, flags=re.M)
    # a trailing comma is allowed: a long sentence is often wrapped as
    # `t(\n  "…",\n)` by the formatter, and the first version of this guard
    # read the shop's own root description as untranslated because of it
    for call in (r'\b(?:t|translate)\(\s*"(?:[^"\\]|\\.)*"\s*,?\s*\)',
                 r'\b(?:t|translate)\(\s*`(?:[^`\\]|\\.)*`\s*,?\s*\)'):
        s = re.sub(call, lambda m: "\n" * m.group(0).count("\n"), s, flags=re.S)

    open_brackets, hits = 0, []
    for n, line in enumerate(s.split("\n"), start=1):
        if open_brackets > 0:
            open_brackets += depth(line)
            continue
        if CONST_OPEN.match(line):
            open_brackets = max(0, depth(line))
            continue
        if not GEO.search(line):
            continue
        if has_meta_helper and META_LINE.search(line):
            continue
        hits.append((n, line.strip()))

    if hits:
        report.append((f, hits))
        bad += len(hits)

if bad:
    print("  Georgian that cannot switch language:")
    for f, hits in report:
        for n, line in hits:
            print(f"    {f}:{n}: {line[:120]}")
    print(f"  {bad} line(s) — wrap them in t(…), or keep the Georgian as a key in")
    print("    an UPPER_CASE module constant and translate it where it is rendered")
    sys.exit(1)
print("  every customer-facing line can switch language")
PY
