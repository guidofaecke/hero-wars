const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness(cache = {}) {
    const context = vm.createContext({
        localStorage: { getItem: (key) => cache[key] ?? null, setItem() {} },
        XMLHttpRequest: class { send() {} }, setInterval() {}
    });
    const source = fs.readFileSync(path.join(__dirname, 'titan-overlay.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { buildArtifacts, buildSkins, buildTitanRecord,
            getTitanNextLevelCost, getTitanNextStarCost };
    })();`), context);
    return context.api;
}

test('titan records preserve weapon/crown/seal order and known elements', () => {
    const api = harness();
    const record = api.buildTitanRecord({ id: 4003, level: 120, star: 6, artifacts: {
        0: { level: 110, star: 6 }, 1: { level: 90 }, 2: { level: 100 }
    } });
    assert.equal(record.titan, 'Hyperion');
    assert.equal(record.element, 'Water');
    assert.equal(record.artifacts.weapon.level, 110);
    assert.equal(record.artifacts.crown.level, 90);
    assert.equal(record.artifacts.seal.level, 100);
    assert.equal(record.nextStarCost, null);
    assert.equal(record.nextLevelCost, null);
});

test('next upgrade costs use library entries without inventing missing prices', () => {
    const api = harness({ hwde_titan_defs: JSON.stringify({
        titanLevel: { 121: { cost: { potion: 42 } } },
        titanStar: { 6: { cost: { soul: 100 } } },
        titan: { 4099: { element: 'Fire' } }
    }) });
    assert.equal(api.getTitanNextLevelCost(120).potion, 42);
    assert.equal(api.getTitanNextStarCost(5).soul, 100);
    assert.equal(api.getTitanNextLevelCost(121), null);
    assert.equal(api.buildTitanRecord({ id: 4099 }).element, 'Fire');
});

test('skin exports distinguish resolved, unavailable and statless definitions', () => {
    const api = harness({ hwde_skin_defs: JSON.stringify({
        1: { type: 'skin_4003_default', data: { stat: 'physical_attack' } },
        2: { type: 'skin_4003_default' }
    }) });
    const skins = Object.values(api.buildSkins({ 1: 10, 2: 20, 3: 5 }));
    assert.equal(skins.length, 3);
    assert.equal(skins[0].stat, 'physicalAttack');
    assert.equal(skins[0].statStatus, 'resolved');
    assert.equal(skins[1].statStatus, 'not_applicable');
    assert.equal(skins[2].statStatus, 'unknown');
});
