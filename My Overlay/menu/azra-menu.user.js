// ==UserScript==
// @name         HWH Azra Menu
// @namespace    HWH_AzraMenu
// @version      1.0.0
// @description  Group custom HWH tools in a collapsible Azra submenu
// @match        https://www.hero-wars.com/*
// @match        https://www.hero-wars.cn/*
// @match        https://apps-1701433570146040.apps.fbsbx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const TOOL_IDS = [
        'hwh-soul-farm-btn', 'hwh-dungeon-progress-btn', 'hwh-campaign-progress-btn',
        'hwh-arena-helper-btn', 'hwh-grand-arena-helper-btn', 'hwh-f2p-advisor-btn'
    ];
    let expanded = false;

    function syncMenu() {
        const menu = document.querySelector('.scriptMenu_conteiner');
        const sockets = menu?.querySelectorAll('.scriptMenu_btnSocket');
        const socket = sockets?.[sockets.length - 1];
        if (!socket) return;
        let group = document.getElementById('hwh-azra-menu');
        if (!group) {
            group = document.createElement('div');
            group.id = 'hwh-azra-menu';
            group.style.cssText = 'width:100%;';
            const row = document.createElement('div');
            row.className = 'scriptMenu_btnRow';
            const button = document.createElement('div');
            button.id = 'hwh-azra-menu-btn';
            button.className = 'scriptMenu_btnGap green';
            button.title = 'Expand or collapse Azra tools';
            button.setAttribute('role', 'button');
            button.setAttribute('tabindex', '0');
            button.setAttribute('aria-controls', 'hwh-azra-tools');
            button.setAttribute('aria-expanded', String(expanded));
            const plate = document.createElement('div');
            plate.className = 'scriptMenu_btnPlate green';
            plate.textContent = 'Azra';
            button.appendChild(plate);
            row.appendChild(button);
            group.appendChild(row);
            const tools = document.createElement('div');
            tools.id = 'hwh-azra-tools';
            tools.style.cssText = 'padding:0 0 0 10px;';
            tools.style.display = expanded ? 'block' : 'none';
            group.appendChild(tools);
            const toggle = (event) => {
                event.stopPropagation();
                expanded = !expanded;
                tools.style.display = expanded ? 'block' : 'none';
                button.setAttribute('aria-expanded', String(expanded));
            };
            button.onclick = toggle;
            button.onkeydown = (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle(event);
                }
            };
            socket.appendChild(group);
        }
        if (group.parentElement !== socket) socket.appendChild(group);
        const tools = group.querySelector('#hwh-azra-tools');
        for (const id of TOOL_IDS) {
            const button = document.getElementById(id);
            const row = button?.parentElement;
            if (row && row.parentElement !== tools) tools.appendChild(row);
        }
    }

    // Also handles tools loaded later and HWH rebuilding its menu.
    setInterval(syncMenu, 500);
})();
