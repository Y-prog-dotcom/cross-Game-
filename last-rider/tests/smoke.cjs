const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createElement(id) {
  const listeners = {};
  const classes = new Set();
  return {
    id,
    textContent: '',
    style: {},
    dataset: {},
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      toggle: (name, force) => force ? classes.add(name) : classes.delete(name),
      contains: name => classes.has(name)
    },
    addEventListener: (name, callback) => { (listeners[name] ||= []).push(callback); },
    dispatch: (name, event = {}) => (listeners[name] || []).forEach(callback => callback({ cancelable: false, preventDefault() {}, ...event }))
  };
}

function createContext2d() {
  return new Proxy({}, {
    get: (target, property) => target[property] || (() => {}),
    set: (target, property, value) => { target[property] = value; return true; }
  });
}

function createCanvas() {
  const canvas = createElement('canvas');
  canvas.width = 0;
  canvas.height = 0;
  canvas.getContext = () => createContext2d();
  return canvas;
}

function createHarness() {
  const elements = new Map();
  const getElement = id => {
    if (!elements.has(id)) {
      const element = id === 'game' ? createCanvas() : createElement(id);
      if (id === 'moto-sprite') {
        element.complete = true;
        element.naturalWidth = 331;
        element.naturalHeight = 284;
      }
      elements.set(id, element);
    }
    return elements.get(id);
  };
  const windowListeners = {};
  const sandbox = {
    console,
    document: {
      getElementById: getElement,
      createElement: tag => tag === 'canvas' ? createCanvas() : createElement(tag),
      querySelectorAll: () => []
    },
    window: {
      addEventListener: (name, callback) => { (windowListeners[name] ||= []).push(callback); }
    },
    localStorage: {
      value: null,
      getItem() { return this.value; },
      setItem(key, value) { this.value = value; }
    },
    requestAnimationFrame: () => {}
  };
  vm.createContext(sandbox);
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Script LAST RIDER introuvable');
  const anchor = '      buildLayers();';
  assert.ok(match[1].includes(anchor), 'Point d’insertion du test introuvable');
  const source = match[1].replace(anchor, `      globalThis.__lastRider = {
        startRace,
        update,
        GROUND_Y,
        TRACK_LENGTH,
        get keys() { return keys; },
        get obstacles() { return obstacles; },
        get player() { return player; },
        get rival() { return rival; },
        get state() { return state; },
        set state(value) { state = value; },
        get raceTime() { return raceTime; },
        set raceTime(value) { raceTime = value; }
      };
${anchor}`);
  vm.runInContext(source, sandbox);
  return { sandbox, getElement, windowListeners };
}

test('le saut décolle puis ramène la moto au sol', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startRace();
  api.state = 'racing';
  const player = api.player;
  api.keys.jump = true;
  api.update(0.016);
  assert.equal(player.onGround, false);
  assert.ok(player.vy < 0);
  api.keys.jump = false;
  for (let i = 0; i < 120; i++) api.update(0.016);
  assert.equal(player.onGround, true);
  assert.equal(player.y, api.GROUND_Y);
});

test('un impact au sol retire de la vie et réduit la vitesse', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startRace();
  api.state = 'racing';
  const player = api.player;
  const obstacle = api.obstacles[0];
  player.worldX = obstacle.x;
  player.y = api.GROUND_Y;
  player.speed = 400;
  player.invulnerable = 0;
  api.update(0);
  assert.equal(player.health, 75);
  assert.equal(obstacle.hit, true);
  assert.ok(player.speed < 400);
});

test('franchir la ligne de finish fait gagner la course', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startRace();
  api.state = 'racing';
  api.raceTime = 42.5;
  api.player.worldX = api.TRACK_LENGTH;
  api.update(0);
  assert.equal(api.state, 'finished');
  assert.equal(harness.getElement('result-title').textContent, 'VICTOIRE');
  assert.equal(harness.getElement('result').classList.contains('hidden'), false);
});

test('le rival peut remporter la course', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startRace();
  api.state = 'racing';
  api.rival.worldX = api.TRACK_LENGTH;
  api.update(0);
  assert.equal(api.state, 'finished');
  assert.equal(harness.getElement('result-title').textContent, 'DÉFAITE');
});
