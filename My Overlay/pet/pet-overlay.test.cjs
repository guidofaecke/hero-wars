const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness(data = {}, translate = (key) => key) {
    const context = vm.createContext({
        localStorage: { getItem: () => null, setItem() {} },
        XMLHttpRequest: class { send() {} },
        setInterval() {},
        lib: { data },
        cheats: { translate }
    });
    const source = fs.readFileSync(path.join(__dirname, 'pet-overlay.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { savePetDefs, buildPetRecord, buildLibraryRecords };
    })();`), context);
    return context.api;
}

test('exports every library pet, including unowned new pets without assumed IDs', () => {
    const ids = [6000, 6001, 6002, 6003, 6004, 6005, 6006, 6007, 6008, 6009, 6011, 6099];
    const pets = Object.fromEntries(ids.map((id) => [id, {
        name: id === 6099 ? 'Garnet' : undefined, favorHeroes: [4], skill: 12345
    }]));
    const api = harness({ pet: pets });
    const records = api.buildLibraryRecords();
    assert.equal(records.length, 12);
    assert.equal(records.find((pet) => pet.id === 6099).pet, 'Garnet');
    assert.equal(records.find((pet) => pet.id === 6099).definition.skill, 12345);
    const owned = api.buildPetRecord({ id: 6099, color: 7, level: 130 });
    assert.equal(owned.pet, 'Garnet');
    assert.deepEqual(owned.libraryDefinition.favorHeroes, [4]);
});

test('uses live localization first and preserves explicit unknown library data', () => {
    const api = harness({ pet: { 6099: { name: 'Garnet' } } },
        (key) => key === 'LIB_PET_NAME_6099' ? 'Localized Garnet' : key);
    assert.equal(api.buildPetRecord({ id: 6099 }).pet, 'Localized Garnet');
    const unknown = api.buildPetRecord({ id: 6098 });
    assert.equal(unknown.pet, 'Pet #6098');
    assert.equal(unknown.libraryDefinition, null);
});

test('merges captured and live definitions with live entries taking precedence', () => {
    const api = harness({ pet: { 6000: { name: 'Live Fenris' } } });
    api.savePetDefs({ lib: { pet: { 6000: { name: 'Old Fenris' }, 6099: { name: 'Garnet' } } } });
    const records = api.buildLibraryRecords();
    assert.equal(records.length, 2);
    assert.equal(records[0].pet, 'Live Fenris');
    assert.equal(records[1].pet, 'Garnet');
});
