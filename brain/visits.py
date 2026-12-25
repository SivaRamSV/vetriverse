"""Who came to the town, for its owner only: name, email, when, and how long they stayed.

Each visit is written as a line in the server's own log (Google Cloud keeps it 30 days; only the project's owner can
read it). Nothing here can be asked for over the web. See it with deploy/who-visited.sh. What people say is never written."""
import json
import threading
import time


class Visits:
    EVERY = 60   # a line at most once a minute while someone is inside, so the time is right even if they just close the page

    def __init__(self, write=lambda line: print(line, flush=True), clock=time.time):
        self.write, self.clock, self.now, self.lock = write, clock, {}, threading.Lock()

    def seen(self, who, stayed, left=False):
        """who: the checked Google account {id, email, name}; stayed: seconds since they walked in."""
        t = self.clock()
        with self.lock:
            v = self.now.get(who["id"])
            if not v or abs((t - stayed) - v["start"]) > 20:      # a new visit
                if left:
                    return
                v = self.now[who["id"]] = {"start": t - stayed, "wrote": 0}
            if left:
                self.now.pop(who["id"], None)
            elif t - v["wrote"] < self.EVERY:
                return
            v["wrote"] = t
            if len(self.now) > 1000:
                self.now = {k: x for k, x in self.now.items() if t - x["wrote"] < 7200}
        self.write(json.dumps({"severity": "INFO", "message": "town visit", "event": "town-visit", "visit": f"{who['id']}-{round(v['start'])}",
                               "name": who.get("name", ""), "email": who["email"],
                               "came": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(v["start"])), "minutes": round(stayed / 60, 1)}, ensure_ascii=False))
