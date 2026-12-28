// ==UserScript==
// @name         HWDE Grand Arena Opponent Overlay
// @namespace    hwde-ga-opp-overlay
// @version      0.0.5
// @match			https://www.hero-wars.com/*
// @match			https://www.hero-wars.cn/*
// @match			https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var opponents = {}, lastRawGaDebug = '';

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

    var PET_NAMES = {
        6000:'Fenris', 6001:'Oliver', 6002:'Merlin', 6003:'Mara', 6004:'Cain',
        6005:'Albus', 6006:'Axel', 6007:'Biscuit', 6008:'Khorus', 6009:'Vex',
        6011:'Robin'
    };

    var RANKS = {
        1:'White',2:'Green',3:'Green+1',4:'Blue',5:'Blue+1',6:'Blue+2',
        7:'Violet',8:'Violet+1',9:'Violet+2',10:'Violet+3',
        11:'Orange',12:'Orange+1',13:'Orange+2',14:'Orange+3',15:'Orange+4',
        16:'Red',17:'Red+1',18:'Red+2'
    };

    function formatUnit(u) {
        if (!u || typeof u !== 'object') return null;
        var isPet = (u.type === 'pet') || (Number(u.id) >= 6000 && Number(u.id) < 7000);
        if (isPet) {
            return {
                isPet: true,
                id: u.id,
                pet: PET_NAMES[u.id] || ('Pet #' + u.id),
                level: u.level || 0,
                stars: u.star || 0,
                rank: RANKS[u.color] || ('Color ' + u.color)
            };
        }
        return {
            isPet: false,
            id: u.id,
            hero: HERO_NAMES[u.id] || ('Hero #' + u.id),
            level: u.level || 0,
            stars: u.star || 0,
            rank: RANKS[u.color] || ('Color ' + u.color)
        };
    }

    function formatBanner(bObj) {
        if (!bObj || typeof bObj !== 'object') return null;
        var rawSlots = Array.isArray(bObj.slots)
            ? bObj.slots
            : (bObj.slots && typeof bObj.slots === 'object' ? Object.values(bObj.slots) : []);
        var slotHeroes = rawSlots.map(function (hid) {
            return { id: Number(hid), hero: HERO_NAMES[hid] || ('Hero #' + hid) };
        });
        return {
            bannerId: bObj.id,
            patternHeroes: slotHeroes
        };
    }

    function formatGaTeam(unitArr, bannerObj, teamIdx) {
        if (!Array.isArray(unitArr)) {
            return { teamNumber: teamIdx + 1, hidden: true, teamPet: null, warFlag: null, heroes: [] };
        }
        var heroList = [];
        var teamPet = null;
        unitArr.forEach(function (u) {
            var parsed = formatUnit(u);
            if (!parsed) return;
            if (parsed.isPet) {
                delete parsed.isPet;
                teamPet = parsed;
            } else {
                delete parsed.isPet;
                heroList.push(parsed);
            }
        });
        return {
            teamNumber: teamIdx + 1,
            hidden: false,
            teamPet: teamPet,
            warFlag: formatBanner(bannerObj),
            heroes: heroList
        };
    }

    function ingestOpponentEntry(entry, fallbackId) {
        if (!entry || typeof entry !== 'object') return false;
        var uid = String(entry.userId || (entry.user && entry.user.id) || entry.id || fallbackId || '');
        if (!uid || (window.__hwdeMyUid && uid === window.__hwdeMyUid)) return false;

        var rawTeams = Array.isArray(entry.heroes) ? entry.heroes : null;
        if (!rawTeams || !rawTeams.length || !Array.isArray(rawTeams[0])) return false;

        var bannersArr = Array.isArray(entry.banners) ? entry.banners : [];
        var teamsList = [];
        for (var t = 0; t < 3; t++) {
            if (rawTeams[t]) {
                teamsList.push(formatGaTeam(rawTeams[t], bannersArr[t] || null, t));
            } else {
                teamsList.push({ teamNumber: t + 1, hidden: true, teamPet: null, warFlag: null, heroes: [] });
            }
        }

        var uInfo = (entry.user && typeof entry.user === 'object') ? entry.user : {};
        opponents[uid] = {
            userId: uid,
            name: uInfo.name || entry.name || ('Player #' + uid),
            serverId: uInfo.serverId || null,
            rank: Number(entry.place || entry.rank || 0) || null,
            clan: uInfo.clanTitle || entry.clanName || null,
            totalPower: Number(entry.power || entry.totalPower || 0) || null,
            teams: teamsList
        };
        return true;
    }

    function scanPayloadObject(obj, labelHint) {
        if (!obj || typeof obj !== 'object') return false;
        var updated = false;
        var pool = obj.enemies || obj.opponents || obj.targets || obj.users || obj.players || obj;
        if (Array.isArray(pool)) {
            pool.forEach(function (e) { if (ingestOpponentEntry(e)) updated = true; });
        } else if (pool && typeof pool === 'object') {
            if (ingestOpponentEntry(pool)) {
                updated = true;
            } else {
                Object.keys(pool).forEach(function (k) {
                    if (ingestOpponentEntry(pool[k], k)) updated = true;
                });
            }
        }
        return updated;
    }

    var origJsonParse = JSON.parse;

    function parse(text) {
        if (!text || typeof text !== 'string') return;
        try {
            var data = origJsonParse(text);
            var res = (data && data.results) ? data.results : [];
            var updated = false;
            for (var i = 0; i < res.length; i++) {
                var item = res[i];
                if (!item || !item.result || !item.result.response) continue;
                var resp = item.result.response;
                var ident = String(item.ident || '');
                var low = ident.toLowerCase();

                if (ident === 'userGetInfo' && resp.id) {
                    var reqUid = (item.args && item.args.userId) ? String(item.args.userId) : '';
                    if (!reqUid) {
                        window.__hwdeMyUid = String(resp.id);
                    } else if (ingestOpponentEntry(resp, reqUid)) {
                        updated = true;
                    }
                } else if (low.indexOf('arena') !== -1 || low.indexOf('league') !== -1 ||
                           low.indexOf('enemy') !== -1 || low.indexOf('opponent') !== -1 ||
                           low.indexOf('body') !== -1 || (item.args && item.args.userId)) {
                    if (scanPayloadObject(resp, ident)) updated = true;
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

    if (window.fetch) {
        var origFetch = window.fetch;
        window.fetch = function () {
            return origFetch.apply(this, arguments).then(function (response) {
                try {
                    response.clone().text().then(function (txt) { parse(txt); });
                } catch (e) {}
                return response;
            });
        };
    }

    function render() {
        if (window.top !== window.self || !document.body) return;
        var box = document.getElementById('hwde-ga-box');
        if (!box) {
            box = document.createElement('div');
            box.setAttribute('id', 'hwde-ga-box');
            box.style.cssText = 'position:fixed;bottom:10px;left:655px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';

            var btn = document.createElement('button');
            btn.setAttribute('id', 'hwde-ga-btn');
            btn.textContent = 'GA Opponents (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';

            var clearBtn = document.createElement('button');
            clearBtn.setAttribute('id', 'hwde-ga-clr');
            clearBtn.textContent = 'Clear';
            clearBtn.style.cssText = 'display:none;margin-left:6px;cursor:pointer;';
            clearBtn.onclick = function () { opponents = {}; render(); };

            var area = document.createElement('textarea');
            area.setAttribute('id', 'hwde-ga-txt');
            area.readOnly = true;
            area.style.cssText = 'display:none;width:760px;height:320px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';

            btn.onclick = function () {
                var open = area.style.display === 'none';
                area.style.display = open ? 'block' : 'none';
                clearBtn.style.display = open ? 'inline-block' : 'none';
            };

            box.appendChild(btn);
            box.appendChild(clearBtn);
            box.appendChild(area);
            document.body.appendChild(box);
        }

        var list = Object.keys(opponents).map(function (k) { return opponents[k]; });
        list.sort(function (a, b) { return (a.rank || 99999) - (b.rank || 99999); });
        document.getElementById('hwde-ga-btn').textContent = 'GA Opponents (' + list.length + ')';

        if (!list.length) {
            document.getElementById('hwde-ga-txt').value = 'Open Grand Arena to capture all visible opponents before fighting.';
            return;
        }
        document.getElementById('hwde-ga-txt').value = JSON.stringify(list, null, 2);
    }
    setInterval(render, 1000);
})();
