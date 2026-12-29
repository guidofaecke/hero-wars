# Titan Stats Overlay

Install [titan-overlay.user.js](titan-overlay.user.js) in Tampermonkey and
reload. See the [installation guide](../../README.md#installation).
This is a standalone read-only overlay, not dungeon automation.

Select **Titans** to show/hide the export area. **Mode** switches between TSV
and JSON. **Select Titans**, **Clear Selection**, and the **Top** input control
which titans are exported; an empty/zero Top limit imposes no top-count limit.
Selection preferences are saved in browser local storage.

Reports titan names/IDs, elements, levels, stars, power, skins, and weapon,
crown, and seal artifacts. JSON also includes available next-level/next-star
costs and captured spirit/team data. The overlay observes game responses;
open the relevant titan screens if roster or spirit data has not arrived.

Copy output for F2P dungeon planning or AI-assisted upgrade reviews. Static
name/element fallbacks and cached definitions may not cover new releases
accurately. Unknown costs do not mean free upgrades. After switching accounts,
recheck selections and wait for fresh game data. The overlay does not level,
evolve, equip, or fight with titans.

Regression tests: `node --test "My Overlay/titan/titan-overlay.test.cjs"` from
the repository root. Covers artifact-slot order, library upgrade costs,
element fallbacks, and resolved/unavailable skin stats.

[Dungeon Progress](../dungeon/README.md) | [Back to all tools](../README.md)
