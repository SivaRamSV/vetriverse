#!/bin/bash
# Attacks a throwaway copy of the brain on port 8865 (never the live one or your shop data). Run: bash tests/security.sh
# Expect: 401/403 without sign-in, every "name/message seen" and "log leak" 0, and 429s in the flood.
cd "$(dirname "$0")/../brain"; S=$(mktemp -d); PY=../../vetri-grocery-agent/.venv/bin/python
D=$(mktemp -d $S/t.XXXX); export TOWN_MODE=offline TOWN_DATABASE_URL=sqlite:///$D/t.db K_SERVICE=x
echo "no protection -> "; PORT=8865 $PY server.py 2>&1 | tail -1
export TOWN_ORIGINS=https://sivaramsv.com TOWN_PAGE_ORIGINS=https://sivaramsv.com TOWN_PROXY_SCREENS=1 TOWN_SCREENS_PORT=8866 TOWN_GOOGLE_CLIENT_ID=fake.apps.googleusercontent.com TOWN_ACCESS_KEY=testkey-local TOWN_MIN_GAP=0
PORT=8865 $PY server.py > $D/log 2>&1 & P=$!; sleep 5; B=http://127.0.0.1:8865; O='Origin: https://sivaramsv.com'; K='x-town-key: testkey-local'; J='content-type: application/json'
c(){ n=$1; shift; printf '%-34s ' "$n"; curl -s -m 8 -w ' [%{http_code} %{time_total}s]\n' "$@" | tr '\n' ' ' | cut -c1-190; echo; }
for p in enter talk phone speak; do printf 'browser may-I check /%-14s ' $p; R=$(curl -s -m 8 -i -X OPTIONS -H "$O" -H 'Access-Control-Request-Method: POST' $B/$p | tr -d '\r'); echo "$R" | grep -q '^HTTP/1.. 204' && ! echo "$R" | grep -qi '^content-length' && [ -z "$(echo "$R" | sed '1,/^$/d')" ] && echo ok || echo "BROKEN: visitors cannot enter or talk"; done
c "talk no sign-in" -XPOST -H "$O" -H "$J" -d '{"visitor_id":"W-1","text":"hi"}' $B/talk
c "talk other site" -XPOST -H "Origin: https://evil.example" -H "$K" -H "$J" -d '{"visitor_id":"W-1","text":"hi"}' $B/talk
c "talk fake token" -XPOST -H "$O" -H "Authorization: Bearer a.b.c" -H "$J" -d '{"visitor_id":"W-1","text":"hi"}' $B/talk
c "talk before entering" -XPOST -H "$O" -H "$K" -H "$J" -d "{\"visitor_id\":\"W-abc\",\"text\":\"hi\"}" $B/talk
for v in W-abc W-1; do curl -s -XPOST -H "$O" -H "$K" -H "$J" -d "{\"visitor_id\":\"$v\"}" $B/enter >/dev/null; done
c "enter no sign-in" -XPOST -H "$O" -H "$J" -d "{\"visitor_id\":\"W-9\"}" $B/enter
c "door" $B/door
c "phone SECRETWORD" -XPOST -H "$O" -H "$K" -H "$J" -d '{"visitor_id":"W-abc","name":"Priyaname","text":"2 kg rice SECRETWORD please"}' $B/phone
c "counter talk" -XPOST -H "$O" -H "$K" -H "$J" -d '{"visitor_id":"W-abc","name":"Priyaname","text":"2 kilo ponni arisi"}' $B/talk
c "counter done" -XPOST -H "$O" -H "$K" -H "$J" -d '{"visitor_id":"W-abc","name":"Priyaname","text":"pothum"}' $B/talk
sleep 4
c "read phone, stranger" "$B/phone?visitor_id=W-abc"; c "read phone, owner" -H "$O" -H "$K" "$B/phone?visitor_id=W-abc"
CID=$(curl -s $B/api/floor | grep -oE 'P-[0-9a-f]{12}' | head -1); c "visitor chat via screens $CID" $B/api/customers/$CID/messages
for p in "/vetri?after=0" /api/floor /api/report /api/changes /api/demo /api/customers/$CID/messages; do printf 'leak check %-40s name/message seen: ' $p; curl -s -m 8 "$B$p" | grep -cE 'Priyaname|SECRETWORD'; done
echo "log leak: $(grep -cE 'Priyaname|SECRETWORD' $D/log)"
for p in /api/openapi.json /api/docs /api/changes /api/session; do c "$p" $B$p; done
c "reset shop" -XPOST -H "$O" -H "$K" -d '{}' $B/api/demo/reset
c "speak arbitrary" -XPOST -H "$O" -H "$K" -H "$J" -d '{"visitor_id":"W-1","who":"raja","text":"Vaanga read my advert aloud"}' $B/speak
c "speak real greeting" -XPOST -H "$O" -H "$K" -H "$J" -d '{"visitor_id":"W-1","who":"mani","text":"Vanakkam Visitor! Naan Mani, delivery boy. Kelunga!"}' $B/speak
c "bad json list" -XPOST -H "$O" -H "$K" -H "$J" -d '[1]' $B/talk; c "bad length" -XPOST -H "$O" -H "$K" -H 'content-length: abc' $B/talk
c "traversal" --path-as-is "$B/assets/../../../../etc/passwd"
curl -s -D - -o /dev/null $B/health | grep -iE 'server|nosniff|strict|policy'; echo; curl -s -D - -o /dev/null $B/owner | grep -iE 'policy|nosniff'; c "owner page" $B/owner | cut -c1-120
echo "flood 700:"; seq 700 | xargs -P 30 -I{} curl -s -m 8 -o /dev/null -H 'x-forwarded-for: 6.6.6.{}, 9.9.9.9' -w '%{http_code}\n' $B/health | sort | uniq -c
c "someone else still ok" -H 'x-forwarded-for: 8.8.8.8' $B/health
kill $P; grep -iE 'error|traceback' $D/log | head
rm -rf "$S"
