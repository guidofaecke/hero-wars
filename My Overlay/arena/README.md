# HWH Grand Arena Helper

Install [grand-arena-helper.user.js](grand-arena-helper.user.js) in Tampermonkey alongside HeroWarsHelper,
reload, and select **Grand Arena Helper** in the HWH menu.

For each offered opponent it gives up their strongest team (using your five
weakest heroes) and splits your ten strongest heroes across the other two. It
shows the best opponent with the win chance first, and attacks only if you
confirm. Running it may refresh your opponent list.

## Limits

- Win chances are a rough estimate from power. Opponents' combat stats are not
  available, so no battle is simulated; skills, roles, and synergy are ignored.
- A hidden team's strength is estimated from the opponent's total power. Its
  heroes are shown only if an earlier battle against that player reveals a
  fitting team.
- Attacks use your saved Grand Arena patronage and send no war flags.

Test: `node --test "My Overlay/arena/grand-arena-helper.test.cjs"`

# HWH Arena Helper

Install [arena-helper.user.js](arena-helper.user.js) the same way and select **Arena Helper**. It lists
every offered opponent with an estimated win chance for your five strongest
heroes and strongest pet, and attacks the best one only if you confirm. The
same power-only estimate applies: no battle is simulated. Attacks use your saved
Arena patronage and send no war flags.

Test: `node --test "My Overlay/arena/arena-helper.test.cjs"`

Both tools appear under **HWH > Azra** when the
[menu companion](../menu/README.md) is installed, or in the flat HWH menu
otherwise. Confirmed attacks are real game actions and use available attempts;
estimates are not guaranteed wins. Do not run competing arena automation
or manual attacks simultaneously. Check the game before retrying an error.

[Installation](../../README.md#installation) | [All custom tools](../README.md)
