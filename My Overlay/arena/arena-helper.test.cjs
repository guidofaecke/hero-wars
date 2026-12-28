const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'arena-helper.user.js'), 'utf8');

function harness(confirm) {
    const calls = [];
    const messages = [];
    const heroes = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, power: 10000 - i * 1000 }));
    const enemy = (userId, power) => ({ userId, place: userId, power, heroes: [{ id: 20 }] });
    const responses = {
        arenaFindEnemies: [enemy('10', '60000'), enemy('11', '30000')],
        heroGetAll: heroes,
        pet_getAll: [{ id: 6000, power: 5000 }, { id: 6001, power: 8000 }],
        teamGetFavor: { arena: { 1: 6000, 2: 6000 } },
        arenaGetAll: { arenaHeroes: [{ id: 1 }, { id: 6000 }], arenaPower: '15000' },
        arenaAttack: { win: true }
    };
    const context = vm.createContext({
        console,
        setInterval: () => 1, clearInterval() {},
        HWHFuncs: {
            setProgress() {},
            popup: { confirm: async (message) => { messages.push(message); return confirm; } }
        },
        Caller: { send: async ({ name, args }) => { calls.push({ name, args }); return responses[name]; } }
    });
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, 'globalThis.api = { run };\n})();'), context);
    return { api: context.api, calls, messages };
}

test('lists chances best first and does not attack when closed', async () => {
    const { api, calls, messages } = harness(false);
    await api.run();
    assert.ok(messages[0].indexOf('place 11') < messages[0].indexOf('place 10'));
    assert.match(messages[0], /~48k/);
    assert.ok(!calls.some((c) => c.name === 'arenaAttack'));
});

test('attacks the best opponent with the strongest team after confirmation', async () => {
    const { api, calls, messages } = harness(true);
    await api.run();
    const { args } = calls.find((c) => c.name === 'arenaAttack');
    assert.deepEqual(JSON.parse(JSON.stringify(args)),
        { userId: 11, heroes: [1, 2, 3, 4, 5], favor: { 1: 6000 }, pet: 6001 });
    assert.equal(messages.at(-1), 'Victory!');
});
