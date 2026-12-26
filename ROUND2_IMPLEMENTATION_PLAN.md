# Round 2 Implementation Plan

## 1. Current implementation

- React/Vite/TypeScript frontend with existing Twiggy Genie pages and shared application context.
- Express/TypeScript REST backend with JWT authentication, restaurant/dish dataset loading, cart, orders, MCP endpoint, and assistant routing.
- MCP Streamable HTTP endpoint mounted in the backend with eight commerce tools.
- Deterministic MCP orchestration plus optional external AI provider hooks.
- CSV and JSON datasets for 120 restaurants and 3,000 dishes stored under `data/twiggy_genie_v1/`.
- Existing unit, integration-style, regression, and evaluation scripts.

## 2. Audit priorities

1. Establish the executable baseline with TypeScript builds and the existing backend test suite.
2. Validate JSON/CSV parity, IDs, restaurant/dish relationships, cities, cuisines, and dataset counts.
3. Verify authentication, token handling, profile updates, cart/order ownership, and invalid authorization behavior.
4. Verify confirmation-ID binding, expiry, reuse, cart digest, and all MCP tool schemas.
5. Verify assistant intent routing and remove stale-context, search-only mutation, city, budget, diet, and quantity bugs.
6. Assess persistent storage, order lifecycle, UI authentication, and responsive behavior.
7. Run all 40 dataset intents and save reproducible measured results.
8. Complete architecture/compliance/evaluation documentation and deployment readiness.

## 3. Implementation sequence

- Preserve the existing UI and all working routes/components.
- Fix concrete build or test failures first.
- Integrate the full on-disk dataset without regenerating or modifying source files.
- Harden authentication and user isolation.
- Harden cart/order confirmation and MCP behavior.
- Correct assistant routing and stale state.
- Add persistence for users, carts, orders, confirmations, and chat context where required.
- Add/fix focused tests instead of removing failing tests.
- Run build, test, eval, and MCP/client checks.
- Update README and create compliance/deployment documents from actual results.

## 4. Audit status

- Dataset: complete JSON/CSV sources loaded; 120 restaurants and 3,000 dishes validated.
- Backend build: PASS
- MCP server build: PASS
- Frontend production build: PASS
- Backend tests: PASS (117/117)
- 40-intent evaluation: PASS (40/40)
- REST confirmation-ID flow: preview required before confirmed placement.
- Runtime persistence: users, carts, orders, confirmations, and session state are persisted to `backend/runtime-state.json` in local deployments.
