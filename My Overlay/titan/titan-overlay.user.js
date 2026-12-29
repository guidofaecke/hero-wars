// ==UserScript==
// @name         HWDE Titan Stats Overlay
// @namespace    hwde-titan-overlay
// @version      0.0.5
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var titans = [], spirits = {}, teams = {}, titanDefs = {}, skinDefs = {}, viewMode = 'tsv';
    try { titanDefs = JSON.parse(localStorage.getItem('hwde_titan_defs') || '{}'); } catch (e) {}
    try { skinDefs = JSON.parse(localStorage.getItem('hwde_skin_defs') || '{}'); } catch (e) {}

    var topLimit = 0;
    try { topLimit = Number(localStorage.getItem('hwde_titan_top_n') || '0') || 0; } catch (e) {}

    var selectedTitanIds = {};
    try {
        var savedT = JSON.parse(localStorage.getItem('hwde_selected_titans') || '[]');
        if (Array.isArray(savedT)) savedT.forEach(function (id) { selectedTitanIds[id] = true; });
    } catch (e) {}

    function saveTitanPrefs() {
        try {
            localStorage.setItem('hwde_titan_top_n', String(topLimit || 0));
            var ids = Object.keys(selectedTitanIds).filter(function (k) { return selectedTitanIds[k]; }).map(Number);
            localStorage.setItem('hwde_selected_titans', JSON.stringify(ids));
        } catch (e) {}
    }

    var TITAN_INFO = {
        4000:{name:'Sigurd',el:'Water'}, 4001:{name:'Nova',el:'Water'},
        4002:{name:'Mairi',el:'Water'}, 4003:{name:'Hyperion',el:'Water'},
        4010:{name:'Moloch',el:'Fire'}, 4011:{name:'Vulcan',el:'Fire'},
        4012:{name:'Ignis',el:'Fire'}, 4013:{name:'Araji',el:'Fire'},
        4020:{name:'Angus',el:'Earth'}, 4021:{name:'Sylva',el:'Earth'},
        4022:{name:'Avalon',el:'Earth'}, 4023:{name:'Eden',el:'Earth'},
        4030:{name:'Brustar',el:'Darkness'}, 4031:{name:'Keros',el:'Darkness'},
        4032:{name:'Mort',el:'Darkness'}, 4033:{name:'Tenebris',el:'Darkness'},
        4040:{name:'Rigel',el:'Light'}, 4041:{name:'Amon',el:'Light'},
        4042:{name:'Iyari',el:'Light'}, 4043:{name:'Solaris',el:'Light'},
        4050:{name:'Tidus',el:'Water'}, 4051:{name:'Asherona',el:'Fire'},
        4052:{name:'Verdoc',el:'Earth'}, 4053:{name:'Pyro',el:'Fire'},
        4054:{name:'Lumira',el:'Light'}, 4055:{name:'Umbra',el:'Darkness'}
    };
    var SPIRIT_NAMES = {
        4001:'Water', 4002:'Fire', 4003:'Earth',
        4004:'Dark', 4005:'Light', 4006:'Distortion'
    };
    var STAT_MAP = {
        strength:'strength', agility:'agility', intelligence:'intelligence',
        health:'health', hp:'health',
        physicalAttack:'physicalAttack', physical_attack:'physicalAttack',
        magicAttack:'magicAttack', magic_attack:'magicAttack',
        armor:'armor', magicDefense:'magicDefense', magic_defense:'magicDefense',
        elementalAttack:'elementalAttack', elemental_attack:'elementalAttack',
        elementalDefense:'elementalDefense', elemental_defense:'elementalDefense'
    };

    function deepFindStat(obj, depth) {
        if (!obj || typeof obj !== 'object' || depth > 4) return '';
        var keys = Object.keys(obj);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (STAT_MAP[k]) return STAT_MAP[k];
            if ((k === 'stat' || k === 'param' || k === 'statType') && typeof obj[k] === 'string' && obj[k]) {
                return STAT_MAP[obj[k]] || obj[k];
            }
        }
        for (var j = 0; j < keys.length; j++) {
            var val = obj[keys[j]];
            if (val && typeof val === 'object') {
                var found = deepFindStat(val, depth + 1);
                if (found) return found;
            }
        }
        return '';
    }

    function extractSkinLabel(def, sId) {
        if (!def || typeof def !== 'object') return 'skin_' + sId;
        var raw = def.type || def.skinType || def.ident || def.name || def.slug || def.asset || '';
        if (!raw) {
            var keys = Object.keys(def);
            for (var i = 0; i < keys.length; i++) {
                if (typeof def[keys[i]] === 'string' && def[keys[i]].indexOf('skin_') === 0) {
                    raw = def[keys[i]];
                    break;
                }
            }
        }
        if (raw && typeof raw === 'string') {
            var cleaned = raw.replace(new RegExp('^skin_[0-9]+_?', 'i'), '').trim().toLowerCase();
            return cleaned || 'default';
        }
        return 'default';
    }

    function saveDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var foundTitan = false;
        ['titan', 'titans', 'titanLevel', 'titanStar', 'titanSpirit', 'spirit'].forEach(function (tbl) {
            if (root[tbl] && typeof root[tbl] === 'object' && Object.keys(root[tbl]).length > 2) {
                titanDefs[tbl] = root[tbl];
                foundTitan = true;
            }
        });
        if (foundTitan) {
            try { localStorage.setItem('hwde_titan_defs', JSON.stringify(titanDefs)); } catch (e) {}
        }
        var sMap = root.skin || root.titanSkin || root.skins;
        if (sMap && typeof sMap === 'object' && Object.keys(sMap).length > 50) {
            skinDefs = sMap;
            try { localStorage.setItem('hwde_skin_defs', JSON.stringify(skinDefs)); } catch (e) {}
        }
    }

    var origJsonParse = JSON.parse;
    JSON.parse = function () {
        var out = origJsonParse.apply(this, arguments);
        if (out && typeof out === 'object') {
            try { saveDefs(out); } catch (e) {}
        }
        return out;
    };

    function buildSkins(skinsObj) {
        if (!skinsObj || typeof skinsObj !== 'object' || Array.isArray(skinsObj)) return {};
        var keys = Object.keys(skinsObj);
        if (!keys.length) return {};
        var sTable = skinDefs.skin || skinDefs;
        var out = {};
        keys.forEach(function (sId) {
            var def = sTable[sId];
            var label = extractSkinLabel(def, sId);
            if (out[label]) label = label + '_' + sId;
            var hasDef = !!(def && typeof def === 'object' && Object.keys(def).length);
            var statName = hasDef ? deepFindStat(def, 0) : '';
            var status = !hasDef ? 'unknown' : (statName ? 'resolved' : 'not_applicable');
            out[label] = {
                skinId: Number(sId),
                stat: statName || null,
                statStatus: status,
                level: skinsObj[sId] || 0
            };
        });
        return out;
    }

    function buildArtifacts(arr) {
        var list = Array.isArray(arr) ? arr : (arr ? Object.values(arr) : []);
        var slot = function (i) {
            var a = list[i] || {};
            return { level: a.level || 0, stars: a.star || 0 };
        };
        return { weapon: slot(0), crown: slot(1), seal: slot(2) };
    }

    function getTitanNextLevelCost(curLvl) {
        var nextLvl = curLvl + 1;
        var lvlTbl = titanDefs.titanLevel || {};
        var entry = lvlTbl[nextLvl] || lvlTbl[String(nextLvl)] || null;
        if (!entry || typeof entry !== 'object') return null;
        return entry.cost || entry.price || {
            titanPotion: entry.potion || entry.potions || entry.exp || null,
            gold: entry.gold || null
        };
    }

    function getTitanNextStarCost(curStar) {
        if (curStar >= 6) return null;
        var nextStar = curStar + 1;
        var starTbl = titanDefs.titanStar || {};
        var entry = starTbl[nextStar] || starTbl[String(nextStar)] || null;
        if (!entry || typeof entry !== 'object') return null;
        return entry.cost || {
            soulStones: entry.soul || entry.souls || entry.stone || entry.stones || null,
            gold: entry.gold || null
        };
    }

    function resolveTitanMeta(t) {
        if (TITAN_INFO[t.id]) return TITAN_INFO[t.id];
        var tTbl = titanDefs.titan || titanDefs;
        var def = tTbl[t.id] || {};
        var el = def.element || def.clan || 'Unknown';
        return { name: 'Titan #' + t.id, el: String(el) };
    }

    function buildTitanRecord(t) {
        var meta = resolveTitanMeta(t);
        var lvl = t.level || 0;
        var stars = t.star || 0;
        return {
            id: t.id,
            titan: meta.name,
            element: meta.el,
            level: lvl,
            stars: stars,
            power: t.power || 0,
            nextLevelCost: getTitanNextLevelCost(lvl),
            nextStarCost: getTitanNextStarCost(stars),
            skins: buildSkins(t.skins),
            artifacts: buildArtifacts(t.artifacts)
        };
    }

    function formatSpirits() {
        var out = {};
        if (!spirits || typeof spirits !== 'object') return out;
        Object.keys(spirits).forEach(function (k) {
            var s = spirits[k];
            if (!s || typeof s !== 'object') return;
            var id = s.id || k;
            var label = SPIRIT_NAMES[id] || SPIRIT_NAMES[k] || ('totem_' + id);
            out[label] = { level: s.level || 0, stars: s.star || 0 };
        });
        return out;
    }

    function formatTeams(rawTeams) {
        var out = {};
        if (!rawTeams || typeof rawTeams !== 'object') return out;
        Object.keys(rawTeams).forEach(function (k) {
            var low = String(k).toLowerCase();
            if (low.indexOf('invasion') !== -1 || low.indexOf('boss') !== -1) return;
            var arr = rawTeams[k];
            if (!Array.isArray(arr) || !arr.length) return;
            var isTitanTeam = arr.some(function (id) { return id >= 4000 && id < 5000; });
            if (!isTitanTeam) return;
            out[k] = arr.map(function (id) {
                return TITAN_INFO[id] ? TITAN_INFO[id].name : id;
            });
        });
        return out;
    }

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            saveDefs(data);
            var res = (data && data.results) ? data.results : [];
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                var ident = String(item.ident || '');
                var lowIdent = ident.toLowerCase();

                if (ident === 'userGetInfo' && resp.id) {
                    window.__hwdeMyUid = String(resp.id);
                } else if (ident === 'titanGetAll') {
                    var reqUser = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (reqUser && window.__hwdeMyUid && reqUser !== window.__hwdeMyUid) continue;
                    if (resp.spirits || resp.totems || resp.titanSpirits) {
                        spirits = resp.spirits || resp.totems || resp.titanSpirits;
                    }
                    var raw = resp.titans || resp;
                    titans = Object.keys(raw).filter(function (k) {
                        var t = raw[k];
                        if (!t || typeof t !== 'object') return false;
                        var keyStr = (String(k) + ' ' + String(t.id || '') + ' ' + String(t.type || '')).toLowerCase();
                        if (keyStr.indexOf('invasion') !== -1 || keyStr.indexOf('boss') !== -1) return false;
                        return t.id >= 4000 && t.id < 4900;
                    }).map(function (k) { return raw[k]; });
                    titans.sort(function (a, b) { return (b.power || 0) - (a.power || 0); });
                    rebuildTitanChecklist();
                    render();
                } else if (lowIdent.indexOf('spirit') !== -1 || lowIdent.indexOf('totem') !== -1) {
                    var sReq = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (sReq && window.__hwdeMyUid && sReq !== window.__hwdeMyUid) continue;
                    spirits = resp.spirits || resp.totems || resp;
                    render();
                } else if (ident === 'teamGetAll') {
                    teams = resp;
                    render();
                }
            }
        } catch (e) {}
    }

    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
        this.addEventListener('load', function () { parse(this.responseText); });
        return origSend.apply(this, arguments);
    };

    function rebuildTitanChecklist() {
        var listBox = document.getElementById('hwde-titan-chklist');
        if (!listBox) return;
        var q = (document.getElementById('hwde-titan-search').value || '').trim().toLowerCase();
        listBox.innerHTML = '';
        titans.forEach(function (t) {
            var meta = resolveTitanMeta(t);
            if (q && meta.name.toLowerCase().indexOf(q) === -1 && meta.el.toLowerCase().indexOf(q) === -1 && String(t.id) !== q) return;
            var row = document.createElement('label');
            row.style.cssText = 'display:block;padding:2px 4px;cursor:pointer;white-space:nowrap;';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!selectedTitanIds[t.id];
            cb.style.marginRight = '6px';
            cb.onchange = function () {
                if (cb.checked) selectedTitanIds[t.id] = true;
                else delete selectedTitanIds[t.id];
                saveTitanPrefs();
                render();
            };
            row.appendChild(cb);
            row.appendChild(document.createTextNode(meta.name + ' (' + meta.el + ')'));
            listBox.appendChild(row);
        });
    }

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-titan-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-titan-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:115px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-titan-btn');
            btn.textContent = 'Titans (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-titan-mode');
            modeBtn.textContent = 'Mode: TSV';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var topLabel = document.createElement('span');
            topLabel.setAttribute('id', 'hwde-titan-toplbl');
            topLabel.textContent = ' Top:';
            topLabel.style.cssText = 'display:none;margin-left:6px;';

            var topInput = document.createElement('input');
            topInput.setAttribute('id', 'hwde-titan-topn');
            topInput.type = 'number';
            topInput.min = '0';
            topInput.placeholder = 'All';
            topInput.value = topLimit > 0 ? String(topLimit) : '';
            topInput.style.cssText = 'display:none;width:46px;margin-left:4px;padding:1px 4px;background:#020617;color:#f8fafc;border:1px solid #475569;';
            topInput.oninput = function () {
                var val = parseInt(topInput.value, 10);
                topLimit = (!isNaN(val) && val > 0) ? val : 0;
                saveTitanPrefs();
                render();
            };

            var pickBtn = document.createElement('button');
            pickBtn.setAttribute('id', 'hwde-titan-pick');
            pickBtn.textContent = 'Select Titans';
            pickBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var drop = document.createElement('div');
            drop.setAttribute('id', 'hwde-titan-drop');
            drop.style.cssText = 'display:none;position:absolute;bottom:320px;left:0;width:240px;background:#1e293b;border:1px solid #64748b;border-radius:6px;padding:6px;box-shadow:0 4px 16px rgba(0,0,0,0.7);';

            var search = document.createElement('input');
            search.setAttribute('id', 'hwde-titan-search');
            search.type = 'text';
            search.placeholder = 'Filter name/element...';
            search.style.cssText = 'width:100%;box-sizing:border-box;margin-bottom:4px;padding:3px 6px;background:#0f172a;color:#f8fafc;border:1px solid #475569;';
            search.oninput = rebuildTitanChecklist;

            var clearBtn = document.createElement('button');
            clearBtn.textContent = 'Clear Selection';
            clearBtn.style.cssText = 'width:100%;margin-bottom:4px;cursor:pointer;font-size:11px;';
            clearBtn.onclick = function () {
                selectedTitanIds = {};
                saveTitanPrefs();
                rebuildTitanChecklist();
                render();
            };

            var chkList = document.createElement('div');
            chkList.setAttribute('id', 'hwde-titan-chklist');
            chkList.style.cssText = 'max-height:200px;overflow-y:auto;';

            drop.appendChild(search);
            drop.appendChild(clearBtn);
            drop.appendChild(chkList);

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-titan-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:300px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';

            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                modeBtn.style.display = open ? 'inline-block' : 'none';
                topLabel.style.display = open ? 'inline' : 'none';
                topInput.style.display = open ? 'inline-block' : 'none';
                pickBtn.style.display = open ? 'inline-block' : 'none';
                if (!open) drop.style.display = 'none';
                rebuildTitanChecklist();
            };
            pickBtn.onclick = function () {
                drop.style.display = drop.style.display === 'none' ? 'block' : 'none';
                rebuildTitanChecklist();
            };
            modeBtn.onclick = function () {
                viewMode = (viewMode === 'tsv') ? 'json' : 'tsv';
                modeBtn.textContent = 'Mode: ' + viewMode.toUpperCase();
                render();
            };

            box.appendChild(btn);
            box.appendChild(modeBtn);
            box.appendChild(topLabel);
            box.appendChild(topInput);
            box.appendChild(pickBtn);
            box.appendChild(drop);
            box.appendChild(area);
            document.body.appendChild(box);
        }

        var activeKeys = Object.keys(selectedTitanIds).filter(function (k) { return selectedTitanIds[k]; });
        var filteredTitans = activeKeys.length
            ? titans.filter(function (t) { return !!selectedTitanIds[t.id]; })
            : titans;
        if (topLimit > 0) {
            filteredTitans = filteredTitans.slice(0, topLimit);
        }

        document.getElementById('hwde-titan-btn').textContent = 'Titans (' + filteredTitans.length + '/' + titans.length + ')';
        document.getElementById('hwde-titan-pick').textContent = activeKeys.length
            ? ('Titans: ' + activeKeys.length + ' selected')
            : 'Select Titans';

        var records = filteredTitans.map(buildTitanRecord);
        if (viewMode === 'json') {
            document.getElementById('hwde-titan-txt').value = JSON.stringify({
                titans: records,
                totems: formatSpirits(),
                savedTeams: formatTeams(teams)
            }, null, 2);
            return;
        }
        var lines = ['ID\tTitan\tElement\tLvl\tStars\tPower\tSkins\tArtifacts'].concat(records.map(function (r) {
            return [r.id, r.titan, r.element, r.level, r.stars, r.power, JSON.stringify(r.skins), JSON.stringify(r.artifacts)].join(TAB);
        }));
        document.getElementById('hwde-titan-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
