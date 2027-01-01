"""Daily weight + feeling check-in and its Sunday report agent.

Jason's framing (Jan 1, 2027): weight is the indicator the fitness
goals are being reached (eating and exercise); the feeling flag is
the indicator those good habits are having a positive impact on
overall health. This module reports on that pairing ONLY — no food,
no workouts, no calories.

Data lives in health.db table daily_checkin(date, weight_lb,
feeling_flag, feeling_note). feeling_flag is 'good' when Jason says
he feels good, 'not_good' otherwise, with his words kept in
feeling_note. Deterministic Python, no LLM: it computes and reports,
it does not invent.
"""
import sqlite3
from datetime import date, timedelta
from pathlib import Path

DB_PATH = Path(__file__).parent / "health.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS daily_checkin (
    date TEXT PRIMARY KEY, weight_lb REAL,
    feeling_flag TEXT, feeling_note TEXT);
"""


def _connect(db_path=None):
    return sqlite3.connect(db_path or DB_PATH)


def ensure_table(db_path=None):
    with _connect(db_path) as conn:
        conn.executescript(SCHEMA)
        conn.commit()


def log_checkin(day, weight_lb, feeling_flag, feeling_note="", db_path=None):
    """Upsert one day's check-in. Returns the stored row as a dict."""
    if feeling_flag not in ("good", "not_good"):
        raise ValueError("feeling_flag must be 'good' or 'not_good'")
    date.fromisoformat(day)  # validate YYYY-MM-DD
    ensure_table(db_path)
    with _connect(db_path) as conn:
        conn.execute(
            "INSERT INTO daily_checkin VALUES (?,?,?,?)"
            " ON CONFLICT(date) DO UPDATE SET weight_lb=excluded.weight_lb,"
            " feeling_flag=excluded.feeling_flag,"
            " feeling_note=excluded.feeling_note",
            (day, weight_lb, feeling_flag, feeling_note))
        conn.commit()
    return {"date": day, "weight_lb": weight_lb,
            "feeling_flag": feeling_flag, "feeling_note": feeling_note}


def _rows(conn, start, end):
    conn.row_factory = sqlite3.Row
    return [dict(r) for r in conn.execute(
        "SELECT date, weight_lb, feeling_flag, feeling_note"
        " FROM daily_checkin WHERE date BETWEEN ? AND ? ORDER BY date",
        (start.isoformat(), end.isoformat()))]


def _avg(rows):
    weights = [r["weight_lb"] for r in rows if r["weight_lb"] is not None]
    return round(sum(weights) / len(weights), 1) if weights else None


def weekly_report(end=None, db_path=None):
    """Report on the 7 days ending `end` (default today) vs the prior 7.

    Returns a dict: entries, weight average and changes, feeling
    counts with flagged notes, and one plain divergence line.
    """
    end = end or date.today()
    ensure_table(db_path)
    with _connect(db_path) as conn:
        week = _rows(conn, end - timedelta(days=6), end)
        prior = _rows(conn, end - timedelta(days=13), end - timedelta(days=7))
        first = conn.execute(
            "SELECT date, weight_lb FROM daily_checkin"
            " WHERE weight_lb IS NOT NULL ORDER BY date LIMIT 1").fetchone()
    avg, prior_avg = _avg(week), _avg(prior)
    good = sum(1 for r in week if r["feeling_flag"] == "good")
    flagged = [r for r in week if r["feeling_flag"] == "not_good"]
    report = {
        "week_ending": end.isoformat(),
        "entries": week,
        "weight_avg_lb": avg,
        "weight_change_vs_prior_week_lb":
            round(avg - prior_avg, 1) if avg and prior_avg else None,
        "start": ({"date": first[0], "weight_lb": first[1]} if first else None),
        "weight_change_vs_start_lb":
            round(avg - first[1], 1) if avg and first else None,
        "good_days": good,
        "flagged_days": len(flagged),
        "flagged_notes": [{"date": r["date"], "note": r["feeling_note"]}
                          for r in flagged],
    }
    report["divergence"] = _divergence(report)
    return report


def _divergence(report):
    """One plain line pairing the weight trend with the feeling record."""
    if len(report["entries"]) < 3:
        return "Too few check-ins this week to read a trend yet."
    change = report["weight_change_vs_prior_week_lb"]
    flagged, good = report["flagged_days"], report["good_days"]
    if change is None:
        return "First week of check-ins; the trend starts next Sunday."
    if change < 0 and flagged > good:
        return ("Weight is moving down but flagged days outnumber good "
                "ones — the habits may be costing more than they give.")
    if change >= 0 and good >= flagged:
        return ("Weight is flat or up, but you mostly feel good — "
                "hold course and let the trend settle.")
    if change < 0 and good >= flagged:
        return "Weight down and feeling mostly good — both indicators agree."
    return "Weight up and flagged days ahead — worth a plain look at the week."


if __name__ == "__main__":
    import json
    print(json.dumps(weekly_report(), indent=2))
