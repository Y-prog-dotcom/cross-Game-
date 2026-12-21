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

function createHarness() {
  const elements = new Map();
  const getElement = id => {
    if (!elements.has(id)) elements.set(id, createElement(id));
    return elements.get(id);
  };
  const context2d = new Proxy({}, {
    get: (target, property) => target[property] || (() => {}),
    set: (target, property, value) => { target[property] = value; return true; }
  });
  const canvas = getElement('game');
  canvas.getContext = () => context2d;
  const windowListeners = {};
  let nextFrame = null;
  const sandbox = {
    console,
    document: {
      getElementById: getElement,
      querySelectorAll: () => []
    },
    window: {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      addEventListener: (name, callback) => { (windowListeners[name] ||= []).push(callback); }
    },
    localStorage: {
      value: null,
      getItem() { return this.value; },
      setItem(key, value) { this.value = value; }
    },
    requestAnimationFrame: callback => { nextFrame = callback; }
  };
  vm.createContext(sandbox);
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Script du jeu introuvable');
  const anchor = '      resize();\n      resetRace();';
  assert.ok(match[1].includes(anchor), 'Point d’insertion du test introuvable');
  const source = match[1].replace(anchor, `      globalThis.__crossTest = {
        startRace,
        checkCheckpoints,
        checkpoints,
        pointAtDistance,
        updatePlayer,
        get player() { return player; },
        get state() { return state; },
        set state(value) { state = value; },
        get raceTime() { return raceTime; },
        set raceTime(value) { raceTime = value; }
      };
${anchor}`);
  vm.runInContext(source, sandbox);
  return {
    sandbox,
    getElement,
    windowListeners,
    getNextFrame: () => nextFrame,
    stepFrame: timestamp => {
      assert.equal(typeof nextFrame, 'function', 'Animation arrêtée');
      const callback = nextFrame;
      nextFrame = null;
      callback(timestamp);
    }
  };
}

test('démarre la course et fait avancer le chrono', () => {
  const harness = createHarness();
  harness.getElement('start').dispatch('click');
  let timestamp = 0;
  for (let i = 0; i < 240; i++) {
    timestamp += 16.67;
    harness.stepFrame(timestamp);
  }
  harness.windowListeners.keydown.forEach(callback => callback({ code: 'ArrowUp', preventDefault() {} }));
  for (let i = 0; i < 600; i++) {
    timestamp += 16.67;
    harness.stepFrame(timestamp);
  }
  harness.windowListeners.keyup.forEach(callback => callback({ code: 'ArrowUp' }));
  assert.notEqual(harness.getElement('time').textContent, '00:00.000');
});

test('valide les checkpoints dans l’ordre et termine trois tours', () => {
  const harness = createHarness();
  const api = harness.sandbox.__crossTest;
  api.startRace();
  api.state = 'racing';
  let current = api.player;
  current.x = api.checkpoints[2].x;
  current.y = api.checkpoints[2].y;
  api.checkCheckpoints();
  assert.equal(current.nextCheckpoint, 1);
  const behind = api.pointAtDistance(-20);
  current.x = behind.x;
  current.y = behind.y;
  api.updatePlayer(0);
  assert.equal(current.raceDistance, 0);
  api.startRace();
  api.state = 'racing';
  api.raceTime = 83.2;
  for (let lap = 0; lap < 3; lap++) {
    for (let checkpoint = 1; checkpoint < 8; checkpoint++) {
      current = api.player;
      current.x = api.checkpoints[checkpoint].x;
      current.y = api.checkpoints[checkpoint].y;
      api.checkCheckpoints();
    }
    current = api.player;
    current.x = api.checkpoints[0].x;
    current.y = api.checkpoints[0].y;
    api.checkCheckpoints();
  }
  assert.equal(api.state, 'finished');
  assert.equal(harness.getElement('result').classList.contains('hidden'), false);
  assert.equal(harness.getElement('result-time').textContent, 'Temps : 01:23.200');
});
