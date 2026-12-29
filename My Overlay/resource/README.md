# Resource Inventory Overlay

Install [resource-overlay.user.js](resource-overlay.user.js) in Tampermonkey
and reload. See the [installation guide](../../README.md#installation).
Select **Resources** to show/hide the text area; **Mode** switches between
JSON and TSV.

The read-only report groups captured balances and inventory into general,
hero, glyph, pet, titan, and other resources. It retains bucket/ID/count
information so items can be identified even when names cannot be resolved.
Ascension-related items are excluded from these groups; use the separate
[Ascension Inventory Overlay](../ascension-inventory/README.md) for them.

Data comes from observed game responses and cached library/localization
tables. Open relevant inventory screens if data is incomplete. Grouping uses
name/definition heuristics and ID ranges, not a guarantee of item purpose.
Absent items do not establish a zero balance or verified affordability.

Copy the export for F2P budgeting, AI-assisted planning, or exact bucket/ID
reserves in the [F2P Advisor](../advisor/README.md). Remove private identifiers
before sharing. Wait for fresh inventory/balance responses after an account
switch. This overlay does not spend resources or open chests.

Regression tests: `node --test "My Overlay/resource/resource-overlay.test.cjs"`
from the repository root. Covers classification, balances, positive inventory
counts, ascension exclusion, and other-account response filtering.

[Back to all tools](../README.md)
