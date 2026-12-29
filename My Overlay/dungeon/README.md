# HWH Dungeon Progress

Install [dungeon-progress.user.js](dungeon-progress.user.js) in Tampermonkey alongside HeroWarsHelper.
Save your dungeon hero team in the game, then select **Dungeon Progress** in
the HWH menu and confirm.

The plugin advances floors/checkpoints with no Titanite target. Hero doors use
your saved living heroes, pet, and patronage. It accepts both a flat saved
team array and a `{ heroes, pet }` team object. Unrestricted titan doors use your
five strongest living titans; elemental doors use up to five living titans
whose IDs match the element used by HWH's Titanite farmer. Titans outside
those ID ranges are excluded from elemental doors, even if their normal
element matches; they can still be used on unrestricted doors. Smaller teams
are allowed, as in HWH's Titanite farmer.
Dead units are excluded using the latest dungeon state.

The progress display shows the current server-reported `floorNumber`, plus
battles won and checkpoints saved **during this run**. The server floor number
was confirmed against the dungeon level displayed in the game during use.

Each available door is calculated using HWH. Predicted wins are preferred,
then surviving team fraction, average health recovery, and remaining energy.
An attacker explicitly marked dead without an HP value, or omitted from the
post-battle states, is conservatively scored as having zero HP. An omission
does not prove the unit died; this affects door ranking only, and the original
calculator result is submitted unchanged. If starting health or a present
attacker's health is otherwise missing, the plugin stops and logs the relevant
health fields and unit IDs in the browser console.
The selected door is restarted if necessary because only the latest preview
can be submitted. If no door predicts a win, or the restarted door no longer
predicts a win, progression stops without submitting a result. The preview
has already started a battle, which may remain active; check it in the game
before restarting and decide whether to retreat or play it manually. It also
stops when all saved dungeon heroes are dead or no eligible team remains for
the available doors.

Select **Dungeon Stop** or click the progress message to stop. An already
started battle predicted to win is calculated, allowed to finish, and submitted
before stopping; it may cause casualties even if Stop was clicked during door
evaluation. A predicted loss is not submitted and may remain active. No new
floor is started afterward. Errors stop progression and are displayed;
if a start/calculation/end fails, check for an active battle in the game before
restarting.

No prediction cards, healing items, revives, or emeralds are used. Do not run
HWH's Titanite farmer or manually fight dungeon battles at the same time.

With the [Azra companion](../menu/README.md), open the tool under **HWH > Azra**;
without it, the button remains in the flat HWH menu.

Regression suite: `node --test "My Overlay/dungeon/dungeon-progress.test.cjs"`

[Installation](../../README.md#installation) | [All custom tools](../README.md)
