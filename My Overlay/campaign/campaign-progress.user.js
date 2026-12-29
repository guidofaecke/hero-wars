// ==UserScript==
// @name         HWH Campaign Progress
// @namespace    HWH_CampaignProgress
// @version      1.0.4
// @description  Clear remaining normal and Heroic missions in one campaign chapter using your saved team
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_ID = 'hwh-campaign-progress-btn';
    let running = false;
    let stopRequested = false;
    let activeBattle = false;
    let wins = 0;
    let currentLabel = 'Campaign';

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    async function call(name, args = {}) {
        const response = await Caller.send({ name, args });
        if (response?.error) throw new Error(`${name} failed: ${JSON.stringify(response.error)}`);
        if (!response || typeof response !== 'object' || (Array.isArray(response) && name !== 'missionGetAll')) {
            throw new Error(`${name} returned an unsupported response format.`);
        }
        return response;
    }

    function progress(message) {
        HWHFuncs.setProgress(`${escapeHtml(currentLabel)}: ${escapeHtml(message)} (${wins} wins this run) - click to stop`,
            false, requestStop);
    }

    function requestStop() {
        stopRequested = true;
        progress('Stopping; a started predicted win will finish first');
        updateButton();
    }

    function getEnergy(info) {
        const stamina = Array.isArray(info.refillable)
            ? info.refillable.find((entry) => Number(entry.id) === 1)?.amount : undefined;
        const value = stamina ?? info.stamina ?? info.energy;
        const energy = Number(value);
        if (value == null || !Number.isFinite(energy) || energy < 0) {
            throw new Error('Current campaign energy is missing or invalid.');
        }
        return energy;
    }

    function getTeam(teams, favors) {
        const saved = teams.mission;
        const members = Array.isArray(saved) ? saved : saved?.heroes;
        if (!Array.isArray(members)) throw new Error('Save your campaign hero team in the game before starting.');
        const heroes = members.map(Number).filter((id) => Number.isInteger(id) && id > 0 && id < 4000);
        if (!heroes.length) throw new Error('Your saved campaign team has no heroes.');
        const favor = favors.mission ?? {};
        if (!favor || typeof favor !== 'object' || Array.isArray(favor)) {
            throw new Error('Campaign patronage has an unsupported format.');
        }
        const team = { heroes, favor };
        const pet = Array.isArray(saved)
            ? members.map(Number).filter((id) => id >= 6000).pop()
            : saved.pet;
        if (pet != null && Number(pet) !== 0) {
            if (!Number.isInteger(Number(pet)) || Number(pet) < 6000) throw new Error('Invalid campaign pet ID.');
            team.pet = Number(pet);
        }
        return team;
    }

    function getChapters(missions) {
        const chapters = new Map();
        for (const mission of Object.values(missions)) {
            if (!mission || !mission.normalMode?.waves?.length) continue;
            const id = Number(mission.id);
            const world = Number(mission.world);
            const index = Number(mission.index);
            if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(world) || world <= 0 ||
                !Number.isInteger(index) || index < 0) {
                throw new Error('Campaign mission library contains invalid IDs or ordering.');
            }
            if (!chapters.has(world)) chapters.set(world, []);
            chapters.get(world).push({ ...mission, id, world, index });
        }
        for (const nodes of chapters.values()) nodes.sort((a, b) => a.index - b.index || a.id - b.id);
        return chapters;
    }

    function getCost(mission) {
        const base = mission.normalMode.cost?.stamina ?? 0;
        const attempt = mission.normalMode.tryCost?.stamina ?? 0;
        const cost = Number(base) + Number(attempt);
        if (!Number.isFinite(cost) || Number(base) < 0 || Number(attempt) < 0 || cost <= 0) {
            throw new Error(`Mission ${mission.id} has missing or invalid energy costs.`);
        }
        return cost;
    }

    function missionStates(response) {
        const states = {};
        for (const [key, value] of Object.entries(response)) {
            if (!value || typeof value !== 'object' || Array.isArray(value)) {
                throw new Error('missionGetAll returned an unsupported mission-state format.');
            }
            const id = Number(value.id ?? key);
            if (!Number.isInteger(id) || id <= 0 || value.stars == null ||
                !Number.isInteger(Number(value.stars)) || Number(value.stars) < 0 || Number(value.stars) > 3) {
                throw new Error('missionGetAll returned invalid mission IDs or stars.');
            }
            states[id] = value;
        }
        return states;
    }

    async function runChapter(nodes, team) {
        for (const node of nodes) {
            if (stopRequested) return 'Stopped by you.';
            currentLabel = `Chapter ${node.world}, mission ${node.index} (#${node.id})`;
            progress('Checking mission and energy');
            const [rawStates, info] = await Promise.all([call('missionGetAll'), call('userGetInfo')]);
            const state = missionStates(rawStates)[node.id];
            if (stopRequested) return 'Stopped by you.';
            if (Number(state?.stars) > 0) continue;
            if (Number(node.isHeroic) === 1 && state) {
                const spent = Number(state.triesSpent);
                if (state.triesSpent == null || !Number.isInteger(spent) || spent < 0) {
                    throw new Error(`Heroic mission ${node.id} has missing or invalid attempt information.`);
                }
                if (spent >= 3) return `Heroic mission ${node.id} has no free attempts left. No refresh was purchased.`;
            }
            const cost = getCost(node);
            const energy = getEnergy(info);
            if (energy < cost) return `Not enough energy: mission ${node.id} needs ${cost}, you have ${energy}.`;
            progress('Starting battle');
            // A failed start can be ambiguous, so retain the active-battle warning.
            activeBattle = true;
            const startedAt = Date.now();
            const battle = await call('missionStart', { ...team, id: node.id });
            const calculated = await Calc(battle);
            if (!calculated?.result || ![true, false, 0, 1].includes(calculated.result.win) ||
                !Array.isArray(calculated.progress) || !calculated.progress.length ||
                typeof calculated.battleTimer !== 'number' || !Number.isFinite(calculated.battleTimer) ||
                calculated.battleTimer < 0) {
                throw new Error('Invalid campaign battle calculation.');
            }
            if (!calculated.result.win) {
                return 'No win predicted; stopping without submitting a losing result. A mission may still be active; check it in the game before restarting. Starting a mission may already have spent energy.';
            }
            const deadline = startedAt + Math.ceil(calculated.battleTimer) * 1000;
            while (Date.now() < deadline) {
                progress(`${stopRequested ? 'Stopping; finishing' : 'Fighting'}: ${Math.ceil((deadline - Date.now()) / 1000)}s`);
                await new Promise((resolve) => setTimeout(resolve, Math.min(1000, deadline - Date.now())));
            }
            progress('Submitting winning result');
            await call('missionEnd', { id: node.id, result: calculated.result, progress: calculated.progress });
            activeBattle = false;
            wins++;
            if (stopRequested) return 'Stopped by you.';
            const updated = missionStates(await call('missionGetAll'));
            if (!(Number(updated[node.id]?.stars) > 0)) {
                throw new Error(`Mission ${node.id} was submitted but is not marked cleared by the server. Check the game before retrying.`);
            }
        }
        return stopRequested ? 'Stopped by you.' : 'Chapter complete: all battle missions are cleared.';
    }

    async function start() {
        if (running) {
            requestStop();
            return;
        }
        running = true;
        stopRequested = false;
        activeBattle = false;
        wins = 0;
        currentLabel = 'Campaign';
        updateButton();
        let message;
        try {
            if (typeof Calc !== 'function') throw new Error('HeroWarsHelper battle calculator is unavailable.');
            const [teams, favors, rawStates] = await Promise.all([
                call('teamGetAll'), call('teamGetFavor'), call('missionGetAll')
            ]);
            if (stopRequested) return;
            const team = getTeam(teams, favors);
            const chapters = getChapters(lib.data.mission);
            const states = missionStates(rawStates);
            const choices = [...chapters.entries()].sort(([a], [b]) => a - b)
                .map(([world, nodes]) => ({
                    world, nodes, remaining: nodes.filter((node) => !(Number(states[node.id]?.stars) > 0)).length
                })).filter((chapter) => chapter.remaining > 0);
            if (!choices.length) {
                message = 'No uncleared campaign chapters found.';
            } else {
                const world = await HWHFuncs.popup.confirm(
                    'Choose one chapter to clear with your saved campaign heroes, pet, and patronage.<br>' +
                    'Includes normal and Heroic missions in order; skips missions with any stars and does not farm three stars. ' +
                    'Stops if a Heroic mission has no free attempts; never buys attempt refreshes.<br>' +
                    'Missions missing from missionGetAll may still be playable; the server decides whether they can be started. ' +
                    'Stops on insufficient energy, a rejected mission, or a predicted loss. No raids, energy purchases, or emeralds.<br>' +
                    'Click Campaign Stop or the progress message to stop. A started predicted win finishes first. ' +
                    'A losing preview remains unsubmitted and may already have cost energy.<br>' +
                    'Do not run Soul Farm, other campaign automation, or manual campaign battles at the same time.',
                    choices.map((chapter) => ({
                        msg: `Chapter ${chapter.world} (${chapter.remaining} remaining)`, result: chapter.world
                    })).concat([{ msg: 'Cancel', result: false }])
                );
                if (!world || stopRequested) return;
                const chapter = choices.find((choice) => choice.world === Number(world));
                if (!chapter) throw new Error('Invalid chapter selection.');
                message = await runChapter(chapter.nodes, team);
            }
        } catch (error) {
            console.error('[HWH Campaign Progress]', error);
            message = `Stopped: ${error?.message || String(error)}` +
                (activeBattle ? ' A mission may still be active; check it in the game before restarting.' : '');
        } finally {
            running = false;
            updateButton();
            HWHFuncs.setProgress('', true);
        }
        if (message) await HWHFuncs.popup.confirm(`${escapeHtml(message)}<br>Won ${wins} battles this run.`);
    }

    function updateButton(button = document.getElementById(BUTTON_ID)) {
        if (!button) return;
        button.querySelector('.scriptMenu_btnPlate').textContent =
            running ? (stopRequested ? 'Campaign Stopping' : 'Campaign Stop') : 'Campaign Progress';
    }

    function injectIntoDOM() {
        const menu = document.querySelector('.scriptMenu_conteiner');
        const sockets = menu?.querySelectorAll('.scriptMenu_btnSocket');
        const socket = document.getElementById('hwh-azra-tools') || sockets?.[sockets.length - 1];
        if (!socket) return false;
        let button = document.getElementById(BUTTON_ID);
        if (!button) {
            const row = document.createElement('div');
            row.className = 'scriptMenu_btnRow';
            button = document.createElement('div');
            button.id = BUTTON_ID;
            button.className = 'scriptMenu_btnGap green';
            button.title = 'Clear remaining normal and Heroic missions in one chapter; click again to stop';
            button.onclick = (event) => { event.stopPropagation(); void start(); };
            const plate = document.createElement('div');
            plate.className = 'scriptMenu_btnPlate green';
            button.appendChild(plate);
            row.appendChild(button);
            updateButton(button);
        }
        if (button.parentElement.parentElement !== socket) socket.appendChild(button.parentElement);
        return true;
    }

    const observer = new MutationObserver(injectIntoDOM);
    const timer = setInterval(() => {
        if (typeof Caller === 'undefined' || typeof HWHFuncs === 'undefined' ||
            typeof lib === 'undefined' || !lib.data?.mission || !injectIntoDOM()) return;
        clearInterval(timer);
        observer.observe(document.querySelector('.scriptMenu_conteiner'), { childList: true, subtree: true });
    }, 300);
})();
