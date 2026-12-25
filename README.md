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

| Layer | Built with | Why |
|---|---|---|
| 3D town | Babylon.js, plain JavaScript | Runs in any modern browser with no install and no build step |
| Graphics | WebGPU, WebGL 2 on phones | The fastest path on computers, the most reliable on phones |
| Physics | Havok (WebAssembly) | Walking, jumping and pushing things feel solid |
| People | Microsoft Rocketbox characters | Realistic rigged people with captured motion, under an open licence |
| Town brain | Python standard library | A small server with nothing extra to install or patch |
| AI | Gemini on Vertex AI | The shop's agent and the townspeople's thoughts |
| Shop agent | [Vetri](https://github.com/SivaRamSV/vetri-grocery-agent) | The same agent as in the episode, running inside the brain |
| Sign-in | Google Identity Services | Visitors sign in with the Google account they already have |
| Hosting | GitHub Pages, Cloud Run | The page is static and free; the brain sleeps when no one visits |
| Spend limit | Cloud Billing budget, Pub/Sub, Cloud Functions | The town closes itself if the month's bill reaches its limit |
| Alerts and logs | Cloud Monitoring, Cloud Logging | A text message as spending grows, and a record of visits |
| Shipping | GitHub Actions | Every publish builds and deploys the page |

## Architecture

```mermaid
flowchart TB
  V["Visitor's browser<br/>3D town page, GitHub Pages from this repo"]
  G["Google sign-in"]
  B["Town brain on Cloud Run<br/>sign-in check, door, limits"]
  P["The town's people<br/>Annachi, guide, Raja, Mani, Selvam"]
  S["Shop life<br/>WhatsApp, packing, delivery, lorry"]
  VA["Vetri agent<br/>reads orders, checks stock, bills"]
  UI["Vetri's real screens<br/>shown on the tablets"]
  DB[("Shop database")]
  AI["Gemini on Vertex AI"]
  K["Spend switch<br/>budget, Pub/Sub, function"]

  V -- "sign in" --> G
  V -- "messages with the sign-in token" --> B
  V -. "tablets" .-> UI
  B --> P
  B --> S
  S --> VA
  P --> AI
  VA --> AI
  VA --> DB
  S --> DB
  UI --> DB
  K -- "closes it at the monthly limit" --> B
```

| Part | Where | What it does |
|---|---|---|
| `web/` | GitHub Pages (this repo) | The 3D town: walking, the scooter, the guided tour, chat, your own WhatsApp phone, the tablets, the map, god view. Text only, no voice. |
| `brain/server.py` | Cloud Run | The only door to the AI. It checks the Google sign-in token, the page it came from, the limits and who is inside, then passes the message on. |
| `brain/door.py` | Cloud Run | 30 visitors at a time, 30 minutes each, and a waiting line. People in the line watch from above. |
| `brain/annachi.py` | Cloud Run | Annachi at his counter: finds what you ask for in the shop's real stock and writes your bill. |
| `brain/guide.py` | Cloud Run | Vetri as the drone guide that flies with you and explains what is real and what is simulated. |
| `brain/staff.py`, `brain/minds.py` | Cloud Run | Raja, Mani and Selvam: you can talk to them, and they decide what to do next on their own. |
| `brain/shop_life.py` | Cloud Run | The shop's day: simulated WhatsApp customers, Vetri's work queue, packing, delivery trips, lorry restocks. Your own WhatsApp chat lives here too, and Vetri remembers its last 8 messages. |
| `vetri` package | Cloud Run | The real agent from vetri-grocery-agent: it reads a message, calls tools (stock, bill, order), and replies. |
| Vetri's screens | Cloud Run | The real shop app (counter, WhatsApp, packing, delivery, owner) shown on the tablets. View-only for visitors. |
| `deploy/` | Your Mac | Scripts that publish the brain, publish the page, set up the spend switch, and show who visited. |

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
