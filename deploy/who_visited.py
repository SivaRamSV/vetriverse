"""Adds the latest visits from the server's log to visitors/visits.csv on this Mac, and shows who came."""
import csv, json, os, pathlib, sys
from collections import defaultdict
from datetime import datetime

FILE = pathlib.Path(os.environ.get("VISITS_FILE") or pathlib.Path(__file__).resolve().parents[1] / "visitors" / "visits.csv")
FIELDS = ["visit", "name", "email", "came", "minutes"]
safe = lambda s: "'" + s if s[:1] in "=+-@\t\r" else s   # a name can't become a formula in Excel
visits = {}
if FILE.exists():
    with FILE.open(encoding="utf-8", newline="") as f:
        visits = {r["visit"]: r for r in csv.DictReader(f)}
for e in json.load(sys.stdin):
    p = e.get("jsonPayload", {})
    if p.get("event") != "town-visit" or not p.get("visit"):
        continue
    old = visits.get(p["visit"])
    if not old or float(p["minutes"]) > float(old["minutes"]):
        visits[p["visit"]] = {**{k: safe(str(p.get(k, ""))) for k in FIELDS}, "minutes": str(p["minutes"])}
rows = sorted(visits.values(), key=lambda r: r["came"])
FILE.parent.mkdir(mode=0o700, exist_ok=True)
with os.fdopen(os.open(FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, FIELDS); w.writeheader(); w.writerows(rows)
people = defaultdict(list)
for r in rows:
    people[r["email"]].append(r)
local = lambda t: datetime.fromisoformat(t.replace("Z", "+00:00")).astimezone().strftime("%d %b %H:%M")
print(f"{len(people)} people, {len(rows)} visits\n")
if people:
    print(f"{'Name':<16}{'Email':<34}{'Visits':>6}{'Minutes':>9}   Last came")
for email, v in sorted(people.items(), key=lambda kv: kv[1][-1]["came"], reverse=True):
    print(f"{v[-1]['name'][:15]:<16}{email[:33]:<34}{len(v):>6}{sum(float(x['minutes']) for x in v):>9.0f}   {local(v[-1]['came'])}")
print(f"\nEvery visit: {FILE}")
