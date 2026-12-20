# 🚑 RAHAT-Setu

**Golden-Hour emergency care orchestration for road-crash victims.**
IIT Madras CoERS Road Safety Hackathon 2027 · **Theme 03: Emergency Care that Saves Crash Victims**

RAHAT-Setu ("bridge to relief") links the first 112 ring to cashless trauma care. It connects **bystanders, 112/108 dispatchers, hospital casualty desks, beat traffic police and the victim's family** in real time. WhatsApp is the delivery channel, sent through the self-hosted [rmyndharis/OpenWA](https://github.com/rmyndharis/OpenWA) gateway, so nobody has to install an app.

> One `npm` service: Express + Socket.io + SQLite, plus a React/Vite/Tailwind SPA. It deploys to Render.com as is, and the **1-Click Demo** runs fully offline without a WhatsApp phone.

---

## 1. Theme and Problem

**Theme 03 — Emergency Care that Saves Crash Victims.**
India records about 4.6 lakh road crashes and about 1.68 lakh deaths a year (MoRTH, *Road Accidents in India 2022*). Many of these victims could survive if they reached a *capable* hospital within the Golden Hour.

Android Emergency Location Service (ELS) and 112 now tell the control room *roughly* where a crash happened. After that first call, five bottlenecks remain, and RAHAT-Setu targets each one:

| # | Post-ELS bottleneck | What goes wrong today |
|---|---|---|
| 1 | **Bystander routing** | ELS gives a coarse cell or Wi-Fi fix (tens to hundreds of metres). Bystanders are unsure whether to wait for the ambulance or drive the victim themselves. In heavy traffic or rural stretches, a 108 ALS ambulance may need 20+ minutes just to reach the scene. |
| 2 | **Hospital capability matching** | Victims are taken to the *nearest* facility, often a small clinic with no CT, no ICU bed, no neurosurgeon or no scheme empanelment. They are then referred onward and lose the Golden Hour. |
| 3 | **eDAR cashless verification** | Cashless schemes (central ₹1.5 L PM-RAHAT, Tamil Nadu ₹2 L IK-NK48 *Innuyir Kaapom – Nammai Kaakkum 48*) need police confirmation that a road accident happened. Until the paper or e-DAR copy arrives, private hospitals hesitate or ask for deposits. |
| 4 | **Hour-49 continuity** | Emergency packages cover the first ~48 hours or a fixed cap. When it runs out, nobody has lined up AB PM-JAY / CMCHIS (₹5 L), private TPA pre-auth or a safe government transfer, so families face sudden bills. |
| 5 | **Next-of-kin (NOK) discovery** | Unconscious victims arrive with no identity. Families learn hours later, or first hear from scammers posing as "hospital staff" and asking for UPI transfers. |

---

## 2. Solution Overview

RAHAT-Setu gives each of the **5 stakeholder roles** its own dashboard. They are reachable from the top **Role Switcher** or by direct URL, and all are kept in sync by Socket.io.

| Role | Route | What it does |
|---|---|---|
| 🪪 **Citizen / Insurer / Institution** | `/onboarding` | Issues a **Rahat-Pass** in about 15 s after motor-insurance or PUC renewal, or as single/bulk ID-card QR passes for IT parks, colleges and gig fleets (Swiggy, Zomato, Zepto, Rapido). The pass is a **split-privacy QR**: the public payload works offline, the protected payload stays on the server. It downloads as a lock-screen / helmet-sticker PNG. |
| 📞 **112 / 108 Control Room** | `/control-room` | The **Incoming 112 Call Simulator** auto-identifies registered callers and shows their safety profile plus the ELS coarse circle. The dispatcher sends a **zero-install triage link** over WhatsApp, watches the coarse dot **refine to a GPS pinpoint**, assigns ambulances, and toggles **live capability for 12 hospitals**. |
| 🦺 **Bystander / Rah-Veer** | `/triage` | Zero-click GPS on page open. Optional QR / plate lookup gives blood group and **Call Family** buttons. Three big injury buttons, a camera photo, a 10-second voice note (Web Speech API) and a < 2 KB low-bandwidth mode. Ends with **smart capability routing** and a **midway rendezvous** with the ambulance, plus a **Digital Good Samaritan pass**. |
| 🏥 **Hospital Casualty Desk / Ayushman Mitra** | `/hospital-er` | Shows pre-arrival trauma tokens with ETA, photo and transcript. Includes an audited **Break-Glass** insurance unlock, **Snap-Any-Clue OCR** (Tesseract.js) matched against the institutional escalation directory, and a live **AMBER → GREEN** cashless banner. A **36-hour burn-rate monitor** raises the Hour-36 / 80 % continuity alert. |
| 🚓 **Beat Traffic Police** | `/police-edar` | Jurisdictional crash feed with geo-tagged evidence. A 1-tap **"Verify Road Accident & Issue Digital eDAR"** (or a WhatsApp reply `VERIFY CASE-xxxx`) issues `eDAR-2026-XXXX`, flips the hospital to GREEN and sends the family a **verified anti-scam WhatsApp**. |

**WhatsApp orchestration (OpenWA).** Every hand-off between roles is a WhatsApp message sent via `server/services/openwaService.js`:
- the triage link to the caller;
- the crash summary and deep link to the beat officer;
- the pre-arrival token to the casualty desk;
- the rendezvous pin to the bystander;
- break-glass audits and the verified eDAR alert to both NOK;
- Hour-36 alerts to the Ayushman Mitra;
- OCR escalations to institutional 24x7 SOS desks.

Inbound replies arrive on `POST /api/webhooks/openwa`. If OpenWA isn't configured or can't be reached, each message is stored as `SIMULATED_OUTBOX` and appears live in the **WhatsApp Gateway Outbox** drawer.

---

## 3. How It Works

```mermaid
flowchart LR
  subgraph Phones["📱 Zero-install browsers"]
    BY["🦺 Bystander<br/>/triage<br/>GPS · camera · voice · QR"]
    PO["🚓 Beat Police<br/>/police-edar"]
  end
  subgraph Terminals["🔐 Authenticated terminals"]
    CR["📞 112 Control Room<br/>/control-room"]
    ER["🏥 Hospital ER<br/>/hospital-er · Tesseract OCR"]
  end
  ON["🪪 Rahat-Pass onboarding<br/>/onboarding"]

  subgraph Server["Node.js · Express · Socket.io (single Render service)"]
    API["REST API /api/*"]
    RE["Routing engine<br/>capability filter · score ·<br/>midway rendezvous · polytrauma→Govt L1"]
    CS["Case workflow<br/>break-glass audit · eDAR · cashless · Hour-36"]
    WA["openwaService<br/>sendText / sendImage / sendLocation"]
    WH["/api/webhooks/openwa<br/>HMAC · VERIFY CASE-x"]
    IO(("Socket.io<br/>broadcast"))
    DB[("SQLite<br/>citizens · hospitals · cases ·<br/>outbox · audit_log")]
  end

  OWA["OpenWA gateway<br/>(self-hosted, linked WhatsApp)"]
  OUT["SIMULATED_OUTBOX<br/>(fallback, UI drawer)"]
  NOK["👪 Next-of-Kin · Ayushman Mitra ·<br/>Institution SOS desks"]

  ON --> API
  CR --> API
  BY --> API
  ER --> API
  PO --> API
  API --> RE --> CS --> DB
  CS --> WA
  WA -- "X-API-Key" --> OWA --> NOK
  OWA -. "triage / police links" .-> BY
  OWA -. "deep link" .-> PO
  WA -. "unreachable / not configured" .-> OUT
  OWA -- "message.received" --> WH --> CS
  CS --> IO
  IO --> CR
  IO --> ER
  IO --> PO
  IO --> BY
```

### End-to-end workflow (what the 1-Click Demo plays)

1. **Android ELS auto-dials 112** from registered rider Karthik's phone near Kathipara Junction.
   - `POST /api/calls/incoming` looks up `citizens` by phone and shows the **112 Safety Profile**: blood group, allergies, plate, CMCHIS ID and 2 NOK.
   - It creates `CASE-1001` with an ELS coarse circle.
   - Opening the protected insurance data on the 112 terminal is audited and sends a **Break-Glass WhatsApp** to both NOK.
2. **The dispatcher sends the pinpoint and triage link** with `openwaService.sendText()` → `${APP_BASE_URL}/triage?caseId=CASE-1001`.
3. **Zero-click GPS.** When the link opens, a `useEffect` calls `navigator.geolocation.getCurrentPosition()` and `POST /api/cases/:id/location` before the user touches anything. Socket.io emits `case:pinpoint`, and the control-room map shrinks the coarse circle to a pinpoint.
4. **Triage.** The bystander taps *CRITICAL: Unconscious / Head Trauma*, takes a photo and records a voice note. The routing engine then:
   - drops facilities that aren't empanelled or lack a working CT, a free ICU bed, an active blood bank or neuro/ortho cover;
   - scores the rest on capability against ETA;
   - for critical cases in heavy traffic or rural distance, computes a **midway rendezvous** where the bystander's vehicle and the 108 ALS ambulance meet;
   - for catastrophic **polytrauma**, prefers a **Level-1 Govt Trauma Centre** if it is reachable within the Golden Hour.
5. **Beat police are alerted automatically.** The nearest officer gets a crash summary, a GPS location pin, the scene photo and `${APP_BASE_URL}/police-edar?caseId=CASE-1001`. At the same moment the casualty desk receives the **pre-arrival trauma token**.
6. **Arrival.** Care starts at T=0 under **AMBER** (*Stabilization Only — Awaiting Police eDAR Copy*) with no deposit. The CMO's break-glass unlock is audited, and the NOK are notified.
7. **eDAR.** The officer replies `VERIFY CASE-1001` on WhatsApp, which arrives as an OpenWA `message.received` webhook, or taps the button on `/police-edar`. This issues `eDAR-2026-4101` and flips the ER to **GREEN** (*₹2L IK-NK48 Full Cashless Authorized*). Both NOK receive a **verified anti-scam alert** with the hospital, casualty callback number, Google Maps pin and eDAR token.
8. **Hour-36.** With 82 % of the package used, the Ayushman Mitra gets a continuity alert with four options: verify ₹5 L AB PM-JAY / CMCHIS (family OTP or ICU biometric waiver), start ABHA/NHCX TPA pre-auth, or schedule a stabilised Govt transfer before Hour 49.

### Split-privacy Rahat-Pass QR

| Layer | Where it lives | Contents | Who can read it |
|---|---|---|---|
| **Public** | Inside the QR JSON (~130 bytes, readable offline by any camera) | `rid`, name, blood group, allergies, vehicle plate, 2 NOK phones | Anyone at the scene |
| **Protected** | SQLite, keyed by `rahatId` | Health insurance policy / TPA / PM-JAY / CMCHIS ID | Only authenticated Hospital ER or 112 terminals. Each unlock writes to `audit_log` and **WhatsApps both NOK** (break-glass). |

### Real-time events (Socket.io)
`case:updated` · `case:pinpoint` · `hospital:updated` · `outbox:new` · `audit:new` · `whatsapp:inbound` · `demo:step` · `data:reset`

### Key REST endpoints

| Method & path | Purpose |
|---|---|
| `POST /api/calls/incoming` 🔐 | 112 caller auto-identification, creates `CASE-XXXX` |
| `POST /api/cases/:id/send-triage-link` 🔐 | WhatsApp the zero-install `/triage?caseId=` link |
| `POST /api/cases/:id/location` | Zero-click GPS pinpoint from the bystander's browser |
| `POST /api/cases/:id/triage` | Severity, voice, plate and photo → routing plan + police/hospital WhatsApp |
| `POST /api/cases/:id/break-glass` 🔐 | Audited unlock of the protected insurance payload |
| `POST /api/cases/:id/verify-edar` | Issue eDAR → GREEN cashless → verified NOK alert |
| `POST /api/cases/:id/hour36` 🔐 | Simulate 82 % package burn and continuity alert |
| `POST /api/ocr/match` · `POST /api/cases/:id/escalate` 🔐 | Snap-Any-Clue directory match and WhatsApp escalation |
| `PATCH /api/hospitals/:id` 🔐 | Live readiness toggles (scheme, CT, ICU, blood, neuro/ortho, 108s) |
| `POST /api/webhooks/openwa` | OpenWA inbound webhook (`VERIFY` / `STATUS` commands) |
| `GET /api/outbox` | Every outbound WhatsApp (LIVE_OPENWA or SIMULATED_OUTBOX) |
| `POST /api/demo/simulate` · `POST /api/demo/reset` | 1-Click Demo / reset |

🔐 = requires the `X-Terminal-Pin` header (the UI terminal sign-in sets it; default `2027`).

---

## 4. Setup and Run

### Prerequisites
- Node.js **≥ 20** (tested on 22.12). On Windows, `better-sqlite3` ships prebuilt binaries.
- Optional: Docker, to run OpenWA and send real WhatsApp messages.

### Local run (simulated WhatsApp outbox; no phone needed)
```bash
npm install
npm run build        # builds the React SPA into dist/
npm start            # http://localhost:3000
```
For development with hot reload, run `npm run dev`. It starts the API on :3000 and Vite on :5173 (proxied).
Run `npm test` for the `node:test` suite: phone formatting, outbox fallback, webhook HMAC, routing rules, and the end-to-end 112 → triage → WhatsApp `VERIFY` → GREEN flow.

Copy `.env.example` to `.env` to change settings. With no `.env`, everything defaults to offline demo mode:
- the database is `./data/rahat_setu.db` on Windows and `/tmp/rahat_setu.db` on Linux/macOS;
- it is created and seeded automatically on first start.

### Connecting real WhatsApp through rmyndharis/OpenWA
1. **Run OpenWA.** Follow the instructions in the [OpenWA README](https://github.com/rmyndharis/OpenWA), for example with Docker Compose, which exposes the API on `http://localhost:2785`. Create an API key in the OpenWA dashboard.
2. **Create and link a session** called `rahat-setu-bot` in the OpenWA dashboard or API, and scan the QR code with the WhatsApp account that will send messages.
3. **Configure RAHAT-Setu** in `.env`:
   ```env
   OPENWA_BASE_URL=http://localhost:2785
   OPENWA_SESSION_ID=rahat-setu-bot
   OPENWA_API_KEY=<your OpenWA API key>
   OPENWA_WEBHOOK_SECRET=<a long random string>
   APP_BASE_URL=https://<your-public-url>        # used in WhatsApp deep links
   OPENWA_DEMO_RECIPIENT_OVERRIDE=98XXXXXXXX     # recommended: send every demo message to YOUR phone
   ```
   Outbound calls use the exact OpenWA REST routes, with the `X-API-Key` header:
   - `POST {OPENWA_BASE_URL}/api/sessions/{OPENWA_SESSION_ID}/messages/send-text` with `{ chatId, text }`
   - `POST …/messages/send-image` with `{ chatId, url | base64, caption }`
   - `POST …/messages/send-location` with `{ chatId, latitude, longitude, description }`

   Phone numbers are normalised to `91XXXXXXXXXX@c.us`.
4. **Register the webhook** in OpenWA for the session:
   - URL: `https://<your-public-url>/api/webhooks/openwa`
   - Event: `message.received`
   - Secret: the same `OPENWA_WEBHOOK_SECRET`

   OpenWA signs deliveries with `X-OpenWA-Signature: sha256=<hmac>`, which RAHAT-Setu verifies.
5. A seeded beat-officer phone, or your phone if you set it as an officer's number in the seed, can now reply `VERIFY CASE-1001` to issue the eDAR. Unknown numbers are refused.

If OpenWA is down, times out, or returns an error, the message is still saved with `delivery_mode = SIMULATED_OUTBOX` and the error is recorded. The demo never breaks.

### Deploying to Render.com
1. Push this folder to GitHub.
2. In Render, choose **New → Blueprint** and pick the repo. `render.yaml` sets up:
   - a Node web service;
   - `buildCommand: npm install && npm run build`;
   - `startCommand: npm start`;
   - health check `/api/health`;
   - `DB_PATH=/tmp/rahat_setu.db`.
   Or create a **Web Service** manually with the same commands.
3. Optionally set `OPENWA_BASE_URL`, `OPENWA_API_KEY` and `OPENWA_WEBHOOK_SECRET`. `APP_BASE_URL` defaults to Render's `RENDER_EXTERNAL_URL`, so WhatsApp links point at the deployed app.
4. The server listens on `process.env.PORT`. SQLite lives in `/tmp` and is re-seeded after each restart or deploy, which suits a stateless demo.

### 1-Click Demo Simulation guide (for judges)
1. Open the app and click **▶ 1-Click Demo Simulation** in the top bar.
2. Leave **Auto-follow dashboards** ticked. The app walks through `/control-room` → `/triage` → `/hospital-er` → `/police-edar` → `/hospital-er` while the 8 steps play, about 3 s apart. A demo terminal session is signed in automatically.
3. Open **💬 WhatsApp Outbox** to read all 17 messages the run triggers, with role, recipient, LIVE vs SIMULATED badge, and text, image or location content.
4. To try it by hand, use **Incoming 112 Call Simulator → Registered Citizen**, then:
   - **Send Pinpoint & Triage Link**;
   - open the link (in a second tab or on your phone) and complete triage;
   - open `/hospital-er` to break-glass, mark arrival and run Hour-36;
   - open `/police-edar` and **Verify**.

   Use **↺ Reset demo data** on the home page to start over.
5. Without a camera, microphone or GPS, use the fallbacks: **Sample photo**, **Use sample transcript**, the location preset chips, and the OCR sample clues. Plate `TN-09-AB-1234` loads Karthik's Rahat-Pass.

---

## 5. Data and Components

| Component | Use in RAHAT-Setu | Credit / licence |
|---|---|---|
| [**rmyndharis/OpenWA**](https://github.com/rmyndharis/OpenWA) | Self-hosted WhatsApp HTTP API gateway: send-text, send-image and send-location, plus `message.received` webhooks | © rmyndharis and contributors |
| [**Leaflet**](https://leafletjs.com) + [**OpenStreetMap**](https://www.openstreetmap.org/copyright) | Interactive maps: ELS circle, pinpoint, hospitals, rendezvous. Tiles © OSM contributors (ODbL). Road geometry comes from the public [OSRM](https://project-osrm.org) demo server, with a straight-line fallback. | BSD-2 / ODbL |
| [**Tesseract.js**](https://github.com/naptha/tesseract.js) v7 | In-browser OCR for plates, ID badges and uniforms. The worker, WASM core and `eng` traineddata download from the jsDelivr CDN on first use. | Apache-2.0 |
| **Web Speech API** | 10-second voice note to `en-IN` transcript, with keyword extraction (unconscious, bleeding, two-wheeler, plates…) | Browser-native (Chrome/Edge/Android) |
| `getUserMedia`, `navigator.geolocation` | Scene camera and zero-click GPS | Browser-native |
| [`html5-qrcode`](https://github.com/mebjas/html5-qrcode), [`qrcode`](https://github.com/soldair/node-qrcode) | Scanning and generating Rahat-Pass QR codes | Apache-2.0 / MIT |
| React 18, Vite 6, Tailwind CSS 3, Express 4, Socket.io 4, better-sqlite3 | App framework | MIT |
| **MoRTH**, *Road Accidents in India* (2022) | Problem sizing and severity framing | Govt of India public report |
| **NHA**: AB PM-JAY / PM-RAHAT cashless road-accident scheme guidance; **Govt of Tamil Nadu**: *Innuyir Kaapom – Nammai Kaakkum 48* (IK-NK48) and CMCHIS | Scheme caps (₹1.5 L / ₹2 L / ₹5 L), empanelment flags and the 48-hour window | Public scheme documents and hospital directories |

**Seed data** (`server/seed.js`):
- 12 hospitals (Chennai and Bhubaneswar) at real public landmark coordinates. The mix is Level-1 Govt trauma centres (RGGGH, AIIMS BBSR), district Govt hospitals, PM-RAHAT / IK-NK48 empanelled private hospitals (Apollo, MIOT, Kauvery, Gleneagles, KIMS, SUM) and non-network clinics.
- 5 beat officers.
- 11 institutions (TIDEL, Infosys, TCS, IIT Madras, Anna University, KIIT, Infocity, Swiggy, Zomato, Zepto, Rapido).
- 5 registered citizens.

⚠️ All readiness flags, bed counts, phone numbers and people are **illustrative demo data**, not live hospital status or real contacts. Set `OPENWA_DEMO_RECIPIENT_OVERRIDE` before going live so no fictional number gets a message.

### Components list with cost

RAHAT-Setu is software-only and needs no special hardware: bystanders, police and hospitals use the phones and PCs they already have. Every library is open source. The only running costs are hosting and one WhatsApp number.

| Component | Purpose | PoC cost | Pilot estimate (1 city) |
|---|---|---|---|
| Node.js app (Express, Socket.io, SQLite, React SPA) | All 5 dashboards, routing engine, API | ₹0 (open source) | ₹0 |
| Render.com web service | Hosting with HTTPS (needed for browser GPS/camera) | ₹0 (free tier; sleeps when idle) | ~₹600/month (Starter, US$7) |
| rmyndharis/OpenWA gateway | WhatsApp send/receive API | ₹0 (self-hosted via Docker on a laptop) | ~₹500–1,000/month for a small 1–2 GB VPS |
| WhatsApp-linked phone number | Sender identity for OpenWA | Existing personal number | ~₹200–300/month (prepaid SIM) |
| OpenStreetMap tiles + OSRM routing | Maps and road geometry | ₹0 (public servers, fair-use) | ₹0–₹2,000/month for a commercial tile/routing provider at scale |
| Tesseract.js OCR, Web Speech API, html5-qrcode | OCR, voice note, QR scan, all in the browser | ₹0 | ₹0 |
| Rahat-Pass QR helmet sticker / ID-card print | Physical QR for offline scanning | ₹0 (PNG download) | ~₹3–5 per waterproof sticker; ₹0 when printed on existing company/college ID cards |
| **Total** | | **₹0** | **≈ ₹1,300–3,900/month + ~₹4 per printed sticker** |

Prices are indicative public list prices (December 2026, ~₹85/US$) and will vary by provider.

---

## 6. Results & Honest Failure Analysis

### Measured results (local, Node 22, Windows laptop, production build)

| Metric | Result | How it was measured |
|---|---|---|
| Hospital toggle → **5 dashboards** updated | **p50 1.5 ms · p95 3.2 ms · max 10.3 ms** (n = 100) | REST `PATCH /api/hospitals/:id`, then time until all 5 WebSocket clients received `hospital:updated` |
| Socket.io round-trip | **p50 0.23 ms · p95 0.58 ms** (n = 100) | `ping:rtt` ack. The nav bar shows live RTT (1–3 ms locally). |
| Routing correctness | **45 / 45** scenarios sent the patient to a capability-eligible, cashless-ready hospital | 3 location presets × severities × 3 traffic levels (normal/heavy/rural), with polytrauma variants for critical cases. The naive "nearest facility" choice was ineligible in 45 / 45 seeded scenarios (the nearest is a non-network clinic or lacks CT/neuro cover). |
| Midway rendezvous pickup | Kathipara, heavy traffic: **4.4 min vs 7.3 min** for the ambulance alone (−40 %). Perungudi OMR: **15.4 vs 25.7 min**. Rasulgarh: **9.5 vs 15.9 min**. | `planRoute()` meeting point along the scene↔ambulance-base corridor. Speeds by traffic level, road factor 1.35. |
| Polytrauma safeguard | Chose RGGGH (Chennai) / AIIMS BBSR (Bhubaneswar) Level-1 Govt trauma centres (`govtPriority: true`) in **every** polytrauma scenario | All were reachable within the Golden Hour |
| Low-bandwidth packet | **≈ 400–600 B** JSON (GPS + severity + Rahat-ID + transcript), well under the 2 KB budget | Byte counter in the triage UI; the photo is queued separately via `/photo` |
| Full 8-step demo | 17 WhatsApp messages across 6 recipient roles; eDAR → GREEN flip seen on the ER screen in < 50 ms | 1-Click Demo, browser-verified |
| Automated tests | `npm test`: **9 / 9 passing** | `tests/rahat.test.js` (see below) |

These are **PoC numbers on synthetic seed data and a model of travel times**, not field trials. Real ETAs need live traffic (e.g. Mappls/Google) and real-time readiness feeds from hospitals.

### Test conditions

- **Hardware/software:** Windows 11 laptop, Node.js 22.12, production build (`npm run build && npm start`), Chromium browser, local network. WhatsApp ran in `SIMULATED_OUTBOX` mode, with no OpenWA phone linked.
- **Location:** no real GPS on the test desktop, so the three location presets were used (Kathipara, Perungudi OMR, Rasulgarh).
- **Automated suite (`npm test`, uses an in-memory database), 9 tests:**
  1. The page sends a `Referrer-Policy` that lets OpenStreetMap tiles load.
  2. Indian numbers are normalised to the OpenWA `91XXXXXXXXXX@c.us` format, and invalid numbers are rejected.
  3. With OpenWA off, messages fall back to `SIMULATED_OUTBOX` and are saved.
  4. Webhooks with a valid HMAC signature are accepted and forged ones rejected.
  5. A moderate injury goes to an empanelled hospital with a working CT.
  6. A critical injury in heavy traffic gets a midway rendezvous that saves time.
  7. Polytrauma goes to a Level-1 Govt trauma centre.
  8. Switching off a hospital's CT changes the chosen hospital.
  9. End-to-end: 112 call → GPS → triage → police deep link → arrival (AMBER) → a `VERIFY` reply from an unregistered number is rejected → the officer's `VERIFY` issues the eDAR (GREEN) → a duplicate webhook is ignored.
- **Manual browser walkthrough:** all 5 dashboards, the 1-Click Demo, QR/plate lookup, Snap-Any-Clue OCR on a sample Swiggy badge, the downloadable lock-screen card, and bulk institutional passes.

### Where it fails, and the mitigations built in

| Failure mode | What breaks | Engineered mitigation |
|---|---|---|
| **Night / low-light camera, headlight glare** | Scene photos are dark or blown out. Tesseract misreads plates and badges. QR scans fail on glossy helmets. | Photos are **optional**: the 3 injury buttons and GPS are enough to route. OCR text is **editable** before matching. Plate matching uses regex normalisation (`TN 09 AB 1234` ≈ `TN-09-AB-1234`). Manual Rahat-ID / plate entry and upload-from-gallery are available. QR scanning also works from a file. |
| **> 75 dB highway wind, horns, crowd noise** | Web Speech transcription drops or invents words. Recognition doesn't exist on some browsers (Firefox, older iOS). | The voice note is **never required**. There is a text-box fallback and a sample transcript. Keyword extraction is a fixed dictionary, so stray words are ignored. Severity comes from the **big tap buttons**; voice keywords only *suggest* one. |
| **Rural 2G/3G dead zones** | Large payloads time out. Map tiles, OSRM geometry and Tesseract's CDN downloads fail. | **Low-Bandwidth Mode** sends a < 2 KB JSON packet first and queues the photo asynchronously. Routing runs on the server, so the phone only needs one small request. Map lines fall back to straight segments if OSRM is unreachable. The WhatsApp link itself works over weak data, and the Rahat-Pass **public QR payload reads offline**. *Not solved:* with zero connectivity no data leaves the phone. An SMS/USSD fallback is future work. |
| **Unregistered citizens** (no Rahat-Pass) | The 112 call has no profile, no blood group and no NOK. | **Unregistered caller** path: the case is still created and the triage link still sent. **Snap-Any-Clue OCR** matches plates, company/college IDs and gig-fleet uniforms against the **Institutional 24x7 Escalation Directory**, then WhatsApps that SOS desk to find the family in under 5 minutes. Cashless care still starts AMBER at T=0. |
| **OpenWA / WhatsApp outage, or an unlinked phone** | Messages aren't delivered. | Automatic **SIMULATED_OUTBOX** fallback with the error recorded. The UI drawer shows exactly what would have gone out. Configurable timeout (`OPENWA_TIMEOUT_MS`). |
| **Spoofed `VERIFY` replies** | Someone tries to unlock cashless care without police confirmation. | Only phone numbers registered in `police_officers` can verify. Webhooks can require an **HMAC signature**, and duplicate deliveries are dropped by idempotency key. |
| **Public map tiles blocked or rate-limited** | OpenStreetMap's volunteer tile servers return "403 Access blocked" if the page hides its Referer or traffic is heavy. The map turns grey. | The app sends `Referrer-Policy: strict-origin-when-cross-origin` and uses the official `tile.openstreetmap.org` URL, as OSM's tile policy requires. Routing, alerts and the eDAR flow don't depend on map tiles. A production rollout should switch to a commercial or self-hosted tile provider. |
| **Stale hospital readiness** | Routing trusts toggles that no longer match reality. | Toggles are timestamped and broadcast live. A real deployment needs HMIS integration or a mandatory shift-change refresh. *Known gap in this PoC.* |

**Known PoC limitations, stated honestly:**
- The terminal PIN is a shared demo secret; there are no per-user accounts or RBAC.
- The `/police-edar` deep link isn't individually authenticated; production would use signed one-time links.
- The eDAR token is simulated and not integrated with the iRAD/eDAR backend.
- SQLite in `/tmp` is wiped on each Render restart.
- Scheme rules are simplified to the caps shown above.

---

## 7. Demo and Pitch Links

- 💻 **Source repository:** https://github.com/Mayajaisingh/rahat-setu
- 🎬 **2-minute demo video:** https://drive.google.com/file/d/1aVMpJl91RXnR8hWVSlMoLaCuGlFujvNI/view
- 📊 **10-slide pitch deck:** https://canva.link/ywwjb05953e6pkl
- 🌐 **Live deployment (Render):** _<add https://rahat-setu.onrender.com link here>_

---

## 8. Team

| Member | Role |
|---|---|
| **Sri Ram** | System Architecture, Multimodal Triage, OCR & Real-Time Routing Engine |
| **Ponprathiba** | Healthcare Policy Mapping, Insurance Renewal GTM, Hospital Readiness Dataset & Unit Economics |

---

### Project layout
```
├── server/
│   ├── index.js              # Express + Socket.io; serves dist/ with SPA fallback
│   ├── config.js · db.js · seed.js · realtime.js
│   ├── routes/api.js         # REST API (+ terminal auth)
│   ├── routes/webhooks.js    # POST /api/webhooks/openwa
│   └── services/
│       ├── openwaService.js  # OpenWA client + SIMULATED_OUTBOX fallback + HMAC
│       ├── routingEngine.js  # capability filter, scoring, midway rendezvous, polytrauma rule
│       ├── caseService.js    # case workflow, break-glass, eDAR, Hour-36, OCR match, inbound commands
│       └── demoService.js    # 8-step 1-Click Demo
├── shared/domain.js          # presets, severities, keyword extraction, scheme mapping
├── src/                      # React SPA (pages per stakeholder, components, lib)
├── tests/rahat.test.js       # node:test suite
├── render.yaml · .env.example · package.json
```
