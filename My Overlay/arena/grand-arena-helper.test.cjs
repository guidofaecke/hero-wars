const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'grand-arena-helper.user.js'), 'utf8');
const hero = (id, value) => ({ id, power: value, level: 100, color: 10, star: 5 });
const heroes = Array.from({ length: 20 }, (_, i) => hero(i + 1, 30000 - i * 1000));
const pets = [hero(6000, 30000), hero(6001, 25000), hero(6002, 10000)];
const enemyTeam = (start) => [0, 1, 2, 3, 4].map((i) => ({ id: start + i, level: 100, color: 10, star: 5 }));

function harness(confirm = false) {
    const calls = [];
    const messages = [];
    const enemy = { userId: '7', place: '3', power: '400000', heroes: [enemyTeam(30), enemyTeam(40), []] };
    const responses = {
        grandFindEnemies: [enemy],
        heroGetAll: Object.fromEntries(heroes.map((h) => [h.id, h])),
        pet_getAll: pets,
        teamGetFavor: { grand: { 1: 6000, 2: 6000 } },
        arenaGetAll: { grandHeroes: [[{ id: 1 }]], grandPower: 30000 },
        battleGetByType: { replays: [{ typeId: '7', defenders: [enemyTeam(30), enemyTeam(50)] }] },
        grandAttack: { win: true }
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
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { readOpponent, planAttack, attackArgs, run };
    })();`), context);
    return { api: context.api, calls, messages, enemy, replays: responses.battleGetByType.replays };
}

test('gives up the strongest team and uses 15 different heroes', () => {
    const { api } = harness();
    const opponent = { userId: '7', teams: [{ power: 90000 }, { power: 200000 }, { power: 100000 }] };
    const plan = api.planAttack(opponent, heroes, pets);
    assert.equal(plan.sacrifice, 1);
    const args = api.attackArgs(plan, {});
    assert.equal(new Set(args.heroes.flat()).size, 15);
    assert.equal(new Set(args.pets).size, 3);
    assert.deepEqual(Array.from(args.heroes[1]).sort((a, b) => a - b), [16, 17, 18, 19, 20]);
    assert.ok(plan.chances[0] > 0.5 && plan.chances[2] > 0.5 && plan.chances[1] < 0.5);
});

test('guesses a hidden team from earlier battles without repeating visible heroes', () => {
    const { api, enemy, replays } = harness();
    const opponent = api.readOpponent(enemy, heroes, replays, false);
    assert.equal(opponent.teams[2].hidden, true);
    assert.ok(opponent.teams[2].power > 0);
    assert.deepEqual(Array.from(opponent.teams[2].ids), [50, 51, 52, 53, 54]);
});

test('shows the chance and does not attack without confirmation', async () => {
    const { api, calls, messages } = harness(false);
    await api.run();
    assert.match(messages[0], /^<b>Win chance: ~\d+%/);
    assert.ok(!calls.some((c) => c.name === 'grandAttack'));
});

test('attacks after confirmation', async () => {
    const { api, calls, messages } = harness(true);
    await api.run();
    assert.equal(calls.filter((c) => c.name === 'grandAttack').length, 1);
    assert.equal(messages.at(-1), 'Victory!');
});
