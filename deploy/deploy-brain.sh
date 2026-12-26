#!/bin/bash
# Puts the town's brain on Google Cloud Run. Run it from Terminal:  ./deploy/deploy-brain.sh   (after deploy-threads.sh)
# Safe to run again: each step checks what's already there. No keys are created or stored anywhere:
# the brain runs as its own Google service account, allowed to use Vertex AI (Gemini) and Text-to-Speech.
set -euo pipefail
cd "$(dirname "$0")"
[ -f settings.local ] || cp settings.example settings.local
grep -q '^GOOGLE_CLIENT_ID=' settings.local || grep -E '^(GOOGLE_CLIENT_ID|ALLOWED_EMAILS|MAX_PER_PERSON)=' settings.example >> settings.local   # new settings
source settings.local
THREADS_URL=${THREADS_URL:-}   # set by deploy-threads.sh; empty: the brain runs without Town Threads
TOWN="$(cd .. && pwd)"; VETRI="$(cd "$TOWN/.." && pwd)/vetri-grocery-agent"
[ -d "$VETRI/src/vetri" ] || { echo "Can't find Vetri at $VETRI"; exit 1; }
SA="town-brain@$PROJECT.iam.gserviceaccount.com"
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1/7  Project $PROJECT"
NEW=0
if ! gcloud projects describe "$PROJECT" >/dev/null 2>&1; then
  gcloud projects create "$PROJECT" --name="Vetri World"; NEW=1
fi
BILLING=""
if [ "$NEW" = 1 ]; then   # billing is only linked once, when the project is new (later runs skip it)
  BILLING=$(gcloud billing projects describe "$BILLING_FROM" --format='value(billingAccountName)' --billing-project="$PROJECT")
  [ -n "$BILLING" ] || { echo "No billing account on $BILLING_FROM"; exit 1; }
  gcloud billing projects link "$PROJECT" --billing-account="${BILLING#billingAccounts/}" >/dev/null
else
  echo "Project already set up; billing already linked."
fi

say "2/7  Switching on the services it needs"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  aiplatform.googleapis.com texttospeech.googleapis.com secretmanager.googleapis.com billingbudgets.googleapis.com \
  --project="$PROJECT"

say "3/7  The brain's own identity (no key file)"
gcloud iam service-accounts describe "$SA" --project="$PROJECT" >/dev/null 2>&1 || \
  gcloud iam service-accounts create town-brain --display-name="Vetri World brain" --project="$PROJECT"
for role in roles/aiplatform.user roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None >/dev/null
done

say "4/7  The private-test key, kept in Secret Manager"
if ! gcloud secrets describe town-access-key --project="$PROJECT" >/dev/null 2>&1; then
  openssl rand -hex 12 | tr -d '\n' | gcloud secrets create town-access-key --data-file=- --project="$PROJECT"
fi
gcloud secrets add-iam-policy-binding town-access-key --member="serviceAccount:$SA" \
  --role=roles/secretmanager.secretAccessor --project="$PROJECT" >/dev/null

say "5/7  Packing the brain (town brain + Vetri)"
BUILD=$(mktemp -d)
cp Dockerfile "$BUILD/"
rsync -a --exclude '__pycache__' --exclude '*.db*' --exclude '*.command' "$TOWN/brain/" "$BUILD/brain/"
rsync -a --exclude '.venv' --exclude '.git' --exclude 'node_modules' --exclude '__pycache__' --exclude '*.db*' --exclude '.env*' \
  "$VETRI/" "$BUILD/vetri-src/"

# keep the spend switch's decision: a closed town stays closed when the brain is published again (deploy/spend-guard.sh)
CLOSED=$(gcloud run services describe "$SERVICE" --region="$REGION" --project="$PROJECT" --format=json 2>/dev/null | python3 -c 'import json,sys
try: print(next((e.get("value","") for e in json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env",[]) if e["name"]=="TOWN_CLOSED"),""))
except Exception: print("")' || true)
[ -n "$CLOSED" ] && echo "The town is closed by the spend switch ($CLOSED); it stays closed."
say "6/7  Building and starting it on Cloud Run (takes a few minutes the first time)"
gcloud run deploy "$SERVICE" --source="$BUILD" --region="$REGION" --project="$PROJECT" \
  --service-account="$SA" --allow-unauthenticated \
  --min-instances=0 --max-instances=1 --cpu=1 --memory=1Gi --timeout=120 --concurrency=40 \
  --set-env-vars="^@^TOWN_ORIGINS=$SITE@TOWN_PAGE_ORIGINS=$SITE@TOWN_DAILY_LIMIT=$DAILY_LIMIT@TOWN_MAX_VISITORS=$MAX_VISITORS@TOWN_MAX_MESSAGES=${MAX_PER_PERSON:-25}@TOWN_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}@TOWN_ALLOWED_EMAILS=${ALLOWED_EMAILS:-}${CLOSED:+@TOWN_CLOSED=$CLOSED}${THREADS_URL:+@TOWN_THREADS_URL=$THREADS_URL}" \
  --set-secrets="TOWN_ACCESS_KEY=town-access-key:latest${THREADS_URL:+,TOWN_THREADS_KEY=town-threads-key:latest}" --quiet
URL=$(gcloud run services describe "$SERVICE" --region="$REGION" --project="$PROJECT" --format='value(status.url)')
sed -i '' "s|^BRAIN_URL=.*|BRAIN_URL=$URL|" settings.local
rm -rf "$BUILD"

say "7/7  Budget alert"
if [ -n "$BILLING" ]; then
  CUR=$(gcloud billing accounts describe "${BILLING#billingAccounts/}" --format='value(currencyCode)' 2>/dev/null || true)
  case "$CUR" in INR) AMOUNT=3000INR ;; USD) AMOUNT=35USD ;; *) AMOUNT="" ;; esac
  if [ -n "$AMOUNT" ] && ! gcloud billing budgets list --billing-account="${BILLING#billingAccounts/}" --format='value(displayName)' 2>/dev/null | grep -qx "Vetri World"; then
    gcloud billing budgets create --billing-account="${BILLING#billingAccounts/}" --display-name="Vetri World" \
      --budget-amount="$AMOUNT" --filter-projects="projects/$PROJECT" \
      --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 || echo "(Couldn't make the budget alert; add one in the console under Billing > Budgets.)"
  fi
else
  echo "Budget alert was set up on the first run."
fi

KEY=$(gcloud secrets versions access latest --secret=town-access-key --project="$PROJECT")
say "Done"
echo "Brain:  $URL   (check: $URL/health)"
echo "Your private link, once the site is published:"
echo "   $SITE/?key=$KEY"
echo "Next: ./deploy/make-repo.sh (pushing the repo rebuilds the town page)"
