// ==UserScript==
// @name         Hero Wars - Live F2P Investment Advisor
// @namespace    http://tampermonkey.net
// @version      0.1.7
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
    const PET_NAMES = {
        6000: 'Fenris', 6001: 'Oliver', 6002: 'Merlin', 6003: 'Mara', 6004: 'Cain',
        6005: 'Albus', 6006: 'Axel', 6007: 'Biscuit', 6008: 'Khorus', 6009: 'Vex',
        6011: 'Robin'
    };
    const ROLE_WEIGHTS = { 66: 1.5, 73: 1.4, 2: 1.3, 4: 1.3 };
    const DORIAN_WEIGHTS = { weapon: 1, book: 0.5, ring: 0 };
    const BUTTON_ID = 'hwh-f2p-advisor-btn';
    let box, body, status, editor, settingsPanel, saveButton;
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

    function generateRecommendations(state, goals) {
        const recs = [];
        const artifactRecs = [];
        const add = (tag, text) => recs.push({ tag, text });
        for (const error of state.errors) add('DATA UNAVAILABLE', error);
        const selected = goals.heroIds.length ? goals.heroIds : teamMembers(state.teams?.mission)
            .filter((id) => id > 0 && id < 4000);
        if (!selected.length) add('SETUP', 'Save a campaign team or enter heroIds in Settings.');
        const patrons = state.favors?.mission;
        const usefulPets = new Set(teamMembers(state.teams?.mission).filter((id) => id >= 6000));
        if (state.teams?.mission?.pet) usefulPets.add(Number(state.teams.mission.pet));
        if (patrons && typeof patrons === 'object') {
            for (const id of selected) if (patrons[id]) usefulPets.add(Number(patrons[id]));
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
            const slots = artifacts(hero.artifacts);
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
                    const weight = id === 29 ? DORIAN_WEIGHTS[chosen.slot] : ROLE_WEIGHTS[id] ?? 1;
                    const gap = Math.max(1, (target ?? Math.max(...slots.map((item) => item.level)) + 1) - chosen.level);
                    artifactRecs.push({
                        tag: id === 29 ? 'ARTIFACT RULE' : order ? 'ARTIFACT GOAL' : 'ARTIFACT HEURISTIC',
                        deferredBook: id === 29 && chosen.slot === 'book',
                        score: gap * weight,
                        text: `${name('Hero', id)}: ${chosen.slot} level ${chosen.level}${target === null ? '' : ` / target ${target}`}. ` +
                            (id === 29
                                ? chosen.slot === 'weapon'
                                    ? 'Ankh of the Sun: team Physical Attack buff. Weapon first; ring excluded. ' +
                                        (chosen.stars !== null && chosen.stars < 3 ? `Weapon is ${chosen.stars} stars; 3 stars is the activation goal. ` : '') +
                                        'Initiation aura utility depends on skill level, not ring investment.'
                                    : 'Tome of Arcane Knowledge: Health and Magic Attack. Conditional spare-scroll upgrade behind carries and tanks; ring excluded. Above-reserve scroll inventory is not proof these are the correct upgrade materials.'
                                : order ? 'First unfinished slot in your priority order.'
                                    : `Lowest artifact level, weighted ${weight} for investment ranking; not a verified optimal build.`)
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
            const target = goals.petGoals[id] ?? 7; // Violet is color 7, not rank 3.
            if (color === null) add('DATA UNAVAILABLE', `${name('Pet', id)} color is unknown.`);
            else if (color < target) add('PET GOAL', `${name('Pet', id)}: color ${color} / target ${target}${target === 7 ? ' (Violet)' : ''}. ` +
                (goals.petGoals[id] == null ? 'Automatic milestone for a pet used by your campaign team; verify skill requirements before investing.' : 'Your configured goal.'));
        }
        const titanIds = goals.titanIds.length ? goals.titanIds : Object.values(state.titans ?? {})
            .sort((a, b) => (numeric(b.power) ?? 0) - (numeric(a.power) ?? 0)).slice(0, 5).map((unit) => unit.id);
        const levels = titanIds.map((id) => numeric(state.titans?.[id]?.level)).filter((level) => level !== null);
        const middle = [...levels].sort((a, b) => a - b)[Math.floor(levels.length / 2)];
        for (const id of titanIds) {
            const level = numeric(state.titans?.[id]?.level);
            if (level === null) add('DATA UNAVAILABLE', `${name('Titan', id)} level is missing or unit is not owned.`);
            else if (middle - level >= goals.titanLevelGap) add('TITAN HEURISTIC',
                `${name('Titan', id)} is level ${level}, ${middle - level} below the focus group's median ${middle}. Review its role before catch-up spending; equal levels are not always optimal.`);
        }
        for (const { bucket, id, keep } of goals.resourceReserves) {
            const amount = numeric(state.inventory?.[bucket]?.[id]);
            if (amount === null) add('DATA UNAVAILABLE', `${bucket} #${id} amount is absent; reserve comparison unavailable.`);
            else add('RESERVE', `${name(bucket, id)} (${bucket} #${id}): ${amount} held, reserve ${keep}. ` +
                (amount <= keep ? 'At/below your reserve; hold spending.' : `${amount - keep} above reserve; this is not an instruction to spend or a verified event recommendation.`));
        }
        if (!recs.length) add('STATUS', 'No configured gaps detected in the available data. This is not proof that your build is optimal.');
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
        const artifact = /^(.+?): (weapon|book|ring) level ([\d.]+)(?: \/ target ([\d.]+))?\./.exec(item.text);
        if (item.tag.startsWith('ARTIFACT') && artifact) {
            return {
                title: `Review ${artifact[1]}'s ${artifact[2]} next (level ${artifact[3]}${artifact[4] ? `; goal ${artifact[4]}` : ''}).`,
                action: 'Check the next upgrade cost in the game. If affordable within your reserves, consider one upgrade, then refresh this guide before spending again.',
                reason: item.text
            };
        }
        const pet = /^(.+?): color ([\d.]+) \/ target ([\d.]+)(?: \(Violet\))?\./.exec(item.text);
        if (item.tag === 'PET GOAL' && pet) {
            return {
                title: `Plan ${pet[1]}'s promotion (color ${pet[2]} to ${pet[3]}${pet[3] === '7' ? ', Violet' : ''}).`,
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
        for (const item of recommendations.filter((entry) => entry.tag !== 'DATA UNAVAILABLE')) {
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
        node('p', 'Artifact reviews use weighted level gaps; pet and other reviews follow by category, not a cross-resource ROI ranking. Dorian: weapon first, spare-scroll book last, no ring. Read-only: no purchases, spending, or event detection.', body);
    }

    async function refresh() {
        if (busy) return;
        busy = true;
        saveButton.disabled = true;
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
        node('button', 'Settings', box).onclick = () => { settingsPanel.hidden = !settingsPanel.hidden; };
        node('button', 'Close', box).onclick = () => { box.hidden = true; };
        status = node('p', 'Waiting for HeroWarsHelper...', box);
        settingsPanel = node('div', null, box);
        settingsPanel.hidden = true;
        node('p', 'JSON goals: empty heroIds follows campaign team; empty titanIds uses top five by power. artifactOrders maps hero IDs to weapon/book/ring priority. petGoals maps pet IDs to colors 1-10 (Violet=7). patronGoals maps hero IDs to pet IDs. resourceReserves: [{"bucket":"consumable","id":ITEM_ID,"keep":AMOUNT}]. Use IDs from your stats overlays. Refresh reloads saved goals and replaces unsaved edits.', settingsPanel);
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
