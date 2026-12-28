// ==UserScript==
// @name         HWDE Ascension Stats Overlay
// @namespace    hwde-ascension-overlay
// @version      0.0.1
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var ascHeroes = [], extraAscData = {}, viewMode = 'json';
    var ascLibTables = {}, ascLocale = {};
    try { ascLibTables = JSON.parse(localStorage.getItem('hwde_asc_lib') || '{}'); } catch (e) {}
    try { ascLocale = JSON.parse(localStorage.getItem('hwde_asc_locale') || '{}'); } catch (e) {}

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

    function saveAscDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var foundLib = false, foundLoc = false;

        Object.keys(root).forEach(function (k) {
            var low = k.toLowerCase();
            if ((low.indexOf('ascend') !== -1 || low.indexOf('ascension') !== -1 || low.indexOf('perk') !== -1) && root[k] && typeof root[k] === 'object') {
                ascLibTables[k] = root[k];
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
                if (up.indexOf('ASCEND') !== -1 || up.indexOf('ASCENSION') !== -1 || up.indexOf('PERK') !== -1) {
                    ascLocale[lk] = src[lk];
                    foundLoc = true;
                }
            });
        }

        if (foundLib) {
            try { localStorage.setItem('hwde_asc_lib', JSON.stringify(ascLibTables)); } catch (e) {}
        }
        if (foundLoc) {
            try { localStorage.setItem('hwde_asc_locale', JSON.stringify(ascLocale)); } catch (e) {}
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

    function lookupDefById(id, preferredType) {
        var tables = Object.keys(ascLibTables);
        var fallback = null;
        for (var i = 0; i < tables.length; i++) {
            var tName = tables[i];
            var tbl = ascLibTables[tName];
            if (!tbl || typeof tbl !== 'object' || !tbl[id]) continue;
            var entry = { sourceTable: tName, def: tbl[id] };
            if (preferredType && tName.toLowerCase().indexOf(preferredType) !== -1) return entry;
            if (!fallback) fallback = entry;
        }
        return fallback;
    }

    function findLocaleForId(id, kindHint) {
        var name = null, desc = null;
        var idSuffix = '_' + id;
        Object.keys(ascLocale).forEach(function (k) {
            if (k.slice(-idSuffix.length) !== idSuffix) return;
            var up = k.toUpperCase();
            if (kindHint && up.indexOf(kindHint) === -1 && up.indexOf('ASCEN') === -1) return;
            if (up.indexOf('DESC') !== -1 || up.indexOf('TEXT') !== -1 || up.indexOf('INFO') !== -1) {
                desc = ascLocale[k];
            } else if (!name) {
                name = ascLocale[k];
            }
        });
        return { name: name, description: desc };
    }

    function enrichEntry(rawItem, preferredType, kindHint) {
        var id = (rawItem && typeof rawItem === 'object') ? (rawItem.id || rawItem.nodeId || rawItem.perkId) : rawItem;
        var found = (id !== undefined && id !== null) ? lookupDefById(id, preferredType) : null;
        var def = found ? found.def : null;
        var loc = (id !== undefined && id !== null) ? findLocaleForId(id, kindHint) : { name: null, description: null };
        var effect = null;
        if (def && typeof def === 'object') {
            effect = def.statBonus || def.stats || def.bonus || def.effect || def.param || def.stat || null;
        }
        return {
            id: id,
            rawValue: rawItem,
            name: (def && def.name && typeof def.name === 'string') ? def.name : loc.name,
            description: loc.description,
            effect: effect,
            sourceTable: found ? found.sourceTable : null,
            rawDef: def
        };
    }

    function enrichCollection(col, preferredType, kindHint) {
        if (!col) return [];
        if (Array.isArray(col)) {
            return col.map(function (item) { return enrichEntry(item, preferredType, kindHint); });
        }
        if (typeof col === 'object') {
            return Object.keys(col).map(function (k) {
                var val = col[k];
                var merged = (val && typeof val === 'object') ? val : { id: k, value: val };
                if (merged.id === undefined) merged.id = k;
                return enrichEntry(merged, preferredType, kindHint);
            });
        }
        return [];
    }

    function extractAscension(h) {
        var rawPerks = h.perks || null;
        var rawAscensions = h.ascensions || h.ascend || h.ascension || null;
        var hasData = (Array.isArray(rawPerks) && rawPerks.length > 0) ||
                      (rawPerks && typeof rawPerks === 'object' && Object.keys(rawPerks).length > 0) ||
                      (Array.isArray(rawAscensions) && rawAscensions.length > 0) ||
                      (rawAscensions && typeof rawAscensions === 'object' && Object.keys(rawAscensions).length > 0) ||
                      (typeof rawAscensions === 'number' && rawAscensions > 0);
        if (!hasData) return null;

        return {
            id: h.id,
            hero: NAMES[h.id] || ('Hero #' + h.id),
            power: h.power || 0,
            rawPerks: rawPerks,
            rawAscensions: rawAscensions,
            perks: enrichCollection(rawPerks, 'perk', 'PERK'),
            ascensions: enrichCollection(rawAscensions, 'node', 'ASCEN')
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
                var low = ident.toLowerCase();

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
                    }).filter(function (rec) {
                        return rec !== null;
                    });
                    list.sort(function (a, b) { return b.power - a.power; });
                    ascHeroes = list;
                    render();
                } else if (low.indexOf('ascend') !== -1 || low.indexOf('ascension') !== -1) {
                    var aReq = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (aReq && window.__hwdeMyUid && aReq !== window.__hwdeMyUid) continue;
                    extraAscData[ident] = resp;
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
            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-asc-txt');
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
        document.getElementById('hwde-asc-btn').textContent = 'Ascension (' + ascHeroes.length + ')';
        if (viewMode === 'json') {
            document.getElementById('hwde-asc-txt').value = JSON.stringify({
                capturedLibTables: Object.keys(ascLibTables),
                capturedLocaleCount: Object.keys(ascLocale).length,
                heroes: ascHeroes,
                ascensionEndpoints: extraAscData
            }, null, 2);
            return;
        }
        var lines = ['ID\tHero\tPower\tPerks\tAscensions'].concat(ascHeroes.map(function (r) {
            return [r.id, r.hero, r.power, JSON.stringify(r.perks), JSON.stringify(r.ascensions)].join(TAB);
        }));
        document.getElementById('hwde-asc-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
