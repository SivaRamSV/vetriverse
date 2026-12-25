#!/bin/bash
# The town's spend switch: a budget for the Vetri World project -> Pub/Sub -> a Cloud Function that closes the town
# (watch from above only, no sign-in, no AI) at STOP_FRACTION of the budget, and opens it again next month.
# Same idea as Hermes's budget guard (~/mydevenv/harness/deploy/guard.sh). Safe to run again.
# Usage: ./deploy/spend-guard.sh      (GUARD_BUDGET in settings.local, in rupees)
set -euo pipefail
cd "$(dirname "$0")"; source settings.local
: "${GUARD_BUDGET:?Put GUARD_BUDGET=<rupees a month> in settings.local}"
STOP_FRACTION=${GUARD_STOP_FRACTION:-0.8}
BILLING=${BILLING_ACCOUNT:-$(gcloud billing projects describe "$PROJECT" --billing-project="$PROJECT" --format='value(billingAccountName)' 2>/dev/null || true)}; BILLING=${BILLING#billingAccounts/}   # BILLING_ACCOUNT in settings.local, or asked from Google
[ -n "$BILLING" ] || { echo "Can't find the project's billing account (turn on the Cloud Billing API, or set BILLING= here)"; exit 1; }
GSA=town-guard@$PROJECT.iam.gserviceaccount.com
BRAIN_SA=town-brain@$PROJECT.iam.gserviceaccount.com
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1/5  Services"
gcloud services enable pubsub.googleapis.com cloudfunctions.googleapis.com eventarc.googleapis.com billingbudgets.googleapis.com --project="$PROJECT"
gcloud pubsub topics describe town-budget --project="$PROJECT" >/dev/null 2>&1 || gcloud pubsub topics create town-budget --project="$PROJECT"

say "2/5  The switch's own account, allowed to change only the brain"
gcloud iam service-accounts describe "$GSA" --project="$PROJECT" >/dev/null 2>&1 || \
  { gcloud iam service-accounts create town-guard --display-name="Town spend switch" --project="$PROJECT"; sleep 8; }
gcloud run services add-iam-policy-binding "$SERVICE" --region="$REGION" --project="$PROJECT" \
  --member="serviceAccount:$GSA" --role=roles/run.developer >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$BRAIN_SA" --project="$PROJECT" \
  --member="serviceAccount:$GSA" --role=roles/iam.serviceAccountUser >/dev/null   # a new revision runs as the brain's account

say "3/5  The function"
gcloud functions deploy town-guard --gen2 --project="$PROJECT" --region="$REGION" \
  --runtime=python312 --source=guard --entry-point=guard --trigger-topic=town-budget --service-account="$GSA" \
  --memory=256Mi --max-instances=1 --timeout=300s \
  --set-env-vars="PROJECT=$PROJECT,REGION=$REGION,SERVICE=$SERVICE,STOP_FRACTION=$STOP_FRACTION" --quiet
gcloud run services add-iam-policy-binding town-guard --region="$REGION" --project="$PROJECT" \
  --member="serviceAccount:$GSA" --role=roles/run.invoker >/dev/null   # without this, Pub/Sub deliveries get 401

say "4/5  The budget (this project only), telling the function"
if gcloud billing budgets list --billing-account=$BILLING --format='value(displayName)' | grep -qx "town-cap-$PROJECT"; then
  echo "Budget town-cap-$PROJECT is already there (change its amount in the console: Billing > Budgets)."
else
  gcloud billing budgets create --billing-account=$BILLING --display-name="town-cap-$PROJECT" \
    --budget-amount="${GUARD_BUDGET}INR" --filter-projects="projects/$PROJECT" \
    --threshold-rule=percent=0.5 --threshold-rule=percent=0.75 --threshold-rule=percent=1.0 \
    --notifications-rule-pubsub-topic="projects/$PROJECT/topics/town-budget"
fi

say "5/5  Done"
echo "The town closes at $(python3 -c "print(round($GUARD_BUDGET*$STOP_FRACTION))") rupees of spend in a month and opens again next month."
echo "Open it by hand: gcloud run services update $SERVICE --region $REGION --project $PROJECT --remove-env-vars TOWN_CLOSED"
