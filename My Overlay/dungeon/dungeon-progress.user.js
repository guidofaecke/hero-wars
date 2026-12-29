// ==UserScript==
// @name         HWH Dungeon Progress
// @namespace    HWH_DungeonProgress
// @version      1.0.8
// @description  Advance dungeon floors automatically using the best predicted available battle
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_ID = 'hwh-dungeon-progress-btn';
    const ELEMENTS = ['water', 'fire', 'earth', 'darkness', 'light'];
    let running = false;
    let stopRequested = false;
    let activeBattle = null;
    let currentFloor = null;
    let wins = 0;
    let floors = 0;

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    function requestStop() {
        stopRequested = true;
        showProgress('Stopping after the current request; a predicted win will finish first...');
        updateButton();
    }

    function showProgress(message) {
        const floorLabel = currentFloor == null ? '' : ` floor ${escapeHtml(currentFloor)}:`;
        HWHFuncs.setProgress(`Dungeon${floorLabel} ${escapeHtml(message)} (${wins} battles won, ${floors} checkpoints saved this run) - click to stop`,
            false, requestStop);
    }

    async function call(name, args = {}) {
        const response = await Caller.send({ name, args });
        if (!response || typeof response !== 'object' || Array.isArray(response) || response.error) {
            throw new Error(`${name} failed: ${JSON.stringify(response?.error ?? response)}`);
        }
        return response;
    }

    function titanElement(titan) {
        const id = Number(titan.id);
        // Match HWH's elemental-door IDs; a titan's ordinary element alone
        // does not establish that the dungeon accepts it for an elemental door.
        if (id >= 4000 && id < 4050) return ELEMENTS[Math.floor((id - 4000) / 10)];
        return null;
    }

    function alive(state) {
        return !state?.isDead && (state?.hp == null || Number(state.hp) > 0);
    }

    function buildCandidates(info, heroTeam, titans) {
        if (!info.states || !info.floor.userData || typeof info.floor.userData !== 'object') {
            throw new Error('Dungeon battle state/doors are missing.');
        }
        const heroStates = info.states.heroes || {};
        const titanStates = info.states.titans || {};
        const livingHeroes = heroTeam.heroes.filter((id) => alive(heroStates[id]));
        if (heroTeam.heroes.length && !livingHeroes.length) {
            return { candidates: [], reason: 'Your saved dungeon heroes are all dead.' };
        }
        const livingTitans = titans.filter((titan) => alive(titanStates[titan.id]));
        const candidates = [];
        for (const [teamNum, door] of Object.entries(info.floor.userData)) {
            const type = door.attackerType;
            let team;
            if (type === 'hero') {
                if (!livingHeroes.length) continue;
                const favor = Object.fromEntries(Object.entries(heroTeam.favor)
                    .filter(([id]) => livingHeroes.includes(Number(id))));
                team = { ...heroTeam, heroes: livingHeroes, favor };
            } else if (type === 'neutral' || ELEMENTS.includes(type)) {
                const eligible = livingTitans
                    .filter((titan) => type === 'neutral' || titanElement(titan) === type)
                    .sort((a, b) => Number(b.power || 0) - Number(a.power || 0) || Number(a.id) - Number(b.id))
                    .slice(0, 5).map((titan) => Number(titan.id));
                if (!eligible.length) continue;
                team = { heroes: eligible, favor: {} };
            } else {
                throw new Error(`Unsupported dungeon attacker type: ${type}`);
            }
            candidates.push({ type, args: { ...team, teamNum } });
        }
        return { candidates, reason: 'No eligible heroes or titans remain for the available doors.' };
    }

    async function calculate(candidate) {
        showProgress(`Evaluating ${candidate.type} door ${candidate.args.teamNum}`);
        const battle = await call('dungeonStartBattle', candidate.args);
        activeBattle = { candidate, startedAt: Date.now(), calculation: null };
        battle.progress = [{ attackers: { input: ['auto', 0, 0, 'auto', 0, 0] } }];
        const calculation = await Calc(battle);
        if (!calculation?.result || ![true, false, 0, 1].includes(calculation.result.win) ||
            !Array.isArray(calculation.progress) || !calculation.progress.length ||
            typeof calculation.battleTimer !== 'number' || !Number.isFinite(calculation.battleTimer) ||
            calculation.battleTimer < 0) {
            throw new Error('Invalid dungeon calculation. A battle may still be active; check the game.');
        }
        activeBattle.calculation = calculation;
        return { candidate, calculation, battle };
    }

    function score(prediction) {
        const before = prediction.battle.attackers;
        const after = prediction.calculation.progress.at(-1)?.attackers?.heroes;
        if (!before || !after) {
            throw new Error('Battle calculation is missing attacker health states.');
        }
        let survivors = 0;
        let recovery = 0;
        let energy = 0;
        for (const id of prediction.candidate.args.heroes) {
            const unit = before[id];
            const state = after[id];
            // Missing post-battle entries are conservatively ranked as zero HP,
            // without altering the calculator result that is sent to the server.
            const omitted = !Object.prototype.hasOwnProperty.call(after, id);
            const deadWithoutHp = state?.isDead === true && state.hp == null;
            if (!unit || !Number.isFinite(Number(unit.hp)) || !(Number(unit.hp) > 0) ||
                (!omitted && (!state ||
                    (!deadWithoutHp && (state.hp == null || !Number.isFinite(Number(state.hp))))))) {
                console.warn('[HWH Dungeon Progress] Missing battle health:', {
                    unitId: id,
                    beforePresent: !!unit,
                    beforeHp: unit?.hp,
                    afterPresent: !!state,
                    afterHp: state?.hp,
                    afterIsDead: state?.isDead,
                    beforeIds: Object.keys(before),
                    afterIds: Object.keys(after),
                    afterFields: state && typeof state === 'object' ? Object.keys(state) : []
                });
                throw new Error(`Battle calculation is missing health for unit ${id}.`);
            }
            if (omitted) {
                console.warn(`[HWH Dungeon Progress] Unit ${id} is missing from post-battle states; ranking it at zero HP.`);
            }
            if (!omitted && !deadWithoutHp && alive(state)) survivors++;
            recovery += (omitted || deadWithoutHp ? 0 : Number(state.hp)) / Number(unit.hp) -
                Number(unit.state?.hp ?? unit.hp) / Number(unit.hp);
            energy += Number(state?.energy || 0) / 1000;
        }
        const count = prediction.candidate.args.heroes.length;
        return [Number(Boolean(prediction.calculation.result.win)), survivors / count, recovery / count, energy / count];
    }

    function better(left, right) {
        for (let i = 0; i < left.length; i++) {
            if (left[i] !== right[i]) return left[i] > right[i];
        }
        return false;
    }

    async function finishActiveBattle() {
        const current = activeBattle;
        if (!current?.calculation) throw new Error('No calculated battle is available to finish.');
        const deadline = current.startedAt + Math.ceil(current.calculation.battleTimer) * 1000;
        while (Date.now() < deadline) {
            const seconds = Math.ceil((deadline - Date.now()) / 1000);
            showProgress(`${stopRequested ? 'Stopping; finishing' : 'Fighting'} ${current.candidate.type} door ${current.candidate.args.teamNum}: ${seconds}s`);
            await new Promise((resolve) => setTimeout(resolve, Math.min(1000, deadline - Date.now())));
        }
        showProgress('Submitting battle result');
        const response = await call('dungeonEndBattle', {
            result: current.calculation.result,
            progress: current.calculation.progress
        });
        activeBattle = null;
        const won = Boolean(current.calculation.result.win);
        if (won) wins++;
        return { response, won };
    }

    async function getNextInfo(response) {
        const info = response.dungeon ?? response;
        return info.floorNumber != null ? info : call('dungeonGetInfo');
    }

    function floorKey(info) {
        return JSON.stringify([info.floorNumber, info.floorType, info.floor]);
    }

    async function progressDungeon() {
        const [initialInfo, teams, favors, titanAll] = await Promise.all([
            call('dungeonGetInfo'), call('teamGetAll'), call('teamGetFavor'), call('titanGetAll')
        ]);
        const savedTeam = teams.dungeon_hero;
        const members = Array.isArray(savedTeam) ? savedTeam : savedTeam?.heroes;
        if (!Array.isArray(members)) {
            throw new Error('Dungeon hero team is missing or has an unsupported format. Set and save it in the game before starting.');
        }
        const heroTeam = {
            heroes: members.map(Number).filter((id) => id > 0 && id < 4000),
            favor: favors.dungeon_hero || {}
        };
        if (!Array.isArray(savedTeam) && savedTeam.pet != null && savedTeam.pet !== 0 &&
            (!Number.isInteger(Number(savedTeam.pet)) || Number(savedTeam.pet) < 6000)) {
            throw new Error('Dungeon hero team contains an invalid pet ID.');
        }
        const pet = Array.isArray(savedTeam)
            ? members.map(Number).filter((id) => id >= 6000).pop()
            : Number(savedTeam.pet);
        if (pet) heroTeam.pet = pet;
        const titans = Object.values(titanAll);
        let info = initialInfo;
        while (!stopRequested) {
            if (info.floorNumber == null) throw new Error('Dungeon response is missing the floor number.');
            currentFloor = info.floorNumber;
            const previousKey = floorKey(info);
            showProgress('Choosing the next battle');
            if (!info.floor || Number(info.floor.state) === 2) {
                if (stopRequested) break;
                const response = await call('dungeonSaveProgress');
                info = await getNextInfo(response);
                if (floorKey(info) === previousKey) {
                    throw new Error('Saving dungeon progress did not advance the floor. Check the game before retrying.');
                }
                floors++;
                continue;
            }
            if (info.floorType !== 'battle') {
                throw new Error(`Unsupported dungeon floor type: ${info.floorType}`);
            }
            const { candidates, reason } = buildCandidates(info, heroTeam, titans);
            if (!candidates.length) return reason;
            let best = null;
            let bestScore = null;
            for (const candidate of candidates) {
                if (stopRequested) break;
                const prediction = await calculate(candidate);
                const value = score(prediction);
                if (!best || better(value, bestScore)) {
                    best = prediction;
                    bestScore = value;
                }
            }
            if (!activeBattle) break;
            if (!stopRequested && bestScore[0] !== 1) {
                return 'No winning door predicted; stopping before taking losses. A previewed battle may still be active; check it in the game before restarting.';
            }
            // HWH permits previewing doors, but only the latest start can be ended.
            if (!stopRequested && best.candidate !== activeBattle.candidate) {
                await calculate(best.candidate);
            }
            if (!activeBattle.calculation.result.win) {
                return `${stopRequested ? 'Stopped by you; the current battle predicts a loss' : 'The selected door no longer predicts a win'}; no result was submitted. A previewed battle may still be active; check it in the game before restarting.`;
            }
            const { response, won } = await finishActiveBattle();
            if (stopRequested) break;
            if (!won) return 'Battle lost. Progression stopped; check your remaining heroes and titans.';
            info = await getNextInfo(response);
            if (floorKey(info) === previousKey) {
                throw new Error('The battle ended but the dungeon did not advance. Check the game before retrying.');
            }
        }
        return 'Stopped by you.';
    }

    async function start() {
        if (running) {
            requestStop();
            return;
        }
        running = true;
        stopRequested = false;
        activeBattle = null;
        currentFloor = null;
        wins = 0;
        floors = 0;
        updateButton();
        let message;
        try {
            const confirmed = await HWHFuncs.popup.confirm(
                'Advance the dungeon without a Titanite limit?<br>' +
                'Uses your saved dungeon heroes/pet and strongest living eligible titans. ' +
                'Compares doors and prefers predicted wins, survivors, then health recovery and energy.<br>' +
                'If no door predicts a win, stops without submitting a losing result. A previewed battle may remain active; check the game before restarting. ' +
                'Also stops when all saved heroes are dead or no eligible team remains.<br>' +
                'Click Dungeon Stop or the progress message to stop. A started battle predicted to win will finish first; a predicted loss will be left unsubmitted.<br>' +
                'No prediction cards, healing items, revives, or emeralds. Do not run the Titanite farmer or play dungeon manually at the same time.',
                [{ msg: 'Start Progression', result: true }, { msg: 'Cancel', result: false }]
            );
            if (!confirmed || stopRequested) return;
            if (typeof Calc !== 'function') throw new Error('HeroWarsHelper battle calculator is not available.');
            message = await progressDungeon();
        } catch (error) {
            console.error('[HWH Dungeon Progress]', error);
            message = `Stopped: ${error?.message || String(error)}` +
                (activeBattle ? ' A battle may still be active; finish/check it in the game before restarting.' : '');
        } finally {
            running = false;
            updateButton();
            HWHFuncs.setProgress('', true);
        }
        if (message) {
            await HWHFuncs.popup.confirm(`${escapeHtml(message)}<br>Won ${wins} battles; saved ${floors} checkpoints this run.`);
        }
    }

    function updateButton(button = document.getElementById(BUTTON_ID)) {
        if (!button) return;
        button.querySelector('.scriptMenu_btnPlate').textContent =
            running ? (stopRequested ? 'Dungeon Stopping' : 'Dungeon Stop') : 'Dungeon Progress';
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
            button.title = 'Advance dungeon floors automatically; click again to stop';
            button.onclick = (event) => {
                event.stopPropagation();
                void start();
            };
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
    const bootTimer = setInterval(() => {
        if (typeof HWHFuncs === 'undefined' || typeof Caller === 'undefined' ||
            typeof lib === 'undefined' || !lib.data || !injectIntoDOM()) return;
        clearInterval(bootTimer);
        observer.observe(document.querySelector('.scriptMenu_conteiner'), { childList: true, subtree: true });
    }, 300);
})();
