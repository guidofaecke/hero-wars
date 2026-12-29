const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, 'azra-menu.user.js'), 'utf8');

function harness() {
    class Element {
        constructor() { this.children = []; this.style = {}; this.attributes = {}; }
        appendChild(child) {
            if (child.parentElement) child.parentElement.children =
                child.parentElement.children.filter((item) => item !== child);
            child.parentElement = this;
            this.children.push(child);
        }
        setAttribute(key, value) { this.attributes[key] = value; }
        querySelector(selector) { return find(this, selector.slice(1)); }
    }
    function find(root, id) {
        return root.id === id ? root : root.children.map((child) => find(child, id)).find(Boolean) || null;
    }
    const root = new Element();
    let socket = new Element();
    root.appendChild(socket);
    const menu = { querySelectorAll: () => [socket] };
    let tick;
    vm.runInNewContext(source, {
        document: {
            querySelector: () => menu,
            getElementById: (id) => find(root, id),
            createElement: () => new Element()
        },
        setInterval: (callback) => { tick = callback; }
    });
    const add = (id) => {
        const row = new Element(), button = new Element();
        button.id = id;
        row.appendChild(button);
        socket.appendChild(row);
        return { row, button };
    };
    return {
        tick: () => tick(), add, find: (id) => find(root, id),
        rebuild: () => {
            root.children = [];
            socket = new Element();
            root.appendChild(socket);
        }
    };
}

test('groups only custom tools, preserves handlers, and starts collapsed', () => {
    const env = harness();
    const tool = env.add('hwh-dungeon-progress-btn');
    const builtIn = env.add('hwh-built-in');
    const handler = () => {};
    tool.button.onclick = handler;
    env.tick();
    const tools = env.find('hwh-azra-tools');
    assert.equal(tools.style.display, 'none');
    assert.equal(tool.row.parentElement, tools);
    assert.notEqual(builtIn.row.parentElement, tools);
    assert.equal(tool.button.onclick, handler);
    env.tick();
    assert.equal(tools.children.length, 1);
});

test('toggle and keyboard work and late tools are grouped', () => {
    const env = harness();
    env.tick();
    const toggle = env.find('hwh-azra-menu-btn');
    const event = { stopPropagation() {}, preventDefault() {}, key: 'Enter' };
    toggle.onclick(event);
    assert.equal(env.find('hwh-azra-tools').style.display, 'block');
    assert.equal(toggle.attributes['aria-expanded'], 'true');
    const late = env.add('hwh-f2p-advisor-btn');
    env.tick();
    assert.equal(late.row.parentElement, env.find('hwh-azra-tools'));
    toggle.onkeydown(event);
    assert.equal(env.find('hwh-azra-tools').style.display, 'none');
});

test('rebuild recreates the submenu preserving expansion', () => {
    const env = harness();
    env.tick();
    env.find('hwh-azra-menu-btn').onclick({ stopPropagation() {} });
    env.rebuild();
    const tool = env.add('hwh-arena-helper-btn');
    env.tick();
    assert.equal(env.find('hwh-azra-tools').style.display, 'block');
    assert.equal(tool.row.parentElement, env.find('hwh-azra-tools'));
});
