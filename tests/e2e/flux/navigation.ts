/**
 * In-page navigation for flux-test specs.
 *
 * flux-test specs execute INSIDE the browser page: any non-fragment navigation
 * reloads the document and kills the running spec. All navigation is therefore
 * hash-route only, and login reuses the SPA form (as proven by the pilot runs:
 * UI login lands on the dashboard and stores the token in sessionStorage
 * `auth:v2` for the REST client).
 */
import { DEFAULT_PASS, DEFAULT_USER } from '../pages/Navigation';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function login(
  page: any,
  username: string = DEFAULT_USER,
  password: string = DEFAULT_PASS,
): Promise<void> {
  await page.goto('/#/auth/login');

  const usernameInput = page.locator('input[name="username"]').first();
  const deadline = Date.now() + 15_000;
  for (;;) {
    if ((await usernameInput.count()) > 0 && (await usernameInput.isVisible())) break;
    // already authenticated (token persisted in sessionStorage) — nothing to do
    if (!location.hash.includes('login')) return;
    if (Date.now() > deadline) throw new Error('flux login: login form never rendered');
    await sleep(150);
  }

  await usernameInput.fill(username);
  await page.locator('input[name="password"]').first().fill(password);

  const loginBtn = page.getByRole('button', { name: /Sign in|登录/ }).first();
  await loginBtn.click();

  const leaveDeadline = Date.now() + 30_000;
  for (;;) {
    if (!location.hash.includes('login')) break;
    if (Date.now() > leaveDeadline) throw new Error('flux login: hash did not leave /auth/login: ' + location.hash);
    await sleep(100);
  }
  // settle: wait for the shell chrome (avatar/user area) instead of a fixed sleep
  const settleDeadline = Date.now() + 8_000;
  for (;;) {
    const ready = await page.evaluate(`(function(){ return !!document.querySelector('[data-slot="avatar"]'); })()`);
    if (ready) break;
    if (Date.now() > settleDeadline) break; // non-fatal: proceed to the target route
    await sleep(100);
  }
}

export async function navigateTo(page: any, hashRoute: string): Promise<void> {
  const target = `/#${hashRoute}`;
  // Route registration is async (menu/site map load); an early hash change can
  // be redirected to the default page. Retry until the requested hash sticks.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(target);
    // settle: wait for the route's crud container or page body instead of a fixed 4s
    const deadline = Date.now() + 12_000;
    for (;;) {
      const state = await page.evaluate(`(function(){
        var h = location.hash || '';
        return { onRoute: h.indexOf('${hashRoute}') !== -1,
                 ready: !!document.querySelector('.nop-crud, .nop-page, [data-slot="page-body"]') };
      })()`);
      if (state.onRoute && state.ready) { await sleep(300); return; }
      if (Date.now() > deadline) break;
      await sleep(100);
    }
  }
  await sleep(300);
}

export async function loginAndNavigate(page: any, hashRoute: string): Promise<void> {
  await login(page);
  await navigateTo(page, hashRoute);
}

/** Force a route remount without reloading the document (reload kills the in-page spec). */
export async function remountRoute(page: any, hashRoute: string): Promise<void> {
  await page.goto(`/#/__remount__${Date.now()}`);
  await sleep(300);
  await navigateTo(page, hashRoute);
}
