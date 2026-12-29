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
        globalThis.api = { validateSettings, units, teamMembers, generateRecommendations, loadSnapshot, guideStep, teamImpact, petCombination, artifactRole, petLoyalty, heroPromotions,
            createOverlay, refresh, openAdvisor, injectIntoDOM,
            ui: () => ({ box, editor, saveButton, copyButton, status, accountKey, snapshot }) };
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

test('hero promotions rank readiness before roles and defer Dorian gear investment', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29, 66, 4, 58, 73];
    const data = { hero: {} };
    for (const [id, color, count, roles] of [
        [29, 15, 6, ['healer']], [66, 16, 4, ['mage']],
        [4, 15, 5, ['melee_tank']], [58, 15, 6, ['healer']], [73, 15, 3, ['fighter']]
    ]) {
        live.heroes[id] = { id, color, slots: Array.from({ length: 6 }, (_, i) => i < count ? 25 : 0) };
        data.hero[id] = { roleExtended: roles, color: { 15: {}, 16: {}, 17: {} } };
    }
    const hints = api.heroPromotions(live, data).filter((item) => item.tag === 'HERO PROMOTION');
    assert.deepEqual(Array.from(hints, (item) => item.title.match(/Hero #(\d+)/)[1]), ['29', '58', '66', '4', '73']);
    assert.equal(api.guideStep(hints[0]).title, 'Promote Hero #29 from Orange+4 to Red (6/6 items equipped).');
    assert.ok(hints[2].title.includes('Red to Red+1 (4/6'));
    live.heroes[29].slots[5] = 0;
    const deferred = api.heroPromotions(live, data).filter((item) => item.tag === 'HERO PROMOTION');
    assert.deepEqual(Array.from(deferred, (item) => item.title.match(/Hero #(\d+)/)[1]), ['58', '66', '4', '29', '73']);
    assert.equal(deferred[3].weight, 0.5);
});

test('hero promotions use library maximum and do not fabricate missing slots or ranks', () => {
    const { api } = harness();
    const live = state();
    live.heroes[4] = { id: 4, color: 1, slots: [1, 1, 1, 1, 1, 1] };
    const data = { hero: { 4: { roleExtended: ['tank'], color: { 1: {}, 2: {} } } } };
    assert.ok(api.heroPromotions(live, data)[0].title.includes('White to Green'));
    live.heroes[4].slots = { 0: 1, 1: 1, 2: 0, 3: 0, 4: 0, 5: 0 };
    assert.ok(api.heroPromotions(live, data)[0].title.includes('2/6'));
    delete live.heroes[4].slots[5];
    assert.ok(api.heroPromotions(live, data)[0].title.includes('2/6'));
    delete live.heroes[4].slots;
    assert.ok(api.heroPromotions(live, data)[0].title.includes('gear progress unknown'));
    live.heroes[4].color = 2;
    assert.equal(api.heroPromotions(live, data).length, 0);
    live.heroes[4].color = 1;
    assert.ok(api.heroPromotions(live, {}).every((item) => item.tag === 'DATA UNAVAILABLE'));
});

test('survival combination optimizes unique patrons and allows active pet to also patronize', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [4, 29, 66, 73, 2];
    live.pets = Object.fromEntries([6000, 6001, 6002, 6004, 6006, 6007].map((id) =>
        [id, { id, color: id === 6007 ? 6 : 7, level: 100, power: 60000 }]));
    const definition = (heroes, stats) => ({
        favorHeroes: heroes, favorStats: stats.map((stat) => ({ stat })), isPlayable: 1
    });
    const data = { pet: {
        6000: definition([2, 73], ['physicalAttack', 'armorPenetration']),
        6001: definition([4, 2], ['hp', 'armor']),
        6002: definition([66, 29], ['magicPower', 'magicPenetration']),
        6004: definition([73], ['dodge', 'physicalAttack']),
        6006: definition([29, 66, 4], ['armor', 'magicPower']),
        6007: definition([66], ['armor', 'magicPower'])
    } };
    const items = api.petCombination(live, data);
    assert.ok(items.some((text) => text.includes('Hero #4 -> Oliver')));
    assert.ok(items.some((text) => text.includes('Hero #29 -> Axel')));
    assert.ok(items.some((text) => text.includes('Hero #66 -> Merlin')));
    assert.ok(items.some((text) => text.includes('Hero #73 -> Cain')));
    assert.ok(items.some((text) => text.includes('Hero #2 -> Fenris')));
    assert.ok(items.some((text) => text.includes('Active team pet: Axel')));
    assert.ok(items.every((text) => !text.includes('-> Biscuit')));
});

test('patron combination reports incomplete data and never duplicates a pet', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [4, 2];
    live.pets[6001].color = 7;
    const items = api.petCombination(live, {
        pet: { 6001: { favorHeroes: [4, 2], favorStats: [{ stat: 'armor' }], isPlayable: 1 } }
    });
    assert.equal(items.filter((text) => text.includes('-> Oliver')).length, 1);
    assert.ok(items.some((text) => text.includes('no unique ready patron')));
    assert.ok(api.petCombination({ ...live, pets: null }).some((text) => text.includes('unavailable')));
});

test('all twelve library-defined pets participate without guessing new pet skill effects', () => {
    const petIds = [6000, 6001, 6002, 6003, 6004, 6005, 6006, 6007, 6008, 6009, 6011, 6099];
    const data = { pet: Object.fromEntries(petIds.map((id) => [id, {
        name: id === 6099 ? 'Garnet' : undefined,
        favorHeroes: [4], favorStats: [], isPlayable: 1
    }])) };
    const { api } = harness(null, { lib: { data } });
    const live = state();
    live.teams.mission = { heroes: [4], pet: 6099 };
    live.pets = Object.fromEntries(petIds.map((id) => [id, { id, color: 7, level: 100, power: id === 6099 ? 100000 : 10 }]));
    const output = api.petCombination(live, data);
    assert.ok(output.some((text) => text.includes('-> Garnet')));
    const unscored = output.find((text) => text.includes('skill effects unscored'));
    for (const name of ['Albus', 'Biscuit', 'Cain', 'Fenris', 'Garnet', 'Mara', 'Merlin', 'Robin', 'Vex']) {
        assert.ok(unscored.includes(name), name);
    }
    assert.ok(unscored.includes('Garnet (current active pet)'));
    assert.ok(output.some((text) => text.includes('Active team pet: Axel')));
    delete data.pet[6006];
    delete data.pet[6001];
    delete data.pet[6008];
    assert.ok(api.petCombination(live, data).some((text) => text.includes('no scored survival choice')));
    assert.ok(api.petCombination(live, data).some((text) => text.includes('Incomplete library eligibility')));
});

test('team impact identifies Dorian physical beneficiaries but not invented profiles', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [29, 73, 2, 66, 4];
    const items = api.teamImpact(live, {});
    assert.ok(items.some((item) => item.text.includes('2 physical, 1 magic')));
    assert.ok(items.some((item) => item.text.includes('physical-primary allies: Hero #73, Hero #2')));
    assert.ok(items.some((item) => item.text.includes('nearby positioning')));
    assert.ok(items.some((item) => item.text.includes('Damage profile not classified: Hero #29, Hero #4')));
    assert.ok(items.some((item) => item.text.includes('single attack-type buff')));
});

test('team impact checks library assignments and duplicate patron goals', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = { heroes: [4, 13], pet: 6001 };
    live.favors.mission = { 4: 6001, 13: 6001 };
    live.goals = { patronGoals: { 4: 6001, 13: 6001 } };
    const items = api.teamImpact(live, {
        hero: { 4: { artifacts: [123] } }, artifact: { id: { 123: { type: 1 } } },
        pet: { 6001: { favorHeroes: [4] } }
    });
    assert.ok(items.every((item) => !item.text.includes('weapon artifact #123 found')));
    assert.ok(items.every((item) => !item.text.includes('library-compatible patron')));
    assert.ok(items.some((item) => item.text.includes('incompatible with the library')));
    assert.ok(items.some((item) => item.text.includes('multiple team heroes')));
    assert.ok(items.some((item) => item.text.includes('Patron goal conflict')));
});

test('team impact uses saved team rather than investment focus and leaves artifact scores unchanged', () => {
    const { api } = harness();
    const live = state();
    const goals = api.validateSettings({ heroIds: [13] });
    const recs = api.generateRecommendations(live, goals);
    assert.ok(recs.some((item) => item.tag === 'TEAM IMPACT' && item.text.startsWith('Saved campaign team: Hero #4.')));
    assert.ok(recs.every((item) => item.tag !== 'TEAM IMPACT' || !item.text.includes('Saved campaign team: Hero #13')));
    assert.ok(api.teamImpact({ ...live, teams: null }).some((item) => item.text.includes('No saved campaign team')));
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
    assert.ok(recs.every((item) => !/Folio|Rigel|Adam/.test(item.text)));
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

test('assigned pets silently retain Violet without loyalty metadata for both team shapes', () => {
    const { api } = harness(undefined, { lib: { data: { pet: {
        6002: { favorSkill: { baseStat: 'intelligence', tier: 4 } },
        6001: { favorSkill: { baseStat: 'intelligence', tier: 4 } }
    } } } });
    for (const mission of [[4, 6002], { heroes: [4], pet: 6002 }]) {
        const live = state();
        live.teams.mission = mission;
        live.favors.mission = { 4: 6001 };
        live.pets = {
            6002: { id: 6002, color: 6 }, 6001: { id: 6001, color: 6 },
            6000: { id: 6000, color: 1 }
        };
        const goals = api.validateSettings({ heroIds: [13] });
        const recs = api.generateRecommendations(live, goals);
        const hints = recs.filter((item) => item.tag === 'PET GOAL');
        assert.equal(hints.length, 2);
        assert.ok(hints.every((item) => item.text.includes('target 7 (Violet)')));
        assert.equal(recs.filter((item) => item.tag === 'DATA UNAVAILABLE' &&
            item.text.includes('Loyalty Skill unlock metadata is unverified')).length, 0);
        assert.ok(hints.every((item) => api.guideStep(item).reason === item.text));
        live.pets[6002].color = 7;
        live.pets[6001].color = 7;
        const complete = api.generateRecommendations(live, goals);
        assert.ok(complete.every((item) => item.tag !== 'PET GOAL'));
        assert.ok(complete.every((item) => !item.text.includes('Loyalty Skill unlock metadata is unverified')));
    }
});

test('explicit Violet+2 pet goal renders as a promotion guide without an unknown-milestone warning', () => {
    const { api } = harness();
    const live = state();
    const goals = api.validateSettings({ petGoals: { 6001: 9 } });
    const recs = api.generateRecommendations(live, goals);
    const hint = recs.find((item) => item.tag === 'PET GOAL');
    assert.ok(hint.text.includes('target 9 (Violet+2)'));
    assert.ok(api.guideStep(hint).title.includes('Violet+2'));
    assert.ok(recs.every((item) => !item.text.includes('Loyalty Skill unlock metadata is unverified')));
});

test('explicit library loyalty descriptors select Violet+2 without pet-ID rules', () => {
    const { api } = harness(undefined, { lib: { data: { pet: {
        6500: { loyaltySkill: { id: 900 } }, 6501: { loyaltySkill: false }
    } } } });
    const live = state();
    live.teams.mission = { heroes: [4], pet: 6500 };
    live.favors.mission = { 4: 6501 };
    live.pets = { 6500: { id: 6500, color: 7 }, 6501: { id: 6501, color: 6 } };
    const recs = api.generateRecommendations(live, api.validateSettings({}));
    assert.ok(recs.some((item) => item.tag === 'PET GOAL' && item.text.includes('Pet #6500: color 7 / target 9')));
    assert.ok(recs.some((item) => item.tag === 'PET GOAL' && item.text.includes('Pet #6501: color 6 / target 7')));
    assert.ok(recs.every((item) => !item.text.includes('Loyalty Skill unlock metadata is unverified')));
    for (const skill of [true, 900, 'loyalty', { id: 900 }]) {
        assert.equal(api.petLoyalty({ loyaltySkill: skill }), true);
    }
    for (const skill of [false, null, 0]) {
        assert.equal(api.petLoyalty({ loyaltySkill: skill }), false);
    }
    for (const definition of [null, {}, { favorSkill: { tier: 4 } }, { loyaltySkill: [] }, { loyaltySkill: {} }]) {
        assert.equal(api.petLoyalty(definition), null);
    }
    live.pets[6500].color = 9;
    live.pets[6501].color = 7;
    assert.ok(api.generateRecommendations(live, api.validateSettings({}))
        .every((item) => item.tag !== 'PET GOAL'));
});

test('Orion level breakpoint applies below and at 100 without guessing unknown levels', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [13];
    for (const [level, weight] of [[99, 1.15], [100, 1.45], [130, 1.45], [undefined, 1]]) {
        live.heroes[13] = { id: 13, level, artifacts: [{ level: 25 }, { level: 24 }, { level: 20 }] };
        const hint = api.generateRecommendations(live, api.validateSettings({}))
            .find((item) => item.tag.startsWith('ARTIFACT'));
        assert.equal(hint.score, 6 * weight);
        assert.ok(hint.text.includes(level === undefined ? 'Orion level unavailable' : 'Full Charge skill level is not verified'));
    }
});

test('titan median gap hints prioritize universal Seals before elemental Crowns', () => {
    const { api } = harness();
    const live = state();
    live.titans = {
        4003: { id: 4003, level: 10 }, 4043: { id: 4043, level: 10 },
        4000: { id: 4000, level: 40 }, 4001: { id: 4001, level: 40 }, 4002: { id: 4002, level: 40 }
    };
    const recs = api.generateRecommendations(live, api.validateSettings({ titanIds: [4003, 4043, 4000, 4001, 4002] }));
    const hints = recs.filter((item) => item.tag === 'TITAN HEURISTIC');
    assert.equal(hints.length, 2);
    assert.ok(hints.every((item) => item.text.includes('median 40') && item.text.includes('Seals') &&
        item.text.includes('Crowns') && item.text.includes('Physical Attack scales its healing/AoE')));
});

test('pet milestones preserve explicit goals and do not promote unassigned loyalty pets', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = { heroes: [4], pet: 6002 };
    live.favors.mission = { 4: 6007 };
    live.pets = {
        6002: { id: 6002, color: 7 }, 6000: { id: 6000, color: 1 },
        6007: { id: 6007, color: 6 }
    };
    const hints = api.generateRecommendations(live, api.validateSettings({ petGoals: { 6002: 7 } }))
        .filter((item) => item.tag === 'PET GOAL');
    assert.equal(hints.length, 1);
    assert.ok(hints[0].text.startsWith('Biscuit: color 6 / target 7 (Violet)'));
    const configured = api.generateRecommendations(live, api.validateSettings({ patronGoals: { 4: 6000 } }))
        .find((item) => item.tag === 'PET GOAL' && item.text.startsWith('Fenris:'));
    assert.ok(configured.text.includes('target 7 (Violet)'));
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

test('automatic artifact scores use one benchmark across selected heroes only', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [17, 14];
    live.heroes[17] = { id: 17, artifacts: [{ level: 98 }, { level: 90 }, { level: 85 }] };
    live.heroes[14] = { id: 14, artifacts: [{ level: 90 }, { level: 90 }, { level: 84 }] };
    live.heroes[15] = { id: 15, artifacts: [{ level: 130 }, { level: 130 }, { level: 130 }] };
    const hints = api.generateRecommendations(live, api.validateSettings({}))
        .filter((item) => item.tag.startsWith('ARTIFACT'));
    assert.deepEqual(Array.from(hints, (item) => item.score), [15, 14]);
    assert.ok(hints[0].text.startsWith('Hero #14: ring'));
    assert.ok(hints.every((item) => item.text.includes('reference level 99')));
});

test('artifact reference follows configured focus and remains uncapped at level 130', () => {
    const { api } = harness();
    const live = state();
    live.heroes[17] = { id: 17, artifacts: [{ level: 130 }, { level: 120 }, { level: 110 }] };
    const hints = api.generateRecommendations(live, api.validateSettings({ heroIds: [17] }))
        .filter((item) => item.tag.startsWith('ARTIFACT'));
    assert.equal(hints.length, 1);
    assert.equal(hints[0].score, 21);
    assert.ok(hints[0].text.includes('reference level 131'));
    live.heroes[17].artifacts = [{ level: 130 }, { level: 130 }, { level: 130 }];
    assert.equal(api.generateRecommendations(live, api.validateSettings({ heroIds: [17] }))
        .find((item) => item.tag.startsWith('ARTIFACT')).score, 1);
});

test('artifact star multiplier changes ranking and unknown stars add no bonus', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [17, 14, 15];
    for (const id of live.teams.mission) {
        live.heroes[id] = { id, artifacts: [{ level: 120 }, { level: 120 }, { level: 110 }] };
    }
    live.heroes[14].artifacts[2].star = 6;
    live.heroes[15].artifacts[2].star = 0;
    for (const artifactTarget of [null, 130]) {
        const hints = api.generateRecommendations(live, api.validateSettings({ artifactTarget }))
            .filter((item) => item.tag.startsWith('ARTIFACT'));
        const gap = artifactTarget === null ? 11 : 20;
        assert.ok(hints[0].text.startsWith('Hero #14: ring'));
        assert.equal(hints[0].score, gap * 1.3);
        assert.equal(hints[1].score, gap);
        assert.equal(hints[2].score, gap);
    }
});

test('partial artifact data contributes only known levels to the shared benchmark', () => {
    const { api } = harness();
    const live = state();
    live.teams.mission = [4, 13];
    live.heroes[13] = { id: 13, artifacts: [{ level: 130 }] };
    const recs = api.generateRecommendations(live, api.validateSettings({}));
    assert.ok(recs.some((item) => item.tag === 'DATA UNAVAILABLE' &&
        item.text.includes('Hero #13 artifact levels are incomplete')));
    const hints = recs.filter((item) => item.tag.startsWith('ARTIFACT'));
    assert.equal(hints.length, 1);
    assert.equal(hints[0].score, 121);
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

test('library classes rank equal gaps without hero-ID weights', () => {
    const { api } = harness(undefined, { lib: { data: { hero: {
        13: { roleExtended: ['mage'] }, 4: { roleExtended: ['melee_tank', 'support'] },
        2: { roleExtended: ['warrior'] }, 73: { roleExtended: ['support'] },
        66: { roleExtended: ['healer', 'mage'] }
    } } } });
    const live = state();
    live.teams.mission = [13, 4, 2, 73, 66];
    for (const id of live.teams.mission) {
        live.heroes[id] = { id, level: 100, artifacts: [{ level: 90 }, { level: 90 }, { level: 80 }] };
    }
    const hints = api.generateRecommendations(live, api.validateSettings({ artifactTarget: 100 }))
        .filter((item) => item.tag === 'ARTIFACT HEURISTIC');
    assert.deepEqual(Array.from(hints, (item) => item.text.match(/Hero #(\d+)/)[1]), ['13', '2', '4', '73', '66']);
    assert.deepEqual(Array.from(hints, (item) => item.score), [20 * 1.45, 20 * 1.45, 20 * 1.3, 20 * 1.1, 20 * 0.95]);
});

test('dynamic role weights work on arbitrary low-level heroes without a fixed ceiling', () => {
    const { api } = harness(undefined, { lib: { data: { hero: {
        201: { roleExtended: ['healer', 'mage'] }, 202: { roleExtended: ['control'] },
        203: { roleExtended: ['melee_tank', 'support'] }, 204: { roleExtended: ['mage'] },
        205: { roleExtended: ['marksman'] }
    } } } });
    const live = state();
    live.user.id = '456';
    live.teams.mission = [201, 202, 203, 204, 205];
    for (const id of live.teams.mission) {
        live.heroes[id] = { id, artifacts: [{ level: 25 }, { level: 24 }, { level: 20, star: 2 }] };
    }
    const hints = api.generateRecommendations(live, api.validateSettings({}))
        .filter((item) => item.tag.startsWith('ARTIFACT'));
    assert.deepEqual(Array.from(hints, (item) => item.text.match(/Hero #(\d+)/)[1]), ['204', '205', '203', '202', '201']);
    for (const [index, weight] of [1.45, 1.45, 1.3, 1.1, 0.95].entries()) {
        assert.equal(hints[index].score, 6 * weight * 1.1);
        assert.ok(hints[index].text.includes('reference level 26'));
    }
});

test('role classification uses explicit classes before primary-stat heuristics', () => {
    const { api } = harness();
    assert.equal(api.artifactRole(901, { hero: { 901: { role: 'Warrior' } } }).weight, 1.45);
    assert.equal(api.artifactRole(902, { hero: { 902: { type: 'Healer' } } }).weight, 0.95);
    for (const definition of [
        { roleExtended: ['new_class'] }, {}
    ]) {
        const result = api.artifactRole(4, { hero: { 4: definition } });
        assert.equal(result.weight, 1);
        assert.ok(result.reason.includes('unavailable'));
    }
    assert.equal(api.artifactRole(4).weight, 1);
    for (const [mainStat, weight] of [['agility', 1.45], ['strength', 1.3], ['intelligence', 1.45]]) {
        assert.equal(api.artifactRole(900, { hero: { 900: { mainStat } } }).weight, weight);
    }
    assert.equal(api.artifactRole(73).weight, 1.45);
    assert.equal(api.artifactRole(73, { hero: { 73: { class: 'Tank', mainStat: 'agility' } } }).weight, 1.3);
    assert.equal(api.artifactRole(900, { hero: { 900: { role: 'front' } } }).weight, 1);
});

test('promotion gear aliases count sparse arrays and objects without missing-slot warnings', () => {
    const { api } = harness();
    const live = state();
    const data = { hero: { 4: { color: { 15: {}, 16: {}, 17: {} } } } };
    for (const key of ['slots', 'items', 'equip', 'equipment']) {
        for (const gear of [[1, 2, 3, 4], { 1: 99, 3: true, 5: '0', 6: 0 }]) {
            live.heroes[4] = { id: 4, color: 15, [key]: gear };
            const hints = api.heroPromotions(live, data);
            assert.equal(hints.length, 1);
            assert.equal(hints[0].tag, 'HERO PROMOTION');
            assert.ok(hints[0].title.includes(Array.isArray(gear) ? '4/6' : '2/6'));
        }
    }
    live.heroes[4] = { id: 4, color: 16 };
    const hint = api.heroPromotions(live, data)[0];
    assert.ok(hint.title.includes('Red to Red+1'));
    assert.ok(hint.title.includes('gear progress unknown'));
    assert.equal(hint.readiness, 0);
});

test('newer hero damage aliases and compound class strings use damage weight', () => {
    const { api } = harness();
    for (const value of ['warrior', ' FIGHTER ', 'Damager', 'ASSASSIN', 'marksman', 'Mage',
        'MELEE_FIGHTER', 'ranged_damager', 'MELEE_ASSASSIN']) {
        for (const field of ['roleExtended', 'role', 'type']) {
            const definition = { [field]: field === 'roleExtended' ? [value] : value };
            assert.equal(api.artifactRole(73, { hero: { 73: definition } }).weight, 1.45);
        }
    }
    assert.equal(api.artifactRole(73, { hero: { 73: {
        roleExtended: ['unrecognized'], role: 'FIGHTER', type: 'hero'
    } } }).weight, 1.45);
    assert.equal(api.artifactRole(900, { hero: { 900: { roleExtended: 'MELEE_FIGHTER' } } }).weight, 1.45);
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
        constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.children = []; this.hidden = false; this.style = {}; this.parentElement = null; }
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
            body, createElement: (tag) => new Element(tag), getElementById: (id) => find(body, id) || null,
            querySelector: (selector) => selector === '.scriptMenu_conteiner' ? menu : null
        },
        localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
        stored, socket
    };
}

test('Copy output includes numbered steps, collapsed reasons, and each team section once', async () => {
    const env = browser();
    const copied = [];
    const live = state();
    const { api } = harness((method) => ({
        userGetInfo: live.user, heroGetAll: live.heroes, pet_getAll: live.pets,
        titanGetAll: live.titans, inventoryGet: live.inventory,
        teamGetAll: live.teams, teamGetFavor: live.favors
    })[method], { ...env, navigator: { clipboard: { writeText: async (text) => copied.push(text) } } });
    api.createOverlay();
    assert.equal(api.ui().copyButton.disabled, true);
    await api.ui().copyButton.onclick();
    assert.equal(copied.length, 0);
    await api.refresh();
    assert.equal(api.ui().copyButton.disabled, false);
    await api.ui().copyButton.onclick();
    const text = copied[0];
    assert.ok(text.includes('Account 123'));
    assert.match(text, /1\. Review/);
    assert.ok(text.includes('Why this step?\nHero #4: weapon level 10'));
    assert.equal(text.split('Suggested campaign-survival pet combination').length, 2);
    assert.equal(text.split('Team impact and synergy checks').length, 2);
    assert.ok(!text.includes('JSON goals:'));
    assert.equal(api.ui().status.textContent, 'Output copied to clipboard.');
});

test('clipboard rejection and unavailable clipboard are explicit failures', async () => {
    for (const navigator of [{}, { clipboard: { writeText: async () => { throw new Error('Permission denied'); } } }]) {
        const { api } = harness(undefined, { ...browser(), navigator });
        api.createOverlay();
        await api.refresh();
        await api.ui().copyButton.onclick();
        assert.match(api.ui().status.textContent, /^Copy failed:/);
    }
});

test('failed refresh disables copying stale output', async () => {
    let fail = false;
    const { api } = harness((method) => {
        if (fail) throw new Error('Offline');
        return method === 'userGetInfo' ? { id: 123 } : {};
    }, browser());
    api.createOverlay();
    await api.refresh();
    assert.equal(api.ui().copyButton.disabled, false);
    fail = true;
    await api.refresh();
    assert.equal(api.ui().copyButton.disabled, true);
});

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
