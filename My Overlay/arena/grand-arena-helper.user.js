// ==UserScript==
// @name         HWH Grand Arena Helper
// @namespace    HWH_GrandArenaHelper
// @version      1.0.1
// @description  Pick a Grand Arena opponent, give up their strongest team and stack your heroes against the other two
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_ID = 'hwh-grand-arena-helper-btn';
    // How sharply a power advantage turns into a win. A rule of thumb, not a measured value.
    const STEEPNESS = 10;
    let running = false;

    const isPet = (id) => Number(id) >= 6000 && Number(id) < 7000;
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const power = (units) => sum(units.map((unit) => Number(unit.power)));
    const winChance = (mine, theirs) => 1 / (1 + (theirs / mine) ** STEEPNESS);
    const bestOfThree = ([a, b, c]) => a * b + a * c + b * c - 2 * a * b * c;
    const percent = (value) => `${Math.round(value * 100)}%`;

    async function call(name, args = {}) {
        const response = await Caller.send({ name, args });
        if (!response || response.error) throw new Error(`${name} failed: ${JSON.stringify(response?.error ?? response)}`);
        return response;
    }

    function heroName(id) {
        const key = `LIB_HERO_NAME_${id}`;
        const name = typeof cheats !== 'undefined' ? cheats.translate(key) : key;
        return name && name !== key ? name : `#${id}`;
    }

    // Opponent units have no power, so average the three most similar units we do know.
    function estimateUnit(unit, samples) {
        const known = samples.filter((sample) => isPet(sample.id) === isPet(unit.id));
        if (!known.length) throw new Error('No unit data available to estimate opponent power.');
        const distance = (s) => Math.abs(s.level - unit.level) / 10 + Math.abs(s.color - unit.color) +
            Math.abs(s.star - unit.star);
        return sum(known.sort((a, b) => distance(a) - distance(b)).slice(0, 3).map((s) => Number(s.power))) /
            Math.min(3, known.length);
    }

    // A team this player used in an earlier battle against us that fits next to the visible ones.
    function guessFromHistory(userId, replays, taken) {
        for (const replay of replays) {
            if (String(replay.typeId) !== String(userId)) continue;
            for (const team of Object.values(replay.defenders ?? {})) {
                const ids = Object.values(team).map((unit) => Number(unit.id));
                if (ids.length && !ids.some((id) => taken.has(id))) {
                    ids.forEach((id) => taken.add(id));
                    return ids;
                }
            }
        }
        return null;
    }

    function readOpponent(enemy, samples, replays, petsCounted) {
        const teams = [0, 1, 2].map((index) => Object.values(enemy.heroes?.[index] ?? {}).filter((unit) => unit?.id));
        const taken = new Set(teams.flat().map((unit) => Number(unit.id)));
        const estimates = teams.map((units) => units.length
            ? sum(units.filter((u) => petsCounted || !isPet(u.id)).map((u) => estimateUnit(u, samples)))
            : null);
        const visible = estimates.filter((value) => value !== null);
        const hidden = 3 - visible.length;
        const total = Number(enemy.power);
        if (!Number.isFinite(total) || total <= 0) throw new Error('Opponent power is missing.');
        let powers;
        if (!hidden) {
            powers = estimates.map((value) => value * total / sum(visible));
        } else {
            let guess = (total - sum(visible)) / hidden;
            if (visible.length) {
                const average = sum(visible) / visible.length;
                guess = Math.min(average * 2, Math.max(average / 2, guess));
            }
            powers = estimates.map((value) => value ?? guess);
        }
        return {
            userId: enemy.userId,
            place: Number(enemy.place),
            name: enemy.user?.name ?? `#${enemy.userId}`,
            teams: teams.map((units, index) => ({
                power: powers[index],
                hidden: !units.length,
                ids: units.length ? units.map((u) => Number(u.id)) : guessFromHistory(enemy.userId, replays, taken)
            }))
        };
    }

    function combinations(list, size) {
        if (!size) return [[]];
        return list.flatMap((item, index) =>
            combinations(list.slice(index + 1), size - 1).map((rest) => [item, ...rest]));
    }

    // Give up the strongest team, then split the ten best heroes to maximise winning both other fights.
    function planAttack(opponent, heroes, pets) {
        const ranked = [...heroes].sort((a, b) => b.power - a.power);
        const rankedPets = [...pets].sort((a, b) => b.power - a.power);
        if (ranked.length < 15 || rankedPets.length < 3) throw new Error('Grand Arena needs 15 heroes and 3 pets.');
        const sacrifice = opponent.teams.reduce((best, team, i, all) => team.power > all[best].power ? i : best, 0);
        const targets = [0, 1, 2].filter((index) => index !== sacrifice);
        const main = ranked.slice(0, 10);
        let best;
        for (const first of combinations(main, 5)) {
            const second = main.filter((hero) => !first.includes(hero));
            for (const firstPet of [0, 1]) {
                const teams = [];
                teams[targets[0]] = { heroes: first, pet: rankedPets[firstPet] };
                teams[targets[1]] = { heroes: second, pet: rankedPets[1 - firstPet] };
                const score = targets.reduce((product, i) =>
                    product * winChance(power(teams[i].heroes) + Number(teams[i].pet.power), opponent.teams[i].power), 1);
                if (!best || score > best.score) best = { score, teams };
            }
        }
        best.teams[sacrifice] = { heroes: ranked.slice(-5), pet: rankedPets[rankedPets.length - 1] };
        const chances = best.teams.map((team, i) =>
            winChance(power(team.heroes) + Number(team.pet.power), opponent.teams[i].power));
        return { opponent, sacrifice, teams: best.teams, chances, chance: bestOfThree(chances) };
    }

    function attackArgs(plan, favor) {
        const teamFavor = {};
        for (const team of plan.teams) {
            const used = new Set();
            for (const hero of team.heroes) {
                const pet = favor?.[hero.id];
                if (pet && !used.has(pet)) {
                    teamFavor[hero.id] = pet;
                    used.add(pet);
                }
            }
        }
        return {
            userId: Number(plan.opponent.userId),
            heroes: plan.teams.map((team) => team.heroes.map((hero) => Number(hero.id))),
            pets: plan.teams.map((team) => Number(team.pet.id)),
            favor: teamFavor
        };
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    }

    function describe(plan, plans) {
        const thousands = (value) => `${Math.round(value / 1000)}k`;
        const names = (ids) => escapeHtml(ids.filter((id) => !isPet(id)).map(heroName).join(', '));
        const fights = plan.teams.map((team, i) => {
            const enemy = plan.opponent.teams[i];
            const theirs = enemy.ids
                ? `${names(enemy.ids)}${enemy.hidden ? ' (guess from an earlier battle)' : ''}`
                : 'hidden, heroes unknown (only strength estimated)';
            return `<b>Team ${i + 1}${i === plan.sacrifice ? ' (give up)' : ''}: ${percent(plan.chances[i])}</b><br>` +
                `You ~${thousands(power(team.heroes) + Number(team.pet.power))}: ${names(team.heroes.map((h) => h.id))}<br>` +
                `Them ~${thousands(enemy.power)}: ${theirs}`;
        });
        const others = plans.map((p) => `#${p.opponent.place} ${percent(p.chance)}`).join(', ');
        return `<b>Win chance: ~${percent(plan.chance)}</b> against ${escapeHtml(plan.opponent.name)} ` +
            `(place ${plan.opponent.place})<br>Rough estimate from power only; skills and synergy are ignored.<br><br>` +
            `${fights.join('<br><br>')}<br><br>All opponents: ${others}`;
    }

    async function run() {
        if (running) return;
        running = true;
        try {
            HWHFuncs.setProgress('Grand Arena: analysing opponents', false);
            const enemies = await call('grandFindEnemies');
            const [heroData, petData, favors, mine, history] = await Promise.all([
                call('heroGetAll'), call('pet_getAll'), call('teamGetFavor'), call('arenaGetAll'),
                call('battleGetByType', { type: 'grand', offset: 0, limit: 20 })
            ]);
            const heroes = Object.values(heroData);
            const pets = Object.values(petData);
            const replays = Object.values(history.replays ?? {});
            const own = [...heroes, ...pets];
            const samples = own.concat(replays.flatMap((replay) =>
                Object.values(replay.defenders ?? {}).flatMap((team) => Object.values(team))));

            // Find out whether the game's arena power includes pets by checking our own defence.
            const defence = Object.values(mine.grandHeroes ?? {}).flatMap((team) => Object.values(team));
            const defencePower = (withPets) => sum(defence.filter((u) => withPets || !isPet(u.id))
                .map((u) => Number(own.find((o) => Number(o.id) === Number(u.id))?.power ?? 0)));
            const petsCounted = Math.abs(defencePower(true) - mine.grandPower) <=
                Math.abs(defencePower(false) - mine.grandPower);

            const plans = Object.values(enemies)
                .map((enemy) => planAttack(readOpponent(enemy, samples, replays, petsCounted), heroes, pets))
                .sort((a, b) => b.chance - a.chance || a.opponent.place - b.opponent.place);
            if (!plans.length) throw new Error('No Grand Arena opponents returned.');
            HWHFuncs.setProgress('', true);

            const plan = plans[0];
            const attack = await HWHFuncs.popup.confirm(describe(plan, plans), [
                { msg: 'Attack with these teams', result: true },
                { msg: 'Cancel', result: false }
            ]);
            if (!attack) return;
            const result = await call('grandAttack', attackArgs(plan, favors.grand));
            console.log('[HWH Grand Arena Helper]', result);
            const won = result.win ?? result.result?.win;
            await HWHFuncs.popup.confirm(typeof won === 'boolean'
                ? (won ? 'Victory!' : 'Defeat.')
                : 'Attack sent. Check the battle log in the game for the result.');
        } catch (error) {
            console.error('[HWH Grand Arena Helper]', error);
            HWHFuncs.setProgress('', true);
            await HWHFuncs.popup.confirm(`Grand Arena Helper: ${escapeHtml(error?.message || error)}`);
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
        button.title = 'Suggest a Grand Arena opponent and lineup; attacks only after you confirm';
        button.onclick = (event) => { event.stopPropagation(); void run(); };
        const plate = document.createElement('div');
        plate.className = 'scriptMenu_btnPlate green';
        plate.textContent = 'Grand Arena Helper';
        button.appendChild(plate);
        row.appendChild(button);
        socket.appendChild(row);
    }, 300);
})();
