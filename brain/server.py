"""The town's brain server. The Godot town talks to it over plain HTTP.

    python server.py            # http://localhost:8765, Gemini if you're signed in to Google Cloud
    TOWN_MODE=offline python server.py

Endpoints:
    GET  /health                        -> {"ok": true, "brain": "gemini-3.8-flash"}
    POST /talk {visitor_id, name, text} -> {"reply", "did", "bill", "brain"}   (Annachi)
    POST /guide {visitor_id, name, text, where} -> {"reply", "brain"}            (Vetri, the guide)
    GET  /vetri?after=ID                -> what's happening in the shop: Vetri, packing, deliveries

It uses only Python's standard library plus the vetri package (pip install -e ../../vetri-grocery-agent).
"""
from __future__ import annotations

import base64
import json
import logging
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from annachi import Annachi
from guide import Guide
from staff import Staff
from voice import Voice
from minds import Minds
from shop_life import ShopLife
from vetri.config import Settings
from vetri.db import Database
from vetri.shop import Shop

log = logging.getLogger("town")
HERE = Path(__file__).resolve().parent
ALLOWED_ORIGINS = os.environ.get("TOWN_ORIGINS", "*")   # set to https://sivaramsv.com when it's public
MAX_BODY = 4000


class Gate:
    """Keeps the town small and the AI bill safe.

    - At most MAX_VISITORS people in town at once (seen in the last 10 minutes). Others get a polite "town is full".
    - Each visitor: at most MAX_PER_VISIT messages, and not faster than one every MIN_GAP seconds.
    - The whole town: at most DAILY_LIMIT AI messages a day, whatever happens.
    """
    MAX_VISITORS = int(os.environ.get("TOWN_MAX_VISITORS", 100))
    MAX_PER_VISIT = int(os.environ.get("TOWN_MAX_MESSAGES", 40))
    MIN_GAP = float(os.environ.get("TOWN_MIN_GAP", 1.5))
    DAILY_LIMIT = int(os.environ.get("TOWN_DAILY_LIMIT", 3000))
    ACTIVE_FOR = 600

    def __init__(self):
        self.seen, self.count, self.last = {}, {}, {}
        self.day, self.today = time.strftime("%Y-%m-%d"), 0
        self.lock = threading.Lock()

    def check(self, visitor_id):
        """None if the message may go to the AI, otherwise the reason to show the visitor."""
        now = time.time()
        with self.lock:
            if time.strftime("%Y-%m-%d") != self.day:
                self.day, self.today, self.count = time.strftime("%Y-%m-%d"), 0, {}
            for v, t in list(self.seen.items()):
                if now - t > self.ACTIVE_FOR:
                    del self.seen[v]
            if visitor_id not in self.seen and len(self.seen) >= self.MAX_VISITORS:
                return "The town is full right now. Please come back in a few minutes."
            if self.today >= self.DAILY_LIMIT:
                return "Everyone in town is resting for today. Please come back tomorrow."
            if self.count.get(visitor_id, 0) >= self.MAX_PER_VISIT:
                return "That's all the talking for this visit. Thank you for coming! Come back another day."
            if now - self.last.get(visitor_id, 0) < self.MIN_GAP:
                return "One moment, please. Say it again in a second."
            self.seen[visitor_id] = now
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
    voice = voice or Voice(None)
    staff = staff or Staff(None, life)
    class Handler(BaseHTTPRequestHandler):
        server_version = "OurTown/0.1"

        def log_message(self, fmt, *args):
            log.debug(fmt, *args)

        def _send(self, code, data):
            body = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.send_header("access-control-allow-origin", ALLOWED_ORIGINS)
            self.send_header("access-control-allow-headers", "content-type")
            self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self._send(204, {})

        def do_GET(self):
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
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path.startswith("/phone") and life:
                m = re.search(r"visitor_id=([A-Za-z0-9-]{1,20})", self.path)
                return self._send(200, life.phone_thread(m.group(1)) if m else {"messages": []})
            self._send(404, {"error": "not found"})

        def do_POST(self):
            if self.path not in ("/talk", "/guide", "/phone", "/staff", "/speak") or (self.path == "/guide" and not guide) \
                    or (self.path == "/phone" and not life):
                return self._send(404, {"error": "not found"})
            size = int(self.headers.get("content-length") or 0)
            if size <= 0 or size > MAX_BODY:
                return self._send(413, {"error": "message too long"})
            try:
                data = json.loads(self.rfile.read(size))
                visitor_id = str(data["visitor_id"])[:20]
                name = re.sub(r"[^\w .'-]", "", str(data.get("name", "")))[:30].strip() or "Visitor"
                text = str(data["text"]).strip()[:500]
            except (ValueError, KeyError, TypeError):
                return self._send(400, {"error": "send visitor_id, name and text"})
            if not text:
                return self._send(400, {"error": "say something"})
            if not re.fullmatch(r"[A-Za-z0-9-]{1,20}", visitor_id):
                return self._send(400, {"error": "bad visitor id"})
            if self.path == "/speak":
                if not voice.may_speak(text):
                    return self._send(403, {"error": "only what the town's people said"})
                try:
                    audio, mime = voice.speak(str(data.get("who", "")), text)
                    return self._send(200, {"audio": base64.b64encode(audio).decode(), "mime": mime})
                except Exception as e:
                    return self._send(503, {"error": str(e)[:300]})
            refused = gate.check(visitor_id)
            if refused:
                return self._send(200, {"reply": refused, "did": [], "brain": "gate", "limited": True})
            log.info("%s (%s) to %s: %s", name, visitor_id, self.path[1:], text)
            if self.path == "/phone":
                try:
                    return self._send(200, life.phone_send(visitor_id, name, text))
                except Exception as e:   # too many messages waiting, and the like
                    return self._send(200, {**life.phone_thread(visitor_id), "note": str(e)})
            if self.path == "/staff":
                who = str(data.get("who", "")).lower()
                answer = staff.talk(who, visitor_id, name, text)
                voice.remember(answer["reply"])
                voice.prepare(who, answer["reply"])
                log.info("Reply (%s): %s", who, answer["reply"])
                return self._send(200, answer)
            if self.path == "/guide":
                where = re.sub(r"[^\w .,'-]", "", str(data.get("where", "")))[:80] or "on the bazaar road"
                answer = guide.talk(visitor_id, name, text, where)
            else:
                answer = annachi.talk(visitor_id, name, text)
            log.info("Reply: %s", answer["reply"])
            voice.remember(answer.get("reply", ""))
            voice.prepare("guide" if self.path == "/guide" else "annachi", answer.get("reply", ""))
            self._send(200, answer)

    return Handler


SCREENS_PORT = int(os.environ.get("TOWN_SCREENS_PORT", 8766))
TOWN_PAGE = os.environ.get("TOWN_PAGE_ORIGINS", "http://localhost:8123 http://127.0.0.1:8123")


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

    from fastapi.responses import HTMLResponse, JSONResponse
    from vetri.api import STATIC
    # The Episode 1 app's demo buttons (Sunday rush, reset the shop) don't belong in the town: hidden, and switched off.
    page = (STATIC / "index.html").read_text(encoding="utf-8").replace(
        "</head>", "<style>.demo{display:none!important}</style></head>")
    page_headers = {"cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "same-origin",
                    "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                                               f"frame-ancestors 'self' {TOWN_PAGE}"}

    @app.middleware("http")
    async def show_inside_the_town(request, call_next):
        path = request.url.path
        if path.startswith("/api/demo/") and request.method != "GET":
            return JSONResponse({"detail": "Not available in the town"}, status_code=404)
        if request.method == "GET" and not path.startswith(("/api/", "/assets/")) and path not in ("/healthz", "/readyz"):
            return HTMLResponse(page, headers=page_headers)
        response = await call_next(request)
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
    db_url = os.environ.get("TOWN_DATABASE_URL", f"sqlite:///{HERE / 'town.db'}")
    db = Database(db_url)
    model = choose_model()
    from vetri.models import SampleModel
    life = ShopLife(Shop(db), model or SampleModel(1.0))
    annachi = Annachi(Shop(db), model, life)
    life.start()
    life.minds = Minds(model, life)
    life.minds.start()
    start_screens(db_url, model or SampleModel(1.0), host)
    server = ThreadingHTTPServer((host, port), make_handler(annachi, life, Guide(model), staff=Staff(model, life), voice=Voice(model)))
    log.info("Town brain running at http://%s:%d (Annachi and Vetri: %s)", host, port, annachi.brain)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
