# Custom Hero Wars tools

Primarily for F2P players: read-only exports for planning and optional HWH
automation for repetitive battles. See the
[root guide](../README.md) for installation links, Firefox recommendations,
AI-sharing precautions, and automation safety.

| Directory | Guide |
| --- | --- |
| Menu | [Azra submenu and supported tools](menu/README.md) |
| Advisor | [Live F2P Investment Advisor](advisor/README.md) |
| Hero | [Hero Stats Overlay and Soul Farm](hero/README.md) |
| Pet | [Pet Stats Overlay: roster and full available library exports](pet/README.md) |
| Titan | [Titan Stats Overlay](titan/README.md) |
| Resource | [Resource Inventory Overlay](resource/README.md) |
| Ascension | [Ascension Stats Overlay](ascension/README.md) |
| Ascension inventory | [Ascension Inventory Overlay](ascension-inventory/README.md) |
| Dungeon | [Dungeon Progress](dungeon/README.md) |
| Campaign | [Campaign Progress](campaign/README.md) |
| Arena | [Arena and Grand Arena Helpers](arena/README.md) |

The Azra companion groups only its six supported HWH tools; standalone stats
overlays keep their own controls. Numbered exports outside this directory
are references and are not covered by these custom-tool guides.

Every custom userscript has a basename-matched `.test.cjs` suite. Individual
commands are in each guide; the [root regression guide](../README.md#regression-tests)
includes the command to run all suites. Tests use mocks, not live battles.
