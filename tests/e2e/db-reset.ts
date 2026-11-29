import { execFileSync } from 'child_process';
import * as path from 'path';

/**
 * Restart the E2E server with a fresh H2 database before a strict-value spec
 * starts. Earlier specs create ERP documents in the shared DB; absolute
 * seed-driven assertions (dashboard KPIs, report tokens, ledger snapshots) are
 * only deterministic against the seed-only baseline.
 *
 * Once per spec file per worker process. Playwright's `reuseExistingServer`
 * keeps working because the URL comes back up; each test re-logs in through
 * `loginAndNavigate`, so a rotated JWT is fine.
 */
const STRICT_SPEC = /tests\/e2e\/(dashboards|reports)\/.*\.value\.spec\.ts$|tests\/e2e\/orchestration\/.*\.spec\.ts$|tests\/e2e\/(visual|crud)\/.*\.(value|snapshot)\.spec\.ts$/;

export function isStrictValueSpec(file: string): boolean {
  return STRICT_SPEC.test(file.replace(/\\/g, '/'));
}

const restarted = new Set<string>();

export function resetDbForStrictValueSpec(file: string): void {
  if (restarted.has(file)) return;
  restarted.add(file);
  execFileSync('bash', ['scripts/start-e2e-server.sh', 'restart'], {
    cwd: path.resolve(__dirname, '../..'),
    stdio: 'pipe',
    timeout: 180_000,
  });
}
