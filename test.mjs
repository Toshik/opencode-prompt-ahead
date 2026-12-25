import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { compileFunction } from "node:vm"

const mocks = {
  "@opencode/plugin": { defineWindow: fn => fn },
  "@opencode/ui": {
    col: (_, items) => items, row: (_, items) => items, select: o => o,
    text: t => t, switch: o => o, iconButton: o => o,
  },
}
const module = {}
const load = compileFunction(readFileSync(new URL("./gui/init.js", import.meta.url), "utf8"), ["module", "require"])
load(module, id => mocks[id])
const setup = module.exports

function fixture(legacy = false) {
  const signal = () => ({ Connect(fn) { this.fire = fn } })
  const value = (_, v) => ({
    Changed: signal(), Get: () => v, Set(x) { v = x; this.Changed.fire?.(x) },
  })
  const session = { id: "a", serverId: "local" }
  const events = {}
  const requests = []
  const composer = {
    Active: () => true, Focused: () => true, Composing: () => false, Picker: () => null,
    TextChanged: signal(), Text: () => composer.input, input: "", ghost: "",
    Model: () => ({ providerId: "local", modelId: "main" }),
    SetGhostText(t) { this.ghost = t }, ClearGhostText() { this.ghost = "" },
    InsertText(t) { this.input += t }, Focus() {},
  }
  const services = {
    App: legacy ? {} : { Route() {} },
    Composer: composer, Store: { Value: value, Memory: value },
    Sessions: { Routed: () => session, RoutedChanged: signal() },
    Models: { List: () => [{ providerId: "p", modelId: "fast/v1", name: "Fast" }] },
    Server: {
      EncodeUri: encodeURIComponent,
      OnEvent: key => events[key] = signal(),
      async RequestAsync(method, path, body) {
        requests.push({ method, path, body })
        const data = method === "GET" ? ["latest", "previous", "old"].flatMap(text => [
          { type: "assistant", content: [{ type: "reasoning", text: "private" }, { type: "text", text }] },
          { type: "user", text: "request" },
        ]) : { text: "Add tests" }
        return { ok: true, json: { data } }
      },
    },
  }
  const ctx = {
    GetService: k => services[k],
    AddSlot(s) { if (s.at === "composer.toolbar") this.wand = () => s.render(null, { sessionId: "a" }) },
    AddComposerPill(p) { this.pill = p },
    commands: [],
    AddCommand(c) { this.commands.push(c) },
    accept() { this.commands.find(c => c.enabled()).run() },
    AddSettingsPage(p) { this.settings = p.render },
  }
  setup(ctx)
  const finish = (id = "a") => events["session.execution.succeeded"].fire({
    serverId: "local", data: { sessionID: id },
  })
  return { ctx, composer, requests, finish, session, services }
}

test("manual generation and regeneration work with automatic suggestions off", async () => {
  const { ctx, composer, requests, finish } = fixture()
  const toggle = ctx.settings()[6][0]
  assert.equal(toggle.checked, true)
  toggle.onChange({ checked: false })
  await finish()
  assert.equal(requests.length, 0)
  const wand = ctx.wand()
  assert.equal(wand.icon, "prompt-wand")
  const pending = wand.onPress()
  assert.equal(ctx.wand().disabled, true)
  await wand.onPress()
  await pending
  assert.equal(requests.length, 2)
  assert.equal(composer.ghost, "Add tests")
  assert.equal(ctx.wand().label, "Regenerate suggestion")
  await ctx.wand().onPress()
  assert.equal(requests.length, 4)
  assert.equal(composer.input, "")
  toggle.onChange({ checked: true })
  await finish()
  assert.equal(requests.length, 6)
})

test("manual generation respects drafts, busy sessions and the model opt-out", async () => {
  const { ctx, session, requests, composer } = fixture()
  const wand = ctx.wand()
  composer.input = "draft"
  assert.equal(ctx.wand().disabled, true)
  await wand.onPress()
  assert.equal(composer.input, "draft")
  composer.input = ""
  session.busy = true
  await wand.onPress()
  session.busy = false
  ctx.settings()[1].onChange({ value: "off" })
  assert.equal(ctx.wand(), null)
  await wand.onPress()
  assert.equal(requests.length, 0)
})

test("GUI 1.21 exposes the wand as a composer pill", async () => {
  const { ctx, composer } = fixture(true)
  const props = { sessionId: "a" }
  assert.equal(ctx.pill.show(props).icon, "prompt-wand")
  await ctx.pill.run(props)
  assert.equal(composer.ghost, "Add tests")
})

test("inline preview, bounded context, explicit acceptance", async () => {
  const { ctx, composer, requests, finish } = fixture()
  await finish()
  assert.equal(composer.input, "")
  assert.equal(composer.ghost, "Add tests")
  assert.equal(requests[1].path, "/api/experimental/generate/text")
  assert.match(requests[1].body.prompt, /previous.*latest/)
  assert.doesNotMatch(requests[1].body.prompt, /private|old/)
  ctx.accept()
  assert.equal(composer.input, "Add tests")
  assert.equal(composer.ghost, "")
})

test("only the chosen shortcut is enabled while a suggestion is visible", async () => {
  const { ctx, composer, finish } = fixture()
  const active = () => ctx.commands.filter(c => c.enabled()).map(c => c.bind)
  assert.deepEqual(active(), [])
  await finish()
  assert.deepEqual(active(), ["alt+right"])
  for (const value of ["tab", "right", "alt+right", "ctrl+right"]) {
    ctx.settings()[5].onChange({ value })
    assert.deepEqual(active(), [value])
    composer.Picker = () => "model"
    assert.deepEqual(active(), [])
    composer.Picker = () => null
    ctx.accept()
    assert.deepEqual(active(), [])
    composer.input = ""
    await finish()
  }
})

test("settings control model, depth and disabling", async () => {
  const { ctx, requests, finish } = fixture()
  const [, model, , depth] = ctx.settings()
  model.onChange({ value: "p/fast/v1" })
  depth.onChange({ value: "1" })
  await finish()
  assert.deepEqual({ ...requests[1].body.model }, { providerID: "p", id: "fast/v1" })
  assert.doesNotMatch(requests[1].body.prompt, /previous/)
  model.onChange({ value: "off" })
  await finish()
  assert.equal(requests.length, 2)
})

test("ignore other sessions and stale responses after navigation or typing", async () => {
  const { composer, requests, finish, session, services } = fixture()
  await finish("other")
  assert.equal(requests.length, 0)
  const first = finish()
  await Promise.resolve()
  session.id = "b"
  services.Sessions.RoutedChanged.fire()
  await first
  assert.equal(composer.ghost, "")
  const second = finish("b")
  await Promise.resolve()
  composer.input = "draft"
  composer.TextChanged.fire("draft")
  await second
  assert.equal(composer.ghost, "")
  assert.equal(composer.input, "draft")
  await finish("b")
  assert.equal(requests.length, 4)
})
