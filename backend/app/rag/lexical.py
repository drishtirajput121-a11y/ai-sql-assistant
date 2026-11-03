"""
Typo-tolerant NAME matching between a question and the schema.

Exact names matter most when picking tables: "show me all ordersa" must find the
table `orders`, and `orders` must beat `order_items`. Plain string matching handles that:

  * plural / singular tolerant     ("customer" ~ customers)
  * typo tolerant                  ("ordersa" ~ orders, "custmers" ~ customers)
  * table names beat part-matches  ("orders" is the table `orders`; it only
                                    weakly relates to `order_items`)

It has NO dependencies (standard library only), so it is fast and easy to test.
"""

import difflib
import re
from dataclasses import dataclass, field

FUZZY_MIN = 0.84      # similarity needed to call two names "the same word"
MIN_FUZZY_LEN = 4     # shorter words must match exactly ("all" must not match "ball")

PART_WEIGHT = 0.4     # token matches only ONE word of a multi-word table name (order_items)
COLUMN_WEIGHT = 0.15  # token matches a column name
COLUMN_CAP = 0.45
MAX_SCORE = 1.5


@dataclass
class LexicalMatch:
    table_scores: dict[str, float] = field(default_factory=dict)  # 0 .. MAX_SCORE
    mentioned: list[str] = field(default_factory=list)            # tables the wording clearly refers to
    corrections: list[tuple[str, str]] = field(default_factory=list)  # [("ordersa", "orders")]


def _singular(word: str) -> str:
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith(("ses", "xes", "ches", "shes")) and len(word) > 4:
        return word[:-2]
    if word.endswith("s") and not word.endswith("ss") and len(word) > 3:
        return word[:-1]
    return word


def similarity(token: str, name: str) -> float:
    """0 when unrelated, ~1 when `token` is `name` (allowing plural/typo)."""
    if token == name:
        return 1.0
    ts, ns = _singular(token), _singular(name)
    if ts == ns:
        return 0.98  # only plural vs singular
    if len(token) < MIN_FUZZY_LEN or len(name) < MIN_FUZZY_LEN:
        return 0.0
    best = max(
        difflib.SequenceMatcher(None, a, b).ratio()
        for a, b in ((token, name), (ts, ns), (token, ns), (ts, name))
    )
    return best if best >= FUZZY_MIN else 0.0


def _tokens(question: str) -> list[str]:
    words = re.findall(r"[a-z0-9_]+", question.lower())
    # "shipping addresses" should be able to match the table `shipping_addresses`
    bigrams = [f"{a}_{b}" for a, b in zip(words, words[1:])]
    return words + bigrams


def match_schema(question: str, schema: dict) -> LexicalMatch:
    """schema: {table_name: obj with .columns -> items with .name}."""
    tokens = _tokens(question)
    result = LexicalMatch()
    if not tokens:
        return result

    for table, info in schema.items():
        # 1) Whole table name. CSV tables are internally named like
        # csv_customers_a1b2c3d4; compare the readable filename stem too.
        table_lower = table.lower()
        readable_name = re.sub(r"_[0-9a-f]{8}$", "", table_lower)
        readable_name = re.sub(r"^csv_", "", readable_name)
        full, full_token = 0.0, ""
        for tok in tokens:
            score = max(similarity(tok, table_lower), similarity(tok, readable_name))
            if score > full:
                full, full_token = score, tok

        # 2) one word of a multi-word name ("order" in order_items) — weak evidence
        part = 0.0
        parts = [p for p in table.lower().split("_") if p]
        if len(parts) > 1:
            for tok in tokens:
                if "_" in tok:
                    continue
                part = max(part, max(similarity(tok, p) for p in parts))

        # 3) column names ("email", "quantity", "unit_price" or its parts)
        matched_cols = 0
        for col in info.columns:
            cname = col.name.lower()
            cparts = [cname] + [p for p in cname.split("_") if len(p) >= MIN_FUZZY_LEN]
            if any(similarity(tok, c) > 0 for tok in tokens if "_" not in tok or tok == cname for c in cparts):
                matched_cols += 1

        score = full + PART_WEIGHT * part + min(COLUMN_CAP, COLUMN_WEIGHT * matched_cols)
        result.table_scores[table] = round(min(MAX_SCORE, score), 3)

        if full >= FUZZY_MIN:
            result.mentioned.append(table)
            if full_token != table.lower() and _singular(full_token) != _singular(table.lower()):
                result.corrections.append((full_token, table))  # a real typo, not just a plural

    return result
