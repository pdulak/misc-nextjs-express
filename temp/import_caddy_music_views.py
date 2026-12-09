#!/usr/bin/env python3
"""One-time import of music sheet views from Caddy access logs into MusicViews.

Counts GET /music/<numeric id> API calls (made by the view page before uuid URLs existed)
with status 200/304 and timestamp before --before (UTC). IP = Cf-Connecting-Ip, else remote_ip.
Dry run by default; --apply writes rows with source='caddy' (replacing any earlier import).

Usage: import_caddy_music_views.py --db DB --before 2026-12-09T09:28:24 [--exclude-bots] [--apply] LOG...
"""
import argparse
import gzip
import json
import re
import sqlite3
from collections import Counter
from datetime import datetime, timezone

URI_RE = re.compile(r"^/music/(\d+)$")
BOT_RE = re.compile(r"bot|crawl|spider|slurp|facebookexternalhit|preview|headless", re.I)


def read_lines(path):
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8", errors="replace") as f:
        yield from f


def parse(line):
    # console format: "YYYY/MM/DD HH:MM:SS.mmm\tLEVEL\tlogger\tmsg\t{json}"
    brace = line.find("{")
    if brace < 0:
        return None
    try:
        ts = datetime.strptime(line[:23], "%Y/%m/%d %H:%M:%S.%f").replace(tzinfo=timezone.utc)
        data = json.loads(line[brace:])
    except ValueError:
        return None
    return ts, data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--before", required=True, help="UTC cutoff, e.g. 2026-12-09T09:28:24")
    ap.add_argument("--exclude-bots", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("logs", nargs="+")
    args = ap.parse_args()
    cutoff = datetime.fromisoformat(args.before).replace(tzinfo=timezone.utc)

    db = sqlite3.connect(args.db)
    existing_ids = {row[0] for row in db.execute("SELECT id FROM Music")}

    views, bots, skipped_missing = [], Counter(), Counter()
    for path in args.logs:
        for line in read_lines(path):
            if '"/music/' not in line:
                continue
            parsed = parse(line)
            if not parsed:
                continue
            ts, data = parsed
            req = data.get("request", {})
            match = URI_RE.match(req.get("uri", ""))
            if req.get("method") != "GET" or not match or data.get("status") not in (200, 304):
                continue
            if ts >= cutoff:
                continue
            music_id = int(match.group(1))
            if music_id not in existing_ids:
                skipped_missing[music_id] += 1
                continue
            headers = req.get("headers", {})
            ip = (headers.get("Cf-Connecting-Ip") or [req.get("remote_ip", "")])[0]
            ua = (headers.get("User-Agent") or [""])[0]
            is_bot = bool(BOT_RE.search(ua))
            if is_bot:
                bots[ua[:80]] += 1
                if args.exclude_bots:
                    continue
            views.append((music_id, ip, ts))

    views.sort(key=lambda v: v[2])
    print(f"views to import: {len(views)} (bots {'excluded' if args.exclude_bots else 'included'}: {sum(bots.values())})")
    if views:
        print(f"range: {views[0][2]:%Y-%m-%d %H:%M} .. {views[-1][2]:%Y-%m-%d %H:%M} UTC")
        print(f"unique IPs: {len({v[1] for v in views})}")
        per_sheet = Counter(v[0] for v in views)
        print("per sheet id:", ", ".join(f"{k}:{n}" for k, n in sorted(per_sheet.items())))
    if bots:
        print("bot user agents:")
        for ua, n in bots.most_common(10):
            print(f"  {n:4} {ua}")
    if skipped_missing:
        print("skipped (sheet no longer exists):", dict(skipped_missing))

    if not args.apply:
        print("dry run - nothing written (use --apply)")
        return

    def fmt(ts):  # Sequelize SQLite date format
        return ts.strftime("%Y-%m-%d %H:%M:%S.") + f"{ts.microsecond // 1000:03d} +00:00"

    with db:
        removed = db.execute("DELETE FROM MusicViews WHERE source = 'caddy'").rowcount
        db.executemany(
            "INSERT INTO MusicViews (musicId, ipAddress, source, createdAt, updatedAt) VALUES (?, ?, 'caddy', ?, ?)",
            [(m, ip, fmt(ts), fmt(ts)) for m, ip, ts in views],
        )
    print(f"applied: removed {removed} previous caddy rows, inserted {len(views)}")


if __name__ == "__main__":
    main()
