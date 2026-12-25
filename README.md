# Vetriverse

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000)
![Babylon.js](https://img.shields.io/badge/Babylon.js-BB464B?logo=babylondotjs&logoColor=fff)
![WebGPU](https://img.shields.io/badge/WebGPU-005A9C?logo=webgpu&logoColor=fff)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=fff)
![Gemini](https://img.shields.io/badge/Gemini-8E75B2?logo=googlegemini&logoColor=fff)
![Google Cloud](https://img.shields.io/badge/Google_Cloud-4285F4?logo=googlecloud&logoColor=fff)
![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?logo=githubpages&logoColor=fff)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=fff)

A virtual town in your browser where AI agents run the businesses. It's where I host the agents I demo on
[YouTube](https://www.youtube.com/@imsivaramsv/videos), so anyone can walk in, try them and get a glimpse of how
this could work in real life. The town keeps growing as new agents move in.

**In town today:** Annachi's grocery shop, run with **Vetri**, an AI order agent. Order at the counter or on
WhatsApp and watch Vetri read the order, check stock, make the bill and send it to be packed and delivered. The
shop's people (Annachi, Raja, Mani, Selvam) are AI too.

**Live:** [vetriverse.sivaramsv.com](https://vetriverse.sivaramsv.com/). Anyone can watch from
above; sign in with Google to walk in and talk. Vetri itself is its own project:
[vetri-grocery-agent](https://github.com/SivaRamSV/vetri-grocery-agent).

The town and everyone in it are made up. No real places, shops or people.

## Tech stack

| Layer | Built with |
|---|---|
| 3D town | Babylon.js, WebGPU and WebGL, Havok physics |
| AI agents | Gemini on Vertex AI, [Vetri](https://github.com/SivaRamSV/vetri-grocery-agent) |
| Backend | Python on Cloud Run |
| Sign-in | Google |
| Hosting | GitHub Pages, GitHub Actions |
| Cost control | Cloud Billing budget that closes the town at its limit |

## How the town is drawn

Everything you see is built in the browser when the page opens, with [Babylon.js](https://www.babylonjs.com/). There is no game engine download and no pre-made level file: the town is generated from one description, `web/town.json`.

```mermaid
flowchart TB
    J["town.json<br/>roads, places, people, seed"] --> L["Land and sea<br/>noise-shaped hills, island coast"]
    J --> R["Roads<br/>smooth curves turned into ribbons"]
    J --> H["Houses, shops, trees<br/>placed along the roads"]
    L --> B["Batching<br/>thousands of shapes merged<br/>into a few meshes"]
    R --> B
    H --> B
    P["People<br/>rigged 3D models with<br/>idle, walk and run"] --> S["Scene"]
    B --> S
    V["Vehicles and the shop inside"] --> S
    S --> F["Each frame<br/>light, shadows, fog, physics"]
    F --> D["Your screen<br/>WebGPU, or WebGL on phones"]
```

- **Engine.** On a computer it uses WebGPU when the browser has it, otherwise WebGL 2. Phones always use WebGL.
- **Land.** Hills come from layered noise: sharp ridges plus smaller bumps. Steep slopes turn to rock and low ones to forest. A fixed seed means everyone sees the same town.
- **Roads.** Each road is a list of points turned into a smooth curve, then into flat strips for the tarmac, lane lines, kerbs and footpaths.
- **Fewer draw calls.** Houses, kerbs and other repeated shapes are merged into a few large meshes with colours baked into their vertices. A whole street of houses is one draw call, which is what keeps it smooth.
- **People.** Realistic rigged characters (Microsoft Rocketbox, MIT licence) with captured idle, walk and run motions. Each person gets their own face, skin tone and clothes. If a model can't load, a simple figure stands in.
- **Light.** Sunlight with cascaded shadows, distance fog and a sky. On strong computers there is also ambient occlusion, sharpening and anti-aliasing.
- **Physics.** Havok (WebAssembly) handles walking, jumping, bumping into things and pushing crates and rice sacks.
- **Phones stay cool.** Phones get 30 frames a second, fewer pixels, simpler shadows and no extra full-screen effects. If the phone still struggles, the town steps down another level by itself and remembers it for the next visit. People far away are hidden.

## How a visit works

```mermaid
sequenceDiagram
  actor V as Visitor
  participant P as Town page
  participant G as Google
  participant B as Brain
  participant D as Door

  V->>P: open the page
  P->>B: GET /door (is there room?)
  B->>D: count who's inside
  D-->>P: open, full (with your place in line), or closed
  alt not signed in
    V->>P: Just watch from above
  else sign in
    P->>G: Sign in with Google
    G-->>P: ID token (kept on this device about an hour)
    P->>B: POST /enter with the token
    B->>G: check the token (signature and audience)
    B->>D: walk in: 30 minutes from now
    D-->>P: ok, seconds left
    loop every 30 seconds
      P->>B: POST /enter (still here)
    end
    Note over P,B: time is up, or the page closes: back to watching
  end
```

## An order at the counter

```mermaid
sequenceDiagram
  actor V as Visitor
  participant P as Town page
  participant B as Brain
  participant A as Annachi (Gemini)
  participant S as Shop life
  participant VA as Vetri agent
  participant DB as Shop database

  V->>P: "2 kilo ponni arisi venum"
  P->>B: POST /talk
  B->>B: sign-in, inside the town, limits
  B->>A: what the visitor said
  A->>DB: look up the items and stock
  A-->>P: reply and the bill so far
  V->>P: "pothum" (that's all)
  A->>S: hand the bill to Vetri
  S->>VA: queue a counter order
  VA->>DB: create the order and bill it
  S->>DB: Raja packs it, item by item
  S-->>P: tablets and bubbles show it live
```

## An order on your own WhatsApp

```mermaid
sequenceDiagram
  actor V as Visitor
  participant P as Phone on the page
  participant B as Brain
  participant S as Shop life
  participant VA as Vetri agent (Gemini)
  participant DB as Shop database

  V->>P: "Anna 1 kg sugar anuppunga"
  P->>B: POST /phone
  B->>S: save the message, queue a job
  P->>B: GET /phone every 2 seconds
  B-->>P: "typing…" while Vetri works
  S->>VA: the message and your last 8 messages
  VA->>DB: check stock, make the bill
  VA-->>DB: reply to the customer
  B-->>P: "Raja is packing your order"
  S->>DB: packed, then out for delivery
  B-->>P: the bill, in your own chat
```

Only you can read your own chat. On the shop's screens, which everyone can see, you are "Visitor 123", never your name.

## Keeping it safe and cheap

```mermaid
flowchart TD
  M["A message from a visitor"] --> O{"From the town's own page?"}
  O -- no --> X1["403"]
  O -- yes --> T{"Valid Google sign-in token?"}
  T -- no --> X2["401: please sign in"]
  T -- yes --> C{"Town closed by the spend switch?"}
  C -- yes --> X3["503: watch from above only"]
  C -- no --> I{"Inside the town?"}
  I -- no --> X4["403: walk in first"]
  I -- yes --> L{"Under this person's limit,<br/>the speed limit and the town's daily limit?"}
  L -- no --> X5["A polite no, no AI spent"]
  L -- yes --> AI["Gemini answers"]

  BU["Monthly budget for the project"] -- "emails at 50% and 75%" --> E["Owner's inbox"]
  BU -- "every update" --> PS["Pub/Sub"] --> F["Spend switch function"]
  F -- "100%: TOWN_CLOSED" --> C
  F -- "next month: open again" --> C
```

- **No keys in the code.** The brain runs as its own Google service account. The page holds only public values: the brain's address and the Google sign-in client id.
- **Signed in to talk.** Every AI call needs a Google ID token that the brain checks itself. Anonymous visitors can only watch.
- **Limits.** Each person, the whole town each day, and how fast anyone can send.
- **A hard stop.** At the monthly limit, a budget alert closes the town to sign-in. It stays watchable and reopens next month.
- **Strict page rules.** A Content Security Policy allows scripts only from this site, the 3D library's CDN and Google sign-in. No inline scripts.
- **Privacy.** The owner can see who visited (name, email, when, how long) in the project's logs; the sign-in screen says so. What people say is never logged.
- **The tablets are view-only.** Visitors see Vetri's real app but can't send messages, mark deliveries or ask the owner's questions there.

## Architecture

```mermaid
flowchart TB
  subgraph VV["Vetriverse: a 3D town in your browser, built with Babylon.js"]
    direction TB
    subgraph AG["AI agents living in the town"]
      direction LR
      VETRI["Vetri<br/>grocery agent"]
      FOLK["Annachi, Raja,<br/>Mani, Selvam"]
      GUIDE["Vetri the guide"]
    end
    subgraph CH["What Vetri handles"]
      direction LR
      WA["WhatsApp orders"]
      CO["Counter orders"]
      SC["Shop screens<br/>owner, packing, delivery"]
    end
    VETRI --> CH
  end
  subgraph GCP["Google Cloud"]
    direction LR
    CR["Cloud Run<br/>the town's brain"] --> GEM["Gemini<br/>on Vertex AI"]
  end
  VV -- "every message" --> GCP
```

The town runs in your browser. The agents think on Google Cloud: each message goes to the town's brain on Cloud Run, which checks you are signed in and asks Gemini. Vetri is the same agent as in the [YouTube episode](https://www.youtube.com/watch?v=BA3jpSmBvJg), and new agents move in as I build them.

## Run it on your Mac

You need [vetri-grocery-agent](https://github.com/SivaRamSV/vetri-grocery-agent) next to this folder, set up with its
own Python environment. A Google Cloud login (`gcloud auth application-default login`) gives the people Gemini;
without one they answer from simple rules, so the town always works.

```bash
cd brain && ../../vetri-grocery-agent/.venv/bin/python server.py   # the brain: 127.0.0.1:8765, Vetri's screens on 8766
```

```bash
cd web && python3 serve.py   # the page: http://localhost:8123
```

Add `?touch=1` to the address to try the phone and tablet controls on a computer.

## Tests

```bash
python3 tests/door.py
```

```bash
python3 tests/visits.py
```

```bash
node tests/signin.js
```

```bash
../vetri-grocery-agent/.venv/bin/python tests/closed.py
```

```bash
bash tests/security.sh   # needs the brain running
```

## Publish

Copy `deploy/settings.example` to `deploy/settings.local` and fill it in. That file stays on your Mac.

| Script | What it does |
|---|---|
| `deploy/deploy-brain.sh` | Builds the brain with Vetri inside and puts it on Cloud Run. |
| `deploy/make-repo.sh` | Copies the code here and checks it for secrets; pushing it rebuilds the town at vetriverse.sivaramsv.com (`.github/workflows/pages.yml`). |
| `deploy/spend-guard.sh` | Sets up the monthly budget and the switch that closes the town at the limit. |
| `deploy/who-visited.sh` | Shows who visited, how often and for how long. |

## License

MIT
