import os
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import json
from sqlalchemy import text
from app.db.session import AppSessionLocal, app_engine
from app.db.models import User, CsvUpload
from app.sql.schema_introspector import get_schema, refresh_schema_cache
from app.api.routes_schema import get_database_schema
from app.api.routes_csv import _create_and_populate_table

def test_view_schema_only_shows_uploaded_file():
    db = AppSessionLocal()
    try:
        user = db.query(User).first()
        if not user:
            user = User(name="Test User", email="test_schema@example.com", password_hash="hash")
            db.add(user)
            db.commit()

        # Clean any preexisting uploads
        for u in db.query(CsvUpload).all():
            try:
                with app_engine.begin() as conn:
                    conn.execute(text(f'DROP TABLE IF EXISTS "{u.table_name}"'))
            except Exception:
                pass
            db.delete(u)
        db.commit()

        # When no upload exists, default tables are returned
        res_initial = get_database_schema(db)
        assert res_initial["is_uploaded_file"] is False

        # 1. Upload file 1: sales.csv
        tbl_1 = "csv_sales_test1"
        col_info_1 = [{"name": "item", "detected_type": "text"}, {"name": "revenue", "detected_type": "real"}]
        rows_1 = [{"item": "Widget A", "revenue": 100.0}]
        _create_and_populate_table(tbl_1, col_info_1, rows_1)
        up_1 = CsvUpload(user_id=user.id, filename="sales.csv", table_name=tbl_1, row_count=1, column_info=json.dumps(col_info_1), sensitive_columns="[]")
        db.add(up_1)
        db.commit()

        refresh_schema_cache()
        res_1 = get_database_schema(db)
        assert res_1["is_uploaded_file"] is True
        assert res_1["filename"] == "sales.csv"
        assert len(res_1["tables"]) == 1
        assert res_1["tables"][0]["name"] == tbl_1

        schema_1 = get_schema()
        assert list(schema_1.keys()) == [tbl_1], "Schema should only have the uploaded table"

        # 2. Upload file 2: employees.csv (past file sales.csv should NOT be shown)
        # Drop past table and record
        db.delete(up_1)
        with app_engine.begin() as conn:
            conn.execute(text(f'DROP TABLE IF EXISTS "{tbl_1}"'))
        db.commit()

        tbl_2 = "csv_employees_test2"
        col_info_2 = [{"name": "emp_id", "detected_type": "integer"}, {"name": "dept", "detected_type": "text"}]
        rows_2 = [{"emp_id": 1, "dept": "HR"}]
        _create_and_populate_table(tbl_2, col_info_2, rows_2)
        up_2 = CsvUpload(user_id=user.id, filename="employees.csv", table_name=tbl_2, row_count=1, column_info=json.dumps(col_info_2), sensitive_columns="[]")
        db.add(up_2)
        db.commit()

        refresh_schema_cache()
        res_2 = get_database_schema(db)
        assert res_2["is_uploaded_file"] is True
        assert res_2["filename"] == "employees.csv"
        assert len(res_2["tables"]) == 1
        assert res_2["tables"][0]["name"] == tbl_2

        schema_2 = get_schema()
        assert list(schema_2.keys()) == [tbl_2], "Schema should only have file 2, not past files"

        # 3. Delete file
        db.delete(up_2)
        with app_engine.begin() as conn:
            conn.execute(text(f'DROP TABLE IF EXISTS "{tbl_2}"'))
        db.commit()

        refresh_schema_cache()
        res_3 = get_database_schema(db)
        assert res_3["is_uploaded_file"] is False
        print("ALL VIEW SCHEMA CHECKS PASSED SUCCESSFULLY!")

    finally:
        db.close()

if __name__ == "__main__":
    test_view_schema_only_shows_uploaded_file()
