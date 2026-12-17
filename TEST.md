# Testing

The test suite mocks Peak's `/solve` HTTP call (stubbed `fetch`) and uses a fake
Puppeteer `page` object, so it runs with no network, no API key, and no browser.

- `page.$eval` returns a sample sitekey (simulates the DOM read).
- `page.evaluate` captures the injected token (simulates writing the widget response).
- The stub `fetch` returns `{ "success": true, "data": { "token": "XXXX.TEST" } }`
  and records the request so the body can be asserted.

The test imports only `src/peak.js` and `src/solver.js`, never `src/index.js`,
so `puppeteer-extra-plugin` is not required to run it.

## What it asserts

1. `solveWithPeak` POSTs to `https://api.peak.fo/solve` with the `X-API-Key`
   header and body `{ task_type: "turnstiletaskproxyless", sitekey, url }` when no
   proxy is supplied, and `{ task_type: "turnstiletask", sitekey, url, proxy }`
   when one is.
2. `appId` is omitted from the body when unset and included when passed as an
   option or via `process.env.PEAK_APP_ID`.
3. A `{ success: false, error }` response throws.
4. `readSitekey` reads `data-sitekey` from the DOM.
5. `solveTurnstile` reads the sitekey, calls Peak with the correct body
   (sitekey from the DOM, url from `page.url()`), injects the returned token
   exactly once, and returns it.
6. An explicit `sitekey`/`url` override is honored (no DOM read).
7. A missing API key throws.
8. The browser-side `injectTokenInPage` writes the `cf-turnstile-response`
   input value and fires the `data-callback` handler.

`test/explicit-render.test.js` covers widgets drawn with `turnstile.render()`:

9. `sitekeyFromSrc` reads the sitekey from a widget frame URL (path form and
   the old `?sitekey=` form) and returns `null` for other hosts.
10. `readSitekey` falls back to a recorded render call, then to
    `page.frames()`, polls for a late widget, and returns `null` at once with
    no wait.
11. `solveTurnstile` names the wait in the no-widget error, makes no Peak
    call in that case, and hands the inject result to `onInject`.
12. The watch script (run in a `node:vm` sandbox) records `sitekey` and
    `callback` from `turnstile.render`, wraps once, never defines
    `window.turnstile` itself, and stays out of child frames.
13. `injectTokenInPage` runs a recorded closure callback, runs a function
    shared by `data-callback` and `render` once, and survives a callback that
    throws.

## Live check (2026-12-17, puppeteer 26.2.0, headless Chrome)

Installed from the `npm pack` tarball of 1.2.0 and run against
`https://peak.fo/demo/cloudflare-turnstile`, a page that draws the widget with
`turnstile.render()`: the plugin read the sitekey from the frame list, got a
773-character token, ran the page's closure callback (`fired: 1`), and the
page's Submit button returned "Verified valid" from Cloudflare siteverify.
The same run passed with `autoSolve: true` and with plain `puppeteer` plus
`watchTurnstile(page)`. With `watch: false` the hidden field held the token,
`fired` was `0`, and Submit refused the empty token box. 1.1.2 threw
`no Turnstile widget found on the page` on that URL.

## Run

Requires Node 18+ (tested on Node v22.23.3). No dependencies to install.

```bash
node --test
```

## Observed output (PASS)

```
# tests 30
# suites 0
# pass 30
# fail 0
# cancelled 0
# skipped 0
# todo 0
```
