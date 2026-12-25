"""The town's gate: a fixed number of visitors at a time, a limited stay, and a waiting line when it's full.

People in the line are only watching from above, so they have no account yet: they hold a ticket (a random code from
their page). When a place opens, the first in line is called and the place is kept for them while they sign in."""
from __future__ import annotations

import os
import threading
import time


class Door:
    PLACES = int(os.environ.get("TOWN_MAX_VISITORS", 30))
    STAY = float(os.environ.get("TOWN_VISIT_MINUTES", 30)) * 60
    GONE_AFTER = 150      # the page checks in every 30 seconds; a closed page gives its place back
    TICKET_LASTS = 45     # someone waiting asks every 5 seconds
    KEPT_FOR = 120        # how long a place is kept for the person who was called
    MAX_LINE, PER_ADDRESS = 500, 5

    def __init__(self, clock=time.time):
        self.clock, self.lock = clock, threading.Lock()
        self.inside = {}   # who -> {"until", "seen"}
        self.line = {}     # ticket -> {"seen", "called", "address"}, first come first served

    def _tidy(self):
        now = self.clock()
        self.inside = {w: v for w, v in self.inside.items() if v["until"] > now and now - v["seen"] < self.GONE_AFTER}
        self.line = {t: v for t, v in self.line.items()
                     if now - v["seen"] < self.TICKET_LASTS and not (v["called"] and now - v["called"] > self.KEPT_FOR)}
        free = self.PLACES - len(self.inside) - sum(bool(v["called"]) for v in self.line.values())
        for v in self.line.values():
            if free <= 0:
                break
            if not v["called"]:
                v["called"] = now
                free -= 1
        return max(0, free)

    def _state(self, ticket, free):
        mine = self.line.get(ticket)
        out = {"places": self.PLACES, "inside": len(self.inside), "minutes": round(self.STAY / 60), "open": free > 0 or bool(mine and mine["called"])}
        if mine and not mine["called"]:
            out["position"] = 1 + [t for t, v in self.line.items() if not v["called"]].index(ticket)
        return out

    def look(self, ticket="", join=False, address=""):
        """Is there room? With join, take a place in the line if there isn't."""
        with self.lock:
            free = self._tidy()
            if ticket in self.line:
                self.line[ticket]["seen"] = self.clock()
            elif join and ticket and not free and len(self.line) < self.MAX_LINE \
                    and (not address or sum(v["address"] == address for v in self.line.values()) < self.PER_ADDRESS):
                self.line[ticket] = {"seen": self.clock(), "called": 0, "address": address}
            return self._state(ticket, free)

    def enter(self, who, ticket=""):
        """Walk in, or check in while inside. The stay is counted from walking in; checking in never makes it longer."""
        with self.lock:
            free, now = self._tidy(), self.clock()
            if who not in self.inside:
                mine = self.line.get(ticket)
                if not (free or (mine and mine["called"])):
                    return {"ok": False, **self._state(ticket, free)}
                self.line.pop(ticket, None)
                self.inside[who] = {"until": now + self.STAY, "seen": now}
            self.inside[who]["seen"] = now
            return {"ok": True, "seconds_left": round(self.inside[who]["until"] - now), "minutes": round(self.STAY / 60)}

    def leave(self, who):
        with self.lock:
            self.inside.pop(who, None)
            self._tidy()

    def is_inside(self, who):
        with self.lock:
            self._tidy()
            return who in self.inside
