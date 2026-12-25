"""The Annachi Kadai's working day, running for real behind the counter.

- WhatsApp customers (Vetri's sample customers) send orders every minute or so.
- Vetri, the AI order agent from Episode 1, reads each message, checks stock and makes the bill.
- Orders Annachi takes at the counter go to Vetri too, and get billed and packed the same way.
- Raja, the shop boy, packs each order line by line, then the delivery boy rides it out.

Everything goes through Vetri's own shop code and database. The town shows it on Vetri's screen
behind the counter, and sends a scooter down the street for every order that goes out.
"""
from __future__ import annotations

import hashlib
import logging
import random
import re
import threading
import time
from collections import deque

from vetri.agent import Agent
from vetri.models import Reply
from vetri.sample_data import PRODUCTS, SAMPLES
from vetri.shop import Shop, order_no

log = logging.getLogger("town")
COUNTER = re.compile(r"\[counter ([A-Za-z0-9=.,]+)\]")
FIRST_WHATSAPP_AFTER = 15.0
WHATSAPP_EVERY = 70.0
PACK_STEP = 10.0          # seconds Raja takes per item (slow enough to watch on his tablet)
SEND_OUT_AFTER = 20.0     # packed bags wait on the rack at least this long, so visitors see the queue
COUNTER_READY_AFTER = 3.0 # a walk-in's bag goes to the counter quickly
DELIVERED_AFTER = 75.0    # one delivery trip, there and back
LORRY_EVERY = 300.0       # the wholesaler's lorry comes about every five minutes, if anything is running low
UNLOAD_STEP = 7.0         # seconds for Selvam to carry one item into the godown
LORRY_WAITS = 6.0         # the lorry stays a little after the last carton, then leaves
LOW = 0.6                 # an item is restocked when it is below 60% of a full shelf
# how Selvam says the items out loud (the way it's said in a village shop, not the English stock names)
TAMIL = {"R1": "ponni arisi", "R2": "idli arisi", "M1": "Nila paal", "S1": "sakkarai", "O1": "sunflower ennai",
         "O2": "kadalai ennai", "V1": "ravai", "C1": "thengai", "D1": "thuvaram paruppu", "T1": "tea thool",
         "P1": "Thulir sopu", "P2": "Neem sopu", "P3": "Muthu paste"}
def ta_name(pid, english):
    t = TAMIL.get(pid)
    return f"{t[0].upper() + t[1:]} · {english}" if t else english


UNIT_TA = {"kg": "kilo", "piece": "", "packet": "packet", "bottle": "bottle", "pack": "pack", "tube": "tube"}
# There is one delivery boy: he takes every bag waiting on the rack in one trip, and the next trip starts when he is back.


def plain(text: str) -> str:
    """Drop emoji, which the town's fonts can't draw. Tamil and ₹ stay."""
    text = "".join(ch for ch in str(text) if ord(ch) < 0x2190)
    return re.sub(r"\s*\n\s*", " · ", text).replace("  ", " ").strip(" ·")


class CounterAwareModel:
    """Vetri's model. Counter orders already have their items (Annachi chose them with the visitor), so Vetri
    bills them straight away. Every other message goes to the real model: Gemini, or the sample player."""

    def __init__(self, base):
        self.base = base
        self.name = base.name
        self.live = getattr(base, "live", False)
        self._history = ""

    def set_history(self, history: str):
        self._history = history or ""

    def generate(self, system, contents, tools=None):
        first = contents[0]["parts"][0]["text"]
        m = COUNTER.search(first)
        if not m:
            if self._history and contents and contents[0].get("role") == "user":
                lead = f"Earlier messages in this WhatsApp chat (oldest first):\n{self._history}\n\nLatest message:\n"
                contents = [{"role": "user", "parts": [{"text": lead + first}]}, *contents[1:]]
            return self.base.generate(system, contents, tools)
        if sum(c["role"] == "model" for c in contents) == 0:
            items = [{"item_id": k, "qty": float(v)} for k, v in (p.split("=") for p in m.group(1).split(","))]
            return Reply([{"text": "Annachi took this order at the counter. Billing it and sending it to packing."},
                          {"functionCall": {"name": "create_order", "args": {"items": items, "when": "urgent"}}}])
        return Reply([{"text": "Counter order billed and sent to packing."}])


def shop_id(kind, visitor_id):
    """A visitor's customer id in the shop: a one-way code, so a Google account number never shows on any screen."""
    return kind + hashlib.sha256(f"town:{visitor_id}".encode()).hexdigest()[:12]


def shop_name(cid):
    """Everyone in town can see the shop's screens, so visitors appear there as a number, never by name."""
    return f"Visitor {int(cid[2:8], 16) % 900 + 100}"


def private(cid):
    """A visitor's own WhatsApp: what it says is only for them."""
    return cid.startswith("P-")


class ShopLife:
    def __init__(self, shop: Shop, model):
        self.shop = shop
        self.model = CounterAwareModel(model)
        self.agent = Agent(shop, self.model)
        self.events: deque = deque(maxlen=40)
        self.deliveries: deque = deque(maxlen=10)
        self.packing = None          # what Raja is packing right now
        self.now = "Waiting for orders"
        self._next_id = 1
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._last_shop_message = self._max_message_id()
        self._samples = list(SAMPLES.items())
        self._sample_i = 0
        self._next_whatsapp = time.time() + FIRST_WHATSAPP_AFTER
        self._pack = None            # {"order": id, "lines": n, "done": k, "next": t}
        self._ready = {}             # order id -> time it was packed
        self._out = {}               # order id -> time it left
        self._walk_in = {}           # order id -> True for counter orders
        self._by = {}                # order id -> who took it out ("mani" or "selvam")
        self._lorry = None           # the wholesale lorry, while it's here
        self._next_lorry = time.time() + 45
        self.event("shop", "Annachi Kadai is open. Vetri is ready for WhatsApp orders.")

    # ---------- the feed the town shows ----------
    def event(self, kind, text):
        with self._lock:
            self.events.append({"id": self._next_id, "kind": kind, "text": plain(text), "at": time.time()})
            self._next_id += 1

    def feed(self, after=0):
        with self._lock:
            events = [e for e in self.events if e["id"] > after]
            packing, now = self.packing, self.now
        return {"events": events, "packing": packing, "deliveries": list(self.deliveries), "now": now,
                "orders": self.orders(), "vetri_brain": self.model.name, "views": self.views()}

    # ---------- what each tablet in the shop shows ----------
    def views(self):
        """Annachi's tablet (Vetri's work), Raja's packing tablet and the delivery tablet, from the shop's database."""
        now = time.time()
        with self.shop.db.read() as c:
            today = time.strftime("%Y-%m-%d")
            sold = c.one("SELECT count(*) AS n, coalesce(sum(total_paise), 0) AS p FROM orders "
                         "WHERE status != 'cancelled' AND at >= ?", today)
            asks = c.all("SELECT c.id AS cid, c.name, j.summary FROM jobs j JOIN customers c ON c.id = j.customer_id "
                         "WHERE j.status = 'needs_owner' ORDER BY j.id DESC LIMIT 3")
            notes = c.all("SELECT a.note FROM alerts a LEFT JOIN jobs j ON j.id = a.job_id WHERE a.done = 0 "
                          "AND (j.customer_id IS NULL OR j.customer_id NOT LIKE 'P-%') ORDER BY a.id DESC LIMIT 3")
            waiting = c.all("SELECT o.id, c.name, (SELECT count(*) FROM order_lines l WHERE l.order_id = o.id) AS n "
                            "FROM orders o JOIN customers c ON c.id = o.customer_id "
                            "WHERE o.status = 'packing' AND o.being_packed = 0 ORDER BY o.id LIMIT 6")
            lines = []
            if self._pack:
                lines = c.all("SELECT name, unit, shelf, qty_milli, state FROM order_lines WHERE order_id = ? "
                              "ORDER BY position", self._pack["order"])
            ready = c.all("SELECT o.id, c.name, c.area, c.id AS cid FROM orders o JOIN customers c "
                          "ON c.id = o.customer_id WHERE o.status = 'ready' ORDER BY o.id")
            out = c.all("SELECT o.id, c.name, c.area, c.id AS cid FROM orders o JOIN customers c "
                        "ON c.id = o.customer_id WHERE o.status = 'out' ORDER BY o.id")
            done = c.all("SELECT o.id, c.name, c.area FROM orders o JOIN customers c ON c.id = o.customer_id "
                         "WHERE o.status = 'delivered' AND c.id NOT LIKE 'V-%' ORDER BY o.id DESC LIMIT 4")
        qty = lambda l: f"{l['qty_milli'] / 1000:g} {l['unit']}"
        p = self._pack
        return {
            "annachi": {"orders_today": sold["n"], "sales_today": f"₹{sold['p'] / 100:g}", "now": self.now,
                        "needs_you": [f"{a['name']}: {(not private(a['cid']) and a['summary']) or 'needs your okay'}" for a in asks]
                        + [n["note"] for n in notes],
                        "orders": self.orders(8)},
            "raja": {"packing": {"order": order_no(p["order"]), "name": p["name"],
                                 "lines": [{"item": l["name"], "qty": qty(l), "shelf": l["shelf"], "state": l["state"]}
                                           for l in lines]} if p else None,
                     "waiting": [{"order": order_no(w["id"]), "name": w["name"], "items": w["n"]} for w in waiting]},
            "lorry": self.lorry_view(),
            "low": self.low_stock(),
            "stock": self.low_stock(50),
            "minds": self.minds.view() if getattr(self, "minds", None) else None,
            "delivery": {"rack": [{"order": order_no(o["id"]), "name": o["name"], "area": o["area"],
                                   "counter": o["cid"].startswith("V-")} for o in ready],
                         "on_road": [{"order": order_no(o["id"]), "name": o["name"], "area": o["area"], "by": self._by.get(o["id"], "mani"),
                                      "minutes_left": max(0, round((DELIVERED_AFTER - (now - self._out.get(o["id"], now))) / 60, 1))}
                                     for o in out if not o["cid"].startswith("V-")],
                         "delivered": [{"order": order_no(o["id"]), "name": o["name"], "area": o["area"]} for o in done]},
        }

    # ---------- the visitor's own phone: WhatsApp the shop like a real customer ----------
    def _phone_customer(self, visitor_id, name):
        cid = shop_id("P-", visitor_id)
        with self.shop.db.write() as c:
            if not c.one("SELECT id FROM customers WHERE id = ?", cid):
                c.insert("customers", id=cid, name=shop_name(cid), area="Our Town visitor", address="Bazaar Road, near the town gate",
                         landmark="Town gate", phone="-", color="#3A7BD5", usual="[]", last_week="[]")
        return cid

    def phone_send(self, visitor_id, name, text) -> dict:
        cid = self._phone_customer(visitor_id, name)
        self.shop.receive(cid, text)
        self.event("whatsapp", f"WhatsApp from {shop_name(cid)}")   # the message itself is between them and the shop
        return self.phone_thread(visitor_id)

    def phone_thread(self, visitor_id) -> dict:
        cid = shop_id("P-", visitor_id)
        with self.shop.db.read() as c:
            rows = c.all("SELECT id, sender, text FROM messages WHERE customer_id = ? ORDER BY id DESC LIMIT 30", cid)
            busy = "typing" if c.one("SELECT id FROM jobs WHERE customer_id = ? AND status IN ('queued', 'working') LIMIT 1", cid) else \
                "packing" if c.one("SELECT id FROM orders WHERE customer_id = ? AND status = 'packing' LIMIT 1", cid) else ""
        return {"busy": busy, "me": shop_name(cid), "messages": [{"id": m["id"], "from": "you" if m["sender"] == "customer" else "shop", "text": m["text"]}
                             for m in reversed(rows)]}

    STATUS = {"scheduled": "Tomorrow morning", "packing": "Waiting to pack", "confirm": "Asking the customer",
              "ready": "Packed", "out": "Out for delivery", "delivered": "Delivered", "cancelled": "Cancelled"}

    def orders(self, limit=6):
        """The latest orders, newest first, in plain words for Vetri's screen."""
        with self.shop.db.read() as c:
            rows = c.all("SELECT o.id, o.status, o.total_paise, c.name, c.id AS cid FROM orders o "
                         "JOIN customers c ON c.id = o.customer_id ORDER BY o.id DESC LIMIT ?", limit)
            out = []
            for o in rows:
                lines = c.all("SELECT name, unit, qty_milli FROM order_lines WHERE order_id = ? ORDER BY position",
                              o["id"])
                walk_in = o["cid"].startswith("V-")
                status = self.STATUS.get(o["status"], o["status"])
                p = self.packing
                if p and p["order"] == order_no(o["id"]):
                    status = f"Packing {p['done']} of {p['total']}"
                elif walk_in and o["status"] == "out":
                    status = "Ready at the counter"
                elif walk_in and o["status"] == "delivered":
                    status = "Collected"
                items = ", ".join(f"{x['name']} {x['qty_milli'] / 1000:g}{' kg' if x['unit'] == 'kg' else ''}"
                                  for x in lines)
                out.append({"order": order_no(o["id"]), "name": o["name"], "from": "Counter" if walk_in else "WhatsApp",
                            "total": f"₹{o['total_paise'] / 100:g}", "items": items, "status": status})
        return out

    # ---------- orders from the counter ----------
    def counter_order(self, visitor_id, name, bill: dict) -> dict:
        """Annachi hands a visitor's bill to Vetri. bill is item_id -> qty."""
        cid = shop_id("V-", visitor_id)
        name = shop_name(cid)
        with self.shop.db.write() as c:
            if not c.one("SELECT id FROM customers WHERE id = ?", cid):
                c.insert("customers", id=cid, name=name, area="At the counter", address="Walk-in",
                         landmark="Walk-in", phone="-", color="#E07A1F", usual="[]", last_week="[]")
        with self.shop.db.read() as c:
            names = {p["id"]: p for p in c.all("SELECT id, name, unit FROM products")}
        tag = ",".join(f"{k}={v:g}" for k, v in bill.items())
        listing = ", ".join(f"{v:g} {names[k]['unit']} {names[k]['name']}" for k, v in bill.items())
        self.shop.receive(cid, f"[counter {tag}] {name} at the counter: {listing}")
        self.event("counter", f"Annachi sent {name}'s counter order to Vetri: {listing}")
        return {"sent": True, "items": listing}

    # ---------- running ----------
    def start(self):
        threading.Thread(target=self._vetri_loop, name="vetri", daemon=True).start()
        threading.Thread(target=self._shop_loop, name="shop", daemon=True).start()

    def stop(self):
        self._stop.set()

    def _recent_chat(self, job_id, customer_id, limit=8):
        """Recent WhatsApp turns for a single visitor so Vetri remembers follow-ups without altering the vetri package."""
        if not private(customer_id):
            return ""
        with self.shop.db.read() as c:
            rows = c.all(
                "SELECT m.sender, m.text FROM messages m "
                "WHERE m.customer_id = ? AND m.id < (SELECT message_id FROM jobs WHERE id = ?) "
                "ORDER BY m.id DESC LIMIT ?",
                customer_id, job_id, limit)
        lines = []
        for r in reversed(rows):
            if COUNTER.search(r["text"]):
                continue
            who = "Customer" if r["sender"] == "customer" else "Vetri"
            lines.append(f"{who}: {r['text']}")
        return "\n".join(lines)

    def _vetri_loop(self):
        while not self._stop.is_set():
            try:
                job = self.shop.claim_job()
                if not job:
                    time.sleep(0.5)
                    continue
                counter = bool(COUNTER.search(job["text"]))
                who = job["name"]
                what = f"Reading {who}'s {'counter order' if counter else 'WhatsApp message'}…"
                with self._lock:
                    self.now = what
                self.event("vetri", "Vetri is " + what[0].lower() + what[1:])
                self.model.set_history("" if counter else self._recent_chat(job["id"], job["customer_id"]))
                try:
                    self.agent.handle(job)
                finally:
                    self.model.set_history("")
                with self._lock:
                    self.now = "Waiting for orders"
                self._report_job(job["id"], who, private(job["customer_id"]))
            except Exception:
                log.exception("Vetri's loop hit a problem")
                time.sleep(2)

    def _report_job(self, job_id, who, hidden=False):
        with self.shop.db.read() as c:
            j = c.one("SELECT status, understood FROM jobs WHERE id = ?", job_id)
            steps = c.all("SELECT text FROM steps WHERE job_id = ? ORDER BY id", job_id)
        if hidden:
            self.event("vetri", f"Vetri has read {who}'s message")
            steps = []
        elif j and j["understood"]:
            self.event("vetri", f"Vetri understood: {j['understood']}")
        for s in steps:
            self.event("vetri", "Vetri: " + s["text"])
        if j and j["status"] == "needs_owner":
            self.event("owner", f"Vetri needs Annachi's okay on {who}'s order.")

    def _shop_loop(self):
        while not self._stop.is_set():
            try:
                self._whatsapp_customers()
                self._shop_messages()
                self._packing()
                self._lorry_tick()
                self._delivery()
            except Exception:
                log.exception("The shop loop hit a problem")
            time.sleep(0.5)

    def _whatsapp_customers(self):
        if time.time() < self._next_whatsapp:
            return
        self._next_whatsapp = time.time() + WHATSAPP_EVERY
        cid, text = self._samples[self._sample_i % len(self._samples)]
        self._sample_i += 1
        with self.shop.db.read() as c:
            name = c.one("SELECT name FROM customers WHERE id = ?", cid)["name"]
        try:
            self.shop.receive(cid, text)
            self.event("whatsapp", f"WhatsApp from {name}: {text}")
        except Exception as e:
            log.info("skipped a WhatsApp message: %s", e)

    # ---------- the wholesaler's lorry: Selvam unloads it; the godown camera counts the cartons; Selvam tells Vetri what they are and Vetri records it, who updates the stock ----------
    def _lorry_tick(self):
        now = time.time()
        L = self._lorry
        if L is None:
            if now < self._next_lorry or any(self._by.get(o) == "selvam" for o in self._out):
                return       # not time yet, or Selvam is out delivering
            full = {pid: (name, unit, stock) for pid, name, unit, _p, stock, _s in PRODUCTS}
            with self.shop.db.read() as c:
                rows = c.all("SELECT id, stock_milli FROM products")
            # the lorry comes on its round anyway, bringing whatever is lowest (most below a full shelf) first
            gap = sorted(((r["stock_milli"] / (full[r["id"]][2] * 1000), r["id"]) for r in rows if r["id"] in full))
            low = [(pid, full[pid]) for frac, pid in gap if frac < LOW] or [(pid, full[pid]) for frac, pid in gap[:3] if frac < 1]
            self._next_lorry = now + LORRY_EVERY * random.uniform(0.8, 1.4)   # not like clockwork
            if not low:
                return
            items = [{"id": pid, "name": n, "unit": u, "full": st} for pid, (n, u, st) in low][:6]
            self._lorry = {"items": items, "done": [], "next": now + UNLOAD_STEP, "leave": None, "phase": "unloading", "talk": []}
            self.event("stock", f"The wholesale lorry is here with {len(items)} cartons. Selvam is unloading them into the godown.")
            return
        if L["leave"]:
            if now >= L["leave"]:
                self._lorry = None
                self.event("stock", "The lorry left. Everything is in the godown and in Vetri's records.")
            return
        if now < L["next"]:
            return
        if L["phase"] == "unloading":
            # Selvam carries one carton in; the camera over the shutter counts it
            L["done"].append(L["items"][len(L["done"])]["name"])
            L["next"] = now + UNLOAD_STEP
            if len(L["done"]) == len(L["items"]):
                L["phase"], L["next"] = "review", now + 6       # he walks over to Vetri's tablet
            return
        if L["phase"] == "review":
            # at the godown tablet: Vetri counted the cartons on camera, asks what they are; Selvam tells; Vetri records it
            n, step = len(L["items"]), len(L["talk"])
            if step == 0:
                self.event("talk", f"Vetri to Selvam: Selvam anna, camera-la {n} carton vandhadhu paathen. Idhula enna ellam irukku?")
            elif step == 1:
                said = ", ".join(f"{TAMIL.get(i['id'], i['name'])} {i['full'] - self._have(i['id']):g} {UNIT_TA.get(i['unit'], i['unit'])}".strip()
                                 for i in L["items"])
                self.event("talk", f"Selvam to Vetri: Vetri, idhu {said}.")
            elif step == 2:
                lines = []
                with self.shop.db.write() as c:
                    for it in L["items"]:
                        before = c.one("SELECT stock_milli FROM products WHERE id = ?", it["id"])["stock_milli"]
                        c.run("UPDATE products SET stock_milli = ? WHERE id = ?", it["full"] * 1000, it["id"])
                        lines.append(f"{it['name']} {before / 1000:g} to {it['full']:g}")
                self.event("talk", f"Vetri to Selvam: Seri anna, {n} carton-um purinjidhu, {n} count-um camera-oda sari. Record-la sethutten.")
                self.event("vetri", "Vetri updated the stock: " + "; ".join(lines))
                L["leave"] = now + LORRY_WAITS
            L["talk"].append(step)
            L["next"] = now + 4.5

    def _have(self, pid):
        with self.shop.db.read() as c:
            return c.one("SELECT stock_milli FROM products WHERE id = ?", pid)["stock_milli"] / 1000

    def lorry_view(self):
        L = self._lorry
        if not L:
            return {"here": False, "next_in": max(0, round(self._next_lorry - time.time()))}
        return {"here": True, "leaving": bool(L["leave"]), "phase": L["phase"] if not L["leave"] else "done",
                "done": list(L["done"]), "left": [i["name"] for i in L["items"][len(L["done"]):]],
                "bill": [ta_name(i["id"], i["name"]) for i in L["items"]]}

    def low_stock(self, n=6):
        full = {pid: (name, unit, stock) for pid, name, unit, _p, stock, _s in PRODUCTS}
        with self.shop.db.read() as c:
            rows = c.all("SELECT id, stock_milli FROM products")
        out = sorted(((r["stock_milli"] / (full[r["id"]][2] * 1000), r) for r in rows if r["id"] in full), key=lambda x: x[0])[:n]
        return [{"name": ta_name(r["id"], full[r["id"]][0]), "have": f"{r['stock_milli'] / 1000:g} {full[r['id']][1]}", "percent": round(f * 100)} for f, r in out]

    def _max_message_id(self):
        with self.shop.db.read() as c:
            return c.one("SELECT max(id) AS id FROM messages")["id"] or 0

    def _shop_messages(self):
        """What the shop sends customers on WhatsApp (Vetri's replies, the packed bill, the scooter leaving)."""
        with self.shop.db.read() as c:
            rows = c.all("SELECT m.id, m.text, c.name, c.id AS cid FROM messages m JOIN customers c "
                         "ON c.id = m.customer_id WHERE m.id > ? AND m.sender = 'shop' ORDER BY m.id",
                         self._last_shop_message)
        for r in rows:
            self._last_shop_message = r["id"]
            if not r["cid"].startswith("V-") and not r["text"].startswith(("Unga order kelambiduchu", "Delivered")):
                self.event("reply", f"Vetri answered {r['name']} on WhatsApp" + ("" if private(r["cid"]) else ": " + r["text"]))

    def _packing(self):
        self.shop.start_due_orders()
        if self._pack is None:
            with self.shop.db.read() as c:
                o = c.one("SELECT o.id, c.name FROM orders o JOIN customers c ON c.id = o.customer_id "
                          "WHERE o.status = 'packing' AND o.being_packed = 0 ORDER BY o.id LIMIT 1")
                if not o:
                    return
                n = c.one("SELECT count(*) AS n FROM order_lines WHERE order_id = ?", o["id"])["n"]
            self.shop.take_to_pack(o["id"])
            self._pack = {"order": o["id"], "name": o["name"], "lines": n, "done": 0, "next": time.time() + PACK_STEP}
            self.event("pack", f"Raja is packing {order_no(o['id'])} for {o['name']} ({n} items)")
        p = self._pack
        with self._lock:
            self.packing = {"order": order_no(p["order"]), "name": p["name"], "done": p["done"], "total": p["lines"]}
        if time.time() < p["next"]:
            return
        if p["done"] < p["lines"]:
            self.shop.mark_line(p["order"], p["done"], "packed")
            p["done"] += 1
            p["next"] = time.time() + PACK_STEP / (1 + self._helpers())
            return
        self.shop.packed(p["order"])
        self.event("pack", f"{order_no(p['order'])} is packed")
        self._ready[p["order"]] = time.time()
        self._pack = None
        with self._lock:
            self.packing = None

    def _helpers(self):
        """How many people are helping Raja pack right now (each one makes it faster)."""
        m = getattr(self, "minds", None)
        return sum(1 for w in ("mani", "selvam") if m and m.now[w]["action"] == "help_packing")

    def _delivery(self):
        now = time.time()
        with self.shop.db.read() as c:
            ready = c.all("SELECT o.id, c.name, c.area, c.id AS cid FROM orders o JOIN customers c "
                          "ON c.id = o.customer_id WHERE o.status = 'ready' ORDER BY o.id")
        boy_out = any(not self._walk_in.get(oid) and self._by.get(oid) != "selvam" for oid in self._out)
        m = getattr(self, "minds", None)
        selvam_free = m and m.now["selvam"]["action"] == "deliver" and not any(self._by.get(o) == "selvam" for o in self._out)
        for o in ready:
            since = self._ready.setdefault(o["id"], now)
            walk_in = o["cid"].startswith("V-")
            if now - since < (COUNTER_READY_AFTER if walk_in else SEND_OUT_AFTER):
                continue
            by = "mani"
            if not walk_in and boy_out:
                if not selvam_free:
                    continue      # waits on the rack until the delivery boy is back
                by = "selvam"     # Selvam takes this trip
            self._by[o["id"]] = by
            self.shop.send_out(o["id"])
            self._out[o["id"]] = now
            self._walk_in[o["id"]] = walk_in
            with self._lock:
                self.deliveries.append({"id": o["id"], "order": order_no(o["id"]), "name": o["name"],
                                        "walk_in": walk_in})
            if walk_in:
                self.event("out", f"{order_no(o['id'])} is ready at the counter for {o['name']}")
            else:
                self.event("out", f"{'Selvam' if by == 'selvam' else 'Mani, the delivery boy,'} left with {order_no(o['id'])} for {o['name']} ({o['area']})")
        for oid, left in list(self._out.items()):
            if now - left > DELIVERED_AFTER:
                del self._out[oid]
                try:
                    self.shop.delivered(oid)
                    self.event("done", f"{order_no(oid)} delivered")
                except Exception:
                    pass
