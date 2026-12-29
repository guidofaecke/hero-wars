# Ascension Inventory Overlay

Install [ascension-inventory.user.js](ascension-inventory.user.js) in
Tampermonkey and reload. See the
[installation guide](../../README.md#installation). Select **Asc Inv** to
show/hide the export area; **Mode** switches between JSON and TSV.

Reports captured crystals/insignias, ascension gear, and unopened
ascension-related chests. Chest details include available drop definitions;
they do not mean those contents have already been received.

The overlay observes inventory responses and caches library/localization
tables in browser local storage. Open inventory screens if output is empty
or incomplete. Item/chest classification uses known IDs and definition/name
heuristics, so unknown releases or unresolved drop tables may be omitted.
Missing entries do not establish zero holdings.

Copy output for AI-assisted F2P resource planning and combine it with the
[Ascension Stats Overlay](../ascension/README.md). Verify costs and chest
contents in the game before acting, and wait for fresh inventory data after
switching accounts. This tool never opens chests or spends materials.

Regression tests:
`node --test "My Overlay/ascension-inventory/ascension-inventory.test.cjs"`
from the repository root. Covers owned materials versus unopened chest
contents, gear fallback filtering, and partial inventory preservation.

[Back to all tools](../README.md)
