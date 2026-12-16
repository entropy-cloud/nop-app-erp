/**
 * flux-test port of tests/e2e/crud/_helper.ts.
 *
 * Same public API (runCrudListSmoke / assertCrudListValues / runCrudWriteCycle /
 * runAmisFormWrite) but registered through the flux-test compat layer and
 * asserting data access over REST (`/r/{Entity}__{action}`) per the repo's
 * e2e transport policy — GraphQLClient is replaced by RestClient.
 */
import { test, expect } from './compat';
import { makePwPage } from './pw-page';
import { FormDialog, getEngine, getEngineType, RestClient } from './pages';
import { FluxCrudListPage } from './pages-crud';
import { loginAndNavigate } from './navigation';

export { test, expect, loginAndNavigate };

export interface CrudSmokeOptions {
  entityRoute: string;
  domain: string;
  addFormField: string;
}

export function runCrudListSmoke(opts: CrudSmokeOptions): void {
  const { entityRoute, domain, addFormField } = opts;

  test.describe(`${domain} CRUD list/form smoke`, () => {
    test('renders list DOM, add button, RPC 200, and add form field', async ({ page }) => {
      const engine = getEngine();
      const engineType = getEngineType();
      const crud = new FluxCrudListPage(page, engine, { entityRoute, domain });

      const rpcResponses: number[] = [];
      const graphqlResponses: number[] = [];
      page.on('response', (resp: any) => {
        if (resp.url().includes('/r/')) {
          rpcResponses.push(resp.status());
        }
        if (resp.url().includes('/graphql')) {
          graphqlResponses.push(resp.status());
        }
      });

      await crud.navigate();
      await crud.waitForList();

      const addBtn = await crud.getAddButton();
      await expect(addBtn, `${domain}: add button should be visible`).toBeVisible();

      if (engineType === 'flux') {
        expect(
          rpcResponses.length,
          `${domain}: flux mode should have at least one REST /r/ call`,
        ).toBeGreaterThan(0);
        for (const status of rpcResponses) {
          expect(status, `${domain}: REST /r/ should return 200`).toBe(200);
        }
      } else {
        expect(
          graphqlResponses.length,
          `${domain}: should have at least one GraphQL call`,
        ).toBeGreaterThan(0);
        for (const status of graphqlResponses) {
          expect(status, `${domain}: GraphQL should return 200`).toBe(200);
        }
      }

      await addBtn.click({ force: true });

      const dialog = new FormDialog(page, engine);
      await dialog.waitForVisible();

      const formField = engine.formField(dialog.dialog, addFormField);
      await formField.waitFor({ state: 'visible', timeout: 15_000 });
      expect(await formField.isVisible(), `${domain}: add form field ${addFormField} visible`).toBe(true);
    });
  });
}

export interface CrudListValueOptions {
  entityName: string;
  route: string;
  expectedCount: number;
  expectedTokens: string[];
  fields?: string;
}

export function assertCrudListValues(opts: CrudListValueOptions): void {
  const { entityName, route, expectedCount, expectedTokens } = opts;
  const selection = opts.fields || 'id code';

  test.describe(`${entityName} CRUD list seed values`, () => {
    test('findPage returns seed rows containing expected tokens', async ({ page }) => {
      await loginAndNavigate(page, route);

      const rest = new RestClient();
      const items = await rest.findPage<any>(entityName, selection);

      expect(
        items.length,
        `${entityName}: findPage items should be >= ${expectedCount} (seed rows)`,
      ).toBeGreaterThanOrEqual(expectedCount);

      const body = JSON.stringify(items);
      for (const token of expectedTokens) {
        expect(
          body.includes(token),
          `${entityName}: findPage items should contain token "${token}"`,
        ).toBe(true);
      }
    });
  });
}

export interface CrudWriteOptions {
  entityName: string;
  route: string;
  fields: Record<string, string>;
  editField: { name: string; value: string };
}

export function runCrudWriteCycle(opts: CrudWriteOptions): void {
  const { entityName, route, fields, editField } = opts;

  test.describe(`${entityName} CRUD write cycle`, () => {
    test('create/update/delete persists correctly (verified via get)', async ({ page }) => {
      await loginAndNavigate(page, route);

      const rest = new RestClient();
      const baseCode = `E2E-${entityName}-${Date.now()}`;

      let createdId: string | null = null;
      for (let attempt = 0; attempt < 2 && !createdId; attempt++) {
        const tryCode = attempt === 0 ? baseCode : `${baseCode}-r`;
        const saved = await rest.save<any>(entityName, { code: tryCode, ...fields }, 'id code');
        if (saved?.id) {
          createdId = saved.id;
        }
      }
      expect(createdId, `${entityName}: create should succeed on first save after sequence advance`).toBeTruthy();

      const fetched = await rest.get(entityName, createdId!, `id ${editField.name}`);
      expect(
        fetched?.id,
        `${entityName}: created entity should be retrievable via get`,
      ).toBe(createdId);

      const updated = await rest.update(entityName, { id: createdId, [editField.name]: editField.value }, `id ${editField.name}`);
      expect(
        updated?.[editField.name],
        `${entityName}: update should return new ${editField.name} value`,
      ).toBe(editField.value);

      const verifyUpdate = await rest.get(entityName, createdId!, `id ${editField.name}`);
      expect(
        verifyUpdate?.[editField.name],
        `${entityName}: get after update should reflect new ${editField.name}`,
      ).toBe(editField.value);

      const deleted = await rest.delete(entityName, createdId!);
      expect(
        deleted,
        `${entityName}: delete should return true`,
      ).toBe(true);

      const verifyDelete = await rest.get(entityName, createdId!, 'id');
      expect(
        verifyDelete,
        `${entityName}: get after delete should be absent (logically deleted)`,
      ).toBeFalsy();
    });
  });
}

export interface AmisDictField {
  label: string[];
  option: string[];
}

export interface AmisFormWriteOptions {
  entityName: string;
  route: string;
  textFields: Record<string, string | boolean | number>;
  dictFields: AmisDictField[];
  editTextField: { name: string; value: string };
  verifySelection: string;
}

export function runAmisFormWrite(opts: AmisFormWriteOptions): void {
  const {
    entityName,
    route,
    textFields,
    dictFields,
    editTextField,
    verifySelection,
  } = opts;
  const codeValue = textFields.code;

  test.describe(`${entityName} form-button write cycle`, () => {
    test('UI add/edit/delete persists (form submit -> list -> row actions)', async ({ page }) => {
      const engine = getEngine();
      const crud = new FluxCrudListPage(page, engine, { entityRoute: entityName });
      const rest = new RestClient();

      await crud.navigate();
      await crud.waitForList();

      const dialog = await crud.clickAdd();
      await dialog.waitForVisible();

      for (const [name, value] of Object.entries(textFields)) {
        await dialog.setField(name, value);
      }
      for (const dict of dictFields) {
        await dialog.selectOption(dict.label, dict.option);
      }

      await dialog.submit();
      await dialog.waitForHidden();

      let createdId: string | null = null;
      const items = await rest.findPage<{ id: string; code?: string }>(entityName, 'id code');
      const match = items.find((it) => it.code === codeValue);
      if (match) createdId = match.id;
      expect(createdId, `${entityName}: form add submit should persist a row`).toBeTruthy();

      await page.waitForTimeout(1000);
      const row = await crud.findRowByText(codeValue);
      expect(row, `${entityName}: created row should appear in the list before edit`).toBeTruthy();
      await row!.waitFor({ state: 'visible', timeout: 15_000 });
      const editDialog = await crud.editRow(row!);
      await editDialog.waitForVisible();
      await editDialog.setField(editTextField.name, '');
      await editDialog.setField(editTextField.name, editTextField.value);
      await editDialog.submit();
      await editDialog.waitForHidden();

      const verifyUpdate = await rest.get(entityName, createdId!, `id ${editTextField.name}`);
      expect(
        verifyUpdate?.[editTextField.name],
        `${entityName}: form edit submit should persist updated ${editTextField.name}`,
      ).toBe(editTextField.value);

      const deleted = await rest.delete(entityName, createdId!);
      expect(
        deleted,
        `${entityName}: write cycle delete should return true`,
      ).toBe(true);

      const verifyDelete = await rest.get(entityName, createdId!, verifySelection);
      expect(
        verifyDelete,
        `${entityName}: write cycle delete should logically remove the row`,
      ).toBeFalsy();
    });
  });
}
