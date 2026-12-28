// ==UserScript==
// @name         HWDE Hero Stats Overlay
// @namespace    hwde-hero-overlay
// @version      0.1.0
// @match        https://hero-wars.com*
// @match        https://*://*
// @match        https://hero-wars.cn*
// @match        https://*://*
// @match        https://fbsbx.com*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var heroes = [];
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

    function parse(text) {
        if (!text || text.indexOf('heroGetAll') === -1) return;
        try {
            var res = JSON.parse(text).results || [];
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
            box.id = 'hwde-box';
            box.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px;font:12px monospace;';
            var btn = document.createElement('button');
            btn.id = 'hwde-btn';
            btn.textContent = 'Heroes (0)';
            btn.style.cssText = 'cursor:pointer;font-weight:bold;';
            var txt = document.createElement('textarea');
            txt.id = 'hwde-txt';
            txt.readOnly = true;
            txt.style.cssText = 'display:none;width:620px;height:300px;margin-top:6px;background:#020617;color:#cbd5e1;white-space:pre;';
            btn.onclick = function () { txt.style.display = txt.style.display === 'none' ? 'block' : 'none'; };
            box.appendChild(btn);
            box.appendChild(txt);
            document.body.appendChild(box);
        }
        document.getElementById('hwde-btn').textContent = 'Heroes (' + heroes.length + ')';
        var lines = ['ID\tHero\tLvl\tStars\tColor\tPower\tSkins\tArtifacts\tGlyphs'].concat(heroes.map(function (h) {
            return [h.id, NAMES[h.id] || ('Hero #' + h.id), h.level, h.star, h.color, h.power, JSON.stringify(h.skins || {}), JSON.stringify(h.artifacts || {}), JSON.stringify(h.runes || {})].join(TAB);
        }));
        document.getElementById('hwde-txt').value = lines.join(NL);
    }
    setInterval(render, 1000);
})();
