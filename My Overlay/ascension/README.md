# Ascension Stats Overlay

Install [ascension.user.js](ascension.user.js) in Tampermonkey and reload.
See the [installation guide](../../README.md#installation).
Select **Ascension** to show/hide the export area. **Mode** switches between
JSON and TSV; **Select Heroes** filters the report and **Clear (Show All)**
resets the selection.

Reports captured hero ascension progress, power, stat totals, and available
tree/node details, including effects and costs when library data can be
resolved. Role-perk descriptions depend on captured localization. Hero
selection is shared with the Hero Stats Overlay through browser local storage.

This is a read-only response observer. Open ascension and hero screens to
populate missing data. Cached definitions, static name fallbacks, unresolved
nodes, or incomplete responses can limit the report; derived totals are not
proof of optimal investment or affordability.

Copy JSON for detailed AI-assisted F2P planning or TSV for spreadsheets.
Pair it with the [Ascension Inventory Overlay](../ascension-inventory/README.md)
to review held materials. Recheck selection and wait for fresh responses after
switching accounts. No ascension nodes are purchased or activated.

Regression tests: `node --test "My Overlay/ascension/ascension.test.cjs"` from
the repository root. Covers node joins, unlocked stat totals, remaining rank
costs, unresolved definitions, and role-perk localization.

[Back to all tools](../README.md)
