# Pet Stats Overlay

Install [pet-overlay.user.js](pet-overlay.user.js) in Tampermonkey and reload.
See the [installation guide](../../README.md#installation). This standalone
read-only overlay does not need the Azra companion.

Select **Pets** to show/hide the export area. **Mode** cycles through roster
JSON, roster TSV, and **Library** JSON. Open the **Pet Sanctuary** if no pet
payload has been captured yet:
the overlay observes game responses rather than fetching a complete snapshot
on demand.

Exports pet IDs/names, levels, stars, ranks, power, next-level potion costs,
next-rank requirements, and patron hero information when available. Rank and
gem-cost details depend on captured game-library definitions. Missing costs
are not proof that an upgrade is free or affordable. Some names use static
fallback tables and may be outdated for newer heroes/pets.

All owned pets are exported without a name whitelist. Live HWH localization
and library names take precedence over static names, including Garnet when
its definition/name is available; unknown IDs remain `Pet #ID`, not guessed.
JSON roster records include `libraryDefinition`. **Library** mode exports
all available pet definitions, including unowned pets, with raw skill references,
patron eligibility, and stats for advisor development or AI review. It uses
captured definitions plus live `lib.data.pet` when HWH is available. Referenced
skill effects may live in separate tables; these exports do not invent them.
Library mode works without a captured owned roster, provided definitions are
available. It lists captured/live entries rather than guaranteeing that all
12 currently available pets have loaded. If no definitions are available,
it displays an explicit library-unavailable message.

The [F2P Advisor](../advisor/README.md#campaign-survival-pet-combination)
reads its own live data; this export is for inspection and development, not
an automatic import into its scoring rules. Unrecognized active-pet effects
remain unscored in the advisor.

Copy the text area for F2P resource planning, spreadsheets, or AI-assisted
patron reviews. Verify current assignments, skill unlocks, and costs in-game.
Library caches use browser local storage; after switching accounts, wait for
fresh roster responses before sharing output. No upgrades or assignments are
performed.

Regression tests: `node --test "My Overlay/pet/pet-overlay.test.cjs"` from
the repository root.

[Back to all tools](../README.md)
