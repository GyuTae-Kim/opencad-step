// @vitest-environment jsdom
/**
 * 262차(재발 막기): 파일에서 온 글 안전 — 사용자가 연 STEP 파일 안의 글(부품·제품·몸체·자리 이름, 파일 머리, PMI 이름·값·평면·모형 이름, 레이어 이름·설명,
 * 저장된 보기 이름, 문서 이름)은 남이 만든 것일 수 있다(내려받은 파일·공유 받은 파일·보기 링크). 그 글이 화면·속성·내보내기에 들어갈 때 (가) HTML로 풀리지 않고,
 * (나) 위험한 속성(href·src의 javascript:·data:, style·on*)이 걸리지 않고, (다) 내보내기 글이 그 꼴의 이스케이프를 지키고(OBJ 줄·CSV 수식 머리), (라) 아주 긴
 * 이름(10만 자)·제어 문자·짝 없는 서로게이트·STEP 이스케이프가 풀린 글에도 멈추거나 화면이 깨지지 않는다(앱 규칙 — 화면의 파일 글은 ftext.ts clipText 1,000자·
 * 제어 문자는 보이는 기호, 방향은 isolateText)(리드가 적어 둔 기준).
 * - 감사 표(README 개발 절 262차 문단·.runtime 표와 같은 id — H1~H11·A1~A5): src 전체 .ts에서 HTML 넣기·읽기 꼴을 파일마다 세어 표(SITES)와 같다 — 표 밖으로
 *   새 자리가 생기면 실패. 자리마다 꼴(빈 글·읽어 견주기·h() html·앱 상수 틀의 끼움 이름)도 고정하고, href·src·style 속성 식·on* 열쇠·setAttribute도.
 * - 순수 함수: csvCell(수식 머리 꼴), meshesToObj(이름·머리 줄의 줄바꿈·끝 역빗금), meshesToStl(이진 머리), decodeStepString(STEP 이스케이프).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 해석한 뒤 파일 글 칸(열쇠 이름)을
 *   남이 만든 글로 바꿔 준다 — export257 꼴): 문서 A(HTML·속성·수식·방향·제어 문자·줄바꿈 꼴)로 탭 다섯·PMI CSV 복사·보기 링크 복사·STL·OBJ 내보내기,
 *   문서 B(10만 자 — 한 번, 메모리에서)로 탭 다섯. 가짜(Worker·캔버스·임시 주소·내려받기·클립보드)는 끝나면 모두 거둬 원래대로, globalThis.__xss는 서지 않아야 한다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(257~261차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐(횟수 고리 없음) — 임시 주소 거둠
 *   (4초 시계)은 내보내는 동안만 가짜 시계로 돌린다. src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 HTML·속성·고침 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { csvCell, meshesToObj, meshesToStl } from '../../src/app/export';
import { FILE_TEXT_MAX } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { decodeStepString } from '../../src/part21';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);
const APP_SRC = SRC.filter(([f]) => f.startsWith('src/app/'));

// ───────────────────────── 감사 표 ─────────────────────────

/** 세는 꼴(차례 그대로 SITES의 수) */
const KINDS: [name: string, re: RegExp][] = [
  ['innerHTML', /\.innerHTML\b/g],
  ['outerHTML', /\.outerHTML\b/g],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/g],
  ['h() html 속성', /\bhtml: /g],
  ['HTML 풀기', /\bDOMParser\b|\bcreateContextualFragment\b|\bdocument\.write(?:ln)?\(|\bsrcdoc\b|\bsetHTML\(/g],
];
/** 파일 → [innerHTML, outerHTML, insertAdjacentHTML, h() html 속성, HTML 풀기] — 262차 표 H1~H11(리드 셈과 같다) */
const SITES: Record<string, number[]> = {
  'src/app/aim.ts': [1, 0, 0, 0, 0],
  'src/app/app.ts': [2, 0, 0, 0, 0],
  'src/app/dom.ts': [2, 0, 0, 0, 0],
  'src/app/explodebar.ts': [1, 0, 0, 0, 0],
  'src/app/panel.ts': [3, 1, 0, 0, 0],
  // 560차: 단면 성질 단추의 I형강 그림(끼움 없는 상수)
  'src/app/sectionbar.ts': [2, 0, 0, 0, 0],
};
/**
 * HTML 넣기·읽기 자리마다 꼴(파일 차례): 빈 글(`= ''`)·읽기(만든 칸의 HTML을 읽어 앞 글과 견줌 — 마디는 replaceChildren으로 옮긴다)·h() html(부르는 곳 0)·
 * 틀(앱 상수 SVG — 끼움 이름: 십자선 수 c·r·d, 아이콘 크기·ICONS 표, 분해 막대 선 아이콘 경로 d — 부르는 곳은 상수 둘)
 */
const SHAPES = [
  'src/app/aim.ts 틀(c,d,r)',
  "src/app/app.ts = ''",
  'src/app/app.ts 읽기',
  'src/app/dom.ts h() html',
  'src/app/dom.ts 틀(ICONS[name],size)',
  'src/app/explodebar.ts 틀(d)',
  "src/app/panel.ts = ''",
  "src/app/panel.ts = ''",
  "src/app/panel.ts = ''",
  'src/app/panel.ts 읽기',
  'src/app/sectionbar.ts 틀()',
  'src/app/sectionbar.ts 틀()',
];

describe('262차 감사 표(소스 글): 파일 글을 HTML·속성으로 넣는 자리', () => {
  it('HTML 넣기·읽기 꼴을 파일마다 센 수가 표(SITES)와 같고(표 밖 새 자리면 실패) 자리마다 꼴이 표 그대로, 읽은 HTML은 다시 넣지 않고 마디를 옮긴다', () => {
    const got: Record<string, number[]> = {};
    for (const [f, text] of SRC) {
      const n = KINDS.map(([, re]) => [...text.matchAll(re)].length);
      if (n.some(Boolean)) got[f] = n;
    }
    expect(got).toEqual(SITES);
    const shapes: string[] = [];
    for (const [f, t] of SRC)
      for (const m of t.matchAll(/\.(?:inner|outer)HTML\b/g)) {
        const stmt = t.slice(t.lastIndexOf('\n', m.index) + 1, t.indexOf(';\n', m.index) + 1).trim();
        const names = [...new Set([...stmt.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]!))].sort();
        shapes.push(`${f} ${stmt.startsWith('const src = ') ? '읽기' : /HTML = '';$/.test(stmt) ? "= ''" : stmt.includes("k === 'html'") ? 'h() html' : `틀(${names.join(',')})`}`);
      }
    expect(shapes).toEqual(SHAPES);
    // 읽어 견주는 두 자리(측정 띠 글 칸·아래 띠): 다음 4줄 안에 replaceChildren, HTML 넣기 없음
    const reads = SRC.flatMap(([f, t]) =>
      t.split('\n').flatMap((l, i, ls) => {
        if (!/const src = .*\.(?:inner|outer)HTML\b/.test(l)) return [];
        const next = ls.slice(i + 1, i + 5);
        return [`${f} ${next.some((x) => x.includes('replaceChildren(')) && !next.some((x) => /HTML\s*=/.test(x))}`];
      }),
    );
    expect(reads).toEqual(['src/app/app.ts true', 'src/app/panel.ts true']);
    // 분해 막대 선 아이콘(틀의 d)을 부르는 곳은 상수뿐(첫째는 정의)
    expect([...textOf('src/app/explodebar.ts').matchAll(/\blineIcon\(([^)]*)\)/g)].map((m) => m[1])).toEqual(['d: string', 'MOVE_PATH', 'SNAP_PATH']);
  });

  it('속성(A1~A5): href·src·style 식은 앱 상수·blob 주소·수뿐(파일 글 0), on* 열쇠 0, setAttribute로 href·src·style·on*을 쓰는 곳은 번역층 둘(앱 링크 언어 주소·canonical 사이트 주소)', () => {
    const attrs = APP_SRC.flatMap(([f, t]) =>
      [...t.matchAll(/(?<![\w$.'"-])(href|src|style|srcdoc|formaction): ([^,\n]+)/g)].filter((m) => !m[2]!.startsWith('string')).map((m) => `${f} ${m[1]}: ${m[2]!.trim()}`),
    );
    expect(attrs).toEqual([
      'src/app/app.ts href: TOOLS_URL',
      'src/app/app.ts href: REPO_URL',
      "src/app/app.ts src: './favicon.svg'",
      'src/app/app.ts href: URL.createObjectURL(blob)',
      // 566차: 견주기 갈래의 색 견본 — 색과 점선 여부 모두 앱 상수(KINDS)
      "src/app/compareview.ts style: `border-top: 4px ${dash ? 'dashed' : 'solid'} ${css(color)}` } : {}) });",
      'src/app/treeview.ts style: `--depth:${r.depth}`',
    ]);
    // 사건 처리 속성 이름(on + 셋 이상 소문자 — oncut·onload·onerror …; tangent.ts의 매개변수 ons 같은 낱말은 뺀다)
    expect(APP_SRC.flatMap(([f, t]) => [...t.matchAll(/(?<![\w$.-])['"]?on[a-z]{3,}['"]?: /g)].map((m) => `${f} ${m[0]}`))).toEqual([]);
    expect(SRC.flatMap(([f, t]) => [...t.matchAll(/setAttribute\(\s*'(href|src|style|srcdoc|on[a-z]+)'/g)].map((m) => `${f} ${m[1]}`))).toEqual(['src/app/i18n.ts href', 'src/app/i18n.ts href']);
  });

  it('262차 고침 줄: 상태 막대·정보 탭의 스키마·길이 단위 이름과 정보 탭 경고 글은 clipText(1,000자·제어 문자 기호), OBJ 머리 줄의 줄바꿈 꼴은 빈칸·o 이름의 줄바꿈 꼴·끝 역빗금은 _', () => {
    const doc = textOf('src/app/doc.ts');
    const info = textOf('src/app/infoview.ts');
    const exp = textOf('src/app/export.ts');
    expect([
      doc.includes("import { clipText } from './ftext';"),
      doc.includes('const schema = clipText(schemaSummary(d.info.schema));'),
      doc.includes("title: `FILE_SCHEMA: ${clipText(d.info.schema.join(', '))}`"),
      doc.includes('`파일 길이 단위: ${clipText(d.info.lengthUnit)}`'),
      // 512차: 두 줄은 clipRow(자르고 「전체 값 보기」) 한 길로
      info.includes("clipRow('형식', `STEP ${schemaSummary(info.schema)}`.trim())") && info.includes('row(k, clipText(v), undefined, fullText(v, k))'),
      info.includes("clipRow('파일 길이 단위', info.lengthUnit || '모름')"),
      info.includes('...warningNodes(clipText(w))'),
      exp.includes('const LINE_BREAK = /[\\n\\v\\f\\r\\x1c-\\x1e\\x85\\p{Zl}\\p{Zp}]+/gu;'),
      exp.includes("[`# ${comment.replace(LINE_BREAK, ' ')}`]"),
      exp.includes(".replace(/[\\s\\x1c-\\x1e\\x85]+/g, '_').replace(/\\\\$/, '_')"),
    ]).toEqual(Array(10).fill(true));
  });
});

// ───────────────────────── 남이 만든 글 ─────────────────────────

const XSS_IMG = '<img src=x onerror=globalThis.__xss=1>';
const XSS_SVG = '"><svg onload=globalThis.__xss=1>';
const XSS_JS = 'javascript:globalThis.__xss=1';
/** 방향 바꿈(RLO, U+202E — 글자 코드로 둔다: 날 글자는 원문에서 보이지 않는다) */
const RLO_CHAR = String.fromCharCode(0x202e);
/** 방향 바꿈 뒤 거꾸로 쓴 이름 — 화면에는 「exe.gpj」꼴로 보이려는 것 */
const RLO = `${RLO_CHAR}gpj.exe`;
/** CSV 수식 머리 꼴(= + - @ 탭 CR — OWASP CSV 주입) */
const FORMULAS = ['=HYPERLINK("http://x")', "-1+cmd|' /C calc'!A0", '+1|cmd', '@SUM(1)', '\t=1', '\r=1'];
/** 파일 글 칸 머리 꼴(차례대로 돌려 쓴다) */
const STARTS = [XSS_IMG, XSS_SVG, XSS_JS, ...FORMULAS, RLO];
/** 줄바꿈 꼴(OBJ 읽개가 줄로 나누는 \n·\r·U+2028·U+0085·U+001C) 뒤에 OBJ 문장 — 이름이 머리·o 줄을 깨면 정점·면·재질 파일 문장이 된다 */
const BREAKS = '\nv 9 9 9\rmtllib evil.mtl' + String.fromCharCode(0x2028) + 'f 1 1 1\u0085v 8 8 8\u001cv 7 7 7';
/** 파일 글 칸마다 뒤에 붙이는 섞음: HTML 둘·javascript:·방향 바꿈·제어 문자(NUL·BEL·ESC·DEL)·짝 없는 서로게이트 둘·줄바꿈 꼴·끝 역빗금(OBJ 줄 이음) */
const MIX = ` ${XSS_IMG} ${XSS_SVG} ${XSS_JS} ${RLO} \u0000\u0007\u001b\u007f \ud800x\udc00${BREAKS} \\`;
/** 문서 A 파일 이름(주소 끝 마디 %0A·공유 받은 파일·리눅스·맥 이름처럼 줄바꿈이 든 이름) */
const A_NAME = `${XSS_IMG}${XSS_SVG}${BREAKS} ${RLO}.stp`;
/** 10만 자(한 번 — 메모리에서 만들어 문서 B의 모든 파일 글 칸이 같은 글을 쥔다) */
const L_RUN = 'L'.repeat(100_000);
const LONG = `${RLO_CHAR}\u0001\ud800${L_RUN}`;

// ───────────────────────── 순수 함수 ─────────────────────────

const tri = (id: string, name: string) => ({ id, name, positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: Uint32Array.from([0, 1, 2]), color: [1, 1, 1, 1] as [number, number, number, number] });
/** OBJ 글을 줄로(읽개가 나누는 줄바꿈 모두 — Python splitlines와 같은 글자) */
const LINE_SPLIT = new RegExp('\\r\\n|[\\n\\v\\f\\r\\x1c-\\x1e\\x85\\u2028\\u2029]');
const objLines = (s: string): string[] => s.split(LINE_SPLIT).filter((l) => l !== '');
/** OBJ 줄 가운데 문장(# o v f)으로 시작하지 않거나 끝이 역빗금(줄 이음)인 줄 */
const objIssues = (s: string): string[] => objLines(s).flatMap((l, i) => (/^(?:# |o |v |f )/.test(l) && !l.endsWith('\\') ? [] : [`${i + 1}: ${JSON.stringify(l.slice(0, 40))}`]));
const countOf = (s: string, head: string): number => objLines(s).filter((l) => l.startsWith(head)).length;

describe('262차 순수 함수: CSV 수식 머리·OBJ 줄·STL 머리·STEP 이스케이프', () => {
  it('csvCell(E4): = + - @ 탭 CR 머리 꼴은 수식이 아니게 \' 를 붙이고(숫자처럼 보이는 글 빼기가 -1+cmd·+1|cmd·-1e5+cmd에 구멍을 내지 않음), 수·빈칸으로 나눈 수·LF 머리는 그대로', () => {
    expect(['=HYPERLINK("http://x")', "-1+cmd|' /C calc'!A0", '+1|cmd', '@SUM(1)', '\t=1', '\r=1', '-1e5+cmd', '=1+1', '-1 -1', '1\n=cmd', '-3.5', '+.5'].map(csvCell)).toEqual([
      '"\'=HYPERLINK(""http://x"")"',
      "'-1+cmd|' /C calc'!A0",
      "'+1|cmd",
      "'@SUM(1)",
      "'\t=1",
      '"\'\r=1"',
      "'-1e5+cmd",
      "'=1+1",
      '-1 -1',
      '"1\n=cmd"',
      '-3.5',
      '+.5',
    ]);
  });

  it('meshesToObj(E2·E3): 머리 줄의 줄바꿈 꼴(\\n·\\r·U+2028·U+0085·U+001C)이 v·f·mtllib 문장을 만들지 않고, o 이름의 U+0085·U+001C·끝 역빗금(줄 이음)도 _ — 줄마다 # o v f로 시작', () => {
    const obj = meshesToObj([tri('t', 'a\\'), tri('u', 'b\u0085v 8 8 8\u001cv 7 7 7')], `OpenCAD STEP viewer - x${BREAKS}\u0085v 6 6 6 - units mm`);
    expect([objIssues(obj), countOf(obj, 'v '), countOf(obj, 'o '), countOf(obj, 'f '), countOf(obj, '# ')]).toEqual([[], 6, 2, 2, 1]);
  });

  it('meshesToStl(E1): 이름에 HTML·줄바꿈이 든 머리도 80바이트 이진 머리(\'OpenCAD\'로 시작 — ASCII STL로 읽히지 않음)·삼각형 수 그대로', () => {
    const buf = meshesToStl([tri('t', 'a')], `OpenCAD STEP viewer - ${A_NAME} - units mm`);
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, 80));
    expect([buf.byteLength, new DataView(buf).getUint32(80, true), head.startsWith(`OpenCAD STEP viewer - ${XSS_IMG}`), head.startsWith('solid')]).toEqual([134, 1, true, false]);
  });

  it('decodeStepString(P1): \\X2\\·\\X\\·\\X4\\·\\N\\·\\S\\·\\P?\\가 풀린 뒤의 글(방향 바꿈·줄바꿈·짝 없는 서로게이트)과 닫지 않은·모르는 지시·끝 역빗금도 끝난다', () => {
    const dec = (s: string): string => {
      const b = new TextEncoder().encode(s);
      return decodeStepString(b, 0, b.length);
    };
    expect(['\\X2\\202E\\X0\\gpj.exe', 'a\\X\\0Ab', '\\X2\\D800\\X0\\', '\\X4\\0001F600\\X0\\', 'x\\N\\y', '\\S\\A', '\\X2\\00', '\\PZ\\x', 'end\\'].map(dec)).toEqual([
      RLO,
      'a\nb',
      '\ud800',
      '\u{1f600}',
      'x\ny',
      String.fromCharCode(0xc1),
      '00',
      'x',
      'end\\',
    ]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253·260차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}
/** 해석 결과의 파일 글 칸(열쇠 이름 — 해석기 meta·메시·선·점): 이름·제품 번호·자리 이름·설명·평면·모형·값·판·정의·재질·밀도 글·묶음·사용자 속성 줄·파일 머리·스키마·길이 단위. id·종류·번호는 그대로 */
const TEXT_KEYS = new Set(['name', 'productId', 'instance', 'description', 'plane', 'model', 'value', 'version', 'definition', 'material', 'densityText', 'group', 'items', 'timeStamp', 'author', 'organization', 'preprocessorVersion', 'originatingSystem', 'authorization', 'implementationLevel', 'schemas', 'schema', 'lengthUnit']);
/** 장면의 파일 글 칸을 to(글, 열쇠)로 바꾼다(문자열·문자열 배열 — 사용자 속성 [이름, 값] 줄 포함). 바꾼 수 */
function poison(scene: unknown, to: (s: string, key: string) => string): number {
  const seen = new Set<object>();
  let n = 0;
  const swap = (v: unknown, key: string): unknown => (typeof v === 'string' ? (n++, to(v, key)) : Array.isArray(v) ? v.map((x) => swap(x, key)) : v);
  const visit = (o: unknown): void => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o) || o instanceof ArrayBuffer) return;
    seen.add(o);
    if (Array.isArray(o)) return void o.forEach(visit);
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (TEXT_KEYS.has(k) && (typeof v === 'string' || Array.isArray(v))) rec[k] = swap(v, k);
      else visit(v);
    }
  };
  visit(scene);
  return n;
}
/** 가짜 워커가 결과에 넣을 것(문서마다 앞에 정한다) */
const P = { to: null as ((s: string, key: string) => string) | null, warn: null as string | null, changed: 0 };

/** 해석 워커 대신(화면 쪽 — export257 꼴: 같은 해석 함수) — 해석한 뒤 파일 글 칸을 바꿔 준다 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (P.to) {
              P.changed = poison(result.scene, P.to);
              if (P.warn) result.scene.warnings = [...(result.scene.warnings ?? []), P.warn];
            }
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 가짜 클립보드(받은 글)·임시 주소(만든 Blob)·내려받기(이름) */
const clip = { text: null as string | null };
const urls = { blobs: [] as Blob[], n: 0, downloads: [] as string[] };

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  panel: { setTab(t: string): void };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 글이 들어갈 수 있는 속성(값이 글 — setAttribute는 풀지 않는다) */
const TEXT_ATTRS = new Set(['title', 'aria-label', 'aria-description', 'data-pair', 'download', 'alt', 'placeholder']);
/** 자리 이름(가장 가까운 클래스 있는 조상 > 태그.클래스, dd면 이름 칸 글) */
function desc(el: Element | null): string {
  if (!el) return '?';
  const cls = (e: Element): string => (typeof e.className === 'string' && e.className ? `.${e.className.split(' ')[0]}` : '');
  let a = el.parentElement;
  while (a && !cls(a)) a = a.parentElement;
  const dt = el.tagName === 'DD' ? `(${el.previousElementSibling?.textContent ?? ''})` : '';
  return `${a ? cls(a) : ''}>${el.tagName.toLowerCase()}${cls(el)}${dt}`;
}
/** 남이 만든 글이 HTML·속성으로 풀렸다면 생길 것: 스크립트·틀·앱 밖 그림 요소, on* 속성, javascript:·data:·vbscript: 주소, 글 칸 밖 속성에 든 __xss */
function planted(): string[] {
  const out: string[] = [];
  for (const el of document.querySelectorAll('*')) {
    if (/^(?:script|iframe|frame|object|embed)$/i.test(el.tagName) || (el.tagName === 'IMG' && !el.classList.contains('brand-icon'))) out.push(desc(el));
    for (const a of el.attributes) {
      if (/^on/i.test(a.name)) out.push(`${desc(el)}@${a.name}`);
      else if (/^(?:href|src|action|formaction|xlink:href|srcdoc)$/i.test(a.name) && /^\s*(?:javascript|data|vbscript):/i.test(a.value)) out.push(`${desc(el)}@${a.name}`);
      else if (!TEXT_ATTRS.has(a.name) && a.value.includes('__xss')) out.push(`${desc(el)}@${a.name}`);
    }
  }
  return out;
}
/** (라): 1,000자(FILE_TEXT_MAX)를 넘는 L 줄·날 제어 문자(C0·DEL — 탭·줄바꿈 빼고)가 든 글 마디·속성·제목 */
const LONG_RUN = new RegExp(`L{${FILE_TEXT_MAX + 1},}`);
const RAW_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
function longOrRaw(): string[] {
  const out: string[] = [];
  const check = (where: string, v: string | null): void => {
    if (v === null) return;
    if (LONG_RUN.test(v)) out.push(`${where} 긴 글`);
    if (RAW_CONTROL.test(v)) out.push(`${where} 제어 문자`);
  };
  check('document.title', document.title);
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) check(desc(n.parentElement), n.nodeValue);
  for (const el of document.body.querySelectorAll('*')) for (const a of el.attributes) check(`${desc(el)}@${a.name}`, a.value);
  return out;
}
/** 앱이 CSV 앞에 붙이는 BOM(U+FEFF — 글자 코드로 둔다) */
const BOM = String.fromCharCode(0xfeff);
/** CSV 글 → 줄·칸(따옴표 안의 쉼표·따옴표 두 개·줄바꿈을 푼다 — RFC 4180) */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') (cell += '"'), i++;
      else q = false;
    } else if (c === '"') q = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\r' && text[i + 1] === '\n') row.push(cell), rows.push(row), (row = []), (cell = ''), i++;
    else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}
const readBlob = (b: Blob, as: 'text' | 'buffer'): Promise<string | ArrayBuffer> =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string | ArrayBuffer);
    r.onerror = rej;
    if (as === 'text') r.readAsText(b);
    else r.readAsArrayBuffer(b);
  });

describe('262차 실제 앱: 남이 만든 파일 글이 화면·속성·내보내기에서 글로만 들고 길이·제어 문자도 지킨다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(257~261차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    Reflect.deleteProperty(g, '__xss');
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) urls.downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(b: Blob): string {
        urls.blobs.push(b);
        return `blob:fake-${++urls.n}`;
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => {} });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: (t: string): Promise<void> => ((clip.text = t), Promise.resolve()) }) });
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    // 가짜를 거둬 원래대로(같은 조각의 다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    put(navigator, 'clipboard', saved.clipboard);
    Reflect.deleteProperty(g, '__xss');
    P.to = null;
    P.warn = null;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~261차와 같음) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  /** 내보내기·복사 한 번: 그동안만 setTimeout 가짜 시계 — 끝나면 4초(임시 주소 거둠·알림 닫힘)를 돌린다 */
  async function faked(run: () => Promise<void>): Promise<void> {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await run();
      vi.advanceTimersByTime(4_000);
    } finally {
      vi.useRealTimers();
    }
  }
  /** 열린 문서의 탭 다섯(모델 트리 → 부품 고름·속성 → 레이어 이름 누름 → PMI 이름 누름 → 정보)을 차례로 열며 each(탭) */
  async function tour(each: (tab: string) => void): Promise<string> {
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    inner.panel.setTab('tree');
    await settle();
    each('tree');
    app.selectKey(key);
    inner.panel.setTab('props');
    await settle();
    each('props');
    inner.panel.setTab('layers');
    await settle();
    body().querySelector<HTMLButtonElement>('.link-btn')!.click();
    await settle();
    each('layers');
    inner.panel.setTab('pmi');
    await settle();
    body().querySelector<HTMLButtonElement>('.pmi-view .link-btn')!.click();
    await settle();
    each('pmi');
    inner.panel.setTab('info');
    await settle();
    each('info');
    return key;
  }

  /** 문서 A: 원래 글마다(같은 글은 같은 값 — 제품 이름·묶음·제품 셈이 맞게) 머리 꼴 + 섞음, 값 칸은 수식 머리 꼴 + 섞음 */
  const memo = new Map<string, string>();
  const hostile = (s: string, key: string): string => {
    const k = key === 'value' ? `값\u0000${s}` : s;
    let v = memo.get(k);
    if (v === undefined) memo.set(k, (v = `${key === 'value' ? FORMULAS[memo.size % FORMULAS.length] : STARTS[memo.size % STARTS.length]}${MIX}`));
    return v;
  };
  let keyA = '';

  it('문서 A(S1~S24·A1~A5): HTML·속성·수식·방향·제어 문자·줄바꿈 꼴 이름으로 탭 다섯을 열어도 DOM에 on* 속성·javascript:/data: 주소·스크립트·틀·앱 밖 그림이 없고, 파일 글은 탭마다 글로 보인다', async () => {
    P.to = hostile;
    expect(await app.openFile(fileOf(A_NAME, SAMPLE), false)).toBe(true);
    await settle();
    expect([app.doc?.name === A_NAME, P.changed > 20]).toEqual([true, true]);
    const found: string[] = [];
    const shown: [string, boolean][] = [];
    keyA = await tour((tab) => {
      found.push(...planted().map((x) => `${tab}: ${x}`));
      shown.push([tab, body().textContent!.includes(XSS_IMG)]);
    });
    expect(found).toEqual([]);
    expect(shown).toEqual(['tree', 'props', 'layers', 'pmi', 'info'].map((t) => [t, true]));
    // 제목 막대·아래 띠·상태 막대 고른 것에도 글로(문서 이름·고른 PMI 이름)
    expect([document.title.includes(XSS_IMG), root.querySelector('.panel-foot')!.textContent!.includes(XSS_IMG), root.querySelector('.status-sel')!.textContent!.includes(XSS_IMG), '__xss' in g]).toEqual([true, true, true, false]);
  });

  it('문서 A(C3·E5·E6): PMI 표 CSV 복사는 칸 수 그대로·이름·값 칸이 파일 글 그대로(수식 머리 꼴만 \' 붙음), 보기 링크 복사에는 파일 글이 없다', async () => {
    clip.text = null;
    await faked(() => app.copyPmiCsv());
    const csv = clip.text ?? '';
    const rows = csvRows(csv.startsWith(BOM) ? csv.slice(BOM.length) : csv);
    const sem = app.doc!.pmi.semantic;
    const want = (s: string): string => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
    expect([csv.startsWith(BOM), rows.length, rows.every((r) => r.length === 5)]).toEqual([true, sem.length + 1, true]);
    expect(rows.slice(1).map((r) => [r[1], r[2]])).toEqual(sem.map((x) => [want(x.name), want(x.value)]));
    expect([rows.slice(1).flat().filter((c) => /^[=+\-@\t\r]/.test(c)), rows.slice(1).filter((r) => r[2]!.startsWith("'")).length]).toEqual([[], sem.length]);
    app.selectKey(keyA);
    clip.text = null;
    await faked(() => app.copyViewLink());
    const link = clip.text ?? '';
    expect([link.startsWith(location.origin), /img|svg|xss|javascript|hyperlink|cmd|gpj|%3c|%e2%80%ae/i.test(link)]).toEqual([true, false]);
  });

  it('문서 A(E1~E3): STL 머리는 80바이트 이진(\'OpenCAD…\'로 시작)·삼각형 수 그대로, OBJ는 문서 이름·메시 이름의 줄바꿈 꼴·끝 역빗금이 줄을 깨지 않아 줄마다 # o v f로 시작하고 v·o·f 수가 메시와 같다', async () => {
    const d = app.doc!;
    const shownMeshes = d.scene.meshes.filter((m) => app.viewer!.isVisible(m.id));
    const verts = shownMeshes.reduce((n, m) => n + m.positions.length / 3, 0);
    const tris = shownMeshes.reduce((n, m) => n + Math.floor((m.indices ? m.indices.length : m.positions.length / 3) / 3), 0);
    urls.blobs = [];
    await faked(() => app.exportMesh('stl', 'visible'));
    await faked(() => app.exportMesh('obj', 'visible'));
    expect(urls.blobs.length).toBe(2);
    const stl = new Uint8Array((await readBlob(urls.blobs[0]!, 'buffer')) as ArrayBuffer);
    expect([new TextDecoder().decode(stl.subarray(0, 22)), new DataView(stl.buffer).getUint32(80, true), stl.length]).toEqual(['OpenCAD STEP viewer - ', tris, 84 + tris * 50]);
    const obj = (await readBlob(urls.blobs[1]!, 'text')) as string;
    expect([objIssues(obj), countOf(obj, 'v '), countOf(obj, 'o '), countOf(obj, 'f '), countOf(obj, '# ')]).toEqual([[], verts, shownMeshes.length, tris, 1]);
  });

  it('문서 B(S12~S15·라): 모든 파일 글 칸·문서 이름이 10만 자(방향 바꿈·제어 문자·짝 없는 서로게이트 머리)이고 경고에 10만 자 개체 이름이 들어도 탭 다섯에서 1,000자 넘는 글·날 제어 문자가 DOM에 없다', async () => {
    P.to = () => LONG;
    P.warn = `지원하지 않는 개체 ${L_RUN} 1개`;
    expect(await app.openFile(fileOf(`${LONG}.stp`, SAMPLE), false)).toBe(true);
    await settle();
    expect([app.doc?.name.length, P.changed > 20, app.doc?.scene.warnings?.includes(P.warn!)]).toEqual([LONG.length + 4, true, true]);
    const found = new Set<string>();
    await tour(() => longOrRaw().forEach((x) => found.add(x)));
    expect([...found]).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없고 globalThis.__xss는 서지 않았다', () => {
    expect([uncaught, '__xss' in g]).toEqual([[], false]);
  });
});
