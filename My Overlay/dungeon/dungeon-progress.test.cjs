const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'dungeon-progress.user.js'), 'utf8');

function floor(number, doors = { 0: { attackerType: 'hero' } }, states = {}) {
    return {
        floorNumber: number, floorType: 'battle',
        floor: { state: 0, userData: doors },
        states: { heroes: {}, titans: {}, ...states }
    };
}

function harness(options = {}) {
    const calls = [];
    const statuses = [];
    let now = 0;
    let context;
    let current;
    const info = options.info || floor(1);
    const teams = options.teams || { dungeon_hero: [1, 2, 6001] };
    const titans = options.titans || { 4000: { id: 4000, power: 100 } };
    const favors = { dungeon_hero: { 1: 6002, 2: 6003 } };
    class Clock extends Date {
        static now() { return now; }
    }
    context = vm.createContext({
        console, Date: Clock, lib: { data: { titan: {} } },
        document: options.document || { getElementById: () => null },
        MutationObserver: class { observe() {} },
        setInterval: () => 1, clearInterval() {},
        setTimeout: (resolve, milliseconds) => { now += milliseconds; resolve(); },
        HWHFuncs: {
            setProgress: (...args) => statuses.push(args),
            popup: { confirm: async () => true }
        },
        Caller: {
            send: async ({ name, args }) => {
                calls.push({ name, args });
                if (options.onCall) {
                    const response = options.onCall(name, args, context.api);
                    if (response !== undefined) return response;
                }
                if (name === 'dungeonGetInfo') return info;
                if (name === 'teamGetAll') return teams;
                if (name === 'teamGetFavor') return favors;
                if (name === 'titanGetAll') return titans;
                if (name === 'dungeonStartBattle') {
                    current = args;
                    return {
                        args,
                        attackers: Object.fromEntries(args.heroes.map((id) =>
                            [id, { hp: 100, state: { hp: 100 } }]))
                    };
                }
                if (name === 'dungeonEndBattle') return { dungeon: floor(2) };
                if (name === 'dungeonSaveProgress') return floor(2);
                throw new Error(`Unexpected call: ${name}`);
            }
        },
        Calc: async (battle) => {
            const override = options.calculate?.(battle, context.api);
            if (override !== undefined) return override;
            return {
                result: { win: true },
                battleTimer: 0,
                progress: [{ attackers: { heroes: Object.fromEntries(current.heroes.map((id) =>
                    [id, { hp: 90, energy: 100, isDead: false }])) } }]
            };
        }
    });
    const exposed = source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = {
            buildCandidates, score, better, progressDungeon, requestStop, start, injectIntoDOM,
            snapshot: () => ({ wins, floors, activeBattle, running })
        };
    })();`);
    vm.runInContext(exposed, context);
    return { api: context.api, calls, statuses };
}

test('menu button receives its initial label before it is attached and updates while running', async () => {
    class Element {
        constructor() {
            this.children = [];
            this.parentElement = null;
            this.className = '';
            this.textContent = '';
        }
        appendChild(child) {
            if (child.parentElement) {
                child.parentElement.children = child.parentElement.children.filter((item) => item !== child);
            }
            child.parentElement = this;
            this.children.push(child);
        }
        querySelector(selector) {
            for (const child of this.children) {
                if (selector.startsWith('.') && child.className.split(' ').includes(selector.slice(1))) return child;
                const match = child.querySelector(selector);
                if (match) return match;
            }
            return null;
        }
    }
    const menu = new Element();
    const socket = new Element();
    socket.className = 'scriptMenu_btnSocket';
    menu.appendChild(socket);
    menu.querySelectorAll = (selector) => selector === '.scriptMenu_btnSocket' ? [socket] : [];
    const document = {
        createElement: () => new Element(),
        querySelector: (selector) => selector === '.scriptMenu_conteiner' ? menu : null,
        getElementById: (id) => {
            const find = (element) => element.id === id ? element :
                element.children.map(find).find(Boolean);
            return find(menu) || null;
        }
    };
    const { api } = harness({
        document,
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') api.requestStop();
        }
    });
    assert.equal(api.injectIntoDOM(), true);
    const button = document.getElementById('hwh-dungeon-progress-btn');
    const plate = button.querySelector('.scriptMenu_btnPlate');
    assert.equal(plate.textContent, 'Dungeon Progress');
    const run = api.start();
    assert.equal(plate.textContent, 'Dungeon Stop');
    await run;
    assert.equal(plate.textContent, 'Dungeon Progress');
    assert.equal(api.injectIntoDOM(), true);
    assert.equal(socket.children.length, 1);
});

test('all three rulesets use living eligible units, saved pet, and living patronage', () => {
    const { api } = harness();
    const info = floor(1, {
        7: { attackerType: 'hero' },
        9: { attackerType: 'neutral' },
        12: { attackerType: 'water' }
    }, { heroes: { 2: { isDead: true } }, titans: { 4001: { hp: 0 } } });
    const titans = [
        { id: 4000, power: 10 }, { id: 4001, power: 999 },
        { id: 4010, power: 20 }, { id: 4050, power: 30 },
        { id: 4051, power: 40 }, { id: 4052, power: 50 }, { id: 4054, power: 60 }
    ];
    const { candidates } = api.buildCandidates(info,
        { heroes: [1, 2], pet: 6001, favor: { 1: 6002, 2: 6003 } }, titans);
    assert.deepEqual(JSON.parse(JSON.stringify(candidates.map((candidate) => candidate.args))), [
        { heroes: [1], pet: 6001, favor: { 1: 6002 }, teamNum: '7' },
        { heroes: [4054, 4052, 4051, 4050, 4010], favor: {}, teamNum: '9' },
        { heroes: [4000], favor: {}, teamNum: '12' }
    ]);
});

test('elemental doors exclude 405x titans despite their usual elements', () => {
    const { api } = harness();
    const info = floor(0, {
        0: { attackerType: 'water' },
        1: { attackerType: 'fire' },
        2: { attackerType: 'earth' },
        3: { attackerType: 'neutral' }
    });
    const titans = [
        { id: 4000, power: 10 }, { id: 4010, power: 10 }, { id: 4020, power: 10 },
        { id: 4050, power: 100 }, { id: 4051, power: 100 }, { id: 4052, power: 100 },
        { id: 4053, power: 100 }, { id: 4054, power: 100 }, { id: 4055, power: 100 }
    ];
    const { candidates } = api.buildCandidates(info, { heroes: [1], favor: {} }, titans);
    assert.deepEqual(JSON.parse(JSON.stringify(candidates.map((item) => item.args.heroes))), [
        [4000], [4010], [4020], [4050, 4051, 4052, 4053, 4054]
    ]);
});

test('progress consistently shows server floor 417 separately from run statistics', async () => {
    const { api, statuses } = harness({
        info: floor(417),
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') api.requestStop();
        }
    });
    await api.progressDungeon();
    assert.ok(statuses.every(([text]) => text.includes('Dungeon floor 417:')));
    assert.ok(statuses.some(([text]) => text.includes('0 battles won, 0 checkpoints saved this run')));
});

test('progress updates server floor after battle and checkpoint responses', async () => {
    let battles = 0;
    const { api, statuses } = harness({
        info: floor(417),
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') {
                if (++battles === 1) {
                    const completed = floor(418);
                    completed.floor.state = 2;
                    return { dungeon: completed };
                }
                api.requestStop();
            }
            if (name === 'dungeonSaveProgress') return floor(419);
        }
    });
    await api.progressDungeon();
    assert.ok(statuses.some(([text]) => text.includes('Dungeon floor 417:')));
    assert.ok(statuses.some(([text]) => text.includes('Dungeon floor 418:')));
    assert.ok(statuses.some(([text]) => text.includes('Dungeon floor 419:')));
    assert.ok(statuses.some(([text]) => text.includes('1 checkpoints saved this run')));
});

test('dead heroes stop progression even when titans remain', () => {
    const { api } = harness();
    const result = api.buildCandidates(
        floor(1, { 0: { attackerType: 'neutral' } }, { heroes: { 1: { isDead: true } } }),
        { heroes: [1], favor: {} }, [{ id: 4000, power: 10 }]);
    assert.equal(result.candidates.length, 0);
    assert.match(result.reason, /heroes are all dead/);
});

test('no eligible elemental titans means no battle is started', async () => {
    const { api, calls } = harness({ info: floor(1, { 0: { attackerType: 'fire' } }) });
    assert.match(await api.progressDungeon(), /No eligible/);
    assert.equal(calls.filter((call) => call.name === 'dungeonStartBattle').length, 0);
});

test('flat and object-shaped saved teams preserve heroes, pet, and patronage', async () => {
    for (const savedTeam of [[1, 2, 6001], { heroes: [1, 2], pet: 6001 }]) {
        const { api, calls } = harness({
            teams: { dungeon_hero: savedTeam },
            onCall: (name, args, api) => {
                if (name === 'dungeonEndBattle') api.requestStop();
            }
        });
        await api.progressDungeon();
        const args = calls.find((call) => call.name === 'dungeonStartBattle').args;
        assert.deepEqual(JSON.parse(JSON.stringify(args)), {
            heroes: [1, 2], pet: 6001, favor: { 1: 6002, 2: 6003 }, teamNum: '0'
        });
    }
});

test('object-shaped saved team can omit its pet', async () => {
    const { api, calls } = harness({
        teams: { dungeon_hero: { heroes: [1] } },
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') api.requestStop();
        }
    });
    await api.progressDungeon();
    const args = calls.find((call) => call.name === 'dungeonStartBattle').args;
    assert.equal('pet' in args, false);
    assert.deepEqual(Array.from(args.heroes), [1]);
});

test('unsupported saved-team format stops before starting a battle', async () => {
    const { api, calls } = harness({ teams: { dungeon_hero: { heroes: 'invalid' } } });
    await assert.rejects(api.progressDungeon(), /unsupported format/);
    assert.equal(calls.some((call) => call.name === 'dungeonStartBattle'), false);
});

test('invalid object-shaped team pet stops before starting a battle', async () => {
    const { api, calls } = harness({ teams: { dungeon_hero: { heroes: [1], pet: 'invalid' } } });
    await assert.rejects(api.progressDungeon(), /invalid pet ID/);
    assert.equal(calls.some((call) => call.name === 'dungeonStartBattle'), false);
});

test('winning predictions outrank losses and health breaks survivor ties', () => {
    const { api } = harness();
    assert.equal(api.better([1, 0.5, -0.8, 0], [0, 1, 0, 1]), true);
    assert.equal(api.better([1, 1, -0.1, 0], [1, 1, -0.5, 1]), true);
    assert.equal(api.better([1, 1, 0, 1], [1, 1, 0, 1]), false);
});

test('explicitly dead attackers without HP are scored as zero HP', () => {
    const { api } = harness();
    const result = api.score({
        candidate: { args: { heroes: [4010, 4011] } },
        battle: { attackers: { 4010: { hp: 100 }, 4011: { hp: 100 } } },
        calculation: {
            result: { win: true },
            progress: [{ attackers: { heroes: {
                4010: { isDead: true }, 4011: { hp: 100, energy: 0 }
            } } }]
        }
    });
    assert.deepEqual(Array.from(result), [1, 0.5, -0.5, 0]);
});

test('omitted post-battle attacker is conservatively ranked at zero without altering progress', () => {
    const { api } = harness();
    const prediction = {
        candidate: { args: { heroes: [4010, 4011, 4012] } },
        battle: { attackers: { 4010: { hp: 250290 }, 4011: { hp: 100 }, 4012: { hp: 100 } } },
        calculation: { result: { win: true }, progress: [{ attackers: { heroes: {
            4011: { hp: 100, energy: 0 }, 4012: { hp: 100, energy: 0 }
        } } }] }
    };
    const original = JSON.stringify(prediction.calculation.progress);
    const result = Array.from(api.score(prediction));
    assert.deepEqual(result, [1, 2 / 3, -1 / 3, 0]);
    assert.equal(JSON.stringify(prediction.calculation.progress), original);
});

test('missing starting attacker remains an error even if also omitted afterward', () => {
    const { api } = harness();
    assert.throws(() => api.score({
        candidate: { args: { heroes: [4010] } },
        battle: { attackers: {} },
        calculation: { result: { win: true }, progress: [{ attackers: { heroes: {} } }] }
    }), /missing health for unit 4010/);
});

test('omitted post-battle attacker permits a predicted win without modifying the submitted progress', async () => {
    let submitted;
    const { api, calls } = harness({
        info: floor(1, { 0: { attackerType: 'fire' } }),
        titans: { 4010: { id: 4010, power: 100 }, 4011: { id: 4011, power: 90 } },
        calculate: () => ({
            result: { win: true }, battleTimer: 0,
            progress: [{ attackers: { heroes: { 4011: { hp: 80, energy: 0 } } } }]
        }),
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') {
                submitted = args;
                api.requestStop();
            }
        }
    });
    await api.progressDungeon();
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(submitted.progress)), [
        { attackers: { heroes: { 4011: { hp: 80, energy: 0 } } } }
    ]);
});

test('missing HP on a unit not explicitly marked dead remains an error', () => {
    const { api } = harness();
    assert.throws(() => api.score({
        candidate: { args: { heroes: [4010] } },
        battle: { attackers: { 4010: { hp: 100 } } },
        calculation: { result: { win: true }, progress: [{ attackers: { heroes: { 4010: { isDead: false } } } }] }
    }), /missing health for unit 4010/);
});

test('best door is restarted using its actual non-contiguous team number', async () => {
    const { api, calls } = harness({
        info: floor(1, { 7: { attackerType: 'hero' }, 12: { attackerType: 'neutral' } }),
        calculate: (battle) => ({
            result: { win: battle.args.teamNum === '7' }, battleTimer: 0,
            progress: [{ attackers: { heroes: Object.fromEntries(battle.args.heroes.map((id) =>
                [id, { hp: 90, energy: 0 }])) } }]
        }),
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') api.requestStop();
        }
    });
    await api.progressDungeon();
    assert.deepEqual(calls.filter((call) => call.name === 'dungeonStartBattle')
        .map((call) => call.args.teamNum), ['7', '12', '7']);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 1);
    assert.equal(api.snapshot().wins, 1);
    assert.equal(api.snapshot().activeBattle, null);
});

test('Stop during preview waits out and submits the latest battle without starting another', async () => {
    const { api, calls, statuses } = harness({
        info: floor(1, { 0: { attackerType: 'hero' }, 1: { attackerType: 'neutral' } }),
        calculate: (battle, api) => {
            api.requestStop();
            return {
                result: { win: true }, battleTimer: 3,
                progress: [{ attackers: { heroes: Object.fromEntries(battle.args.heroes.map((id) =>
                    [id, { hp: 80, energy: 0 }])) } }]
            };
        }
    });
    assert.equal(await api.progressDungeon(), 'Stopped by you.');
    assert.equal(calls.filter((call) => call.name === 'dungeonStartBattle').length, 1);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 1);
    assert.ok(statuses.some(([text]) => text.includes('3s')));
    assert.ok(statuses.some(([text]) => text.includes('1s')));
});

test('no predicted winner leaves the latest preview active without submitting a loss', async () => {
    const { api, calls } = harness({
        info: floor(1, { 0: { attackerType: 'hero' }, 1: { attackerType: 'neutral' } }),
        calculate: (battle) => ({
            result: { win: false }, battleTimer: 0,
            progress: [{ attackers: { heroes: Object.fromEntries(battle.args.heroes.map((id) =>
                [id, { hp: 0, isDead: true }])) } }]
        })
    });
    assert.match(await api.progressDungeon(), /No winning door predicted; stopping before taking losses.*may still be active/);
    assert.equal(calls.filter((call) => call.name === 'dungeonStartBattle').length, 2);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 0);
    assert.ok(api.snapshot().activeBattle);
    assert.equal(api.snapshot().wins, 0);
});

test('Stop during a losing preview leaves it active without submitting a loss', async () => {
    const { api, calls } = harness({
        calculate: (battle, api) => {
            api.requestStop();
            return {
                result: { win: false }, battleTimer: 0,
                progress: [{ attackers: { heroes: Object.fromEntries(battle.args.heroes.map((id) =>
                    [id, { hp: 0, isDead: true }])) } }]
            };
        }
    });
    assert.match(await api.progressDungeon(), /Stopped by you.*predicts a loss.*may still be active/);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 0);
    assert.ok(api.snapshot().activeBattle);
});

test('a selected winner that becomes a loss after restart is not submitted', async () => {
    let calculations = 0;
    const { api, calls } = harness({
        info: floor(1, { 0: { attackerType: 'hero' }, 1: { attackerType: 'neutral' } }),
        calculate: (battle) => ({
            result: { win: ++calculations === 1 }, battleTimer: 0,
            progress: [{ attackers: { heroes: Object.fromEntries(battle.args.heroes.map((id) =>
                [id, { hp: 90, energy: 0 }])) } }]
        })
    });
    assert.match(await api.progressDungeon(), /selected door no longer predicts a win.*may still be active/);
    assert.equal(calls.filter((call) => call.name === 'dungeonStartBattle').length, 3);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 0);
    assert.ok(api.snapshot().activeBattle);
});

test('completed floors are saved and refreshed before the next fight', async () => {
    const completed = floor(1);
    completed.floor.state = 2;
    const { api, calls } = harness({
        info: completed,
        onCall: (name, args, api) => {
            if (name === 'dungeonEndBattle') api.requestStop();
        }
    });
    await api.progressDungeon();
    assert.equal(api.snapshot().floors, 1);
    assert.ok(calls.findIndex((call) => call.name === 'dungeonSaveProgress') <
        calls.findIndex((call) => call.name === 'dungeonStartBattle'));
    assert.ok(calls.every((call) => !call.args.isRaid));
});

test('invalid calculation leaves an explicit active-battle error and sends no fabricated result', async () => {
    const { api, calls } = harness({ calculate: () => ({ result: { win: true }, progress: [] }) });
    await assert.rejects(api.progressDungeon(), /Invalid dungeon calculation/);
    assert.equal(calls.filter((call) => call.name === 'dungeonEndBattle').length, 0);
    assert.ok(api.snapshot().activeBattle);
});

test('unchanged dungeon state stops instead of looping', async () => {
    const info = floor(1);
    const { api } = harness({
        info,
        onCall: (name) => name === 'dungeonEndBattle' ? { dungeon: info } : undefined
    });
    await assert.rejects(api.progressDungeon(), /did not advance/);
});

test('continues across successive levels using refreshed casualties, with no Titanite target', async () => {
    let battles = 0;
    const { api, calls } = harness({
        onCall: (name) => {
            if (name !== 'dungeonEndBattle') return undefined;
            battles++;
            return {
                reward: { dungeonActivity: 1000 },
                dungeon: floor(battles + 1, { 0: { attackerType: 'hero' } }, {
                    heroes: battles === 1 ? { 2: { isDead: true } } :
                        { 1: { isDead: true }, 2: { isDead: true } }
                })
            };
        }
    });
    assert.match(await api.progressDungeon(), /heroes are all dead/);
    assert.equal(api.snapshot().wins, 2);
    assert.deepEqual(calls.filter((call) => call.name === 'dungeonStartBattle')
        .map((call) => Array.from(call.args.heroes)), [[1, 2], [1]]);
});

test('RPC errors and unknown rulesets fail explicitly', async () => {
    const failed = harness({ onCall: (name) => name === 'dungeonStartBattle' ? { error: 'rejected' } : undefined });
    await assert.rejects(failed.api.progressDungeon(), /dungeonStartBattle failed/);
    const unsupported = harness({ info: floor(1, { 0: { attackerType: 'unknown' } }) });
    await assert.rejects(unsupported.api.progressDungeon(), /Unsupported dungeon attacker type/);
});
