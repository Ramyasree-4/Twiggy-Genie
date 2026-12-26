# Twiggy Genie: core backend (partial build)
Commerce rules, `/api/eval/token` and 8 MCP tools at `/mcp` (Streamable HTTP, bearer auth).

    pip install -r requirements.txt
    export JWT_SECRET=$(openssl rand -hex 32)   # DATABASE_URL optional (SQLite default)
    python seed.py restaurants.json dishes.json
    uvicorn app:app
    pytest

Token: `curl -X POST localhost:8000/api/eval/token -H 'content-type: application/json' -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'`

Inspector: `npx @modelcontextprotocol/inspector`, Streamable HTTP, URL `http://localhost:8000/mcp`, header `Authorization: Bearer <token>`.
Cursor (`mcp.json`): `{"mcpServers":{"twiggy":{"url":"http://localhost:8000/mcp","headers":{"Authorization":"Bearer <token>"}}}}`
Claude Desktop (via bridge): command `npx`, args `["mcp-remote","http://localhost:8000/mcp","--header","Authorization: Bearer <token>"]`

## Design decisions (for the walkthrough)
- Rules run in `check()`, on add, view, preview and place, so no prompt can bypass them.
- Missing allergen data blocks the dish for allergic users.
- Confirmation is consumed by one conditional UPDATE in the order transaction; a digest binds cart, prices and profile.
- Orders over budget are rejected; over 2000 also needs an acknowledgement flag.
- The server cannot prove a human said yes; the agent or MCP client must enforce that.

## Not done
Typed output models (output schemas are generic),
Dataset import unverified, frontend, Genie agent, signup/login/profile, commerce REST routes, migrations, evaluations, ARCHITECTURE.md, deployment.
