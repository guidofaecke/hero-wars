// ==UserScript==
// @name         HWDE Titan Stats Overlay
// @namespace    hwde-titan-overlay
// @version      0.0.1
// @match        https://hero-wars.com*
// @match        https://hero-wars.cn*
// @match        https://fbsbx.com*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    var NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
    var titans = [], spirits = {}, teams = {}, titanDefs = {}, skinDefs = {}, viewMode = 'tsv';
    try { titanDefs = JSON.parse(localStorage.getItem('hwde_titan_defs') || '{}'); } catch (e) {}
    try { skinDefs = JSON.parse(localStorage.getItem('hwde_skin_defs') || '{}'); } catch (e) {}

    var TITAN_INFO = {
        4000:{name:'Sigurd',el:'Water'}, 4001:{name:'Nova',el:'Water'},
        4002:{name:'Mairi',el:'Water'}, 4003:{name:'Hyperion',el:'Water'},
        4010:{name:'Moloch',el:'Fire'}, 4011:{name:'Vulcan',el:'Fire'},
        4012:{name:'Ignis',el:'Fire'}, 4013:{name:'Araji',el:'Fire'},
        4020:{name:'Angus',el:'Earth'}, 4021:{name:'Sylva',el:'Earth'},
        4022:{name:'Avalon',el:'Earth'}, 4023:{name:'Eden',el:'Earth'},
        4030:{name:'Amon',el:'Light'}, 4031:{name:'Iyari',el:'Light'},
        4032:{name:'Rigel',el:'Light'}, 4033:{name:'Solaris',el:'Light'},
        4040:{name:'Keros',el:'Darkness'}, 4041:{name:'Mort',el:'Darkness'},
        4042:{name:'Brustar',el:'Darkness'}, 4043:{name:'Tenebris',el:'Darkness'},
        4050:{name:'Tidus',el:'Water'}, 4051:{name:'Asherona',el:'Fire'},
        4052:{name:'Verdoc',el:'Earth'}, 4053:{name:'Pyro',el:'Fire'},
        4054:{name:'Lumira',el:'Light'}, 4055:{name:'Umbra',el:'Darkness'}
    };
    var SPIRIT_NAMES = {
        1:'Water', 2:'Fire', 3:'Earth', 4:'Light', 5:'Darkness'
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
