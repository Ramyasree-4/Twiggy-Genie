# Round 2 Compliance Report

## Status summary

| Area | Status |
|---|---|
| M1 Authentication & Profile | PASS |
| M2 Commerce API | PASS |
| M3 MCP Server | PASS (authenticated backend `/mcp` and stdio proxy) |
| M4 Genie Assistant | PASS |
| M5 Safety Guardrails | PASS |
| M6 Evaluation | PASS |
| Local demo readiness | PASS |
| Production deployment readiness | NOT VERIFIED |

## Authentication

- Signup and login use salted `scrypt` password hashing.
- JWT bearer tokens expire after 24 hours.
- Eval tokens generate fresh users with the supplied profile.
- Invalid bearer tokens are rejected instead of falling back to demo data.
- Unknown user IDs are rejected; profile cities are restricted to dataset cities and duplicate profile emails are rejected.
- Favorites, profiles, carts, and orders are persisted by user ID.
- Process environment variables take precedence over `.env`; development uses a generated JWT secret if none is configured, while production requires a private secret of at least 32 characters.

## Commerce

- Full JSON dataset loaded: 120 restaurants and 3,000 dishes.
- Six cities are dynamically derived.
- Restaurant, dish, dietary, budget, rating, spice, and ETA filtering are implemented.
- Closed restaurants cannot accept orders.
- Delivery ETA uses preparation time plus distance-based travel time.
- Exact dish-name searches use dataset values, and new independent searches/menu requests do not silently inherit temporary search filters. Authenticated profile restrictions remain applied.
- A restaurant-specific menu request for Tiffin Hub 10 resolves to R010 in Hyderabad, returns only that restaurant's menu, and does not search restaurants or mutate/preview/place an order.

## Confirmation security

`preview_order` creates a five-minute random confirmation ID bound to the user, cart, prices, city, diet, allergens, and effective budget. Placement rejects missing, invalid, expired, reused, foreign-user, or stale confirmation IDs.

## Persistence

Runtime state is stored locally in `backend/runtime-state.json`, which is excluded from Git. This includes users, carts, orders, confirmations, chat state, and session filters. External production deployments should replace this file-backed store with a managed database before scaling.

## Live smoke verification

- Backend `/api/health`: PASS
- Eval token endpoint: PASS
- Dataset reported through health: 120 restaurants, 3,000 dishes, 6 cities
- Streamable HTTP `/mcp` initialize handshake: PASS
- Actual `@modelcontextprotocol/sdk` client: PASS; listed and invoked the eight MCP tools, verified restaurant/city validation, and confirmed one user's cart is not visible to another user.
- Stdio bridge SDK client: PASS; listed all nine proxied backend tools with schemas and invoked an authenticated `search_dishes` request.
- Backend regression suite: **146 passed, 0 failed**.
- Authenticated Assistant HTTP regressions verify all-six-city dish-level routing, exact chicken-biryani name matching, explicit zero-result cities, and unchanged cart contents.
- 40-intent evaluation: **40/40 passed**, 0 constraint violations, 0.88 average tool calls, 29.92 ms average latency in deterministic mode (latest measured run).
- Frontend production build and browser smoke checks: PASS; six primary routes had no horizontal overflow at 375px.
- Dataset validation: 120 restaurants, 3,000 dishes, six cities, unique IDs, 25 dishes per restaurant, and matching CSV/JSON ID sets. Source dataset was not modified.

## Remaining limitations

- Live OpenAI/Gemini/Mistral calls and third-party assistant clients were not independently tested; valid provider credentials were not configured. Provider tests use mocks.
- The runtime JSON store is suitable for a local submission/demo, not multi-instance horizontal scaling.
- Real restaurant dispatch and live payment processing are intentionally not used; orders are clearly marked demo orders.
- The optional stdio bridge requires an unexpired user bearer token via `MCP_BEARER_TOKEN`; obtain a new token after its 24-hour expiry.
- No separate official point-based scoring rubric was found in the workspace or included with the pasted specification, so an 80+ mark estimate cannot be substantiated.
