# Hero Wars Tampermonkey Scripts

Personal userscripts for **Hero Wars: Dominion Era**, including custom
HeroWarsHelper (HWH) tools and account-stat overlays. Custom scripts live in
[`My Overlay`](My%20Overlay/); numbered userscripts are retained as exported
reference scripts.

These tools are primarily intended for **free-to-play (F2P) players**, helping
prioritize limited resources and reduce repetitive clicking without relying on
paid upgrades. They can also be used on other accounts; recommendations are
based on the current roster and configured goals.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) and
   [HeroWarsHelper](https://greasyfork.org/en/scripts/450693-herowarshelper).
2. Import the desired `.user.js` files from `My Overlay` into Tampermonkey.
3. Optionally install the **Azra submenu** companion and update its six
   supported tools to group their HWH buttons.
4. Reload the game. Save the relevant campaign or dungeon team before using
   tools that depend on it.

Install only scripts you intend to use. The standalone stats overlays are
not required by the F2P Advisor.

**Browser recommendation:** In general, these scripts work better in
**Firefox** than in Chrome, based on personal use. Your experience may vary
with browser versions and extension settings.

## HWH tools

| Tool | Purpose | Documentation |
| --- | --- | --- |
| Azra submenu | Groups Soul Farm, Dungeon Progress, Campaign Progress, Arena Helper, Grand Arena Helper, and F2P Advisor | [Menu guide](My%20Overlay/menu/README.md) |
| Live F2P Investment Advisor | Read-only, account-specific next-step guide with hero promotions, artifact ranking, pet milestones, survival pet combinations, synergy checks, and **Copy output** | [Advisor guide](My%20Overlay/advisor/README.md) |
| Dungeon Progress | Advances through hero, unrestricted titan, and elemental titan doors until stopped or no predicted winning team remains | [Dungeon guide](My%20Overlay/dungeon/README.md) |
| Campaign Progress | Clears uncleared normal and Heroic battle missions within one selected chapter, using available energy and free attempts | [Campaign guide](My%20Overlay/campaign/README.md) |
| Soul Farm | Hero soul-stone farming tool | [Hero tools guide](My%20Overlay/hero/README.md#soul-farm) |
| Arena / Grand Arena Helper | Power-based opponent estimates and confirmed attacks | [Arena guide](My%20Overlay/arena/README.md) |

The advisor opens only when selected in HWH. Its settings are saved separately
for each server/account. Artifact scores use a shared selected-team level
benchmark, dynamic class weights, and star multipliers without a fixed level
cap. Promotion hints review the active squad's color ranks and equipped gear.
Pet milestones default to Violet (7), or Violet+2 (9) when an explicit library
Loyalty Skill descriptor is available; manual goals override these defaults.
Pet combinations consider all owned Violet-ready patrons with library
eligibility. Active-pet candidates include all owned Violet-ready playable
pets, but only Axel, Oliver, and Khorus have scored survival rules; other
candidates are explicitly unscored, not assumed weaker.

Recommendations are **heuristics**, not verified optimal builds, affordability
calculations, or measured stat-per-material returns. The advisor never spends,
purchases, assigns pets, or starts battles.

## Standalone overlays

Additional userscripts cover [heroes](My%20Overlay/hero/README.md),
[pets](My%20Overlay/pet/README.md),
[titans](My%20Overlay/titan/README.md),
[resources](My%20Overlay/resource/README.md),
[ascension](My%20Overlay/ascension/README.md), and
[ascension inventory](My%20Overlay/ascension-inventory/README.md).
Each guide links to its userscript and explains controls, data sources, and limits.
The Pet Stats Overlay also provides **Mode > Library** JSON for all available
pet definitions, including unowned pets and raw skill references. Live names
support newer pets such as Garnet when available, without guessed IDs.

### Using overlay data with AI

The overlays are useful for sharing current account stats with an AI assistant
to review team builds, compare upgrade priorities, or troubleshoot recommendations.
Copy and paste the relevant overlay output, or use the advisor's **Copy output**
button, and describe your goal so the assistant can reason from your actual
roster rather than generic examples.

Review the output before sharing and remove account/player IDs or other
information you do not want to disclose. AI advice can misinterpret game
mechanics or become outdated; verify costs, unlock requirements, and suggested
changes in the game before investing.

## Automation precautions

Progress tools perform real game actions. Predictions do not guarantee wins,
and a started battle may consume energy or remain active after a stop/error.
Read each tool's guide before running it, and inspect the game before restarting
after an error. Do not run competing automation or manual battles in the same
game mode simultaneously.

## Regression tests

Tests use Node.js's built-in test runner with mocked game APIs and DOM behavior;
they do not replace live game verification. Run the advisor and pet-overlay suites with:

```sh
node --test "My Overlay/advisor/HeroWars-Live-F2P-Advisor.test.cjs" "My Overlay/pet/pet-overlay.test.cjs"
```

Every custom `.user.js` under `My Overlay` has a matching `.test.cjs` suite.
Run all custom-tool suites from the repository root:

```sh
find "My Overlay" -name '*.test.cjs' -exec node --test {} +
```

Coverage includes data normalization, library-derived reports, recommendation
rules, and mocked automation safeguards; it is not exhaustive browser or
game-mechanics coverage. Numbered reference exports are excluded.
