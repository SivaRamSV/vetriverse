"""The town's spend switch. A Cloud Billing budget for the Vetri World project publishes its spend to Pub/Sub
every so often; this function reads it.

- Spend reaches STOP_FRACTION of the budget: the brain restarts with TOWN_CLOSED=<this month>. The town can
  still be watched from above, but nobody can sign in or talk, so no more AI is spent.
- A new month starts (spend is back under the line): TOWN_CLOSED is removed and the town opens again.

It may only change the one Cloud Run service (roles/run.developer on it) and run it as the brain's own account.
Open it by hand:  gcloud run services update vetri-town-brain --region asia-south1 --remove-env-vars TOWN_CLOSED
"""
import base64
import json
import os
import time

import functions_framework
from google.cloud import run_v2

NAME = f"projects/{os.environ['PROJECT']}/locations/{os.environ['REGION']}/services/{os.environ['SERVICE']}"
STOP_FRACTION = float(os.environ.get("STOP_FRACTION", "0.8"))


def decide(cost, budget, closed, month):
    """'close', 'open' or None. closed is the month the town was closed in ('' when open)."""
    if budget <= 0:
        return None
    if cost >= STOP_FRACTION * budget:
        return None if closed else "close"
    return "open" if closed and closed != month else None   # spend is back under the line only because the month changed


@functions_framework.cloud_event
def guard(cloud_event):
    msg = json.loads(base64.b64decode(cloud_event.data["message"]["data"]).decode())
    cost, budget = float(msg.get("costAmount", 0)), float(msg.get("budgetAmount", 0))
    month = time.strftime("%Y-%m", time.gmtime())
    client = run_v2.ServicesClient()
    service = client.get_service(name=NAME)
    env = list(service.template.containers[0].env)
    closed = next((e.value for e in env if e.name == "TOWN_CLOSED"), "")
    action = decide(cost, budget, closed, month)
    print(f"spend {cost} of {budget} {msg.get('currencyCode', '')}; closed={closed or 'no'}; action={action or 'none'}")
    crossed = msg.get("alertThresholdExceeded")   # the highest budget step passed this month (0.5, 0.75, 1.0), if any
    if crossed:
        # one line per budget message; the alert policies (spend-alerts.sh) text the owner at most once a day per step
        print(json.dumps({"severity": "WARNING", "alert": "town-spend", "step": round(float(crossed) * 100),
                          "message": f"Vetriverse spend {cost:.0f} of {budget:.0f} {msg.get('currencyCode', '')} "
                                     f"(passed {round(float(crossed) * 100)}%)"}))
    if not action:
        return
    env = [e for e in env if e.name != "TOWN_CLOSED"]
    if action == "close":
        env.append(run_v2.EnvVar(name="TOWN_CLOSED", value=month))
    del service.template.containers[0].env[:]
    service.template.containers[0].env.extend(env)
    client.update_service(service=service).result(timeout=240)
    print(("CLOSED the town for " + month) if action == "close" else "OPENED the town again")
