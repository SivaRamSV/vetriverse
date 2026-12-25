# The owner's list of visitors. Run: python3 tests/visits.py
import json, os, pathlib, subprocess, sys, tempfile
root = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(root / "brain"))
from visits import Visits
t, out = [1_700_000_000.0], []
v = Visits(out.append, lambda: t[0]); a = {"id": "g1", "email": "a@example.com", "name": "Asha"}; b = {"id": "g2", "email": "b@example.com", "name": "=HACK()"}
for i in range(21):   # Asha: 10 minutes, checking in every 30 seconds, then closes the page
    v.seen(a, i * 30)
    if i == 4: v.seen(b, 0)
    t[0] += 30
t[0] += 3600; v.seen(a, 0); t[0] += 95; v.seen(a, 95, left=True); v.seen(a, 95, left=True)   # comes back for a minute and a half
lines = [json.loads(x) for x in out]
assert len({x["visit"] for x in lines}) == 3, "two visits by Asha, one by the other"
assert len(lines) < 16, "at most a line a minute"
with tempfile.TemporaryDirectory() as d:
    f = os.path.join(d, "v.csv"); run = lambda data: subprocess.run([sys.executable, root / "deploy/who_visited.py"], input=json.dumps(data), text=True, capture_output=True, env={**os.environ, "VISITS_FILE": f}, check=True).stdout
    run([{"jsonPayload": x} for x in lines]); s = run([])   # the second run has only the saved file
    row = next(l for l in s.splitlines() if "a@example.com" in l).split()
    assert row[2] == "2" and row[3] in ("11", "12"), row
    assert "'=HACK()" in open(f).read() and oct(os.stat(f).st_mode)[-3:] == "600"
print("visitor list: all pass")
