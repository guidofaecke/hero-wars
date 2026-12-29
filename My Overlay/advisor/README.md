# Live F2P Investment Advisor

Install `HeroWars-Live-F2P-Advisor.user.js` alongside HeroWarsHelper and reload.
Select **F2P Advisor** in the HWH menu to open the panel. It is not displayed
on startup, so it does not cover game controls. **Close** hides it completely;
opening it again refreshes live data.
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
| `petGoals` | Pet ID to color code 1-10; Violet is **7**, not 3 |
| `patronGoals` | Hero ID to desired pet ID, compared with saved campaign patronage |
| `titanLevelGap` | Minimum below-median gap for a catch-up hint (default 15) |
| `resourceReserves` | Entries such as `{"bucket":"consumable","id":85,"keep":100}` |

Use IDs from the stats overlays. Empty goal maps impose no account-specific
build. In the absence of pet goals, currently used campaign pets are suggested
for a Violet milestone. Patron eligibility is checked against the game library
when available; suggestions still require manual checks for competition and
skill requirements. Names use HWH's game translations, falling back to IDs.

## Recommendation limits

Automatic hints cover focus-hero level gaps, lowest artifact levels, used-pet
milestones, and focus-titan level gaps. They are explicitly heuristics, not
verified optimal builds, affordability calculations, or role-specific rules.
Artifact hints rank descending by level gap times weight: Folio 1.5, Adam 1.4,
Galahad/Astaroth 1.3, others 1.0. The gap is to `artifactTarget`, or to the
hero's highest artifact level plus one when no target is configured. This is
a deterministic heuristic, not a measured return on investment.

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

No event calendar, live event overlap checks, spending, purchases, assignments,
or battle automation are performed. Above-reserve inventory is not a signal
to spend. The advisor remains a read-only planning aid.
