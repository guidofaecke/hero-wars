// ==UserScript==
// @name         HWDE Resource Inventory Overlay
// @namespace    hwde-res-inv-overlay
// @version      0.0.3
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var userBalances = {};
    var invBuckets = { consumable: {}, scroll: {}, gear: {}, coin: {}, soul: {} };
    var libTables = { consumable: {}, scroll: {}, gear: {}, coin: {}, soul: {}, currency: {} };
    var locStrings = {};
    var viewMode = 'json';

    try { libTables = JSON.parse(localStorage.getItem('hwde_res_lib') || JSON.stringify(libTables)); } catch (e) {}
    try { locStrings = JSON.parse(localStorage.getItem('hwde_res_loc') || '{}'); } catch (e) {}

    var NAME_PREFIX_RX = new RegExp('^(?:LIB_)?(CONSUMABLE|SCROLL|GEAR|COIN|SOUL|CURRENCY|ITEM)_(?:NAME|TITLE)_([0-9]+)$', 'i');

    function saveGameDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var foundLib = false, foundLoc = false;

        Object.keys(libTables).forEach(function (tbl) {
            if (root[tbl] && typeof root[tbl] === 'object' && Object.keys(root[tbl]).length > 2) {
                libTables[tbl] = root[tbl];
                foundLib = true;
            }
        });

        var locSources = new Array(obj, obj.i18n, obj.lang, root.i18n, root.lang);
        for (var s = 0; s < locSources.length; s++) {
            var src = locSources[s];
            if (!src || typeof src !== 'object') continue;
            Object.keys(src).forEach(function (lk) {
                if (typeof src[lk] !== 'string' || !src[lk]) return;
                if (NAME_PREFIX_RX.test(lk)) {
                    locStrings[lk.toUpperCase()] = src[lk];
                    foundLoc = true;
                }
            });
        }

        if (foundLib) {
            try { localStorage.setItem('hwde_res_lib', JSON.stringify(libTables)); } catch (e) {}
        }
        if (foundLoc) {
            try { localStorage.setItem('hwde_res_loc', JSON.stringify(locStrings)); } catch (e) {}
        }
    }

    var origJsonParse = JSON.parse;
    JSON.parse = function () {
        var out = origJsonParse.apply(this, arguments);
        if (out && typeof out === 'object') {
            try { saveGameDefs(out); } catch (e) {}
        }
        return out;
    };

    function getExactName(bucket, id) {
        var upBucket = bucket.toUpperCase();
        var keys = new Array(
            'LIB_' + upBucket + '_NAME_' + id,
            upBucket + '_NAME_' + id,
            'LIB_' + upBucket + '_TITLE_' + id,
            upBucket + '_TITLE_' + id,
            'LIB_ITEM_NAME_' + id,
            'ITEM_NAME_' + id
        );
        for (var i = 0; i < keys.length; i++) {
            if (locStrings[keys[i]]) return locStrings[keys[i]];
        }
        var def = (libTables[bucket] && libTables[bucket][id]) || {};
        if (typeof def.name === 'string' && def.name) return def.name;
        if (typeof def.ident === 'string' && def.ident) return def.ident;
        if (typeof def.iconAssetTexture === 'string' && def.iconAssetTexture) return def.iconAssetTexture;
        return bucket + '_' + id;
    }

    function classifyResource(bucket, id, name) {
        var def = (libTables[bucket] && libTables[bucket][id]) || {};
        var hint = (String(name) + ' ' + String(def.iconAssetTexture || '') + ' ' + String(def.type || '')).toLowerCase();

        if (hint.indexOf('ascen') !== -1 || hint.indexOf('wisdom') !== -1 || hint.indexOf('vibrant') !== -1 ||
            hint.indexOf('radiant') !== -1 || hint.indexOf('eternal') !== -1 || hint.indexOf('insignia') !== -1) {
            return 'ascension_excluded';
        }
        if (hint.indexOf('titan') !== -1 || hint.indexOf('elemental') !== -1 || hint.indexOf('primordial') !== -1 ||
            hint.indexOf('seal') !== -1 || hint.indexOf('crown') !== -1 || hint.indexOf('summoning_sphere') !== -1 ||
            (Number(id) >= 4000 && Number(id) < 5000)) {
            return 'titans';
        }
        if (hint.indexOf('pet') !== -1 || hint.indexOf('chaos_particle') !== -1 || hint.indexOf('evolution_booster') !== -1 ||
            hint.indexOf('patron') !== -1 || (Number(id) >= 6000 && Number(id) < 7000)) {
            return 'pets';
        }
        if (hint.indexOf('rune') !== -1 || hint.indexOf('glyph') !== -1) {
            return 'glyphs';
        }
        if (hint.indexOf('skin_stone') !== -1 || hint.indexOf('skin stone') !== -1 ||
            hint.indexOf('artifact') !== -1 || hint.indexOf('essence') !== -1 ||
            hint.indexOf('scroll') !== -1 || hint.indexOf('metal') !== -1 ||
            hint.indexOf('flawless') !== -1 || bucket === 'scroll' ||
            (bucket === 'coin' && (Number(id) === 8 || Number(id) === 9 || Number(id) === 10))) {
            return 'heroes';
        }
        return 'other';
    }

    function captureUserResources(resp) {
        if (!resp || typeof resp !== 'object') return;
        if (resp.id) window.__hwdeMyUid = String(resp.id);
        if (resp.gold !== undefined) userBalances.gold = resp.gold;
        if (resp.starMoney !== undefined) userBalances.emeralds = resp.starMoney;
        if (resp.coin && typeof resp.coin === 'object') invBuckets.coin = resp.coin;
        if (resp.coins && typeof resp.coins === 'object') invBuckets.coin = resp.coins;
        if (resp.refillable && typeof resp.refillable === 'object') {
            Object.keys(resp.refillable).forEach(function (rk) {
                var r = resp.refillable[rk];
                if (r && Number(r.id) === 1) {
                    userBalances.energy = r.amount;
                }
            });
        }
    }

    function buildReport() {
        var grouped = {
            general: userBalances,
            heroes: [],
            glyphs: [],
            pets: [],
            titans: [],
            other: []
        };

        Object.keys(invBuckets).forEach(function (bucket) {
            var map = invBuckets[bucket] || {};
            Object.keys(map).forEach(function (id) {
                var count = Number(map[id] || 0);
                if (count <= 0) return;
                var name = getExactName(bucket, id);
                var cat = classifyResource(bucket, id, name);
                if (cat === 'ascension_excluded') return;
                grouped[cat].push({
                    bucket: bucket,
                    id: Number(id),
                    name: name,
                    count: count
                });
            });
        });

        ['heroes', 'glyphs', 'pets', 'titans', 'other'].forEach(function (cat) {
            grouped[cat].sort(function (a, b) { return a.id - b.id; });
        });

        return grouped;
    }

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            saveGameDefs(data);
            var res = (data && data.results) ? data.results : [];
            var updated = false;
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                var ident = String(item.ident || '');
                var low = ident.toLowerCase();

                if (ident === 'userGetInfo') {
                    captureUserResources(resp);
                    updated = true;
                } else if (low.indexOf('inventory') !== -1 || low.indexOf('consumable') !== -1 || low.indexOf('gear') !== -1 || low.indexOf('scroll') !== -1 || low.indexOf('coin') !== -1) {
                    var reqUser = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (reqUser && window.__hwdeMyUid && reqUser !== window.__hwdeMyUid) continue;
                    Object.keys(invBuckets).forEach(function (b) {
                        if (resp[b] && typeof resp[b] === 'object') {
                            invBuckets[b] = resp[b];
                            updated = true;
                        }
                    });
                }
            }
            if (updated) render();
        } catch (e) {}
    }

    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
        this.addEventListener('load', function () { parse(this.responseText); });
        return origSend.apply(this, arguments);
    };

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-res-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-res-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:535px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-res-btn');
            btn.textContent = 'Resources';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-res-mode');
            modeBtn.textContent = 'Mode: JSON';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-res-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:320px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';

            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                modeBtn.style.display = open ? 'inline-block' : 'none';
            };
            modeBtn.onclick = function () {
                viewMode = (viewMode === 'json') ? 'tsv' : 'json';
                modeBtn.textContent = 'Mode: ' + viewMode.toUpperCase();
                render();
            };

            box.appendChild(btn);
            box.appendChild(modeBtn);
            box.appendChild(area);
            document.body.appendChild(box);
        }

        var report = buildReport();
        var totalRows = report.heroes.length + report.glyphs.length + report.pets.length + report.titans.length + report.other.length;
        document.getElementById('hwde-res-btn').textContent = 'Resources (' + totalRows + ')';

        if (viewMode === 'json') {
            document.getElementById('hwde-res-txt').value = JSON.stringify(report, null, 2);
            return;
        }

        var lines = ['Category\tBucket\tID\tName\tCount'];
        Object.keys(report.general).forEach(function (gk) {
            lines.push(['general', 'user', '-', gk, JSON.stringify(report.general[gk])].join(TAB));
        });
        ['heroes', 'glyphs', 'pets', 'titans', 'other'].forEach(function (cat) {
            report[cat].forEach(function (r) {
                lines.push([cat, r.bucket, r.id, r.name, r.count].join(TAB));
            });
        });
        document.getElementById('hwde-res-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
