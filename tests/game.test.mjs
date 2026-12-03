import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Exercise the shipped offline bundle against the actual page's element IDs.
// Canvas calls are stubbed: pixel appearance is reviewed in the browser.
function game() {
  const events = new Map(),
    intervals = new Map();
  let nextTimer = 1,
    frame,
    draws = 0;
  const context = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "createLinearGradient" || key === "createRadialGradient"
          ? () => ({ addColorStop() {} })
          : () => {
              draws++;
            },
      set: () => true,
    },
  );
  class Element {
    constructor(tag = "") {
      this.tag = tag;
      this.value = "";
      this.textContent = "";
      this.dataset = {};
      this.disabled = false;
      this.checked = true;
      this.children = [];
      this.listeners = new Map();
      this.attributes = {};
      this.classList = {
        toggle: (name, on) => {
          this[name] = on;
        },
      };
    }
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    }
    setAttribute(key, value) {
      this.attributes[key] = value;
    }
    closest(selectors) {
      return selectors.split(',').map(s => s.trim()).includes(this.tag) ? this : null;
    }
    getContext() {
      return context;
    }
    fire(type) {
      if (!this.disabled) this.listeners.get(type)?.({ target: this });
    }
  }
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const elements = new Map(
    [...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, new Element()]),
  );
  for (const name of ["red", "cyan"])
    elements.get(`health-${name}`).children = Array.from(
      { length: 5 },
      () => new Element(),
    );
  elements.get("game").width = elements.get("game").height = 768;
  elements.get("game3d").width = 720;
  elements.get("game3d").height = 400;
  const sandbox = {
    Element,
    console: { log() {}, warn() {} },
    performance: { now: () => 1000 },
    setTimeout() {},
    requestAnimationFrame(fn) {
      frame = fn;
    },
    document: {
      readyState: "complete",
      createElement: () => new Element(),
      getElementById(id) {
        assert.ok(elements.has(id), `Missing element: ${id}`);
        return elements.get(id);
      },
    },
    window: {
      addEventListener(type, fn) {
        events.set(type, fn);
      },
      setInterval(fn) {
        const id = nextTimer++;
        intervals.set(id, fn);
        return id;
      },
      clearInterval(id) {
        intervals.delete(id);
      },
      open() {},
    },
  };
  vm.runInNewContext(
    readFileSync(new URL("../dist/bundle.js", import.meta.url), "utf8"),
    sandbox,
  );
  return {
    el: (id) => elements.get(id),
    click: (id) => elements.get(id).fire("click"),
    key(key, editing = false) {
      events.get("keydown")({
        key,
        target: new Element(typeof editing === 'string' ? editing : editing ? "textarea" : ""),
        preventDefault() {},
      });
    },
    tick() {
      for (const fn of [...intervals.values()]) fn();
    },
    draw() {
      frame();
      return draws;
    },
    intervals,
  };
}

test("play, pause, step, ten ticks and reset keep telemetry in sync", () => {
  const g = game();
  assert.equal(g.el("tick-count").textContent, "0000");
  assert.equal(g.el("arena-state").textContent, "STANDBY");
  assert.ok(g.draw() > 0);
  g.click("btn-play");
  assert.equal(g.el("arena-state").textContent, "LIVE");
  assert.equal(g.intervals.size, 1);
  g.tick();
  g.click("btn-pause");
  assert.equal(g.intervals.size, 0);
  assert.equal(g.el("arena-state").textContent, "PAUSED");
  g.click("btn-step");
  assert.equal(g.el("tick-count").textContent, "0003");
  g.click("btn-test");
  assert.equal(g.el("tick-count").textContent, "0013");
  g.click("btn-reset");
  assert.equal(g.el("tick-count").textContent, "0000");
  assert.equal(g.el("hp-red").textContent, 5);
  assert.equal(g.el("result-overlay").hidden, true);
  g.draw();
});

test("typing shortcuts in an AI editor does not control or reset the game", () => {
  const g = game();
  g.click("btn-test");
  for (const key of ["r", "a", "s", " "]) g.key(key, true);
  assert.equal(g.el("tick-count").textContent, "0010");
  assert.equal(g.intervals.size, 0);
  g.key("s");
  assert.equal(g.el("tick-count").textContent, "0011");
  g.key("r");
  assert.equal(g.el("tick-count").textContent, "0000");
});

test('letter shortcuts work after button focus without hijacking native Space', () => {
  const g = game();
  g.key('s', 'button'); assert.equal(g.el('tick-count').textContent, '0001');
  g.key('r', 'button'); assert.equal(g.el('tick-count').textContent, '0000');
  g.key(' ', 'button'); assert.equal(g.intervals.size, 0);
  g.key('a', 'button'); assert.equal(g.intervals.size, 1);
});

test("invalid AI leaves the match intact; valid AI respects auto play", () => {
  const g = game();
  g.click("btn-test");
  g.el("ai1").value = "{";
  g.click("btn-apply");
  assert.ok(g.el("error").textContent);
  assert.equal(g.el("tick-count").textContent, "0010");
  g.el("ai1").value = JSON.stringify({
    name: "Wait",
    rules: [{ if: "else", do: "WAIT" }],
  });
  g.el("auto-play").checked = false;
  g.click("btn-apply");
  assert.equal(g.el("tick-count").textContent, "0000");
  assert.equal(g.intervals.size, 0);
  g.el("auto-play").checked = true;
  g.click("btn-apply");
  assert.equal(g.intervals.size, 1);
  assert.equal(g.el("arena-state").textContent, "LIVE");
});

test("presets and camera selection remain functional", () => {
  const g = game();
  g.el("auto-play").checked = false;
  for (const value of ["aggressive", "runner", "ambush"]) {
    g.el("enemy-preset").value = value;
    g.el("enemy-preset").fire("change");
    assert.ok(JSON.parse(g.el("ai2").value).rules.length > 4);
  }
  g.el("ai2").fire("input");
  assert.equal(g.el("enemy-preset").value, "custom");
  g.el("fp-cyan").fire("change");
  assert.equal(g.el("camera-name").textContent, "CYAN");
  g.draw();
  g.el("fp-red").fire("change");
  assert.equal(g.el("camera-name").textContent, "RED");
  g.draw();
});

test("draw at the tick limit stops playback, shows the result and can reset", () => {
  const g = game();
  for (const id of ["ai1", "ai2"])
    g.el(id).value = JSON.stringify({ rules: [{ if: "else", do: "WAIT" }] });
  g.click("btn-apply");
  for (let i = 0; i < 999; i++) g.tick();
  assert.equal(g.el("tick-count").textContent, "1000");
  assert.equal(g.el("result-overlay").hidden, false);
  assert.equal(g.el("result-title").textContent, "DRAW GAME");
  assert.equal(g.intervals.size, 0);
  assert.equal(g.el("btn-play").disabled, true);
  g.click('btn-dismiss-result');
  assert.equal(g.el('result-overlay').hidden, true);
  assert.equal(g.el('tick-count').textContent, '1000');
  assert.equal(g.el('arena-state').textContent, 'COMPLETE');
  g.click("btn-reset");
  assert.equal(g.el("result-overlay").hidden, true);
  assert.equal(g.el("btn-play").disabled, false);
  g.click('btn-apply');
  for (let i = 0; i < 999; i++) g.tick();
  assert.equal(g.el('result-overlay').hidden, false);
});
