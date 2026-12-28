// ==UserScript==
// @name         HWDE Ascension Inventory Overlay
// @namespace    hwde-asc-inv-overlay
// @version      0.0.1
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var invState = { consumable: {}, ascensionGear: {}, gear: {}, scroll: {} };
    var libDefs = { consumable: {}, ascensionGear: {}, gear: {}, box: {}, drop: {} };
    var localeMap = {};
    var viewMode = 'json';

    try { libDefs = JSON.parse(localStorage.getItem('hwde_inv_lib') || JSON.stringify(libDefs)); } catch (e) {}
    try { localeMap = JSON.parse(localStorage.getItem('hwde_inv_loc') || '{}'); } catch (e) {}

    var KNOWN_CRYSTALS = {
        159: 'Wisdom Crystal',
        160: 'Vibrant Crystal',
        161: 'Radiant Crystal',
        162: 'Eternal Crystal',
        163: 'Valor Insignia',
        164: 'Greater Valor Insignia',
        165: 'Courage Insignia',
        166: 'Greater Courage Insignia'
    };

    function isAscensionRelatedKey(str) {
        var low = String(str || '').toLowerCase();
        return low.indexOf('ascen') !== -1 || low.indexOf('crystal') !== -1 ||
               low.indexOf('insignia') !== -1 || low.indexOf('wisdom') !== -1 ||
               low.indexOf('vibrant') !== -1 || low.indexOf('radiant') !== -1 ||
               low.indexOf('eternal') !== -1;
    }

    function saveLibAndLocale(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var foundLib = false, foundLoc = false;

        ['consumable', 'ascensionGear', 'gear', 'box', 'drop'].forEach(function (tbl) {
            if (root[tbl] && typeof root[tbl] === 'object' && Object.keys(root[tbl]).length > 5) {
                libDefs[tbl] = root[tbl];
                foundLib = true;
            }
        });

        var locSources = new Array(obj, obj.i18n, obj.lang, root.i18n, root.lang);
        for (var s = 0; s < locSources.length; s++) {
            var src = locSources[s];
            if (!src || typeof src !== 'object') continue;
            Object.keys(src).forEach(function (lk) {
                if (typeof src[lk] !== 'string') return;
                if (isAscensionRelatedKey(lk) || isAscensionRelatedKey(src[lk])) {
                    localeMap[lk] = src[lk];
                    foundLoc = true;
                }
            });
        }

        if (foundLib) {
            try { localStorage.setItem('hwde_inv_lib', JSON.stringify(libDefs)); } catch (e) {}
        }
        if (foundLoc) {
            try { localStorage.setItem('hwde_inv_loc', JSON.stringify(localeMap)); } catch (e) {}
        }
    }

    var origJsonParse = JSON.parse;
    JSON.parse = function () {
        var out = origJsonParse.apply(this, arguments);
        if (out && typeof out === 'object') {
            try { saveLibAndLocale(out); } catch (e) {}
        }
        return out;
    };

    function resolveItemName(category, id) {
        var numId = Number(id);
        if (category === 'consumable' && KNOWN_CRYSTALS[numId]) return KNOWN_CRYSTALS[numId];
        var def = (libDefs[category] && libDefs[category][id]) || {};
        if (typeof def.name === 'string' && def.name) return def.name;
        var prefix = category === 'ascensionGear' ? 'ASCENSION_GEAR' : category.toUpperCase();
        var candidates = new Array(
            'LIB_' + prefix + '_NAME_' + id,
            prefix + '_NAME_' + id,
            'LIB_ITEM_NAME_' + id,
            'ITEM_NAME_' + id
        );
        for (var i = 0; i < candidates.length; i++) {
            if (localeMap[candidates[i]]) return localeMap[candidates[i]];
        }
        if (typeof def.iconAssetTexture === 'string' && def.iconAssetTexture) {
            return def.iconAssetTexture;
        }
        return category + '_' + id;
    }

    function isAscensionConsumable(id, def) {
        var numId = Number(id);
        if (KNOWN_CRYSTALS[numId]) return true;
        if (!def || typeof def !== 'object') return false;
        var blob = JSON.stringify(def).toLowerCase();
        return isAscensionRelatedKey(blob) || isAscensionRelatedKey(resolveItemName('consumable', id));
    }

    function inspectChestDrops(id, def) {
        if (!def || typeof def !== 'object') return null;
        var rawDrop = def.drop || def.drops || def.reward || def.rewards || def.content || def.items || null;
        if (!rawDrop && libDefs.box && libDefs.box[id]) rawDrop = libDefs.box[id];
        if (!rawDrop && libDefs.drop && libDefs.drop[id]) rawDrop = libDefs.drop[id];
        if (!rawDrop || typeof rawDrop !== 'object') return null;

        var blob = JSON.stringify(rawDrop).toLowerCase();
        var name = resolveItemName('consumable', id);
        if (!isAscensionRelatedKey(name) && !isAscensionRelatedKey(blob)) return null;

        var resolved = {};
        ['consumable', 'ascensionGear', 'gear'].forEach(function (cat) {
            if (rawDrop[cat] && typeof rawDrop[cat] === 'object') {
                resolved[cat] = {};
                Object.keys(rawDrop[cat]).forEach(function (itemId) {
                    var label = resolveItemName(cat, itemId);
                    resolved[cat][label] = rawDrop[cat][itemId];
                });
            }
        });
        return Object.keys(resolved).length ? resolved : rawDrop;
    }

    function buildInventoryReport() {
        var crystalsAndInsignias = [];
        var ascensionGearList = [];
        var unopenedChests = [];

        Object.keys(invState.consumable || {}).forEach(function (id) {
            var count = Number(invState.consumable[id] || 0);
            var def = (libDefs.consumable && libDefs.consumable[id]) || {};
            var chestContents = inspectChestDrops(id, def);
            if (chestContents) {
                unopenedChests.push({
                    id: Number(id),
                    chest: resolveItemName('consumable', id),
                    count: count,
                    possibleContents: chestContents
                });
            } else if (isAscensionConsumable(id, def)) {
                crystalsAndInsignias.push({
                    id: Number(id),
                    name: resolveItemName('consumable', id),
                    count: count
                });
            }
        });

        var gearSource = Object.keys(invState.ascensionGear || {}).length
            ? invState.ascensionGear
            : (invState.gear || {});
        var gearCat = Object.keys(invState.ascensionGear || {}).length ? 'ascensionGear' : 'gear';

        Object.keys(gearSource).forEach(function (id) {
            var count = Number(gearSource[id] || 0);
            var def = (libDefs[gearCat] && libDefs[gearCat][id]) || {};
            if (gearCat === 'ascensionGear' || isAscensionRelatedKey(JSON.stringify(def)) || isAscensionRelatedKey(resolveItemName(gearCat, id))) {
                ascensionGearList.push({
                    id: Number(id),
                    name: resolveItemName(gearCat, id),
                    count: count
                });
            }
        });

        crystalsAndInsignias.sort(function (a, b) { return a.id - b.id; });
        ascensionGearList.sort(function (a, b) { return a.id - b.id; });
        unopenedChests.sort(function (a, b) { return b.count - a.count; });

        return {
            crystalsAndInsignias: crystalsAndInsignias,
            ascensionGear: ascensionGearList,
            unopenedAscensionChests: unopenedChests
        };
    }

    function mergeInventoryPayload(resp) {
        if (!resp || typeof resp !== 'object') return false;
        var updated = false;
        ['consumable', 'ascensionGear', 'gear', 'scroll'].forEach(function (cat) {
            if (resp[cat] && typeof resp[cat] === 'object') {
                invState[cat] = resp[cat];
                updated = true;
            }
        });
        return updated;
    }

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            saveLibAndLocale(data);
            var res = (data && data.results) ? data.results : [];
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                var ident = String(item.ident || '');
                var low = ident.toLowerCase();

                if (ident === 'userGetInfo' && resp.id) {
                    window.__hwdeMyUid = String(resp.id);
                } else if (low.indexOf('inventory') !== -1 || low.indexOf('consumable') !== -1 || low.indexOf('gear') !== -1) {
                    var reqUser = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (reqUser && window.__hwdeMyUid && reqUser !== window.__hwdeMyUid) continue;
                    if (mergeInventoryPayload(resp)) {
                        render();
                    }
                }
            }
        } catch (e) {}
    }

    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
        this.addEventListener('load', function () { parse(this.responseText); });
        return origSend.apply(this, arguments);
    };

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-inv-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-inv-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:435px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-inv-btn');
            btn.textContent = 'Asc Inv';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-inv-mode');
            modeBtn.textContent = 'Mode: JSON';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-inv-txt');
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

        var report = buildInventoryReport();
        var totalItems = report.crystalsAndInsignias.length + report.ascensionGear.length + report.unopenedAscensionChests.length;
        document.getElementById('hwde-inv-btn').textContent = 'Asc Inv (' + totalItems + ')';

        if (viewMode === 'json') {
            document.getElementById('hwde-inv-txt').value = JSON.stringify(report, null, 2);
            return;
        }

        var lines = ['Category\tID\tName\tCount\tDetails'];
        report.crystalsAndInsignias.forEach(function (c) {
            lines.push(['Crystal/Insignia', c.id, c.name, c.count, '-'].join(TAB));
        });
        report.ascensionGear.forEach(function (g) {
            lines.push(['AscensionGear', g.id, g.name, g.count, '-'].join(TAB));
        });
        report.unopenedAscensionChests.forEach(function (b) {
            lines.push(['Chest', b.id, b.chest, b.count, JSON.stringify(b.possibleContents)].join(TAB));
        });
        document.getElementById('hwde-inv-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
