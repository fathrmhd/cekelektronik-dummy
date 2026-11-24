"""Database connection helper for Oracle 21c XE using python-oracledb thin mode."""

import os
import oracledb
from dotenv import load_dotenv

load_dotenv()


def get_connection() -> oracledb.Connection:
    """Create a new Oracle connection in thin mode using environment variables."""
    user = os.getenv("ORACLE_USER")
    password = os.getenv("ORACLE_PASSWORD")
    dsn = os.getenv("ORACLE_DSN")

    if not user or not password or not dsn:
        raise RuntimeError(
            "Konfigurasi ORACLE_USER, ORACLE_PASSWORD, dan ORACLE_DSN belum lengkap di .env"
        )

    return oracledb.connect(user=user, password=password, dsn=dsn)


def rows_to_dicts(cursor: oracledb.Cursor) -> list[dict]:
    """Convert cursor rows into a list of lowercase-keyed dictionaries."""
    columns = [col[0].lower() for col in cursor.description]
    result = []
    for row in cursor.fetchall():
        item = {}
        for idx, value in enumerate(row):
            if hasattr(value, "isoformat"):
                item[columns[idx]] = value.isoformat()
            else:
                item[columns[idx]] = value
        result.append(item)
    return result
