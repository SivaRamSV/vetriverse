# The spend switch: the guard's decision, and the brain when the town is closed. Run: python3 tests/closed.py
import json, os, sys, threading, types, urllib.request, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
fake = types.ModuleType("functions_framework"); fake.cloud_event = lambda f: f; sys.modules["functions_framework"] = fake
gc = types.ModuleType("google.cloud"); gc.run_v2 = types.SimpleNamespace(); sys.modules.setdefault("google", types.ModuleType("google")); sys.modules["google.cloud"] = gc
os.environ.update(PROJECT="p", REGION="r", SERVICE="s")
sys.path.insert(0, str(root / "deploy/guard")); from main import decide
ok = []
def check(n, v): ok.append(v); print(("PASS " if v else "FAIL ") + n)
check("under the line: nothing", decide(100, 1000, "", "2026-12") is None)
check("crosses 80%: close", decide(800, 1000, "", "2026-12") == "close")
check("already closed: nothing", decide(900, 1000, "2026-12", "2026-12") is None)
check("new month, spend reset: open", decide(5, 1000, "2026-12", "2027-01") == "open")
check("same month, cost dips: stays closed", decide(10, 1000, "2026-12", "2026-12") is None)
sys.path.insert(0, str(root / "brain")); os.environ["TOWN_ORIGINS"] = "https://sivaramsv.com"
import server
server.CLOSED = True
class L: brain = "x"
s = server.ThreadingHTTPServer(("127.0.0.1", 8872), server.make_handler(L())); threading.Thread(target=s.serve_forever, daemon=True).start()
def call(p, body=None):
    r = urllib.request.Request("http://127.0.0.1:8872" + p, json.dumps(body).encode() if body else None, {"content-type": "application/json", "Origin": "https://sivaramsv.com"})
    try: x = urllib.request.urlopen(r, timeout=5); return x.status, json.load(x)
    except urllib.error.HTTPError as e: return e.code, json.load(e)
st, d = call("/door?ticket=abcdefgh12"); check("door says closed", st == 200 and d.get("closed") and not d.get("open"))
for p in ("/enter", "/talk", "/phone", "/guide", "/staff"):
    st, d = call(p, {"visitor_id": "W-1", "name": "x", "text": "hi"}); check(f"{p} refused while closed", st == 503 and d.get("closed"))
st, _ = call("/leave", {"visitor_id": "W-1"}); check("/leave still works", st != 503)
sys.exit(0 if all(ok) else 1)
