# Twiggy Genie submission report

## Local verification

| Requirement | Result | Evidence |
|---|---|---|
| M1 Authentication and profile | PASS, local functional tests | Existing authenticated account/profile tests passed with the backend suite. |
| M2 Commerce | PASS, simulated | Cart, menu, search, preview, placement, tracking and cancellation tests passed. Delivery fee is ₹0 in the demo. |
| M3 MCP | PASS, local HTTP and stdio | SDK clients exercised all nine tools, including search_dishes. See the trace below. |
| M4 Assistant | PASS for tested workflows | Mixed restaurant/menu request, multi-turn cart and checkout regressions passed. Open-ended live provider behavior remains unverified. |
| M5 Guardrails | PARTIAL | Existing diet, allergy, budget, availability and checkout tests passed. Missing ingredient/cross-contamination data prevents verified-safe recommendations for affected allergies. No independent security assessment was performed. |
| M6 Evaluation | PASS for supplied evaluator | 40/40 assertions passed, 0 reported constraint violations. The evaluator checks its encoded expectations and does not establish real-world delivery. |
| Deployment | PARTIAL | Local builds passed. No external deployment or live provider connectivity was verified. |

## Changes and issues

- `backend/src/services/aiOrchestratorService.ts` previously asked for a restaurant when discovery and menu requests appeared together. It now searches eligible restaurants and fetches their menus, while declining incompatible non-vegetarian suggestions for vegetarian profiles. Suggested non-vegetarian items for unrestricted profiles must pass the existing dish and budget checks.
- `backend/src/tests/mixedMenuRequest.test.ts` covers the reported request and checks tool calls, menu diet and an unchanged cart.
- `backend/src/tests/submissionCommerceFlow.test.ts` exercises all nine tools through an authenticated HTTP SDK client.
- `backend/src/evals/runEvals.ts` evaluates the entire input list and exits unsuccessfully when assertions fail.
- `README.md` and `ARCHITECTURE.md` now document current results and the difference between assistant dispatch traces and the HTTP MCP endpoint.
- `.gitignore` now excludes temporary runtime-state files created during persistence.

## Results

- Backend build, MCP bridge build and frontend production build passed.
- Backend tests 216 passed, 0 failed, 0 skipped.
- Frontend city-state tests 7 passed, 0 failed. Browser interaction was unavailable, so a visual refresh/login walkthrough was not verified in this run.
- Evaluator 40 passed, 0 failed, 100.0% success, 0 reported constraint violations, 0.82 average tool calls, 41.34 ms average latency and $0.00 estimated LLM cost in deterministic mode.
- The first mixed-menu regression failed because the missing-restaurant clarification ran before discovery. The corrected regression and full suite passed.

Logs are in `submission-build-results.txt`, `submission-backend-results.txt`, `submission-evaluation-results.txt` and `submission-mcp-results.txt`.

## Actual local MCP trace

The authenticated SDK run returned the following results. IDs are generated for this run.

```text
search_restaurants({city:"Hyderabad",diet:"veg",limit:3}) → 3
search_dishes({city:"Hyderabad",diet:"veg",query:"Mysore Masala Dosa",limit:3}) → 3
get_menu({restaurant_id:"R034",city:"Hyderabad"}) → 21 profile-eligible dishes
add_to_cart({dish_id:"D0827",restaurant_id:"R034",quantity:1}) → 1 item, ₹184
view_cart({}) → 1 item, ₹184
preview_order({}) → confirmation_id HUC0ihzJVi3wAcXlZCZqHoGs84vxmQ8J
place_order({confirmation_id:"HUC0ihzJVi3wAcXlZCZqHoGs84vxmQ8J",confirmed:true}) → TG-556388, PLACED
track_order({order_id:"TG-556388"}) → PLACED
cancel_order({order_id:"TG-556388"}) → CANCELLED
```

The mixed assistant request dispatched `search_restaurants` for Hyderabad with `diet:veg, limit:3`, then `get_menu` for R004, R010 and R016 with `diet:veg`. The menus contained 11, 22 and 7 eligible dishes. No cart tool was called.

## Demonstration

1. From the project directory, run `npm run install:all` and `npm run build`. Keep the existing `.env` if present. Demo mode needs no external AI key.
2. Run `npm run dev:backend` and `npm run dev:frontend` in separate terminals. Open `http://localhost:5173`.
3. Sign up, sign in, and set the profile to vegetarian, Hyderabad, budget ₹2,000, with a valid Hyderabad address. Leave allergen exclusions empty for the sample recommendation demo.
4. In AI Assistant enter the reported mixed request from the submission. Show the three menus and the explanation for declining non-vegetarian suggestions. Verify the cart remains unchanged.
5. Send `Add 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34 to my cart`, then `Show my cart` and `Preview my order`. Review the preview and explicitly confirm. Show the simulated order ID and status in Orders.
6. Run `npm test --prefix backend`, `npm run test:city --prefix frontend` and `npm run eval --prefix backend` to reproduce the local checks. Run `npm run build` for all builds.

## Submission limitations

No bonus features were added. Mandatory local flows took priority. The JSON state store is single-instance, orders and delivery are simulated, and the dataset does not establish cross-contamination safety. Live provider calls, a hosted deployment and a browser click-through were not verified. The workspace did not contain Git metadata, so GitHub branch/remote readiness could not be confirmed. Check the destination repository and publish the intended files from your Git checkout. Keep `.env` and runtime state out of the submission.
