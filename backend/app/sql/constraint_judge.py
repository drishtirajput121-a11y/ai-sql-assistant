"""
AI & Record-based Constraint Judge for CSV Tables.
Judges:
- Primary Key (PK): unique, not-null identifier for records (e.g. record_id, id, code).
- Unique Constraints: columns with 100% unique values.
- Not Null Constraints: columns with 0 nulls.
- Foreign Key hints: columns referencing other potential entities (e.g. dept_id, user_id).
"""

import json
import logging
import re
from typing import Any

from sqlalchemy import text
from app.db.session import app_engine

log = logging.getLogger("uvicorn.error")

ID_PATTERNS = ["id", "record_id", "user_id", "customer_id", "product_id", "order_id", "code", "key", "number", "no", "uuid", "pk"]


def _score_pk_candidate(col_name: str, is_unique: bool, null_count: int, detected_type: str) -> float:
    """Scores how likely a column is to be the Primary Key based on records & naming."""
    if not is_unique or null_count > 0:
        return -1.0  # Cannot be a single-column primary key if not unique or contains nulls

    col_lower = col_name.lower().replace(" ", "_").replace("-", "_")
    score = 10.0

    # Exact matches for 'id' or ending in '_id' or 'id_'
    if col_lower == "id":
        score += 50.0
    elif col_lower in ("record_id", "row_id", "item_id", "entry_id"):
        score += 45.0
    elif col_lower.endswith("_id") or col_lower.endswith("_pk") or col_lower.endswith("_key"):
        score += 35.0
    elif col_lower.startswith("id_") or "id" in col_lower:
        score += 20.0
    elif any(pat in col_lower for pat in ["code", "key", "number", "no", "uuid", "sku"]):
        score += 15.0

    # Prefer integer/numeric/short-text keys over long sentences
    if detected_type in ("integer", "INTEGER"):
        score += 5.0
    elif detected_type in ("text", "TEXT"):
        score += 2.0

    return score


def judge_table_constraints(table_name: str, column_info: list[dict[str, Any]]) -> dict[str, Any]:
    """Inspects the actual rows in app_engine and uses AI + deterministic record analysis
    to judge the Primary Key, Unique constraints, Foreign Keys, and Not-Null constraints.
    """
    total_rows = 0
    col_stats = []

    # 1. Fetch records from app_engine
    try:
        with app_engine.connect() as conn:
            # Analyze up to 500 rows for high accuracy and fast response
            rows = conn.execute(text(f'SELECT * FROM "{table_name}" LIMIT 500')).mappings().all()
            total_rows = len(rows)

        if rows:
            for col in column_info:
                c_name = col["name"]
                vals = [r.get(c_name) for r in rows]
                non_nulls = [v for v in vals if v is not None and str(v).strip() != ""]
                unique_vals = set(non_nulls)
                null_count = len(vals) - len(non_nulls)
                is_unique = (len(unique_vals) == len(vals)) and (len(vals) > 0) and (null_count == 0)
                is_not_null = (null_count == 0)

                col_stats.append({
                    "name": c_name,
                    "type": col.get("detected_type") or col.get("type", "text"),
                    "null_count": null_count,
                    "unique_count": len(unique_vals),
                    "total": len(vals),
                    "is_unique": is_unique,
                    "is_not_null": is_not_null,
                    "sample_values": [str(v) for v in list(unique_vals)[:3]],
                })
    except Exception as e:
        log.warning(f"Could not read records for constraint analysis: {e}")

    # Fallback to column_info if rows couldn't be read directly
    if not col_stats:
        for col in column_info:
            c_name = col["name"]
            null_count = col.get("null_count", 0)
            col_stats.append({
                "name": c_name,
                "type": col.get("detected_type") or col.get("type", "text"),
                "null_count": null_count,
                "is_unique": col_name_looks_like_id(c_name),
                "is_not_null": null_count == 0,
                "sample_values": [],
            })

    # 2. Deterministic constraint judgment
    pk_candidate = None
    best_pk_score = -1.0
    unique_columns = []
    not_null_columns = []
    foreign_keys = []

    for stat in col_stats:
        c_name = stat["name"]
        score = _score_pk_candidate(c_name, stat["is_unique"], stat["null_count"], stat["type"])
        if score > best_pk_score:
            best_pk_score = score
            pk_candidate = c_name

        if stat["is_unique"]:
            unique_columns.append(c_name)
        if stat["is_not_null"]:
            not_null_columns.append(c_name)

        # Potential foreign key
        c_lower = c_name.lower()
        if (c_lower.endswith("_id") or c_lower.endswith("_code")) and c_name != pk_candidate:
            foreign_keys.append(c_name)

    reasoning = ""
    if pk_candidate:
        reasoning = f"`{pk_candidate}` judged as Primary Key: uniquely identifies each record with 100% unique values and 0 nulls."

    # 3. Enhance with AI (via OpenRouter LLM)
    try:
        from app.core.llm_client import _ask
        prompt = f"""You are a database architect. Analyze these column statistics and sample values from table '{table_name}':
{json.dumps(col_stats, indent=2)}

Task:
1. Identify the PRIMARY KEY column (must uniquely identify records, usually named id, code, or record_id with 0 nulls).
2. Identify any UNIQUE columns.
3. Identify any FOREIGN KEY columns (e.g. referencing other entities).
4. Provide a 1-sentence reasoning explaining why the primary key was judged based on the records.

Respond ONLY with valid JSON in this exact structure:
{{
  "primary_key": "column_name",
  "unique_columns": ["col1"],
  "foreign_keys": ["col2"],
  "reasoning": "1-sentence concise explanation of why primary key was judged based on records"
}}"""
        ai_resp = _ask("You are a database constraint inference expert. Respond strictly in JSON.", prompt, max_tokens=250)
        json_match = re.search(r"\{.*\}", ai_resp, re.DOTALL)
        if json_match:
            ai_data = json.loads(json_match.group(0))
            ai_pk = ai_data.get("primary_key")
            # Verify AI's PK choice against actual records (must exist in columns and have no nulls)
            matched_stat = next((s for s in col_stats if s["name"] == ai_pk), None)
            if matched_stat and (matched_stat["is_unique"] or matched_stat["null_count"] == 0):
                pk_candidate = ai_pk

            if ai_data.get("reasoning"):
                reasoning = ai_data["reasoning"]

            for u_col in ai_data.get("unique_columns", []):
                if u_col in [s["name"] for s in col_stats] and u_col not in unique_columns:
                    unique_columns.append(u_col)

            for fk_col in ai_data.get("foreign_keys", []):
                if fk_col in [s["name"] for s in col_stats] and fk_col not in foreign_keys and fk_col != pk_candidate:
                    foreign_keys.append(fk_col)
    except Exception as exc:
        log.warning(f"AI constraint inference skipped, using deterministic analysis: {exc}")

    # Build enriched column objects with constraint tags
    enriched_columns = []
    for stat in col_stats:
        c_name = stat["name"]
        is_pk = (c_name == pk_candidate)
        is_uq = (c_name in unique_columns) and not is_pk
        is_fk = (c_name in foreign_keys) and not is_pk
        is_nn = (c_name in not_null_columns)

        tag = None
        if is_pk:
            tag = "PK"
        elif is_uq:
            tag = "UNIQUE"
        elif is_fk:
            tag = "FK"

        enriched_columns.append({
            "name": c_name,
            "type": stat["type"],
            "tag": tag,
            "is_primary_key": is_pk,
            "is_unique": is_uq or is_pk,
            "is_not_null": is_nn,
            "is_foreign_key": is_fk,
            "null_count": stat["null_count"],
        })

    return {
        "primary_key": pk_candidate,
        "unique_columns": unique_columns,
        "not_null_columns": not_null_columns,
        "foreign_keys": foreign_keys,
        "reasoning": reasoning,
        "columns": enriched_columns,
    }


def col_name_looks_like_id(name: str) -> bool:
    n = name.lower()
    return n == "id" or n.endswith("_id") or n.startswith("id_") or "record_id" in n

