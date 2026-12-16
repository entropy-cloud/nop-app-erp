/**
 * flux-test compatibility layer for the nop-app-erp Playwright specs.
 *
 * The 307 specs + page objects are written against @playwright/test's
 * `test` / `describe` / `expect` / `page` shapes. We are migrating the whole
 * suite to the flux-test runner, which executes specs IN-PAGE (browser JS
 * context) with the `ft` driver. This module supplies Playwright-compatible
 * registration + assertion + page objects on top of `ft`:
 *
 *   import { test, expect, describe } from './compat';
 *
 *   test.describe('...', () => {
 *     test('...', async ({ page }) => { ... });   // page = PwLike(ft)
 *   });
 *
 * A spec file runs its `test(...)` registrations immediately at import time
 * (they only push into a list); the flux-test entry point (`export default`)
 * drains the list and runs each case sequentially.
 *
 * Assertion semantics are in-memory comparisons — zero extra network/browser
 * cost compared with plain JS comparisons (only failures throw). They do NOT
 * go through the gateway like `ft.expect.*` does (which sends one WS message
 * per assertion), so using Playwright-style `expect` is actually cheaper.
 */

import { PwLike, PwLocator } from './pw-page';

// ── test registration ────────────────────────────────────────────────────

export interface TestCase {
  title: string;
  fn: (ctx: TestContext) => Promise<void> | void;
  timeoutMs?: number;
}

export interface TestContext {
  page: any;
  ft: any;
  request: any;
}

const cases: TestCase[] = [];
let currentDescribe: string[] = [];
let currentSkipped = false;
const skippedTitles = new Set<string>();

function fullTitle(title: string): string {
  return [...currentDescribe, title].filter(Boolean).join(' › ');
}

export interface TestFn {
  (title: string, fn: (ctx: TestContext) => Promise<void> | void): void;
  describe: (title: string, fn: () => void) => void;
  skip: (title: string, fn?: (ctx: TestContext) => Promise<void> | void) => void;
  setTimeout: (ms: number) => void;
  beforeEach: (fn: (ctx: TestContext) => Promise<void> | void) => void;
  afterAll: (fn: () => Promise<void> | void) => void;
  afterEach: (fn: () => Promise<void> | void) => void;
  beforeAll: (fn: () => Promise<void> | void) => void;
  only: (title: string, fn: (ctx: TestContext) => Promise<void> | void) => void;
  describeConfigure: (opts: any) => void;
}

const hooks: { beforeEach: Array<() => any>; afterEach: Array<() => any>; beforeAll: Array<() => any>; afterAll: Array<() => any> } = {
  beforeEach: [],
  afterEach: [],
  beforeAll: [],
  afterAll: [],
};
let pendingTimeout: number | undefined;

export const test: TestFn = Object.assign(
  (title: string, fn: (ctx: TestContext) => Promise<void> | void) => {
    const full = fullTitle(title);
    if (currentSkipped) skippedTitles.add(full);
    cases.push({ title: full, fn, timeoutMs: pendingTimeout });
    pendingTimeout = undefined;
  },
  {
    describe(title: string, fn: () => void) {
      currentDescribe.push(title);
      const prevSkipped = currentSkipped;
      try {
        fn();
      } finally {
        currentDescribe.pop();
        currentSkipped = prevSkipped;
      }
    },
    skip(_title: string, _fn?: any) {
      /* registered as a skipped placeholder — omitted from the run list */
    },
    setTimeout(ms: number) {
      pendingTimeout = ms;
    },
    beforeEach(fn: () => any) {
      hooks.beforeEach.push(fn);
    },
    afterEach(fn: () => any) {
      hooks.afterEach.push(fn);
    },
    beforeAll(fn: () => any) {
      hooks.beforeAll.push(fn);
    },
    afterAll(fn: () => any) {
      hooks.afterAll.push(fn);
    },
    only(title: string, fn: (ctx: TestContext) => Promise<void> | void) {
      cases.push({ title: fullTitle(title), fn, timeoutMs: pendingTimeout });
      pendingTimeout = undefined;
    },
    describeConfigure(_opts: any) {
      /* serial mode is the flux-test default for a single page */
    },
  },
) as TestFn;

// describe.skip / test.skip for engine-specific case families (e.g. AMIS DOM
// verification against `.cxd-*` markup, which the flux front-end never renders).
(test as any).describe.skip = (title: string, fn: () => void) => {
  currentDescribe.push(title);
  const prevSkipped = currentSkipped;
  currentSkipped = true;
  try {
    fn();
  } finally {
    currentDescribe.pop();
    currentSkipped = prevSkipped;
  }
};
(test as any).skip = (title: string, fn?: (ctx: TestContext) => Promise<void> | void) => {
  if (fn) {
    const full = fullTitle(title);
    skippedTitles.add(full);
    cases.push({ title: full, fn, timeoutMs: undefined });
  }
};

export function isCaseSkipped(c: TestCase): boolean {
  return skippedTitles.has(c.title);
}

export function resetRegistry(): void {
  cases.length = 0;
  currentDescribe = [];
  currentSkipped = false;
  skippedTitles.clear();
  hooks.beforeEach.length = 0;
  hooks.afterEach.length = 0;
  hooks.beforeAll.length = 0;
  hooks.afterAll.length = 0;
}

export function registeredCases(): TestCase[] {
  return cases;
}

// ── expect ───────────────────────────────────────────────────────────────

export interface Expectation {
  not: Expectation;
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toBeDefined(): void;
  toBeGreaterThan(n: number): void;
  toBeGreaterThanOrEqual(n: number): void;
  toBeLessThan(n: number): void;
  toBeLessThanOrEqual(n: number): void;
  toBeCloseTo(n: number, precision?: number): void;
  toContain(expected: unknown): void;
  toMatch(expected: RegExp | string): void;
  toHaveProperty(path: string, value?: unknown): void;
  toHaveLength(n: number): void;
  toBeVisible(): Promise<void>;
  toBeHidden(): Promise<void>;
  toContainText(text: string | RegExp): Promise<void>;
  toHaveText(text: string | RegExp): Promise<void>;
  toBeDisabled(): Promise<void>;
  toHaveValue(v: string): Promise<void>;
  toHaveCount(n: number): Promise<void>;
  toHaveScreenshot(name?: string): Promise<unknown>;
}

function fail(message: string): never {
  throw new Error(message);
}

function fmt(v: unknown): string {
  try {
    return typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

function buildExpectation(actual: unknown, negated: boolean, userMessage?: string): Expectation {
  const assert = (cond: boolean, msg: string) => {
    if (negated ? cond : !cond) fail(userMessage ?? (negated ? `expected NOT ${msg}` : msg));
  };
  const isLocator = actual instanceof PwLocator;

  const locator = (): PwLocator => {
    if (!isLocator) fail('expect(locator).toX requires a locator');
    return actual as PwLocator;
  };

  const assertVisible = async (want: boolean) => {
    const loc = locator();
    const deadline = Date.now() + 5_000;
    for (;;) {
      const visible = await loc.isVisible();
      if (visible === want) return;
      if (Date.now() > deadline) {
        fail(`expect(locator).to${want ? 'BeVisible' : 'BeHidden'} failed`);
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  };

  const expectation: Expectation = {
    // lazy: an eager `not` property would recursively construct its own
    // negation forever (negation-of-negation) at object creation time.
    get not(): Expectation {
      return buildExpectation(actual, !negated);
    },
    toBe(expected) {
      assert(Object.is(actual, expected), `expected ${fmt(actual)} to be ${fmt(expected)}`);
    },
    toEqual(expected) {
      assert(JSON.stringify(actual) === JSON.stringify(expected), `expected ${fmt(actual)} to equal ${fmt(expected)}`);
    },
    toBeTruthy() {
      assert(Boolean(actual), `expected ${fmt(actual)} to be truthy`);
    },
    toBeFalsy() {
      assert(!actual, `expected ${fmt(actual)} to be falsy`);
    },
    toBeNull() {
      assert(actual === null, `expected ${fmt(actual)} to be null`);
    },
    toBeUndefined() {
      assert(actual === undefined, `expected ${fmt(actual)} to be undefined`);
    },
    toBeDefined() {
      assert(actual !== undefined, `expected value to be defined`);
    },
    toBeGreaterThan(n) {
      assert((actual as number) > n, `expected ${fmt(actual)} > ${n}`);
    },
    toBeGreaterThanOrEqual(n) {
      assert((actual as number) >= n, `expected ${fmt(actual)} >= ${n}`);
    },
    toBeLessThan(n) {
      assert((actual as number) < n, `expected ${fmt(actual)} < ${n}`);
    },
    toBeLessThanOrEqual(n) {
      assert((actual as number) <= n, `expected ${fmt(actual)} <= ${n}`);
    },
    toBeCloseTo(n, precision = 2) {
      const ok = Math.abs((actual as number) - n) < Math.pow(10, -precision) / 2;
      assert(ok, `expected ${fmt(actual)} close to ${n}`);
    },
    toContain(expected) {
      const ok =
        typeof actual === 'string'
          ? actual.includes(String(expected))
          : Array.isArray(actual)
            ? actual.includes(expected)
            : false;
      assert(ok, `expected ${fmt(actual)} to contain ${fmt(expected)}`);
    },
    toMatch(expected) {
      const ok =
        typeof actual === 'string'
          ? typeof expected === 'string'
            ? actual.includes(expected)
            : expected.test(actual)
          : false;
      assert(ok, `expected ${fmt(actual)} to match ${String(expected)}`);
    },
    toHaveProperty(path, value) {
      const parts = path.split('.');
      let cur: any = actual;
      for (const p of parts) cur = cur == null ? undefined : cur[p];
      assert(value === undefined ? cur !== undefined : Object.is(cur, value), `expected property ${path}`);
    },
    toHaveLength(n) {
      assert((actual as any)?.length === n, `expected length ${(actual as any)?.length} to be ${n}`);
    },
    async toBeVisible() {
      await assertVisible(!negated);
    },
    async toBeHidden() {
      await assertVisible(negated);
    },
    async toContainText(text) {
      const content = (await locator().textContent()) ?? '';
      const ok = typeof text === 'string' ? content.includes(text) : text.test(content);
      assert(ok, `expected ${fmt(content)} to contain text ${String(text)}`);
    },
    async toHaveText(text) {
      const content = (await locator().textContent()) ?? '';
      const ok = typeof text === 'string' ? content.trim() === text.trim() : text.test(content);
      assert(ok, `expected ${fmt(content)} to have text ${String(text)}`);
    },
    async toBeDisabled() {
      const enabled = await locator().isEnabled();
      assert(!enabled, 'expected locator to be disabled');
    },
    async toHaveValue(v) {
      const val = await locator().inputValue();
      assert(val === v, `expected value ${fmt(val)} to be ${fmt(v)}`);
    },
    async toHaveCount(n) {
      const c = isLocator ? await locator().count() : (actual as any)?.length ?? 0;
      assert(c === n, `expected count ${c} to be ${n}`);
    },
    async toBeEmpty() {
      if (isLocator) {
        const t = ((await locator().textContent()) ?? '').trim();
        assert(t === '', 'expected locator to be empty');
      } else {
        assert(actual == null || actual === '' || (Array.isArray(actual) && actual.length === 0), 'expected value to be empty');
      }
    },
    async toBeInTheDocument() {
      if (isLocator) await assertVisible(true);
    },
    async toBeChecked() {
      const checked = typeof (actual as any)?.isChecked === 'function' ? await (actual as any).isChecked() : false;
      assert(checked, 'expected locator to be checked');
    },
    async toHaveAttribute(name: string, value?: string | RegExp) {
      const v = await locator().getAttribute(name);
      const ok = v != null && (value === undefined || (typeof value === 'string' ? v === value : value.test(v)));
      assert(ok, `expected attribute ${name}${value !== undefined ? `=${String(value)}` : ''}`);
    },
    async toHaveScreenshot(name) {
      // Wire to the flux-test visual pipeline: page pixels via the runner's
      // CDP screenshot channel, baselines managed by `flux-test --visual
      // write|compare` (compare never auto-writes a missing baseline). Runs
      // without --visual (mode none) report skipped:true from the runner.
      if (actual instanceof PwLike && typeof (actual.ft as any).expectVisualSnapshot === 'function') {
        const res = await (actual.ft as any).expectVisualSnapshot(name ?? 'snapshot');
        if (res && res.ok === false) {
          fail(`visual snapshot "${name}" mismatch: ${JSON.stringify(res).slice(0, 300)}`);
        }
        return res;
      }
      return { skipped: true, name };
    },
  };
  return expectation;
}

export function expect(actual: unknown, message?: string): Expectation {
  return buildExpectation(actual, false, message);
}

expect.poll = <T>(
  fn: () => T | Promise<T>,
  opts: { timeout?: number; intervals?: number[]; message?: string } = {},
): any => {
  // Playwright semantics: poll returns a THENABLE with assertion methods
  // (`await expect.poll(fn).toBeGreaterThan(0)`). Build a wrapper whose
  // assertion methods await the polled value internally.
  const timeout = opts.timeout ?? 10_000;
  const pollPromise = (async (): Promise<unknown> => {
    const deadline = Date.now() + timeout;
    let last: unknown;
    for (;;) {
      try {
        const value = await fn();
        if (value) return value;
        last = value;
      } catch (e) {
        last = e;
      }
      if (Date.now() > deadline) {
        throw new Error(`expect.poll timeout after ${timeout}ms: ${opts.message ?? ''} last=${fmt(last)}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  })();
  const wrapper: any = () => pollPromise;
  wrapper.then = (onF: any, onR: any) => pollPromise.then(onF, onR);
  wrapper.catch = (onR: any) => pollPromise.catch(onR);
  const build = (method: string, negated = false) => (...args: any[]) =>
    (async () => {
      const value = await pollPromise;
      const e = buildExpectation(value, negated, opts.message);
      return (e as any)[method](...args);
    })();
  for (const method of [
    'toBe', 'toEqual', 'toBeGreaterThan', 'toBeGreaterThanOrEqual', 'toBeLessThan',
    'toBeLessThanOrEqual', 'toBeCloseTo', 'toContain', 'toMatch', 'toHaveProperty',
    'toHaveLength', 'toBeTruthy', 'toBeFalsy', 'toBeNull', 'toBeUndefined', 'toBeDefined',
  ]) {
    wrapper[method] = build(method);
  }
  wrapper.not = new Proxy({}, { get: (_t, prop: string) => (typeof prop === 'string' ? build(prop, true) : undefined) });
  return wrapper;
};

export { PwLike, PwLocator };
