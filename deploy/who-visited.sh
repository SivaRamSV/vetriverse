#!/bin/bash
# Who came to the town, how many times and for how long. Run it at least once a month: Google keeps the log for 30 days,
# and each run adds the visits to visitors/visits.csv on this Mac. Private: never put that file on the website.
set -euo pipefail
cd "$(dirname "$0")"; source settings.local
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND jsonPayload.event=\"town-visit\"" \
  --project="$PROJECT" --freshness=31d --format=json | python3 who_visited.py
