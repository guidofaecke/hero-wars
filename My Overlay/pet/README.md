# Pet Stats Overlay

Install [pet-overlay.user.js](pet-overlay.user.js) in Tampermonkey and reload.
See the [installation guide](../../README.md#installation). This standalone
read-only overlay does not need the Azra companion.

Select **Pets** to show/hide the export area. **Mode** switches between JSON
and TSV. Open the **Pet Sanctuary** if no pet payload has been captured yet:
the overlay observes game responses rather than fetching a complete snapshot
on demand.

Exports pet IDs/names, levels, stars, ranks, power, next-level potion costs,
next-rank requirements, and patron hero information when available. Rank and
gem-cost details depend on captured game-library definitions. Missing costs
are not proof that an upgrade is free or affordable. Some names use static
fallback tables and may be outdated for newer heroes/pets.

Copy the text area for F2P resource planning, spreadsheets, or AI-assisted
patron reviews. Verify current assignments, skill unlocks, and costs in-game.
Library caches use browser local storage; after switching accounts, wait for
fresh roster responses before sharing output. No upgrades or assignments are
performed.

[Back to all tools](../README.md)
