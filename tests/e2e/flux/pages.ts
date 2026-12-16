/**
 * flux-test-safe re-export of the shared page objects.
 *
 * Deliberately does NOT re-export `pages/index.ts` (it pulls `debug.ts`,
 * which imports node:fs/path — unavailable in-page). Each import below is
 * browser-safe after the process-safe env reads landed in Navigation/engine/
 * RpcClient. Under the flux-test runner the engine resolves to `flux`
 * (no process.env), matching the deployed front end.
 */
export { login, navigateTo, loginAndNavigate, DEFAULT_USER, DEFAULT_PASS } from '../pages/Navigation';
export { getEngine, getEngineType, createEngine } from '../pages/engine';
export { BasePage } from '../pages/Page';
// flux variant: overrides goto() with hash-only in-page navigation — under the
// flux-test runner a Playwright-style document reload kills the running spec.
export { FluxCrudListPage as CrudListPage } from './pages-crud';
export { FormDialog } from '../pages/FormDialog';
export { FluxAdapter } from '../pages/FluxAdapter';
// GraphQLClient here is the REST-transport compat client (same surface, /r/ wire
// format) — the legacy pages/GraphQLClient POSTs /graphql and stays Playwright-only.
export { GraphQLClient, RestClient, parseGraphQlOperation } from './rest-client';
export type { EngineAdapter, CrudPageConfig, EngineType } from '../pages/types';
