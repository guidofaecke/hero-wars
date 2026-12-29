// ==UserScript==
// @name         Hero Wars - Live F2P Investment Advisor
// @namespace    http://tampermonkey.net
// @version      0.1.19
// @description  Read-only live account advisor with editable account-specific investment goals
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const DEFAULTS = {
        heroIds: [], titanIds: [], artifactOrders: {}, artifactTarget: null,
        petGoals: {}, patronGoals: {}, titanLevelGap: 15, resourceReserves: []
    };
    const ARTIFACTS = ['weapon', 'book', 'ring'];
    const HERO_COLORS = [
        'White', 'Green', 'Green+1', 'Blue', 'Blue+1', 'Blue+2',
        'Violet', 'Violet+1', 'Violet+2', 'Violet+3',
        'Orange', 'Orange+1', 'Orange+2', 'Orange+3', 'Orange+4',
        'Red', 'Red+1', 'Red+2'
    ];
    const PET_NAMES = {
        6000: 'Fenris', 6001: 'Oliver', 6002: 'Merlin', 6003: 'Mara', 6004: 'Cain',
        6005: 'Albus', 6006: 'Axel', 6007: 'Biscuit', 6008: 'Khorus', 6009: 'Vex',
        6011: 'Robin'
    };
    const ROLE_WEIGHTS = {
        warrior: 1.45, marksman: 1.45, mage: 1.45,
        tank: 1.3, control: 1.1, support: 1.1, healer: 0.95
    };
    const DORIAN_WEIGHTS = { weapon: 1, book: 0.5, ring: 0 };
    // Conservative primary-damage rules, not a complete skill/role classification.
    const DAMAGE_RULES = {
        2: 'physical', 37: 'physical', 73: 'physical',
        13: 'magic', 66: 'magic'
    };
    const BUTTON_ID = 'hwh-f2p-advisor-btn';
    let box, body, status, editor, settingsPanel, saveButton, copyButton;
    let snapshot = null, settings = null, accountKey = null, busy = false;

    function record(value, label) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw new Error(`${label} must be an object.`);
        }
        return value;
    }

    function integer(value, min, max, label) {
        if (!Number.isInteger(value) || value < min || value > max) {
            throw new Error(`${label} must be an integer from ${min} to ${max}.`);
        }
        return value;
    }

    function validateSettings(value) {
        record(value, 'Settings');
        for (const key of Object.keys(value)) {
            if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) throw new Error(`Unknown setting: ${key}`);
        }
        const result = { ...structuredClone(DEFAULTS), ...value };
        for (const [key, min, max] of [['heroIds', 1, 3999], ['titanIds', 4000, 4999]]) {
            if (!Array.isArray(result[key])) throw new Error(`${key} must be an array.`);
            result[key].forEach((id) => integer(id, min, max, key));
            if (new Set(result[key]).size !== result[key].length) throw new Error(`${key} has duplicate IDs.`);
        }
        if (result.artifactTarget !== null) integer(result.artifactTarget, 1, 1000, 'artifactTarget');
        integer(result.titanLevelGap, 1, 1000, 'titanLevelGap');
        for (const [key, min, max] of [['artifactOrders', 1, 3999], ['petGoals', 6000, 6999], ['patronGoals', 1, 3999]]) {
            record(result[key], key);
            for (const [id, goal] of Object.entries(result[key])) {
                if (!/^\d+$/.test(id)) throw new Error(`Invalid ID in ${key}.`);
                integer(Number(id), min, max, key);
                if (key === 'artifactOrders') {
                    if (!Array.isArray(goal) || goal.length !== 3 || new Set(goal).size !== 3 ||
                        goal.some((slot) => !ARTIFACTS.includes(slot))) {
                        throw new Error(`Artifact order for ${id} must contain weapon, book, ring once each.`);
                    }
                } else integer(goal, key === 'petGoals' ? 1 : 6000, key === 'petGoals' ? 10 : 6999, key);
            }
        }
        if (!Array.isArray(result.resourceReserves)) throw new Error('resourceReserves must be an array.');
        for (const reserve of result.resourceReserves) {
            record(reserve, 'Resource reserve');
            if (Object.keys(reserve).some((key) => !['bucket', 'id', 'keep'].includes(key))) {
                throw new Error('Unknown resource reserve field.');
            }
            if (!['consumable', 'scroll', 'gear', 'coin', 'soul'].includes(reserve.bucket)) {
                throw new Error('Unsupported resource bucket.');
            }
            integer(reserve.id, 1, Number.MAX_SAFE_INTEGER, 'Resource ID');
            integer(reserve.keep, 0, Number.MAX_SAFE_INTEGER, 'Reserve amount');
        }
        return result;
    }

    function units(raw, wrapper, min, max) {
        const source = raw[wrapper] ?? raw;
        if (!source || typeof source !== 'object') throw new Error(`Invalid ${wrapper} response.`);
        const result = {};
        for (const [key, unit] of Object.entries(source)) {
            if (!unit || typeof unit !== 'object' || Array.isArray(unit)) continue;
            const id = Number(unit.id ?? key);
            if (Number.isInteger(id) && id >= min && id <= max) result[id] = { ...unit, id };
        }
        return result;
    }

    function teamMembers(team) {
        const members = Array.isArray(team) ? team : team?.heroes;
        return Array.isArray(members) ? members.map(Number).filter(Number.isInteger) : [];
    }

    function name(kind, id) {
        const key = `LIB_${kind.toUpperCase()}_NAME_${id}`;
        const translated = typeof cheats !== 'undefined' && typeof cheats.translate === 'function'
            ? cheats.translate(key) : null;
        if (typeof translated === 'string' && translated && translated !== key) return translated;
        const definition = typeof lib === 'undefined' ? null : lib.data?.pet?.[id];
        if (kind.toLowerCase() === 'pet' && typeof definition?.name === 'string' &&
            definition.name.trim() && !definition.name.startsWith('LIB_')) return definition.name.trim();
        return kind.toLowerCase() === 'pet' && PET_NAMES[id] ? PET_NAMES[id] : `${kind} #${id}`;
    }

    function numeric(value) {
        return value != null && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
    }

    function artifacts(raw) {
        if (!raw || typeof raw !== 'object') return null;
        // Same slot order as the Hero Stats overlay; absent slots stay unknown.
        return ARTIFACTS.map((slot, index) => ({
            slot, level: numeric(raw[index]?.level), stars: numeric(raw[index]?.star)
        }));
    }

    function artifactRole(id, data = typeof lib === 'undefined' ? {} : lib.data) {
        const definition = data?.hero?.[id];
        const extended = definition?.roleExtended;
        const metadata = [
            ...(Array.isArray(extended) ? extended : [extended]),
            definition?.role, definition?.type, definition?.class
        ];
        const roles = metadata.filter((value) => typeof value === 'string')
            .flatMap((value) => value.toLowerCase().trim().split(/[_\s-]+/))
            .map((value) => ['fighter', 'damager', 'assassin'].includes(value) ? 'warrior' : value);
        // A healer/mage remains a healer; a tank/support remains a tank.
        const role = roles.includes('healer') ? 'healer' : roles.includes('tank') ? 'tank'
            : roles.find((value) => ['warrior', 'marksman', 'mage'].includes(value))
                ?? roles.find((value) => ['control', 'support'].includes(value));
        if (role) return { weight: ROLE_WEIGHTS[role], reason: `Library class ${role}.` };
        if (Number(id) === 73) {
            return { weight: 1.45, reason: 'Adam fighter fallback weight 1.45; library class unavailable or unrecognized.' };
        }
        const mainStat = typeof definition?.mainStat === 'string' ? definition.mainStat.toLowerCase().trim() : '';
        if (['agility', 'strength', 'intelligence'].includes(mainStat)) {
            const weight = mainStat === 'strength' ? 1.3 : 1.45;
            return { weight, reason: `Primary-stat fallback (${mainStat}) weight ${weight}; heuristic, not a verified class.` };
        }
        return { weight: 1, reason: 'Library class and primary-stat fallback unavailable; neutral weight 1, no role inferred from positioning.' };
    }

    function petLoyalty(definition) {
        if (!definition || typeof definition !== 'object') return null;
        const skill = definition.loyaltySkill;
        if (skill === true || typeof skill === 'number' && Number.isInteger(skill) && skill > 0 ||
            typeof skill === 'string' && skill.trim() !== '' && skill !== '0' ||
            skill && typeof skill === 'object' && !Array.isArray(skill) && Object.keys(skill).length > 0) {
            return true;
        }
        if (skill === false || skill === null || skill === 0) return false;
        return null;
    }

    function heroPromotions(state, data = typeof lib === 'undefined' ? {} : lib.data) {
        const ids = [...new Set(teamMembers(state.teams?.mission).filter((id) => id > 0 && id < 4000))];
        const colors = ids.map((id) => numeric(state.heroes?.[id]?.color))
            .filter((color) => Number.isInteger(color) && color > 0);
        const maxTeamColor = colors.length ? Math.max(...colors) : null;
        const warnings = [], promotions = [];
        const rankName = (color) => HERO_COLORS[color - 1] ?? `Rank ${color}`;
        for (const id of ids) {
            const hero = state.heroes?.[id];
            if (!hero) continue;
            const color = numeric(hero.color);
            const definitions = data?.hero?.[id]?.color;
            const ranks = definitions && typeof definitions === 'object'
                ? Object.keys(definitions).map(Number).filter((rank) => Number.isInteger(rank) && rank > 0)
                : [];
            if (!Number.isInteger(color) || color < 1 || !ranks.includes(color)) {
                warnings.push({ tag: 'DATA UNAVAILABLE', text: `${name('Hero', id)}: promotion rank or library color definitions unavailable.` });
                continue;
            }
            const maxColor = Math.max(...ranks);
            if (color >= maxColor) continue;
            if (!ranks.includes(color + 1)) {
                warnings.push({ tag: 'DATA UNAVAILABLE', text: `${name('Hero', id)}: next promotion rank is missing from the library.` });
                continue;
            }
            const slots = hero.slots ?? hero.items ?? hero.equip ?? hero.equipment;
            const filledSlots = slots && typeof slots === 'object'
                ? Math.min(6, Object.values(slots).filter((value) => Boolean(value) && value !== '0').length)
                : null;
            const readiness = filledSlots === 6 ? 2 : filledSlots >= 4 ? 1 : 0;
            const role = artifactRole(id, data);
            const weight = id === 29 && filledSlots !== 6 ? 0.5 : role.weight;
            const progress = filledSlots === null ? 'gear progress unknown' : `${filledSlots}/6 items equipped`;
            promotions.push({
                tag: 'HERO PROMOTION', readiness, weight,
                title: `Promote ${name('Hero', id)} from ${rankName(color)} to ${rankName(color + 1)} (${progress}).`,
                text: `${name('Hero', id)}: ${rankName(color)} to ${rankName(color + 1)}, ${progress}. ` +
                    (filledSlots === 6 ? 'All gear is equipped; review immediate promotion without obtaining more gear. Verify any game requirements or costs.'
                        : 'Review the remaining gear requirements and costs before investing.') +
                    (color < maxTeamColor ? ` Below the squad's highest rank (${rankName(maxTeamColor)}).` : '') +
                    ` Promotion role weight ${weight}. ` +
                    (id === 29 && filledSlots !== 6 ? 'Dorian aura support: gear investment is deferred behind other roles.' : role.reason)
            });
        }
        promotions.sort((a, b) => b.readiness - a.readiness || b.weight - a.weight);
        return [...warnings, ...promotions];
    }

    function petCombination(state, data = typeof lib === 'undefined' ? {} : lib.data) {
        const ids = [...new Set(teamMembers(state.teams?.mission).filter((id) => id > 0 && id < 4000))];
        if (!ids.length || ids.length > 5 || !state.pets) {
            return ['Pet combination unavailable: requires a saved team of up to five heroes and a live pet roster.'];
        }
        const pets = Object.values(state.pets).filter((pet) =>
            numeric(pet.color) >= 7 && Array.isArray(data?.pet?.[pet.id]?.favorHeroes));
        const candidates = ids.map((id) => pets.filter((pet) =>
            data.pet[pet.id].favorHeroes.map(Number).includes(id)).map((pet) => {
            const stats = data.pet[pet.id].favorStats;
            let fit = 0;
            const reasons = [];
            for (const bonus of Array.isArray(stats) ? stats : []) {
                const stat = bonus.stat;
                let value = ['hp', 'health', 'armor', 'magicDefense', 'magicResist'].includes(stat) ? 12 : 0;
                if (id === 4 && ['hp', 'health', 'armor'].includes(stat)) value += 16;
                if (id === 29 && stat === 'armor') value += 10;
                if (DAMAGE_RULES[id] === 'magic' && ['magicPower', 'magicAttack', 'magicPenetration'].includes(stat)) value += 10;
                if (DAMAGE_RULES[id] === 'physical' && ['physicalAttack', 'armorPenetration'].includes(stat)) value += 10;
                if (id === 73 && stat === 'dodge') value += 20;
                if (value > 0) reasons.push(stat);
                fit += value;
            }
            // Readiness is a tie-break sized contribution, not measured stat gain.
            const readiness = Math.min(numeric(pet.level) ?? 0, 130) / 130 +
                Math.min(numeric(pet.power) ?? 0, 100000) / 100000;
            return { heroId: id, petId: pet.id, score: fit + readiness, reasons };
        }));
        let best = { count: -1, score: -1, assignments: [] };
        function search(index, used, assignments, score) {
            if (index === ids.length) {
                if (assignments.length > best.count || assignments.length === best.count && score > best.score) {
                    best = { count: assignments.length, score, assignments: [...assignments] };
                }
                return;
            }
            for (const candidate of candidates[index]) {
                if (used.has(candidate.petId)) continue;
                used.add(candidate.petId);
                assignments.push(candidate);
                search(index + 1, used, assignments, score + candidate.score);
                assignments.pop();
                used.delete(candidate.petId);
            }
            search(index + 1, used, assignments, score);
        }
        search(0, new Set(), [], 0);
        const result = ['Campaign survival combination: best unique patron assignment under the current stat-fit rules, using owned Violet-or-higher pets only. This is not a battle simulation; skill strength, aura range, and enemy damage are not modeled.'];
        for (const id of ids) {
            const chosen = best.assignments.find((assignment) => assignment.heroId === id);
            const current = state.favors?.mission?.[id];
            result.push(chosen
                ? `${name('Hero', id)} -> ${name('Pet', chosen.petId)}. ${
                    chosen.reasons.length ? `Relevant library stats: ${chosen.reasons.join(', ')}.` : 'Eligibility/readiness only; no known stat-fit bonus.'
                } ${Number(current) === chosen.petId ? 'Keep current patron.' : `Suggested change from ${current ? name('Pet', current) : 'no known patron'}.`}`
                : `${name('Hero', id)}: no unique ready patron could be assigned. Lower-color pets were not evaluated as equivalent to Violet pets.`);
        }
        const activeRules = { 6006: 100, 6001: 80, 6008: 70 };
        const playable = Object.values(state.pets).filter((pet) => numeric(pet.color) >= 7 &&
            Number(data?.pet?.[pet.id]?.isPlayable) === 1);
        const active = playable.filter((pet) => activeRules[pet.id])
            .sort((a, b) => activeRules[b.id] - activeRules[a.id] ||
                (numeric(b.power) ?? 0) - (numeric(a.power) ?? 0))[0];
        const currentActive = Number(Array.isArray(state.teams?.mission)
            ? state.teams.mission.find((id) => Number(id) >= 6000) : state.teams?.mission?.pet);
        const unscored = playable.filter((pet) => !activeRules[pet.id]);
        result.push(active
            ? `Active team pet: ${name('Pet', active.id)}. ${
                active.id === 6006 ? 'Survival rule favors team damage spreading.' :
                    active.id === 6001 ? 'Fallback survival rule favors healing support.' : 'Fallback survival rule favors protection against control.'
            } Active pet selection is separate from unique patron assignments; the same pet may serve both roles.`
            : 'Active team pet: no scored survival choice is available. Keep your current choice and review the unscored library-defined candidates manually.');
        if (unscored.length) result.push(`Additional active-pet candidates (skill effects unscored, not ranked): ${
            unscored.map((pet) => `${name('Pet', pet.id)}${pet.id === currentActive ? ' (current active pet)' : ''}`).join(', ')
        }. Unknown effects are not treated as weaker; the scored survival choice is not a comparison against these pets.`);
        const unknown = Object.values(state.pets).filter((pet) =>
            ![0, 1].includes(Number(data?.pet?.[pet.id]?.isPlayable)) ||
            data?.pet?.[pet.id]?.isPlayable == null || !Array.isArray(data?.pet?.[pet.id]?.favorHeroes));
        if (unknown.length) result.push(`Incomplete library eligibility: ${
            unknown.map((pet) => name('Pet', pet.id)).join(', ')
        }. Missing active/patron eligibility is not guessed.`);
        return result;
    }

    function teamImpact(state, data = typeof lib === 'undefined' ? {} : lib.data) {
        const ids = [...new Set(teamMembers(state.teams?.mission).filter((id) => id > 0 && id < 4000))];
        const items = [];
        const add = (text) => items.push({ tag: 'TEAM IMPACT', text });
        if (!ids.length) {
            add('No saved campaign team: team-impact checks are unavailable.');
            return items;
        }
        const physical = ids.filter((id) => DAMAGE_RULES[id] === 'physical');
        const magic = ids.filter((id) => DAMAGE_RULES[id] === 'magic');
        const unknown = ids.filter((id) => !DAMAGE_RULES[id]);
        add(`Saved campaign team: ${ids.map((id) => name('Hero', id)).join(', ')}. ` +
            `Known primary-damage rules: ${physical.length} physical, ${magic.length} magic. ` +
            'Basic attacks and hybrid skills are not fully modeled; these counts are not damage shares.');
        if (unknown.length) add(`Damage profile not classified: ${unknown.map((id) => name('Hero', id)).join(', ')}. No automatic damage-synergy score is assigned.`);
        if (ids.includes(29)) {
            add(`Dorian's weapon buffs team Physical Attack. Known physical-primary allies: ${
                physical.length ? physical.map((id) => name('Hero', id)).join(', ') : 'none classified'
            }. Magic-primary heroes may still benefit through basic attacks or other skills. ` +
                'His Initiation aura depends on nearby positioning and skill level, not Ring level; saved team IDs do not verify who stands in range.');
        }
        if (physical.length && magic.length) add('This team has known physical and magic damage sources. A single attack-type buff does not scale both equally; check the actual skills before prioritizing a shared buff.');
        for (const id of ids) {
            const weaponId = data?.hero?.[id]?.artifacts?.[0];
            const definition = weaponId == null ? null : data?.artifact?.id?.[weaponId];
            if (!definition) {
                add(`${name('Hero', id)}: weapon artifact library data unavailable; no additional buff effect inferred.`);
                continue;
            }
        }
        const favors = state.favors?.mission;
        if (!favors || typeof favors !== 'object') {
            add('Saved campaign patronage unavailable; compatibility and shared-pet checks cannot be evaluated.');
            return items;
        }
        const assigned = new Map();
        for (const id of ids) {
            const petId = Number(favors[id]);
            if (!petId) continue;
            if (!assigned.has(petId)) assigned.set(petId, []);
            assigned.get(petId).push(id);
            const eligible = data?.pet?.[petId]?.favorHeroes;
            if (!Array.isArray(eligible)) {
                add(`${name('Hero', id)} / ${name('Pet', petId)}: library eligibility unknown.`);
            } else if (!eligible.map(Number).includes(id)) {
                add(`${name('Hero', id)} / ${name('Pet', petId)}: saved assignment is incompatible with the library; review it in the game.`);
            }
        }
        for (const [petId, heroes] of assigned) {
            if (heroes.length > 1) add(`${name('Pet', petId)} is listed for multiple team heroes (${heroes.map((id) => name('Hero', id)).join(', ')}); verify the saved assignments.`);
        }
        const desired = new Map();
        for (const id of ids) {
            const petId = state.goals?.patronGoals?.[id];
            if (!petId) continue;
            if (!desired.has(petId)) desired.set(petId, []);
            desired.get(petId).push(id);
        }
        for (const [petId, heroes] of desired) {
            if (heroes.length > 1) add(`Patron goal conflict: ${name('Pet', petId)} is requested for ${heroes.map((id) => name('Hero', id)).join(', ')}. Choose one assignment before investing.`);
        }
        return items;
    }

    function generateRecommendations(state, goals) {
        const recs = [];
        const artifactRecs = [];
        const add = (tag, text) => recs.push({ tag, text });
        for (const error of state.errors) add('DATA UNAVAILABLE', error);
        recs.push(...heroPromotions(state));
        const selected = goals.heroIds.length ? goals.heroIds : teamMembers(state.teams?.mission)
            .filter((id) => id > 0 && id < 4000);
        const selectedArtifacts = new Map(selected.map((id) => [id, artifacts(state.heroes?.[id]?.artifacts)]));
        const selectedLevels = [...selectedArtifacts.values()].flatMap((slots) =>
            (slots ?? []).filter((slot) => slot.level !== null).map((slot) => slot.level));
        const referenceLevel = goals.artifactTarget ??
            (selectedLevels.length ? Math.max(...selectedLevels) + 1 : 1);
        if (!selected.length) add('SETUP', 'Save a campaign team or enter heroIds in Settings.');
        const patrons = state.favors?.mission;
        const usefulPets = new Set(teamMembers(state.teams?.mission).filter((id) => id >= 6000));
        if (state.teams?.mission?.pet) usefulPets.add(Number(state.teams.mission.pet));
        if (patrons && typeof patrons === 'object') {
            for (const petId of Object.values(patrons)) if (petId) usefulPets.add(Number(petId));
        }
        for (const id of selected) {
            const hero = state.heroes?.[id];
            if (!hero) {
                if (state.heroes) add('ROSTER', `${name('Hero', id)} is not in the owned hero roster.`);
                continue;
            }
            const level = numeric(hero.level), teamLevel = numeric(state.user.level);
            if (level !== null && teamLevel !== null && level < teamLevel) {
                add('LEVEL', `${name('Hero', id)} is level ${level}, below account level ${teamLevel}. Consider experience for this focus hero.`);
            }
            const slots = selectedArtifacts.get(id);
            if (!slots || slots.some((slot) => slot.level === null)) {
                add('DATA UNAVAILABLE', `${name('Hero', id)} artifact levels are incomplete; no zero levels were assumed.`);
            } else {
                const order = goals.artifactOrders[id];
                const target = goals.artifactTarget;
                const spareScrolls = goals.resourceReserves.some(({ bucket, id, keep }) =>
                    bucket === 'scroll' && numeric(state.inventory?.scroll?.[id]) !== null &&
                    numeric(state.inventory.scroll[id]) > keep);
                const chosen = id === 29
                    ? slots.filter((item) => DORIAN_WEIGHTS[item.slot] > 0)
                        .find((item) => (target === null || item.level < target) &&
                            (item.slot !== 'book' || spareScrolls))
                    : order
                    ? order.map((slot) => slots.find((item) => item.slot === slot))
                        .find((item) => goals.artifactTarget === null || item.level < goals.artifactTarget)
                    : [...slots].sort((a, b) => a.level - b.level)
                        .find((item) => goals.artifactTarget === null || item.level < goals.artifactTarget);
                if (chosen) {
                    const role = artifactRole(id);
                    if (id === 13) {
                        role.weight = level === null ? 1 : level >= 100 ? 1.45 : 1.15;
                        role.reason = level === null
                            ? 'Orion level unavailable; breakpoint weight is unknown, using neutral weight 1.'
                            : `Orion level ${level}: configured level-100 breakpoint weight ${role.weight}; Full Charge skill level is not verified.`;
                    }
                    const weight = id === 29 ? DORIAN_WEIGHTS[chosen.slot] : role.weight;
                    const gap = Math.max(1, referenceLevel - chosen.level);
                    const starMultiplier = 1 + (chosen.stars ?? 0) * 0.05;
                    artifactRecs.push({
                        tag: id === 29 ? 'ARTIFACT RULE' : order ? 'ARTIFACT GOAL' : 'ARTIFACT HEURISTIC',
                        deferredBook: id === 29 && chosen.slot === 'book',
                        score: gap * weight * starMultiplier,
                        text: `${name('Hero', id)}: ${chosen.slot} level ${chosen.level}${target === null ? '' : ` / target ${target}`}. ` +
                            (id === 29
                                ? chosen.slot === 'weapon'
                                    ? 'Ankh of the Sun: team Physical Attack buff. Weapon first; ring excluded. ' +
                                        (chosen.stars !== null && chosen.stars < 3 ? `Weapon is ${chosen.stars} stars; 3 stars is the activation goal. ` : '') +
                                        'Initiation aura utility depends on skill level, not ring investment.'
                                    : 'Tome of Arcane Knowledge: Health and Magic Attack. Conditional spare-scroll upgrade behind carries and tanks; ring excluded. Above-reserve scroll inventory is not proof these are the correct upgrade materials.'
                                : order ? 'First unfinished slot in your priority order.'
                                    : `Lowest artifact level, weighted ${weight} for investment ranking; not a verified optimal build.`) +
                            (id === 29 ? '' : ` ${role.reason}`) +
                            ` Score ${gap * weight * starMultiplier}: gap ${gap} to reference level ${referenceLevel} ` +
                            `x role weight ${weight} x star multiplier ${starMultiplier}. ` +
                            'Efficiency heuristic, not measured stat gain per material.'
                    });
                }
            }
        }
        artifactRecs.sort((a, b) => {
            return Number(a.deferredBook) - Number(b.deferredBook) || b.score - a.score;
        });
        recs.push(...artifactRecs);
        for (const [heroId, petId] of Object.entries(goals.patronGoals)) {
            usefulPets.add(petId);
            if (!state.heroes?.[heroId] || !state.pets?.[petId]) {
                add('PATRON GOAL', `Cannot evaluate ${name('Hero', heroId)} / ${name('Pet', petId)}: unit missing or roster unavailable.`);
                continue;
            }
            const eligible = typeof lib !== 'undefined' ? lib.data?.pet?.[petId]?.favorHeroes : null;
            if (Array.isArray(eligible) && !eligible.map(Number).includes(Number(heroId))) {
                add('PATRON GOAL', `${name('Pet', petId)} cannot patronize ${name('Hero', heroId)} according to the game library.`);
            } else if (!patrons || typeof patrons !== 'object') {
                add('DATA UNAVAILABLE', 'Campaign patronage is unavailable; cannot compare patron goals.');
            } else if (Number(patrons[heroId]) !== petId) {
                add('PATRON GOAL', `Your goal is ${name('Pet', petId)} for ${name('Hero', heroId)}; campaign currently uses ${patrons[heroId] ? name('Pet', patrons[heroId]) : 'no patron'}. Check eligibility and competing assignments before changing it.`);
            }
        }
        for (const id of new Set([...usefulPets, ...Object.keys(goals.petGoals).map(Number)])) {
            const pet = state.pets?.[id];
            if (!pet) {
                if (state.pets) add('PET GOAL', `${name('Pet', id)} is not in the owned pet roster.`);
                continue;
            }
            const color = numeric(pet.color);
            const loyalty = petLoyalty(typeof lib === 'undefined' ? null : lib.data?.pet?.[id]);
            const target = goals.petGoals[id] ?? (loyalty === true ? 9 : 7);
            const rank = target === 7 ? ' (Violet)' : target === 9 ? ' (Violet+2)' : '';
            if (color === null) add('DATA UNAVAILABLE', `${name('Pet', id)} color is unknown.`);
            else if (color < target) add('PET GOAL', `${name('Pet', id)}: color ${color} / target ${target}${rank}. ` +
                (goals.petGoals[id] != null ? 'Your configured goal.'
                    : loyalty === true ? 'Library Loyalty Skill descriptor: automatic Violet+2 milestone; verify skill requirements before investing.'
                        : 'Automatic Violet patronage-skill milestone for a pet used by your campaign team; verify skill requirements before investing.'));
        }
        const titanIds = goals.titanIds.length ? goals.titanIds : Object.values(state.titans ?? {})
            .sort((a, b) => (numeric(b.power) ?? 0) - (numeric(a.power) ?? 0)).slice(0, 5).map((unit) => unit.id);
        const levels = titanIds.map((id) => numeric(state.titans?.[id]?.level)).filter((level) => level !== null);
        const middle = [...levels].sort((a, b) => a - b)[Math.floor(levels.length / 2)];
        for (const id of titanIds) {
            const level = numeric(state.titans?.[id]?.level);
            if (level === null) add('DATA UNAVAILABLE', `${name('Titan', id)} level is missing or unit is not owned.`);
            else if (middle - level >= goals.titanLevelGap) add('TITAN HEURISTIC',
                `${name('Titan', id)} is level ${level}, ${middle - level} below the focus group's median ${middle}. ` +
                'Prioritize Seals for universal Health/Attack across all rooms ahead of elemental Crowns. ' +
                (id === 4003 || id === 4043
                    ? 'Especially relevant to this titan: Physical Attack scales its healing/AoE. '
                    : 'Especially relevant to Physical-Attack-scaling healers/AoE such as Hyperion and Solaris. ') +
                'Review actual upgrade costs and role before catch-up spending; equal levels are not always optimal.');
        }
        for (const { bucket, id, keep } of goals.resourceReserves) {
            const amount = numeric(state.inventory?.[bucket]?.[id]);
            if (amount === null) add('DATA UNAVAILABLE', `${bucket} #${id} amount is absent; reserve comparison unavailable.`);
            else add('RESERVE', `${name(bucket, id)} (${bucket} #${id}): ${amount} held, reserve ${keep}. ` +
                (amount <= keep ? 'At/below your reserve; hold spending.' : `${amount - keep} above reserve; this is not an instruction to spend or a verified event recommendation.`));
        }
        if (!recs.length) add('STATUS', 'No configured gaps detected in the available data. This is not proof that your build is optimal.');
        recs.push(...teamImpact({ ...state, goals }));
        recs.push(...petCombination(state).map((text) => ({ tag: 'PET COMBINATION', text })));
        return recs;
    }

    async function call(method) {
        const response = await Caller.send({ name: method, args: {} });
        if (!response || typeof response !== 'object' || response.error) {
            throw new Error(`${method}: ${JSON.stringify(response?.error ?? 'invalid response')}`);
        }
        return response;
    }

    async function loadSnapshot() {
        const user = record(await call('userGetInfo'), 'Account');
        if (user.id == null || !/^\d+$/.test(String(user.id))) throw new Error('Account ID missing.');
        const methods = ['heroGetAll', 'pet_getAll', 'titanGetAll', 'inventoryGet', 'teamGetAll', 'teamGetFavor'];
        const results = await Promise.allSettled(methods.map(call));
        const state = { user, heroes: null, pets: null, titans: null, inventory: null, teams: null, favors: null, errors: [] };
        const keys = ['heroes', 'pets', 'titans', 'inventory', 'teams', 'favors'];
        for (let index = 0; index < results.length; index++) {
            const result = results[index];
            try {
                if (result.status === 'rejected') throw result.reason;
                state[keys[index]] = index < 3
                    ? units(result.value, keys[index], ...[[1, 3999], [6000, 6999], [4000, 4999]][index])
                    : record(result.value, methods[index]);
            } catch (error) {
                console.warn('[F2P Advisor]', error);
                state.errors.push(`${methods[index]}: ${error?.message || String(error)}`);
            }
        }
        const verified = record(await call('userGetInfo'), 'Account');
        if (String(verified.id) !== String(user.id) || String(verified.serverId) !== String(user.serverId)) {
            throw new Error('Account changed while refreshing; refresh again.');
        }
        state.user = verified;
        return state;
    }

    function node(tag, text, parent) {
        const element = document.createElement(tag);
        if (text != null) element.textContent = text;
        if (parent) parent.appendChild(element);
        return element;
    }

    function guideStep(item) {
        if (item.tag === 'HERO PROMOTION') {
            return { title: item.title, action: item.text, reason: null };
        }
        const artifact = /^(.+?): (weapon|book|ring) level ([\d.]+)(?: \/ target ([\d.]+))?\./.exec(item.text);
        if (item.tag.startsWith('ARTIFACT') && artifact) {
            return {
                title: `Review ${artifact[1]}'s ${artifact[2]} next (level ${artifact[3]}${artifact[4] ? `; goal ${artifact[4]}` : ''}).`,
                action: 'Check the next upgrade cost in the game. If affordable within your reserves, consider one upgrade, then refresh this guide before spending again.',
                reason: item.text
            };
        }
        const pet = /^(.+?): color ([\d.]+) \/ target ([\d.]+)(?: \(Violet(?:\+2)?\))?\./.exec(item.text);
        if (item.tag === 'PET GOAL' && pet) {
            return {
                title: `Plan ${pet[1]}'s promotion (color ${pet[2]} to ${pet[3]}${pet[3] === '7' ? ', Violet' : pet[3] === '9' ? ', Violet+2' : ''}).`,
                action: 'Check required gems, pet level, and skill requirements in the game. Reserve the required resources before investing.',
                reason: item.text
            };
        }
        return {
            title: ({
                LEVEL: 'Review a focus hero level gap.',
                'PATRON GOAL': 'Review your desired patron assignment.',
                'TITAN HEURISTIC': 'Review a focus titan level gap.',
                RESERVE: 'Check your resource reserve.',
                SETUP: 'Set up your focus team.',
                ROSTER: 'Check your selected roster.',
                STATUS: 'Review your goals.'
            })[item.tag] || 'Review this planning hint.',
            action: item.text,
            reason: null
        };
    }

    function render() {
        body.replaceChildren();
        copyButton.disabled = true;
        if (!snapshot || !settings) return;
        const count = (roster) => roster === null ? 'unavailable' : Object.keys(roster).length;
        node('p', `Account ${snapshot.user.id} | ${count(snapshot.heroes)} heroes, ` +
            `${count(snapshot.pets)} pets, ${count(snapshot.titans)} titans.`, body);
        node('h3', 'Your next-step guide', body);
        node('p', 'Start with the first review below, not a spending queue. After any upgrade, Refresh: the next suggestion may change. Costs and affordability must be checked in the game.', body);
        const recommendations = generateRecommendations(snapshot, settings);
        const warnings = recommendations.filter((item) => item.tag === 'DATA UNAVAILABLE');
        for (const warning of warnings) {
            node('p', `Data warning: ${warning.text}`, body);
        }
        const list = node('ol', null, body);
        for (const item of recommendations.filter((entry) => !['DATA UNAVAILABLE', 'TEAM IMPACT', 'PET COMBINATION'].includes(entry.tag))) {
            const step = guideStep(item);
            const row = node('li', null, list);
            row.style.marginBottom = '12px';
            node('strong', step.title, row);
            node('p', step.action, row);
            if (step.reason) {
                const explanation = node('details', null, row);
                node('summary', 'Why this step?', explanation);
                node('p', step.reason, explanation);
            }
        }
        node('h3', 'Suggested campaign-survival pet combination', body);
        for (const item of recommendations.filter((entry) => entry.tag === 'PET COMBINATION')) {
            node('p', item.text, body);
        }
        node('h3', 'Team impact and synergy checks', body);
        node('p', 'Separate rule-based review of the saved campaign team; does not alter artifact scores or simulate battles.', body);
        for (const item of recommendations.filter((entry) => entry.tag === 'TEAM IMPACT')) {
            node('p', item.text, body);
        }
        node('p', 'Artifact reviews use team-benchmark level gaps, role weights, and star multipliers; pet and other reviews follow by category, not a measured stat-per-material or cross-resource ROI ranking. Dorian: weapon first, spare-scroll book last, no ring. Read-only: no purchases, spending, or event detection.', body);
        copyButton.disabled = false;
    }

    function outputText(element) {
        const children = Array.from(element.children);
        if (!children.length) return element.textContent || '';
        if (element.tagName === 'OL') {
            return children.map((child, index) => `${index + 1}. ${outputText(child)}`).join('\n\n');
        }
        return children.map(outputText).filter(Boolean)
            .join(element.tagName === 'LI' || element.tagName === 'DETAILS' ? '\n' : '\n\n');
    }

    async function copyOutput() {
        if (copyButton.disabled) return;
        try {
            if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
                throw new Error('Clipboard access is unavailable in this browser.');
            }
            await navigator.clipboard.writeText(outputText(body));
            status.textContent = 'Output copied to clipboard.';
        } catch (error) {
            console.error('[F2P Advisor]', error);
            status.textContent = `Copy failed: ${error?.message || String(error)}`;
        }
    }

    async function refresh() {
        if (busy) return;
        busy = true;
        saveButton.disabled = true;
        copyButton.disabled = true;
        snapshot = null;
        settings = null;
        accountKey = null;
        body.replaceChildren();
        status.textContent = 'Loading live HWH data...';
        try {
            const fresh = await loadSnapshot();
            const key = `hwh_f2p_advisor:${fresh.user.serverId ?? 'default'}:${fresh.user.id}`;
            const raw = localStorage.getItem(key);
            const goals = validateSettings(raw === null ? {} : JSON.parse(raw));
            snapshot = fresh;
            settings = goals;
            accountKey = key;
            editor.value = JSON.stringify(settings, null, 2);
            status.textContent = `Updated ${new Date().toLocaleTimeString()}${fresh.errors.length ? ' - some data unavailable' : ''}.`;
            saveButton.disabled = false;
            render();
        } catch (error) {
            console.error('[F2P Advisor]', error);
            status.textContent = `Refresh failed: ${error?.message || String(error)}. No sample or stale advice is shown; saved settings were not overwritten.`;
        } finally {
            busy = false;
        }
    }

    function createOverlay() {
        if (document.getElementById('hw-f2p-advisor')) return;
        box = node('section', null, document.body);
        box.id = 'hw-f2p-advisor';
        box.hidden = true;
        box.style.cssText = 'position:fixed;top:10%;left:50%;transform:translateX(-50%);width:520px;max-width:90vw;max-height:80vh;overflow:auto;background:#111827;color:#f3f4f6;border:1px solid #475569;border-radius:8px;padding:10px;font:12px system-ui;z-index:2147483647;';
        node('strong', 'Live F2P Advisor ', box);
        node('button', 'Refresh', box).onclick = () => { void refresh(); };
        copyButton = node('button', 'Copy output', box);
        copyButton.disabled = true;
        copyButton.onclick = copyOutput;
        node('button', 'Settings', box).onclick = () => { settingsPanel.hidden = !settingsPanel.hidden; };
        node('button', 'Close', box).onclick = () => { box.hidden = true; };
        status = node('p', 'Waiting for HeroWarsHelper...', box);
        settingsPanel = node('div', null, box);
        settingsPanel.hidden = true;
        node('p', 'JSON goals: empty heroIds follows campaign team; empty titanIds uses top five by power. artifactOrders maps hero IDs to weapon/book/ring priority. petGoals maps pet IDs to colors 1-10 (Violet=7, Violet+2=9); explicit goals override automatic milestones. Pets with explicit library loyaltySkill descriptors default to 9; others default to 7 without a Loyalty metadata warning. patronGoals maps hero IDs to pet IDs. resourceReserves: [{"bucket":"consumable","id":ITEM_ID,"keep":AMOUNT}]. Use IDs from your stats overlays. Refresh reloads saved goals and replaces unsaved edits.', settingsPanel);
        editor = node('textarea', null, settingsPanel);
        editor.setAttribute('aria-label', 'Account-specific advisor settings JSON');
        editor.style.cssText = 'width:100%;box-sizing:border-box;height:180px;background:#020617;color:#eee;';
        saveButton = node('button', 'Save for this account', settingsPanel);
        saveButton.disabled = true;
        saveButton.onclick = async () => {
            if (busy) return;
            busy = true;
            saveButton.disabled = true;
            try {
                if (!accountKey) throw new Error('Refresh account data first.');
                const next = validateSettings(JSON.parse(editor.value));
                const current = await call('userGetInfo');
                if (`hwh_f2p_advisor:${current.serverId ?? 'default'}:${current.id}` !== accountKey) {
                    throw new Error('Account changed. Refresh before saving; nothing was written.');
                }
                localStorage.setItem(accountKey, JSON.stringify(next));
                settings = next;
                status.textContent = `Settings saved for account ${snapshot.user.id}.`;
                render();
            } catch (error) {
                console.error('[F2P Advisor]', error);
                status.textContent = `Settings not saved: ${error?.message || String(error)}`;
            } finally {
                busy = false;
                saveButton.disabled = !accountKey;
            }
        };
        body = node('div', null, box);
        body.style.cssText = 'max-height:340px;overflow:auto;';
    }

    function openAdvisor() {
        createOverlay();
        box.hidden = false;
        void refresh();
    }

    function injectIntoDOM() {
        const menu = document.querySelector('.scriptMenu_conteiner');
        const sockets = menu?.querySelectorAll('.scriptMenu_btnSocket');
        const socket = document.getElementById('hwh-azra-tools') || sockets?.[sockets.length - 1];
        if (!socket) return false;
        let button = document.getElementById(BUTTON_ID);
        if (!button) {
            const row = node('div');
            row.className = 'scriptMenu_btnRow';
            button = node('div', null, row);
            button.id = BUTTON_ID;
            button.className = 'scriptMenu_btnGap green';
            button.title = 'Open read-only live investment advice and account goals';
            button.onclick = (event) => { event.stopPropagation(); openAdvisor(); };
            const plate = node('div', 'F2P Advisor', button);
            plate.className = 'scriptMenu_btnPlate green';
        }
        if (button.parentElement.parentElement !== socket) socket.appendChild(button.parentElement);
        return true;
    }

    const observer = new MutationObserver(injectIntoDOM);
    const boot = setInterval(() => {
        if (!document.body || typeof Caller === 'undefined' || typeof HWHFuncs === 'undefined' ||
            typeof lib === 'undefined' || !lib.data || !injectIntoDOM()) return;
        clearInterval(boot);
        observer.observe(document.querySelector('.scriptMenu_conteiner'), { childList: true, subtree: true });
        setInterval(() => {
            if (box && !box.hidden && !document.hidden && settingsPanel.hidden) void refresh();
        }, 60000);
    }, 500);
})();
