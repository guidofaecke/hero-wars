# HWH Campaign Progress

Install [campaign-progress.user.js](campaign-progress.user.js) in Tampermonkey alongside HeroWarsHelper,
save your campaign team in the game, and reload. Select **Campaign Progress**
in HWH, then select one chapter.

Uses your saved heroes, pet, and patronage (supports flat team arrays and
`{ heroes, pet }` objects). Clears normal and Heroic battle missions in
chapter/index order, skipping any mission already awarded at least one star.
Heroic missions use free attempts only; if all three are spent, the run stops
without purchasing a refresh. It does not replay for three stars, raid, buy
energy, or spend emeralds.

Checks fresh mission state and energy before each mission and verifies the
server marks each submitted win as cleared. Energy checks include the mission
library's `cost.stamina` and `tryCost.stamina`; missing/invalid costs stop the run.
An unplayed mission may be absent from `missionGetAll` even when it is
available. Such missions are attempted in chapter order; the server determines
whether they are unlocked. A rejected start stops the run, and the script
warns that its outcome may be ambiguous. The run stays within your selected
chapter.

Stops on chapter completion, insufficient energy, an unavailable mission,
a predicted loss, an error, or **Campaign Stop** (also available by clicking
the progress message). A started predicted win is timed and submitted before
stopping. A losing calculation is never submitted; the started mission may
remain active and may already have spent energy. Check it in the game before
restarting. Errors are reported, not retried.

Do not run Soul Farm, other campaign automation, or manual campaign battles
at the same time.

With the [Azra companion](../menu/README.md), open the tool under **HWH > Azra**;
without it, the button remains in the flat HWH menu.

Regression suite: `node --test "My Overlay/campaign/campaign-progress.test.cjs"`

[Installation](../../README.md#installation) | [All custom tools](../README.md)
