# Vetri World

**AI agents are hard to picture. So I built a small world where you can walk in and watch them work.**

I've been building AI agents for a while, and the one thing I keep running into is this: for most people, an "AI agent" is still invisible. It's a word, not a thing you can see. Vetri World is my attempt to fix that: a small, simulated Tamil village you open in your browser, walk around in, and where the shops already run with AI agents.

The first shop is **Annachi Kadai**, a grocery store. Its AI agent, **Vetri**, is the same one from [vetri-grocery-agent](https://github.com/SivaRamSV/vetri-grocery-agent) (Episode 1 of my Tamil channel, *AI for the common man*):

- **WhatsApp orders come in, in Tamil, Tanglish or English.** Vetri reads them, checks stock and makes the bill.
- **Raja packs** from the pick list on his tablet. **Mani** takes the bags out. **Selvam** unloads the wholesale lorry, the godown camera counts the cartons, and he tells Vetri what they are.
- **You can walk up to anyone and talk to them,** by voice or text. Annachi takes your order. Raja, Mani and Selvam explain, in their own words, how Vetri changed their day.
- **Every tablet in the shop is the real Vetri app,** live: the owner's screen, the packing screen, the delivery screen and the godown.
- **The workers decide what to do next themselves** when their main job doesn't need them: refill a shelf, help at the counter, help pack, take the waiting bags out.

The town is a simulation. The agent work in it (orders, bills, stock) is real.

## How it fits together

```
web/     the world, in the browser: Babylon.js (WebGPU, falls back to WebGL2), Havok physics, motion-captured people
brain/   the people's minds, a small Python server: Annachi, the guide, Raja/Mani/Selvam,
         the shop's day (orders, packing, deliveries, the lorry), voices, and Vetri's real screens
```

- The 3D world is drawn **on the visitor's own device**, so the server only does the thinking.
- The thinking runs on **Gemini** (Google Cloud), with an offline fallback so it still runs without a login.
- The shop itself is the real **Vetri** package (orders, stock, billing), on its own database.

## Run it on your computer

1. Set up [vetri-grocery-agent](https://github.com/SivaRamSV/vetri-grocery-agent) next to this folder (its README shows how). Vetri World uses its Python environment.
2. Optional, for Gemini and natural voices: `gcloud auth application-default login`.
3. Start the brain: `brain/start-brain.command` (or `python brain/server.py` with Vetri's Python).
4. Start the world: `web/open-town.command` (or `python web/serve.py`), then open http://localhost:8123.

Walk with the arrow keys or WASD. **E** talks to the person in front of you. **T** opens a tablet. **P** is your phone (WhatsApp the shop). **Tab** opens the guide menu, and **M** the map.

## Safety, for anyone who hosts it

The brain caps visitors at once, messages per visit and AI calls per day, and the characters can only use their own shop tools. Keep Google credentials on the server, never in the page.

## License

MIT. The character model (Mixamo X Bot) and Babylon.js are loaded from public CDNs under their own licenses.
