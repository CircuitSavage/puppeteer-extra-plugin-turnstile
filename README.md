<a href="https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile">
  <img src="https://raw.githubusercontent.com/CircuitSavage/puppeteer-extra-plugin-turnstile/main/assets/peak-banner.png" alt="Peak: a solver API for Cloudflare Turnstile and the 5-second challenge" width="100%">
</a>

# puppeteer-extra-plugin-turnstile

**puppeteer-extra-plugin-turnstile** is a puppeteer-extra plugin that solves Cloudflare Turnstile automatically. It adds `page.solveTurnstile()`: it reads the sitekey from the page, gets a token from the Peak API, injects it into the widget, and fires the success callback. It works on `data-sitekey` markup and on widgets a site draws with `turnstile.render()`.

## Why

`puppeteer-extra-plugin-recaptcha` is the plugin most people reach for, but it has no Turnstile support and has not shipped a release in about three years. Turnstile is not reCAPTCHA: it runs its own browser challenge and hands back a `cf-turnstile-response` token, so a reCAPTCHA-era solver never sees it. Headless browsers on datacenter IPs get held at the widget indefinitely. This plugin covers Turnstile: give it a Peak API key and `page.solveTurnstile()` returns a token and injects it.

## Powered by Peak

This package uses [Peak](https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile) to solve Turnstile.
- A solver API for Cloudflare Turnstile and the 5-second challenge
- $0.90 per 1,000 successful Turnstile solves, down to $0.35 at volume
- You pay for successful solves. A failed solve is not billed.
- 1,000 free solves to start, no card.

→ [Get your free API key](https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile) · [Docs](https://peak.fo/docs/turnstile?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile) · [Pricing](https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile#pricing)

## Install

```bash
npm install puppeteer puppeteer-extra github:CircuitSavage/puppeteer-extra-plugin-turnstile
```

The package is not on the npm registry yet, so the install line points at this repository. `puppeteer-extra` is a peer dependency. Node 18+ (uses the built-in `fetch`).

## Quickstart

```js
const puppeteer = require('puppeteer-extra')
const Turnstile = require('puppeteer-extra-plugin-turnstile')

puppeteer.use(Turnstile({ apiKey: process.env.PEAK_API_KEY }))

;(async () => {
  const browser = await puppeteer.launch({ headless: true })
  const page = await browser.newPage()

  await page.goto('https://target.example/login', { waitUntil: 'domcontentloaded' })

  // Read sitekey -> solve via Peak -> inject token -> fire callback.
  const token = await page.solveTurnstile()
  console.log('solved:', token.slice(0, 24) + '...')

  // The form now holds a valid cf-turnstile-response. Submit as usual.
  await browser.close()
})()
```

Run it:

```bash
PEAK_API_KEY=pk_your_api_key node examples/solve.js https://target.example/login
```

## Auto-solve

With `autoSolve: true` the plugin looks for a widget for 5 seconds after each `load` event and solves the one it finds:

```js
puppeteer.use(Turnstile({ apiKey: process.env.PEAK_API_KEY, autoSolve: true }))
```

## Widgets drawn with `turnstile.render()`

Some sites skip the `<div class="cf-turnstile" data-sitekey="...">` markup and draw the widget from JavaScript: `turnstile.render('#box', { sitekey, callback })`. That page has no `data-sitekey` attribute, Cloudflare puts the iframe inside a closed shadow root, and the success callback is a closure with no global name. Versions up to 1.1.2 threw `no Turnstile widget found on the page` there.

1.2.0 covers both halves:

- **Sitekey.** `page.solveTurnstile()` reads the key from the widget's frame URL in `page.frames()`. It keeps looking for 10 seconds (`sitekeyWait`), so a widget that renders late still counts.
- **Callback.** The plugin registers a small script on every new page through `page.evaluateOnNewDocument`. The script wraps `turnstile.render` and keeps the `callback` the site passed. After the solve, the plugin calls that function with the token, so React state and submit buttons update the way they do after a human pass.

```js
const puppeteer = require('puppeteer-extra')
const Turnstile = require('puppeteer-extra-plugin-turnstile')

puppeteer.use(Turnstile({ apiKey: process.env.PEAK_API_KEY }))

;(async () => {
  const browser = await puppeteer.launch({ headless: true })
  const page = await browser.newPage()
  await page.goto('https://peak.fo/demo/cloudflare-turnstile', { waitUntil: 'domcontentloaded' })

  let result
  const token = await page.solveTurnstile({ onInject: (r) => { result = r } })
  console.log(token.length, result.fired) // 773 1

  await browser.close()
})()
```

That URL is Peak's public Turnstile demo. It draws the widget with `turnstile.render()` and checks the token against Cloudflare's siteverify when you press Submit.

`result.fired` counts the callbacks that ran. At `0` the token sits in the `cf-turnstile-response` field and no callback ran. That happens on a page that loaded before the plugin attached its script, for one a tab you reached through `puppeteer.connect()`. Reload the page and solve again. Pass `watch: false` to the factory to keep the script off your pages.

The same pieces work with plain `puppeteer` and no plugin. Call `watchTurnstile(page)` before `page.goto()`:

```js
const puppeteer = require('puppeteer')
const { watchTurnstile, solveTurnstile } = require('puppeteer-extra-plugin-turnstile')

;(async () => {
  const browser = await puppeteer.launch({ headless: true })
  const page = await browser.newPage()
  await watchTurnstile(page)
  await page.goto('https://peak.fo/demo/cloudflare-turnstile', { waitUntil: 'domcontentloaded' })
  const token = await solveTurnstile(page, { apiKey: process.env.PEAK_API_KEY })
  console.log(token.length)
  await browser.close()
})()
```

## Options

Pass options to the factory, or override any of them per call in `page.solveTurnstile(opts)`.

| Option        | Default                    | Description                                             |
| ------------- | -------------------------- | ------------------------------------------------------- |
| `apiKey`      | `process.env.PEAK_API_KEY` | Peak API key (`pk_...`).                                 |
| `appId`       | `process.env.PEAK_APP_ID`  | Peak app id to credit for revenue share (see below).    |
| `proxy`       | `undefined`                | Optional proxy `http://user:pass@ip:port`. Without one, Peak solves from its own IPs. |
| `selector`    | `.cf-turnstile`            | CSS selector for the widget.                            |
| `autoSolve`   | `false`                    | Solve after each page load.                             |
| `watch`       | `true`                     | Record `turnstile.render()` calls so the plugin can run closure callbacks. |
| `sitekeyWait` | `10000`                    | Milliseconds to keep looking for the widget. `0` checks once. |
| `sitekey`     | read from the page         | Solve this sitekey directly (per call).                 |
| `url`         | `page.url()`               | Page URL sent to Peak (per call).                       |
| `action`, `cData`, `pageData` | `undefined` | Optional advanced Turnstile parameters.               |
| `onInject`    | `undefined`                | Function called with `{ inputs, fired, widgets }` after the token goes in (per call). |

```js
// Per-call override, e.g. a specific widget and proxy:
const token = await page.solveTurnstile({
  selector: '#login-turnstile',
  proxy: 'http://user:pass@1.2.3.4:8080'
})
```

## Earn with your app ID

Pass your Peak app id and you earn 5% of every solve this tool makes, paid as solve credit. Set it once via the `appId` option or the `PEAK_APP_ID` environment variable. It is optional and only affects who gets credited; it does not change whether a solve succeeds or how fast it runs.

```js
puppeteer.use(Turnstile({
  apiKey: process.env.PEAK_API_KEY,
  appId: 'app_your_id' // or set PEAK_APP_ID
}))
```

Create an app id at [peak.fo/dashboard/developer](https://peak.fo/dashboard/developer). Details: [peak.fo/earn](https://peak.fo/earn).

## How it works

`POST https://api.peak.fo/solve` with `X-API-Key` and:

```json
{ "task_type": "turnstiletaskproxyless", "sitekey": "0x4AAAAAAA...", "url": "https://target.example/login" }
```

With a `proxy` the plugin sends `"task_type": "turnstiletask"` plus the `proxy` field, and Peak solves through your proxy. Both tasks cost the same.

Peak returns `{ "success": true, "data": { "token": "0.AgAAA..." }, "cost": 0.0009 }`. The plugin writes that token into the `cf-turnstile-response` input. Then it calls the `data-callback` handler and every callback it recorded from `turnstile.render()`, so the page behaves as if a human passed. Peak also supports the Cloudflare 5s challenge (`"task_type": "cloudflare5stask"`).

## Troubleshooting

Every error this plugin throws starts with `[turnstile]`. With `autoSolve: true` the plugin swallows the error unless you also set `throwOnError: true`, so run with `DEBUG=puppeteer-extra-plugin:turnstile` to see it.

- **`[turnstile] no Turnstile widget found on the page`, and the page shows a widget.** You are on 1.1.2 or older. Those versions read the `data-sitekey` attribute and nothing else, and a site that calls `turnstile.render()` has none. Reinstall from GitHub to get 1.2.0, which reads the key from the widget's frame URL. See [Widgets drawn with `turnstile.render()`](#widgets-drawn-with-turnstilerender).
- **`Error: Cannot find module 'puppeteer-extra-plugin'`.** Versions up to 1.1.1 listed that module as an optional peer dependency, and npm skips those. Reinstall from GitHub to get a current version, which installs it for you, or run `npm install puppeteer-extra-plugin`.
- **`npm install puppeteer-extra-plugin-turnstile` returns `E404`.** The package is not on the npm registry yet. Install it with `npm install github:CircuitSavage/puppeteer-extra-plugin-turnstile`.
- **`[turnstile] Peak solve failed: Missing required fields: sitekey, url, proxy`.** You are on 1.1.1 or older and solved with no `proxy`. Those versions sent the proxied task every time, and Peak's API refuses that task when the proxy is absent. 1.1.2 sends the proxyless task when you pass no proxy.
- **`[turnstile] missing Peak API key (set PEAK_API_KEY or pass apiKey)`.** Neither `apiKey` nor `PEAK_API_KEY` held a key. Keys start with `pk_`; the free one comes from the [dashboard](https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile).
- **`[turnstile] no Turnstile widget found on the page after 10000 ms (pass sitekey, or raise sitekeyWait)`.** The plugin looked for a `data-sitekey` attribute, a recorded `turnstile.render()` call and a `challenges.cloudflare.com` frame for 10 seconds and found none. A site may draw the widget after a click or a scroll: trigger that first, raise `sitekeyWait`, or pass `sitekey`. [How to find a Cloudflare Turnstile sitekey](https://blog.peak.fo/how-to-find-a-cloudflare-turnstile-sitekey/) shows where sites hide it.
- **`[turnstile] Peak solve failed: ...`** Peak answered without `success: true`. The text after the colon is Peak's own reason, or the HTTP status when there was none: an unknown key, an empty balance, a sitekey that does not belong to the URL, or a proxy Peak could not connect through. Peak does not bill a failed solve. The [Cloudflare Turnstile error codes](https://blog.peak.fo/cloudflare-turnstile-error-codes/) post covers the widget-side codes (110200, 300030, 600010 and the rest).
- **`TypeError: fetch failed`.** The HTTPS call to `api.peak.fo` never completed: DNS, TLS, or a firewall on your side. Node's built-in `fetch` ignores `HTTPS_PROXY` by default, and the `proxy` option goes to Peak for the solve, so neither one routes this call.
- **The token came back and the form still does nothing.** Read `fired` from the `onInject` result. At `0` no callback ran: the page loaded before the plugin attached its script, you set `watch: false`, or you are on 1.1.2 or older, which could not reach a closure passed to `turnstile.render({ callback })`. Reload the page with the plugin active and solve again, or click the submit button yourself. [cf-turnstile-response is empty](https://blog.peak.fo/cf-turnstile-response-empty/) and [the cf-turnstile-response token explained](https://blog.peak.fo/the-cf-turnstile-response-token-explained/) cover the field.
- **The submit returns 403.** The site refused the token. A token works once and expires 300 seconds after Cloudflare issues it. If your browser runs behind a proxy, pass the same one as `proxy` so Peak solves from the IP that submits. [Cloudflare Turnstile 403](https://blog.peak.fo/cloudflare-turnstile-403-scraper-fix/) walks through the refusal.
- **The page shows "Just a moment..." and has no widget.** That page is the managed 5-second challenge. It wants a `cf_clearance` cookie, and this plugin injects widget tokens. [Turnstile token vs cookie](https://blog.peak.fo/cloudflare-turnstile-token-vs-cookie/) explains the difference, and [the Cloudflare 5-second challenge explained](https://blog.peak.fo/the-cloudflare-5-second-challenge-explained/) covers the interstitial.

Two longer reads: [Turnstile in Playwright and Puppeteer](https://blog.peak.fo/handling-turnstile-in-playwright-and-puppeteer/) and the [2026 Turnstile developer guide](https://blog.peak.fo/how-to-solve-cloudflare-turnstile-in-2026-dev-guide/).

## Related

Other JavaScript wrappers for the same API: [crawlee-turnstile](https://github.com/CircuitSavage/crawlee-turnstile). Python browser wrappers: [playwright-turnstile](https://github.com/CircuitSavage/playwright-turnstile) · [patchright-turnstile](https://github.com/CircuitSavage/patchright-turnstile) · [camoufox-turnstile](https://github.com/CircuitSavage/camoufox-turnstile) · [nodriver-turnstile](https://github.com/CircuitSavage/nodriver-turnstile) · [pydoll-turnstile](https://github.com/CircuitSavage/pydoll-turnstile) · [drissionpage-turnstile](https://github.com/CircuitSavage/drissionpage-turnstile) · [selenium-turnstile](https://github.com/CircuitSavage/selenium-turnstile) · [botasaurus-turnstile](https://github.com/CircuitSavage/botasaurus-turnstile). No browser: [cloudscraper-turnstile](https://github.com/CircuitSavage/cloudscraper-turnstile) · [turnstile-curl](https://github.com/CircuitSavage/turnstile-curl) · [scrapy-turnstile](https://github.com/CircuitSavage/scrapy-turnstile) · [scrapling-turnstile](https://github.com/CircuitSavage/scrapling-turnstile). Agents: [browser-use-turnstile](https://github.com/CircuitSavage/browser-use-turnstile) · [crewai-turnstile](https://github.com/CircuitSavage/crewai-turnstile) · [langchain-turnstile](https://github.com/CircuitSavage/langchain-turnstile). Full list in [awesome-turnstile-solvers](https://github.com/CircuitSavage/awesome-turnstile-solvers).

[cloudflare-turnstile-reversed](https://github.com/CircuitSavage/cloudflare-turnstile-reversed) documents the challenge flow, the widget parameters and the fingerprinting the widget runs before it hands out a token.

## Legitimate use

For automation, QA, and scraping public data you are allowed to access. Respect each target's Terms of Service and `robots.txt`, and rate-limit yourself. Do not use this for credential stuffing or any unauthorized access.

## License

MIT. See [LICENSE](./LICENSE).
