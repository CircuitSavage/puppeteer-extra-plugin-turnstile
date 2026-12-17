'use strict'

const { solveWithPeak } = require('./peak')

const DEFAULT_SELECTOR = '.cf-turnstile'
const DEFAULT_SITEKEY_WAIT = 10000
const POLL_MS = 250

/**
 * Script for watchTurnstile(). It wraps turnstile.render so the sitekey and
 * the success callback of a widget drawn from JavaScript stay on the page in
 * window.__ptWidgets. Those widgets carry no data-sitekey and no
 * data-callback attribute.
 *
 * api.js refuses to start when "turnstile" is already a property of window,
 * so there is no setter trap. A script's load event fires before api.js runs
 * the site's onload callback, and that is early enough to wrap render.
 */
const WATCH_RENDER_JS = `(() => {
  if (window.top !== window || window.__ptWatching) return;
  window.__ptWatching = true;
  window.__ptWidgets = [];
  const wrap = (ts) => {
    try {
      if (!ts || ts.__ptWrapped || typeof ts.render !== 'function') return ts;
      const render = ts.render;
      ts.render = function (container, params) {
        try {
          const p = params || {};
          window.__ptWidgets.push({ sitekey: p.sitekey, callback: p.callback });
        } catch (e) {}
        return render.apply(this, arguments);
      };
      ts.__ptWrapped = true;
    } catch (e) {}
    return ts;
  };
  const check = () => { try { wrap(window.turnstile); } catch (e) {} };
  document.addEventListener('load', check, true);
  document.addEventListener('readystatechange', check, true);
})()`

const SRC_QUERY_RE = /[?&]sitekey=([^&#]+)/
const SRC_PATH_RE = /\/([0-9]x[0-9A-Za-z_-]{16,})(?=[/?#]|$)/

/**
 * Pull the sitekey out of a Turnstile iframe URL.
 *
 * Cloudflare puts it in the path today
 * (.../turnstile/f/av0/rch/abcde/0x4AAAAAAA.../auto/...). Older widgets used
 * a ?sitekey= parameter. Both forms are read.
 *
 * @param {string} src
 * @returns {string|null}
 */
function sitekeyFromSrc (src) {
  if (typeof src !== 'string' || src.indexOf('challenges.cloudflare.com') === -1) return null
  const query = SRC_QUERY_RE.exec(src)
  if (query) {
    try { return decodeURIComponent(query[1]) } catch (err) { return query[1] }
  }
  const path = SRC_PATH_RE.exec(src)
  return path ? path[1] : null
}

/**
 * Browser-side function: write the token into the widget's response input
 * (creating it if needed) and fire the Turnstile success callback.
 * Serialized and run inside the page via page.evaluate.
 */
/* istanbul ignore next -- runs in the browser, not under node test */
function injectTokenInPage (token) {
  const widgets = Array.prototype.slice.call(
    document.querySelectorAll('.cf-turnstile, [data-sitekey]')
  )

  let inputs = 0
  let fired = 0
  const ran = []

  const notify = function (input) {
    if (typeof input.dispatchEvent !== 'function' || typeof Event !== 'function') return
    try {
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    } catch (e) { /* ignore */ }
  }

  const setInput = function (scope) {
    let input = scope.querySelector('input[name="cf-turnstile-response"]')
    if (!input) {
      input = document.createElement('input')
      input.type = 'hidden'
      input.name = 'cf-turnstile-response'
      scope.appendChild(input)
    }
    input.value = token
    inputs++
  }

  // Run each distinct callback once, even when a site names the same function
  // in data-callback and also passes it to turnstile.render().
  const fire = function (cb) {
    const fn = typeof cb === 'string' ? window[cb] : cb
    if (typeof fn !== 'function' || ran.indexOf(fn) !== -1) return
    ran.push(fn)
    try { fn(token); fired++ } catch (e) { /* ignore */ }
  }

  if (widgets.length) {
    widgets.forEach(function (w) {
      // response input usually lives inside the widget or its parent form
      setInput(w.closest('form') || w)
    })
  } else {
    setInput(document.querySelector('form') || document.body || document.documentElement)
  }

  // Update any pre-existing response inputs anywhere on the page.
  Array.prototype.slice
    .call(document.querySelectorAll(
      'input[name="cf-turnstile-response"], input[name="g-recaptcha-response"]'
    ))
    .forEach(function (i) { i.value = token; notify(i) })

  widgets.forEach(function (w) { fire(w.getAttribute('data-callback')) })

  // Callbacks passed to turnstile.render(), recorded by watchTurnstile().
  const seen = window.__ptWidgets || []
  for (let i = 0; i < seen.length; i++) fire(seen[i] && seen[i].callback)

  return { inputs: inputs, fired: fired, widgets: widgets.length }
}

/** Browser-side: the sitekey of the last turnstile.render() call the watch recorded. */
/* istanbul ignore next -- runs in the browser */
function recordedSitekeyInPage () {
  const seen = window.__ptWidgets || []
  for (let i = seen.length - 1; i >= 0; i--) {
    if (seen[i] && seen[i].sitekey) return String(seen[i].sitekey)
  }
  return null
}

function readAttribute (el) {
  return el.getAttribute('data-sitekey')
}

/**
 * The sitekey from the widget's frame URL. turnstile.render() puts the iframe
 * in a closed shadow root, so selectors can't reach it. Puppeteer still lists
 * the frame.
 */
function sitekeyFromFrames (page) {
  if (typeof page.frames !== 'function') return null
  let frames
  try { frames = page.frames() } catch (err) { return null }
  for (const frame of frames || []) {
    let sitekey = null
    try { sitekey = sitekeyFromSrc(frame.url()) } catch (err) { /* detached frame */ }
    if (sitekey) return sitekey
  }
  return null
}

async function readSitekeyOnce (page, selector) {
  const selectors = [selector || DEFAULT_SELECTOR, '[data-sitekey]']
  for (const sel of selectors) {
    try {
      const sitekey = await page.$eval(sel, readAttribute)
      if (sitekey) return sitekey
    } catch (err) { /* selector not present */ }
  }
  try {
    const recorded = await page.evaluate(recordedSitekeyInPage)
    if (recorded && typeof recorded === 'string') return recorded
  } catch (err) { /* page navigating */ }
  return sitekeyFromFrames(page)
}

/**
 * Read the Turnstile sitekey from the page. Order: a data-sitekey attribute,
 * a turnstile.render() call recorded by watchTurnstile(), the widget's frame
 * URL.
 *
 * @param {object} page  A Puppeteer Page (or compatible).
 * @param {string} [selector]
 * @param {number} [wait]  Milliseconds to keep looking. 0 (default) checks once.
 * @returns {Promise<string|null>}
 */
async function readSitekey (page, selector, wait) {
  const deadline = Date.now() + Math.max(Number(wait) || 0, 0)
  while (true) {
    const sitekey = await readSitekeyOnce(page, selector)
    if (sitekey || Date.now() >= deadline) return sitekey || null
    await new Promise(function (resolve) { setTimeout(resolve, POLL_MS) })
  }
}

/**
 * Record turnstile.render() calls on a page. Call it before page.goto().
 * The plugin does this for every page it sees unless you pass watch: false,
 * so you need it only when you use solveTurnstile() without the plugin.
 *
 * @param {object} page  A Puppeteer Page.
 */
async function watchTurnstile (page) {
  await page.evaluateOnNewDocument(WATCH_RENDER_JS)
}

/**
 * Inject a solved token into the page and fire the widget callback.
 * @param {object} page
 * @param {string} token
 * @returns {Promise<{inputs: number, fired: number, widgets: number}>}
 */
async function injectToken (page, token) {
  return page.evaluate(injectTokenInPage, token)
}

/**
 * End-to-end: read the sitekey, solve it via Peak, inject the token.
 * This is what page.solveTurnstile() calls.
 *
 * @param {object} page  A Puppeteer Page.
 * @param {object} [opts]
 * @param {string} [opts.apiKey]   Defaults to process.env.PEAK_API_KEY.
 * @param {string} [opts.proxy]
 * @param {string} [opts.sitekey]  Skip the page read and use this sitekey.
 * @param {string} [opts.url]      Defaults to page.url().
 * @param {string} [opts.selector] CSS selector for the widget.
 * @param {number} [opts.sitekeyWait] Milliseconds to keep looking for the widget. Default 10000.
 * @param {string} [opts.action] / [opts.cData] / [opts.pageData]
 * @param {string} [opts.appId]    Peak app id to credit. Defaults to process.env.PEAK_APP_ID.
 * @param {Function} [opts.onInject] Called with { inputs, fired, widgets } after the token is injected.
 * @param {string} [opts.endpoint] / [opts.fetchImpl]  (tests)
 * @returns {Promise<string>} The solved token.
 */
async function solveTurnstile (page, opts) {
  opts = opts || {}
  const apiKey = opts.apiKey || process.env.PEAK_API_KEY
  if (!apiKey) {
    throw new Error('[turnstile] missing Peak API key (set PEAK_API_KEY or pass apiKey)')
  }

  const wait = opts.sitekeyWait === undefined ? DEFAULT_SITEKEY_WAIT : opts.sitekeyWait
  const sitekey = opts.sitekey || (await readSitekey(page, opts.selector, wait))
  if (!sitekey) {
    throw new Error(
      '[turnstile] no Turnstile widget found on the page after ' + (Number(wait) || 0) +
      ' ms (pass sitekey, or raise sitekeyWait)'
    )
  }

  const url = opts.url || (typeof page.url === 'function' ? page.url() : undefined)

  const token = await solveWithPeak({
    apiKey: apiKey,
    sitekey: sitekey,
    url: url,
    proxy: opts.proxy,
    action: opts.action,
    cData: opts.cData,
    pageData: opts.pageData,
    appId: opts.appId || process.env.PEAK_APP_ID,
    endpoint: opts.endpoint,
    fetchImpl: opts.fetchImpl
  })

  const result = await injectToken(page, token)
  if (typeof opts.onInject === 'function') opts.onInject(result)
  return token
}

module.exports = {
  solveTurnstile,
  readSitekey,
  watchTurnstile,
  sitekeyFromSrc,
  injectToken,
  injectTokenInPage,
  DEFAULT_SELECTOR,
  DEFAULT_SITEKEY_WAIT,
  WATCH_RENDER_JS
}
