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
    if (!elements.has(id)) {
      const element = createElement(id);
      if (id === 'game') {
        element.width = 960;
        element.height = 540;
        element.getContext = () => null;
      }
      elements.set(id, element);
    }
    return elements.get(id);
  };
  const sandbox = {
    console,
    document: {
      getElementById: getElement,
      querySelectorAll: () => []
    },
    window: {
      addEventListener: () => {}
    },
    localStorage: {
      value: null,
      getItem() { return this.value; },
      setItem(key, value) { this.value = value; }
    },
    requestAnimationFrame: () => {}
  };
  vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  const anchor = '  init();';
  assert.ok(source.includes(anchor), 'Point d’initialisation introuvable');
  const injected = source.replace(anchor, `  globalThis.__lastRider = {
    startMission,
    update,
    interact,
    buyUpgrade,
    missions,
    keys,
    maxHealth,
    maxSpeed,
    get player() { return player; },
    get mission() { return mission; },
    get missionIndex() { return missionIndex; },
    get missionStage() { return missionStage; },
    get pursuers() { return pursuers; },
    get profile() { return profile; },
    get state() { return state; },
    get timeLeft() { return timeLeft; },
    set timeLeft(value) { timeLeft = value; }
  };
${anchor}`);
  vm.runInContext(injected, sandbox);
  return { sandbox, getElement };
}

test('la mission 1 demande de récupérer puis transporter la victime', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startMission(0);
  assert.equal(api.state, 'playing');
  assert.equal(api.missionStage, 'toVictim');
  api.player.x = api.mission.victim.x;
  api.player.z = api.mission.victim.z;
  api.interact();
  assert.equal(api.missionStage, 'toDropoff');
  api.player.x = api.mission.dropoff.x;
  api.player.z = api.mission.dropoff.z;
  api.interact();
  assert.equal(api.state, 'missionComplete');
  assert.equal(api.profile.money, 500);
});

test('l’accélération fait avancer Malik', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startMission(0);
  api.keys.accelerate = true;
  for (let i = 0; i < 60; i++) api.update(1 / 60);
  assert.ok(api.player.speed > 0);
  assert.ok(api.player.z > 0);
});

test('les poursuivants apparaissent après la récupération du témoin', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startMission(1);
  api.player.x = api.mission.victim.x;
  api.player.z = api.mission.victim.z;
  api.interact();
  assert.equal(api.missionStage, 'toDropoff');
  assert.equal(api.pursuers.length, 3);
});

test('le compte à rebours fait échouer la mission 4', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startMission(3);
  api.timeLeft = 0.01;
  api.update(0.02);
  assert.equal(api.state, 'gameOver');
  assert.equal(harness.getElement('game-over-title').textContent, 'DÉFAITE');
});

test('les améliorations consomment l’argent et augmentent les performances', () => {
  const harness = createHarness();
  const api = harness.sandbox.__lastRider;
  api.startMission(0);
  api.profile.money = 2000;
  api.buyUpgrade('engine');
  api.buyUpgrade('bike');
  assert.equal(api.profile.engine, 1);
  assert.equal(api.profile.bike, 'DR500');
  assert.equal(api.profile.money, 0);
  assert.equal(api.maxSpeed(), 52);
});
