// ==UserScript==
// @name         HWDE Ascension Stats Overlay
// @namespace    hwde-ascension-overlay
// @version      0.1.0
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var ascHeroes = [], viewMode = 'json';
    var ascLibTables = {}, ascLocale = {};
    try { ascLibTables = JSON.parse(localStorage.getItem('hwde_asc_lib2') || '{}'); } catch (e) {}
    try { ascLocale = JSON.parse(localStorage.getItem('hwde_asc_locale2') || '{}'); } catch (e) {}

    var NAMES = {
        1:'Aurora',2:'Galahad',3:'Keira',4:'Astaroth',5:'Kai',6:'Phobos',7:'Thea',
        8:'Daredevil',9:'Heidi',10:'Faceless',11:'Chabba',12:'Arachne',13:'Orion',
        14:'Fox',15:'Ginger',16:'Dante',17:'Mojo',18:'Judge',19:'Dark Star',
        20:'Artemis',21:'Markus',22:'Peppy',23:'Lian',24:'Cleaver',25:'Ishmael',
        26:'Lilith',27:'Luther',28:'Qing Mao',29:'Dorian',30:'Cornelius',31:'Jet',
        32:'Helios',33:'Lars',34:'Krista',35:'Jhu',36:'Elmir',37:'Ziri',38:'Nebula',
        39:'Karkh',40:'Rufus',41:'Celeste',42:'Astrid',43:'Satori',44:'Martha',
        45:'Jonas',46:'Maya',47:'Jorgen',48:'Andvari',49:'Sebastian',50:'Corvus',
        51:'Morrigan',52:'Isaac',53:'Yasmine',54:'Alvanor',55:'Tristan',56:'Iris',
        57:'Amira',58:'Fafnir',59:'Mushy',60:'Julius',61:'Kayla',62:'Aidan',
        63:'Polaris',64:'Lara Croft',65:'Augustus',66:'Folio',67:'Turtles',
        68:'Cascade',69:'Guus',70:'Lyria',71:'Wodryn',72:'Byrna',73:'Adam'
    };

    var TARGET_TABLES = { heroAscension:1, roleAscension:1, ascensionSeason:1 };

    function saveAscDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var foundLib = false, foundLoc = false;

        Object.keys(TARGET_TABLES).forEach(function (tKey) {
            if (root[tKey] && typeof root[tKey] === 'object') {
                ascLibTables[tKey] = root[tKey];
                foundLib = true;
            }
        });

        var locSources = new Array(obj, obj.i18n, obj.lang, root.i18n, root.lang);
        for (var s = 0; s < locSources.length; s++) {
            var src = locSources[s];
            if (!src || typeof src !== 'object') continue;
            Object.keys(src).forEach(function (lk) {
                if (typeof src[lk] !== 'string') return;
                var up = lk.toUpperCase();
                if (up.indexOf('ROLE_ASCENSION') !== -1 || up.indexOf('HERO_ASCENSION') !== -1 || up.indexOf('PERK') !== -1) {
                    ascLocale[lk] = src[lk];
                    foundLoc = true;
                }
            });
        }

        if (foundLib) {
            try { localStorage.setItem('hwde_asc_lib2', JSON.stringify(ascLibTables)); } catch (e) {}
        }
        if (foundLoc) {
            try { localStorage.setItem('hwde_asc_locale2', JSON.stringify(ascLocale)); } catch (e) {}
        }
    }

    var origJsonParse = JSON.parse;
    JSON.parse = function () {
        var out = origJsonParse.apply(this, arguments);
        if (out && typeof out === 'object') {
            try { saveAscDefs(out); } catch (e) {}
        }
        return out;
    };

    function findRoleLocale(perkId) {
        var name = null, desc = null;
        var suffix = '_' + perkId;
        Object.keys(ascLocale).forEach(function (k) {
            if (k.slice(-suffix.length) !== suffix) return;
            var up = k.toUpperCase();
            if (up.indexOf('DESC') !== -1 || up.indexOf('TEXT') !== -1) desc = ascLocale[k];
            else if (!name) name = ascLocale[k];
        });
        return { name: name, description: desc };
    }

    function joinRolePerk(perkId) {
        var roleTable = ascLibTables.roleAscension || {};
        var def = roleTable[perkId] || null;
        var loc = findRoleLocale(perkId);
        var effect = null;
        if (def && typeof def === 'object') {
            effect = def.statBonus || def.stats || def.bonus || def.effect || def.param || def.stat || null;
        }
        return {
            id: perkId,
            name: (def && typeof def.name === 'string') ? def.name : loc.name,
            description: loc.description,
            effect: effect,
            rawDef: def
        };
    }

    var heroDefs = {};
    try { heroDefs = JSON.parse(localStorage.getItem('hwde_hero_defs') || '{}'); } catch (e) {}

    var selectedIds = {};
    try {
        var savedSel = JSON.parse(localStorage.getItem('hwde_selected_heroes') || '[]');
        if (Array.isArray(savedSel)) savedSel.forEach(function (id) { selectedIds[id] = true; });
    } catch (e) {}

    function saveSelection() {
        try {
            var ids = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; }).map(Number);
            localStorage.setItem('hwde_selected_heroes', JSON.stringify(ids));
        } catch (e) {}
    }

    var KNOWN_STATS = {
        strength:1, agility:1, intelligence:1, hp:1, health:1,
        physicalAttack:1, magicPower:1, magicAttack:1,
        armor:1, magicResist:1, magicDefense:1,
        armorPenetration:1, magicPenetration:1, crit:1, critHitChance:1,
        dodge:1, vampirism:1
    };

    var CRYSTAL_NAMES = {
        159: 'wisdomCrystal',
        160: 'vibrantCrystal',
        161: 'radiantCrystal',
        162: 'eternalCrystal'
    };

    function formatRolePerk(perkId) {
        var roleTable = ascLibTables.roleAscension || {};
        var def = roleTable[perkId] || null;
        var slug = null;
        if (def && typeof def === 'object') {
            var rawTex = def.iconAssetTexture || def.imgAssetTexture || '';
            if (rawTex) {
                slug = rawTex.replace(new RegExp('^(icon_rank_nod_|img_|icon_)', 'i'), '').toLowerCase();
            }
        }
        return { id: perkId, tree: slug || null };
    }

    function extractNodeCost(nDef) {
        if (!nDef || typeof nDef !== 'object' || !nDef.cost || typeof nDef.cost !== 'object') return null;
        var c = nDef.cost;
        var out = {};
        if (typeof c.gold === 'number' && c.gold > 0) out.gold = c.gold;
        if (c.consumable && typeof c.consumable === 'object') {
            var crystals = {};
            Object.keys(c.consumable).forEach(function (cid) {
                var label = CRYSTAL_NAMES[cid] || ('crystal_' + cid);
                crystals[label] = c.consumable[cid];
            });
            if (Object.keys(crystals).length) out.crystals = crystals;
        }
        if (c.ascensionGear && typeof c.ascensionGear === 'object') {
            var gear = {};
            Object.keys(c.ascensionGear).forEach(function (gid) {
                gear['gear_' + gid] = c.ascensionGear[gid];
            });
            if (Object.keys(gear).length) out.ascensionGear = gear;
        }
        return Object.keys(out).length ? out : c;
    }

    function addCostToTotal(totalObj, nodeCost) {
        if (!nodeCost || typeof nodeCost !== 'object') return;
        if (typeof nodeCost.gold === 'number') {
            totalObj.gold = (totalObj.gold || 0) + nodeCost.gold;
        }
        if (nodeCost.crystals && typeof nodeCost.crystals === 'object') {
            totalObj.crystals = totalObj.crystals || {};
            Object.keys(nodeCost.crystals).forEach(function (k) {
                totalObj.crystals[k] = (totalObj.crystals[k] || 0) + nodeCost.crystals[k];
            });
        }
        if (nodeCost.ascensionGear && typeof nodeCost.ascensionGear === 'object') {
            totalObj.ascensionGear = totalObj.ascensionGear || {};
            Object.keys(nodeCost.ascensionGear).forEach(function (k) {
                totalObj.ascensionGear[k] = (totalObj.ascensionGear[k] || 0) + nodeCost.ascensionGear[k];
            });
        }
    }

    function extractNodeEffect(nDef) {
        if (!nDef || typeof nDef !== 'object') return null;
        if (nDef.data && typeof nDef.data === 'object' && Object.keys(nDef.data).length) return nDef.data;
        if (nDef.battleStatData && typeof nDef.battleStatData === 'object') return nDef.battleStatData;
        if (nDef.statBonus && typeof nDef.statBonus === 'object') return nDef.statBonus;
        if (nDef.stats && typeof nDef.stats === 'object') return nDef.stats;
        if (nDef.skill || nDef.skillId || nDef.skillUpgrade) {
            return { skillUpgrade: nDef.skill || nDef.skillId || nDef.skillUpgrade };
        }
        var keys = Object.keys(nDef);
        var direct = {};
        for (var k = 0; k < keys.length; k++) {
            if (KNOWN_STATS[keys[k]] && typeof nDef[keys[k]] === 'number') {
                direct[keys[k]] = nDef[keys[k]];
            }
        }
        if (Object.keys(direct).length) return direct;
        if (nDef.iconAssetTexture && String(nDef.iconAssetTexture).indexOf('skill') !== -1) {
            return { skillNode: nDef.iconAssetTexture };
        }
        return null;
    }

    function joinHeroAscension(heroId, rawAsc, statTotals) {
        if (!rawAsc || typeof rawAsc !== 'object') return [];
        var hAsc = ascLibTables.heroAscension || {};
        var idTable = hAsc.id || hAsc;
        var nodeTable = hAsc.node || {};
        var heroEntry = idTable[heroId] || {};
        var rankGroups = Array.isArray(heroEntry.nodes) ? heroEntry.nodes : [];

        return Object.keys(rawAsc).map(function (rankKey) {
            var rNum = Number(rankKey);
            var unlockedIndices = Array.isArray(rawAsc[rankKey]) ? rawAsc[rankKey] : [];
            var unlockedSet = {};
            unlockedIndices.forEach(function (idx) { unlockedSet[idx] = true; });

            var rankObj = null;
            for (var g = 0; g < rankGroups.length; g++) {
                if (rankGroups[g] && Number(rankGroups[g].rank) === rNum) {
                    rankObj = rankGroups[g];
                    break;
                }
            }
            var nodeIdMap = (rankObj && Array.isArray(rankObj.nodes)) ? rankObj.nodes : [];
            var nodes = unlockedIndices.map(function (slotIdx) {
                var nodeDefId = nodeIdMap[slotIdx];
                var nDef = (nodeDefId !== undefined) ? nodeTable[nodeDefId] : null;
                var eff = extractNodeEffect(nDef);
                if (eff && typeof eff === 'object') {
                    Object.keys(eff).forEach(function (sk) {
                        if (typeof eff[sk] === 'number') {
                            statTotals[sk] = (statTotals[sk] || 0) + eff[sk];
                        }
                    });
                }
                return { slot: slotIdx, nodeId: nodeDefId !== undefined ? nodeDefId : null, effect: eff, cost: extractNodeCost(nDef) };
            });

            var missing = [];
            var missingCostTotal = {};
            for (var m = 0; m < nodeIdMap.length; m++) {
                if (!unlockedSet[m]) {
                    var mDefId = nodeIdMap[m];
                    var mDef = (mDefId !== undefined) ? nodeTable[mDefId] : null;
                    var mCost = extractNodeCost(mDef);
                    addCostToTotal(missingCostTotal, mCost);
                    missing.push({ slot: m, nodeId: mDefId !== undefined ? mDefId : null, effect: extractNodeEffect(mDef), cost: mCost });
                }
            }
            return {
                rank: rNum,
                unlocked: unlockedIndices.length,
                totalInRank: nodeIdMap.length || null,
                missingRankCost: Object.keys(missingCostTotal).length ? missingCostTotal : null,
                nodes: nodes,
                missingNodes: missing
            };
        });
    }

    function extractAscension(h) {
        var rawPerks = Array.isArray(h.perks) ? h.perks : [];
        var rawAscensions = (h.ascensions && typeof h.ascensions === 'object') ? h.ascensions : null;
        if (!rawPerks.length && (!rawAscensions || !Object.keys(rawAscensions).length)) return null;

        var statTotals = {};
        var joinedRanks = joinHeroAscension(h.id, rawAscensions, statTotals);
        return {
            id: h.id,
            hero: NAMES[h.id] || ('Hero #' + h.id),
            power: h.power || 0,
            rawPerks: rawPerks,
            rawAscensions: rawAscensions,
            roleGlyphs: rawPerks.map(formatRolePerk),
            totalAscensionStats: statTotals,
            ascensions: joinedRanks
        };
    }

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            saveAscDefs(data);
            var res = (data && data.results) ? data.results : [];
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                var ident = String(item.ident || '');
                if (ident === 'userGetInfo' && resp.id) {
                    window.__hwdeMyUid = String(resp.id);
                } else if (ident === 'heroGetAll') {
                    var reqUser = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (reqUser && window.__hwdeMyUid && reqUser !== window.__hwdeMyUid) continue;
                    var list = Object.keys(resp).filter(function (k) {
                        var h = resp[k];
                        return h && typeof h === 'object' && h.id >= 1 && h.id < 900;
                    }).map(function (k) {
                        return extractAscension(resp[k]);
                    }).filter(function (rec) { return rec !== null; });
                    list.sort(function (a, b) { return b.power - a.power; });
                    ascHeroes = list;
                    rebuildChecklist();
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

    function rebuildChecklist() {
        var listBox = document.getElementById('hwde-asc-chklist');
        if (!listBox) return;
        var q = (document.getElementById('hwde-asc-search').value || '').trim().toLowerCase();
        listBox.innerHTML = '';
        ascHeroes.forEach(function (h) {
            if (q && h.hero.toLowerCase().indexOf(q) === -1 && String(h.id) !== q) return;
            var row = document.createElement('label');
            row.style.cssText = 'display:block;padding:2px 4px;cursor:pointer;white-space:nowrap;';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!selectedIds[h.id];
            cb.style.marginRight = '6px';
            cb.onchange = function () {
                if (cb.checked) selectedIds[h.id] = true;
                else delete selectedIds[h.id];
                saveSelection();
                render();
            };
            row.appendChild(cb);
            row.appendChild(document.createTextNode(h.hero + ' (#' + h.id + ')'));
            listBox.appendChild(row);
        });
    }

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-asc-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-asc-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:305px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-asc-btn');
            btn.textContent = 'Ascension (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-asc-mode');
            modeBtn.textContent = 'Mode: JSON';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var pickBtn = document.createElement('button');
            pickBtn.setAttribute('id', 'hwde-asc-pick');
            pickBtn.textContent = 'Select Heroes (All)';
            pickBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var drop = document.createElement('div');
            drop.setAttribute('id', 'hwde-asc-drop');
            drop.style.cssText = 'display:none;position:absolute;bottom:340px;left:0;width:240px;background:#1e293b;border:1px solid #64748b;border-radius:6px;padding:6px;box-shadow:0 4px 16px rgba(0,0,0,0.7);';

            var search = document.createElement('input');
            search.setAttribute('id', 'hwde-asc-search');
            search.type = 'text';
            search.placeholder = 'Filter heroes...';
            search.style.cssText = 'width:100%;box-sizing:border-box;margin-bottom:4px;padding:3px 6px;background:#0f172a;color:#f8fafc;border:1px solid #475569;';
            search.oninput = rebuildChecklist;

            var clearBtn = document.createElement('button');
            clearBtn.textContent = 'Clear (Show All)';
            clearBtn.style.cssText = 'width:100%;margin-bottom:4px;cursor:pointer;font-size:11px;';
            clearBtn.onclick = function () {
                selectedIds = {};
                saveSelection();
                rebuildChecklist();
                render();
            };

            var chkList = document.createElement('div');
            chkList.setAttribute('id', 'hwde-asc-chklist');
            chkList.style.cssText = 'max-height:200px;overflow-y:auto;';

            drop.appendChild(search);
            drop.appendChild(clearBtn);
            drop.appendChild(chkList);

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-asc-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:320px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';

            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                modeBtn.style.display = open ? 'inline-block' : 'none';
                pickBtn.style.display = open ? 'inline-block' : 'none';
                if (!open) drop.style.display = 'none';
                rebuildChecklist();
            };
            pickBtn.onclick = function () {
                drop.style.display = drop.style.display === 'none' ? 'block' : 'none';
                rebuildChecklist();
            };
            modeBtn.onclick = function () {
                viewMode = (viewMode === 'json') ? 'tsv' : 'json';
                modeBtn.textContent = 'Mode: ' + viewMode.toUpperCase();
                render();
            };

            box.appendChild(btn);
            box.appendChild(modeBtn);
            box.appendChild(pickBtn);
            box.appendChild(drop);
            box.appendChild(area);
            document.body.appendChild(box);
        }

        var activeKeys = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
        var filtered = activeKeys.length
            ? ascHeroes.filter(function (r) { return !!selectedIds[r.id]; })
            : ascHeroes;

        document.getElementById('hwde-asc-btn').textContent = 'Ascension (' + filtered.length + '/' + ascHeroes.length + ')';
        document.getElementById('hwde-asc-pick').textContent = activeKeys.length
            ? ('Heroes: ' + activeKeys.length + ' selected')
            : 'Select Heroes (All)';

        if (viewMode === 'json') {
            document.getElementById('hwde-asc-txt').value = JSON.stringify(filtered, null, 2);
            return;
        }
        var lines = ['ID\tHero\tPower\tTotalStats\tAscensions'].concat(filtered.map(function (r) {
            return [r.id, r.hero, r.power, JSON.stringify(r.totalAscensionStats), JSON.stringify(r.ascensions)].join(TAB);
        }));
        document.getElementById('hwde-asc-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
