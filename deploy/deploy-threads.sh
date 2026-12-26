#!/bin/bash
# Puts Town Threads, the textile shop (../../vetri-textile-agent), on Google Cloud Run, next to the town's brain.
# Run it from Terminal BEFORE ./deploy/deploy-brain.sh:  ./deploy/deploy-threads.sh
# Safe to run again. Visitors never call it directly: its screens are open to look at, and only the brain, holding the
# shared key from Secret Manager, may send it a message (after the brain's sign-in, door and limits).
set -euo pipefail
cd "$(dirname "$0")"
source settings.local
TOWN="$(cd .. && pwd)"; SHOP="$(cd "$TOWN/.." && pwd)/vetri-textile-agent"
[ -f "$SHOP/Dockerfile" ] || { echo "Can't find the textile shop at $SHOP"; exit 1; }
THREADS=${THREADS_SERVICE:-town-threads}
SA="town-threads@$PROJECT.iam.gserviceaccount.com"; BRAIN_SA="town-brain@$PROJECT.iam.gserviceaccount.com"
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1/4  The shop's own identity (no key file), allowed to use Gemini"
gcloud iam service-accounts describe "$SA" --project="$PROJECT" >/dev/null 2>&1 || \
  gcloud iam service-accounts create town-threads --display-name="Town Threads" --project="$PROJECT"
for role in roles/aiplatform.user roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None >/dev/null
done

say "2/4  The key the brain and the shop share, kept in Secret Manager"
if ! gcloud secrets describe town-threads-key --project="$PROJECT" >/dev/null 2>&1; then
  openssl rand -hex 24 | tr -d '\n' | gcloud secrets create town-threads-key --data-file=- --project="$PROJECT"
fi
for who in "$SA" "$BRAIN_SA"; do
  gcloud secrets add-iam-policy-binding town-threads-key --member="serviceAccount:$who" \
    --role=roles/secretmanager.secretAccessor --project="$PROJECT" >/dev/null
done

say "3/4  Building and starting it on Cloud Run (a few minutes the first time)"
# One instance at most: Vetri's chats and the demo shop live in that instance's memory.
gcloud run deploy "$THREADS" --source="$SHOP" --region="$REGION" --project="$PROJECT" \
  --service-account="$SA" --allow-unauthenticated \
  --min-instances=0 --max-instances=1 --cpu=1 --memory=1Gi --timeout=120 --concurrency=20 \
  --set-env-vars="^@^VETRI_PROJECT=$PROJECT@VETRI_TOWN_PAGE=$SITE" \
  --set-secrets="VETRI_TOWN_KEY=town-threads-key:latest" --quiet
URL=$(gcloud run services describe "$THREADS" --region="$REGION" --project="$PROJECT" --format='value(status.url)')
grep -q '^THREADS_URL=' settings.local || echo 'THREADS_URL=' >> settings.local
sed -i '' "s|^THREADS_URL=.*|THREADS_URL=$URL|" settings.local

say "4/4  Checks"
printf 'Screens open to look at:         '; curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/shop"
printf 'A message without the key (403): '; curl -s -o /dev/null -w '%{http_code}\n' -X POST "$URL/api/reset"
say "Done"
echo "Town Threads: $URL"
echo "Next: ./deploy/deploy-brain.sh (it passes visitors' messages to Town Threads), then ./deploy/make-repo.sh"
