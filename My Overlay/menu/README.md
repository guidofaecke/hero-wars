# Azra submenu

Install [azra-menu.user.js](azra-menu.user.js) in Tampermonkey alongside HWH and update the six
tool userscripts: Soul Farm, Dungeon Progress, Campaign Progress, Arena Helper,
Grand Arena Helper, and F2P Advisor. Reload the game.

Select **Azra** in HWH to expand/collapse these buttons. Their actions and
running/Stop labels are unchanged. Keyboard Enter/Space also toggles the group.
It starts collapsed and handles tools loading before or after the menu script.
Standalone stats overlays and built-in HWH tools are not moved.

The updated tools still work without this companion, using the original flat
HWH menu. Update the tools as well as installing the companion: old versions
with menu observers may otherwise move their buttons back out of Azra.

## Tool guides

| Button | Documentation |
| --- | --- |
| Soul Farm | [Hero tools](../hero/README.md#soul-farm) |
| Dungeon Progress | [Dungeon guide](../dungeon/README.md) |
| Campaign Progress | [Campaign guide](../campaign/README.md) |
| Arena Helper / Grand Arena Helper | [Arena guide](../arena/README.md) |
| F2P Advisor | [Advisor guide](../advisor/README.md) |

The companion only organizes the menu; it does not start battles or change
tool settings. If buttons remain flat or move back out, ensure both the
companion and supported tools are updated, enabled, and reloaded. HWH must
finish loading before its menu is available.

Regression suite: `node --test "My Overlay/menu/azra-menu.test.cjs"`

[Installation](../../README.md#installation) | [All custom tools](../README.md)
