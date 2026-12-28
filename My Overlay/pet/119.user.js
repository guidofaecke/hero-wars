// ==UserScript==
// @name         HWDE Pet Stats Overlay
// @namespace    hwde-pet-overlay
// @version      0.0.6
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var pets = [], petDefs = {}, viewMode = 'json';
    try { petDefs = JSON.parse(localStorage.getItem('hwde_pet_defs4') || '{}'); } catch (e) {}

    var PET_NAMES = {
        6000:'Fenris', 6001:'Oliver', 6002:'Merlin', 6003:'Mara', 6004:'Cain',
        6005:'Albus', 6006:'Axel', 6007:'Biscuit', 6008:'Khorus', 6009:'Vex',
        6011:'Robin'
    };

    var HERO_NAMES = {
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
        7:'Violet',8:'Violet+1',9:'Violet+2',10:'Violet+3'
    };

    function savePetDefs(obj) {
        if (!obj || typeof obj !== 'object') return;
        var root = (obj.lib && typeof obj.lib === 'object') ? obj.lib : obj;
        var cleanKeys = Object.keys(root).filter(function (k) {
            return k.indexOf('/') === -1 && k.indexOf('.') === -1;
        });
        var found = false;
        cleanKeys.forEach(function (k) {
            var low = k.toLowerCase();
            if ((low.indexOf('pet') !== -1 || low === 'level' || low === 'inventoryitem' || low === 'rule' || low === 'enum') &&
                root[k] && typeof root[k] === 'object') {
                petDefs[k] = root[k];
                found = true;
            }
        });
        if (cleanKeys.length > 20 && root.pet && root.level) {
            petDefs._libKeys = cleanKeys;
            found = true;
        }
        if (found) {
            try { localStorage.setItem('hwde_pet_defs4', JSON.stringify(petDefs)); } catch (e) {}
        }
    }

    var origJsonParse = JSON.parse;
    JSON.parse = function () {
        var out = origJsonParse.apply(this, arguments);
        if (out && typeof out === 'object') {
            try { savePetDefs(out); } catch (e) {}
        }
        return out;
    };

    function getPetNextLevelCost(p) {
        var curLvl = p.level || 0;
        if (curLvl >= 130) return null;
        var petLvlTbl = (petDefs.level && petDefs.level.pet) || {};
        var curEntry = petLvlTbl[curLvl] || petLvlTbl[String(curLvl)] || null;
        var nextEntry = petLvlTbl[curLvl + 1] || petLvlTbl[String(curLvl + 1)] || null;
        if (!curEntry || !nextEntry) return null;
        var curExp = (typeof p.exp === 'number' && p.exp >= curEntry.exp) ? p.exp : curEntry.exp;
        var neededPotions = Math.max(0, nextEntry.exp - curExp);
        return {
            consumable: { '85': neededPotions },
            petPotionsNeeded: neededPotions
        };
    }

    function buildPetRecord(p) {
        var patronId = p.patronHeroId || p.heroId || p.patron || null;
        var patronName = patronId ? (HERO_NAMES[patronId] || ('Hero #' + patronId)) : null;
        var lvl = p.level || 0;
        var color = p.color || 1;
        return {
            id: p.id,
            pet: PET_NAMES[p.id] || ('Pet #' + p.id),
            level: lvl,
            stars: p.star || 0,
            rank: RANKS[color] || ('Color ' + color),
            power: p.power || 0,
            nextLevelCost: getPetNextLevelCost(p),
            nextRankTarget: (color < 10) ? (RANKS[color + 1] || ('Color ' + (color + 1))) : null,
            gems: p.gems || p.stones || p.slots || null,
            patronHero: patronName,
            patronHeroId: patronId
        };
    }

    var lastPetDebug = '';

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            savePetDefs(data);
            var res = (data && data.results) ? data.results : [];
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                if (item.ident === 'userGetInfo' && resp.id) {
                    window.__hwdeMyUid = String(resp.id);
                } else if (item.ident && String(item.ident).toLowerCase().indexOf('pet') !== -1) {
                    var reqUser = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (reqUser && window.__hwdeMyUid && reqUser !== window.__hwdeMyUid) continue;
                    lastPetDebug = item.ident + ': ' + JSON.stringify(resp).slice(0, 600);
                    var raw = resp.pets || resp;
                    if (raw && typeof raw === 'object') {
                        var list = Object.keys(raw).map(function (k) {
                            var entry = raw[k];
                            if (!entry || typeof entry !== 'object') return null;
                            if (entry.id === undefined && !isNaN(Number(k))) {
                                entry.id = Number(k);
                            }
                            return entry;
                        }).filter(function (entry) {
                            return entry && (entry.level !== undefined || entry.star !== undefined || entry.color !== undefined);
                        });
                        if (list.length) {
                            pets = list;
                            pets.sort(function (a, b) { return (b.power || 0) - (a.power || 0); });
                        }
                    }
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
        var box = document.getElementById('hwde-pet-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-pet-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:215px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';
            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-pet-btn');
            btn.textContent = 'Pets (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';
            var modeBtn = document.createElement('button');
            modeBtn.setAttribute('id', 'hwde-pet-mode');
            modeBtn.textContent = 'Mode: JSON';
            modeBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';
            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-pet-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:280px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';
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
        document.getElementById('hwde-pet-btn').textContent = 'Pets (' + pets.length + ')';
        if (!pets.length) {
            document.getElementById('hwde-pet-txt').value = lastPetDebug || 'No pet payload captured yet. Try opening the Pet Sanctuary in-game.';
            return;
        }
        var records = pets.map(buildPetRecord);
        if (viewMode === 'json') {
            var pGear = (petDefs.inventoryItem && petDefs.inventoryItem.petGear) || {};
            var firstGearKey = Object.keys(pGear).shift();
            var p6001 = (petDefs.pet && petDefs.pet['6001']) || null;
            document.getElementById('hwde-pet-txt').value = JSON.stringify({
                petGearKeysCount: Object.keys(pGear).length,
                samplePetGear: firstGearKey ? pGear[firstGearKey] : null,
                sampleOliverDef: p6001,
                pets: records
            }, null, 2);
            return;
        }
        var lines = ['ID\tPet\tLvl\tStars\tRank\tPower\tNextLvlCost\tNextRank\tPatronHero'].concat(records.map(function (r) {
            return [r.id, r.pet, r.level, r.stars, r.rank, r.power, JSON.stringify(r.nextLevelCost), r.nextRankTarget || '-', r.patronHero || '-'].join(TAB);
        }));
        document.getElementById('hwde-pet-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
