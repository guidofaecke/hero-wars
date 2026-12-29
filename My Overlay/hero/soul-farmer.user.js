// ==UserScript==
// @name         HWH Hero Soul Stone Farmer
// @namespace    HWH_SoulFarmer
// @version      1.4.2
// @description  Farm 3/3 Heroic campaign soul stone nodes for selected heroes based on available energy
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

// ==UserScript==
// @name         HWH Hero Soul Stone Farmer
// @namespace    HWH_SoulFarmer
// @version      1.4.2
// @description  Farm 3/3 Heroic campaign soul stone nodes for selected heroes based on available energy
// @match        *://*about:sanitized*
// @match        *://*about:sanitized*
// @match        *://*about:sanitized*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const STORAGE_KEY = 'hwh_soul_farmer_heroes';
    const DEFAULT_HERO_NAMES = ['Astaroth', 'Heidi', 'Thea'];
    const RUN_DELAY_SECONDS = 3;
    let farmerRunning = false;

    function getSavedHeroes() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function saveHeroes(heroIds) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(heroIds));
    }

    function getCurrentEnergy(userInfo) {
        if (Array.isArray(userInfo?.refillable)) {
            const staminaEntry = userInfo.refillable.find((x) => Number(x.id) === 1);
            if (staminaEntry && staminaEntry.amount != null) {
                return Number(staminaEntry.amount);
            }
        }
        return Number(userInfo?.stamina ?? userInfo?.energy ?? 0);
    }

    async function countdownWait(seconds, label) {
        const { setProgress } = HWHFuncs;
        for (let s = seconds; s > 0; s--) {
            setProgress(`${label} — next battle in ${s}s...`, false);
            await new Promise((r) => setTimeout(r, 1000));
        }
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    async function getCampaignTeam() {
        if (typeof Calc !== 'function') {
            throw new Error('HeroWarsHelper battle calculator is not available.');
        }
        const [teams, favors] = await Promise.all([
            Caller.send('teamGetAll'),
            Caller.send('teamGetFavor')
        ]);
        if (teams?.error || favors?.error) throw new Error('Could not load the campaign team.');
        const members = Array.isArray(teams?.mission) ? teams.mission.map(Number).filter(Number.isFinite) : [];
        const heroes = members.filter((id) => id > 0 && id < 6000);
        if (!heroes.length) throw new Error('No campaign team found. Set a campaign team in the game first.');
        const pet = members.filter((id) => id >= 6000).pop();
        const team = {
            heroes,
            favor: favors?.mission && typeof favors.mission === 'object' ? favors.mission : {}
        };
        if (pet) team.pet = pet;
        return team;
    }

    async function runMission(node, team, label) {
        const { setProgress } = HWHFuncs;
        setProgress(`Starting ${label}...`, false);
        const battle = await Caller.send({ name: 'missionStart', args: { ...team, id: node.id } });
        if (!battle || battle.error) throw new Error('Mission start failed: ' + JSON.stringify(battle?.error || 'empty response'));
        const calculated = await Calc(battle);
        if (!calculated?.result || calculated.result.win == null || !calculated.progress ||
            !Number.isFinite(Number(calculated.battleTimer)) || Number(calculated.battleTimer) < 0) {
            throw new Error('Battle calculation failed. A mission may still be active in the game.');
        }
        const timer = Math.ceil(Number(calculated.battleTimer));
        for (let s = timer; s > 0; s--) {
            setProgress(`${label} — battle finishes in ${s}s...`, false);
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        setProgress(`Finishing ${label}...`, false);
        const response = await Caller.send({
            name: 'missionEnd',
            args: { id: node.id, result: calculated.result, progress: calculated.progress }
        });
        if (response?.error) throw new Error('Mission end failed: ' + JSON.stringify(response.error));
        return Boolean(calculated.result.win);
    }

    function buildHeroicNodeMap() {
        const heroNodes = {};
        const missions = Object.values(lib.data.mission || {});

        for (const m of missions) {
            if (!m.isHeroic || !m.normalMode?.waves?.length) continue;

            const foundHeroIds = new Set();

            for (const wave of m.normalMode.waves) {
                for (const enemy of wave.enemies || []) {
                    for (const dropItem of enemy.drop || []) {
                        const fragMap = dropItem?.reward?.fragmentHero;
                        if (fragMap && typeof fragMap === 'object') {
                            for (const heroIdStr of Object.keys(fragMap)) {
                                foundHeroIds.add(Number(heroIdStr));
                            }
                        }
                    }
                }
            }

            const energyCost = Number(m.normalMode?.cost?.stamina || 12);

            for (const heroId of foundHeroIds) {
                if (!heroNodes[heroId]) heroNodes[heroId] = [];
                heroNodes[heroId].push({
                    id: Number(m.id),
                    energyCost,
                    world: Number(m.world || 0)
                });
            }
        }

        for (const heroId of Object.keys(heroNodes)) {
            heroNodes[heroId].sort((a, b) => a.energyCost - b.energyCost || a.id - b.id);
        }

        return heroNodes;
    }

    async function runSoulStoneMissions(chosenIds, heroNodes, missionState, userInfo) {
        const { setProgress, popup } = HWHFuncs;
        let energy = getCurrentEnergy(userInfo);
        let totalRuns = 0;
        let currentNode = '';

        try {
            const team = await getCampaignTeam();
            for (const heroId of chosenIds) {
                const heroName = cheats?.translate?.(`LIB_HERO_NAME_${heroId}`) || `Hero #${heroId}`;
                const nodes = heroNodes[heroId] || [];

                for (const node of nodes) {
                    const state = missionState[node.id];
                    if (!state || Number(state.stars) !== 3) continue;

                    const usedTries = Number(state.triesSpent || 0);
                    const freeTriesLeft = Math.max(0, 3 - usedTries);
                    if (freeTriesLeft === 0) continue;

                    const affordableTries = Math.floor(energy / node.energyCost);
                    const runsToDo = Math.min(freeTriesLeft, affordableTries);

                    if (runsToDo <= 0) {
                        setProgress(`Stopped: Not enough energy for ${heroName} (need ${node.energyCost}, have ${energy})`, true);
                        await popup.confirm(`Out of energy! Completed ${totalRuns} heroic battles. Remaining energy: ${energy}.`);
                        return;
                    }

                    for (let i = 0; i < runsToDo; i++) {
                        if (totalRuns > 0) {
                            await countdownWait(RUN_DELAY_SECONDS, `${heroName} #${node.id} (${i + 1}/${runsToDo})`);
                        }

                        currentNode = `${heroName} #${node.id}`;
                        const won = await runMission(node, team, `${currentNode} (${i + 1}/${runsToDo})`);
                        energy -= node.energyCost;
                        if (!won) {
                            setProgress('', true);
                            await popup.confirm(`Battle lost on ${escapeHtml(currentNode)}. Farming stopped after ${totalRuns} wins. Check your campaign team and energy before retrying.`);
                            return;
                        }
                        state.triesSpent = Number(state.triesSpent || 0) + 1;
                        totalRuns += 1;
                    }
                }
            }

            setProgress('', true);
            await popup.confirm(`Soul Stone farming complete! Won ${totalRuns} heroic battles. Remaining energy: ${energy}.`);
        } catch (error) {
            console.error('[HWH Soul Farmer] Battle failed:', error);
            setProgress('', true);
            const message = error?.message || String(error);
            await popup.confirm(`Farming stopped${currentNode ? ' at ' + escapeHtml(currentNode) : ''}: ${escapeHtml(message)}. Completed ${totalRuns} wins. Check the game before retrying; a battle may still be active.`);
        }
    }

    async function openFarmerDialog() {
        const { popup } = HWHFuncs;
        const [userInfo, heroAll, missionAll] = await Promise.all([
            Caller.send('userGetInfo'),
            Caller.send('heroGetAll'),
            Caller.send('missionGetAll')
        ]);

        const currentEnergy = getCurrentEnergy(userInfo);
        const heroNodes = buildHeroicNodeMap();
        const missionState = {};
        for (const m of Object.values(missionAll || {})) {
            if (m && m.id != null) {
                missionState[Number(m.id)] = m;
            }
        }

        let selectedIds = getSavedHeroes();
        if (!selectedIds) {
            selectedIds = Object.values(heroAll)
                .filter((h) => {
                    const name = cheats?.translate?.(`LIB_HERO_NAME_${h.id}`) || '';
                    return DEFAULT_HERO_NAMES.some((n) => name.toLowerCase() === n.toLowerCase());
                })
                .map((h) => Number(h.id));
        }

        const farmableHeroes = Object.keys(heroNodes)
            .map((idStr) => Number(idStr))
            .filter((heroId) => {
                const hero = heroAll[heroId];
                if (!hero || Number(hero.star) >= 6) return false;
                return heroNodes[heroId].some((n) => Number(missionState[n.id]?.stars) === 3);
            })
            .map((heroId) => {
                const validNodes = heroNodes[heroId].filter((n) => Number(missionState[n.id]?.stars) === 3);
                const freeLeft = validNodes.reduce((sum, n) => {
                    const used = Number(missionState[n.id]?.triesSpent || 0);
                    return sum + Math.max(0, 3 - used);
                }, 0);
                return {
                    id: heroId,
                    name: cheats?.translate?.(`LIB_HERO_NAME_${heroId}`) || `Hero #${heroId}`,
                    nodes: validNodes,
                    freeLeft
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name));

        if (!farmableHeroes.length) {
            await popup.confirm('No 3-star Heroic soul stone nodes found for heroes below 6 stars.');
            return;
        }

        const html = `
            <div style="max-height: 300px; overflow-y: auto; text-align: left; padding: 6px; border: 1px solid #555;">
                ${farmableHeroes.map((h) => {
            const checked = selectedIds.includes(h.id) ? 'checked' : '';
            return `
                        <label style="display:block; margin: 4px 0; cursor: pointer;">
                            <input type="checkbox" class="hwh-sf-cb" value="${h.id}" ${checked}>
                            <strong>${escapeHtml(h.name)}</strong> — ${h.freeLeft} free battle${h.freeLeft === 1 ? '' : 's'} left (${h.nodes.length} node${h.nodes.length > 1 ? 's' : ''})
                        </label>
                    `;
        }).join('')}
            </div>
            <div style="margin-top:8px; font-size:12px;">
                Current Energy: <strong>${currentEnergy}</strong> | Free 3/3 nodes only (no emerald refreshes)<br>
                Uses your saved campaign team and HeroWarsHelper to simulate normal battles.
            </div>
        `;

        const confirmed = await popup.confirm(html, [
            { msg: 'Run Selected Nodes', result: true },
            { msg: 'Cancel', result: false }
        ]);

        if (!confirmed) return;

        const chosenIds = Array.from(document.querySelectorAll('.hwh-sf-cb:checked')).map((el) => Number(el.value));
        saveHeroes(chosenIds);

        await runSoulStoneMissions(chosenIds, heroNodes, missionState, userInfo);
    }

    async function startFarmer() {
        if (farmerRunning) {
            await HWHFuncs.popup.confirm('Soul Stone farming is already running.');
            return;
        }
        farmerRunning = true;
        try {
            await openFarmerDialog();
        } catch (error) {
            console.error('[HWH Soul Farmer] Could not start:', error);
            HWHFuncs.setProgress('', true);
            await HWHFuncs.popup.confirm('Could not start Soul Stone farming: ' + escapeHtml(error?.message || String(error)));
        } finally {
            farmerRunning = false;
        }
    }

    function injectIntoDOM() {
        const menu = document.querySelector('.scriptMenu_conteiner');
        if (!menu) return false;
        const sockets = menu.querySelectorAll('.scriptMenu_btnSocket');
        const socket = document.getElementById('hwh-azra-tools') || sockets[sockets.length - 1];
        if (!socket) return false;

        let btn = document.getElementById('hwh-soul-farm-btn');
        let row = btn && btn.parentElement;
        if (!btn) {
            row = document.createElement('div');
            row.className = 'scriptMenu_btnRow';
            btn = document.createElement('div');
            btn.id = 'hwh-soul-farm-btn';
            btn.className = 'scriptMenu_btnGap green';
            btn.title = 'Run 3/3 Heroic soul stone nodes for selected heroes';
            btn.onclick = (e) => {
                e.stopPropagation();
                startFarmer();
            };
            const plate = document.createElement('div');
            plate.className = 'scriptMenu_btnPlate green';
            plate.textContent = 'Soul Farm';
            btn.appendChild(plate);
            row.appendChild(btn);
        }
        if (row.parentElement !== socket) socket.appendChild(row);
        return true;
    }

    const bootTimer = setInterval(() => {
        const ready =
            typeof HWHFuncs !== 'undefined' &&
            typeof Caller !== 'undefined' &&
            typeof lib !== 'undefined' &&
            lib?.data?.mission;

        if (ready && injectIntoDOM()) {
            clearInterval(bootTimer);
            observer.observe(document.querySelector('.scriptMenu_conteiner'), { childList: true, subtree: true });
        }
    }, 300);

    const observer = new MutationObserver(() => {
        injectIntoDOM();
    });
})();
