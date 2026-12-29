const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness() {
    const context = vm.createContext({
        localStorage: { getItem: () => null, setItem() {} },
        XMLHttpRequest: class { send() {} }, setInterval() {}
    });
    const source = fs.readFileSync(path.join(__dirname, 'ascension.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { saveAscDefs, extractAscension, extractNodeCost, extractNodeEffect, joinRolePerk };
    })();`), context);
    return context.api;
}

test('ascension joins unlocked and missing nodes and totals only unlocked stats', () => {
    const api = harness();
    api.saveAscDefs({ lib: { heroAscension: {
        id: { 4: { nodes: [{ rank: 1, nodes: [100, 101, 102] }] } },
        node: {
            100: { data: { hp: 10 }, cost: { gold: 5 } },
            101: { data: { hp: 20 }, cost: { gold: 10, consumable: { 159: 2 } } },
            102: { data: { armor: 3 }, cost: { gold: 15, consumable: { 159: 3 }, ascensionGear: { 1: 4 } } }
        }
    } } });
    const record = api.extractAscension({ id: 4, ascensions: { 1: [0] } });
    assert.equal(record.hero, 'Astaroth');
    assert.equal(record.totalAscensionStats.hp, 10);
    assert.equal(record.totalAscensionStats.armor, undefined);
    const rank = record.ascensions[0];
    assert.equal(rank.unlocked, 1);
    assert.equal(rank.totalInRank, 3);
    assert.equal(rank.missingNodes.length, 2);
    assert.equal(rank.missingRankCost.gold, 25);
    assert.equal(rank.missingRankCost.crystals.wisdomCrystal, 5);
    assert.equal(rank.missingRankCost.ascensionGear.gear_1, 4);
});

test('missing definitions stay unresolved and empty ascension is omitted', () => {
    const api = harness();
    assert.equal(api.extractAscension({ id: 4 }), null);
    const rank = api.extractAscension({ id: 4, ascensions: { 1: [0] } }).ascensions[0];
    assert.equal(rank.nodes[0].nodeId, null);
    assert.equal(rank.nodes[0].effect, null);
    assert.equal(rank.nodes[0].cost, null);
    assert.equal(rank.missingRankCost, null);
    assert.equal(api.extractNodeEffect({ skillId: 123 }).skillUpgrade, 123);
});

test('role perks resolve captured names, descriptions and effects', () => {
    const api = harness();
    api.saveAscDefs({ lib: { roleAscension: { 123: { stats: { hp: 10 } } } }, i18n: {
        ROLE_ASCENSION_NAME_123: 'Protection', ROLE_ASCENSION_DESC_123: 'Adds health'
    } });
    const perk = api.joinRolePerk(123);
    assert.equal(perk.name, 'Protection');
    assert.equal(perk.description, 'Adds health');
    assert.equal(perk.effect.hp, 10);
});
