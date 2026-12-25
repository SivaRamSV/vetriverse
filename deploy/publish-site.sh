#!/bin/bash
# Copies the town into your website (projects/town), pointed at the hosted brain, and pushes it to GitHub Pages.
set -euo pipefail
cd "$(dirname "$0")"
grep -q '^GOOGLE_CLIENT_ID=' settings.local || grep -E '^(GOOGLE_CLIENT_ID|ALLOWED_EMAILS|MAX_PER_PERSON)=' settings.example >> settings.local   # new settings
source settings.local
[ -n "${BRAIN_URL:-}" ] || { echo "Run ./deploy/deploy-brain.sh first (BRAIN_URL is empty)"; exit 1; }
TOWN="$(cd .. && pwd)"; DEST="$SITE_REPO/projects/vetriverse"
mkdir -p "$DEST"
rsync -a --delete --exclude 'serve.py' --exclude '*.command' --exclude 'index-street-test.html' "$TOWN/web/" "$DEST/"
# the page may only talk to the hosted brain (its security policy names this computer's brain while testing)
sed -i '' "s|http://127.0.0.1:8765 http://127.0.0.1:8766|$BRAIN_URL|g" "$DEST/index.html"
cp "$(pwd)/vetriverse-cover.jpg" "$DEST/cover.jpg"
printf "// The hosted brain (Cloud Run), and Google sign-in for talking to the people.\nwindow.TOWN_BRAIN = '%s';\nwindow.TOWN_GOOGLE_CLIENT_ID = '%s';\n" "$BRAIN_URL" "${GOOGLE_CLIENT_ID:-}" > "$DEST/js/config.js"
cd "$SITE_REPO"
git pull --rebase --autostash -q || true
# the old address (projects/town) now just forwards to the new one, keeping the ?key=... part
if [ -d projects/town/js ]; then git rm -r -q projects/town; fi
mkdir -p projects/town
cat > projects/town/index.html <<'HTML'
<!DOCTYPE html><meta charset="utf-8"><title>Vetriverse</title>
<script>location.replace('../vetriverse/' + location.search + location.hash);</script>
<a href="../vetriverse/">Vetriverse has moved here</a>
HTML
python3 "$TOWN/deploy/add-project-card.py" index.html   # the Vetriverse card in the Projects section
git add projects/vetriverse projects/town index.html
git status --short projects index.html | head -20
read -r -p "Push the town to $SITE/projects/vetriverse now? [y/N] " ok
[ "$ok" = "y" ] || { echo "Not pushed. The files are ready in $DEST"; exit 0; }
git commit -m "Vetriverse: the town at /projects/vetriverse, and a Projects section" || true
git pull --rebase --autostash   # the website updates itself (new videos and articles), so take those first
git push
echo "Live in a minute or two at $SITE/projects/vetriverse/  (open it with your ?key=... link to talk)"
