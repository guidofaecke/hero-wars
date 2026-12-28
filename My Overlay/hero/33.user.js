// ==UserScript==
// @name         HWDE Hero Stats Overlay
// @namespace    hwde-hero-overlay
// @version      0.0.1
// @description  Passively captures hero roster data and displays a copyable overlay
// @match        https://www://*
// @match        https://*://*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Common Hero ID -> Name lookup (unknown/new IDs fall back to "Hero #<id>")
    const HERO_NAMES = {
        1: 'Aurora', 2: 'Galahad', 3: 'Keira', 4: 'Astaroth', 5: 'Kai',
        6: 'Phobos', 7: 'Thea', 8: 'Daredevil', 9: 'Heidi', 10: 'Faceless',
        11: 'Chabba', 12: 'Arachne', 13: 'Orion', 14: 'Fox', 15: 'Ginger',
        16: 'Dante', 17: 'Mojo', 18: 'Judge', 19: 'Dark Star', 20: 'Artemis',
        21: 'Markus', 22: 'Peppy', 23: 'Lian', 24: 'Cleaver', 25: 'Ishmael',
        26: 'Lilith', 27: 'Luther', 28: 'Qing Mao', 29: 'Dorian', 30: 'Cornelius',
        31: 'Jet', 32: 'Helios', 33: 'Lars', 34: 'Krista', 35: 'Jhu',
        36: 'Elmir', 37: 'Ziri', 38: 'Nebula', 39: 'K\'arkh', 40: 'Rufus',
        41: 'Celeste', 42: 'Astrid & Lucas', 43: 'Satori', 44: 'Martha', 45: 'Jonas',
        46: 'Maya', 47: 'Jorgen', 48: 'Andvari', 49: 'Sebastian', 50: 'Corvus',
        51: 'Morrigan', 52: 'Isaac', 53: 'Yasmine', 54: 'Alvanor', 55: 'Tristan',
        56: 'Iris', 57: 'Amira', 58: 'Fafnir', 59: 'Mushy & Shroom', 60: 'Julius',
        61: 'Kayla', 62: 'Aidan', 63: 'Polaris', 64: 'Lara Croft', 65: 'Augustus',
        66: 'Folio', 67: 'Ninja Turtles', 68: 'Cascade', 69: 'Guus', 70: 'Lyria',
        71: 'Wodryn'
    };

    const COLOR_RANKS = {
        1: 'White',
        2: 'Green', 3: 'Green+1',
        4: 'Blue', 5: 'Blue+1', 6: 'Blue+2',
        7: 'Violet', 8: 'Violet+1', 9: 'Violet+2', 10: 'Violet+3',
        11: 'Orange', 12: 'Orange+1', 13: 'Orange+2', 14: 'Orange+3', 15: 'Orange+4',
        16: 'Red', 17: 'Red+1', 18: 'Red+2'
    };

    let capturedHeroes = [];
    let currentView = 'tsv'; // 'tsv' | 'json'

    function parseHeroResponse(rawResponse) {
        if (!rawResponse || typeof rawResponse !== 'object') return;
        const list = Object.values(rawResponse).map((h) => {
            const skins = h.skins
                ? Object.entries(h.skins).map(([k, v]) => `S${k}:${v}`).join(' ')
                : '-';
            const artifacts = h.artifacts
                ? Object.entries(h.artifacts)
                    .map(([k, v]) => `A${k}:L${v.level ?? 0}/${v.star ?? 0}*`)
                    .join(' ')
                : '-';
            const glyphs = h.runes
                ? Object.entries(h.runes).map(([k, v]) => `G${k}:${v}`).join(' ')
                : '-';

            return {
                id: h.id,
                name: HERO_NAMES[h.id] || `Hero #${h.id}`,
                level: h.level ?? 0,
                stars: h.star ?? 0,
                rank: COLOR_RANKS[h.color] || `Color ${h.color ?? '?'}`,
                power: h.power ?? 0,
                skins,
                artifacts,
                glyphs,
                raw: h
            };
        });

        list.sort((a, b) => b.power - a.power || b.level - a.level);
        capturedHeroes = list;
        updateUI();
    }

    function inspectPayload(text) {
        if (!text || !text.includes('heroGetAll')) return;
        try {
            const data = JSON.parse(text);
            const results = data?.results || (Array.isArray(data) ? data : []);
            for (const item of results) {
                if (item?.ident === 'heroGetAll' && item?.result?.response) {
                    parseHeroResponse(item.result.response);
                }
            }
        } catch (_) {
            // Ignore non-JSON or partial responses
        }
    }

    // 1. Passive XHR hook
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (...args) {
        this.addEventListener('load', function () {
            if (!this.responseType || this.responseType === 'text') {
                inspectPayload(this.responseText);
            }
        });
        return origSend.apply(this, args);
    };

    // 2. Passive Fetch hook
    const origFetch = window.fetch;
    window.fetch = async function (...args) {
        const res = await origFetch.apply(this, args);
        try {
            res.clone().text().then(inspectPayload).catch(() => {});
        } catch (_) {}
        return res;
    };

    // 3. Build Overlay UI once DOM is ready
    function initUI() {
        if (document.getElementById('hwde-overlay-root')) return;

        const root = document.createElement('div');
        root.id = 'hwde-overlay-root';
        root.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;font-family:monospace,sans-serif;font-size:12px;';

        const toggleBtn = document.createElement('button');
        toggleBtn.id = 'hwde-toggle-btn';
        toggleBtn.textContent = '📊 Heroes (0)';
        toggleBtn.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:6px 10px;cursor:pointer;font-weight:bold;box-shadow:0 2px 8px rgba(0,0,0,0.5);';

        const panel = document.createElement('div');
        panel.id = 'hwde-panel';
        panel.style.cssText = 'display:none;margin-top:6px;width:620px;max-width:92vw;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,0.75);';

        panel.innerHTML = `
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap;">
                <input id="hwde-filter" type="text" placeholder="Filter by hero name or ID..."
                    style="flex:1;min-width:160px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;padding:4px 8px;outline:none;">
                <button id="hwde-mode-tsv" style="background:#3b82f6;color:#fff;border:none;border-radius:4px;padding:4px 8px;cursor:pointer;">Table / TSV</button>
                <button id="hwde-mode-json" style="background:#334155;color:#e2e8f0;border:none;border-radius:4px;padding:4px 8px;cursor:pointer;">Raw JSON</button>
                <button id="hwde-copy-btn" style="background:#10b981;color:#052e16;font-weight:bold;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;">Copy</button>
            </div>
            <textarea id="hwde-output" readonly spellcheck="false"
                style="width:100%;height:340px;box-sizing:border-box;background:#020617;color:#cbd5e1;border:1px solid #334155;border-radius:4px;padding:8px;resize:vertical;white-space:pre;overflow:auto;user-select:text;"></textarea>
        `;

        root.appendChild(toggleBtn);
        root.appendChild(panel);
        document.body.appendChild(root);

        toggleBtn.addEventListener('click', () => {
            panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
            updateUI();
        });

        document.getElementById('hwde-filter').addEventListener('input', updateUI);

        document.getElementById('hwde-mode-tsv').addEventListener('click', () => {
            currentView = 'tsv';
            document.getElementById('hwde-mode-tsv').style.background = '#3b82f6';
            document.getElementById('hwde-mode-json').style.background = '#334155';
            updateUI();
        });

        document.getElementById('hwde-mode-json').addEventListener('click', () => {
            currentView = 'json';
            document.getElementById('hwde-mode-json').style.background = '#3b82f6';
            document.getElementById('hwde-mode-tsv').style.background = '#334155';
            updateUI();
        });

        document.getElementById('hwde-copy-btn').addEventListener('click', () => {
            const textarea = document.getElementById('hwde-output');
            const copyBtn = document.getElementById('hwde-copy-btn');
            textarea.select();
            try {
                navigator.clipboard?.writeText(textarea.value);
            } catch (_) {}
            document.execCommand('copy');
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
        });

        updateUI();
    }

    function updateUI() {
        const toggleBtn = document.getElementById('hwde-toggle-btn');
        const output = document.getElementById('hwde-output');
        const filterInput = document.getElementById('hwde-filter');
        if (!toggleBtn || !output) return;

        toggleBtn.textContent = `📊 Heroes (${capturedHeroes.length})`;

        if (!capturedHeroes.length) {
            output.value = 'Waiting for game roster payload (heroGetAll)...\nIf the game was already open before enabling this script, refresh the page.';
            return;
        }

        const query = (filterInput?.value || '').trim().toLowerCase();
        const filtered = query
            ? capturedHeroes.filter((h) => h.name.toLowerCase().includes(query) || String(h.id) === query)
            : capturedHeroes;

        if (currentView === 'json') {
            output.value = JSON.stringify(filtered.map((h) => h.raw), null, 2);
            return;
        }

        const header = ['ID', 'Hero', 'Lvl', 'Stars', 'Rank', 'Power', 'Skins', 'Artifacts', 'Glyphs'].join('\t');
        const rows = filtered.map((h) =>
            [h.id, h.name, h.level, `${h.stars}*`, h.rank, h.power, h.skins, h.artifacts, h.glyphs].join('\t')
        );
        output.value = [header, ...rows].join('\n');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUI);
    } else {
        initUI();
    }
})();
