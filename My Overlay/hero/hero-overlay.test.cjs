const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness() {
    const timers = [];
    const window = {};
    window.top = window.self = window;
    const context = vm.createContext({
        window, localStorage: { getItem: () => null, setItem() {} },
        document: { body: null, getElementById: () => null },
        XMLHttpRequest: class { send() {} },
        console, setInterval() {}, clearTimeout() {},
        setTimeout: (callback) => { timers.push(callback); return timers.length; }
    });
    const source = fs.readFileSync(path.join(__dirname, 'hero-overlay.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { calcGlyphLevel, buildArtifacts, buildHeroRecord, saveHeroNames,
            parseResponse, isHeroChange, parseRequest, updateHeroes,
            roster: () => heroes, sections: outputSections };
    })();`), context);
    return { api: context.api, timers };
}

test('glyph levels respect exact investment thresholds', () => {
    const { api } = harness();
    for (const [points, level] of [[0, 0], [49, 0], [50, 1], [249, 4], [250, 5], [329, 5], [330, 6]]) {
        assert.equal(api.calcGlyphLevel(points), level);
    }
});

test('hero records preserve ranks, artifact slots, localization and optional sections', () => {
    const { api } = harness();
    api.saveHeroNames({ LIB_HERO_NAME_73: 'Adam' });
    const hero = { id: 73, color: 17, artifacts: [{ level: 121, star: 6 }, { level: 90 }, { level: 80 }] };
    const record = api.buildHeroRecord(hero);
    assert.equal(record.hero, 'Adam');
    assert.equal(record.rank, 'Red+1');
    assert.equal(record.artifacts.weapon.level, 121);
    assert.equal(record.artifacts.weapon.stars, 6);
    assert.equal(record.artifacts.book.level, 90);
    assert.equal(record.artifacts.ring.level, 80);
    api.sections.skins = api.sections.glyphs = false;
    assert.equal('skins' in api.buildHeroRecord(hero), false);
    assert.equal('glyphs' in api.buildHeroRecord(hero), false);
});

test('response observer rejects other accounts and schedules refresh only for successful mutations', () => {
    const { api, timers } = harness();
    const response = (ident, data) => ({ results: [{ ident, result: { response: data } }] });
    api.parseResponse(response('userGetInfo', { id: 123 }));
    const request = { calls: [{ ident: 'roster', name: 'heroGetAll', args: { userId: 999 } }] };
    api.parseResponse(response('roster', { 73: { id: 73 } }), request);
    assert.equal(api.roster().length, 0);
    request.calls[0].args.userId = 123;
    api.parseResponse(response('roster', { 73: { id: 73, power: 10 }, 4: { id: 4, power: 20 } }), request);
    assert.deepEqual(Array.from(api.roster(), (hero) => hero.id), [4, 73]);
    const mutation = { calls: [{ ident: 'change', name: 'heroLevelUp' }] };
    api.parseResponse({ results: [{ ident: 'change', error: 'failed', result: {} }] }, mutation);
    assert.equal(timers.length, 0);
    api.parseResponse(response('change', {}), mutation);
    assert.equal(timers.length, 1);
    assert.equal(api.isHeroChange('heroGetAll'), false);
    assert.equal(api.parseRequest('invalid JSON'), null);
    assert.throws(() => api.updateHeroes([]), /Invalid hero roster/);
});
