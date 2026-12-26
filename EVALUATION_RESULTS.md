# Evaluation Results

## Final automated run

Command:

```powershell
npm run eval --prefix backend
```

Final measured deterministic-mode result:

| Metric | Result |
|---|---:|
| Intents | 40 |
| Passed | 40 |
| Failed | 0 |
| Task success rate | 100.0% |
| Constraint violations | 0 |
| Average tool calls per intent | 0.88 |
| Average latency | 29.92 ms |
| Estimated provider cost | $0.00 |

This evaluation tests all intents in `data/twiggy_genie_v1/intents.json`. The latency is environment-dependent. Provider cost is zero because the run uses deterministic Demo mode.

## Dataset verification

The supplied JSON and CSV snapshots were checked directly:

- 120 restaurants and 3,000 dishes in both JSON and CSV.
- Six cities: Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, and Pune.
- 40 sample intents.
- Restaurant and dish IDs match between JSON and CSV; all dish restaurant references resolve.

## Regression and integration checks

- Backend regression suite: **146 passed, 0 failed**.
- `npm run build` passed for the backend, MCP package, and frontend in the latest verification.
- The MCP integration test connects an actual `@modelcontextprotocol/sdk` client to the authenticated `/mcp` endpoint, lists all nine tools with input/output schemas, verifies exact joined dish results and filters, checks restaurant/city validation, and verifies per-user cart isolation.
- The stdio proxy integration test connects a separate SDK client to the stdio process, verifies the same nine backend tools/schemas, and invokes an authenticated dataset-backed `search_dishes` call.
- A six-city dish-search regression independently calls `search_dishes` for all six cities and validates actual dish IDs, restaurants, prices, dietary values, and city joins; no restaurant/cart/order tools are called.
- The authenticated Assistant HTTP endpoint test repeats the six-city request and verifies returned dish records, the exact backend tool traces, and unchanged cart contents.
- The chicken-biryani regression verifies exact dish-name matching, two results where available, explicit zero-result cities, and no invented diet/budget tool arguments.
- The Tiffin Hub 10 conversation is verified to resolve R010 and call `get_menu` with Hyderabad context, without calling `search_restaurants` or order/cart mutation tools.
- A city-context regression verifies selected-city filtering, All Cities search results, and explicit city override. Browser smoke testing verified the shared selector updates restaurant discovery and AI city context.
- Frontend production build passed. No dedicated frontend automated-test script is configured; browser smoke checks cover the main routes, cart/review, and mobile layouts.

Live provider requests were not performed; provider tests use mocks. Orders in the demo are simulated and do not initiate real delivery or payment. The stdio MCP package is only a proxy: it requires a valid `MCP_BEARER_TOKEN` and forwards calls to the authenticated backend `/mcp`, avoiding duplicate business logic. Before deployment, configure a strong `JWT_SECRET`, replace file-backed state with durable shared storage, and choose a production-grade token storage strategy.

The backend regression suite and MCP SDK client tests exercise the authenticated backend endpoint. The 40-intent evaluator invokes the deterministic assistant orchestration in-process; it is not represented as a live external LLM or live restaurant/payment integration.
