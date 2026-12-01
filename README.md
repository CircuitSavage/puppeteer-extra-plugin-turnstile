<a href="https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile">
  <img src="https://raw.githubusercontent.com/CircuitSavage/puppeteer-extra-plugin-turnstile/main/assets/peak-banner.png" alt="Peak: a solver API for Cloudflare Turnstile and the 5-second challenge" width="100%">
</a>

# puppeteer-extra-plugin-turnstile

**puppeteer-extra-plugin-turnstile** is a puppeteer-extra plugin that solves Cloudflare Turnstile automatically. It adds `page.solveTurnstile()`: it reads the sitekey from the DOM, gets a token from the Peak API, injects it into the widget, and fires the success callback.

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

Solve every page automatically after it loads, whenever a widget is present:

```js
puppeteer.use(Turnstile({ apiKey: process.env.PEAK_API_KEY, autoSolve: true }))
```

## Options

Pass options to the factory, or override any of them per call in `page.solveTurnstile(opts)`.

| Option        | Default                    | Description                                             |
| ------------- | -------------------------- | ------------------------------------------------------- |
| `apiKey`      | `process.env.PEAK_API_KEY` | Peak API key (`pk_...`).                                 |
| `appId`       | `process.env.PEAK_APP_ID`  | Peak app id to credit for revenue share (see below).    |
| `proxy`       | `undefined`                | Optional proxy `http://user:pass@ip:port`. Without one, Peak solves from its own IPs. |
| `selector`    | `.cf-turnstile`            | CSS selector for the widget.                            |
| `autoSolve`   | `false`                    | Solve automatically after each page load.               |
| `sitekey`     | read from DOM              | Solve this sitekey directly (per call).                 |
| `url`         | `page.url()`               | Page URL sent to Peak (per call).                       |
| `action`, `cData`, `pageData` | `undefined` | Optional advanced Turnstile parameters.               |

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

Peak returns `{ "success": true, "data": { "token": "0.AgAAA..." }, "cost": 0.0009 }`. The plugin writes that token into the widget's `cf-turnstile-response` input and calls the `data-callback` handler so the page behaves as if a human passed. Peak also supports the Cloudflare 5s challenge (`"task_type": "cloudflare5stask"`).

## Troubleshooting

Every error this plugin throws starts with `[turnstile]`. With `autoSolve: true` the plugin swallows the error unless you also set `throwOnError: true`, so run with `DEBUG=puppeteer-extra-plugin:turnstile` to see it.

- **`Error: Cannot find module 'puppeteer-extra-plugin'`.** Versions up to 1.1.1 listed that module as an optional peer dependency, and npm skips those. Reinstall from GitHub to get 1.1.2, which installs it for you, or run `npm install puppeteer-extra-plugin`.
- **`npm install puppeteer-extra-plugin-turnstile` returns `E404`.** The package is not on the npm registry yet. Install it with `npm install github:CircuitSavage/puppeteer-extra-plugin-turnstile`.
- **`[turnstile] Peak solve failed: Missing required fields: sitekey, url, proxy`.** You are on 1.1.1 or older and solved with no `proxy`. Those versions sent the proxied task every time, and Peak's API refuses that task when the proxy is absent. 1.1.2 sends the proxyless task when you pass no proxy.
- **`[turnstile] missing Peak API key (set PEAK_API_KEY or pass apiKey)`.** Neither `apiKey` nor `PEAK_API_KEY` held a key. Keys start with `pk_`; the free one comes from the [dashboard](https://peak.fo/?utm_source=github&utm_medium=readme&utm_campaign=packages&utm_content=puppeteer-extra-plugin-turnstile).
- **`[turnstile] no Turnstile widget found on the page`.** `page.solveTurnstile()` ran before the widget rendered, or the site renders it with `turnstile.render()` on an element that has no `data-sitekey` attribute. Wait for the `challenges.cloudflare.com` iframe first, or pass `sitekey`. [How to find a Cloudflare Turnstile sitekey](https://blog.peak.fo/how-to-find-a-cloudflare-turnstile-sitekey/) shows where sites hide it.
- **`[turnstile] Peak solve failed: ...`** Peak answered without `success: true`. The text after the colon is Peak's own reason, or the HTTP status when there was none: an unknown key, an empty balance, a sitekey that does not belong to the URL, or a proxy Peak could not connect through. Peak does not bill a failed solve. The [Cloudflare Turnstile error codes](https://blog.peak.fo/cloudflare-turnstile-error-codes/) post covers the widget-side codes (110200, 300030, 600010 and the rest).
- **`TypeError: fetch failed`.** The HTTPS call to `api.peak.fo` never completed: DNS, TLS, or a firewall on your side. Node's built-in `fetch` ignores `HTTPS_PROXY` by default, and the `proxy` option goes to Peak for the solve, so neither one routes this call.
- **The token came back and the form still does nothing.** The plugin fills `cf-turnstile-response` and calls the function named in the widget's `data-callback` attribute. A site that passes a closure to `turnstile.render({ callback })` keeps that function out of reach. Click the submit button yourself, or call the site's own handler through `page.evaluate`. [cf-turnstile-response is empty](https://blog.peak.fo/cf-turnstile-response-empty/) and [the cf-turnstile-response token explained](https://blog.peak.fo/the-cf-turnstile-response-token-explained/) cover the field.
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
