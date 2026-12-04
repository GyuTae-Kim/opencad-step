// @vitest-environment jsdom
/**
 * 339차(파일 글 방향 가둠 감사 — WCAG 1.3.2 의미 있는 차례(A), NC 328차와 같은 주제 — 재발 막기): 파일·사용자에게서 온 글(파일·제품·부품·자리 이름, 속성·PMI·레이어·
 * 보기 이름, 최근 문서 이름, ZIP 항목 이름)이 오른쪽에서 왼쪽 글자나 방향 제어 글자를 품어도 둘레 앱 글(「 - OpenCAD STEP 뷰어」·「을(를) 열었습니다.」·「 숨기기」)의
 * 차례를 바꾸지 않는지. 마디는 CSS 가둠(styles.css .ftext 등 unicode-bidi: isolate — 59차), 속성·제목·알림 글은 FSI…PDI(ftext.ts isolateText — 59차, 해석기 ZIP 항목
 * 이름은 archive.ts isolated — 212차)로 이미 가뒀으나, 가둠 글자 짝이 맞지 않는 이름(③ 닫지 않은 RLI — 바깥 가둠의 닫음을 가져가 뒤 앱 글까지 가둠, ④ 짝 없는 PDI 뒤
 * RLO — 바깥 가둠을 먼저 닫아 덮어쓰기가 뒤 앱 글로 샘)은 가둠을 새어 나갔다 → archive.ts bidiEdges(짝 없는 PDI마다 바로 앞에 FSI, 닫지 않은 LRI·RLI·FSI 수만큼 끝에 PDI
 * — UAX #9 BD9; 짝이 맞는 이름은 그대로)를 ftext.ts clipText·archive.ts isolated가 쓴다(이름 글자는 지우지 않고 가두기만). 실제 앱 훑기가 하나 더 찾음: 속성 탭 밀도 줄
 * 「2.7 g/cm³ ({파일 밀도 글})」이 한 칸에 파일 글 뒤 앱 글 「)」를 가두지 않아 ② RLO가 「)」를 뒤집음 → partinfo.ts partRows가 그 글을 file(isolateText)로.
 * - 1부 조각: 이름 넷(① 아랍 글자 ② U+202E ③ 닫지 않은 RLI ④ 짝 없는 PDI 뒤 RLO)과 왼쪽 글자 이름을 clipText·isolateText·fileSpan·섞은 앱 글·말줄임·ZIP 항목 오류 글에.
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수 뒤 파일 글 칸을 이름으로 바꿈 — 262차 꼴): ③ 이름 문서(파일 글 칸은 이름 넷을
 *   돌려)·④ 이름 문서(모두 ④)를 열어 모델 트리·속성·레이어·PMI·정보 탭, 최근 문서 줄, ZIP 항목 오류 알림, 영어 화면의 상태 막대 고른 것(앱 글 칸 — 번역층이 가둔 이름을
 *   틀 값으로)까지 DOM 전체(글 마디·속성 글·document.title)를 훑는다 — 가두는 마디(styles.css의 unicode-bidi: isolate 선택자) 안 글은 짝이 맞고, 가두는 마디 밖 글·속성
 *   글·제목은 이름 뒤에 앱 글이 오면 이름이 가둠 안이고 앱 글은 바탕 차례(쌓기 없음 — UAX #9 X1~X8 쌓기를 흉내)여야 한다(어긴 것 목록 전체를 메시지로).
 * 공용 규칙 15번: 방향 글자·아랍 글자는 String.fromCharCode로만. 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함.
 * 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { clipText, fileSpan, isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { unpackStep } from '../../src/archive';
import { makeZip } from '../zipText';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const C = (...codes: number[]): string => String.fromCharCode(...codes);
const [FSI, PDI, RLI, RLO] = [C(0x2068), C(0x2069), C(0x2067), C(0x202e)];
/** 방향 제어 글자(LRE·RLE·PDF·LRO·RLO, LRI·RLI·FSI·PDI) */
const CONTROL = new RegExp(`[${C(0x202a)}-${C(0x202e)}${C(0x2066)}-${C(0x2069)}]`);
/** 가둠 글자(LRI·RLI·FSI·PDI) */
const ISOLATES = new RegExp(`[${C(0x2066)}-${C(0x2069)}]`);
/** 이름 넷의 바탕(확장자 앞): ① 오른쪽 글자(아랍 글자 넷) ② U+202E 덮어쓰기(「a…gnp」) ③ 닫지 않은 RLI ④ 짝 없는 PDI 뒤 RLO */
const BASES = [C(0x645, 0x62b, 0x627, 0x644), `a${RLO}gnp`, `x${RLI}y`, `x${PDI}${RLO}y`] as const;
const NAMES4 = BASES.map((b) => `${b}.stp`);
/** 이름과 화면에 보이는 꼴(clipText — 짝 맞춤 가둠 글자를 더한 꼴): 글에서 이름을 찾을 때 둘 다(보이는 꼴이 더하기만 했는지는 addsOnly로 따로 본다) */
const forms = (n: string): string[] => [...new Set([n, clipText(n)])];
/** c가 n에 가둠 글자(LRI·RLI·FSI·PDI)만 더한 글인지(이름 글자는 지우거나 바꾸지 않음) */
function addsOnly(c: string, n: string): boolean {
  let j = 0;
  for (const ch of c) {
    if (j < n.length && n.startsWith(ch, j)) j += ch.length;
    else if (!ISOLATES.test(ch)) return false;
  }
  return j === n.length;
}
/** 메시지에서 보이게: 방향 글자는 <202e> 꼴 */
const show = (s: string): string => JSON.stringify(s.replace(new RegExp(CONTROL.source, 'g'), (c) => `<${c.charCodeAt(0).toString(16)}>`));
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

/** 가둠 글자 짝(UAX #9 BD9): 짝 없는 PDI가 없고 닫지 않은 LRI·RLI·FSI가 없다 */
function balanced(s: string): boolean {
  let open = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x2065 && c < 0x2069) open++;
    else if (c === 0x2069) {
      if (!open) return false;
      open--;
    }
  }
  return open === 0;
}

/** UAX #9 X1~X8 쌓기 흉내(넘침 셈 없이): 자리마다 그 글자에 걸린 쌓기('i' 가둠·'e' 끼움·덮어쓰기). PDI는 가장 가까운 가둠까지 닫고, PDF는 맨 위 끼움만 닫는다 */
function stacks(s: string): string[] {
  const st: string[] = [];
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x2069) {
      const k = st.lastIndexOf('i');
      if (k >= 0) st.length = k;
    } else if (c === 0x202c && st.at(-1) === 'e') st.pop();
    out.push(st.join(''));
    if (c > 0x2065 && c < 0x2069) st.push('i');
    else if (c > 0x2029 && c < 0x202f && c !== 0x202c) st.push('e');
  }
  return out;
}

/** 섞은 글 s(앱 글 + 이름들)의 어긴 것: 가둠 글자 짝, 뒤에 앱 글이 오는데 가둠 밖인 이름(①), 바탕 차례(쌓기 없음)가 아닌 앱 글자(②③④ — 이름의 덮어쓰기·가둠이 샘) */
function faults(s: string, names: readonly string[]): string[] {
  const out: string[] = [];
  if (!balanced(s)) out.push('가둠 글자 짝이 맞지 않음');
  const st = stacks(s);
  const own = new Array<boolean>(s.length).fill(false);
  const found: [number, string][] = [];
  for (const n of names)
    for (let k = s.indexOf(n); k >= 0; k = s.indexOf(n, k + 1)) {
      found.push([k, n]);
      own.fill(true, k, k + n.length);
    }
  const app = (j: number): boolean => !own[j] && !CONTROL.test(s[j]!) && /\S/.test(s[j]!);
  let last = -1;
  for (let j = 0; j < s.length; j++) if (app(j)) last = j;
  for (const [k, n] of found) if (last >= k + n.length && !st[k]!.includes('i')) out.push(`이름 ${show(n)} 뒤에 앱 글이 오는데 이름이 가둠 밖`);
  for (let j = 0; j < s.length; j++)
    if (app(j) && st[j] !== '') {
      out.push(`앱 글 ${show(s.slice(j, j + 16))}이 바탕 차례 밖(쌓기 ${st[j]})`);
      break;
    }
  return out;
}

const SAMPLE = new TextEncoder().encode(sampleStepText());

// ───────────────────────── 1부 조각 ─────────────────────────

describe('339차 1부 조각: 이름 넷의 가둠 글자 짝(clipText·isolateText·fileSpan·섞은 앱 글·말줄임·ZIP 항목 오류 글)', () => {
  it('짝이 맞고 이름 글자는 그대로(지우거나 바꾸지 않음), 가둠 글자 없는 이름(①②·왼쪽 글자)은 전과 같고, 섞은 앱 글(제목·알림·이름표)의 뒤 앱 글은 바탕 차례', () => {
    const bad: string[] = [];
    for (const n of [...NAMES4, 'block-1.stp']) {
      const c = clipText(n);
      const iso = isolateText(n);
      const span = fileSpan(n, '', n);
      if (!addsOnly(c, n) || !iso.includes(c) || span.textContent !== c) bad.push(`${show(n)}: 이름 글자가 바뀜(가둠 글자만 더해야) — clipText ${show(c)} · isolateText ${show(iso)}`);
      for (const [what, s] of [['clipText', c], ['isolateText', iso], ['fileSpan 글', span.textContent!], ['fileSpan 말풍선', span.title]] as const) if (!balanced(s)) bad.push(`${show(n)} ${what} ${show(s)}: 가둠 글자 짝이 맞지 않음`);
      if (!ISOLATES.test(n) && (c !== n || iso !== `${FSI}${n}${PDI}`)) bad.push(`${show(n)}: 가둠 글자 없는 이름이 바뀜 — ${show(iso)}`);
      const mixed: [string, string][] = [
        ['제목', `${iso} - OpenCAD STEP 뷰어`],
        ['열었습니다 알림', `${iso}을(를) 열었습니다.`],
        ['최근 문서 ✕ 이름', `최근 문서에서 지우기: ${iso}`],
        ['보이기 이름', `${iso} 보이기`],
        ['고른 것', `고른 것: ${iso} · ${isolateText('block-2')}`],
      ];
      for (const [what, s] of mixed) bad.push(...faults(s, [...forms(n), 'block-2']).map((f) => `${what} ${show(s)}: ${f}`));
    }
    none(bad);
    // ③④는 짝 맞춤 글자만 더한다(③ 닫지 않은 RLI 하나 → 끝에 PDI, ④ 짝 없는 PDI → 그 바로 앞에 FSI — 앞 글을 가둠에 넣지 않음: 「STEP {스키마 이름}」 꼴 칸)
    expect([clipText(NAMES4[2]!), clipText(NAMES4[3]!), clipText(`STEP ${BASES[3]}`)].map(show)).toEqual([`${NAMES4[2]}${PDI}`, `x${FSI}${PDI}${RLO}y.stp`, `STEP x${FSI}${PDI}${RLO}y`].map(show));
  });

  it('말줄임: 자른 앞부분의 열린 가둠은 닫고, 짝 없는 PDI 앞에는 FSI(FSI 없는 PDI를 남기지 않음), 서로게이트 짝을 가르지 않는다', () => {
    const emoji = String.fromCodePoint(0x1f600);
    const cases: [string, string][] = [
      [`aaaaa${RLI}bcdefgh`, `aaaaa${RLI}bcde${PDI}…`],
      [`ab${PDI}${RLO}cdefghijk`, `ab${FSI}${PDI}${RLO}cdefgh…`],
      [`${RLI}aaaaaaaa${emoji}z`, `${RLI}aaaaaaaa${PDI}…`],
      [`${FSI}ab${PDI} cdefghijk`, `${FSI}ab${PDI} cdefg…`],
    ];
    const got = cases.map(([s]) => clipText(s, 10));
    expect(got.map(show)).toEqual(cases.map(([, w]) => show(w)));
    expect(got.filter((s) => !balanced(s) || /[\ud800-\udbff](?![\udc00-\udfff])/.test(s)).map(show)).toEqual([]);
  });

  it('ZIP 항목 이름(해석기 archive.ts 오류 글)도 isolateText와 같은 글로 가두고, 뒤 앱 글은 바탕 차례', async () => {
    const bad: string[] = [];
    for (const n of [...NAMES4, 'block-1.stp']) {
      const msg = await unpackStep(makeZip([{ name: n, data: SAMPLE, flags: 1 }])).then(
        () => '열림',
        (e: unknown) => errorText(e),
      );
      const want = `암호가 걸린 ZIP 항목(${isolateText(n)})은 열 수 없습니다. 압축을 푼 .stp 파일을 여십시오.`;
      if (msg !== want) bad.push(`${show(n)}: ${show(msg)} — 바람 ${show(want)}`);
      bad.push(...faults(msg, forms(n)).map((f) => `${show(n)} ${show(msg)}: ${f}`));
    }
    none(bad);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

/** 방향을 가두는 마디(styles.css의 unicode-bidi: isolate 규칙 선택자 — 59차) */
const ISO = [
  ...readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{}]+)\{\s*unicode-bidi:\s*isolate;\s*\}/g),
]
  .map((m) => m[1]!.trim().replace(/\s+/g, ' '))
  .join(', ');
/** 글이 드는 속성(화면 낭독기·말풍선·내려받기 이름) */
const TEXT_ATTRS = new Set(['title', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'alt', 'download']);
const tagOf = (el: Element | null): string => (el ? `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : ''}` : '?');

/** DOM 전체 훑기: 가두는 마디 안 글은 짝, 그 밖 글 마디·속성 글·document.title은 faults */
function sweep(where: string, names: readonly string[], bad: string[]): void {
  const has = (s: string): boolean => names.some((n) => s.includes(n));
  for (const el of document.body.querySelectorAll(ISO)) {
    const t = el.textContent ?? '';
    if (has(t) && !balanced(t)) bad.push(`${where} ${tagOf(el)}: 가두는 마디 안 글의 가둠 글자 짝이 맞지 않음 ${show(t.slice(0, 40))}`);
  }
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const v = n.nodeValue ?? '';
    if (has(v) && !n.parentElement?.closest(ISO)) bad.push(...faults(v, names).map((f) => `${where} ${tagOf(n.parentElement)} 글 ${show(v.slice(0, 50))}: ${f}`));
  }
  for (const el of document.body.querySelectorAll('*'))
    for (const a of el.attributes) if (TEXT_ATTRS.has(a.name) && has(a.value)) bad.push(...faults(a.value, names).map((f) => `${where} ${tagOf(el)}@${a.name} ${show(a.value.slice(0, 50))}: ${f}`));
  if (has(document.title)) bad.push(...faults(document.title, names).map((f) => `${where} document.title ${show(document.title)}: ${f}`));
}

/** 해석 결과의 파일 글 칸(열쇠 이름 — 262차 filetext와 같다) */
const TEXT_KEYS = new Set(['name', 'productId', 'instance', 'description', 'plane', 'model', 'value', 'version', 'definition', 'material', 'densityText', 'group', 'items', 'timeStamp', 'author', 'organization', 'preprocessorVersion', 'originatingSystem', 'authorization', 'implementationLevel', 'schemas', 'schema', 'lengthUnit']);
/** 가짜 워커가 결과의 파일 글 칸을 바꿀 것(문서마다 앞에 정한다) */
const P = { to: null as ((s: string) => string) | null, changed: 0 };
/** 앱에 흘린 이름 모두와 그 보이는 꼴(훑기에서 찾는다) */
const NAMES = new Set<string>(NAMES4.flatMap(forms));
function rename(scene: unknown, to: (s: string) => string): number {
  const seen = new Set<object>();
  let n = 0;
  const swap = (v: unknown): unknown => (typeof v === 'string' ? (n++, to(v)) : Array.isArray(v) ? v.map(swap) : v);
  const visit = (o: unknown): void => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o) || o instanceof ArrayBuffer) return;
    seen.add(o);
    if (Array.isArray(o)) return void o.forEach(visit);
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (TEXT_KEYS.has(k) && (typeof v === 'string' || Array.isArray(v))) rec[k] = swap(v);
      else visit(v);
    }
  };
  visit(scene);
  return n;
}

/** 해석 워커 대신(262차 꼴 — 같은 해석 함수로 해석한 뒤 파일 글 칸을 바꿔 준다) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void this.onmessage?.({ data });
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (P.to) P.changed = rename(result.scene, P.to);
            say({ id: m.id, type: 'done', result });
          },
          (e: unknown) => say({ id: m.id, type: 'error', message: errorText(e) }),
        );
      else if (m.type === 'surfaces') say({ id: m.id, type: 'surfaces', data: null });
      else if (m.type === 'props') say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 });
    }, 0);
  }
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 262차와 같음) */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
  recentRow(r: RecentEntry, now: number, locale: string): HTMLElement;
  recentList: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 최근 문서 줄의 지금·남긴 때(고정 — 진짜 시계를 읽지 않는다) */
const T = Date.UTC(2026, 11, 4, 3, 0);

describe('339차 2부 실제 앱: 이름 넷을 흘린 문서·최근 문서·ZIP 오류 알림·영어 화면 — 둘레 앱 글이 가둠 밖 바탕 차례', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어 메뉴가 받는 사전을 먼저(plain336·filetext262와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    await import('../../site/locales/en.json');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    history.replaceState(null, '', '/');
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    document.documentElement.lang = 'ko';
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    P.to = null;
  });

  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  /** 열린 문서의 탭 다섯(모델 트리 → 부품 고름·속성 → 레이어 이름 누름 → PMI 이름 누름 → 정보)을 차례로 열며 each(탭) — 262차 tour 꼴 */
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
  /** 파일 글 칸 → 이름(같은 글은 같은 이름 — 제품 이름·묶음이 맞게). base가 없으면 이름 넷을 돌린다 */
  const namer = (base?: string): ((s: string) => string) => {
    const memo = new Map<string, string>();
    return (s) => {
      let v = memo.get(s);
      if (v === undefined) {
        v = `${base ?? BASES[memo.size % BASES.length]}${memo.size}`;
        memo.set(s, v);
        for (const x of forms(v)) NAMES.add(x);
      }
      return v;
    };
  };

  it('③ 이름 문서(파일 글 칸은 이름 넷을 돌려): 제목·문서 이름·알림·탭 다섯, 최근 문서 줄(이름 넷), ZIP 항목 ③ 오류 알림', async () => {
    const bad: string[] = [];
    P.to = namer();
    expect(await app.openFile(fileOf(NAMES4[2]!, SAMPLE), false)).toBe(true);
    await settle();
    expect([app.doc?.name === NAMES4[2], P.changed > 20, ISO.includes('.ftext')]).toEqual([true, true, true]);
    await tour((tab) => sweep(`③ 문서 ${tab}`, [...NAMES], bad));
    // 최근 문서 줄(시작 화면 카드 — 숨어 있어도 DOM에 있다)
    inner.recentList.replaceChildren(...NAMES4.map((n, i) => inner.recentRow({ id: `${n}:${i}`, name: n, size: 100 + i, time: T - 60_000 }, T, 'ko')));
    sweep('최근 문서 줄', [...NAMES], bad);
    // 해석기 오류 글의 ZIP 항목 이름(암호 걸린 항목 ③)
    P.to = null;
    expect(await app.openFile(fileOf('box.zip', makeZip([{ name: NAMES4[2]!, data: SAMPLE, flags: 1 }])), false)).toBe(false);
    await settle();
    sweep('ZIP 오류 알림', [...NAMES], bad);
    none([...new Set(bad)]);
    expect(uncaught).toEqual([]);
  }, 20_000);

  it('④ 이름 문서(파일 글 칸이 모두 ④ 꼴): 탭 다섯, 영어 화면으로 바꾸면 상태 막대 고른 것(앱 글 칸)에 한국어가 남지 않는다', async () => {
    const bad: string[] = [];
    P.to = namer(BASES[3]);
    expect(await app.openFile(fileOf(NAMES4[3]!, SAMPLE), false)).toBe(true);
    await settle();
    const key = await tour((tab) => sweep(`④ 문서 ${tab}`, [...NAMES], bad));
    app.selectKey(key);
    await settle();
    document.querySelector<HTMLButtonElement>('.language-list [data-language="en"]')!.click();
    const end = Date.now() + 5_000;
    while (document.documentElement.lang !== 'en' && Date.now() < end) await settle();
    await settle();
    expect(document.documentElement.lang).toBe('en');
    sweep('④ 문서 영어 화면', [...NAMES], bad);
    const sel = root.querySelector('.status-sel')?.textContent ?? '';
    let rest = sel;
    for (const n of [...NAMES].sort((a, b) => b.length - a.length)) rest = rest.split(n).join('');
    if (sel === rest) bad.push(`영어 화면 고른 것에 ④ 이름이 없음 ${show(sel)}`);
    if (/[가-힣]/.test(rest)) bad.push(`영어 화면 고른 것에 한국어가 남음(번역층이 가둔 이름을 틀 값으로 잡지 못함) ${show(sel)}`);
    none([...new Set(bad)]);
    expect(uncaught).toEqual([]);
  }, 20_000);
});
