#!/bin/bash
# Puts Vetriverse in its own public GitHub repo (SivaRamSV/vetriverse) and publishes the town from it:
# GitHub Pages builds web/ and serves it at https://$ADDRESS (see deploy/pages/pages.yml).
# Run from Terminal:  ./deploy/make-repo.sh     (safe to run again: it syncs and pushes the latest)
set -euo pipefail
cd "$(dirname "$0")"
grep -q '^GOOGLE_CLIENT_ID=' settings.local || grep -E '^(GOOGLE_CLIENT_ID|ALLOWED_EMAILS|MAX_PER_PERSON)=' settings.example >> settings.local
source settings.local
TOWN="$(cd .. && pwd)"; REPO="$(cd "$TOWN/.." && pwd)/vetri-world"; GH_REPO=SivaRamSV/vetriverse
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1/3  Copying the code into $REPO (never: local settings, the visitor list, the shop database, the handover notes)"
mkdir -p "$REPO"
rsync -a --delete --exclude '.git' --exclude 'settings.local' --exclude 'visitors/' --exclude '*.db*' --exclude '*.csv' \
  --exclude '__pycache__' --exclude '.DS_Store' --exclude 'godot' --exclude 'web-test' --exclude 'HANDOVER.md' \
  --exclude 'README.md' --exclude 'LICENSE' --exclude '.gitignore' --exclude 'docs/' --exclude '.github' "$TOWN/" "$REPO/"
ADDRESS=${TOWN_ADDRESS:-vetriverse.sivaramsv.com}
mkdir -p "$REPO/.github/workflows"
sed -e "s|__BRAIN_URL__|$BRAIN_URL|" -e "s|__GOOGLE_CLIENT_ID__|$GOOGLE_CLIENT_ID|" -e "s|__ADDRESS__|$ADDRESS|" \
  "$TOWN/deploy/pages/pages.yml" > "$REPO/.github/workflows/pages.yml"
[ -f "$REPO/LICENSE" ] || cp "$TOWN/../vetri-grocery-agent/LICENSE" "$REPO/LICENSE"
cp "$TOWN/deploy/repo-readme.md" "$REPO/README.md"
for line in 'settings.local' 'visitors/' '*.db' '*.db-shm' '*.db-wal' '*.csv' '.env' '__pycache__/' '.DS_Store'; do grep -qxF "$line" "$REPO/.gitignore" 2>/dev/null || echo "$line" >> "$REPO/.gitignore"; done

say "2/3  Checking nothing secret or personal is in it (the files and every past commit)"
cd "$REPO"
PATTERN='GOCSPX-|AIza[0-9A-Za-z_-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"|client_secret|[A-Za-z0-9._%+-]+@(gmail|live|outlook|yahoo)\.com|[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}'
BAD=$(grep -rIlE "$PATTERN" --exclude-dir=.git --exclude=make-repo.sh . || true)   # this script holds the pattern itself
OLD=$(git log -p --all 2>/dev/null | grep -v "^[-+ ]PATTERN=" | grep -cE "$PATTERN" || true); [ "${OLD:-0}" = 0 ] || BAD="$BAD (and $OLD lines in past commits)"
KEYV=$(gcloud secrets versions access latest --secret=town-access-key --project="$PROJECT" 2>/dev/null || true)
[ -n "$KEYV" ] && BAD="$BAD $(grep -rIl --exclude-dir=.git "$KEYV" . || true)"
if [ -n "$(echo $BAD | tr -d ' ')" ]; then echo "Stopped: these files look like they hold a secret: $BAD"; exit 1; fi
echo "Clean: no keys, passwords, emails, billing ids or the private link."

[ -n "${DRY:-}" ] && { echo "DRY=1: copied and checked, not pushed."; exit 0; }
say "3/3  Commit and push to github.com/$GH_REPO (public: the code people can read)"
git add -A
git commit -q -m "Vetriverse: the town, its brain, and how it's deployed" || echo "(nothing new to commit)"
if ! git remote get-url origin >/dev/null 2>&1; then
  if command -v gh >/dev/null; then
    gh repo create "$GH_REPO" --public --source=. --remote=origin --description "A town in your browser where AI agents run the shops." --homepage "https://$ADDRESS/" --push
  else
    echo "Create an empty public repo named 'vetriverse' at https://github.com/new (no README), then run:"
    echo "  cd \"$REPO\" && git remote add origin https://github.com/$GH_REPO.git && git push -u origin main"
    exit 0
  fi
else
  git pull --rebase -q || true
  git push
fi
echo; echo "https://github.com/$GH_REPO  ->  the town at https://$ADDRESS/ in a minute or two"
