"""The town's brain server. The Godot town talks to it over plain HTTP.

    python server.py            # http://localhost:8765, Gemini if you're signed in to Google Cloud
    TOWN_MODE=offline python server.py

Endpoints:
    GET  /health                        -> {"ok": true, "brain": "gemini-3.8-flash"}
    POST /talk {visitor_id, name, text, greeted?} -> {"reply", "did", "bill", "brain"}   (Annachi)
    POST /guide {visitor_id, name, text, where, greeted?} -> {"reply", "brain"}            (Vetri, the guide)
    GET  /vetri?after=ID                -> what's happening in the shop: Vetri, packing, deliveries
    POST /threads {visitor_id, name, text, via} -> {"reply", "cards"}   (Vetri at Town Threads: WhatsApp, or the floor)
    GET  /threads/...                   -> Town Threads' own screens, view-only

It uses only Python's standard library plus the vetri package (pip install -e ../../vetri-grocery-agent).
"""
from __future__ import annotations

import hmac
import asyncio
import base64
import hashlib
import json
import logging
import os
import re
import urllib.error
import urllib.request
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import world   # first: it makes the town fictional before anything else reads the shop's names
from annachi import Annachi
from door import Door
from visits import Visits
from guide import Guide
from staff import Staff
from voice import Voice
from minds import Minds
from shop_life import ShopLife
from vetri.config import Settings
from vetri.db import Database
from vetri.shop import Shop, ShopError

log = logging.getLogger("town")
HERE = Path(__file__).resolve().parent
ALLOWED_ORIGINS = os.environ.get("TOWN_ORIGINS", "*")   # on the web: https://sivaramsv.com
ACCESS_KEY = os.environ.get("TOWN_ACCESS_KEY", "")         # private test: only visitors with the secret link may talk (kept in Secret Manager)
PROXY_SCREENS = os.environ.get("TOWN_PROXY_SCREENS") == "1"   # on Cloud Run there's one port: Vetri's screens are served through this one
GOOGLE_CLIENT_ID = os.environ.get("TOWN_GOOGLE_CLIENT_ID", "")   # Google sign-in: talking needs a signed-in Google account
# Town Threads, the textile shop: its own small service (vetri-textile-agent). Only this brain holds its key, so visitors reach
# its Vetri only through the sign-in, the door and the limits here; its screens are open to look at.
THREADS_URL = os.environ.get("TOWN_THREADS_URL", "http://127.0.0.1:8040").rstrip("/")
THREADS_KEY = os.environ.get("TOWN_THREADS_KEY", "")
ALLOWED_EMAILS = {e.strip().lower() for e in os.environ.get("TOWN_ALLOWED_EMAILS", "").split(",") if e.strip()}   # optional: a private list
_tokens: dict = {}   # verified sign-ins, so each message doesn't re-check with Google
_tokens_lock = threading.Lock()


class _GoogleKeys:
    """Google's public keys, fetched once an hour instead of for every sign-in check (a flood of fake tokens then costs nothing)."""
    def __init__(self):
        self.kept, self.lock = {}, threading.Lock()

    def __call__(self, url, method="GET", **kw):
        from google.auth.transport import requests as greq
        with self.lock:
            hit = self.kept.get(url)
            if hit and hit[0] > time.time():
                return hit[1]
            answer = greq.Request()(url, method=method, **{**kw, "timeout": 10})
            if answer.status == 200:
                self.kept[url] = (time.time() + 3600, answer)
            return answer


_google_keys = _GoogleKeys()


def signed_in(token: str):
    """The Google account behind a sign-in token (checked against Google's keys and our client id), or None."""
    if not token or len(token) > 4096:
        return None
    now = time.time()
    with _tokens_lock:
        hit = _tokens.get(token)
        if hit and hit["exp"] > now:
            return hit
    try:
        from google.oauth2 import id_token
        info = id_token.verify_oauth2_token(token, _google_keys, GOOGLE_CLIENT_ID)
    except Exception as e:
        log.info("sign-in refused: %s", str(e)[:120])
        return None
    if not info.get("email_verified"):
        return None
    who = {"id": "g" + str(info["sub"])[-19:], "email": str(info.get("email", "")).lower(), "name": info.get("given_name") or "", "exp": float(info["exp"])}
    with _tokens_lock:
        if len(_tokens) > 5000:
            _tokens.clear()
        _tokens[token] = who
    return who


# The spend switch (deploy/guard): when the month's budget is nearly used up, the brain restarts with TOWN_CLOSED=1.
# The town can still be watched from above; nobody can walk in, sign in or talk, so no more AI is spent.
CLOSED = os.environ.get("TOWN_CLOSED", "") not in ("", "0")
CLOSED_SAYS = "The town is resting for now: its AI budget for the month is used up. You can still watch it from above."
ONLINE = bool(os.environ.get("K_SERVICE"))   # set by Cloud Run
BRAIN_PATHS = ("/health", "/vetri", "/godown", "/phone", "/talk", "/guide", "/staff", "/speak", "/door", "/enter", "/leave", "/threads")
MAX_BODY = 4000


class Gate:
    """Keeps the town small and the AI bill safe.

    - How many people may be in town, and for how long, is the Door's job (door.py). Only people inside can talk.
    - Each visitor: at most MAX_PER_VISIT messages, and not faster than one every MIN_GAP seconds.
    - The whole town: at most DAILY_LIMIT AI messages a day, whatever happens.
    """
    MAX_PER_VISIT = int(os.environ.get("TOWN_MAX_MESSAGES", 40))
    MIN_GAP = float(os.environ.get("TOWN_MIN_GAP", 1.5))
    DAILY_LIMIT = int(os.environ.get("TOWN_DAILY_LIMIT", 3000))
    PER_MINUTE = int(os.environ.get("TOWN_PER_MINUTE", 600))
    # Each message to Town Threads' Vetri costs several AI calls (searching, choosing, replying), so it has its own, lower limits.
    SHOP_PER_VISIT = int(os.environ.get("TOWN_THREADS_PER_VISIT", 12))
    SHOP_DAILY = int(os.environ.get("TOWN_THREADS_DAILY", 300))

    def __init__(self):
        self.count, self.last = {}, {}
        self.voices, self.calls, self.minute = {}, {}, 0
        self.day, self.today = time.strftime("%Y-%m-%d"), 0
        self.shop, self.shop_today = {}, 0
        self.lock = threading.Lock()

    def shop_check(self, visitor_id):
        """Town Threads' own limits, on top of check(). None if the message may go, otherwise the reason."""
        with self.lock:
            if self.shop_today >= self.SHOP_DAILY:
                return "Town Threads has closed its WhatsApp for today. Please come back tomorrow."
            if self.shop.get(visitor_id, 0) >= self.SHOP_PER_VISIT:
                return "That's all the messages to Town Threads for this visit. Thank you for shopping!"
            self.shop[visitor_id] = self.shop.get(visitor_id, 0) + 1
            self.shop_today += 1
            return None

    def may_hear(self, visitor_id):
        """Speech costs money too: a few spoken lines for every message, and the same kind of daily limit for the town."""
        with self.lock:
            if self.voices.get(visitor_id, 0) >= self.MAX_PER_VISIT * 3 or sum(self.voices.values()) >= self.DAILY_LIMIT * 3:
                return False
            self.voices[visitor_id] = self.voices.get(visitor_id, 0) + 1
            return True

    def too_fast(self, address):
        """More than PER_MINUTE requests of any kind from one address in a minute is a script, not a visitor."""
        minute = int(time.time() // 60)
        with self.lock:
            if minute != self.minute:
                self.minute, self.calls = minute, {}
            self.calls[address] = self.calls.get(address, 0) + 1
            return self.calls[address] > self.PER_MINUTE

    def check(self, visitor_id):
        """None if the message may go to the AI, otherwise the reason to show the visitor."""
        now = time.time()
        with self.lock:
            if time.strftime("%Y-%m-%d") != self.day:
                self.day, self.today, self.count, self.voices, self.last = time.strftime("%Y-%m-%d"), 0, {}, {}, {}
                self.shop, self.shop_today = {}, 0
            if self.today >= self.DAILY_LIMIT:
                return "Everyone in town is resting for today. Please come back tomorrow."
            if self.count.get(visitor_id, 0) >= self.MAX_PER_VISIT:
                return "That's all the talking for this visit. Thank you for coming! Come back another day."
            if now - self.last.get(visitor_id, 0) < self.MIN_GAP:
                return "One moment, please. Say it again in a second."
            self.last[visitor_id] = now
            self.count[visitor_id] = self.count.get(visitor_id, 0) + 1
            self.today += 1
            return None


def choose_model():
    if os.environ.get("TOWN_MODE") == "offline":
        return None
    try:
        from vetri.models import GeminiModel
        s = Settings()
        model = GeminiModel.from_gcloud(s.project, s.location, s.model)
        return model
    except Exception as e:
        log.warning("No Gemini (%s). Annachi will answer offline, with simple word matching.", e)
        return None


def make_handler(annachi: Annachi, life: ShopLife | None = None, guide: Guide | None = None, gate: Gate | None = None,
                 staff=None, voice=None):
    gate = gate or Gate()
    door = Door()
    visits = Visits()
    voice = voice or Voice(None)
    staff = staff or Staff(None, life)
    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version = "OurTown", ""
        timeout = 20   # a connection that sends nothing is closed

        def end_headers(self):
            sent = b"".join(getattr(self, "_headers_buffer", [])).lower()
            for k, v in (("x-content-type-options", "nosniff"), ("referrer-policy", "same-origin"),
                         ("strict-transport-security", "max-age=31536000") if ONLINE else ("", ""),
                         ("content-security-policy", f"default-src 'none'; frame-ancestors 'self' {TOWN_PAGE}")):
                if k and b"\r\n" + k.encode() + b":" not in sent:
                    self.send_header(k, v)
            super().end_headers()

        def _address(self):
            return (self.headers.get("x-forwarded-for") or self.client_address[0]).split(",")[-1].strip() if ONLINE else ""

        def _busy(self):
            """True (and answered) if this address is flooding us. On Cloud Run the last address in the list is the one Google saw."""
            if not ONLINE:
                return False
            if gate.too_fast(self._address()):
                self._send(429, {"error": "too many requests", "reply": "One moment, please. Try again in a minute."})
                return True
            return False

        def log_message(self, fmt, *args):
            log.debug(fmt, *args)

        def _send(self, code, data):
            body = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.send_header("access-control-allow-origin", ALLOWED_ORIGINS)
            self.send_header("access-control-allow-headers", "content-type, x-town-key, authorization")
            self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            # the browser's "may I?" before each message. It must have no body at all: with one, Google's servers turn it into a 502
            # and nobody can enter or talk.
            self.send_response(204)
            self.send_header("access-control-allow-origin", ALLOWED_ORIGINS)
            self.send_header("access-control-allow-headers", "content-type, x-town-key, authorization")
            self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
            self.send_header("access-control-max-age", "3600")
            self.end_headers()

        def _who(self, reading=False):
            """Who may spend Gemini calls: (identity, None), or (None, reason). Only from the town's own page; then the owner's
            secret key, or a signed-in Google account (each account has its own daily limit)."""
            if not reading and ALLOWED_ORIGINS != "*" and self.headers.get("origin", "") not in ALLOWED_ORIGINS.split():
                return None, "not from the town's page"
            if ACCESS_KEY and hmac.compare_digest(self.headers.get("x-town-key", "").encode(), ACCESS_KEY.encode()):
                return "", None
            if GOOGLE_CLIENT_ID:
                auth = self.headers.get("authorization", "")
                acct = signed_in(auth[7:].strip() if auth.lower().startswith("bearer ") else "")
                if not acct:
                    return None, "signin"
                if ALLOWED_EMAILS and acct["email"] not in ALLOWED_EMAILS:
                    return None, "private"
                return acct["id"], None
            if ACCESS_KEY:
                return None, "private"
            return "", None

        def _note(self, got, left=False):
            """For the owner's private list of visitors (visits.py). Only signed-in Google accounts."""
            auth = self.headers.get("authorization", "")
            who = signed_in(auth[7:].strip()) if GOOGLE_CLIENT_ID and auth.lower().startswith("bearer ") else None
            if who and got.get("ok"):
                visits.seen(who, max(0, door.STAY - got["seconds_left"]), left)

        def _allowed(self):
            return self._who()[0] is not None

        def _proxy(self, body=None):
            """Pass a request through to Vetri's screens (same container, port SCREENS_PORT)."""
            req = urllib.request.Request(f"http://127.0.0.1:{SCREENS_PORT}{self.path}", data=body, method=self.command,
                                         headers={k: v for k, v in self.headers.items() if k.lower() in ("content-type", "accept")})
            try:
                resp = urllib.request.urlopen(req, timeout=20)
                code, headers, data = resp.status, resp.headers, resp.read()
            except urllib.error.HTTPError as e:
                code, headers, data = e.code, e.headers, e.read()
            except Exception:
                return self._send(502, {"error": "screens unavailable"})
            self.send_response(code)
            for k in ("content-type", "cache-control", "content-security-policy", "x-content-type-options", "referrer-policy"):
                for v in headers.get_all(k) or []:
                    self.send_header(k, v)
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _threads_screens(self):
            """Town Threads' screens and photos, passed through for looking only (GET). Its own server refuses changes without the key."""
            rest = self.path[len("/threads"):] or "/"
            if rest == "/" and self.path == "/threads":   # the screens use relative paths: they need the trailing slash
                self.send_response(301)
                self.send_header("location", "/threads/")
                self.send_header("content-length", "0")
                return self.end_headers()
            if not re.fullmatch(r"/[A-Za-z0-9._/-]*(\?[A-Za-z0-9=&._-]*)?", rest) or ".." in rest:
                return self._send(404, {"error": "not found"})
            try:
                resp = urllib.request.urlopen(urllib.request.Request(THREADS_URL + rest, headers={"accept": self.headers.get("accept", "*/*")}), timeout=15)
                code, headers, data = resp.status, resp.headers, resp.read()
            except urllib.error.HTTPError as e:
                code, headers, data = e.code, e.headers, e.read()
            except Exception:
                return self._send(502, {"error": "Town Threads is not answering"})
            self.send_response(code)
            for k in ("content-type", "cache-control"):
                if headers.get(k):
                    self.send_header(k, headers[k])
            self.send_header("content-security-policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                                                        f"frame-ancestors 'self' {TOWN_PAGE}")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _threads_chat(self, visitor_id, name, text, via="whatsapp"):
            """A visitor's WhatsApp message to Town Threads, or their question as the salesman on the shop floor.
            The shop knows them only as T-<a hash>, never their account."""
            if via not in ("whatsapp", "floor"):
                return self._send(400, {"error": "bad request"})
            refused = gate.shop_check(visitor_id)
            if refused:
                return self._send(200, {"reply": refused, "cards": [], "limited": True})
            body = json.dumps({"via": via, "customer_id": "T-" + hashlib.sha256(visitor_id.encode()).hexdigest()[:12],
                               "name": name, "text": text}).encode()
            req = urllib.request.Request(THREADS_URL + "/api/chat", data=body, method="POST",
                                         headers={"content-type": "application/json", "x-town-key": THREADS_KEY})
            try:
                got = json.loads(urllib.request.urlopen(req, timeout=110).read())
            except Exception as e:
                log.warning("Town Threads didn't answer (%s)", e)
                return self._send(200, {"reply": "Town Threads isn't answering right now. Please try again in a minute.", "cards": []})
            keep = ("id", "title", "pays", "price", "rack", "count", "free", "reason")
            cards = [{k: c.get(k) for k in keep} | {"photo": "/threads/photos/" + c["photo"]} for c in got.get("cards", [])
                     if re.fullmatch(r"[A-Za-z0-9-]+\.(png|jpg|jpeg|webp)", str(c.get("photo", "")))]
            log.info("Town Threads replied (%d characters)", len(got.get("reply", "")))
            return self._send(200, {"reply": got.get("reply", ""), "cards": cards, "brain": "Town Threads"})

        def do_GET(self):
            if self._busy():
                return
            if self.path == "/threads" or self.path.startswith("/threads/"):
                return self._threads_screens()
            if PROXY_SCREENS and not self.path.startswith(BRAIN_PATHS):
                return self._proxy()
            if self.path == "/health":
                return self._send(200, {"ok": True, "brain": annachi.brain})
            if self.path.startswith("/vetri") and life:
                m = re.search(r"after=(\d+)", self.path)
                return self._send(200, life.feed(int(m.group(1)) if m else 0))
            if self.path.split("?")[0] == "/godown":     # the godown tablet's app (live from /vetri)
                body = (HERE / "godown.html").read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; "
                                                            f"img-src 'self' data:; frame-ancestors 'self' {TOWN_PAGE}")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path.split("?")[0] == "/door":
                m = re.search(r"ticket=([A-Za-z0-9-]{8,24})(?:&|$)", self.path)
                if CLOSED:
                    return self._send(200, {"places": door.PLACES, "inside": 0, "minutes": round(door.STAY / 60), "open": False, "closed": True})
                return self._send(200, door.look(m.group(1) if m else "", "join=1" in self.path, self._address()))
            if self.path.startswith("/phone") and life:
                account, why = self._who(reading=True)   # only the person themself may read their messages
                if account is None:
                    return self._send(401, {"error": why, "messages": []})
                if account:
                    return self._send(200, life.phone_thread(account))
                m = re.search(r"visitor_id=([A-Za-z0-9-]{1,20})(?:&|$)", self.path)
                return self._send(200, life.phone_thread(m.group(1)) if m else {"messages": []})
            self._send(404, {"error": "not found"})

        def do_POST(self):
            if self._busy():
                return
            if PROXY_SCREENS and not self.path.startswith(BRAIN_PATHS):
                return self._send(403, {"error": "the shop's screens are view-only here"})   # visitors look at Vetri's app; only the town drives the shop
            account, why = self._who()
            if account is None:
                if why == "signin":
                    return self._send(401, {"error": "signin", "reply": "Please sign in with Google to talk to the people of the town."})
                return self._send(403, {"error": why, "reply": "Talking is in a private test right now. You can still explore the town."})
            if CLOSED and self.path != "/leave":
                return self._send(503, {"error": "closed", "closed": True, "reply": CLOSED_SAYS})
            at_the_door = self.path in ("/enter", "/leave")
            if not at_the_door and self.path not in ("/talk", "/guide", "/phone", "/staff", "/speak", "/threads") or (self.path == "/guide" and not guide) \
                    or (self.path == "/phone" and not life):
                return self._send(404, {"error": "not found"})
            length = self.headers.get("content-length") or ""
            size = int(length) if length.isdigit() else 0
            if size <= 0 or size > MAX_BODY:
                return self._send(413, {"error": "message too long"})
            try:
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError
                visitor_id = str(data["visitor_id"])[:20]
                name = re.sub(r"[^\w .'-]", "", str(data.get("name", "")))[:30].strip() or "Visitor"
                text = "-" if at_the_door else str(data["text"]).strip()[:500]
                greeted = str(data.get("greeted", "")).strip()[:200]   # the greeting the page showed when the chat opened
            except (ValueError, KeyError, TypeError):
                return self._send(400, {"error": "send visitor_id, name and text"})
            if not text:
                return self._send(400, {"error": "say something"})
            if not re.fullmatch(r"[A-Za-z0-9-]{1,20}", visitor_id):
                return self._send(400, {"error": "bad visitor id"})
            if account:   # a signed-in Google account: limits and memory follow the account, not the browser tab
                visitor_id = account
            if self.path == "/enter":
                got = door.enter(visitor_id, str(data.get("ticket", ""))[:24])
                self._note(got)
                return self._send(200, got)
            if self.path == "/leave":
                if door.is_inside(visitor_id):
                    self._note(door.enter(visitor_id), left=True)
                door.leave(visitor_id)
                return self._send(200, {"ok": True})
            if not door.is_inside(visitor_id):
                return self._send(403, {"error": "outside", "reply": "You are not in the town right now. Walk in first, then we can talk."})
            if self.path == "/speak":
                if str(data.get("who", "")) == "guide" or not voice.may_speak(text):   # Vetri chats in text only
                    return self._send(403, {"error": "only what the town's people said"})
                if not gate.may_hear(visitor_id):
                    return self._send(429, {"error": "that is enough talking for today"})
                try:
                    audio, mime = voice.speak(str(data.get("who", "")), text)
                    return self._send(200, {"audio": base64.b64encode(audio).decode(), "mime": mime})
                except Exception as e:
                    log.warning("voice failed: %s", e)
                    return self._send(503, {"error": "no voice right now"})
            refused = gate.check(visitor_id)
            if refused:
                return self._send(200, {"reply": refused, "did": [], "brain": "gate", "limited": True})
            log.info("a visitor to %s (%d characters)", self.path[1:], len(text))   # not who they are or what they said
            if self.path == "/threads":
                return self._threads_chat(visitor_id, name, text, str(data.get("via") or "whatsapp"))
            if self.path == "/phone":
                try:
                    return self._send(200, life.phone_send(visitor_id, name, text))
                except Exception as e:   # too many messages waiting, and the like
                    return self._send(200, {**life.phone_thread(visitor_id), "note": str(e) if isinstance(e, ShopError) else "The message didn't go through. Please try again."})
            if self.path == "/staff":
                who = str(data.get("who", "")).lower()
                answer = staff.talk(who, visitor_id, name, text, greeted)
                voice.remember(answer["reply"])
                voice.prepare(who, answer["reply"])
                log.info("%s replied (%d characters)", who, len(answer["reply"]))
                return self._send(200, answer)
            if self.path == "/guide":
                where = re.sub(r"[^\w .,'-]", "", str(data.get("where", "")))[:80] or "on the bazaar road"
                answer = guide.talk(visitor_id, name, text, where, greeted)
            else:
                answer = annachi.talk(visitor_id, name, text, greeted)
            log.info("replied (%d characters)", len(answer["reply"]))
            voice.remember(answer.get("reply", ""))
            if self.path != "/guide": voice.prepare("annachi", answer.get("reply", ""))   # Vetri chats in text; no voice for it
            self._send(200, answer)

    return Handler


SCREENS_PORT = int(os.environ.get("TOWN_SCREENS_PORT", 8766))
TOWN_PAGE = os.environ.get("TOWN_PAGE_ORIGINS", "http://localhost:8123 http://127.0.0.1:8123")


SCREEN_DATA = re.compile(r"/api/(session|floor|changes|report|demo|customers/[^/]+/messages|orders/.+|alerts/.+|messages|ask)")   # what the tablets use; no API docs


def hide_visitors(floor):
    """The shop's data as anyone may see it: what visitors wrote, and what Vetri wrote back, taken out."""
    from shop_life import private, shop_name
    for j in floor["jobs"]:
        if private(j["customer_id"]):
            j.update(message="(private message)", understood="A visitor's WhatsApp message", steps=[])
            for a in j["alerts"]:
                a["note"] = "Needs Annachi's okay"
        elif j["customer_id"].startswith("V-"):
            j["message"] = "Order from the counter"
    for c in floor["customers"]:
        if c["id"][:2] in ("P-", "V-"):
            c["name"] = f"Visitor {c['id'][-3:]}" if not re.fullmatch(r"[PV]-[0-9a-f]{12}", c["id"]) else shop_name(c["id"])
            c["last_message"] = "(private message)" if private(c["id"]) else "Order from the counter"
    return floor


def start_screens(db_url, model, host):
    """Vetri's real screens from Episode 1 (owner, packing, delivery), on the same shop database as the town,
    so the tablets in the shop show exactly the app from the demo. The town's own loop does the work
    (workers=0); these screens only show it, live. Allowed inside the town page only."""
    try:
        import uvicorn
        from vetri.agent import Agent
        from vetri.api import create_app
        from vetri.auth import Auth
    except ImportError as e:
        log.warning("Vetri's screens are off (%s). The tablets show the town's own view.", e)
        return
    sdb = Database(db_url)
    app = create_app(sdb, model, Agent(Shop(sdb), model), Auth(), workers=0)

    from fastapi.responses import HTMLResponse, JSONResponse, Response
    from vetri.api import STATIC
    # Visitors only watch the staff's app. Its message box, question box and work buttons are Annachi's, Raja's and Mani's: hidden,
    # because the town refuses them anyway. A visitor orders from their own phone or at the counter.
    VIEW_ONLY = (".glass form,.glass .sample,.ask,h3:has(+.ask),.screen .button{display:none!important}.pick{pointer-events:none}"
                 ".glass::after{content:'Customers write from their own phones. To order, use the Phone button in the town.';display:block;"
                 "padding:10px 14px;background:#f0f0f0;color:#6f6359;font-size:12.5px;text-align:center}")
    # On tablets and phones the app is one long page you scroll, with every card at its full height (they used to squash together).
    SMALL_SCREENS = ("@media (max-width:1000px),(max-height:640px){html,body,#root,.app{height:auto!important;min-height:100%}"
                     ".screen{height:auto!important;overflow:visible!important;align-items:start}"
                     ".card{max-height:78vh!important;min-height:240px!important}}"   # each card scrolls by itself; the page scrolls between cards
                     "@media (max-width:1000px){.app{display:block!important}aside{position:sticky;top:0;z-index:5;padding-right:110px!important}}"
                     "@media (min-width:640px) and (max-width:1000px){.counter,.two{grid-template-columns:1fr 1fr!important}"
                     ".counter .card{height:calc(50vh - 42px);min-height:260px!important}}")
    # The Episode 1 app's demo buttons (Sunday rush, reset the shop) don't belong in the town: hidden, and switched off.
    page = (STATIC / "index.html").read_text(encoding="utf-8").replace(
        "</head>", "<style>.demo,a[href*='google.com/maps']{display:none!important}" + VIEW_ONLY + SMALL_SCREENS + "</style></head>")
    page_headers = {"cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "same-origin",
                    "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                                               f"frame-ancestors 'self' {TOWN_PAGE}"}

    app_js = world.fictional((STATIC / "assets" / "app.js").read_text(encoding="utf-8")).replace("Reconnecting\\u2026", "Updates every 3 seconds")   # it asks again by itself, see /api/changes

    @app.middleware("http")
    async def show_inside_the_town(request, call_next):
        path = request.url.path
        if path.startswith("/api/demo/") and request.method != "GET":
            return JSONResponse({"detail": "Not available in the town"}, status_code=404)
        if request.method == "GET" and not path.startswith(("/api/", "/assets/")) and path not in ("/healthz", "/readyz"):
            return HTMLResponse(page, headers=page_headers)
        if path == "/assets/app.js":
            return Response(app_js, media_type="text/javascript", headers={"cache-control": "no-cache", "x-content-type-options": "nosniff"})
        if path.startswith("/api/") and not SCREEN_DATA.fullmatch(path):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        if path == "/api/changes":   # answer at once and let the screen ask again, instead of holding a line open for every viewer
            latest = await asyncio.to_thread(sdb.last_change)
            return Response(f"retry: 3000\ndata: {latest}\n\n", media_type="text/event-stream", headers={"cache-control": "no-store"})
        if re.match(r"/api/customers/[PV]-", path):   # a visitor's own chat
            return JSONResponse({"messages": [], "typing": False})
        response = await call_next(request)
        if path == "/api/floor" and response.status_code == 200:
            floor = json.loads(b"".join([part async for part in response.body_iterator]))
            return JSONResponse(hide_visitors(floor), headers={"cache-control": "no-store"})
        if "x-frame-options" in response.headers:
            del response.headers["x-frame-options"]
        csp = response.headers.get("content-security-policy")
        if csp:
            response.headers["content-security-policy"] = csp + f"; frame-ancestors 'self' {TOWN_PAGE}"
        return response

    def run():
        uvicorn.run(app, host=host, port=SCREENS_PORT, log_level="warning")
    threading.Thread(target=run, name="screens", daemon=True).start()
    log.info("Vetri's screens running at http://%s:%d (owner, packing, delivery)", host, SCREENS_PORT)


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    port = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else 8765))
    host = os.environ.get("TOWN_HOST", "127.0.0.1")
    if ONLINE and (ALLOWED_ORIGINS == "*" or not (GOOGLE_CLIENT_ID or ACCESS_KEY)):
        sys.exit("On the web the brain needs TOWN_ORIGINS, and Google sign-in or the private key. Not starting without them.")
    db_url = os.environ.get("TOWN_DATABASE_URL", f"sqlite:///{HERE / 'town.db'}")
    db = Database(db_url)
    world.settle(db)
    model = choose_model()
    from vetri.models import SampleModel
    life = ShopLife(Shop(db), model or SampleModel(1.0))
    annachi = Annachi(Shop(db), model, life)
    life.start()
    life.minds = Minds(model, life)
    life.minds.start()
    start_screens(db_url, model or SampleModel(1.0), "127.0.0.1")   # only reachable through this server, or locally
    server = ThreadingHTTPServer((host, port), make_handler(annachi, life, Guide(model), staff=Staff(model, life), voice=Voice(model)))
    log.info("Town brain running at http://%s:%d (Annachi and Vetri: %s)", host, port, annachi.brain)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
