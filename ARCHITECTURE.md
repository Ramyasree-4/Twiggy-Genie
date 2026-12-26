# Twiggy Genie — Complete System Architecture

## 1. Overview
**Twiggy Genie** is an AI-powered food ordering demo built around the **Model Context Protocol (MCP)**. It enables users to discover restaurants, browse menus, manage a cart, and place/track simulated orders through a React web UI. The backend exposes an authenticated Streamable HTTP MCP endpoint at `/mcp`, verified with the MCP TypeScript SDK client; individual third-party client integrations are not claimed as tested.

> **Demo / Sample Mode:** When external live restaurant POS or LLM API keys are not configured, Twiggy Genie runs in **Sample/Demo Mode** using the curated dataset and deterministic natural-language-to-MCP tool orchestration. All orders placed in Demo Mode are clearly marked as simulated demo orders with generated order IDs (`TG-...`), never falsely claiming a real-world restaurant dispatch.

---

## 2. Project Directory Structure
```
TwiggyGenie-1/
├── ARCHITECTURE.md
├── README.md
├── .env.example
├── .gitignore
├── package.json              # Root scripts for backend, stdio MCP bridge, and frontend
├── backend/                  # Node.js + Express + TypeScript REST API
│   └── src/
│       ├── config/env.ts     # Server-side env config (API keys never sent to frontend)
│       ├── data/dataset.ts   # Loads data/twiggy_genie_v1 JSON files
│       ├── store/state.ts    # File-backed users, carts, orders, and conversation state
│       ├── services/         # Domain logic (restaurants, cart, orders, AI/MCP orchestrator)
│       └── routes/           # REST API and authenticated backend MCP endpoint
├── data/twiggy_genie_v1/     # Original JSON/CSV challenge dataset and 40 intents
├── mcp-server/               # Optional stdio bridge to the authenticated backend MCP endpoint
│   └── src/
│       ├── index.ts          # StdioServerTransport + authenticated Streamable HTTP client
│       └── tools.ts          # Proxies backend tool listing and calls without duplicating schemas
└── frontend/                 # React 19 + TypeScript + Vite + Tailwind CSS
    └── src/
        ├── api/client.ts     # Typed HTTP client
        ├── context/          # AppContext (cart, user, favorites, orders) & ToastContext
        ├── components/       # Navbar, Footer, Hero, RestaurantCard, MenuItemModal, CartDrawer, OrderReviewModal
        └── pages/            # Home, Restaurants, RestaurantMenu, AiAssistant, Orders, Profile, AboutContact
```

---

## 3. Frontend Pages & Components

### Pages
1. **Home (`/`)**: Hero section with tagline *"Your AI Assistant. Your Food. One Seamless Order."*, animated food showcase, *Get Started* & *Explore Restaurants* CTAs, MCP workflow overview, and featured restaurants.
2. **Restaurants (`/restaurants`)**: Search bar, filters for cuisine, price tier (`$`, `$$`, `$$$`), and availability (`Open Now` / `All`), plus favorite toggling.
3. **Restaurant Menu (`/restaurants/:id`)**: Restaurant banner, Veg / Non-Veg / All filter, dish search, availability badges, and dish customization modal.
4. **AI Assistant MCP Demo (`/assistant`)**: Interactive chat interface where natural-language commands (e.g., *"Find spicy Indian food under $20 and add Butter Chicken to my cart"*) execute real MCP tool calls against the backend, displaying the live JSON-RPC tool trace, updated cart, and explicit order confirmation flow.
5. **Orders & Tracking (`/orders`)**: Active order status tracker (`Confirmed` → `Preparing` → `Out for Delivery` → `Delivered`), demo-mode indicator, and full order history.
6. **Login & Sign Up (`/login`, `/signup`)**: Branded forms backed by real account creation and password verification endpoints.
7. **Profile & Favorites (`/profile`)**: Protected user profile editor, delivery address, dietary preferences, and saved favorite restaurants.
8. **About & Contact (`/about`)**: Platform mission and functional in-app contact form.

### Core Components
- `Navbar`: Brand logo, session-aware Login/Sign Up or Profile/Sign Out actions, shared six-city/All Cities selector, global search trigger, protected cart drawer button with live item count, and Demo Mode badge.
- `Footer`: Session-aware account links, demo/MCP status, and copyright.
- `MenuItemModal`: Portion size, spice level, add-ons, special instructions, and quantity selector.
- `CartDrawer`: Slide-over cart showing item customizations, quantity controls, subtotal, and the current zero-tax/zero-delivery-fee demo total.
- `OrderReviewModal`: Mandatory user confirmation step before any order is placed, showing delivery address, itemized total, and explicit *Confirm & Place Order* action.

---

## 4. Backend Structure & API Endpoints
- `GET /api/health` — Server status & demo mode indicator.
- `POST /api/auth/signup` — Create an account with a salted scrypt password hash. The user signs in separately with `/api/auth/login`.
- `POST /api/auth/login` — Verify credentials and issue a distinct 24-hour bearer token.
- `POST /api/auth/logout` — Revoke the current bearer token server-side.
- `GET /api/restaurants` — List/filter restaurants (`q`, `cuisine`, `priceRange`, `openOnly`).
- `GET /api/restaurants/:id` — Restaurant details and full menu.
- `GET /api/menu/items/:itemId` — Detailed dish info and customization options.
- `GET /api/cart` — Current cart with calculated subtotal, tax, delivery fee, and total.
- `POST /api/cart/items` — Add customized item to cart.
- `PATCH /api/cart/items/:cartItemId` — Update item quantity.
- `DELETE /api/cart/items/:cartItemId` — Remove item from cart.
- `DELETE /api/cart` — Clear cart.
- `GET /api/orders` — List order history.
- `GET /api/orders/:orderId` — Get order details & tracking status.
- `POST /api/orders` — Place order (requires `confirmed: true`).
- `GET /api/user` & `PATCH /api/user` — User profile & preferences.
- `POST /api/user/favorites/:restaurantId` — Toggle favorite restaurant.
- `POST /api/assistant/command` — Natural-language command processor that invokes MCP tools and returns structured results + tool execution trace.
- `POST /api/contact` — Submit contact inquiry.

Profile, favorites, cart, order, and assistant endpoints require a valid Bearer token. Requests without one are rejected instead of being assigned the demo guest account. Session tokens are separately revocable; token hashes are persisted only until their expiry.

---

## 5. Authenticated MCP Endpoint
The authoritative endpoint is `backend/src/routes/mcp.ts`, mounted at `/mcp`. It uses the official MCP SDK's Streamable HTTP transport, Zod-validated inputs, Bearer JWT authentication, per-user state, and JSON `structuredContent` tool results. It exposes the eight required commerce tools and the additional dish-level `search_dishes` tool:

1. `search_restaurants` — city, cuisine, price, ETA, rating, spice, diet, allergens, and query filters.
2. `search_dishes` — required city; searches actual dish records by diet, price comparison, limit, allergens, and query, returning joined restaurant and city fields.
3. `get_menu` — required `restaurant_id`, optional `city` consistency check, profile and menu filters.
4. `add_to_cart` — required `dish_id`, optional `restaurant_id` scope, quantity, and guarded cart options.
5. `view_cart` — current authenticated user's cart summary.
6. `preview_order` — guarded order preview and single-use confirmation ID.
7. `place_order` — requires valid `confirmation_id` and explicit confirmation.
8. `track_order` — status for the authenticated user's order.
9. `cancel_order` — cancels an eligible order owned by the authenticated user.

The test suite connects an actual SDK client, lists all nine tools, executes `search_dishes` and `get_menu`, validates restaurant-scoped adds, and checks that a second authenticated user cannot see the first user's cart. Unauthenticated HTTP access is rejected.

The optional `mcp-server/` stdio adapter requires `MCP_BEARER_TOKEN` and `BACKEND_MCP_URL` (defaults to `http://localhost:4000/mcp`). It proxies list/call requests to this endpoint so tool names, schemas, results, and backend guardrails stay in one source of truth.

## 6. AI Routing, Guardrails, and Checkout
- Deterministic routing handles explicit restaurant menus, exact dataset dish phrases, explicit all-city dish searches through one city-scoped `search_dishes` call per supported city, city/budget constraints, and no-cart/search-only instructions.
- New independent searches/menu requests clear temporary conversation filters unless the user asks to keep them. Authenticated profile diet, allergen, and budget constraints remain enforced.
- Restaurant-specific additions resolve against that restaurant's filtered menu; ambiguous variants ask for a dish ID or full name instead of selecting a substitute.
- Central guardrails validate diet, allergens (including unknown safety data), restaurant status, city, budget, quantity, cart ownership, and order lifecycle.
- `preview_order` issues a five-minute confirmation ID bound to user and transaction digest; placement rejects missing, stale, expired, reused, or foreign IDs. Cart changes invalidate an earlier confirmation.
- Orders are simulated and are not sent to restaurant POS or payment providers.

## 7. Validation

The assistant's tool trace records in-process dispatch through the backend tool executor. The separate `/mcp` endpoint provides the actual Streamable HTTP transport. The submission smoke test exercises all nine tools through an SDK client over HTTP. Shared city state derives from the signed-in profile; selecting All Cities is temporary. Explicit city names in chat affect the request only.
From the project root:

```powershell
npm run build --prefix backend
npm test --prefix backend
npm run eval --prefix backend
npm run build --prefix frontend
npm run build --prefix mcp-server
npm run test:city --prefix frontend
```

The test suite serializes test files because the local JSON state is a single-writer store. `backend/runtime-state.json` is written atomically, is git-ignored, and is suitable only for a single-instance local demo; production scaling requires a managed database.
