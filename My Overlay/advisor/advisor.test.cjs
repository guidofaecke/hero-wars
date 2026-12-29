const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'HeroWars-Live-F2P-Advisor.user.js'), 'utf8');

function harness(onCall, extras = {}) {
    const calls = [];
    const context = vm.createContext({
        structuredClone, console: { warn() {}, error() {} },
        MutationObserver: class { observe() {} },
        setInterval() {}, lib: { data: { pet: { 6001: { favorHeroes: [4] } } } },
        cheats: { translate: (key) => key },
        Caller: { send: async ({ name, args }) => {
            calls.push({ name, args });
            if (onCall) return onCall(name);
            return name === 'userGetInfo' ? { id: '123', serverId: 1, level: 100 } : {};
        } },
        ...extras
    });
    vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
        globalThis.api = { validateSettings, units, teamMembers, generateRecommendations, loadSnapshot, guideStep,
            createOverlay, refresh, openAdvisor, injectIntoDOM,
            ui: () => ({ box, editor, saveButton, status, accountKey, snapshot }) };
    })();`), context);
    return { api: context.api, calls };
}

function state() {
    return {
        user: { id: '123', level: 100 }, errors: [],
        heroes: { 4: { id: 4, level: 80, artifacts: [{ level: 10 }, { level: 20 }, { level: 30 }] } },
        pets: { 6001: { id: 6001, color: 3 } },
        titans: { 4000: { id: 4000, level: 10, power: 10 }, 4001: { id: 4001, level: 30, power: 20 } },
        teams: { mission: [4, 6001] }, favors: { mission: { 4: 6001 } },
        inventory: { consumable: { 85: 150 } }
    };
}

test('defaults have no account-specific hero, pet, titan or inventory picks', () => {
    const { api } = harness();
    const goals = api.validateSettings({});
    assert.deepEqual(JSON.parse(JSON.stringify(goals.heroIds)), []);
    assert.deepEqual(JSON.parse(JSON.stringify(goals.petGoals)), {});
    assert.deepEqual(JSON.parse(JSON.stringify(goals.resourceReserves)), []);
});

test('guide converts artifact and pet hints into conditional next steps without changing reasons', () => {
    const { api } = harness();
    const text = 'Astaroth: ring level 86. Lowest artifact level.';
    const step = api.guideStep({ tag: 'ARTIFACT HEURISTIC', text });
    assert.match(step.title, /Astaroth.*ring.*86/);
    assert.match(step.action, /If affordable.*one upgrade.*refresh/i);
    assert.equal(step.reason, text);
    const pet = api.guideStep({ tag: 'PET GOAL', text: 'Biscuit: color 6 / target 7 (Violet). Automatic milestone.' });
    assert.match(pet.title, /Biscuit.*6 to 7, Violet/);
    assert.match(pet.action, /required gems.*skill requirements/);
});

test('settings validate IDs, priority order, ranks, reserves and unknown keys', () => {
    const { api } = harness();
    assert.equal(api.validateSettings({ petGoals: { 6001: 7 } }).petGoals[6001], 7);
    for (const invalid of [
        { heroIds: [6001] }, { heroIds: [4, 4] }, { petGoals: { 6001: 11 } },
        { artifactOrders: { 4: ['book', 'book', 'ring'] } },
        { resourceReserves: [{ bucket: 'unknown', id: 1, keep: 10 }] },
        { titanLevelGap: 0 }, { personalMainAccount: true }
    ]) assert.throws(() => api.validateSettings(invalid));
});

test('normalizes array and wrapped live rosters and both team shapes', () => {
    const { api } = harness();
    assert.equal(api.units([{ id: '4', level: 100 }], 'heroes', 1, 3999)[4].level, 100);
    assert.equal(api.units({ titans: { 4000: { level: 10 } } }, 'titans', 4000, 4999)[4000].id, 4000);
    assert.deepEqual(Array.from(api.teamMembers({ heroes: [4, '13'], pet: 6001 })), [4, 13]);
});

test('automatic advice uses current saved team and true Violet color 7', () => {
    const { api } = harness();
    const recs = api.generateRecommendations(state(), api.validateSettings({}));
    assert.ok(recs.some((item) => item.tag === 'LEVEL' && item.text.includes('Hero #4')));
    assert.ok(recs.some((item) => item.tag === 'PET GOAL' && item.text.includes('color 3 / target 7')));
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT HEURISTIC'));
    assert.ok(recs.every((item) => !/Folio|Rigel|Hyperion|Adam/.test(item.text)));
});

test('known pet names are used when game translation is unavailable', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [4, 6007];
    live.favors.mission = {};
    live.pets = { 6007: { id: 6007, color: 6 } };
    const recs = api.generateRecommendations(live, api.validateSettings({}));
    assert.ok(recs.some((item) => item.tag === 'PET GOAL' && item.text.startsWith('Biscuit: color 6 / target 7')));
    assert.ok(recs.every((item) => !item.text.includes('Pet #6007')));
});

test('explicit artifact target picks first unfinished priority and stops at goal', () => {
    const { api } = harness();
    const goals = api.validateSettings({ artifactOrders: { 4: ['book', 'weapon', 'ring'] }, artifactTarget: 20 });
    const recs = api.generateRecommendations(state(), goals);
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT GOAL' && item.text.includes('weapon')));
    const complete = state();
    complete.heroes[4].artifacts = [{ level: 20 }, { level: 20 }, { level: 20 }];
    assert.ok(api.generateRecommendations(complete, goals).every((item) => !item.tag.startsWith('ARTIFACT')));
});

test('Dorian low ring produces a weapon rule rather than a ring hint', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29, 4];
    live.heroes[29] = { id: 29, level: 90, artifacts: [{ level: 100 }, { level: 100 }, { level: 85 }] };
    const recs = api.generateRecommendations(live, api.validateSettings({}));
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT RULE' && item.text.includes('weapon')));
    assert.ok(recs.every((item) => !(item.tag === 'ARTIFACT HEURISTIC' && item.text.includes('Hero #29'))));
    assert.ok(recs.some((item) => item.tag === 'LEVEL' && item.text.includes('Hero #29')));
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT HEURISTIC' && item.text.includes('Hero #4')));
});

test('explicit Dorian artifact priorities override automatic mechanics caution', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29];
    live.heroes[29] = { id: 29, level: 100, artifacts: [{ level: 90 }, { level: 100 }, { level: 85 }] };
    const goals = api.validateSettings({ artifactOrders: { 29: ['weapon', 'book', 'ring'] }, artifactTarget: 100 });
    const recs = api.generateRecommendations(live, goals);
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT RULE' && item.text.includes('weapon')));
    assert.ok(recs.every((item) => item.tag !== 'ARTIFACT REVIEW'));
});

test('Dorian ring stays excluded even with an explicit ring-first order', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29];
    live.heroes[29] = { id: 29, level: 100, artifacts: [{ level: 90, star: 2 }, { level: 80 }, { level: 1 }] };
    const recs = api.generateRecommendations(live, api.validateSettings({
        artifactOrders: { 29: ['ring', 'book', 'weapon'] }, artifactTarget: 100
    }));
    assert.ok(recs.some((item) => item.tag === 'ARTIFACT RULE' && item.text.includes('weapon level 90') &&
        item.text.includes('3 stars')));
    assert.ok(recs.every((item) => !item.text.includes('ring level 1')));
});

test('Dorian book requires known above-reserve scrolls and ranks behind other artifact hints', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29, 4];
    live.heroes[29] = { id: 29, level: 100, artifacts: [{ level: 100 }, { level: 80 }, { level: 1 }] };
    const base = { artifactTarget: 100 };
    assert.ok(api.generateRecommendations(live, api.validateSettings(base))
        .every((item) => !item.text.includes('Hero #29: book')));
    live.inventory.scroll = { 1: 20 };
    const goals = api.validateSettings({ ...base, resourceReserves: [{ bucket: 'scroll', id: 1, keep: 10 }] });
    const hints = api.generateRecommendations(live, goals).filter((item) => item.tag.startsWith('ARTIFACT'));
    assert.ok(hints.at(-1).text.includes('Hero #29: book'));
    live.inventory.scroll[1] = 10;
    assert.ok(api.generateRecommendations(live, goals).every((item) => !item.text.includes('Hero #29: book')));
});

test('carry and tank weights rank equal level gaps ahead of default-weight heroes', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [13, 4, 2, 73, 66];
    for (const id of live.teams.mission) {
        live.heroes[id] = { id, level: 100, artifacts: [{ level: 90 }, { level: 90 }, { level: 80 }] };
    }
    const hints = api.generateRecommendations(live, api.validateSettings({ artifactTarget: 100 }))
        .filter((item) => item.tag === 'ARTIFACT HEURISTIC');
    assert.deepEqual(Array.from(hints, (item) => item.text.match(/Hero #(\d+)/)[1]), ['66', '73', '4', '2', '13']);
});

test('missing slots and balances do not produce fabricated zero values', () => {
    const { api } = harness();
    const live = state();
    live.heroes[4].artifacts = [{ level: 10 }];
    const goals = api.validateSettings({ resourceReserves: [{ bucket: 'consumable', id: 999, keep: 10 }] });
    const recs = api.generateRecommendations(live, goals);
    assert.ok(recs.some((item) => item.text.includes('artifact levels are incomplete')));
    assert.ok(recs.some((item) => item.text.includes('amount is absent')));
    assert.ok(recs.every((item) => !item.tag.startsWith('ARTIFACT')));
});

test('patron goals respect library eligibility and configured pet goals', () => {
    const { api } = harness();
    const live = state();
    live.heroes[13] = { id: 13, level: 100 };
    const goals = api.validateSettings({ patronGoals: { 13: 6001 }, petGoals: { 6001: 3 } });
    const recs = api.generateRecommendations(live, goals);
    assert.ok(recs.some((item) => item.text.includes('cannot patronize Hero #13')));
    assert.ok(recs.every((item) => item.tag !== 'PET GOAL'));
});

test('resource goals compare exact bucket and ID without event claims', () => {
    const { api } = harness();
    const goals = api.validateSettings({ resourceReserves: [{ bucket: 'consumable', id: 85, keep: 100 }] });
    assert.ok(api.generateRecommendations(state(), goals).some((item) =>
        item.tag === 'RESERVE' && item.text.includes('50 above reserve')));
});

test('live snapshot requests only current-account read methods', async () => {
    const { api, calls } = harness();
    const live = await api.loadSnapshot();
    assert.equal(live.user.id, '123');
    assert.equal(calls.length, 8);
    assert.ok(calls.every((item) => Object.keys(item.args).length === 0));
    assert.ok(calls.every((item) => [
        'userGetInfo', 'heroGetAll', 'pet_getAll', 'titanGetAll',
        'inventoryGet', 'teamGetAll', 'teamGetFavor'
    ].includes(item.name)));
});

test('subsystem failures are explicit and do not become sample rosters', async () => {
    const { api } = harness((name) => {
        if (name === 'userGetInfo') return { id: 123 };
        if (name === 'pet_getAll') throw new Error('unavailable');
        return {};
    });
    const live = await api.loadSnapshot();
    assert.equal(live.pets, null);
    assert.ok(live.errors.some((error) => error.includes('pet_getAll')));
});

test('pet roster uses the supported pet_getAll endpoint', async () => {
    const { api, calls } = harness((method) => {
        if (method === 'userGetInfo') return { id: 123 };
        if (method === 'pet_getAll') return { 6001: { id: 6001, color: 7 } };
        return {};
    });
    const live = await api.loadSnapshot();
    assert.equal(live.pets[6001].color, 7);
    assert.equal(live.errors.length, 0);
    assert.ok(calls.every((item) => item.name !== 'petGetAll'));
});

test('switching account or server during refresh rejects the entire snapshot', async () => {
    for (const changed of [{ id: 456, serverId: 1 }, { id: 123, serverId: 2 }]) {
        let reads = 0;
        const { api } = harness((name) =>
            name === 'userGetInfo' ? (++reads === 1 ? { id: 123, serverId: 1 } : changed) : {});
        await assert.rejects(api.loadSnapshot(), /Account changed/);
    }
});

function browser() {
    class Element {
        constructor() { this.children = []; this.hidden = false; this.style = {}; this.parentElement = null; }
        appendChild(child) {
            if (child.parentElement) child.parentElement.children =
                child.parentElement.children.filter((item) => item !== child);
            child.parentElement = this;
            this.children.push(child);
        }
        replaceChildren() { this.children = []; }
        setAttribute() {}
    }
    const stored = new Map();
    const body = new Element();
    const menu = new Element();
    const socket = new Element();
    body.appendChild(menu);
    menu.appendChild(socket);
    menu.querySelectorAll = () => [socket];
    const find = (element, id) => element.id === id ? element :
        element.children.map((child) => find(child, id)).find(Boolean);
    return {
        document: {
            body, createElement: () => new Element(), getElementById: (id) => find(body, id) || null,
            querySelector: (selector) => selector === '.scriptMenu_conteiner' ? menu : null
        },
        localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
        stored, socket
    };
}

test('UI saves goals per account and reloads separate defaults after switching', async () => {
    const env = browser();
    let id = 123;
    const { api } = harness((method) => method === 'userGetInfo' ? { id, serverId: 1 } : {}, env);
    api.createOverlay();
    await api.refresh();
    api.ui().editor.value = JSON.stringify({ heroIds: [4] });
    await api.ui().saveButton.onclick();
    assert.deepEqual(JSON.parse(env.stored.get('hwh_f2p_advisor:1:123')).heroIds, [4]);
    id = 456;
    await api.refresh();
    assert.equal(api.ui().accountKey, 'hwh_f2p_advisor:1:456');
    assert.deepEqual(JSON.parse(api.ui().editor.value).heroIds, []);
    assert.equal(env.stored.has('hwh_f2p_advisor:1:456'), false);
});

test('saving after account switch is rejected without writing to either profile', async () => {
    const env = browser();
    let id = 123;
    const { api } = harness((method) => method === 'userGetInfo' ? { id, serverId: 1 } : {}, env);
    api.createOverlay();
    await api.refresh();
    api.ui().editor.value = JSON.stringify({ heroIds: [4] });
    id = 456;
    await api.ui().saveButton.onclick();
    assert.equal(env.stored.size, 0);
    assert.match(api.ui().status.textContent, /Account changed/);
});

test('corrupt saved settings fail visibly without overwriting storage or showing stale advice', async () => {
    const env = browser();
    env.stored.set('hwh_f2p_advisor:1:123', '{broken');
    const { api } = harness((method) => method === 'userGetInfo' ? { id: 123, serverId: 1 } : {}, env);
    api.createOverlay();
    await api.refresh();
    assert.equal(env.stored.get('hwh_f2p_advisor:1:123'), '{broken');
    assert.equal(api.ui().snapshot, null);
    assert.equal(api.ui().saveButton.disabled, true);
    assert.match(api.ui().status.textContent, /Refresh failed/);
});

test('HWH button has a label, opens advisor on demand, and Close hides it completely', async () => {
    const env = browser();
    const { api, calls } = harness(undefined, env);
    assert.equal(api.injectIntoDOM(), true);
    assert.equal(api.ui().box, undefined);
    assert.equal(calls.length, 0);
    const button = env.document.getElementById('hwh-f2p-advisor-btn');
    assert.equal(button.children[0].textContent, 'F2P Advisor');
    assert.equal(api.injectIntoDOM(), true);
    assert.equal(env.socket.children.length, 1);
    api.createOverlay();
    assert.equal(api.ui().box.hidden, true);
    button.onclick({ stopPropagation() {} });
    assert.equal(api.ui().box.hidden, false);
    api.ui().box.children.find((child) => child.textContent === 'Close').onclick();
    assert.equal(api.ui().box.hidden, true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(api.ui().box.hidden, true);
});
