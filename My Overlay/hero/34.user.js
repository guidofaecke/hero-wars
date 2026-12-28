// ==UserScript==
// @name         HWDE Hero Stats Overlay
// @namespace    hwde-hero-overlay
// @version      0.0.4
// @description  Passively captures hero roster data and displays a copyable overlay
// @match        https://hero-wars.com*
// @match        https://*://*
// @match        https://hero-wars.cn*
// @match        https://*://*
// @match        https://facebook.com*
// @match        https://fbsbx.com*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';

    var MSG_TYPE = 'HWDE_HERO_OVERLAY_DATA';
    var NL = String.fromCharCode(10);
    var TAB = String.fromCharCode(9);
    var pageWin = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

    var HERO_NAMES = {
        1: 'Aurora', 2: 'Galahad', 3: 'Keira', 4: 'Astaroth', 5: 'Kai',
        6: 'Phobos', 7: 'Thea', 8: 'Daredevil', 9: 'Heidi', 10: 'Faceless',
        11: 'Chabba', 12: 'Arachne', 13: 'Orion', 14: 'Fox', 15: 'Ginger',
        16: 'Dante', 17: 'Mojo', 18: 'Judge', 19: 'Dark Star', 20: 'Artemis',
        21: 'Markus', 22: 'Peppy', 23: 'Lian', 24: 'Cleaver', 25: 'Ishmael',
        26: 'Lilith', 27: 'Luther', 28: 'Qing Mao', 29: 'Dorian', 30: 'Cornelius',
        31: 'Jet', 32: 'Helios', 33: 'Lars', 34: 'Krista', 35: 'Jhu',
        36: 'Elmir', 37: 'Ziri', 38: 'Nebula', 39: 'Karkh', 40: 'Rufus',
        41: 'Celeste', 42: 'Astrid & Lucas', 43: 'Satori', 44: 'Martha', 45: 'Jonas',
        46: 'Maya', 47: 'Jorgen', 48: 'Andvari', 49: 'Sebastian', 50: 'Corvus',
        51: 'Morrigan', 52: 'Isaac', 53: 'Yasmine', 54: 'Alvanor', 55: 'Tristan',
        56: 'Iris', 57: 'Amira', 58: 'Fafnir', 59: 'Mushy & Shroom', 60: 'Julius',
        61: 'Kayla', 62: 'Aidan', 63: 'Polaris', 64: 'Lara Croft', 65: 'Augustus',
        66: 'Folio', 67: 'Ninja Turtles', 68: 'Cascade', 69: 'Guus', 70: 'Lyria',
        71: 'Wodryn'
    };

    var COLOR_RANKS = {
        1: 'White',
        2: 'Green', 3: 'Green+1',
        4: 'Blue', 5: 'Blue+1', 6: 'Blue+2',
        7: 'Violet', 8: 'Violet+1', 9: 'Violet+2', 10: 'Violet+3',
        11: 'Orange', 12: 'Orange+1', 13: 'Orange+2', 14: 'Orange+3', 15: 'Orange+4',
        16: 'Red', 17: 'Red+1', 18: 'Red+2'
    };

    function forwardIfHeroes(text) {
        if (!text || typeof text !== 'string' || text.indexOf('heroGetAll') === -1) return;
        try {
            var data = JSON.parse(text);
            var results = (data && data.results) ? data.results : (Array.isArray(data) ? data : []);
            for (var i = 0; i < results.length; i++) {
                var item = results[i];
                if (item && item.ident === 'heroGetAll' && item.result && item.result.response) {
                    window.top.postMessage({ type: MSG_TYPE, payload: item.result.response }, '*');
                }
            }
        } catch (e) {}
    }

    if (pageWin.XMLHttpRequest && !pageWin.__hwdeXhrHooked) {
        pageWin.__hwdeXhrHooked = true;
        var origSend = pageWin.XMLHttpRequest.prototype.send;
        pageWin.XMLHttpRequest.prototype.send = function () {
            this.addEventListener('load', function () {
                try {
                    if (!this.responseType || this.responseType === 'text') {
                        forwardIfHeroes(this.responseText);
                    }
                } catch (e) {}
            });
            return origSend.apply(this, arguments);
        };
    }

    if (pageWin.fetch && !pageWin.__hwdeFetchHooked) {
        pageWin.__hwdeFetchHooked = true;
        var origFetch = pageWin.fetch;
        pageWin.fetch = function () {
            return origFetch.apply(this, arguments).then(function (res) {
                try {
                    res.clone().text().then(forwardIfHeroes).catch(function () {});
                } catch (e) {}
                return res;
            });
        };
    }

    if (window.top !== window.self) return;

    var capturedHeroes = [];
    var currentView = 'tsv';

    function formatMap(obj, prefix) {
        if (!obj || typeof obj !== 'object') return '-';
        var keys = Object.keys(obj);
        if (!keys.length) return '-';
        return keys.map(function (k) { return prefix + k + ':' + obj[k]; }).join(' ');
    }

    function formatArtifacts(obj) {
        if (!obj || typeof obj !== 'object') return '-';
        var keys = Object.keys(obj);
        if (!keys.length) return '-';
        return keys.map(function (k) {
            var a = obj[k] || {};
            var lvl = (a.level !== undefined) ? a.level : 0;
            var star = (a.star !== undefined) ? a.star : 0;
            return 'A' + k + ':L' + lvl + '/' + star + '*';
        }).join(' ');
    }

    function parseHeroResponse(rawResponse) {
        if (!rawResponse || typeof rawResponse !== 'object') return;
        var values = Object.keys(rawResponse).map(function (k) { return rawResponse[k]; });
        var list = values.map(function (h) {
            return {
                id: h.id,
                name: HERO_NAMES[h.id] || ('Hero #' + h.id),
                level: (h.level !== undefined) ? h.level : 0,
                stars: (h.star !== undefined) ? h.star : 0,
                rank: COLOR_RANKS[h.color] || ('Color ' + (h.color || '?')),
                power: (h.power !== undefined) ? h.power : 0,
                skins: formatMap(h.skins, 'S'),
                artifacts: formatArtifacts(h.artifacts),
                glyphs: formatMap(h.runes, 'G'),
                raw: h
            };
        });
        list.sort(function (a, b) { return (b.power - a.power) || (b.level - a.level); });
        capturedHeroes = list;
        updateUI();
    }

    window.addEventListener('message', function (event) {
        if (event.data && event.data.type === MSG_TYPE && event.data.payload) {
            parseHeroResponse(event.data.payload);
        }
    });

    function ensureUI() {
        if (!document.body || document.getElementById('hwde-overlay-root')) return;

        var root = document.createElement('div');
        root.id = 'hwde-overlay-root';
        root.style.cssText = 'position:fixed;top:46px;right:10px;z-index:2147483647;font-family:monospace;font-size:12px;';

        var toggleBtn = document.createElement('button');
        toggleBtn.id = 'hwde-toggle-btn';
        toggleBtn.textContent = 'Heroes (0)';
        toggleBtn.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:6px 10px;cursor:pointer;font-weight:bold;';

        var panel = document.createElement('div');
        panel.id = 'hwde-panel';
        panel.style.cssText = 'display:none;margin-top:6px;width:620px;max-width:92vw;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:10px;';

        var toolbar = document.createElement('div');
        toolbar.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap;';

        var filterInput = document.createElement('input');
        filterInput.id = 'hwde-filter';
        filterInput.type = 'text';
        filterInput.placeholder = 'Filter by hero name or ID...';
        filterInput.style.cssText = 'flex:1;min-width:160px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;padding:4px 8px;';

        var btnTsv = document.createElement('button');
        btnTsv.id = 'hwde-mode-tsv';
        btnTsv.textContent = 'Table / TSV';
        btnTsv.style.cssText = 'background:#3b82f6;color:#fff;border:none;border-radius:4px;padding:4px 8px;cursor:pointer;';

        var btnJson = document.createElement('button');
        btnJson.id = 'hwde-mode-json';
        btnJson.textContent = 'Raw JSON';
        btnJson.style.cssText = 'background:#334155;color:#e2e8f0;border:none;border-radius:4px;padding:4px 8px;cursor:pointer;';

        var btnCopy = document.createElement('button');
        btnCopy.id = 'hwde-copy-btn';
        btnCopy.textContent = 'Copy';
        btnCopy.style.cssText = 'background:#10b981;color:#052e16;font-weight:bold;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;';

        var textarea = document.createElement('textarea');
        textarea.id = 'hwde-output';
        textarea.readOnly = true;
        textarea.spellcheck = false;
        textarea.style.cssText = 'width:100%;height:340px;box-sizing:border-box;background:#020617;color:#cbd5e1;border:1px solid #334155;border-radius:4px;padding:8px;white-space:pre;overflow:auto;';

        toolbar.appendChild(filterInput);
        toolbar.appendChild(btnTsv);
        toolbar.appendChild(btnJson);
        toolbar.appendChild(btnCopy);
        panel.appendChild(toolbar);
        panel.appendChild(textarea);
        root.appendChild(toggleBtn);
        root.appendChild(panel);
        document.body.appendChild(root);

        toggleBtn.addEventListener('click', function () {
            panel.style.display = (panel.style.display === 'none') ? 'block' : 'none';
            updateUI();
        });

        filterInput.addEventListener('input', updateUI);

        btnTsv.addEventListener('click', function () {
            currentView = 'tsv';
            btnTsv.style.background = '#3b82f6';
            btnJson.style.background = '#334155';
            updateUI();
        });

        btnJson.addEventListener('click', function () {
            currentView = 'json';
            btnJson.style.background = '#3b82f6';
            btnTsv.style.background = '#334155';
            updateUI();
        });

        btnCopy.addEventListener('click', function () {
            textarea.select();
            document.execCommand('copy');
            btnCopy.textContent = 'Copied!';
            setTimeout(function () { btnCopy.textContent = 'Copy'; }, 1200);
        });

        updateUI();
    }

    function updateUI() {
        var toggleBtn = document.getElementById('hwde-toggle-btn');
        var output = document.getElementById('hwde-output');
        var filterInput = document.getElementById('hwde-filter');
        if (!toggleBtn || !output) return;
        toggleBtn.textContent = 'Heroes (' + capturedHeroes.length + ')';
        if (!capturedHeroes.length) {
            output.value = 'Waiting for heroGetAll... Close this tab and open Hero Wars in a fresh tab.';
            return;
        }
        var query = (filterInput && filterInput.value) ? filterInput.value.trim().toLowerCase() : '';
        var filtered = query ? capturedHeroes.filter(function (h) {
            return h.name.toLowerCase().indexOf(query) !== -1 || String(h.id) === query;
        }) : capturedHeroes;
        if (currentView === 'json') {
            output.value = JSON.stringify(filtered.map(function (h) { return h.raw; }), null, 2);
            return;
        }
        var header = ['ID', 'Hero', 'Lvl', 'Stars', 'Rank', 'Power', 'Skins', 'Artifacts', 'Glyphs'].join(TAB);
        var rows = filtered.map(function (h) {
            return [h.id, h.name, h.level, h.stars + '*', h.rank, h.power, h.skins, h.artifacts, h.glyphs].join(TAB);
        });
        output.value = [header].concat(rows).join(NL);
    }

    setInterval(ensureUI, 1000);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureUI);
    } else {
        ensureUI();
    }
})();