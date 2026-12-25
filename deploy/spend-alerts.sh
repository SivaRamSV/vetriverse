#!/bin/bash
# Texts the owner when the town's spend passes each budget step. The spend switch (guard/main.py) logs a
# "town-spend" line for every budget message past a step; these log alerts send it to the verified SMS channel
# named "Vetriverse spend alerts" (add it once in Cloud Monitoring > Alerting > Edit notification channels > SMS).
# At most one text a day per step while spend stays above it. Safe to run again: it replaces the three policies.
# Uses the Monitoring API with your gcloud login, so no extra gcloud components are needed.
set -euo pipefail
cd "$(dirname "$0")"; source settings.local
PROJECT="$PROJECT" BUDGET="${GUARD_BUDGET:-2000}" TOKEN="$(gcloud auth print-access-token)" python3 - <<'PY'
import json, os, urllib.parse, urllib.request
P, B, T = os.environ["PROJECT"], int(os.environ["BUDGET"]), os.environ["TOKEN"]
API = f"https://monitoring.googleapis.com/v3/projects/{P}"
def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": f"Bearer {T}", "Content-Type": "application/json", "x-goog-user-project": P})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"{}")
ch = [c["name"] for c in call("GET", "/notificationChannels").get("notificationChannels", [])
      if c.get("type") == "sms" and c.get("displayName") == "Vetriverse spend alerts"]
if not ch:
    raise SystemExit("No SMS channel named 'Vetriverse spend alerts' yet. Add and verify it in Cloud Monitoring first.")
names = {50: f"Vetriverse spend passed ₹{B // 2:,}", 75: f"Vetriverse spend passed ₹{B * 3 // 4:,}",
         100: f"Vetriverse closed: spend reached ₹{B:,}"}
existing = call("GET", "/alertPolicies").get("alertPolicies", [])
for step, name in names.items():
    for p in existing:
        if p.get("displayName") == name:
            urllib.request.urlopen(urllib.request.Request("https://monitoring.googleapis.com/v3/" + p["name"], method="DELETE",
                                   headers={"Authorization": f"Bearer {T}", "x-goog-user-project": P}))
    call("POST", "/alertPolicies", {
        "displayName": name, "combiner": "OR",
        "conditions": [{"displayName": name, "conditionMatchedLog": {"filter":
            'resource.type="cloud_run_revision" AND resource.labels.service_name="town-guard" '
            f'AND jsonPayload.alert="town-spend" AND jsonPayload.step={step}'}}],
        "alertStrategy": {"notificationRateLimit": {"period": "86400s"}, "autoClose": "86400s"},
        "documentation": {"content": f"{name} this month. At ₹{B:,} the town closes to sign-in by itself and reopens next month.",
                          "mimeType": "text/markdown"},
        "notificationChannels": ch})
    print("alert ready:", name)
PY
