const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness({ win = true, calculation, missions = {} } = {}) {
    const calls = [], messages = [];
    const context = vm.createContext({
        localStorage: { getItem: () => null, setItem() {} },
        setInterval() {}, setTimeout: (callback) => callback(),
        MutationObserver: class { observe() {} },
        console: { error() {} },
        lib: { data: { mission: missions } },
        cheats: { translate: () => 'Hero' },
        HWHFuncs: { setProgress() {}, popup: { confirm: async (message) => messages.push(message) } },
        Calc: async () => calculation ?? { result: { win }, progress: {}, battleTimer: 0 },
        Caller: { send: async (call) => {
            calls.push(call);
            if (call === 'teamGetAll') return { mission: [4, 6001] };
            if (call === 'teamGetFavor') return { mission: { 4: 6001 } };
            return {};
        } }
    });
    const source = fs.readFileSync(path.join(__dirname, 'soul-farmer.user.js'), 'utf8');
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { getCurrentEnergy, escapeHtml, buildHeroicNodeMap,
            getCampaignTeam, runMission, runSoulStoneMissions };
    })();`), context);
    return { api: context.api, calls, messages };
}

test('energy aliases and HTML escaping preserve zero and single quotes', () => {
    const { api } = harness();
    assert.equal(api.getCurrentEnergy({ refillable: [{ id: '1', amount: 0 }], stamina: 100 }), 0);
    assert.equal(api.getCurrentEnergy({ stamina: 24 }), 24);
    assert.equal(api.getCurrentEnergy({ energy: 12 }), 12);
    assert.equal(api.escapeHtml(`<"&'>`), '&lt;&quot;&amp;&#39;&gt;');
});

test('Heroic soul nodes deduplicate drops and sort by energy cost', () => {
    const mission = (id, isHeroic, cost) => ({ id, isHeroic, normalMode: {
        cost: { stamina: cost }, waves: [{ enemies: [{ drop: [
            { reward: { fragmentHero: { 4: 1 } } }, { reward: { fragmentHero: { 4: 1 } } }
        ] }] }]
    } });
    const { api } = harness({ missions: { 1: mission(1, true, 18), 2: mission(2, true, 12), 3: mission(3, false, 6) } });
    assert.deepEqual(Array.from(api.buildHeroicNodeMap()[4], (node) => node.id), [2, 1]);
});

test('farming respects energy, three-star eligibility and remaining free attempts', async () => {
    const { api, calls, messages } = harness();
    const nodes = { 4: [{ id: 1, energyCost: 12 }, { id: 2, energyCost: 12 }] };
    const states = { 1: { stars: 3, triesSpent: 1 }, 2: { stars: 2, triesSpent: 0 } };
    await api.runSoulStoneMissions([4], nodes, states, { energy: 100 });
    assert.equal(calls.filter((call) => call.name === 'missionStart').length, 2);
    assert.equal(states[1].triesSpent, 3);
    assert.ok(messages[0].includes('Won 2'));
    const limited = harness();
    await limited.api.runSoulStoneMissions([4], nodes, { 1: { stars: 3 } }, { energy: 12 });
    assert.equal(limited.calls.filter((call) => call.name === 'missionStart').length, 1);
});

test('loss stops after submission; invalid calculations never submit missionEnd', async () => {
    const lost = harness({ win: false });
    await lost.api.runSoulStoneMissions([4], { 4: [{ id: 1, energyCost: 12 }] }, { 1: { stars: 3 } }, { energy: 100 });
    assert.equal(lost.calls.filter((call) => call.name === 'missionStart').length, 1);
    assert.equal(lost.calls.filter((call) => call.name === 'missionEnd').length, 1);
    assert.ok(lost.messages[0].includes('Battle lost'));
    const invalid = harness({ calculation: { result: { win: true }, progress: {}, battleTimer: -1 } });
    await assert.rejects(invalid.api.runMission({ id: 1 }, {}, 'test'), /Battle calculation failed/);
    assert.equal(invalid.calls.filter((call) => call.name === 'missionEnd').length, 0);
});
