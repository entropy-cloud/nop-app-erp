/**
 * REST client — replaces the GraphQLClient transport for flux-test specs.
 *
 * nop-app-erp's e2e policy (and nop-entropy's e2e guide) is to assert the
 * page's data access on REST `/r/{Entity}__{action}` — GraphQL is only for
 * server-side integration tests. This client keeps the GraphQLClient method
 * surface but talks REST:
 *   GraphQL  { Entity__findPage(query:{offset,limit,filter}){ items{...} total } }
 *   REST     POST /r/Entity__findPage  { query: { offset, limit, filter } }
 *            → response { status: 0, data: { items, total, ... } }   (no op-name envelope)
 *   GraphQL  { Entity__get(id) }
 *   REST     POST /r/Entity__get  { id } → data: {...}
 *   GraphQL  mutation { Entity__save(data:$d) }
 *   REST     POST /r/Entity__save { data: {...} } → data: {...}
 *   GraphQL  mutation { Entity__action(a:1) }  (custom BizQuery/BizMutation)
 *   REST     POST /r/Entity__action { a: 1 } → data: <return value>
 *
 * The raw() method accepts a GraphQL query string and translates the simple
 * operation forms the repo uses (findPage/get/save/update/delete/custom action
 * with named or positional args). Anything that cannot be parsed is rejected
 * with a clear error so the site is fixed explicitly (no silent fallback).
 */

export interface RestResponse<T = any> {
  /** RPC status: 0 = success (same envelope as nop). */
  status: number;
  ok: boolean;
  data: T;
  errors?: unknown;
  raw: any;
}

/** The minimal fetch surface available in-page (flux-test specs run in the browser). */
type Fetcher = (method: string, url: string, body?: unknown) => Promise<any>;

export class RestClient {
  constructor(private ftOrFetch?: { fetcher?: Fetcher }) {}

  /** Auth token source (in-page): sessionStorage auth store / localStorage nop-token. */
  private static readToken(): string | null {
    try {
      const raw = sessionStorage.getItem('auth:v2') || sessionStorage.getItem('auth:tokens:v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const token =
          parsed?.state?.tokens?.accessToken ??
          parsed?.state?.accessToken ??
          parsed?.state?.token ??
          parsed?.tokens?.accessToken ??
          parsed?.accessToken ??
          parsed?.token;
        if (token) return String(token);
      }
    } catch {
      /* ignore */
    }
    try {
      return localStorage.getItem('nop-token');
    } catch {
      return null;
    }
  }

  private async call<T = any>(operation: string, body: Record<string, unknown> = {}): Promise<RestResponse<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = RestClient.readToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const resp = await fetch(`/r/${operation}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body ?? {}),
    });
    const text = await resp.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = { status: -1, data: null, rawText: text };
    }
    const status = typeof json?.status === 'number' ? json.status : resp.ok ? 0 : -1;
    return {
      status,
      ok: status === 0 && resp.ok,
      data: json?.data as T,
      errors: json?.errors,
      raw: json,
    };
  }

  // ── CRUD ───────────────────────────────────────────────────────────────

  async get<T = any>(entityName: string, id: string | number, _fields?: string): Promise<T | null> {
    const r = await this.call<T>(`${entityName}__get`, { id });
    if (!r.ok) return null;
    const dto = (r.data ?? null) as any;
    if (dto && _fields && /lines\s*\{/.test(_fields)) {
      // REST __get returns the head DTO only; the legacy GraphQL selection
      // `lines{...}` drove the child-table load. Replicate: fetch the child
      // entity page ({Entity}Line__findPage) filtered by the head FK.
      dto.lines = await this.fetchChildLines(entityName, id);
    }
    return dto;
  }

  /** Child-table loader replicating the GraphQL `lines{...}` selection. */
  async fetchChildLines(entityName: string, headId: string | number): Promise<unknown[]> {
    const lineEntity = `${entityName}Line`;
    const fk = `${entityName.slice(3).replace(/^./, (c) => c.toLowerCase())}Id`;
    const filtered = await this.call<any>(`${lineEntity}__findPage`, {
      query: { offset: 0, limit: 500, filter: { [fk]: { eq: String(headId) } } },
    });
    if (filtered.ok) return filtered.data?.items ?? [];
    // unknown-biz-obj / naming drift: fall back to an unfiltered page and
    // match any *Id column equal to headId client-side.
    const all = await this.call<any>(`${lineEntity}__findPage`, { query: { offset: 0, limit: 500 } });
    if (!all.ok) return [];
    const items = all.data?.items ?? [];
    return items.filter((it: any) =>
      Object.entries(it ?? {}).some(([k, v]) => k.endsWith('Id') && String(v) === String(headId)),
    );
  }

  async save<T = any>(entityName: string, data: Record<string, unknown>, _fields = 'id'): Promise<T> {
    const r = await this.call<T>(`${entityName}__save`, { data });
    if (r.status !== 0) {
      throw new Error(`${entityName}__save failed: ${JSON.stringify(r.raw).slice(0, 300)}`);
    }
    return r.data;
  }

  async update<T = any>(entityName: string, data: Record<string, unknown>, _fields = 'id'): Promise<T> {
    const r = await this.call<T>(`${entityName}__update`, { data });
    if (r.status !== 0) {
      throw new Error(`${entityName}__update failed: ${JSON.stringify(r.raw).slice(0, 300)}`);
    }
    return r.data;
  }

  async delete(entityName: string, id: string | number): Promise<boolean> {
    const r = await this.call(`${entityName}__delete`, { id });
    return r.ok;
  }

  async findPage<T = any>(
    entityName: string,
    _fields: string,
    filter?: Record<string, unknown>,
    limit = 200,
  ): Promise<T[]> {
    const query: Record<string, unknown> = { offset: 0, limit };
    if (filter) query.filter = filter;
    const r = await this.call<{ items?: T[] }>(`${entityName}__findPage`, { query });
    return r.data?.items ?? [];
  }

  async findPageTotal(entityName: string, filter: Record<string, unknown>): Promise<number> {
    const r = await this.call<{ total?: number }>(`${entityName}__findPage`, {
      query: { offset: 0, limit: 1, filter },
    });
    return r.data?.total ?? 0;
  }

  async findFirst<T = any>(
    entityName: string,
    filter: Record<string, unknown>,
    _selection: string,
  ): Promise<T | null> {
    const r = await this.call<{ items?: T[] }>(`${entityName}__findPage`, {
      query: { offset: 0, limit: 1, filter },
    });
    const items = r.data?.items ?? [];
    return items.length > 0 ? (items[0] as T) : null;
  }

  async findItems<T = any>(
    entityName: string,
    filter: Record<string, unknown>,
    _selection: string,
    limit = 500,
  ): Promise<T[]> {
    const r = await this.call<{ items?: T[] }>(`${entityName}__findPage`, {
      query: { offset: 0, limit, filter },
    });
    return r.data?.items ?? [];
  }

  async deleteByFilter(entityName: string, filter: Record<string, unknown>): Promise<number> {
    const items = await this.findItems<{ id: string | number }>(entityName, filter, 'id');
    for (const item of items) {
      await this.delete(entityName, item.id);
    }
    return items.length;
  }

  async deleteById(entityName: string, id: string | number): Promise<void> {
    await this.delete(entityName, id);
  }

  // ── custom query / mutation action ──────────────────────────────────

  /**
   * Custom @BizMutation invocation → REST `/r/Entity__action`, args flattened
   * into the JSON body (`{ taskId: '1' }`).
   */
  async callMutation<T = any>(
    entityName: string,
    action: string,
    args: Record<string, unknown>,
    _fields = 'id',
  ): Promise<{ data: T | null; errors: any[] | null; json: any }> {
    const body = flattenArgs(args);
    const r = await this.call<T>(`${entityName}__${action}`, body);
    const raw = r.raw ?? {};
    const op = `${entityName}__${action}`;
    return {
      data: r.status === 0 ? (r.data ?? null) : null,
      errors:
        r.status === 0
          ? null
          : [
              {
                message: raw.msg ?? raw.message ?? `status=${r.status}`,
                code: raw.code,
                extensions: { 'nop-error-code': raw.code, 'nop-status': r.status },
              },
            ],
      // legacy GraphQL envelope shape (extensions['nop-error-code'] readers in
      // negative specs keep working) with the REST transport underneath.
      json: {
        status: r.status,
        data: r.status === 0 ? { [op]: r.data } : null,
        errors: r.status === 0 ? null : [{ message: raw.msg ?? `status=${r.status}` }],
        extensions: { 'nop-error-code': raw.code, 'nop-status': r.status },
      },
    };
  }

  async callMutationOk<T = any>(
    entityName: string,
    action: string,
    args: Record<string, unknown>,
    fields = 'id',
  ): Promise<T> {
    const { data, errors } = await this.callMutation<T>(entityName, action, args, fields);
    if (errors) throw new Error(`${entityName}__${action} errors: ${JSON.stringify(errors)}`);
    return data as T;
  }

  async callQuery<T = any>(
    entityName: string,
    action: string,
    args: Record<string, unknown>,
  ): Promise<{ data: T | null; errors: any[] | null; json: any }> {
    return this.callMutation<T>(entityName, action, args);
  }

  /** @deprecated GraphQL raw — use REST callMutation/callQuery instead. */
  async raw<T = any>(_query: string, _variables?: Record<string, unknown>): Promise<T> {
    throw new Error(
      'GraphQL raw() is disabled in flux-test e2e (assert REST /r/ operations): ' +
        'replace the raw GraphQL string with a RestClient call',
    );
  }
}

/** `{ x: { __input: true, value: {...} } }` → `{ x: {...} }`; plain values pass through. */
function flattenArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (value && typeof value === 'object' && (value as any).__input === true) {
      out[key] = (value as { value: unknown }).value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Translate a simple GraphQL operation string into a REST invocation.
 *
 * Handles exactly the operation shapes the ERP e2e specs use (nop GraphQL
 * convention `Entity__action`):
 *   [query|mutation](vars){ Entity__action(k:v,...){ selection } }
 * Selection sets are dropped (REST returns whole DTOs); `$var` references are
 * substituted from `variables`. Anything else fails loudly so the site is
 * migrated explicitly — never a silent GraphQL fallback.
 */
export interface ParsedRestOperation {
  /** GraphQL alias, when the operation carried one (`asn: Entity__get`). */
  alias?: string;
  operation: string;
  body: Record<string, unknown>;
}

/** Find every `Entity__action(...)` (optionally `alias:`-prefixed) in a GraphQL string. */
function findOperations(q: string): Array<{ alias?: string; operation: string; argsStart: number; argsEnd: number }> {
  const ops: Array<{ alias?: string; operation: string; argsStart: number; argsEnd: number }> = [];
  const scan = /(^|[^A-Za-z0-9_])(?:([A-Za-z][A-Za-z0-9_]*)\s*:\s*)?([A-Za-z][A-Za-z0-9_]*)__([A-Za-z][A-Za-z0-9_]*)\s*(\()?/g;
  let m: RegExpExecArray | null;
  while ((m = scan.exec(q))) {
    const op = `${m[3]}__${m[4]}`;
    const alias = m[2];
    if (!m[5]) {
      // argless operation, e.g. `{ ErpMdDashboard__getDashboardKpi }`
      ops.push({ alias, operation: op, argsStart: m.index + m[0].length, argsEnd: m.index + m[0].length });
      continue;
    }
    const start = m.index + m[0].length;
    let depth = 1;
    let end = start;
    while (end < q.length && depth > 0) {
      const ch = q[end];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === '"') {
        end++;
        while (end < q.length && q[end] !== '"') {
          if (q[end] === '\\') end++;
          end++;
        }
      }
      end++;
    }
    if (depth !== 0) throw new Error(`parseGraphQlOperation: unbalanced parens after ${op}`);
    ops.push({ alias, operation: op, argsStart: start, argsEnd: end - 1 });
    scan.lastIndex = end;
  }
  return ops;
}

export function parseGraphQlOperation(query: string, variables?: Record<string, unknown>): ParsedRestOperation {
  const ops = parseGraphQlOperations(query, variables);
  if (!ops.length) {
    throw new Error('parseGraphQlOperation: no Entity__action found in GraphQL string (REST-only e2e): ' + query.slice(0, 120));
  }
  return ops[0];
}

export function parseGraphQlOperations(query: string, variables?: Record<string, unknown>): ParsedRestOperation[] {
  let q = query.replace(/#[^\n]*/g, ' ').replace(/\s+/g, ' ').trim();
  q = q.replace(/^(query|mutation)\s*(\([^)]*\))?/, '').trim();
  // variable nullability from the op declaration: `$name:Type!` required,
  // `$name:Type` nullable -> a missing value becomes null (GraphQL semantics).
  const required = new Set<string>();
  const declMatch = /^(query|mutation)\s*\(([^)]*)\)/.exec(query.trim());
  if (declMatch) {
    for (const part of declMatch[2].split(',')) {
      const pm = part.trim().match(/^\$([A-Za-z][A-Za-z0-9_]*):\s*([A-Za-z][A-Za-z0-9_![\]]*)/);
      if (pm && pm[2].includes('!')) required.add(pm[1]);
    }
  }
  const subst = (s: string): string =>
    s.replace(/\$([A-Za-z][A-Za-z0-9_]*)/g, (_m, name: string) => {
      if (variables && name in variables) return JSON.stringify(variables[name]);
      if (required.has(name)) throw new Error(`parseGraphQlOperation: missing required variable $${name}`);
      return 'null';
    });

  return findOperations(q).map(({ alias, operation, argsStart, argsEnd }) => {
    const argsRaw = subst(q.slice(argsStart, argsEnd).trim());
    let body: Record<string, unknown> = {};
    if (argsRaw) {
      const jsonish = argsRaw
        .replace(/(^|[,{]\s*)([A-Za-z][A-Za-z0-9_]*)\s*:/g, (_m, p1: string, p2: string) => `${p1}"${p2}":`)
        .replace(/,\s*([}\]])/g, '$1');
      try {
        body = JSON.parse(`{${jsonish}}`);
      } catch (e) {
        throw new Error(
          `parseGraphQlOperation: cannot parse args for ${operation} into REST body: ${argsRaw.slice(0, 200)}`,
          { cause: e as Error },
        );
      }
      body = flattenArgs(body);
    }
    return { alias, operation, body };
  });
}

/**
 * REST-transport drop-in for the legacy GraphQLClient surface. Every method
 * keeps its signature but talks `/r/{Entity}__{action}`; `raw()` parses simple
 * operation strings instead of POSTing GraphQL (per the repo policy: e2e data
 * access is asserted over REST, GraphQL is not used from specs).
 */
export class GraphQLClient extends RestClient {
  constructor(_page?: unknown) {
    super();
  }

  /** REST translation of a (possibly multi-operation) GraphQL string. */
  async raw<T = any>(query: string, variables?: Record<string, unknown>): Promise<T> {
    return this.post(query, variables);
  }

  /** Legacy client exposed `post(query, variables)` — keep it as the REST-translated transport. */
  async post<T = any>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const ops = parseGraphQlOperations(query, variables);
    if (ops.length === 0) {
      throw new Error('parseGraphQlOperation: no Entity__action found in GraphQL string (REST-only e2e): ' + query.slice(0, 120));
    }
    const data: Record<string, unknown> = {};
    let firstError: { message: string; extensions: Record<string, unknown> } | null = null;
    for (const op of ops) {
      const r = await (this as any).call<any>(op.operation, op.body);
      const raw = r.raw ?? {};
      const key = op.alias ?? op.operation;
      if (r.status === 0) {
        data[key] = r.data;
      } else if (!firstError) {
        firstError = { message: raw.msg ?? raw.message ?? `status=${r.status}`, extensions: { 'nop-error-code': raw.code, 'nop-status': r.status } };
      }
    }
    // legacy raw()/post() returned the GraphQL envelope — keep that shape
    // (including extensions['nop-error-code']) so spec assertions only change transport.
    return {
      status: firstError ? -1 : 0,
      data: firstError ? null : data,
      errors: firstError ? [firstError] : null,
      extensions: firstError ? firstError.extensions : null,
    } as T;
  }

}
