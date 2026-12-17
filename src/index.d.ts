// Type definitions for puppeteer-extra-plugin-turnstile

export interface TurnstilePluginOptions {
  /** Peak API key (pk_...). Defaults to process.env.PEAK_API_KEY. */
  apiKey?: string
  /** Peak app id to credit for revenue share on each solve. Defaults to process.env.PEAK_APP_ID. */
  appId?: string
  /** Optional proxy, e.g. http://user:pass@ip:port. */
  proxy?: string
  /** CSS selector for the Turnstile widget. Defaults to ".cf-turnstile". */
  selector?: string
  /** Try to solve automatically after each page load. Defaults to false. */
  autoSolve?: boolean
  /** In autoSolve mode, rethrow solve errors instead of swallowing them. */
  throwOnError?: boolean
  /** Record turnstile.render() calls on every page so closure callbacks can run. Defaults to true. */
  watch?: boolean
  /** Milliseconds to keep looking for the widget before giving up. Defaults to 10000. 0 checks once. */
  sitekeyWait?: number
  /** Override the Peak endpoint (self-hosted/testing). */
  endpoint?: string
}

export interface InjectResult {
  /** Response inputs created or filled. */
  inputs: number
  /** Callbacks that ran with the token. */
  fired: number
  /** Widget elements found in the DOM. */
  widgets: number
}

export interface SolveOptions extends TurnstilePluginOptions {
  /** Skip the page read and solve this sitekey directly. */
  sitekey?: string
  /** Page URL to send to Peak. Defaults to page.url(). */
  url?: string
  /** Optional Turnstile action. */
  action?: string
  /** Optional Turnstile cData. */
  cData?: string
  /** Optional Turnstile pagedata (chlPageData). */
  pageData?: string
  /** Called after the token is injected. `fired` is 0 when no callback ran. */
  onInject?: (result: InjectResult) => void
}

/** Solve a Turnstile challenge on a Puppeteer page and return the token. */
export function solveTurnstile (page: any, opts?: SolveOptions): Promise<string>

/** Read the sitekey: data-sitekey attribute, recorded render call, widget frame URL. */
export function readSitekey (page: any, selector?: string, wait?: number): Promise<string | null>

/** Record turnstile.render() calls on a page. Call before page.goto(). */
export function watchTurnstile (page: any): Promise<void>

/** Pull the sitekey out of a Turnstile iframe URL. */
export function sitekeyFromSrc (src: string): string | null

/** Write a token into the page and run the widget callbacks. */
export function injectToken (page: any, token: string): Promise<InjectResult>

export class TurnstilePlugin {
  constructor (opts?: TurnstilePluginOptions)
  readonly name: string
}

declare function plugin (opts?: TurnstilePluginOptions): TurnstilePlugin
export default plugin
