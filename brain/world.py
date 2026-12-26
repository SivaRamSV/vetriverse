"""Vetriverse is a made-up town. It may feel like home, the way Vice City feels like Miami, but it is no real place.
The Episode 1 app (the vetri package) was written with real place names: here they are swapped for invented ones,
in what the AI is told, in the sample shop and in a shop database made earlier. Import this before anything else."""
import re

from vetri import agent, api, history, models, sample_data

NAMES = {
    "Nagercoil, Tamil Nadu": "Vetriverse", "Nagercoil": "Vetriverse", "Vadasery": "Thendralpet", "Kottar": "Kadalvaasal",
    "Ramanputhur": "Nilavoor", "Vetturnimadam": "Mayilthope", "Parvathipuram": "Pavizhapuram",
    "Meenakshipuram": "Semparuthi", "Kamarajar Street": "Pavazhamalli Street",
    "Aavin": "Nila", "Lifebuoy": "Thulir", "Dettol": "Neem", "Colgate": "Muthu toothpaste", "dettol": "neem", "colgate": "muthu toothpaste",   # brands
}
_REAL = re.compile("|".join(map(re.escape, NAMES)))   # longer names come first
FICTION = """

About this place: Vetriverse is a made-up town in a made-up land. Never say it is, or is in or near, any real town, \
district, state or country, and never name real places as nearby. If someone asks where it is or whether it is a real \
place they know, say it is an imaginary town, only inspired by southern coastal life."""


def fictional(x):
    if isinstance(x, str):
        return _REAL.sub(lambda m: NAMES[m[0]], x)
    if isinstance(x, dict):
        return {k: fictional(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return type(x)(fictional(v) for v in x)
    return x


agent.SYSTEM = fictional(agent.SYSTEM) + FICTION
api.OWNER_PROMPT = fictional(api.OWNER_PROMPT).replace("\n\nSHOP DATA:", FICTION + "\n\nSHOP DATA:")
models._SCRIPTS = fictional(models._SCRIPTS)   # the recorded choices used without AI
history._AREAS = fictional(history._AREAS)
sample_data.CUSTOMERS[:] = fictional(sample_data.CUSTOMERS)
for _k, _v in list(vars(sample_data).items()):   # the sample messages, whatever shape they have
    if _k.isupper() and _k != "CUSTOMERS" and isinstance(_v, list):
        _v[:] = fictional(_v)
    elif _k.isupper() and isinstance(_v, dict):
        _v.update(fictional(_v))


def settle(db):
    """A shop database made before the town became fictional: rename the places in it (does nothing the next time)."""
    places = {"customers": ("area", "address", "landmark"), "past_sales": ("area", "product"), "products": ("name",), "order_lines": ("name",), "alerts": ("note",), "jobs": ("understood", "summary"), "messages": ("text",), "steps": ("text", "args", "result")}
    with db.write() as c:
        for table, columns in places.items():
            for column in columns:
                for real, made_up in NAMES.items():
                    c.run(f"UPDATE {table} SET {column} = replace({column}, ?, ?) WHERE {column} LIKE ?", real, made_up, f"%{real}%")


def with_greeting(text, greeted):
    """What a townsperson hears. The page shows their greeting when a chat opens, so pass it along with the visitor's
    first words; otherwise they would not know they had already said hello, and would say it again. It is put with the
    visitor's own words, not as the townsperson's, so a visitor can't use it to put words in anyone's mouth."""
    if not greeted:
        return text
    return f'(When the visitor came up to you, you greeted them: "{greeted}")\n{text}'
