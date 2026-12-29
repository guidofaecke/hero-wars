const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness() {
    const window = {};
    window.top = window.self = window;
    const context = vm.createContext({
        window, document: { body: null },
        localStorage: { getItem: () => null, setItem() {} },
        XMLHttpRequest: class { send() {} }, setInterval() {}
    });
    const source = fs.readFileSync(path.join(__dirname, 'resource-overlay.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { classifyResource, saveGameDefs, getExactName, parse, buildReport };
    })();`), context);
    return context.api;
}

test('classification separates ascension, titan, pet, glyph and hero resources', () => {
    const api = harness();
    for (const [bucket, id, name, category] of [
        ['consumable', 159, 'Wisdom Crystal', 'ascension_excluded'],
        ['soul', 4003, 'Unknown', 'titans'], ['soul', 6000, 'Unknown', 'pets'],
        ['consumable', 1, 'Rune', 'glyphs'], ['scroll', 1, 'Unknown', 'heroes'],
        ['consumable', 1, 'Unknown', 'other']
    ]) assert.equal(api.classifyResource(bucket, id, name), category);
});

test('report captures balances and positive inventory while excluding ascension and other accounts', () => {
    const api = harness();
    api.saveGameDefs({ i18n: {
        LIB_CONSUMABLE_NAME_159: 'Wisdom Crystal', LIB_CONSUMABLE_NAME_85: 'Pet Potion'
    } });
    const response = (ident, data, args = {}) => JSON.stringify({
        results: [{ ident, args, result: { response: data } }]
    });
    api.parse(response('userGetInfo', { id: 123, gold: 0, starMoney: 5, refillable: [{ id: 1, amount: 20 }] }));
    api.parse(response('inventoryGet', { consumable: { 159: 10, 85: 3, 99: 0 }, scroll: { 1: 2 } }));
    api.parse(response('inventoryGet', { consumable: { 85: 999 } }, { userId: 999 }));
    const report = api.buildReport();
    assert.equal(report.general.gold, 0);
    assert.equal(report.general.emeralds, 5);
    assert.equal(report.general.energy, 20);
    assert.equal(report.pets[0].count, 3);
    assert.equal(report.heroes[0].bucket, 'scroll');
    assert.equal(report.other.length, 0);
    assert.equal(api.getExactName('gear', 999), 'gear_999');
});
