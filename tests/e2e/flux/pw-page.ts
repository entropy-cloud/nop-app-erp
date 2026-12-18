/**
 * Playwright-compatible `page` shim built on the flux-test in-page `ft` driver.
 *
 * Goal: let the existing nop-app-erp page objects (CrudListPage / FormDialog /
 * FluxAdapter / Navigation) and ~300 specs run under flux-test with minimal
 * edits. The shim implements the subset of the Playwright Page/Locator API the
 * repo actually uses (see inventory: locator/filter/first/last/nth/getByRole/
 * or/textContent/innerText/getAttribute/count/click/fill/...; page.waitForTimeout
 * / textContent / url / evaluate / getByRole / locator / on / waitForResponse /
 * waitForLoadState / waitForURL / reload / keyboard).
 *
 * It runs INSIDE the browser page (flux-test specs are in-page). Node-only
 * things (fs, execFileSync) are NOT available here — the few specs that need
 * them must use the flux-test-specific path instead.
 */

export interface FtLocatorLike {
  click(opts?: any): Promise<void>;
  dblclick(opts?: any): Promise<void>;
  fill(text: string, opts?: any): Promise<void>;
  type(text: string, opts?: any): Promise<void>;
  press(key: string, opts?: any): Promise<void>;
  hover(opts?: any): Promise<void>;
  text(opts?: any): Promise<string>;
  innerHTML(opts?: any): Promise<string>;
  attr(name: string, opts?: any): Promise<string | null>;
  isVisible(opts?: any): Promise<boolean>;
  isEnabled(opts?: any): Promise<boolean>;
  count(): Promise<number>;
  nth(i: number): FtLocatorLike;
  first(): FtLocatorLike;
  last(): FtLocatorLike;
  locator(sel: string): FtLocatorLike;
  inputValue(opts?: any): Promise<string>;
  selectOption(v: string | string[], opts?: any): Promise<void>;
  check(opts?: any): Promise<void>;
  uncheck(opts?: any): Promise<void>;
  waitFor(state: 'visible' | 'hidden' | 'attached', opts?: any): Promise<void>;
}

export interface FtLike {
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expr: string): Promise<T>;
  locator(sel: string, opts?: any): FtLocatorLike;
  getByRole(role: string, opts?: { name?: string | RegExp; level?: number }): FtLocatorLike;
  getByText(text: string | RegExp, opts?: any): FtLocatorLike;
  getByTestId(id: string, opts?: any): FtLocatorLike;
  getByPlaceholder(text: string | RegExp, opts?: any): FtLocatorLike;
  reload(): Promise<void>;
  url?(): Promise<string>;
  keyboard: { press(chord: string): Promise<void>; type(text: string): Promise<void> };
  mouse: any;
  setViewportSize(w: number | { width: number; height: number }, h?: number): Promise<void>;
  screenshot(opts?: any): Promise<unknown>;
  addInitScript(source: string): Promise<void>;
  setInputFiles(sel: string, files: any): Promise<void>;
  errors(): Array<{ kind: string; message: string }>;
  waitFor(predicate: any, opts?: any): Promise<any>;
  clock: any;
  axe: any;
  [k: string]: any;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface PageEvent {
  type: string;
  fn: (e: any) => void;
}

/** Install (once per page) a fetch wrapper that dispatches Playwright-style `response` events. */
function installFetchDispatcher(ft: FtLike): void {
  const w = window as any;
  if (w.__pwFetchDispatchInstalled) return;
  w.__pwFetchDispatchInstalled = true;
  w.__pwResponseListeners = [];
  const orig = window.fetch.bind(window);
  w.__pwOrigFetch = orig;
  window.fetch = async (...args: any[]) => {
    const resp = await orig(...(args as [RequestInfo, RequestInit?]));
    const url = String((args[0] as any)?.url ?? args[0]);
    const init = args[1] as RequestInit | undefined;
    const postData =
      typeof init?.body === 'string'
        ? init.body
        : init?.body == null
          ? null
          : (() => {
              try {
                return JSON.stringify(init.body);
              } catch {
                return null;
              }
            })();
    try {
      for (const l of w.__pwResponseListeners) {
        l({
          url: () => url,
          status: () => resp.status,
          ok: () => resp.ok,
          json: () => resp.clone().json(),
          text: () => resp.clone().text(),
          request: () => ({ postData: () => postData }),
        });
      }
    } catch {
      /* listener errors must not break the app fetch */
    }
    return resp;
  };
}

/** Playwright-Locator-shaped wrapper over an ft locator + document access. */
export class PwLocator {
  private alts: Array<{ sel: string; opts: PwLocator['opts'] }> = [];
  constructor(
    private ft: FtLike,
    private sel: string,
    private opts: { name?: string | RegExp; level?: number; role?: string; hasText?: string | RegExp; nth?: number; cls?: string; label?: string | RegExp; placeholder?: string | RegExp; exact?: boolean } = {},
    private doc: Document = document,
    private parent?: PwLocator,
  ) {}

  // ── selectors ────────────────────────────────────────────────
  locator(sub: string): PwLocator {
    return new PwLocator(this.ft, sub, {}, this.doc, this);
  }
  getByRole(role: string, opts: { name?: string | RegExp; level?: number } = {}): PwLocator {
    return new PwLocator(this.ft, role, { ...opts, role }, this.doc, this);
  }
  getByText(text: string | RegExp, opts: any = {}): PwLocator {
    return new PwLocator(this.ft, '*', { ...opts, hasText: text }, this.doc, this);
  }
  getByTestId(id: string): PwLocator {
    return new PwLocator(this.ft, `[data-testid="${id}"]`, this.opts, this.doc, this);
  }
  getByPlaceholder(placeholder: string | RegExp, opts: any = {}): PwLocator {
    return new PwLocator(this.ft, '[placeholder]', { ...this.opts, ...opts, placeholder }, this.doc, this.parent);
  }
  getByLabel(label: string | RegExp, opts: any = {}): PwLocator {
    // Playwright getByLabel: form control associated via <label for>, aria-label
    // or wrapper label text. Implemented as text-candidate resolution on demand
    // in `labeledCandidates()`; here we cheat with an aria-label/name heuristic
    // selector plus post-filter.
    return new PwLocator(this.ft, this.sel, { ...this.opts, ...opts, label: label }, this.doc, this.parent);
  }
  filter(opts: { hasText?: string | RegExp; has?: PwLocator }): PwLocator {
    return new PwLocator(this.ft, this.sel, { ...this.opts, hasText: opts.hasText }, this.doc, this.parent);
  }
  or(other: PwLocator): PwLocator {
    // union: register the alternative locator so candidates() matches either
    const merged = new PwLocator(this.ft, this.sel, this.opts, this.doc, this.parent);
    merged.alts = [...this.alts, { sel: other.sel, opts: other.opts }, ...other.alts];
    return merged;
  }
  first(): PwLocator {
    return new PwLocator(this.ft, this.sel, { ...this.opts, nth: 0 }, this.doc, this.parent);
  }
  last(): PwLocator {
    return new PwLocator(this.ft, this.sel, { ...this.opts, nth: -1 }, this.doc, this.parent);
  }
  nth(i: number): PwLocator {
    return new PwLocator(this.ft, this.sel, { ...this.opts, nth: i }, this.doc, this.parent);
  }
  page(): PwLike {
    return new PwLike(this.ft);
  }

  // ── resolution ───────────────────────────────────────────────
  /** Translate Playwright-only CSS pseudo-classes into a plain selector + text filter. */
  private normalize(): { selector: string; textContains?: string } {
    // Playwright text engine: `text=foo`, `text="foo"`.
    const textEngine = this.sel.match(/^text=(?:"([^"]*)"|'([^']*)'|(.*))$/);
    if (textEngine) {
      return { selector: '*', textContains: textEngine[1] ?? textEngine[2] ?? textEngine[3] ?? '' };
    }
    const m = this.sel.match(/^(.*?):has-text\((["'])(.*?)\2\)(.*)$/);
    if (m) {
      return { selector: (m[1] + (m[4] ?? '')).trim() || '*', textContains: m[3] };
    }
    // Playwright selector chains: `sel >> visible=true` — the shim resolves
    // visibility at the isVisible stage, so just strip the chain suffix.
    const stripped = this.sel.replace(/\s*>>\s*visible=true\s*/g, ',').replace(/,\s*,/g, ',').replace(/^[,\s]+|[,\s]+$/g, '');
    return { selector: stripped || this.sel };
  }

  /** Root elements to search within: parent scope chain or the document. */
  private roots(): Element[] {
    if (!this.parent) return [this.doc.documentElement];
    return this.parent.candidates();
  }

  private candidates(): Element[] {
    const primary = this.collectOne(this.sel, this.opts);
    const seen = new Set<Element>();
    const out: Element[] = [];
    for (const el of primary) {
      if (!seen.has(el)) { seen.add(el); out.push(el); }
    }
    for (const alt of this.alts) {
      for (const el of this.collectOne(alt.sel, alt.opts)) {
        if (!seen.has(el)) { seen.add(el); out.push(el); }
      }
    }
    if (this.opts.nth !== undefined) {
      const i = this.opts.nth! < 0 ? out.length + this.opts.nth! : this.opts.nth!;
      return out[i] ? [out[i]] : [];
    }
    return out;
  }

  private collectOne(sel: string, opts: PwLocator['opts']): Element[] {
    const roots = this.roots();
    let base: Element[] = [];
    if (opts.role) {
      const role = opts.role;
      const map: Record<string, string> = {
        button: 'button, [role="button"], input[type="submit"], input[type="button"]',
        link: 'a, [role="link"]',
        textbox: 'input, textarea, [role="textbox"]',
        checkbox: 'input[type="checkbox"], [role="checkbox"]',
        combobox: 'select, [role="combobox"]',
        tab: '[role="tab"], [data-slot="tabs-trigger"]',
        option: '[role="option"], [data-slot="combobox-item"], [data-slot*="option"]',
        menuitem: '[role="menuitem"]',
        dialog: '[role="dialog"]',
        heading: 'h1,h2,h3,h4,h5,h6',
        spinbutton: 'input[type="number"], [role="spinbutton"]',
      };
      const scopeSel = map[role] ?? `[role="${role}"]`;
      base = roots.flatMap((r) =>
        r === this.doc.documentElement
          ? Array.from(this.doc.querySelectorAll(scopeSel))
          : Array.from(r.querySelectorAll(scopeSel)),
      );
      if (opts.name) {
        const pat = opts.name;
        const exact = (this.opts as { exact?: boolean }).exact === true;
        base = base.filter((el) => {
          const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.textContent || '').trim();
          if (typeof pat === 'string') return exact ? label === pat : label.includes(pat);
          return pat.test(label);
        });
      }
    } else if (opts.placeholder !== undefined) {
      // Playwright getByPlaceholder: form controls whose placeholder attribute
      // matches the string (substring) or RegExp.
      const pat = opts.placeholder;
      const controls = roots.flatMap((r) =>
        r === this.doc.documentElement
          ? Array.from(this.doc.querySelectorAll('input[placeholder], textarea[placeholder]'))
          : Array.from(r.querySelectorAll('input[placeholder], textarea[placeholder]')),
      );
      base = controls.filter((el) => {
        const ph = el.getAttribute('placeholder') ?? '';
        return typeof pat === 'string' ? ph.includes(pat) : pat.test(ph);
      });
    } else if (opts.hasText !== undefined) {
      const scope = sel || '*';
      base = roots.flatMap((r) =>
        r === this.doc.documentElement
          ? Array.from(this.doc.querySelectorAll(scope))
          : Array.from(r.querySelectorAll(scope)),
      );
      base = base.filter((el) => {
        const t = (el as HTMLElement).innerText ?? el.textContent ?? '';
        return typeof opts.hasText === 'string'
          ? t.includes(opts.hasText)
          : (opts.hasText as RegExp).test(t);
      });
    } else if (opts.label !== undefined) {
      // Playwright getByLabel semantics: <label for=id>, aria-label, or
      // aria-labelledby text match against form controls.
      const pat = opts.label;
      const controls = roots.flatMap((r) =>
        r === this.doc.documentElement
          ? Array.from(this.doc.querySelectorAll('input, textarea, select, [role="textbox"]'))
          : Array.from(r.querySelectorAll('input, textarea, select, [role="textbox"]')),
      );
      base = controls.filter((el) => {
        const aria = el.getAttribute('aria-label');
        if (aria && (typeof pat === 'string' ? aria.includes(pat) : pat.test(aria))) return true;
        const labelledby = el.getAttribute('aria-labelledby');
        if (labelledby) {
          const text = labelledby
            .split(/\s+/)
            .map((id) => this.doc.getElementById(id)?.textContent ?? '')
            .join(' ');
          if (typeof pat === 'string' ? text.includes(pat) : pat.test(text)) return true;
        }
        const id = el.id;
        if (id) {
          const label = this.doc.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent ?? '';
          if (typeof pat === 'string' ? label.includes(pat) : pat.test(label)) return true;
        }
        // wrapper <label><input/></label>
        const wrap = el.closest('label')?.textContent ?? '';
        return typeof pat === 'string' ? wrap.includes(pat) : pat.test(wrap);
      });
    } else {
      const norm = this.normalize();
      const sel = norm.selector || '*';
      try {
        base = roots.flatMap((r) =>
          r === this.doc.documentElement
            ? Array.from(this.doc.querySelectorAll(sel))
            : Array.from(r.querySelectorAll(sel)),
        );
      } catch {
        base = [];
      }
      if (norm.textContains !== undefined) {
        base = base.filter((el) => ((el as HTMLElement).innerText ?? el.textContent ?? '').includes(norm.textContains!));
      }
    }
    // getByRole(...).filter({ hasText }) must intersect both constraints; the
    // role branch above returns early and would otherwise drop hasText,
    // silently resolving to the first role match (e.g. clicking 查看 instead
    // of 作废 in a row action list).
    if (opts.role && opts.hasText !== undefined) {
      const pat = opts.hasText;
      base = base.filter((el) => {
        const t = (el as HTMLElement).innerText ?? el.textContent ?? '';
        return typeof pat === 'string' ? t.includes(pat) : pat.test(t);
      });
    }
    return base;
  }

  async count(): Promise<number> {
    return this.candidates().length;
  }
  async isVisible(): Promise<boolean> {
    const el = this.candidates()[0];
    if (!el) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && (el as HTMLElement).checkVisibility?.() !== false;
  }
  async isEnabled(): Promise<boolean> {
    const el = this.candidates()[0];
    return Boolean(el && !(el as HTMLButtonElement).disabled);
  }
  async isChecked(): Promise<boolean> {
    const el = this.candidates()[0] as HTMLInputElement | undefined;
    return Boolean(el && el.checked);
  }
  async textContent(): Promise<string | null> {
    const el = this.candidates()[0];
    return el ? (el.textContent ?? '') : null;
  }
  async innerText(): Promise<string> {
    const el = this.candidates()[0];
    return el ? ((el as HTMLElement).innerText ?? el.textContent ?? '') : '';
  }
  async inputValue(): Promise<string> {
    const el = this.candidates()[0] as HTMLInputElement | HTMLTextAreaElement | null;
    return el ? (el.value ?? '') : '';
  }
  async getAttribute(name: string): Promise<string | null> {
    const el = this.candidates()[0];
    return el ? el.getAttribute(name) : null;
  }
  /**
   * Playwright `locator.evaluate(fn, arg)`: run `fn(element, arg)` in the page.
   * The element is handed over by temporarily tagging it with a unique data
   * attribute and re-querying it inside the page evaluation (DOM nodes cannot
   * cross the ft.evaluate string boundary).
   */
  async evaluate<T = unknown>(expr: string | ((...args: any[]) => T), arg?: unknown): Promise<T> {
    const el = this.candidates()[0] as HTMLElement | undefined;
    if (!el) return undefined as T;
    const marker = `pw_eval_${Math.random().toString(36).slice(2)}`;
    el.setAttribute('data-pw-eval', marker);
    try {
      const lookup = `document.querySelector('[data-pw-eval="${marker}"]')`;
      const body =
        typeof expr === 'string'
          ? `(() => { const element = ${lookup}; return (${expr}); })()`
          : `(() => { const element = ${lookup}; return (${expr.toString()})(element, ${JSON.stringify(arg ?? null)}); })()`;
      return (await this.ft.evaluate(body)) as T;
    } finally {
      el.removeAttribute('data-pw-eval');
    }
  }
  async click(opts: any = {}): Promise<void> {
    const el = this.candidates().find((e) => (getComputedStyle(e).display !== 'none'));
    if (!el) throw new Error(`locator click: no element for ${this.sel}`);
    // Radix-style triggers (combobox/dropdown/select) toggle on pointerdown —
    // replay the full pointer+mouse sequence, not just `click()`.
    const rect = (el as HTMLElement).getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const common = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
    (el as HTMLElement).dispatchEvent(new PointerEvent('pointerdown', { ...common, pointerId: 1, isPrimary: true, pointerType: 'mouse' } as any));
    el.dispatchEvent(new MouseEvent('mousedown', common));
    (el as HTMLElement).dispatchEvent(new PointerEvent('pointerup', { ...common, pointerId: 1, isPrimary: true, pointerType: 'mouse' } as any));
    el.dispatchEvent(new MouseEvent('mouseup', common));
    el.dispatchEvent(new MouseEvent('click', common));
    await sleep(50);
  }
  async dblclick(): Promise<void> {
    const el = this.candidates()[0] as HTMLElement | undefined;
    el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }
  async fill(text: string): Promise<void> {
    const el = this.candidates()[0] as HTMLInputElement | HTMLTextAreaElement | undefined;
    if (!el) throw new Error(`locator fill: no element for ${this.sel}`);
    el.focus();
    const setter = Object.getOwnPropertyDescriptor(
      el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value',
    )?.set;
    setter?.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async type(text: string): Promise<void> {
    await this.fill(text);
  }
  async clear(): Promise<void> {
    await this.fill('');
  }
  async press(key: string): Promise<void> {
    const el = this.candidates()[0] as HTMLElement | undefined;
    el?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    el?.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
  }
  async hover(): Promise<void> {
    const el = this.candidates()[0] as HTMLElement | undefined;
    el?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  }
  async selectOption(value: any): Promise<void> {
    const el = this.candidates()[0] as HTMLSelectElement | undefined;
    if (!el) throw new Error(`locator selectOption: no element for ${this.sel}`);
    const val = typeof value === 'string' ? value : value?.[0];
    el.value = String(val);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async check(): Promise<void> { (this.candidates()[0] as HTMLElement | undefined)?.click(); }
  async uncheck(): Promise<void> { /* no-op for checkbox toggle semantics */ }
  async waitFor(stateOrOpts: any, opts: any = {}): Promise<void> {
    // Playwright signature: locator.waitFor({ state, timeout }) — also accept
    // the positional (state, opts) form for convenience.
    let state = stateOrOpts;
    let options = opts;
    if (stateOrOpts && typeof stateOrOpts === 'object') {
      state = stateOrOpts.state ?? 'visible';
      options = stateOrOpts;
    }
    const timeout = options?.timeout ?? options?.timeoutMs ?? 10_000;
    const deadline = Date.now() + timeout;
    for (;;) {
      const n = this.candidates().length;
      const visible = n > 0 && (await this.isVisible());
      if (state === 'visible' && visible) return;
      if (state === 'attached' && n > 0) return;
      if (state === 'hidden' && !visible) return;
      if (Date.now() > deadline) throw new Error(`waitFor(${state}) timeout for ${this.sel}`);
      await sleep(100);
    }
  }
  async allTextContents(): Promise<string[]> {
    return this.candidates().map((e) => (e as HTMLElement).innerText ?? e.textContent ?? '');
  }
  async boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> {
    const el = this.candidates()[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }
  async locatorIsVisible(): Promise<boolean> { return this.isVisible(); }
}

const listeners: Array<{ type: string; fn: (e: any) => void }> = [];

/** Playwright-like `page` object (in-page implementation). */
export class PwLike {
  private _listeners: Array<{ type: string; fn: (e: any) => void }> = [];

  constructor(public readonly ft: FtLike) {
    installFetchDispatcher(ft);
    // Desktop viewport: a narrow default headless window flips flux selects to
    // the mobile variant (select-mobile-trigger) and breaks desktop selectors.
    this.setViewportSize(1440, 900).catch(() => {});
    if (typeof window !== 'undefined') {
      const w = window as any;
      if (!w.__pwResponseDispatch) {
        w.__pwResponseDispatch = (resp: any) => {
          for (const all of [this._listeners, listeners]) {
            for (const l of all) {
              if (l.type === 'response') {
                try { l.fn(resp); } catch { /* ignore */ }
              }
            }
          }
        };
        w.__pwResponseListeners.push(w.__pwResponseDispatch);
      }
    }
  }

  locator(sel: string, opts?: any): PwLocator { return new PwLocator(this.ft, sel, opts ?? {}); }
  getByRole(role: string, opts: any = {}): PwLocator { return new PwLocator(this.ft, role, { ...opts, role }); }
  getByPlaceholder(placeholder: string | RegExp, opts: any = {}): PwLocator {
    return new PwLocator(this.ft, '[placeholder]', { ...opts, placeholder });
  }
  getByText(text: string | RegExp, opts: any = {}): PwLocator { return new PwLocator(this.ft, '*', { ...opts, hasText: text }); }
  getByTestId(id: string): PwLocator { return new PwLocator(this.ft, `[data-testid="${id}"]`); }
  getByLabel(label: string | RegExp, opts: any = {}): PwLocator { return new PwLocator(this.ft, '', { ...opts, label }); }

  async goto(url: string): Promise<void> {
    if (/^https?:/.test(url)) { await this.ft.goto(url); return; }
    // relative: resolve against current origin; hash-only change is safe
    const target = new URL(url, location.origin + location.pathname).toString();
    if (target.startsWith(location.origin) && target.split('#')[0] === location.href.split('#')[0]) {
      // same-document hash navigation: ft.goto handles it
      await this.ft.goto(target);
    } else {
      await this.ft.goto(target);
    }
  }
  async reload(): Promise<void> { await this.ft.reload(); }
  async url(): Promise<string> { return location.href; }
  async title(): Promise<string> { return document.title; }
  async textContent(sel: string): Promise<string> { return (await this.locator(sel).first().textContent()) ?? ''; }
  async evaluate(expr: string | ((...args: any[]) => any), arg?: unknown): Promise<any> {
    if (typeof expr === 'string') return this.ft.evaluate(expr);
    // Playwright form: page.evaluate(fn, arg) — serialize the function and
    // invoke it with the (JSON) argument; we run in-page so `document` is live.
    return this.ft.evaluate(`(${expr.toString()})(${JSON.stringify(arg ?? null)})`);
  }
  async waitForFunction(fn: string | ((...args: any[]) => any), arg?: unknown, opts: any = {}): Promise<void> {
    const timeout = opts.timeout ?? 15_000;
    const expr = typeof fn === 'string' ? fn : `(${fn.toString()})(${JSON.stringify(arg ?? null)})`;
    const deadline = Date.now() + timeout;
    for (;;) {
      let ok = false;
      try { ok = !!(await this.ft.evaluate(expr)); } catch {}
      if (ok) return;
      if (Date.now() > deadline) throw new Error('waitForFunction timeout');
      await sleep(100);
    }
  }
  async waitForTimeout(ms: number): Promise<void> { await sleep(ms); }
  async waitForLoadState(_state?: string, _opts?: any): Promise<void> {
    // best-effort: wait for document readyState + a settle tick
    const deadline = Date.now() + 10_000;
    while (document.readyState !== 'complete' && Date.now() < deadline) await sleep(100);
    await sleep(200);
  }
  async waitForSelector(sel: string, opts: any = {}): Promise<void> { await this.locator(sel).first().waitFor('visible', opts); }
  async waitForURL(pred: any, opts: any = {}): Promise<void> {
    const timeout = opts.timeout ?? 30_000;
    const deadline = Date.now() + timeout;
    for (;;) {
      const ok = typeof pred === 'string' ? location.href.includes(pred) : typeof pred === 'function' ? pred(new URL(location.href)) : pred.test(location.href);
      if (ok) return;
      if (Date.now() > deadline) throw new Error('waitForURL timeout: ' + location.href);
      await sleep(100);
    }
  }
  async waitForResponse(matcher: any, opts: any = {}): Promise<any> {
    // in-page fetch instrumentation: wrap window.fetch to resolve on match
    const timeout = opts.timeout ?? 15_000;
    return new Promise((resolve, reject) => {
      const orig = window.fetch;
      const timer = setTimeout(() => { window.fetch = orig; reject(new Error('waitForResponse timeout')); }, timeout);
      window.fetch = async (...args: any[]) => {
        const resp = await orig.apply(window, args as any);
        try {
          const url = String(resp.url || args[0]);
          const match = typeof matcher === 'string' ? url.includes(matcher) : typeof matcher === 'function' ? matcher({ url: () => url, request: () => ({ method: () => ({ request: () => '' }) }) }) : matcher.test(url);
          if (match) {
            clearTimeout(timer);
            window.fetch = orig;
            const clone = resp.clone();
            resolve({
              ok: () => resp.status >= 200 && resp.status < 300,
              status: () => resp.status,
              url: () => url,
              json: () => clone.json(),
              text: () => clone.text(),
            });
          }
        } catch {}
        return resp;
      };
    });
  }
  async waitForRequest(matcher: any, opts: any = {}): Promise<any> { return this.waitForResponse(matcher, opts); }
  async waitForEvent(name: string, opts: any = {}): Promise<any> {
    if (name === 'download') return this.ft.waitForDownload(opts.trigger);
    return this.waitForResponse('__never__', opts).catch(() => undefined);
  }
  on(event: string, fn: (e: any) => void): void {
    this._listeners.push({ type: event, fn });
    listeners.push({ type: event, fn });
  }
  async route(pattern: any, handler: any): Promise<void> { /* mock-layer: not supported in-page; specs using it migrate separately */ }
  async addInitScript(fn: string | (() => void)): Promise<void> {
    const src = typeof fn === 'string' ? fn : `(${fn.toString()})()`;
    await this.ft.addInitScript(src);
  }
  async addStyleTag(opts: any): Promise<void> {
    const style = document.createElement('style');
    style.textContent = opts?.content ?? '';
    document.head.appendChild(style);
  }
  async setViewportSize(w: number | { width: number; height: number }, h?: number): Promise<void> {
    // Playwright form: setViewportSize({width, height}); also accept (w, h).
    const width = typeof w === 'object' ? w.width : w;
    const height = typeof w === 'object' ? w.height : h;
    // The driver's emulation bridge may not be armed yet when a spec sets the
    // viewport first thing on a fresh tab ("Invalid parameters") — retry.
    let lastErr: unknown;
    for (let i = 0; i < 4; i++) {
      try {
        await this.ft.setViewportSize(width, height);
        return;
      } catch (e) {
        lastErr = e;
        await sleep(400);
      }
    }
    throw lastErr;
  }
  async screenshot(opts: any = {}): Promise<any> { return this.ft.screenshot(opts); }
  keyboard = { press: (k: string) => this.ft.keyboard.press(k), type: (t: string) => this.ft.keyboard.type(t) };
  context(): any {
    const self = this;
    return {
      cookies: async () => {
        // read cookie via document.cookie (non-httpOnly only). For httpOnly
        // nop-token, fall back to the login token stored in sessionStorage.
        const jar = document.cookie ? document.cookie.split(';').map((c) => {
          const i = c.indexOf('=');
          return { name: c.slice(0, i).trim(), value: c.slice(i + 1).trim() };
        }) : [];
        try {
          const store = JSON.parse(sessionStorage.getItem('auth:tokens:v1') || sessionStorage.getItem('auth:v2') || 'null');
          const tok = store?.accessToken ?? store?.state?.accessToken ?? store?.token;
          if (tok && !jar.some((c) => c.name === 'nop-token')) jar.push({ name: 'nop-token', value: tok });
        } catch {}
        return jar;
      },
      addCookies: async (_cookies: any[]) => {},
      clearCookies: async () => { try { localStorage.clear(); sessionStorage.clear(); } catch {} },
      storageState: async (_opts?: any) => ({ cookies: [], origins: [] }),
    };
  }
  request = {
    post: async (url: string, opts: any = {}) => this.rpc('POST', url, opts),
    get: async (url: string, opts: any = {}) => this.rpc('GET', url, opts),
    fetch: async (url: string, opts: any = {}) => this.rpc(opts.method ?? 'GET', url, opts),
  };
  private async rpc(method: string, url: string, opts: any): Promise<any> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    let token: string | null = null;
    try {
      const store = JSON.parse(sessionStorage.getItem('auth:tokens:v1') || sessionStorage.getItem('auth:v2') || 'null');
      token = store?.accessToken ?? store?.state?.accessToken ?? store?.state?.tokens?.accessToken ?? store?.token ?? null;
    } catch {}
    if (!token) {
      try { token = localStorage.getItem('nop-token'); } catch {}
    }
    if (token && !Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
      headers.Authorization = `Bearer ${token}`;
    }

    // Transport policy: e2e specs never hit /graphql. Legacy spec code that
    // POSTs a GraphQL operation through page.request is translated to the REST
    // endpoint /r/{Entity}__{action} at this boundary (see parseGraphQlOperation).
    let bodyData = opts.data;
    let targetUrl = url;
    let wrapOp: string | null = null;
    if (typeof targetUrl === 'string' && /\/graphql(\?|$)/.test(targetUrl) && method === 'POST' && bodyData?.query) {
      const { parseGraphQlOperations } = await import('./rest-client');
      const ops = parseGraphQlOperations(String(bodyData.query), bodyData.variables);
      wrapOp = ops.map((o) => o.alias ?? o.operation).join('|') || null;
      // multi-op: execute sequentially, single-op: single endpoint
      if (ops.length > 1) {
        const data: Record<string, unknown> = {};
        let firstError: { message: string; extensions: Record<string, unknown> } | null = null;
        let status = 0;
        for (const op of ops) {
          const resp2 = await this.rpc('POST', `/r/${op.operation}`, { headers, data: op.body });
          const j2: any = await resp2.json();
          if (j2.status === 0) data[op.alias ?? op.operation] = j2.data;
          else if (!firstError) {
            status = -1;
            firstError = { message: (j2.raw && (j2.raw.msg || j2.raw.message)) || `status=${j2.status}`, extensions: { 'nop-error-code': j2.raw && j2.raw.code, 'nop-status': j2.status } };
          }
        }
        return {
          ok: () => status === 0,
          status: () => (status === 0 ? 200 : 500),
          json: async () => ({ status, data: firstError ? null : data, errors: firstError ? [firstError] : null, extensions: firstError ? firstError.extensions : null }),
          text: async () => JSON.stringify({ status, data: firstError ? null : data, errors: firstError ? [firstError] : null }),
          body: async () => new Uint8Array(),
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      const parsed = ops[0];
      targetUrl = `/r/${parsed.operation}`;
      bodyData = parsed.body;
      wrapOp = parsed.alias ?? parsed.operation;
    }

    const target = /^https?:/.test(targetUrl) ? targetUrl : new URL(targetUrl, location.origin).toString();
    const init: RequestInit = { method, headers };
    // An explicit Authorization header is an identity override (as-user E2E
    // helpers): ambient session cookies must not outrank it.
    if (Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
      init.credentials = 'omit';
    }
    if (bodyData !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(bodyData); }
    const resp = await fetch(target, init);
    const raw = await resp.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(raw);
    let json: any;
    try { json = JSON.parse(text); } catch { json = text; }
    if (wrapOp && json && typeof json === 'object' && 'status' in json) {
      // legacy GraphQL envelope shape: data keyed by operation name
      json = {
        status: json.status,
        data: json.status === 0 ? { [wrapOp]: (json as any).data } : null,
        errors: json.status === 0 ? null : [{ message: (json as any).msg ?? `status=${json.status}` }],
        extensions: { 'nop-error-code': (json as any).code, 'nop-status': json.status },
      };
    }
    return {
      ok: () => resp.ok,
      status: () => resp.status,
      json: async () => json,
      text: async () => text,
      body: async () => new Uint8Array(raw),
      arrayBuffer: async () => raw,
    };
  }
}

export function makePwPage(ft: FtLike): any {
  return new PwLike(ft);
}

// Playwright-compatible type aliases for specs that used `@playwright/test`
// types. The flux-test runner strips type-only imports at bundle time; these
// aliases keep editor/typecheck surfaces working after the Playwright
// dependency is removed (E5).
export type Page = PwLike;
export type Locator = PwLocator;
export type Response = any;
