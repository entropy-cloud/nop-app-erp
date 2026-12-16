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
  await page.waitForTimeout(1500);

  const usernameInput = page.locator('input[name="username"]').first();
  if ((await usernameInput.count()) === 0 || !(await usernameInput.isVisible())) {
    // already authenticated (token persisted in sessionStorage) — nothing to do
    return;
  }

  await usernameInput.fill(username);
  await page.locator('input[name="password"]').first().fill(password);
  await page.waitForTimeout(500);

  const loginBtn = page.getByRole('button', { name: /Sign in|登录/ }).first();
  await loginBtn.click();

  const deadline = Date.now() + 30_000;
  for (;;) {
    if (!location.hash.includes('login')) break;
    if (Date.now() > deadline) throw new Error('flux login: hash did not leave /auth/login: ' + location.hash);
    await sleep(200);
  }
  await page.waitForTimeout(2000);
}

export async function navigateTo(page: any, hashRoute: string): Promise<void> {
  const target = `/#${hashRoute}`;
  await page.goto(target);
  await page.waitForTimeout(4000);
}

export async function loginAndNavigate(page: any, hashRoute: string): Promise<void> {
  await login(page);
  await navigateTo(page, hashRoute);
}
