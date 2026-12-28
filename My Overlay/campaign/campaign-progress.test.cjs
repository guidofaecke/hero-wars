const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'campaign-progress.user.js'), 'utf8');
const node = (id, world = 1, index = id) => ({
    id, world, index, isHeroic: false,
    normalMode: { waves: [{}], cost: { stamina: 6 }, tryCost: { stamina: 2 } }
});

function harness(options = {}) {
    let now = 0;
    let api;
    const calls = [];
    const states = options.states || { 1: { stars: 0 }, 2: { stars: 0 } };
    class Clock extends Date {
        static now() { return now; }
    }
    const context = vm.createContext({
        console, Date: Clock,
        lib: { data: { mission: { 1: node(1), 2: node(2) } } },
        document: { getElementById: () => null },
        MutationObserver: class {},
        setInterval: () => 1, clearInterval() {},
        setTimeout: (resolve, ms) => { now += ms; resolve(); },
        HWHFuncs: { setProgress() {}, popup: { confirm: async () => 1 } },
        Caller: { send: async ({ name, args }) => {
            calls.push({ name, args });
            const override = options.onCall?.(name, args, api);
            if (override !== undefined) return override;
            if (name === 'missionGetAll') return options.arrayResponses
                ? Object.entries(states).map(([id, state]) => ({ ...state, id: Number(id) }))
                : states;
            if (name === 'userGetInfo') return { refillable: [{ id: 1, amount: options.energy ?? 100 }] };
            if (name === 'teamGetAll') return { mission: [1, 2, 6001] };
            if (name === 'teamGetFavor') return { mission: { 1: 6002 } };
            if (name === 'missionStart') return { attackers: {} };
            if (name === 'missionEnd') {
                if (!options.noUpdate) states[args.id] = { stars: 1 };
                return {};
            }
            throw new Error(`Unexpected call ${name}`);
        } },
        Calc: async () => {
            if (options.onCalculate) options.onCalculate(api);
            return options.calculated ?? { result: { win: true }, progress: [{}], battleTimer: 3 };
        }
    });
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { getChapters, getCost, getEnergy, getTeam, missionStates,
            runChapter, start, requestStop, snapshot: () => ({ wins, activeBattle, running }) };
    })();`), context);
    api = context.api;
    return { api, calls, states };
}

test('chapters include Heroic nodes, exclude non-battle nodes, and sort by chapter index', () => {
    const { api } = harness();
    const chapters = api.getChapters({
        a: node(2, 1, 2), b: node(1, 1, 1), c: node(3, 2, 1),
        d: { ...node(4), isHeroic: '1' }, e: { ...node(5), normalMode: {} }
    });
    assert.deepEqual(Array.from(chapters.get(1), (item) => item.id), [1, 2, 4]);
    assert.deepEqual(Array.from(chapters.get(2), (item) => item.id), [3]);
});

test('chapter 11 plays unplayed Heroic 146 before normal 147', async () => {
    const { api, calls } = harness({
        states: {}, arrayResponses: true,
        onCall: (name, args, api) => {
            if (name === 'missionStart' && args.id === 147) {
                assert.equal(api.snapshot().wins, 1);
            }
        }
    });
    const chapters = api.getChapters({
        147: node(147, 11, 2), 146: { ...node(146, 11, 1), isHeroic: 1 }
    });
    assert.match(await api.runChapter(chapters.get(11), { heroes: [1] }), /Chapter complete/);
    assert.deepEqual(calls.filter((item) => item.name === 'missionStart').map((item) => item.args.id), [146, 147]);
});

test('Heroic mission with no free attempts stops without starting or refreshing', async () => {
    const { api, calls } = harness({ states: { 146: { stars: 0, triesSpent: 3 } } });
    const heroic = { ...node(146, 11, 1), isHeroic: 1 };
    assert.match(await api.runChapter([heroic, node(147, 11, 2)], { heroes: [1] }), /no free attempts/);
    assert.equal(calls.some((item) => /missionStart|refresh|reset/i.test(item.name)), false);
});

test('Heroic mission with invalid attempt information stops explicitly', async () => {
    const { api, calls } = harness({ states: { 146: { stars: 0 } } });
    await assert.rejects(api.runChapter([{ ...node(146, 11, 1), isHeroic: 1 }], { heroes: [1] }),
        /missing or invalid attempt information/);
    assert.equal(calls.some((item) => item.name === 'missionStart'), false);
});

test('cleared Heroic mission is skipped even when all free attempts are spent', async () => {
    const { api, calls } = harness({ states: { 146: { stars: 1, triesSpent: 3 } } });
    assert.match(await api.runChapter([{ ...node(146, 11, 1), isHeroic: 1 }], { heroes: [1] }), /Chapter complete/);
    assert.equal(calls.some((item) => item.name === 'missionStart'), false);
});

test('energy includes both costs and invalid energy fails explicitly', () => {
    const { api } = harness();
    assert.equal(api.getCost(node(1)), 8);
    assert.equal(api.getEnergy({ refillable: [{ id: '1', amount: '8' }] }), 8);
    assert.equal(api.getEnergy({ stamina: 0 }), 0);
    assert.throws(() => api.getEnergy({}), /energy is missing/);
    assert.throws(() => api.getCost({ id: 1, normalMode: {} }), /invalid energy costs/);
});

test('array and object saved teams preserve pet and patronage', () => {
    const { api } = harness();
    for (const mission of [[1, 2, 6001], { heroes: [1, 2], pet: 6001 }]) {
        assert.deepEqual(JSON.parse(JSON.stringify(api.getTeam({ mission }, { mission: { 1: 6002 } }))), {
            heroes: [1, 2], favor: { 1: 6002 }, pet: 6001
        });
    }
    assert.throws(() => api.getTeam({}, {}), /Save your campaign/);
});

test('clears remaining nodes once and stops at the selected chapter boundary', async () => {
    const { api, calls, states } = harness();
    assert.match(await api.runChapter([node(1), node(2)], { heroes: [1], favor: {} }), /Chapter complete/);
    assert.deepEqual(calls.filter((item) => item.name === 'missionStart').map((item) => item.args.id), [1, 2]);
    assert.equal(states[1].stars, 1);
    assert.equal(states[2].stars, 1);
    assert.equal(api.snapshot().wins, 2);
    assert.equal(api.snapshot().activeBattle, false);
});

test('skips nodes cleared with one star and does not replay for three stars', async () => {
    const { api, calls } = harness({ states: { 1: { stars: 1 }, 2: { stars: 3 } } });
    assert.match(await api.runChapter([node(1), node(2)], { heroes: [1] }), /Chapter complete/);
    assert.equal(calls.some((item) => item.name === 'missionStart'), false);
});

test('insufficient energy sends no battle start', async () => {
    const low = harness({ energy: 7 });
    assert.match(await low.api.runChapter([node(1)], { heroes: [1] }), /Not enough energy/);
    assert.equal(low.calls.some((item) => item.name === 'missionStart'), false);
});

test('unplayed missions absent from missionGetAll can be started and cleared', async () => {
    const { api, calls, states } = harness({ states: {}, arrayResponses: true });
    assert.match(await api.runChapter([node(1)], { heroes: [1] }), /Chapter complete/);
    assert.equal(calls.filter((item) => item.name === 'missionStart').length, 1);
    assert.equal(states[1].stars, 1);
});

test('server-rejected absent mission stops without starting further missions', async () => {
    const { api, calls } = harness({
        states: {}, arrayResponses: true,
        onCall: (name) => name === 'missionStart' ? { error: 'mission locked' } : undefined
    });
    await assert.rejects(api.runChapter([node(1), node(2)], { heroes: [1] }), /missionStart failed.*mission locked/);
    assert.equal(calls.filter((item) => item.name === 'missionStart').length, 1);
    assert.equal(calls.some((item) => item.name === 'missionEnd'), false);
    assert.equal(api.snapshot().activeBattle, true);
});

test('fresh state permits the next node when it becomes unlocked', async () => {
    const { api, calls, states } = harness({
        states: { 1: { stars: 0 } },
        onCall: (name, args) => {
            if (name === 'missionEnd' && args.id === 1) states[2] = { stars: 0 };
        }
    });
    assert.match(await api.runChapter([node(1), node(2)], { heroes: [1] }), /Chapter complete/);
    assert.equal(calls.filter((item) => item.name === 'missionEnd').length, 2);
});

test('predicted loss is never submitted and leaves an active-mission warning', async () => {
    const { api, calls } = harness({ calculated: { result: { win: false }, progress: [{}], battleTimer: 0 } });
    assert.match(await api.runChapter([node(1)], { heroes: [1] }), /No win predicted.*may still be active/);
    assert.equal(calls.some((item) => item.name === 'missionEnd'), false);
    assert.equal(api.snapshot().activeBattle, true);
});

test('Stop during calculation finishes a predicted win but starts no next node', async () => {
    const { api, calls } = harness({ onCalculate: (api) => api.requestStop() });
    assert.equal(await api.runChapter([node(1), node(2)], { heroes: [1] }), 'Stopped by you.');
    assert.equal(calls.filter((item) => item.name === 'missionStart').length, 1);
    assert.equal(calls.filter((item) => item.name === 'missionEnd').length, 1);
});

test('Stop before battle makes no requests', async () => {
    const { api, calls } = harness();
    api.requestStop();
    assert.equal(await api.runChapter([node(1)], { heroes: [1] }), 'Stopped by you.');
    assert.equal(calls.length, 0);
});

test('invalid calculation and RPC errors stop without fabricated results', async () => {
    const invalid = harness({ calculated: { result: { win: true }, progress: [] } });
    await assert.rejects(invalid.api.runChapter([node(1)], { heroes: [1] }), /Invalid campaign battle/);
    assert.equal(invalid.calls.some((item) => item.name === 'missionEnd'), false);
    const failed = harness({ onCall: (name) => name === 'missionStart' ? { error: 'unavailable' } : undefined });
    await assert.rejects(failed.api.runChapter([node(1)], { heroes: [1] }), /missionStart failed/);
});

test('unchanged server stars stop instead of declaring chapter complete', async () => {
    const { api } = harness({ noUpdate: true });
    await assert.rejects(api.runChapter([node(1)], { heroes: [1] }), /not marked cleared/);
});

test('chapter selection runs end to end and restores running state', async () => {
    const { api, calls } = harness();
    await api.start();
    assert.equal(api.snapshot().running, false);
    assert.equal(api.snapshot().wins, 2);
    assert.ok(calls.every((item) => !/Raid|buy|refill/i.test(item.name)));
});

test('array mission responses work for chapter selection, skipped nodes, and post-battle refresh', async () => {
    const { api, calls, states } = harness({
        arrayResponses: true,
        states: { 1: { stars: 3, triesSpent: 0 }, 2: { stars: 0, triesSpent: 0 } }
    });
    await api.start();
    assert.deepEqual(calls.filter((item) => item.name === 'missionStart').map((item) => item.args.id), [2]);
    assert.equal(states[2].stars, 1);
    assert.equal(api.snapshot().wins, 1);
    assert.ok(calls.filter((item) => item.name === 'missionGetAll').length >= 3);
});

test('unexpected array response from other calls fails without dumping the payload', async () => {
    const { api } = harness({ onCall: (name) => name === 'userGetInfo' ? [{ private: 'payload' }] : undefined });
    await assert.rejects(api.runChapter([node(1)], { heroes: [1] }), (error) =>
        /userGetInfo returned an unsupported response format/.test(error.message) && !error.message.includes('payload'));
});
