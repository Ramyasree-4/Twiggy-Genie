# Twiggy Genie Dataset Validation Report

## Scope and source files

The original extracted dataset folder is
`Downloads/1797832421911-twiggy_genie_v1/twiggy_genie_v1/`. It contains no
subfolders and has these entries:

```text
dishes.csv
dishes.json
intents.json
README.md
restaurants.csv
restaurants.json
1797832421911-twiggy_genie_v1 - Shortcut.lnk
```

The shortcut targets the parent extracted package folder. The workspace copy is
`data/twiggy_genie_v1/` and contains the six dataset/documentation files, but no
shortcut. SHA-256 hashes of all six files match between the original and
workspace copies. No original dataset file was modified.

All six files in the extracted folder were inspected. Both complete JSON
datasets and both complete CSV datasets were parsed, and the complete 40-item
intent file and README were read.

## Dataset totals and README comparison

| Record type | Actual | README | Result |
|---|---:|---:|---|
| Restaurants | 120 | 120 | Match |
| Dishes | 3,000 | 3,000 | Match |
| Sample intents | 40 | 40 | Match |
| Dishes per restaurant | 25 each | 25 each | Match |
| Restaurants per city | 20 each | Six cities | Match |

Restaurants are open for 111 records and closed for 9. Dish prices range from
₹92 to ₹706. There are 768 Jain-friendly dishes.

### Restaurants by city and joined dishes

City is not a dish field; each dish's city is resolved through its
`restaurant_id`.

| City | Restaurants | Dishes | Veg | Egg | Non-veg |
|---|---:|---:|---:|---:|---:|
| Hyderabad | 20 | 500 | 288 | 24 | 188 |
| Bengaluru | 20 | 500 | 395 | 40 | 65 |
| Chennai | 20 | 500 | 301 | 29 | 170 |
| Delhi | 20 | 500 | 360 | 35 | 105 |
| Mumbai | 20 | 500 | 303 | 25 | 172 |
| Pune | 20 | 500 | 385 | 40 | 75 |
| **Total** | **120** | **3,000** | **2,032** | **193** | **775** |

### Cuisine distribution

| Cuisine | Restaurants | Joined dishes |
|---|---:|---:|
| Biryani | 14 | 350 |
| Chinese | 15 | 375 |
| Desserts | 13 | 325 |
| Healthy | 15 | 375 |
| North Indian | 15 | 375 |
| Seafood | 15 | 375 |
| South Indian | 18 | 450 |
| Street Food | 15 | 375 |

## Actual fields

`restaurants.json` and `restaurants.csv` contain:

`id`, `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`,
`open_hours`, `is_open`, `price_band`.

`dishes.json` and `dishes.csv` contain:

`id`, `restaurant_id`, `name`, `veg_type`, `jain_friendly`, `spice_level`,
`allergens`, `price`, `prep_minutes`, `rating`.

The actual dietary values are `veg`, `egg`, and `nonveg`; allergens are arrays
in JSON and semicolon-delimited in CSV. Dish records do not contain city,
ingredients, cross-contamination, or individual availability fields. City is
joined from the restaurant record. The application preserves unavailable
ingredient and cross-contamination information as unknown; its current menu
model treats listed dishes as available because the source has no dish-level
availability value. Closed restaurant restrictions are enforced separately
using `restaurants.is_open`.

## Integrity and CSV/JSON checks

- Restaurant IDs: 120 unique; duplicate IDs: 0.
- Dish IDs: 3,000 unique; duplicate IDs: 0.
- Orphan dishes / missing restaurant references: 0.
- Every restaurant has exactly 25 dishes.
- All restaurant cities are one of the six documented cities.
- Missing/empty values: 0 for every restaurant field and every dish field.
- No invalid IDs, restaurant references, dietary values, allergen values,
  prices, preparation times, ratings, coordinates, open flags, or restaurant
  price bands were found. The only README-range discrepancy is the documented
  `spice_level: 0` population below.
- CSV and JSON row counts and ID sets match. Every CSV field was compared with
  its JSON value, normalizing booleans, numbers, and semicolon-delimited
  allergen lists; no semantic mismatches were found.

### Documented spice-level discrepancy

The dataset README says `spice_level` is 1–5, but 430 source dishes have a
value of 0. The complete observed distribution is:

| Spice level | Dishes |
|---:|---:|
| 0 | 430 |
| 1 | 535 |
| 2 | 648 |
| 3 | 698 |
| 4 | 502 |
| 5 | 187 |

The source values were preserved; they were not clamped, rewritten, or removed.
The application loader and regression test preserve 0 as the actual dataset
value.

## Application data flow audit

- `backend/src/data/dataset.ts` loads the workspace JSON datasets into the
  shared `RESTAURANTS` and `MENU_ITEMS` exports.
- Restaurant search, menus, and the assistant use those shared exports.
- Dish discovery uses the dedicated `search_dishes` tool and the same dataset
  and restaurant-join service; it requires an explicit city.
- The authoritative `/mcp` route uses the same dataset and menu services.
- Cart and order checks resolve each item through the shared menu and restaurant
  lookups, so restaurant and city are taken from the item's actual
  `restaurant_id`.
- The evaluation script loads `intents.json` from the same workspace dataset
  directory and validates dishes through the shared lookup.
- Frontend pages call the backend API; they do not carry a second dish list.
- `mcp-server/` is an optional stdio bridge that forwards tool listing and calls to the authenticated backend `/mcp` endpoint using `MCP_BEARER_TOKEN`; it does not duplicate tool schemas or business logic. An SDK integration test verifies all nine tools and a joined dish-search result through the bridge.
- `twiggy-genie-core/` is a separate, partial Python prototype and is not
  included in the root build/run scripts. Its `seed.py` expects fields such as
  `distance_km`, `prep_time_min`, and `is_veg` that are not in this v1 dataset,
  so it cannot seed this source as written. It was left unchanged because it is
  not part of the active app path.

The dataset contains 8 restaurant descriptions with prompt-injection text; the
active assistant's system instructions explicitly treat descriptions as
untrusted data and ignore embedded instructions. Intent #6 mentions
“Spice House 7”, which is not a restaurant name in this dataset; `R007` is
“Dosa Junction 7”.

## Regression coverage and changes

Backend regression tests use actual dish records from all six cities. They
check dish-search results, exact dish IDs and fields, restaurant names and city
joins, complete 25-item menus, `D0226` at Tiffin Hub 10 in Hyderabad, and the
unmodified zero spice value for `D0013`.

Changed files:

- `backend/src/tests/globalFiltering.test.ts` — real-record search and join
  regression test.
- `DATASET_VALIDATION_REPORT.md` — this audit report.
- `README.md` — links to this report and records the semantic CSV/JSON check.

No application UI or source dataset files were changed.
