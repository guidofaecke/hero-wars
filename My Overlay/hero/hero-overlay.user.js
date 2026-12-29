// ==UserScript==
// @name         HWDE Hero Stats Overlay
// @namespace    hwde-hero-overlay
// @version      0.3.7
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';
    var pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var heroes = [], heroDefs = {}, skinDefs = {}, viewMode = 'tsv';
    var refreshTimer = null, refreshInFlight = false, changeVersion = 0;
    var refreshStatus = '';
    try { heroDefs = JSON.parse(localStorage.getItem('hwde_hero_defs') || '{}'); } catch (e) {}
    try { skinDefs = JSON.parse(localStorage.getItem('hwde_skin_defs') || '{}'); } catch (e) {}

    var outputSections = { skins: true, artifacts: true, glyphs: true };
    var sectionLabels = { skins: 'Skins', artifacts: 'Artifacts', glyphs: 'Glyphs' };
    try {
        var savedSections = JSON.parse(localStorage.getItem('hwde_hero_output_sections') || '{}');
        if (savedSections && typeof savedSections === 'object') {
            Object.keys(outputSections).forEach(function (key) {
                if (typeof savedSections[key] === 'boolean') outputSections[key] = savedSections[key];
            });
        }
    } catch (e) {
        console.warn('HWDE Hero Stats Overlay: could not load output settings.', e);
    }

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

    var heroNames = {}, namesChanged = false, localeIndexAttempted = '';

    function saveHeroNames(locale) {
        if (!locale || typeof locale !== 'object') return false;
        var found = false;
        Object.keys(locale).forEach(function (key) {
            var match = /^LIB_HERO_NAME_(\d+)$/.exec(key);
            if (!match || typeof locale[key] !== 'string' || !locale[key].trim()) return;
            found = true;
            if (heroNames[match[1]] !== locale[key]) {
                heroNames[match[1]] = locale[key];
                namesChanged = true;
            }
        });
        return found;
    }

    function heroName(id) {
        return heroNames[id] || ('Hero #' + id);
    }

    async function readLocaleJson(url) {
        var response = await fetch(url, { credentials: 'omit' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        var bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
            if (typeof DecompressionStream !== 'function') throw new Error('gzip decompression is unavailable');
            var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
            return origJsonParse(await new Response(stream).text());
        }
        return origJsonParse(new TextDecoder().decode(bytes));
    }

    async function loadHeroNames(indexUrl) {
        try {
            var index = new URL(indexUrl, location.href);
            if (index.protocol !== 'https:') throw new Error('locale index must use HTTPS');
            var entries = await readLocaleJson(index.href);
            var entry = entries['en.json.gz'] || entries['en.json'];
            if (!entry || typeof entry.path !== 'string') throw new Error('English locale is missing from the index');
            var localeUrl = new URL(entry.path, index);
            if (localeUrl.protocol !== 'https:' || localeUrl.origin !== index.origin) {
                throw new Error('locale URL is not on the index origin');
            }
            if (!saveHeroNames(await readLocaleJson(localeUrl.href))) {
                throw new Error('no hero names found in the locale');
            }
        } catch (e) {
            console.warn('HWDE Hero Stats Overlay: could not load hero names from the game locale.', e);
        }
    }

    function checkHeroNames() {
        var source = pageWindow.NXFlashVars && pageWindow.NXFlashVars.index_url;
        var indexUrl = source && source.locales_index;
        if (typeof indexUrl === 'string' && indexUrl && indexUrl !== localeIndexAttempted) {
            localeIndexAttempted = indexUrl;
            loadHeroNames(indexUrl);
        }
        if (namesChanged) {
            namesChanged = false;
            rebuildChecklist();
        }
    }
    var RANKS = {
        1:'White',2:'Green',3:'Green+1',4:'Blue',5:'Blue+1',6:'Blue+2',
        7:'Violet',8:'Violet+1',9:'Violet+2',10:'Violet+3',
        11:'Orange',12:'Orange+1',13:'Orange+2',14:'Orange+3',15:'Orange+4',
        16:'Red',17:'Red+1',18:'Red+2'
    };
    var RUNE_NAMES = {
        1:'magicDefense',2:'magicPenetration',3:'agility',4:'health',
        5:'physicalAttack',6:'magicAttack',7:'armor',8:'strength',
        9:'intelligence',10:'armorPenetration',11:'critHitChance',12:'dodge'
    };
    var STAT_MAP = {
        strength:'strength', agility:'agility', intelligence:'intelligence',
        health:'health', hp:'health',
        physicalAttack:'physicalAttack', physical_attack:'physicalAttack',
        magicAttack:'magicAttack', magic_attack:'magicAttack', magicPower:'magicAttack',
        armor:'armor',
        magicDefense:'magicDefense', magic_defense:'magicDefense', magicResist:'magicDefense',
        armorPenetration:'armorPenetration', armor_penetration:'armorPenetration',
        magicPenetration:'magicPenetration', magic_penetration:'magicPenetration',
        critHitChance:'critHitChance', crit_hit_chance:'critHitChance', crit:'critHitChance',
        dodge:'dodge', vampirism:'vampirism'
    };
    var STEP_COSTS = new Array(50, 80, 190, 220, 520, 590, 790, 870, 1970, 3470);

    function calcGlyphLevel(pts) {
        var rem = pts || 0, lvl = 0;
        for (var b = 0; b < STEP_COSTS.length; b++) {
            for (var s = 0; s < 5; s++) {
                if (rem < STEP_COSTS[b]) return lvl;
                rem -= STEP_COSTS[b];
                lvl++;
            }
        }
        return lvl;
    }

    function saveDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        saveHeroNames(obj);
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        if (root.hero && typeof root.hero === 'object' && Object.keys(root.hero).length > 30) {
            heroDefs = root.hero;
            try { localStorage.setItem('hwde_hero_defs', JSON.stringify(heroDefs)); } catch (e) {}
        }
        var foundSkin = false;
        Object.keys(root).forEach(function (k) {
            if (k.toLowerCase().indexOf('skin') !== -1 && root[k] && typeof root[k] === 'object') {
                skinDefs[k] = root[k];
                foundSkin = true;
            }
        });
        if (foundSkin) {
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

    function extractSkinLabel(def, sId) {
        if (!def || typeof def !== 'object') return 'skin_' + sId;
        if (def.isDefault === 1 || def.isDefault === true) return 'default';
        var raw = def.type || def.skinType || def.ident || def.name || def.slug || def.asset || def.iconAssetTexture || '';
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
        return 'skin_' + sId;
    }

    function getLevelEntry(levelsObj, lvl) {
        if (!levelsObj || typeof levelsObj !== 'object') return null;
        if (Array.isArray(levelsObj)) {
            for (var i = 0; i < levelsObj.length; i++) {
                if (levelsObj[i] && Number(levelsObj[i].level) === lvl) return levelsObj[i];
            }
            return levelsObj[lvl - 1] || null;
        }
        return levelsObj[lvl] || levelsObj[String(lvl)] || null;
    }

    function getMaxLevelNum(levelsObj) {
        if (!levelsObj || typeof levelsObj !== 'object') return 60;
        var max = 0;
        Object.keys(levelsObj).forEach(function (k) {
            var item = levelsObj[k];
            var n = (item && typeof item === 'object' && item.level !== undefined) ? Number(item.level) : Number(k);
            if (!isNaN(n) && n > max) max = n;
        });
        return max || 60;
    }

    function extractStatPair(obj) {
        if (!obj || typeof obj !== 'object') return null;
        var boxes = new Array(obj.statBonus, obj.battleStatData, obj.statData, obj.stats, obj.bonus, obj);
        for (var b = 0; b < boxes.length; b++) {
            var src = boxes[b];
            if (!src || typeof src !== 'object') continue;
            var keys = Object.keys(src);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                if (STAT_MAP[k] && typeof src[k] === 'number') {
                    return { stat: STAT_MAP[k], value: src[k] };
                }
            }
        }
        return null;
    }

    function buildSingleSkin(def, sId, curLvl) {
        var levelsObj = (def && def.statData && def.statData.levels) || (def && def.levels) || {};
        var maxLvl = getMaxLevelNum(levelsObj);
        var curEntry = curLvl > 0 ? getLevelEntry(levelsObj, curLvl) : null;
        var firstEntry = getLevelEntry(levelsObj, 1);
        var nextEntry = (curLvl > 0 && curLvl < maxLvl) ? getLevelEntry(levelsObj, curLvl + 1) : null;

        var statPair = extractStatPair(curEntry) || extractStatPair(firstEntry) || extractStatPair(def);
        var curStatPair = curLvl > 0 ? extractStatPair(curEntry) : null;
        var nextStatPair = nextEntry ? extractStatPair(nextEntry) : null;

        var curBonus = curStatPair ? curStatPair.value : 0;
        var nextBonus = nextStatPair ? nextStatPair.value : (curLvl === 0 && statPair ? statPair.value : null);
        var marginalGain = (nextBonus !== null) ? (nextBonus - curBonus) : 0;

        var actCost = null;
        if (curLvl === 0) {
            actCost = (def && (def.cost || def.unlockCost || def.activationCost)) || (firstEntry && firstEntry.cost) || null;
        }

        return {
            skinId: Number(sId),
            unlocked: curLvl > 0,
            level: curLvl,
            maxLevel: maxLvl,
            stat: statPair ? statPair.stat : null,
            currentBonus: curBonus,
            nextLevelGain: marginalGain,
            nextLevelCost: (nextEntry && nextEntry.cost) ? nextEntry.cost : null,
            activationCost: actCost
        };
    }

    function buildSkins(h) {
        var ownedMap = (h.skins && typeof h.skins === 'object' && !Array.isArray(h.skins)) ? h.skins : {};
        var sTable = skinDefs.skin || skinDefs;
        var allIds = Object.keys(ownedMap).map(Number);

        Object.keys(sTable).forEach(function (sId) {
            var def = sTable[sId];
            if (def && typeof def === 'object' && Number(def.heroId) === Number(h.id) && allIds.indexOf(Number(sId)) === -1) {
                allIds.push(Number(sId));
            }
        });
        allIds.sort(function (a, b) {
            var da = sTable[a] || {}, db = sTable[b] || {};
            var sa = (da.sortIndex !== undefined) ? Number(da.sortIndex) : a;
            var sb = (db.sortIndex !== undefined) ? Number(db.sortIndex) : b;
            return sa - sb;
        });

        if (!allIds.length) return {};
        var out = {};
        allIds.forEach(function (sId) {
            var def = sTable[sId] || {};
            var label = extractSkinLabel(def, sId);
            if (out[label]) label = label + '_' + sId;
            var curLvl = Number(ownedMap[sId] || 0);
            out[label] = buildSingleSkin(def, sId, curLvl);
        });
        return out;
    }

    function buildArtifacts(arr) {
        var list = Array.isArray(arr) ? arr : (arr ? Object.values(arr) : []);
        var slot = function (i) {
            var a = list[i] || {};
            return { level: a.level || 0, stars: a.star || 0 };
        };
        return { weapon: slot(0), book: slot(1), ring: slot(2) };
    }

    function buildGlyphs(h) {
        var list = Array.isArray(h.runes) ? h.runes : (h.runes ? Object.values(h.runes) : []);
        var def = heroDefs[h.id] || {};
        var runeIds = Array.isArray(def.runes) ? def.runes : [];
        var out = {};
        for (var i = 0; i < 5; i++) {
            var rId = runeIds[i];
            var label = (rId !== undefined) ? (RUNE_NAMES[rId] || ('rune_' + rId)) : ('slot_' + (i + 1));
            var invested = list[i] || 0;
            out[label] = { level: calcGlyphLevel(invested), invested: invested };
        }
        return out;
    }

    function buildHeroRecord(h) {
        var record = {
            id: h.id,
            hero: heroName(h.id),
            level: h.level || 0,
            stars: h.star || 0,
            rank: RANKS[h.color] || ('Color ' + h.color),
            power: h.power || 0
        };
        if (outputSections.skins) record.skins = buildSkins(h);
        if (outputSections.artifacts) record.artifacts = buildArtifacts(h.artifacts);
        if (outputSections.glyphs) record.glyphs = buildGlyphs(h);
        return record;
    }

    function updateHeroes(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw new Error('Invalid hero roster response');
        }
        heroes = Object.keys(raw).filter(function (k) {
            var h = raw[k];
            return h && typeof h === 'object' && Number.isInteger(Number(h.id)) && Number(h.id) >= 1;
        }).map(function (k) { return raw[k]; });
        heroes.sort(function (a, b) { return (b.power || 0) - (a.power || 0); });
        rebuildChecklist();
        render();
    }

    function setRefreshStatus(message) {
        refreshStatus = message;
        var status = document.getElementById('hwde-refresh-status');
        if (status) status.textContent = message;
    }

    function scheduleRefresh() {
        changeVersion++;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refreshHeroes, 1000);
    }

    async function refreshHeroes() {
        refreshTimer = null;
        if (refreshInFlight) return;
        var version = changeVersion;
        refreshInFlight = true;
        setRefreshStatus('Refreshing heroes...');
        try {
            if (typeof pageWindow.Send !== 'function') {
                throw new Error('HeroWarsHelper is not available');
            }
            var request = pageWindow.JSON.parse('{"calls":[{"name":"heroGetAll","args":{},"ident":"hwdeHeroRefresh"}]}');
            var response = await pageWindow.Send(request);
            if (!response || response.error || !Array.isArray(response.results)) throw new Error('Hero roster request failed');
            var result = response.results.find(function (item) { return item && item.ident === 'hwdeHeroRefresh'; });
            if (!result || result.error || !result.result || result.result.error || !result.result.response) {
                throw new Error('Hero roster request returned an error');
            }
            if (version === changeVersion) {
                updateHeroes(result.result.response);
                setRefreshStatus('');
            }
        } catch (e) {
            console.warn('HWDE Hero Stats Overlay: hero refresh failed.', e);
            setRefreshStatus('Hero refresh failed: ' + (e && e.message ? e.message : String(e)));
        } finally {
            refreshInFlight = false;
            if (version !== changeVersion && !refreshTimer) {
                refreshTimer = setTimeout(refreshHeroes, 1000);
            }
        }
    }

    function isHeroChange(name) {
        return typeof name === 'string' &&
            (/^hero/i.test(name) && !/^hero(?:Get|_get)/i.test(name) ||
             /^consumableUnitColorEvolve_use$/i.test(name));
    }

    function parseRequest(body) {
        try {
            if (body instanceof ArrayBuffer) body = new TextDecoder().decode(body);
            else if (ArrayBuffer.isView(body)) body = new TextDecoder().decode(body);
            if (typeof body !== 'string') return null;
            return origJsonParse(body);
        } catch (e) {
            return null;
        }
    }

    function parseResponse(data, request) {
        if (!data || typeof data !== 'object' || data.error) return;
        try {
            saveDefs(data);
            var res = Array.isArray(data.results) ? data.results : [];
            var calls = request && Array.isArray(request.calls) ? request.calls : [];
            var changed = false;
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || item.error || item.result.error) continue;
                if (item.ident === 'hwdeHeroRefresh') continue;
                var call = calls.find(function (c) { return c && c.ident === item.ident; });
                var name = call && call.name || item.ident;
                if (name === 'userGetInfo' && item.result.response && item.result.response.id) {
                    window.__hwdeMyUid = String(item.result.response.id);
                } else if (name === 'heroGetAll' && item.result.response) {
                    var args = (call && call.args) || item.args || {};
                    var reqUser = args.userId != null ? String(args.userId) : '';
                    if (reqUser && (!window.__hwdeMyUid || reqUser !== window.__hwdeMyUid)) continue;
                    updateHeroes(item.result.response);
                } else if (call && isHeroChange(name)) {
                    changed = true;
                }
            }
            if (changed) scheduleRefresh();
        } catch (e) {
            console.warn('HWDE Hero Stats Overlay: could not process game response.', e);
        }
    }

    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
        var request = parseRequest(body);
        this.addEventListener('load', function () {
            if (this.status < 200 || this.status >= 300) return;
            var data = this.response;
            if (typeof data === 'string') {
                try { data = origJsonParse(data); } catch (e) { return; }
            }
            parseResponse(data, request);
        });
        return origSend.apply(this, arguments);
    };

    var origFetch = window.fetch;
    if (typeof origFetch === 'function') {
        window.fetch = function (input, init) {
            var body = init && init.body;
            var requestPromise = body != null
                ? Promise.resolve(parseRequest(body))
                : (typeof Request !== 'undefined' && input instanceof Request
                    ? input.clone().text().then(parseRequest)
                    : Promise.resolve(null));
            var result = origFetch.apply(this, arguments);
            result.then(function (response) {
                if (!response.ok) return;
                return requestPromise.then(function (request) {
                    if (!request || !Array.isArray(request.calls)) return;
                    return response.clone().text().then(function (text) {
                        var data;
                        try { data = origJsonParse(text); } catch (e) { return; }
                        parseResponse(data, request);
                    });
                });
            }).catch(function (e) {
                console.warn('HWDE Hero Stats Overlay: could not inspect fetch response.', e);
            });
            return result;
        };
    }

    function rebuildChecklist() {
        var listBox = document.getElementById('hwde-hero-chklist');
        if (!listBox) return;
        var q = (document.getElementById('hwde-hero-search').value || '').trim().toLowerCase();
        listBox.innerHTML = '';
        heroes.forEach(function (h) {
            var name = heroName(h.id);
            if (q && name.toLowerCase().indexOf(q) === -1 && String(h.id) !== q) return;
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
            row.appendChild(document.createTextNode(name + ' (#' + h.id + ')'));
            listBox.appendChild(row);
        });
    }

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-btn');
            btn.textContent = 'Heroes (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-mode');
            modeBtn.textContent = 'Mode: TSV';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var pickBtn = document.createElement('button');
            pickBtn.setAttribute('id', 'hwde-hero-pick');
            pickBtn.textContent = 'Select Heroes (All)';
            pickBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var sectionsBtn = document.createElement('button');
            sectionsBtn.setAttribute('id', 'hwde-sections-pick');
            sectionsBtn.textContent = 'Output Sections';
            sectionsBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';

            var drop = document.createElement('div');
            drop.setAttribute('id', 'hwde-hero-drop');
            drop.style.cssText = 'display:none;position:absolute;bottom:340px;left:0;width:240px;background:#1e293b;border:1px solid #64748b;border-radius:6px;padding:6px;box-shadow:0 4px 16px rgba(0,0,0,0.7);';

            var search = document.createElement('input');
            search.setAttribute('id', 'hwde-hero-search');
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
            chkList.setAttribute('id', 'hwde-hero-chklist');
            chkList.style.cssText = 'max-height:200px;overflow-y:auto;';

            drop.appendChild(search);
            drop.appendChild(clearBtn);
            drop.appendChild(chkList);

            var sectionsDrop = document.createElement('div');
            sectionsDrop.setAttribute('id', 'hwde-sections-drop');
            sectionsDrop.style.cssText = 'display:none;position:absolute;bottom:100%;left:0;min-width:160px;background:#1e293b;border:1px solid #64748b;border-radius:6px;padding:6px;box-shadow:0 4px 16px rgba(0,0,0,0.7);';
            Object.keys(outputSections).forEach(function (key) {
                var row = document.createElement('label');
                row.style.cssText = 'display:block;padding:2px 4px;cursor:pointer;white-space:nowrap;';
                var cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = outputSections[key];
                cb.style.marginRight = '6px';
                cb.onchange = function () {
                    outputSections[key] = cb.checked;
                    try {
                        localStorage.setItem('hwde_hero_output_sections', JSON.stringify(outputSections));
                    } catch (e) {
                        console.warn('HWDE Hero Stats Overlay: could not save output settings.', e);
                    }
                    render();
                };
                row.appendChild(cb);
                row.appendChild(document.createTextNode(sectionLabels[key]));
                sectionsDrop.appendChild(row);
            });

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:300px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';

            var status = document.createElement('span');
            status.setAttribute('id', 'hwde-refresh-status');
            status.style.cssText = 'margin-left:6px;color:#fbbf24;';
            status.textContent = refreshStatus;

            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                modeBtn.style.display = open ? 'inline-block' : 'none';
                pickBtn.style.display = open ? 'inline-block' : 'none';
                sectionsBtn.style.display = open ? 'inline-block' : 'none';
                if (!open) {
                    drop.style.display = 'none';
                    sectionsDrop.style.display = 'none';
                }
                rebuildChecklist();
            };
            pickBtn.onclick = function () {
                drop.style.display = drop.style.display === 'none' ? 'block' : 'none';
                sectionsDrop.style.display = 'none';
                rebuildChecklist();
            };
            sectionsBtn.onclick = function () {
                sectionsDrop.style.display = sectionsDrop.style.display === 'none' ? 'block' : 'none';
                drop.style.display = 'none';
            };
            modeBtn.onclick = function () {
                viewMode = (viewMode === 'tsv') ? 'json' : 'tsv';
                modeBtn.textContent = 'Mode: ' + viewMode.toUpperCase();
                render();
            };

            box.appendChild(btn);
            box.appendChild(modeBtn);
            box.appendChild(pickBtn);
            box.appendChild(sectionsBtn);
            box.appendChild(drop);
            box.appendChild(sectionsDrop);
            box.appendChild(status);
            box.appendChild(area);
            document.body.appendChild(box);
        }

        var activeKeys = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
        var filteredHeroes = activeKeys.length
            ? heroes.filter(function (h) { return !!selectedIds[h.id]; })
            : heroes;

        document.getElementById('hwde-btn').textContent = 'Heroes (' + filteredHeroes.length + '/' + heroes.length + ')';
        document.getElementById('hwde-hero-pick').textContent = activeKeys.length
            ? ('Heroes: ' + activeKeys.length + ' selected')
            : 'Select Heroes (All)';

        var records = filteredHeroes.map(buildHeroRecord);
        if (viewMode === 'json') {
            var json = JSON.stringify(records, null, 2);
            if (document.getElementById('hwde-txt').value !== json) document.getElementById('hwde-txt').value = json;
            return;
        }
        var enabledSections = Object.keys(outputSections).filter(function (key) { return outputSections[key]; });
        var header = ['ID', 'Hero', 'Lvl', 'Stars', 'Rank', 'Power'].concat(enabledSections.map(function (key) {
            return sectionLabels[key];
        }));
        var lines = [header.join(TAB)].concat(records.map(function (r) {
            return [r.id, r.hero, r.level, r.stars, r.rank, r.power].concat(enabledSections.map(function (key) {
                return JSON.stringify(r[key]);
            })).join(TAB);
        }));
        var output = lines.join(NL);
        if (document.getElementById('hwde-txt').value !== output) document.getElementById('hwde-txt').value = output;
    }
    setInterval(function () {
        checkHeroNames();
        render();
    }, 1000);
})();
