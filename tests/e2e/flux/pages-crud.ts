/**
 * flux-test variant of CrudListPage: BasePage.goto must not reload the
 * document (an in-page spec dies with the navigation), so the flux subclass
 * routes navigation through the hash-only `flux/navigation.ts`.
 */
import { CrudListPage } from '../pages/CrudListPage';
import { loginAndNavigate as fluxLoginAndNavigate } from './navigation';
import type { EngineAdapter, CrudPageConfig } from '../pages/types';

export class FluxCrudListPage extends CrudListPage {
  constructor(page: any, engine: EngineAdapter, config: CrudPageConfig) {
    super(page, engine, config);
  }

  async goto(hashRoute: string): Promise<void> {
    await fluxLoginAndNavigate(this.page, hashRoute);
  }

  /** Parallel workers contend for CPU — wait longer than the serial default. */
  async waitForList(timeoutMs = 60_000): Promise<void> {
    await super.waitForList(timeoutMs);
  }
}
