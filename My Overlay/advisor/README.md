# Live F2P Investment Advisor

Install [HeroWars-Live-F2P-Advisor.user.js](HeroWars-Live-F2P-Advisor.user.js) alongside HeroWarsHelper and reload.
Select **F2P Advisor** in the HWH menu to open the panel. It is not displayed
on startup, so it does not cover game controls. **Close** hides it completely;
opening it again refreshes live data.
**Copy output** copies the current guide as plain text, including numbered
steps, collapsed explanations, data warnings, pet combinations, and synergy
checks. It excludes settings and buttons. Clipboard failures are shown in
the status line; copying is disabled until output is available.
Advice is displayed as a numbered next-step review guide, with practical
checks and collapsible **Why this step?** explanations. Data warnings are
separate from the numbered steps. After an upgrade, refresh before spending
again; the list is not an instruction to buy every suggested upgrade.
The other stats overlays are not required. The advisor reads the same raw
hero, pet, titan, artifact-slot and inventory shapes as `103`, `120`, `105`
and `101`, using HWH read-only calls for your current account rather than
unscoped local-storage snapshots or example account data.

Refresh fetches user info, heroes, pets, titans, inventory, teams, and
patronage (pets use `pet_getAll`). Account identity is verified again after fetching. Individual
subsystem failures are shown as unavailable; an account/settings failure
clears advice rather than showing stale or sample data. Refresh also runs
once per minute while the page and advice are visible and Settings is closed.
Closing suspends automatic refreshes. Refresh replaces unsaved settings.

## Account goals

Open **Settings**, edit the JSON, and select **Save for this account**. Storage
is isolated by site, server, and account ID. Saving rechecks account identity;
it never changes the game. The old `hw_*` mock snapshots are not used.

| Setting | Meaning |
| --- | --- |
| `heroIds` | Ordered focus heroes; empty uses your saved campaign team |
| `titanIds` | Focus titans; empty uses the five strongest owned titans |
| `artifactOrders` | Hero ID to three-slot priority, e.g. `{"4":["book","weapon","ring"]}` |
| `artifactTarget` | Optional level target for artifacts; `null` means no explicit target |
| `petGoals` | Pet ID to color code 1-10; Violet is **7**, Violet+2 is **9**; overrides automatic milestones |
| `patronGoals` | Hero ID to desired pet ID, compared with saved campaign patronage |
| `titanLevelGap` | Minimum below-median gap for a catch-up hint (default 15) |
| `resourceReserves` | Entries such as `{"bucket":"consumable","id":85,"keep":100}` |

Use IDs from the stats overlays. Empty goal maps impose no account-specific
build. In the absence of explicit pet goals, active campaign pets and all saved
campaign patrons are suggested for a Violet (7) patronage-skill milestone.
No pet IDs receive special milestone targets. The supplied library entries
for Merlin and Oliver both have `favorSkill: {baseStat: "intelligence", tier: 4}`;
this does not distinguish Loyalty Skills or establish a Violet+2 unlock.
An explicit `loyaltySkill` descriptor (true, positive integer ID, nonempty
string ID/name, or nonempty object) selects Violet+2 (9) automatically.
False/null/zero means no Loyalty Skill; absent/unrecognized metadata remains
unknown. This is a defensive field adapter, not proof that the live library
exposes that field. Pets without a recognized Loyalty Skill descriptor
silently retain the Violet (7) target. Promotion action items appear only
when the known current color is below the target. Use `petGoals` to set
Violet+2 (9) manually when verified in the game.
These checks remain independent of custom `heroIds`;
unassigned owned pets are not automatically flagged. Verify skill requirements
before investing. Patron eligibility is checked against the game library
when available; suggestions still require manual checks for competition and
skill requirements. Names use HWH's game translations, falling back to IDs.

## Recommendation limits

Hero promotion reviews use the saved active campaign squad independently of
custom artifact-focus `heroIds`. Rank names cover White through Red+2; the
maximum and next available rank come from each hero's live library color
definitions, not a fixed rank cap. Gear uses the first non-nullish field in
`slots`, `items`, `equip`, `equipment`; truthy/non-zero object or array entries
count as equipped, bounded to six. Without gear data, rank-based promotion
reviews still appear with unknown progress and no gear warning; they never
claim immediate readiness. Heroes at their library maximum receive no promotion.
Priority is 6/6 equipped, then 4-5/6, then 0-3/6; within each tier, dynamic
class weight determines order. Dorian uses 0.5 below 6/6. All-six readiness
means no additional gear is needed, not verified zero cost or eligibility.
Promotion reviews precede artifact reviews and do not change their formulas.

Automatic hints cover focus-hero level gaps, lowest artifact levels, used-pet
milestones, and focus-titan level gaps. They are explicitly heuristics, not
verified optimal builds, affordability calculations, or role-specific rules.
Artifact hints rank descending by `gap * weight * starMultiplier`. Weights
come from live `lib.data.hero[id].roleExtended`: Warrior/Marksman/Mage 1.45,
Tank (`melee_tank`) 1.30, Control/Support 1.10, Healer 0.95.
For mixed classes, healer takes precedence, then tank, then damage, then
utility; Aidan's healer/mage is therefore weighted as a healer.
Class strings in `roleExtended` (array or string), `role`, `type`, and `class` are
normalized for case, whitespace, hyphens, and snake_case. Fighter, Damager,
and Assassin are damage aliases (1.45), including compound values such as
`MELEE_FIGHTER`. When class is unrecognized, Adam (73) receives fighter weight
1.45; otherwise primary-stat heuristics use agility/intelligence 1.45 and
strength 1.30. Explicit recognized classes take precedence. These fallbacks
are labeled as heuristics, not verified classes. Positioning alone does not
establish class; missing class and primary stat use neutral weight 1.
These rules are shared across accounts; no account-specific lineup is imposed.
Orion (13) uses the requested level breakpoint: below hero level 100 weight
1.15, at/above 100 weight 1.45. Unknown level uses neutral 1 with an explanation.
This is a configured proxy, not verification of Full Charge's actual skill level.
The shared reference level is
`artifactTarget`, or the highest known artifact level across all selected
heroes' slots plus one when no target is configured. There is no hardcoded
level cap in this calculation, including at levels 100 and 130.
`gap = Math.max(1, referenceLevel - chosen.level)` and
`starMultiplier = 1 + (chosen.stars ?? 0) * 0.05`, using the live artifact
`star` field. Unknown stars contribute no bonus. Each hint explains its score.
This is a deterministic efficiency heuristic, not measured stat gain per
material: it does not calculate actual stat scaling or upgrade costs.

Dorian uses weapon 1.0, book 0.5, ring 0.0. Weapon comes first, with a
three-star activation reminder when its known star count is below three.
Ring is excluded even if explicitly placed first in `artifactOrders`.
Book is considered only after weapon reaches an explicit `artifactTarget`
and a configured scroll reserve has known inventory above its reserve;
it is ranked behind all other artifact hints. With no explicit target,
weapon remains his recommendation. Unknown scroll budgets do not imply spare
materials; above-reserve scrolls do not prove the correct upgrade material is
available. His aura utility does not justify a lowest-ring upgrade.

Other hints remain grouped by category; this is not a global spending plan.
Missing artifact slots and resource amounts stay unknown, not zero. Pet color
comes from the live `color` field. Inventory reserves use exact bucket/ID
entries, not guessed names such as "skinStoneChests".
Titan median-gap hints also recommend universal Health/Attack Seals before
elemental Crowns, emphasizing Physical-Attack-scaling healing/AoE for
Hyperion (4003) and Solaris (4043). This is not a calculated artifact ROI.

No event calendar, live event overlap checks, spending, purchases, assignments,
or battle automation are performed. Above-reserve inventory is not a signal
to spend. The advisor remains a read-only planning aid.

## Team impact

A separate section reviews the saved campaign team (not the investment-focus
list). Conservative primary-damage rules currently cover Galahad, Dante, Adam,
Orion, and Folio. Other heroes are explicitly unclassified; basic attacks,
hybrid skills, and damage shares are not inferred from primary stats.

Dorian's team Physical Attack buff is related to the known physical-primary
allies, with a warning that aura range and positioning cannot be established
from saved IDs. Mixed damage types are highlighted. Weapon artifact IDs are
resolved using `hero[id].artifacts[0]` and `artifact.id`; unfamiliar effects
are not guessed. Successful artifact-definition lookups and compatible
patron assignments do not emit boilerplate lines. Missing definitions,
unknown/incompatible eligibility, duplicated assignments and competing
patron goals remain visible.

These rules do not alter artifact rankings or quantify buff magnitude, timing,
stacking, marginal damage, survival, or combat outcomes.

## Campaign-survival pet combination

The combination search uses the actual saved campaign team and owned pets.
Only pets with color >= 7 and library eligibility are evaluated, so a Blue+2
pet is not treated as interchangeable with a Violet-ready patron. It maximizes
the number of uniquely assigned patrons, then total stat-fit score across the
team. No pet is assigned to two heroes.

Stat-fit points: defensive HP/armor/magic defense 12; Astaroth HP/armor adds 16;
Dorian armor adds 10; known physical/magic-primary attack or penetration adds
10; Adam dodge adds 20. Level/130 (capped at 1) and power/100000 (capped at 1)
are small readiness tie-break contributions. These are rule weights, not
measured bonus values; library multipliers and actual pet intelligence are
not used to claim effective HP or damage gains.

Every owned library-defined playable Violet-ready pet is considered for
active use. Scored survival preferences remain Axel, then Oliver, then Khorus.
Other eligible pets are listed as **unscored, not ranked**, with the current
active pet marked; unknown effects do not imply weaker pets. Missing library
eligibility is reported rather than guessed. No scored choice is claimed to
outperform those unscored candidates. Live localization/library names cover
new pets such as Garnet without guessing its ID. Use the [Pet Stats Overlay](../pet/README.md)'s
**Library** mode to export definitions for further skill-rule development.
Active use does not exclude patronage for that pet. Unclassified pets/skills
are not guessed. The section reports
suggested changes from current patrons and incomplete assignments.

This is a best combination **under those survival rules**, not a globally
optimal build. It does not model enemy damage, pet skill levels, skill unlocks,
aura positioning, or battle outcomes, and does not change assignments or
override configured patron goals. Review conflicting goals before changing
your team.

## Menu, sharing, and troubleshooting

With the [Azra companion](../menu/README.md), select **HWH > Azra > F2P Advisor**.
Without it, the advisor remains in the flat HWH menu. HWH and the game library
must finish loading before the button is available.

Use **Copy output** for AI-assisted F2P planning; include your objective and
remove account/player identifiers before sharing. The advisor's limited
survival rules do not cover every hero/pet skill interaction. Always verify
costs and requirements in-game rather than treating the guide as a spending
queue.

For empty advice, save a campaign team or configure `heroIds`, then Refresh.
For clipboard failures, check browser clipboard permissions. For account/data
errors, refresh after the correct account finishes loading; never replace
unknown data with assumed zero values. The standalone overlays are optional
and do not supply the advisor's live snapshot.

Regression suite: `node --test "My Overlay/advisor/HeroWars-Live-F2P-Advisor.test.cjs"`

[Installation](../../README.md#installation) | [All custom tools](../README.md)
