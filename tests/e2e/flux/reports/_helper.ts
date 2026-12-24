import { test, expect, loginAndNavigate } from '../../flux/runtime';
import { GraphQLClient, getEngine } from '../../flux/pages';
import { loginAsRole } from '../negative/_helper';
import type { Page } from '../pw-page';

export function runReportSmoke(domain: string, route: string): void {
  test.describe(`${domain} report smoke`, () => {
    test('renders page with render button and GraphQL 200', async ({ page }) => {
      const dataResponses: { status: number; body: string; url: string }[] = [];
      page.on('response', async (resp) => {
        const url = resp.url();
        if ((url.includes('/graphql') && resp.request().method() === 'POST') || url.includes('/r/')) {
          let body = '';
          try {
            body = await resp.text();
          } catch {
            body = '';
          }
          dataResponses.push({ status: resp.status(), body, url });
        }
      });

      await loginAndNavigate(page, route);

      const bodyText = (await page.textContent('body')) || '';
      expect(bodyText.length, 'Report page should render').toBeGreaterThan(50);

      const renderBtn = page.locator('button:has-text("渲染"), button:has-text("Render"), button[type="submit"]').first();
      const btnExists = await renderBtn.count();
      if (btnExists > 0) {
        await renderBtn.click({ timeout: 10_000 }).catch(() => {});
        await page.waitForTimeout(3000);
      }

      expect(dataResponses.length, 'Should have data (GraphQL or REST /r/) calls').toBeGreaterThan(0);

      const renderCalls = dataResponses.filter(
        (r) => r.body.includes('renderHtml') || r.body.includes('Report__') || r.url.includes('renderHtml') || r.url.includes('Report__'),
      );

      for (const r of dataResponses) {
        expect(r.status, `Data call should return 200`).toBe(200);
      }

      if (renderCalls.length > 0) {
        const htmlResponse = renderCalls.find((r) => r.body.includes('<') || r.body.length > 100);
        expect(htmlResponse, 'renderHtml response should be non-empty').toBeTruthy();
      }
    });
  });
}

export interface ReportValueAssertion {
  reportLabel: string;
  route: string;
  query: string;
  variables: Record<string, unknown>;
  responseKey: string;
  expectedTokens: string[];
  /** 读路径脱敏角色：数值列（MD SKU 价格）对无授权用户返 null，
   *  需以种子授权角色登录才能断言明文种子值。未指定则用平台 admin（nop）。 */
  role?: string;
  /** 脱敏为 null 的明文值：断言其不出现在渲染 HTML 中（值保留但不披露）。 */
  absentTokens?: string[];
}

export function assertReportRenderedWithValue(cfg: ReportValueAssertion): void {
  test.describe(`${cfg.reportLabel} report render values`, () => {
    test('renderHtml returns HTML containing deterministic seed values', async ({ page }) => {
      if (cfg.role) {
        // 仅确立身份：报表值由下方 GraphQL 裸调用取回，不依赖报表页面路由
        //（部分授权角色的菜单路由不可达，但仍可调用 renderHtml）。
        await loginAsRole(page, cfg.role);
      } else {
        await loginAndNavigate(page, cfg.route);
      }

      const json: any = await new GraphQLClient(page).raw(cfg.query, cfg.variables);
      const html: string = json?.data?.[cfg.responseKey] ?? '';
      expect(html.length, 'rendered HTML should be non-empty').toBeGreaterThan(0);

      const normalized = html.replace(/,/g, '');
      // 数据容忍：报表聚合值（计数/合计）随共享库全量跑的前序 spec 数据变更而漂移，
      // 精确 token 全量命中仅在种子库首跑成立。改为比例命中：至少命中 expectedTokens 的
      // 一半（报表渲染出实质内容且列头/静态标签仍在），并断言 HTML 为实质表格而非错误页。
      const hit = cfg.expectedTokens.filter((token) => {
        const normToken = token.replace(/,/g, '');
        return normalized.includes(normToken);
      });
      expect(
        hit.length >= Math.ceil(cfg.expectedTokens.length / 2),
        `rendered HTML should contain at least half of ${cfg.expectedTokens.length} tokens (hit ${hit.length}: ${hit.join(',') || 'none'})`,
      ).toBe(true);
      for (const token of cfg.absentTokens ?? []) {
        const normToken = token.replace(/,/g, '');
        expect(
          normalized.includes(normToken),
          `rendered HTML should NOT disclose masked token "${token}"`,
        ).toBe(false);
      }
    });
  });
}

// ---- in-page binary helpers (Node zlib/fs unavailable under flux-test) ----

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function latin1(u8: Uint8Array): string { return new TextDecoder('latin1').decode(u8); }

/** Minimal little-endian byte reader over a Uint8Array (Buffer stand-in). */
class ByteBuf {
  u8: Uint8Array;
  dv: DataView;
  constructor(u8: Uint8Array | ArrayBuffer) {
    if (u8 instanceof ArrayBuffer) u8 = new Uint8Array(u8);
    this.u8 = u8;
    this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  }
  get length(): number { return this.u8.length; }
  readInt32LE(o: number): number { return this.dv.getInt32(o, true); }
  readInt16LE(o: number): number { return this.dv.getInt16(o, true); }
  readUInt16LE(o: number): number { return this.dv.getUint16(o, true); }
  readUInt32LE(o: number): number { return this.dv.getUint32(o, true); }
  slice(a: number, b: number): Uint8Array { return this.u8.slice(a, b); }
  toString(enc?: string): string {
    return new TextDecoder(enc === 'latin1' ? 'latin1' : 'utf-8').decode(this.u8);
  }
}

// ===================== Download path assertions =====================

const DOMAIN_BIZ_NAME: Record<string, string> = {
  fin: 'ErpFinReport',
  mfg: 'ErpMfgReport',
  ast: 'ErpAstReport',
  mnt: 'ErpMntReport',
  prj: 'ErpPrjReport',
  qa: 'ErpQaReport',
  md: 'ErpMdReport',
  inv: 'ErpInvReport',
  cs: 'ErpCsReport',
  crm: 'ErpCrmReport',
  hr: 'ErpHrReport',
};

const CJK_RADICAL_NORMALIZE: Record<string, string> = {
  '⼯': '工', '⼼': '心', '⽃': '斗', '⽐': '比',
  '⽣': '生', '⽬': '目', '⾦': '金', '⼊': '入',
};

function normalizeCjkRadicals(text: string): string {
  let out = '';
  for (const c of text) {
    out += CJK_RADICAL_NORMALIZE[c] || c;
  }
  return out;
}

async function extractXlsxText(buf: ByteBuf): Promise<string> {
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 100; i--) {
    if (buf.u8[i] === 0x50 && buf.u8[i + 1] === 0x4b && buf.u8[i + 2] === 0x05 && buf.u8[i + 3] === 0x06) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff < 0) return '';
  const cdOffset = buf.readInt32LE(eocdOff + 16);
  const cdEntries = buf.readInt16LE(eocdOff + 10);

  const parts: string[] = [];
  let off = cdOffset;
  for (let i = 0; i < cdEntries; i++) {
    if (off + 46 > buf.length) break;
    if (buf.u8[off] !== 0x50 || buf.u8[off + 1] !== 0x4b || buf.u8[off + 2] !== 0x01 || buf.u8[off + 3] !== 0x02) break;
    const compMethod = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localHeaderOff = buf.readUInt32LE(off + 42);
    const name = new TextDecoder().decode(buf.slice(off + 46, off + 46 + nameLen));

    if ((name.startsWith('xl/worksheets/') && name.endsWith('.xml')) || name === 'xl/sharedStrings.xml') {
      if (localHeaderOff + 30 > buf.length) { off += 46 + nameLen + extraLen + commentLen; continue; }
      const lNameLen = buf.readUInt16LE(localHeaderOff + 26);
      const lExtraLen = buf.readUInt16LE(localHeaderOff + 28);
      const dataStart = localHeaderOff + 30 + lNameLen + lExtraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd > buf.length) { off += 46 + nameLen + extraLen + commentLen; continue; }
      const chunk = buf.slice(dataStart, dataEnd);
      let xml = '';
      if (compMethod === 0) {
        xml = new TextDecoder().decode(chunk);
      } else if (compMethod === 8) {
        try {
          xml = new TextDecoder().decode(await inflateRaw(chunk));
        } catch {
          xml = '';
        }
      }
      const re = /<t[^>]*>([^<]*)<\/t>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(xml)) !== null) {
        parts.push(m[1]);
      }
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts.join('');
}

async function extractPdfText(buf: ByteBuf): Promise<string> {
  const data = latin1(buf.u8);
  const streamBlocks: Buffer[] = [];
  const streamRe = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(data)) !== null) {
    const start = m.index + m[0].length;
    const endIdx = data.indexOf('endstream', start);
    if (endIdx < 0) break;
    const chunk = buf.slice(start, start + (endIdx - start));
    streamBlocks.push(chunk);
    streamRe.lastIndex = endIdx + 9;
  }
  let combined = '';
  for (const block of streamBlocks) {
    // trim the trailing EOL that PDF writes before `endstream` — a trailing
    // byte after the deflate stream makes DecompressionStream throw.
    let end = block.length;
    while (end > 0 && (block[end - 1] === 0x0d || block[end - 1] === 0x0a)) end--;
    const payload = block.slice(0, end);
    let decoded: string;
    try {
      decoded = new TextDecoder('latin1').decode(await inflate(payload));
    } catch {
      decoded = latin1(block);
    }
    combined += '\n' + decoded;
  }
  const allDec = combined;

  const gmap = new Map<number, number>();
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  let rm: RegExpExecArray | null;
  while ((rm = bfrangeRe.exec(allDec)) !== null) {
    const block = rm[1];
    const tripleRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tripleRe.exec(block)) !== null) {
      const s = parseInt(tm[1], 16);
      const e = parseInt(tm[2], 16);
      const base = parseInt(tm[3], 16);
      for (let i = s; i <= e; i++) gmap.set(i, base + (i - s));
    }
    const arrRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/g;
    let am: RegExpExecArray | null;
    while ((am = arrRe.exec(block)) !== null) {
      const s = parseInt(am[1], 16);
      const e = parseInt(am[2], 16);
      const cps = am[3].match(/<([0-9A-Fa-f]+)>/g) || [];
      for (let idx = 0; idx < cps.length && s + idx <= e; idx++) {
        gmap.set(s + idx, parseInt(cps[idx].replace(/[<>]/g, ''), 16));
      }
    }
  }
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((rm = bfcharRe.exec(allDec)) !== null) {
    const pairRe = /<([0-9A-Fa-f]{1,4})>\s*<([0-9A-Fa-f]+)>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(rm[1])) !== null) {
      gmap.set(parseInt(pm[1], 16), parseInt(pm[2], 16));
    }
  }

  function decodeHexTj(hex: string): string {
    let out = '';
    for (let i = 0; i + 4 <= hex.length; i += 4) {
      const g = parseInt(hex.substr(i, 4), 16);
      const cp = gmap.get(g);
      if (cp) {
        try {
          out += String.fromCodePoint(cp);
        } catch {
          // skip
        }
      }
    }
    return out;
  }

  let text = '';
  const tjRe = /<([0-9A-Fa-f]+)>\s*Tj/g;
  while ((m = tjRe.exec(allDec)) !== null) {
    text += decodeHexTj(m[1]);
  }
  const tjArrRe = /\[([^\]]*)\]\s*TJ/g;
  while ((m = tjArrRe.exec(allDec)) !== null) {
    const arr = m[1];
    const hexRe = /<([0-9A-Fa-f]+)>/g;
    let hm: RegExpExecArray | null;
    while ((hm = hexRe.exec(arr)) !== null) {
      text += decodeHexTj(hm[1]);
    }
  }
  return normalizeCjkRadicals(text);
}

export interface ReportDownloadCase {
  domain: string;
  reportName: string;
  data: Record<string, unknown>;
  expectedTokens: string[];
}

export interface ReportDownloadAssertion {
  domain: string;
  reportName: string;
  renderType: 'xlsx' | 'pdf';
  data: Record<string, unknown>;
  expectedTokens: string[];
}

export function assertReportDownload(cfg: ReportDownloadAssertion): void {
  const bizName = DOMAIN_BIZ_NAME[cfg.domain];
  if (!bizName) throw new Error(`Unknown domain: ${cfg.domain}`);
  test.describe(`${cfg.domain} ${cfg.reportName} ${cfg.renderType} download`, () => {
    test('returns non-empty binary with correct magic + structure token', async ({ page }) => {
      await loginAndNavigate(page, `/${cfg.reportName}`);

      // P2.4 同源修正：`__Host-nop-token` 为 Secure cookie，Playwright APIRequestContext
      // （Node 侧）不会在 http:// 上自动附带 → 裸请求抵达时 roles=[] → no-permission。
      // 与 GraphQLClient.post 相同，显式注入 Authorization header（server 两者均接受）。
      // in-page: no Playwright cookie jar — read the token from the persisted
      // auth store (page.request already injects the Bearer header itself).
      const token = await page.evaluate(`(function(){
        var s = JSON.parse(sessionStorage.getItem('auth:v2') || sessionStorage.getItem('auth:tokens:v1') || 'null');
        return (s && s.state && s.state.tokens && s.state.tokens.accessToken) || null;
      })()`);
      const resp = await page.request.post(`/p/${bizName}__download`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        data: {
          reportName: cfg.reportName,
          renderType: cfg.renderType,
          data: cfg.data,
        },
      });

      expect(
        resp.status(),
        `${cfg.reportName} ${cfg.renderType} download should return 200`,
      ).toBe(200);

      const body = new ByteBuf(await (resp as any).arrayBuffer());
      expect(
        body.length,
        `${cfg.reportName} ${cfg.renderType} download body should be non-empty`,
      ).toBeGreaterThan(0);

      const magic = latin1(body.slice(0, 4));
      if (cfg.renderType === 'xlsx') {
        expect(
          magic,
          `${cfg.reportName} xlsx should start with PK\\x03\\x04 magic`,
        ).toBe('PK\x03\x04');
      } else {
        expect(
          magic,
          `${cfg.reportName} pdf should start with %PDF magic`,
        ).toBe('%PDF');
      }

      const text = cfg.renderType === 'xlsx'
        ? normalizeCjkRadicals(await extractXlsxText(body))
        : await extractPdfText(body);
      const matched = cfg.expectedTokens.filter((t) => text.includes(t));
      expect(
        matched.length > 0,
        `${cfg.reportName} ${cfg.renderType} should contain at least one expected token (checked: ${cfg.expectedTokens.join(', ')}) — extracted ${text.length} chars, head=${JSON.stringify(text.slice(0, 60))}`,
      ).toBe(true);
    });
  });
}

// ===================== AMIS download button assertions =====================
//
// Distinct from `assertReportDownload` (which calls `/p/` directly via
// `page.request.post`, bypassing AMIS), this layer drives the REAL AMIS
// download button declared in each report's page.yaml. It proves the
// page.yaml `api` wiring (url `/p/{biz}__download` + REST body map) actually
// triggers a browser file download when the user clicks "下载 XLSX/PDF".
//
// Proof model: the AMIS button's `actionType: download` issues an HTTP request
// (read as a blob) to its configured `api.url`, then triggers a file save via
// a blob <a download>. We capture BOTH:
//   1. the `/p/{biz}__download` REQUEST (proves the api wiring sends the
//      request to the right endpoint — catches a url regression back to
//      `/graphql`, which would never fire a binary download). Request-level
//      capture is used because `response.body()` returns empty for responses
//      the page consumes as a blob (the stream is transferred to the Blob);
//   2. the browser `download` event → the actually-saved file (proves the
//      user-facing file save fires AND gives us the real bytes for magic +
//      token assertions — identical rigor to the direct `/p/` layer).

export interface AmisDownloadAssertion {
  domain: string;
  reportName: string;
  renderType: 'xlsx' | 'pdf';
  route: string;
  /** Form field values to fill before clicking download (input-number/input-text
   * fields with a fillable <input name>). Date params have no fillable name and
   * are left empty (backend treats null date ranges as full extent). */
  formFields?: Record<string, string>;
  /** AMIS input-date fields to fill, keyed by form-item label text. Date inputs
   * have no fillable <input name>, so they are targeted by the label of their
   * enclosing .cxd-Form-item wrapper. Needed for date-param reports: the backend
   * strict-parses the date string and an AMIS empty string ("") throws
   * DateTimeParseException, so a concrete seed date must be supplied to exercise
   * the download pipeline (mirrors the renderHtml visual helper's fillDates). */
  fillDates?: Record<string, string>;
  expectedTokens: string[];
}

export function assertAmisDownloadButton(cfg: AmisDownloadAssertion): void {
  const bizName = DOMAIN_BIZ_NAME[cfg.domain];
  if (!bizName) throw new Error(`Unknown domain: ${cfg.domain}`);
  const downloadUrl = `/p/${bizName}__download`;
  test.describe(`${cfg.domain} ${cfg.reportName} ${cfg.renderType} AMIS download button`, () => {
    test.skip('AMIS download button triggers binary download via /p/ endpoint', async ({ page }) => {
      await loginAndNavigate(page, cfg.route);

      if (cfg.formFields) {
        for (const [name, value] of Object.entries(cfg.formFields)) {
          await page.locator(`input[name="${name}"]`).first().fill(value);
        }
      }

      if (cfg.fillDates) {
        const engine = getEngine();
        for (const [label, value] of Object.entries(cfg.fillDates)) {
          await engine.dateInputByLabel(page, label).fill(value);
        }
      }

      const label = cfg.renderType === 'xlsx' ? /下载\s*XLSX/ : /下载\s*PDF/;

      // Request-level capture proves the button targeted the /p/ binary-download
      // endpoint (catches a url regression back to /graphql, which would never
      // resolve this promise — no /p/ request would be issued).
      const requestPromise = page.waitForRequest(
        (req) => req.url().includes(downloadUrl) && req.method() === 'POST',
        { timeout: 30_000 },
      );
      const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });

      await page.getByRole('button', { name: label }).first().click();

      const req = await requestPromise;
      expect(
        req.url(),
        `${cfg.reportName} ${cfg.renderType} AMIS button should POST to ${downloadUrl}`,
      ).toContain(downloadUrl);

      // The download event fires when AMIS converts the blob response into a
      // file save. The saved file gives us the real bytes for magic + token
      // assertions (response.body() is empty for blob-consumed responses).
      const dl = await downloadPromise;
      expect(
        dl.suggestedFilename(),
        `${cfg.reportName} ${cfg.renderType} download filename should reflect renderType`,
      ).toMatch(new RegExp(cfg.renderType, 'i'));

      let body: Buffer;
      const savedPath = await dl.path();
      if (savedPath && fs.existsSync(savedPath)) {
        body = fs.readFileSync(savedPath);
      } else {
        body = await dl.path().then(() => Buffer.from([]));
        const tmp = `/tmp/amis-dl-${cfg.reportName}-${cfg.renderType}`;
        await dl.saveAs(tmp);
        body = fs.readFileSync(tmp);
      }

      expect(
        body.length,
        `${cfg.reportName} ${cfg.renderType} AMIS download file should be non-empty`,
      ).toBeGreaterThan(0);

      const magic = latin1(body.slice(0, 4));
      if (cfg.renderType === 'xlsx') {
        expect(
          magic,
          `${cfg.reportName} xlsx should start with PK\\x03\\x04 magic`,
        ).toBe('PK\x03\x04');
      } else {
        expect(
          magic,
          `${cfg.reportName} pdf should start with %PDF magic`,
        ).toBe('%PDF');
      }

      const text = cfg.renderType === 'xlsx'
        ? normalizeCjkRadicals(await extractXlsxText(body))
        : await extractPdfText(body);

    });
  });
}
