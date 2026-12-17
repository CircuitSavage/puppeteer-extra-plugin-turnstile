'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')

const {
  solveTurnstile,
  readSitekey,
  watchTurnstile,
  sitekeyFromSrc,
  injectTokenInPage,
  WATCH_RENDER_JS
} = require('../src/solver')

const KEY = '0x4AAAAAAGSWI6OU6d73zgSI'
const FRAME_URL = 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/f/av0/rch/maizx/' + KEY + '/auto/fbE/new/normal?lang=auto'
const TOKEN = 'XXXX.TEST'

function okFetch () {
  const calls = []
  const f = async function (url, init) {
    calls.push(JSON.parse(init.body))
    return { status: 200, json: async function () { return { success: true, data: { token: TOKEN } } } }
  }
  f.calls = calls
  return f
}

/** A page with no data-sitekey element. Options add a recorded render or a frame. */
function barePage (o) {
  o = o || {}
  const state = { evals: 0, injected: null, scripts: [] }
  return {
    _state: state,
    url: function () { return 'https://target.example/login' },
    $eval: async function () { throw new Error('no node found for selector') },
    evaluate: async function (fn, arg) {
      state.evals++
      if (fn === injectTokenInPage) { state.injected = arg; return { inputs: 1, fired: o.fired || 0, widgets: 0 } }
      return typeof o.recorded === 'function' ? o.recorded() : (o.recorded || null)
    },
    frames: function () {
      const urls = typeof o.frames === 'function' ? o.frames() : (o.frames || [])
      return urls.map(function (u) { return { url: function () { return u } } })
    },
    evaluateOnNewDocument: async function (src) { state.scripts.push(src) }
  }
}

test('sitekeyFromSrc reads the path form', function () {
  assert.equal(sitekeyFromSrc(FRAME_URL), KEY)
})

test('sitekeyFromSrc reads the old query form', function () {
  assert.equal(
    sitekeyFromSrc('https://challenges.cloudflare.com/turnstile/v0/x?sitekey=0x4AAAAAAA%2Dabc&theme=light'),
    '0x4AAAAAAA-abc'
  )
})

test('sitekeyFromSrc ignores other hosts and junk', function () {
  assert.equal(sitekeyFromSrc('https://example.com/a/' + KEY + '/b'), null)
  assert.equal(sitekeyFromSrc('https://challenges.cloudflare.com/turnstile/v0/api.js'), null)
  assert.equal(sitekeyFromSrc(undefined), null)
  assert.equal(sitekeyFromSrc(42), null)
})

test('readSitekey falls back to the widget frame URL', async function () {
  const page = barePage({ frames: ['https://target.example/login', FRAME_URL] })
  assert.equal(await readSitekey(page), KEY)
})

test('readSitekey prefers a recorded render call over the frame list', async function () {
  const page = barePage({ recorded: '0xRECORDEDRECORDED00', frames: [FRAME_URL] })
  assert.equal(await readSitekey(page), '0xRECORDEDRECORDED00')
})

test('readSitekey returns null at once when wait is 0', async function () {
  const page = barePage()
  const t0 = Date.now()
  assert.equal(await readSitekey(page), null)
  assert.ok(Date.now() - t0 < 200)
})

test('readSitekey polls until a late widget shows up', async function () {
  let ready = false
  setTimeout(function () { ready = true }, 400)
  const page = barePage({ frames: function () { return ready ? [FRAME_URL] : [] } })
  assert.equal(await readSitekey(page, undefined, 3000), KEY)
})

test('readSitekey survives a page with no frames() and a throwing evaluate', async function () {
  const page = {
    $eval: async function () { throw new Error('x') },
    evaluate: async function () { throw new Error('Execution context was destroyed') }
  }
  assert.equal(await readSitekey(page), null)
})

test('solveTurnstile uses the frame sitekey and reports the inject result', async function () {
  const fetchImpl = okFetch()
  const page = barePage({ frames: [FRAME_URL], fired: 1 })
  let seen = null
  const token = await solveTurnstile(page, {
    apiKey: 'pk_test', fetchImpl: fetchImpl, onInject: function (r) { seen = r }
  })
  assert.equal(token, TOKEN)
  assert.equal(fetchImpl.calls[0].sitekey, KEY)
  assert.equal(page._state.injected, TOKEN)
  assert.deepEqual(seen, { inputs: 1, fired: 1, widgets: 0 })
})

test('solveTurnstile names the wait in the no-widget error and makes no Peak call', async function () {
  const fetchImpl = okFetch()
  await assert.rejects(
    solveTurnstile(barePage(), { apiKey: 'pk_test', fetchImpl: fetchImpl, sitekeyWait: 300 }),
    /no Turnstile widget found on the page after 300 ms/
  )
  assert.equal(fetchImpl.calls.length, 0)
})

test('watchTurnstile registers the render watch as a new-document script', async function () {
  const page = barePage()
  await watchTurnstile(page)
  assert.deepEqual(page._state.scripts, [WATCH_RENDER_JS])
})

/** Run the watch script in a sandbox that mimics a top-level window. */
function sandbox () {
  const listeners = {}
  const win = {}
  win.window = win
  win.top = win
  win.document = {
    addEventListener: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn) }
  }
  vm.createContext(win)
  vm.runInContext(WATCH_RENDER_JS, win)
  return { win: win, emit: function (name) { (listeners[name] || []).forEach(function (fn) { fn() }) } }
}

test('the watch script records sitekey and callback from turnstile.render', function () {
  const { win, emit } = sandbox()
  assert.equal('turnstile' in win, false, 'api.js refuses to load when window.turnstile exists')
  const rendered = []
  win.turnstile = { render: function (c, p) { rendered.push([c, p]); return 'widget-id' } }
  emit('load')
  emit('load') // a second event must not wrap twice
  const cb = function () {}
  assert.equal(win.turnstile.render('#box', { sitekey: KEY, callback: cb }), 'widget-id')
  assert.equal(rendered.length, 1)
  assert.equal(win.__ptWidgets.length, 1)
  assert.equal(win.__ptWidgets[0].sitekey, KEY)
  assert.equal(win.__ptWidgets[0].callback, cb)
})

test('the watch script stays out of child frames', function () {
  const win = {}
  win.window = win
  win.top = {}
  win.document = { addEventListener: function () { throw new Error('should not listen') } }
  vm.createContext(win)
  vm.runInContext(WATCH_RENDER_JS, win)
  assert.equal(win.__ptWatching, undefined)
})

/** Fake DOM for injectTokenInPage with no widget element (explicit render). */
function withDom (widgets, recorded, fn) {
  const made = []
  const form = {
    querySelector: function () { return null },
    appendChild: function (el) { made.push(el) }
  }
  global.window = Object.assign({ __ptWidgets: recorded }, widgets.globals || {})
  global.document = {
    querySelectorAll: function (sel) {
      if (sel.indexOf('cf-turnstile-response') !== -1) return made
      return widgets.list || []
    },
    querySelector: function () { return form },
    createElement: function () { return {} },
    body: {}
  }
  try { return fn(made) } finally { delete global.window; delete global.document }
}

test('injectTokenInPage runs a recorded closure callback and fills a new input in the form', function () {
  let got = null
  withDom({}, [{ sitekey: KEY, callback: function (t) { got = t } }], function (made) {
    const r = injectTokenInPage(TOKEN)
    assert.equal(got, TOKEN)
    assert.equal(r.fired, 1)
    assert.equal(r.widgets, 0)
    assert.equal(made.length, 1)
    assert.equal(made[0].name, 'cf-turnstile-response')
    assert.equal(made[0].value, TOKEN)
  })
})

test('injectTokenInPage runs one function once when data-callback and render share it', function () {
  let runs = 0
  const shared = function () { runs++ }
  const widget = {
    getAttribute: function (a) { return a === 'data-callback' ? 'onTs' : KEY },
    closest: function () { return null },
    querySelector: function () { return { value: '' } }
  }
  withDom({ list: [widget], globals: { onTs: shared } }, [{ sitekey: KEY, callback: shared }], function () {
    assert.equal(injectTokenInPage(TOKEN).fired, 1)
    assert.equal(runs, 1)
  })
})

test('injectTokenInPage reports fired 0 when nothing was recorded', function () {
  withDom({}, undefined, function () {
    assert.equal(injectTokenInPage(TOKEN).fired, 0)
  })
})

test('injectTokenInPage keeps going when a callback throws', function () {
  let second = false
  withDom({}, [
    { callback: function () { throw new Error('site bug') } },
    { callback: function () { second = true } }
  ], function () {
    assert.equal(injectTokenInPage(TOKEN).fired, 1)
    assert.equal(second, true)
  })
})
