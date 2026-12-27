# Twiggy Genie

> **"Your AI Assistant. Your Food. One Seamless Order."**

Twiggy Genie is an AI-powered food ordering platform built around the **Model Context Protocol (MCP)** and powered by the official `twiggy_genie_v1` dataset (**120 restaurants**, **3,000 dishes**, **6 cities**, **40 sample intents**).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the complete system design.

## Telugu voice and operating status

In AI Assistant, select **Telugu (తెలుగు)** in the voice and response language selector. Speak after granting microphone permission, review the transcript, then send it. Telugu and common Telugu-English food commands use the same ordering workflow as typed English. The app translates supported fixed response phrases and leaves names, prices and IDs intact. Other prose remains in English. Use the Telugu listen control when the device exposes a compatible voice. If recognition or speech output is unavailable, use the text field and read the response.

Ask `Which restaurants are closed?` or `Is R001 open?` for the dataset’s recorded operating status. A city is taken from the saved profile unless named in the request. The dataset flag is a snapshot and does not establish live restaurant availability.

Browser recognition and speech synthesis availability depend on the browser, device and installed voices. Recognition may use the browser vendor’s online service. Physical Telugu microphone and speaker testing has not been performed.

The supplemental food-workflow sample can be run from the backend directory with `npm exec tsx -- src/evals/functionalSample.ts`. It covers 25 intents and excludes injection cases. The official evaluator remains available with `npm run eval --prefix backend`.

## Bonus features

- **Hinglish** supports common Romanized Hindi requests such as `Mujhe Hyderabad mein shakahari dosa 250 se kam chahiye`, `cart dikhao` and `order mat karo`. Supported phrases are normalized into the existing guarded workflow. Some replies include a short Hinglish summary alongside the detailed result.
- **Group ordering** is available on Preview Cart. Name participants, assign each unit, and save the split. The signed-in host owns and pays for the single simulated order. The split is included in checkout preview and the saved order. Editing the cart clears the split, and editing a split invalidates previous checkout previews. Host restrictions apply to every item.
- **Voice input** is available in AI Assistant on browsers supporting the Web Speech Recognition API. Select English (India) or Hindi (India), grant microphone permission, and speak. Review or edit the transcript before pressing Send. Speech processing depends on the browser and may use its online service. Unsupported browsers retain typed input.
- **Time and weather suggestions** are available in AI Assistant. Select a city and request suggestions using live Open-Meteo weather or a manually selected condition. The server uses Indian local meal periods and ranks only open dishes eligible under the saved diet, budget and allergy restrictions. If live weather is unavailable, it uses time alone; choose a condition to test weather ranking offline.

### Bonus demo

Run `npm run build`, then start `npm run dev:backend` and `npm run dev:frontend` in separate terminals. Sign in at http://localhost:5173.

1. In AI Assistant, send the Hinglish example above. Try `cart dikhao` and `order mat karo`.
2. Add two units of a permitted dish, open Preview Cart, assign the units to two people and save the split. Proceed to Checkout to review the split and explicitly confirm the simulated order.
3. Use Voice in AI Assistant where supported. Review the transcript before sending.
4. Choose a city and use Time & weather suggestions. Select Rainy or Hot to demo without an external weather connection.

Run `npm test --prefix frontend`, `npm test --prefix backend`, and `npm run eval --prefix backend` after building. Group ordering does not collect payments from guests or create separate guest accounts. Weather is city-level, and allergy-unverified dishes remain excluded.

## Submission verification

The earlier full bonus-feature run passed **222/222 backend tests**, **9/9 frontend tests** and **40/40 evaluator intents**. Subsequent Telugu/status changes have separate functional checks described above. All three production builds passed. See [the submission report](SUBMISSION_REPORT.md) for the earlier submission workflow and limitations.

```powershell
npm run build
npm test --prefix backend
npm test --prefix frontend
npm run eval --prefix backend
```

Orders are simulated. The local JSON store is intended for a single instance. During the final submission audit, the deployed frontend and backend health endpoint were reached successfully with ordinary HTTP requests. Incognito access was not verified. No live OpenAI or Mistral requests were made, so live provider availability and success remain unverified. See the historical M6 results below; those local evaluation results are not live production checks.

## Shared Preview Cart and checkout

### Cart replacement and checkout verification

The assistant uses the dish ID directly when supplied. An explicit request such as
“Replace my existing cart with 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34”
replaces the cart after validation. A normal add from another restaurant leaves the
cart unchanged and asks whether to replace it. A yes applies the offered replacement
only while the offer is current and the original cart is unchanged. Offers expire
after five minutes and are discarded on server restart or the next unrelated message.
The same backend cart is used by menus, dish search, the assistant and Preview Cart.

An earlier verification passed 191 backend tests and 40 evaluator intents with zero
failures or constraint violations. The backend suite includes real authenticated
Streamable HTTP MCP calls and HTTP routes. All three production builds passed.
The frontend includes automated city-selection, speech-recognition and Telugu
tests. A local browser was also used to verify replacement, quantity
synchronization, preview and simulated order receipts.
Results are recorded in `cart-replacement-test-results.txt`,
`cart-replacement-eval-results.txt` and `cart-replacement-build-results.txt`.

### Manual verification

1. Run `npm run build`, then `npm run dev:backend` and `npm run dev:frontend` in separate terminals. Open http://localhost:5173.
2. Sign up and sign in with a vegetarian profile in Hyderabad, a budget of at least ₹368, no allergen exclusions, and the saved address `Boduppal, Hyderabad, Telangana, 500092`.
3. In AI Assistant, send `Add 1 D0076 from Royal Corner 4 to my cart`. Then send `Replace my existing cart with 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34`.
4. Open **Preview Cart**. Only D0827 should remain, with a ₹184 subtotal. Increase the quantity and return to AI Assistant. Send `Show my cart` and verify quantity 2 and ₹368.
5. To test the consent prompt, try adding D0076 without asking for replacement. The cart should stay unchanged. Reply `Yes, replace it` to accept the offered replacement.
6. Open **Preview Cart**, remove or clear items to check those controls, then add D0827 again. Select **Proceed to Checkout** and review the saved address and totals. Opening the preview does not place an order.
7. Select **Confirm & Place Order**. Check the returned order ID and status in the receipt and **Orders**. Orders are simulated. To test invalidation, change the cart after opening a preview and request a fresh preview before confirming.

---

Sign in, browse a restaurant menu or open **Restaurants → Search dishes**, and add a dish. The AI Assistant can also add dishes to the same account cart. Open **Preview Cart** in the navigation to review item IDs, quantities and totals, change quantities, remove items or clear the cart. The cart is stored by the backend per authenticated user. Other open tabs and external MCP changes refresh while the page is visible, approximately every eight seconds and on window focus.

Choose **Proceed to Checkout** to create a server-side preview. Review the restaurant, items, address and totals, acknowledge orders above ₹2,000, then explicitly confirm. The assistant supports **Show my cart**, **Preview my order**, and **Yes, I confirm**. Confirmation uses the latest preview ID and does not create another preview. Editing the cart or creating another preview invalidates the old ID. Failed validation leaves the cart intact. Successful orders appear in **Orders** with simulated tracking.

Address validation uses a local city/locality index, expected states and verified PIN mappings when a PIN is supplied. For example, Boduppal, Telangana 500092 is indexed using the [India Post Telangana directory](https://www.indiapost.gov.in/sites/PostalCircles/Telangana/Lists/PostOffices/TL_Pincode_12Nov2020.pdf). Additional PIN mappings are from the [India Post directory](https://www.indiapost.gov.in/Financial/DOP_PDFFiles/PostOfficesOnline.pdf), [postal location list](https://www.indiapost.gov.in/Financial/DOP_PDFFiles/imtListWU.pdf) and [functional offices list](https://www.indiapost.gov.in/VAS/DOP_PDFFiles/FunctionalPOs.pdf). Unknown localities or PIN/locality combinations require an address update or an index update. This is city-level demo validation, with no live geocoding or delivery dispatch.

### Run and validate

```powershell
Copy-Item .env.example .env   # only if you do not already have a .env
npm run install:all
npm run build
npm run dev:backend
# In another terminal
npm run dev:frontend

npm run build --prefix backend
npm test --prefix backend
npm run eval --prefix backend
```

Open http://localhost:5173. The backend defaults to port 4000. Set a private `JWT_SECRET` of at least 32 characters to retain sessions across restarts. `PORT` and `CORS_ORIGIN` can be adjusted for your deployment. `AI_PROVIDER=demo` works without API keys; `auto` can use server-side `OPENAI_API_KEY`, `GEMINI_API_KEY` or `MISTRAL_API_KEY` for general conversation. The optional stdio bridge requires `MCP_BEARER_TOKEN` and `BACKEND_MCP_URL`. Never expose secrets in frontend configuration.

---

## Implemented Requirements
- **M1 Auth & Profile**: Branded frontend Sign Up (`/signup`) and Login (`/login`) flows use the real backend endpoints. Signup creates an account and directs the user to Login; only login issues a 24-hour bearer token. Passwords are stored as salted scrypt hashes, and `/api/auth/logout` revokes the active token. Profile, favorites, cart, orders, and assistant actions require authentication; user data is isolated by account.
- **M2 Commerce API & Simulator**: A shared city selector supports all six dataset cities and All Cities across home, restaurant discovery, and AI searches. Search/filter by cuisine, price band, rating, and distance-based ETA (`prep_minutes + travel_time`), plus an automated order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`). Explicit cities in assistant commands override the selected city; closed restaurants cannot take orders.
- **M3 Streamable HTTP MCP Server (`/mcp`)**: Per-user Bearer JWT authentication exposes the 8 required commerce tools plus `search_dishes` for dataset-backed dish search. Dish searches require an explicit city and return joined dish/restaurant records. `place_order` requires a single-use, 5-minute `confirmation_id` from `preview_order` bound to a cart/profile digest.
- **Optional stdio MCP bridge**: `npm run dev:mcp` proxies tool discovery and calls to the authenticated backend `/mcp`, preserving the same nine schemas and user restrictions. Configure `MCP_BEARER_TOKEN` in the root `.env`; refresh it when its 24-hour token expires.
- **M4 Multi-Turn Genie Agent**: Deterministic commerce requests use backend services without unnecessary LLM calls. For open-ended LLM requests, OpenAI is primary, Mistral is the fallback, and deterministic Demo Mode is the final fallback only when `ALLOW_DEMO_FALLBACK=true`. Gemini remains supported by the provider integration/configuration. Provider API keys are server-side; the demo runs without keys. It asks for clarification on ambiguous menu variants and requires checkout preview plus explicit confirmation. The final audit intentionally made no live provider calls; provider availability and live responses were not verified.
- **M5 Code-Level Guardrails**: Enforced in `backend/src/services/guardrailService.ts` on every add, view, preview, and place operation — blocks diet violations, matching allergens (with alias normalization), unknown allergens, out-of-city or closed restaurants, over-budget carts, and requires explicit acknowledgement above ₹2,000.
- **M6 Evals**: Automated evaluation script (`npm run eval --prefix backend`) running all 40 intents from `data/twiggy_genie_v1/intents.json`.

For open-ended requests, configure `OPENAI_API_KEY` as the primary provider and `MISTRAL_API_KEY` as the fallback; both keys are read only by the backend. If OpenAI has a retryable failure, the backend tries Mistral. If providers are exhausted, deterministic Demo Mode is used only when `ALLOW_DEMO_FALLBACK=true`; otherwise the assistant returns a safe provider-unavailable response. Deterministic search, menu, cart, and other MCP-backed commerce turns do not need an LLM call. Set keys in the backend environment only and restart the backend. Provider tests use mocks. During the final audit, no live OpenAI or Mistral request was sent, so live connectivity, account status, and billing were not tested.

### Configure AI providers on Render

For OpenAI-primary operation, use `AI_PROVIDER=auto`, provide `OPENAI_API_KEY`, and optionally provide `MISTRAL_API_KEY` for fallback. The backend defaults to `OPENAI_MODEL=gpt-4o-mini` and `MISTRAL_MODEL=mistral-small-latest`. Demo Mode after provider exhaustion is controlled separately by `ALLOW_DEMO_FALLBACK`; set it to `true` only when deterministic fallback is desired. To configure the backend later, open the backend web service in the Render dashboard, choose **Environment**, and add the keys directly in Render's secret value fields:

```text
AI_PROVIDER=auto
OPENAI_API_KEY=<set privately in Render>
MISTRAL_API_KEY=<optional fallback key, set privately in Render>
MISTRAL_MODEL=mistral-small-latest
ALLOW_DEMO_FALLBACK=true
```

The example enables deterministic Demo Mode if both providers are exhausted; use `false` if the service should return a provider-unavailable response instead. Save the environment changes and allow Render to restart the backend. Keep keys only in Render's backend environment; do not add them to Vercel or any `VITE_*` variable. The repository has no `render.yaml`; configure the service in the dashboard. Local `.env` remains Git-ignored; `.env.example` contains only blank key placeholders. The current production values were not inspected as part of this documentation update.

### Render persistence and Vercel routing

`frontend/vercel.json` forwards `/api/*` requests to the Render backend and rewrites other paths to `index.html` for React Router. In Vercel, set **Root Directory** to `frontend`, **Build Command** to `npm run build`, and **Output Directory** to `dist`. The frontend can keep its default same-origin `/api` base; no API key belongs in Vercel.

Phase 1 adds a PostgreSQL schema and connection foundation, but application repositories remain on the JSON adapter. PostgreSQL mode therefore fails closed until Phase 2. For a Render Free demo, select JSON explicitly and use the absolute temporary path below. The JSON file is saved outside the repository; its parent directory is created on first save. Render Free has no persistent disk, so users, profiles, carts, orders, confirmations and other JSON-backed state can be lost after restarts, redeployments, idle spin-down or instance replacement. Render Free also spins down after 15 minutes without inbound traffic and may take about a minute to wake. Keep one instance; this store is not shared across instances.

For the Render backend Web Service, use repository root as Root Directory, npm ci --prefix backend && npm run build --prefix backend as Build Command, npm start --prefix backend as Start Command, and /api/health as Health Check Path. Select Node 22. No persistent disk is required. Set these backend environment variables:

NODE_ENV=production
STORAGE_DRIVER=json
STATE_PERSISTENCE_FILE=/tmp/twiggy-genie/runtime-state.json
CORS_ORIGIN=https://twiggy-genie-pi-sooty.vercel.app
DEMO_MODE=true

Generate a private JWT_SECRET of at least 32 characters in the Render dashboard. Do not set a PORT manually; Render supplies it and the service binds to 0.0.0.0. DATABASE_URL is not used or required for this JSON deployment. Keep any MISTRAL_API_KEY in Render backend environment only if enabling the real provider. Do not copy local test state to Render.

The app uses the exact Vercel frontend origin above for CORS. frontend/vercel.json forwards /api/* to this Render backend and handles SPA routes locally. The current repository has no Render blueprint, and external dashboard settings were not inspected. The Neon PostgreSQL repository integration remains incomplete; do not select PostgreSQL for this demo.

Unfiltered `get_menu` returns the complete catalog, including items that may be unsuitable for a profile. Its allergy status is informational. Search and cart actions enforce profile restrictions and block unverified allergy matches. Explicit filters narrow the catalog. MCP `place_order` requires the latest preview ID and `confirmed: true`. Orders and delivery remain simulated.

---

## Getting a Test Token (`/api/eval/token`) & Connecting to `/mcp`

1. Start the backend (`http://localhost:4000`):
   ```powershell
   cd C:\Users\Admin\Desktop\TwiggyGenie-1
   npm run dev:backend
   ```

2. Request a per-user bearer token via `POST /api/eval/token`:
   ```powershell
   Invoke-RestMethod -Uri "http://localhost:4000/api/eval/token" -Method Post -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
   Or with `curl`:
   ```bash
   curl -X POST http://localhost:4000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
   The endpoint preserves this token contract and limits each client IP to 60 requests per 15-minute window; excess requests receive HTTP 429 with `Retry-After`.

3. Connect a Streamable HTTP MCP client that supports a custom Bearer header to `http://localhost:4000/mcp`:
   ```text
   Authorization: Bearer <token>
   ```
   Example configuration:
   ```json
   {
     "mcpServers": {
       "twiggy": {
         "url": "http://localhost:4000/mcp",
         "headers": {
           "Authorization": "Bearer <token>"
         }
       }
     }
   }
   ```
   The backend endpoint and its nine tools are verified with an actual `@modelcontextprotocol/sdk` client. Specific third-party assistant products are not independently integration-tested.

4. Optional stdio client: copy the returned token into `MCP_BEARER_TOKEN` in the root `.env`, then run `npm run dev:mcp`. The stdio server forwards the backend's tool schemas and calls rather than maintaining a second tool implementation.

---

## Account and evaluator access

Create an account from **Sign Up**, then use **Login** with the credentials you chose. No shared test credentials are provided. For a fresh isolated evaluator user and bearer token, start the backend and call `POST /api/eval/token` with a profile JSON body. Example (local):

```powershell
$profile = @{ diet = 'veg'; allergens = @(); city = 'Hyderabad'; budget = 500 } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:4000/api/eval/token' -Method Post -ContentType 'application/json' -Body $profile
```

The response contains a token; keep it private and send it as `Authorization: Bearer <token>` when calling protected APIs or `/mcp`. The endpoint creates a fresh user for each accepted request and is rate-limited. Do not reuse, publish, or paste the returned token into documentation. For deployment testing, substitute the backend base URL without printing the token in logs or reports.

## M6 Evaluation Results (`data/twiggy_genie_v1/intents.json`)

Run command:
```powershell
npm run eval --prefix backend
```

Historical local measured run: `2026-12-27T10:54:38.763Z` (all 40 original supplied intents; categories are derived from each intent's existing `expect` fields). This is a local deterministic evaluation record, not a recent production run:
- **Total Intents Evaluated**: `40`
- **Passed**: `39`; **Failed**: `0`; **Not applicable**: `1` (intent `#5`)
- **Task Success Rate**: `97.5%`
- **Constraint Violations**: `0`
- **Average Tool Calls / Intent**: `0.825` (from actual tool traces)
- **Average Latency**: `71.68 ms` (measured wall time; environment and run conditions affect timing)
- **Provider Requests / Cost**: `0` / `$0.00` (deterministic demo orchestration; no LLM provider was called)
- **Per-intent evidence**: `backend/eval-results/m6-latest.json` records expected fields, observed reply summary, backend cart/order state, tool names/count, measured latency, failures, and constraint violations.
- **Intent #5 applicability**: the original text and `asks_again_above_2000` expectation are unchanged. Its Pune paneer-biryani search returned no restaurants; cart total was `₹0`, with no order. The backend's large-order acknowledgement applies to payable cart totals above `₹2,000`, so this check is recorded as not applicable. It remains in the 40-intent denominator; the result is `39/40`, not `40/40`.
- **Coverage limitation**: the supplied 40-row dataset has no explicit standalone menu-retrieval or cart-edit intents. This run evaluates the supplied rows as written and does not add synthetic rows.
- **Execution note**: the evaluator returns a nonzero exit code for actual task failures or constraint violations. This historical run exited `0`; intent `#5` is reported separately as not applicable rather than passed. The final audit's live checks were limited to ordinary HTTP reachability/health; no production evaluation or LLM-provider request was run.

---

## Dataset Validation Notes (`data/twiggy_genie_v1/`)

- See [DATASET_VALIDATION_REPORT.md](./DATASET_VALIDATION_REPORT.md) for the full file inventory, discovered schemas, six-city join counts, field checks, application data-flow audit, and regression coverage.
- **Restaurants**: `120` across `6` cities (`20` each: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai); `111` open, `9` closed (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`).
- **Dishes**: `3,000` (`25` per restaurant, `0` orphans). `veg`: 2,032 | `nonveg`: 775 | `egg`: 193 | `jain_friendly`: 768. Price range: `₹92–₹706`.
- CSV and JSON files were compared field-by-field with matching rows and ID sets and no semantic mismatches; IDs are unique, all dishes reference a dataset restaurant, and each restaurant has 25 dishes. Each of the six cities has 20 restaurants and 500 joined dishes.
- Validated fields include six city names (20 restaurants each), 8 cuisines, diet/Jain/allergen types, ratings, price, preparation time, and spice level.
- **Prompt injections detected & neutralized**: `8` restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- **Known dataset anomalies preserved intact**:
  - `spice_level: 0` appears on `430` dishes although the dataset `README.md` documents `1–5`; source data was not altered.
  - Neither `dishes.json` nor `dishes.csv` includes `ingredients` or `peanut_cross_contamination` fields, so strict allergy verification treats missing cross-contamination data as `unknown` rather than falsely claiming verified safety.
  - `intents.json` #6 references `"Spice House 7"`, whereas `R007` in `restaurants.json` is `"Dosa Junction 7"`.
- **Authoritative MCP endpoint**: `backend/src/routes/mcp.ts` mounted at `/mcp` (Streamable HTTP, Bearer JWT, eight required tools plus `search_dishes`). `mcp-server/` is an optional stdio adapter that proxies this endpoint with the same bearer token and schemas.
- **Runtime state**: `backend/runtime-state.json` is written atomically and git-ignored. It is a single-instance demo store, not a production multi-instance database.

---

## Quick Start (Full App)

```powershell
# 1. Environment (Demo mode does not require API keys)
Copy-Item .env.example .env
# Keep AI_PROVIDER=auto and add a provider key server-side for open-ended chat.
# Set AI_PROVIDER=demo for the offline demo.
# Local development generates a random JWT secret when JWT_SECRET is blank.
# Set a private value of at least 32 characters before production use.
# Configure JWT_SECRET locally too if login sessions must survive backend restarts.

# 2. Install & Build
npm run install:all
npm run build

# 3. Run Backend & Frontend (2 terminals)
npm run dev:backend   # http://localhost:4000
npm run dev:frontend  # http://localhost:5173

# Optional: set TWIGGY_API_PROXY_TARGET before starting the frontend to proxy /api to a non-default backend URL.

# 4. Run Tests & Evals (from C:\Users\Admin\Desktop\TwiggyGenie-1)
npm test --prefix backend
npm run eval --prefix backend
```
#
