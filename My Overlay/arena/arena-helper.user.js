// ==UserScript==
// @name         HWH Arena Helper
// @namespace    HWH_ArenaHelper
// @version      1.0.1
// @description  Show the estimated win chance against each Arena opponent and optionally attack the best one
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_ID = 'hwh-arena-helper-btn';
    // How sharply a power advantage turns into a win. A rule of thumb, not a measured value.
    const STEEPNESS = 10;
    let running = false;

    const isPet = (id) => Number(id) >= 6000 && Number(id) < 7000;
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const winChance = (mine, theirs) => 1 / (1 + (theirs / mine) ** STEEPNESS);
    const percent = (value) => `${Math.round(value * 100)}%`;
    const thousands = (value) => `${Math.round(value / 1000)}k`;

    async function call(name, args = {}) {
        const response = await Caller.send({ name, args });
        if (!response || response.error) throw new Error(`${name} failed: ${JSON.stringify(response?.error ?? response)}`);
        return response;
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    function heroName(id) {
        const key = `LIB_HERO_NAME_${id}`;
        const name = typeof cheats !== 'undefined' ? cheats.translate(key) : key;
        return name && name !== key ? name : `#${id}`;
    }

    const names = (units) => escapeHtml(units.filter((u) => u?.id && !isPet(u.id)).map((u) => heroName(u.id)).join(', '));

    function strongestTeam(heroData, petData) {
        const byPower = (a, b) => b.power - a.power;
        const heroes = Object.values(heroData).sort(byPower).slice(0, 5);
        const pet = Object.values(petData).sort(byPower)[0];
        if (heroes.length < 5) throw new Error('Arena needs 5 heroes.');
        return { heroes, pet };
    }

    // Find out whether the game's arena power includes the pet by checking our own defence.
    function petCounted(mine, own) {
        const defence = Object.values(mine.arenaHeroes ?? {});
        const total = (withPet) => sum(defence.filter((u) => withPet || !isPet(u.id))
            .map((u) => Number(own.find((o) => Number(o.id) === Number(u.id))?.power ?? 0)));
        return Math.abs(total(true) - mine.arenaPower) <= Math.abs(total(false) - mine.arenaPower);
    }

    function rate(enemies, myPower) {
        return Object.values(enemies).map((enemy) => {
            const power = Number(enemy.power);
            if (!Number.isFinite(power) || power <= 0) throw new Error('Opponent power is missing.');
            return { enemy, power, chance: winChance(myPower, power) };
        }).sort((a, b) => b.chance - a.chance || Number(a.enemy.place) - Number(b.enemy.place));
    }

    function describe(team, myPower, ratings) {
        const rows = ratings.map(({ enemy, power, chance }) =>
            `<b>${percent(chance)}</b> - place ${Number(enemy.place)} ` +
            `${escapeHtml(enemy.user?.name ?? `#${enemy.userId}`)} (~${thousands(power)})<br>` +
            `${names(Object.values(enemy.heroes ?? {})) || 'team hidden'}`);
        return `Your strongest team (~${thousands(myPower)}): ${names(team.heroes)}<br>` +
            `Rough estimate from power only; skills and synergy are ignored.<br><br>${rows.join('<br><br>')}`;
    }

    function attackArgs(enemy, team, favors) {
        const favor = {};
        const used = new Set();
        for (const hero of team.heroes) {
            const pet = favors?.[hero.id];
            if (pet && !used.has(pet)) {
                favor[hero.id] = pet;
                used.add(pet);
            }
        }
        const args = { userId: Number(enemy.userId), heroes: team.heroes.map((h) => Number(h.id)), favor };
        if (team.pet) args.pet = Number(team.pet.id);
        return args;
    }

    async function run() {
        if (running) return;
        running = true;
        try {
            HWHFuncs.setProgress('Arena: analysing opponents', false);
            const enemies = await call('arenaFindEnemies');
            const [heroData, petData, favors, mine] = await Promise.all([
                call('heroGetAll'), call('pet_getAll'), call('teamGetFavor'), call('arenaGetAll')
            ]);
            const team = strongestTeam(heroData, petData);
            const counted = petCounted(mine, [...Object.values(heroData), ...Object.values(petData)]);
            const myPower = sum(team.heroes.map((h) => Number(h.power))) +
                (counted ? Number(team.pet?.power ?? 0) : 0);
            const ratings = rate(enemies, myPower);
            if (!ratings.length) throw new Error('No Arena opponents returned.');
            HWHFuncs.setProgress('', true);

            const best = ratings[0];
            const attack = await HWHFuncs.popup.confirm(describe(team, myPower, ratings), [
                { msg: `Attack place ${Number(best.enemy.place)}`, result: true },
                { msg: 'Close', result: false }
            ]);
            if (!attack) return;
            const result = await call('arenaAttack', attackArgs(best.enemy, team, favors.arena));
            console.log('[HWH Arena Helper]', result);
            const won = result.win ?? result.result?.win;
            await HWHFuncs.popup.confirm(typeof won === 'boolean'
                ? (won ? 'Victory!' : 'Defeat.')
                : 'Attack sent. Check the battle log in the game for the result.');
        } catch (error) {
            console.error('[HWH Arena Helper]', error);
            HWHFuncs.setProgress('', true);
            await HWHFuncs.popup.confirm(`Arena Helper: ${escapeHtml(error?.message || error)}`);
        } finally {
            running = false;
        }
    }

    const timer = setInterval(() => {
        if (typeof Caller === 'undefined' || typeof HWHFuncs === 'undefined') return;
        const sockets = document.querySelectorAll('.scriptMenu_conteiner .scriptMenu_btnSocket');
        const socket = document.getElementById('hwh-azra-tools') || sockets[sockets.length - 1];
        if (!socket) return;
        clearInterval(timer);
        const row = document.createElement('div');
        row.className = 'scriptMenu_btnRow';
        const button = document.createElement('div');
        button.id = BUTTON_ID;
        button.className = 'scriptMenu_btnGap green';
        button.title = 'Show Arena win chances; attacks only after you confirm';
        button.onclick = (event) => { event.stopPropagation(); void run(); };
        const plate = document.createElement('div');
        plate.className = 'scriptMenu_btnPlate green';
        plate.textContent = 'Arena Helper';
        button.appendChild(plate);
        row.appendChild(button);
        socket.appendChild(row);
    }, 300);
})();
