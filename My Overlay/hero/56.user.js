// ==UserScript==
// @name         HWDE Hero Stats Overlay
// @namespace    hwde-hero-overlay
// @version      0.2.6
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var heroes = [], heroDefs = {}, skinDefs = {}, viewMode = 'tsv';
    try { heroDefs = JSON.parse(localStorage.getItem('hwde_hero_defs') || '{}'); } catch (e) {}
    try { skinDefs = JSON.parse(localStorage.getItem('hwde_skin_defs') || '{}'); } catch (e) {}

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
        magicAttack:'magicAttack', magic_attack:'magicAttack',
        armor:'armor',
        magicDefense:'magicDefense', magic_defense:'magicDefense',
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
        if (!raw && typeof def === 'object') {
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
        if (root.hero && typeof root.hero === 'object' && Object.keys(root.hero).length > 30) {
            heroDefs = root.hero;
            try { localStorage.setItem('hwde_hero_defs', JSON.stringify(heroDefs)); } catch (e) {}
        }
        var sMap = root.skin || root.heroSkin || root.skins;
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
        var out = {};
        keys.forEach(function (sId) {
            var def = skinDefs[sId];
            var label = extractSkinLabel(def, sId);
            if (out[label]) label = label + '_' + sId;
            out[label] = { stat: deepFindStat(def, 0) || null, level: skinsObj[sId] || 0 };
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
        return {
            id: h.id,
            hero: NAMES[h.id] || ('Hero #' + h.id),
            level: h.level || 0,
            stars: h.star || 0,
            rank: RANKS[h.color] || ('Color ' + h.color),
            power: h.power || 0,
            skins: buildSkins(h.skins),
            artifacts: buildArtifacts(h.artifacts),
            glyphs: buildGlyphs(h)
        };
    }

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            saveDefs(data);
            var res = (data && data.results) ? data.results : [];
            for (var i = 0; i < res.length; i++) {
                if (res[i].ident === 'heroGetAll' && res[i].result && res[i].result.response) {
                    var raw = res[i].result.response;
                    heroes = Object.keys(raw).map(function (k) { return raw[k]; });
                    heroes.sort(function (a, b) { return (b.power || 0) - (a.power || 0); });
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
            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:300px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';
            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                modeBtn.style.display = open ? 'inline-block' : 'none';
            };
            modeBtn.onclick = function () {
                viewMode = (viewMode === 'tsv') ? 'json' : 'tsv';
                modeBtn.textContent = 'Mode: ' + viewMode.toUpperCase();
                render();
            };
            box.appendChild(btn);
            box.appendChild(modeBtn);
            box.appendChild(area);
            document.body.appendChild(box);
        }
        document.getElementById('hwde-btn').textContent = 'Heroes (' + heroes.length + ')';
        var records = heroes.map(buildHeroRecord);
        if (viewMode === 'json') {
            document.getElementById('hwde-txt').value = JSON.stringify(records, null, 2);
            return;
        }
        var lines = ['ID\tHero\tLvl\tStars\tRank\tPower\tSkins\tArtifacts\tGlyphs'].concat(records.map(function (r) {
            return [r.id, r.hero, r.level, r.stars, r.rank, r.power, JSON.stringify(r.skins), JSON.stringify(r.artifacts), JSON.stringify(r.glyphs)].join(TAB);
        }));
        document.getElementById('hwde-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
