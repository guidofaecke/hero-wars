# Hero tools

[Installation and browser recommendations](../../README.md#installation).
These tools primarily support F2P planning; only Soul Farm starts battles.

## Hero Stats Overlay

Install [hero-overlay.user.js](hero-overlay.user.js) and reload the game.
Select **Heroes** in the standalone overlay to show/hide its export area.
Use **Select Heroes** to filter the roster, **Clear (Show All)** to reset the
selection, and **Output Sections** to include or omit skins, artifacts, and
glyphs. **Mode** switches between TSV and JSON.

The output includes hero IDs, names, ranks, levels, power, and the enabled
investment details. It observes game responses and refreshes hero data after
relevant changes; refresh errors appear in its status area. Names are loaded
from the game's English locale when available, otherwise IDs remain visible.

Copy the text area for spreadsheets or AI-assisted build reviews. Saved
selection/output preferences and library caches use browser local storage,
not the advisor's per-account settings. Recheck selections after switching
accounts. Missing definitions or outdated caches can affect labels and
derived values; verify them in the game before spending.

## Soul Farm

Install [soul-farmer.user.js](soul-farmer.user.js) alongside HWH, save your
campaign team, and reload. Open **Soul Farm** under
[Azra](../menu/README.md), or the flat HWH menu without that companion.
Select heroes and confirm **Run Selected Nodes**.

Farms already three-starred Heroic soul-stone missions for owned heroes below
six stars, using remaining free attempts and available energy. It remembers
your selection; the initial default selection favors Astaroth, Heidi, and Thea.
It calculates and submits actual battles rather than raids, and does not buy
energy or refresh attempts with emeralds.

The current saved-team reader expects a flat campaign-team array. If it
reports no team, check the saved team and API shape before retrying. Farming
stops on loss, insufficient energy, completion, or error. A started battle
may already have consumed energy or remain active after an error. There is no
dedicated mid-run Stop button in this tool.

Do not run Campaign Progress, other campaign automation, or manual campaign
battles simultaneously.

## Regression tests

From the repository root:

```sh
node --test "My Overlay/hero/hero-overlay.test.cjs" "My Overlay/hero/soul-farmer.test.cjs"
```

Tests cover glyph thresholds, record sections, account-response filtering,
refresh scheduling, Heroic drop discovery, free-attempt/energy limits, and
loss/error handling with mocked battles. They do not run real game actions.

[Back to all tools](../README.md)
