/**
 * 엑셀 통합 문서(XLSX)의 읽고 쓰기(598차 — 검사표를 저장하고 들일 때 받는 조각). 라이브러리를 쓰지 않는다: 쓰기는 ZIP(convert/zip.ts)에 담은 작은 XML 몇 개, 읽기는 아래의 작은 ZIP 읽기와 브라우저의 XML 읽기.
 * 압축 STEP 풀기(archive.ts)의 ZIP 읽기를 쓰지 않는 것은 그 파일의 앞부분을 첫 화면이 바로 받기 때문이다: 여기서 부르면 푸는 코드까지 첫 화면에 실린다(2 kB)
 *
 * - 쓰는 수는 십진수의 글 그대로 적는다(이진 소수로 한 번 바꾸면 25.1이 25.100000000000001이 된다). 글은 늘 글 칸으로 적어 수식으로 읽히지 않는다
 * - 읽을 때 수는 유효 숫자 15자리로(엑셀이 17자리로 적어 둔 끝자리를 뺀다 — 엑셀 화면에 보이는 자리까지는 그대로다)
 */
import { buildZip } from '../convert/zip';

/** 칸: 글, 또는 십진수의 글(num)과 적을 소수 자리. out이면 붉게 */
export type Cell = string | { num: string; places?: number; out?: boolean } | { text: string; out?: boolean; bold?: boolean };
export interface Table {
  name: string;
  rows: Cell[][];
  /** 칸의 너비(글자 수) */
  wide?: number[];
  /** 고정할 머리의 줄 수 */
  head?: number;
  hidden?: boolean;
}
const esc = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 0 → A, 26 → AA */
const column = (i: number): string => (i < 26 ? '' : column(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const NS = 'http://schemas.openxmlformats.org';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** 많아야 이만큼의 소수 자리 꼴을 만든다 */
const MOST = 9;

/** 양식: 0 그대로, 1 굵게, 2 벗어남, 그 뒤로 소수 자리마다 둘(그대로 · 벗어남) */
const STYLES = ((): string => {
  const places = Array.from({ length: MOST }, (_, i) => i + 1);
  const xf = (fmt: number, font: number, fill: number): string => `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0"${fmt ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''} applyAlignment="1"><alignment vertical="top"/></xf>`;
  return `${XML}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="${MOST}">${places.map((n) => `<numFmt numFmtId="${163 + n}" formatCode="0.${'0'.repeat(n)}"/>`).join('')}</numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF9C0006"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC7CE"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${3 + 2 * MOST}">${xf(0, 0, 0)}${xf(0, 1, 0)}${xf(0, 2, 2)}${places.map((n) => xf(163 + n, 0, 0) + xf(163 + n, 2, 2)).join('')}</cellXfs></styleSheet>`;
})();
function cellXml(c: Cell, at: string): string {
  if (typeof c === 'object' && 'num' in c) {
    const n = Math.min(MOST, c.places ?? 0);
    const s = n ? 2 * n + 1 + (c.out ? 1 : 0) : c.out ? 2 : 0;
    return `<c r="${at}"${s ? ` s="${s}"` : ''}><v>${c.num}</v></c>`;
  }
  const { text, out, bold } = typeof c === 'string' ? { text: c, out: false, bold: false } : c;
  if (!text) return '';
  const s = out ? 2 : bold ? 1 : 0;
  return `<c r="${at}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
}
export function writeXlsx(tables: readonly Table[]): Promise<Blob> {
  const enc = new TextEncoder();
  const file = (name: string, text: string): { name: string; data: Uint8Array } => ({ name, data: enc.encode(XML + text) });
  const rel = (id: number, type: string, target: string): string => `<Relationship Id="rId${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  return buildZip([
    file('[Content_Types].xml', `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    file('_rels/.rels', `<Relationships xmlns="${NS}/package/2006/relationships">${rel(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`),
    file('xl/workbook.xml', `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${tables.map((t, i) => `<sheet name="${esc(t.name)}" sheetId="${i + 1}"${t.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    file('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${NS}/package/2006/relationships">${tables.map((_, i) => rel(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${rel(tables.length + 1, 'styles', 'styles.xml')}</Relationships>`),
    { name: 'xl/styles.xml', data: enc.encode(STYLES) },
    ...tables.map((t, i) => file(`xl/worksheets/sheet${i + 1}.xml`, `<worksheet xmlns="${NS}/spreadsheetml/2006/main">${t.head ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${t.head}" topLeftCell="A${t.head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : ''}${t.wide ? `<cols>${t.wide.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${t.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cellXml(c, `${column(x)}${y + 1}`)).join('')}</row>`).join('')}</sheetData></worksheet>`)),
  ]);
}

const BROKEN = '엑셀 파일을 읽지 못했습니다.';
/** 통합 문서에 담긴 파일들: 이름 → 바이트를 푸는 길. 끝의 목록(중앙 디렉터리)에서 자리와 크기를 읽는다 */
function unzip(b: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  for (; end >= 0 && v.getUint32(end, true) !== 0x06054b50; end--);
  if (end < 0) throw new Error(BROKEN);
  const out = new Map<string, () => Promise<Uint8Array>>();
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50) throw new Error(BROKEN);
    const [method, packed, name, extra, note, from] = [v.getUint16(at + 10, true), v.getUint32(at + 20, true), v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true), v.getUint32(at + 42, true)];
    out.set(new TextDecoder().decode(b.subarray(at + 46, at + 46 + name)).replace(/^\//, ''), async () => {
      const head = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
      const body = b.slice(head, head + packed);
      if (!method) return body;
      if (method !== 8) throw new Error(BROKEN);
      const { readable, writable } = new DecompressionStream('deflate-raw');
      const pen = writable.getWriter();
      // 깨진 바이트의 거절은 읽는 쪽(readTable)이 받는다
      void pen.write(body).catch(() => {});
      void pen.close().catch(() => {});
      return new Uint8Array(await new Response(readable).arrayBuffer());
    });
    at += 46 + name + extra + note;
  }
  return out;
}

/** 읽지 못하는 통합 문서면 던진다 */
export async function readXlsx(bytes: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  const list = unzip(bytes);
  const xml = async (name: string): Promise<Document | null> => {
    const e = list.get(name);
    if (!e) return null;
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(await e()), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(BROKEN);
    return doc;
  };
  const all = (at: Document | Element, tag: string): Element[] => [...at.getElementsByTagNameNS('*', tag)];
  /** 글: 서식을 나눈 토막을 잇고, 읽는 법(후리가나)은 뺀다 */
  const words = (at: Element): string => all(at, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent ?? '').join('');
  const book = await xml('xl/workbook.xml');
  if (!book) throw new Error(BROKEN);
  const rels = new Map(all((await xml('xl/_rels/workbook.xml.rels')) ?? book, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']));
  const strings = await xml('xl/sharedStrings.xml');
  const shared = strings ? all(strings, 'si').map(words) : [];
  const out: { name: string; rows: string[][] }[] = [];
  for (const s of all(book, 'sheet')) {
    const id = [...s.attributes].find((a) => a.localName === 'id' && a.name !== 'sheetId')?.value ?? '';
    const to = rels.get(id) ?? '';
    const doc = await xml(to.startsWith('/') ? to.slice(1) : `xl/${to}`);
    if (!doc) continue;
    const rows: string[][] = [];
    let next = 0;
    for (const r of all(doc, 'row')) {
      const y = Number(r.getAttribute('r') ?? next + 1) - 1;
      next = y + 1;
      const row: string[] = [];
      let x = 0;
      for (const c of all(r, 'c')) {
        const at = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0];
        if (at) x = [...at].reduce((n, q) => n * 26 + q.charCodeAt(0) - 64, 0) - 1;
        const t = c.getAttribute('t');
        const v = all(c, 'v')[0]?.textContent ?? '';
        row[x++] = t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? words(c) : t === 'str' || t === 'b' || t === 'e' || t === 'd' ? v : v && Number.isFinite(Number(v)) ? String(Number(Number(v).toPrecision(15))) : v;
      }
      rows[y] = Array.from(row, (v) => v ?? '');
    }
    out.push({ name: s.getAttribute('name') ?? '', rows: Array.from(rows, (r) => r ?? []) });
  }
  return out;
}

/** CSV의 글 → 줄들. 나누는 글자(쉼표 · 쌍반점 · 탭)는 첫 줄에서 가장 많은 것(독일어 엑셀은 쌍반점이다) */
export function readCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const first = s.slice(0, s.search(/\r?\n/) + 1 || s.length).replace(/"[^"]*"/g, '');
  const sep = [',', ';', '\t'].reduce((m, c) => (first.split(c).length > first.split(m).length ? c : m));
  const rows: string[][] = [[]];
  let [cell, quoted, i] = ['', false, 0];
  const end = (): void => {
    rows[rows.length - 1]!.push(cell.replace(/^'(?=[=+\-@])/, ''));
    cell = '';
  };
  for (; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) end();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      end();
      rows.push([]);
    } else cell += ch;
  }
  if (cell || rows[rows.length - 1]!.length) end();
  return rows.filter((r) => r.length);
}
/** 표 파일의 바이트 → 표들(ZIP이면 엑셀, 아니면 CSV. UTF-8이 아니면 한글 윈도의 글자표) */
export async function readTable(bytes: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    // 받다 말았거나 깨진 바이트는 어느 줄에서 걸리든(범위 밖 읽기 · 풀기) 같은 까닭으로
    try {
      return await readXlsx(bytes);
    } catch {
      throw new Error(BROKEN);
    }
  }
  // 옛 엑셀(XLS)은 읽지 않는다
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('옛 형식의 엑셀 파일은 읽지 못합니다. 새 형식의 엑셀이나 CSV로 저장해 고르십시오.');
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le').decode(bytes);
  else
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('euc-kr').decode(bytes);
    }
  return [{ name: '', rows: readCsv(text) }];
}
