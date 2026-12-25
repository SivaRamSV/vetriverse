"""Raja, Mani and Selvam run their own day.

When their main job doesn't need them (Raja packing a real order, Mani out on deliveries, Selvam unloading the lorry,
all driven by the real shop), each one looks around and decides what to do next. "Looking around" is a short written
picture of the shop right now: orders waiting, bags on the rack, the lorry, what's running low, what the others are
doing and what was just said. Gemini, playing that person, picks one action from a fixed list and says a line out loud.
The town acts it out. One decision per person about every 35 seconds, for the whole town, not per visitor.
Without Gemini they follow simple habits instead.
"""
from __future__ import annotations

import logging
import random
import threading
import time

from vetri.sample_data import PRODUCTS

log = logging.getLogger("town")
EVERY = 35.0

ACTIONS = {
    "raja": {"packing_table": "wait at the packing table for the next order", "refill_shelf": "refill a shelf item that is running low",
             "help_front": "help customers at the vegetables and rice sacks", "help_counter": "help Annachi at the counter",
             "talk_to": "go and talk to Mani or Selvam", "tea_break": "take a short tea break in the back yard"},
    "mani": {"wait_at_rack": "wait by the bag rack for bags to deliver", "check_scooter": "check the scooter in the back yard",
             "help_front": "help customers at the vegetables and rice sacks", "help_packing": "help Raja pack orders (packing goes twice as fast)",
             "talk_to": "go and talk to Raja or Selvam", "tea_break": "take a short tea break in the back yard"},
    "selvam": {"refill_shelf": "carry stock from the godown to a low shelf", "help_packing": "help Raja pack orders (packing goes twice as fast)",
               "deliver": "take the bags waiting on the rack out for delivery yourself, when Mani is already out",
               "help_front": "help customers at the vegetables and rice sacks", "help_counter": "help Annachi at the counter",
               "talk_to": "go and talk to Raja or Mani", "tea_break": "take a short tea break in the back yard"},
}
NAMES = {"raja": "Raja (23, packs every order)", "mani": "Mani (26, delivery boy)", "selvam": "Selvam (41, runs the godown)"}


class Minds:
    def __init__(self, model, life):
        self.model, self.life = model, life
        self.now = {w: {"action": first, "item": "", "with": "", "say": "", "at": time.time()}
                    for w, first in (("raja", "packing_table"), ("mani", "wait_at_rack"), ("selvam", "help_front"))}
        self.recent: dict[str, list] = {w: [] for w in self.now}
        self.next = {"raja": time.time() + 8, "mani": time.time() + 20, "selvam": time.time() + 32}
        self._stop = threading.Event()

    def start(self):
        threading.Thread(target=self._loop, name="minds", daemon=True).start()

    def view(self):
        return {w: dict(v) for w, v in self.now.items()}

    def _loop(self):
        while not self._stop.is_set():
            try:
                for w in self.now:
                    if time.time() >= self.next[w]:
                        self.next[w] = time.time() + EVERY + random.uniform(-6, 6)
                        self._decide(w)
            except Exception:
                log.exception("A worker's thinking hit a problem")
            time.sleep(1)

    # what the shop looks like to this person, and whether their main job already decides for them
    def _picture(self, w, v):
        lines, busy = [], None
        rj, dl, L = v["raja"], v["delivery"], v.get("lorry") or {}
        if w == "raja" and rj["packing"]:
            busy = f"packing {rj['packing']['order']} for {rj['packing']['name']}"
        if w == "mani" and any(o.get("by") != "selvam" for o in dl["on_road"]):
            busy = f"out delivering {len(dl['on_road'])} orders"
        if w == "selvam" and L.get("here"):
            busy = "unloading the wholesale lorry"
        if w == "selvam" and any(o.get("by") == "selvam" for o in dl["on_road"]):
            busy = "out delivering bags"
        if w == "mani" and dl["on_road"] and all(o.get("by") == "selvam" for o in dl["on_road"]):
            busy = None
        lines.append(f"Orders waiting to be packed: {len(rj['waiting'])}. Bags on the delivery rack: {len(dl['rack'])}. "
                     f"Out on the road: {len(dl['on_road'])}.")
        lines.append("The wholesale lorry is here, unloading." if L.get("here") else "No lorry right now (it turns up when it turns up; the driver honks).")
        full = {pid: (name, stock) for pid, name, _u, _p, stock, _s in PRODUCTS}
        with self.life.shop.db.read() as c:
            rows = c.all("SELECT id, stock_milli FROM products")
        low = sorted((r["stock_milli"] / (full[r["id"]][1] * 1000), full[r["id"]][0]) for r in rows if r["id"] in full)[:3]
        lines.append("Running lowest on the shelves: " + ", ".join(f"{n} ({f:.0%} of a full shelf)" for f, n in low) + ".")
        others = [f"{o.title()} is: {ACTIONS[o].get(self.now[o]['action'], self.now[o]['action'])}" for o in self.now if o != w]
        lines.append("; ".join(others) + ".")
        said = [e["text"] for e in list(self.life.events)[-4:]]
        lines.append("Just happened: " + " | ".join(said))
        lines.append("Your last few choices: " + (", ".join(self.recent[w][-3:]) or "none yet") + ".")
        return "\n".join(lines), busy

    def _decide(self, w):
        v = self.life.views()
        picture, busy = self._picture(w, v)
        if busy:
            self._set(w, "busy", "", "", "", note=busy)
            return
        choice = None
        if self.model:
            try:
                choice = self._ask(w, picture)
            except Exception as e:
                log.info("%s decided by habit (%s)", w, e)
        if not choice:
            choice = self._habit(w, v)
        self._set(w, *choice)

    def _ask(self, w, picture):
        acts = ACTIONS[w]
        tool = [{"name": "do", "description": "Choose what you do next.", "parameters": {"type": "object", "required": ["action", "say"],
                 "properties": {"action": {"type": "string", "enum": list(acts)},
                                "item": {"type": "string", "description": "for refill_shelf: which item"},
                                "with_whom": {"type": "string", "enum": [o for o in self.now if o != w]},
                                "say": {"type": "string", "description": "one short line you say out loud while doing it, Tanglish, under 14 words"}}}}]
        rules = {"selvam": "The godown only needs you when the lorry actually arrives (you'll be called); never wait for it, work in the shop where you're most useful. ",
                 "mani": "", "raja": ""}[w]
        system = (rules + f"You are {NAMES[w]} at Annachi Kadai, a grocery shop in the made-up town of Vetri World. Vetri is the shop's AI helper that handles orders "
                  "and stock. You are a real, sensible worker: do what the shop needs most right now, help others when you're free, "
                  "and take a break only when nothing needs doing. Don't repeat the same thing over and over. Choose with the tool.\n"
                  "Your choices: " + "; ".join(f"{k} = {d}" for k, d in acts.items()))
        answer = self.model.generate(system, [{"role": "user", "parts": [{"text": "The shop right now:\n" + picture}]}], tool)
        call = next((p["functionCall"] for p in answer.parts if p.get("functionCall")), None)
        if not call or call.get("args", {}).get("action") not in acts:
            return None
        a = call["args"]
        v = self.life.views()
        rack = [o for o in v["delivery"]["rack"] if not o["counter"]]
        if a["action"] == "deliver" and not (rack and v["delivery"]["on_road"]):
            a["action"] = "help_packing" if v["raja"]["packing"] else "help_front"
        return a["action"], str(a.get("item", ""))[:40], str(a.get("with_whom", "")), str(a.get("say", ""))[:120]

    def _habit(self, w, v):
        if w == "raja":
            return random.choice([("packing_table", "", "", "Next order-ku ready."), ("refill_shelf", "Ponni rice", "", "Rice shelf konjam kammi, fill panren."),
                                  ("help_front", "", "", "Akka, thakkali fresh-a irukku!")])
        if w == "mani":
            return ("wait_at_rack", "", "", "Bag vandha udane kelamburen.") if v["delivery"]["rack"] else random.choice(
                [("check_scooter", "", "", "Scooter-la petrol check panren."), ("help_packing", "", "", "Raja, naan help panren.")])
        L = v.get("lorry") or {}
        rack = [o for o in v["delivery"]["rack"] if not o["counter"]]
        if rack and v["delivery"]["on_road"]:
            return ("deliver", "", "", "Mani veliya irukkan, indha bag naan kondu poren.")
        if v["raja"]["packing"]:
            return ("help_packing", "", "", "Raja, naanum pack panren, seekiram mudiyum.")
        return random.choice([("refill_shelf", "Sugar", "", "Sakkarai shelf-ku konjam eduthuttu poren."), ("help_front", "", "", "Akka, enna venum? Paathu tharen."),
                              ("help_counter", "", "", "Annachi, naan counter paathukuren.")])

    def _set(self, w, action, item, with_whom, say, note=""):
        self.now[w] = {"action": action, "item": item, "with": with_whom, "say": say, "at": time.time(), "note": note}
        if action != "busy":
            self.recent[w].append(action + (f"({item})" if item else ""))
            del self.recent[w][:-6]
            if say:
                self.life.event("mind", f"{w.title()}: {say}")
