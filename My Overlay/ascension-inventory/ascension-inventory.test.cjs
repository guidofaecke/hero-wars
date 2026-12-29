const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness(definitions = {}) {
    const context = vm.createContext({
        localStorage: { getItem: (key) => key === 'hwde_inv_lib' ? JSON.stringify(definitions) : null, setItem() {} },
        XMLHttpRequest: class { send() {} }, setInterval() {}
    });
    const source = fs.readFileSync(path.join(__dirname, 'ascension-inventory.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { mergeInventoryPayload, buildInventoryReport, resolveItemName, inspectChestDrops };
    })();`), context);
    return context.api;
}

test('inventory keeps unopened chest contents separate from owned crystals and gear', () => {
    const api = harness({ consumable: {
        100: { name: 'Ascension Chest', drop: { consumable: { 159: 10 } } },
        85: { name: 'Pet Potion' }
    }, ascensionGear: { 1: { name: 'Ascension Gear' } } });
    assert.equal(api.mergeInventoryPayload({ consumable: { 159: 2, 100: 3, 85: 99 }, ascensionGear: { 1: 4 } }), true);
    const report = api.buildInventoryReport();
    assert.equal(report.crystalsAndInsignias.length, 1);
    assert.equal(report.crystalsAndInsignias[0].count, 2);
    assert.equal(report.ascensionGear[0].count, 4);
    assert.equal(report.unopenedAscensionChests[0].count, 3);
    assert.equal(report.unopenedAscensionChests[0].possibleContents.consumable['Wisdom Crystal'], 10);
    assert.equal(api.resolveItemName('gear', 999), 'gear_999');
});

test('gear fallback filters unrelated items and absent payloads do not overwrite inventory', () => {
    const api = harness({ gear: { 1: { name: 'Ascension Gear' }, 2: { name: 'Sword' } } });
    api.mergeInventoryPayload({ gear: { 1: 5, 2: 10 } });
    assert.equal(api.mergeInventoryPayload(null), false);
    assert.equal(api.mergeInventoryPayload({ unrelated: {} }), false);
    const report = api.buildInventoryReport();
    assert.equal(report.ascensionGear.length, 1);
    assert.equal(report.ascensionGear[0].count, 5);
    assert.equal(api.inspectChestDrops(999, {}), null);
});
