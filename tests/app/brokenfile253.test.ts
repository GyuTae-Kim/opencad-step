// @vitest-environment jsdom
/**
 * 253차(재발 막기): 망가진·잘린 파일을 열어도 앱이 견디는지 — 리드가 적어 둔 기준: 사용자가 연 파일이 망가졌거나(잘림·쓰레기 바이트·잘못된 글자 꼴·빈 파일·
 * 다른 형식·압축 안에 STEP이 없음) 해석이 이상해도 앱은 (가) 정해진 시간 안에 끝나고(끝없는 고리·멈춘 약속 없음 — 여기서는 경우마다 5초 상한, vi.waitFor),
 * (나) 잡히지 않은 예외·약속 거부가 없고, (다) 사용자가 알아볼 오류 글을 이미 있는 오류 알림 길(role=alert)로 보이며(문서가 없으면 시작 화면 오류 줄에도 같은 글),
 * 잘린 파일이 앞부분까지 읽혀 일부를 보이면 경고 알림(role=status)이 있고, (라) 그 뒤에도 쓸 수 있다(여는 중 덮개가 닫히고 해석 손님이 기다리는 것이 없으며,
 * 초점이 보이는 칸에 남고, 시작 화면 「예제 열기」로 예제가 열린다).
 * - 경우(253차 지시문 ①~⑧ — 예제 STEP(sample.ts)을 메모리에서 바꾼 꼴, 디스크에 쓰지 않는다): ① 빈 파일, ② 머리만, ③ 앞 10%·50%·90%에서 자름,
 *   ④ 가운데 1 KB를 0바이트·임의 바이트로 덮음, ⑤ UTF-16·잘못된 UTF-8 글자, ⑥ 다른 형식(PNG 머리·DXF 머리 — 확장자 그대로, 글자 「hello」 — .stp 이름),
 *   ⑦ STEP 없는 ZIP·망가진 ZIP, ⑧ 같은 번호 겹침·없는 번호 가리킴·자기 고리·서로 고리(#n 고리). 덧붙여 ⑨ 해석 워커가 멈춤(메모리 부족 꼴 — 워커 onerror).
 * - 차례: 1부는 문서가 없는 시작 화면에서 오류로 끝나는 경우(글을 그대로 견줌) → 시작 화면 「예제 열기」, 2부는 문서가 열린 채(잘리거나 덮인 파일은 일부가 열릴 수 있음 —
 *   열리면 해석 경고가 늘고 경고 알림, 못 열면 오류 알림) → 머리 줄 「예제 열기」. 앱에 문서를 닫는 길이 없어(252차 표) 두 부로 나눈다.
 * - 실제 앱(StepApp — main.ts와 같은 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 워커 본문과 같은 일 — parseStepFile, 오류는 errorText 글로).
 *   jsdom 22의 File에는 arrayBuffer가 없어 앱이 쓰는 꼴(name·size·slice().arrayBuffer()·arrayBuffer())만 가진 파일 꼴로 넘긴다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252차와 같음). 13번: 끝남은 vi.waitFor 상한, 다시 그리기는 마감 안에서 DOM이 조용할 때까지.
 * - 308차 진단 보강: 시간 넘김 글에 그때 앱 상태·가짜 워커 셈(trace)·확인 사이 가장 긴 틈을 붙인다(307차 main 배포의 한 번 난 5초 넘김 — 까닭을 다음에 가르게).
 * - 522차: STEP 없는 ZIP의 「들어 있는 파일」 — 아홉 개 든 ZIP(1부 ⑦)은 이름을 모두 담고, 이백 개 든 ZIP은 오류 알림 · 시작 화면 오류 칸이 1,000자에서 자르고 「전체 값 보기」를
 *   누르면 이백 이름을 모두 담은 글 칸에 초점(전에는 여섯 뒤 「외 N개」라 일곱째부터의 이름은 볼 길이 없었다 — archive.ts · warnparts.ts errorNodes).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { crc32 } from '../../src/archive';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { fmtCount } from '../../src/app/format';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { TRUNCATED_WARNING } from '../../src/messages';
import { makeZip } from '../zipText';
import { fake2d, fakeGL } from './fakeview';

/** 경우마다 열기가 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 해석 워커가 멈추는 꼴을 흉내 낼 이름(⑨) */
const CRASH = 'crash.stp';
/** 파일 이름 방향 가둠(ftext.ts isolateText·archive.ts isolated) */
const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
const OPEN_FAIL = '파일을 열지 못했습니다.';
const NOT_STEP = 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).';
const ONLY_STEP = 'STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.';
/** 잘린 파일이 일부 열렸을 때의 경고 알림(opennotice.ts) */
const CUT_NOTICE = '파일이 중간에 끊긴 것 같습니다 — 읽은 데까지만 보입니다. 파일을 다시 받아 여십시오.';

// ───────────────────────── 경우 만들기(메모리 안) ─────────────────────────

const enc = new TextEncoder();
const BASE = sampleStepText();
const BYTES = enc.encode(BASE);

function indexOfBytes(hay: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    return i;
  }
  return -1;
}

/** 가운데 1 KB를 덮은 사본(fill: 0바이트 또는 정해진 씨앗의 임의 바이트) */
function overwriteMiddle(random: boolean): Uint8Array {
  const out = BYTES.slice();
  const from = (out.length >> 1) - 512;
  let s = 253;
  for (let i = 0; i < 1024; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    out[from + i] = random ? s >>> 24 : 0;
  }
  return out;
}

/** UTF-16(LE, BOM)으로 다시 쓴 예제 */
function utf16(): Uint8Array {
  const out = new Uint8Array(2 + BASE.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < BASE.length; i++) {
    const c = BASE.charCodeAt(i);
    out[2 + i * 2] = c & 0xff;
    out[3 + i * 2] = c >> 8;
  }
  return out;
}

/** 재질 이름 글 'Aluminium 6061'의 앞 9바이트를 잘못된 UTF-8(외톨이 이음 바이트·0xFF·0xFE·대리 글자 꼴)로 바꾼 예제(길이 그대로) */
function badUtf8(): Uint8Array {
  const out = BYTES.slice();
  const at = indexOfBytes(out, enc.encode("'Aluminium 6061'"));
  out.set([0x41, 0xc3, 0x28, 0xff, 0xfe, 0x80, 0xed, 0xa0, 0x80], at + 1);
  return out;
}

/** STORE(방식 0) ZIP 하나 — 항목 하나 */
function storedZip(name: string, data: Uint8Array): Uint8Array {
  const nb = enc.encode(name);
  const crc = crc32(data);
  const cd = 30 + nb.length + data.length;
  const out = new Uint8Array(cd + 46 + nb.length + 22);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true);
  v.setUint16(4, 20, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, data.length, true);
  v.setUint32(22, data.length, true);
  v.setUint16(26, nb.length, true);
  out.set(nb, 30);
  out.set(data, 30 + nb.length);
  v.setUint32(cd, 0x02014b50, true);
  v.setUint16(cd + 4, 20, true);
  v.setUint16(cd + 6, 20, true);
  v.setUint32(cd + 16, crc, true);
  v.setUint32(cd + 20, data.length, true);
  v.setUint32(cd + 24, data.length, true);
  v.setUint16(cd + 28, nb.length, true);
  out.set(nb, cd + 46);
  const e = cd + 46 + nb.length;
  v.setUint32(e, 0x06054b50, true);
  v.setUint16(e + 8, 1, true);
  v.setUint16(e + 10, 1, true);
  v.setUint32(e + 12, 46 + nb.length, true);
  v.setUint32(e + 16, cd, true);
  return out;
}

type Stmt = [id: number, body: string];
/** DATA 절의 문장(#n=…;)을 바꾼 예제(예제 글에는 문장 안 ;·# 글자가 없다 — 아래 시험이 문장 수로 본다) */
function mapData(f: (s: Stmt[]) => string[]): Uint8Array {
  const a = BASE.indexOf('\nDATA;\n') + 7;
  const b = BASE.indexOf('\nENDSEC;\n', a);
  const stmts = [...BASE.slice(a, b).matchAll(/#(\d+)=([^;]*);/g)].map((m): Stmt => [Number(m[1]), m[2]!]);
  return enc.encode(`${BASE.slice(0, a)}${f(stmts).join('\n')}${BASE.slice(b)}`);
}
const line = ([n, body]: Stmt): string => `#${n}=${body};`;
const refs = (body: string, to: (r: number) => number): string => body.replace(/#(\d+)/g, (_, r: string) => `#${to(Number(r))}`);
/** ⑧ 겹침: 홀수 번째 문장 뒤에 같은 번호로 앞 문장의 몸을 한 번 더(뒤 것이 이긴다 — 다른 종류의 개체가 된다) */
const duplicated = () => mapData((s) => s.flatMap((x, i) => (i % 2 ? [line(x), line([x[0], s[i - 1]![1]])] : [line(x)])));
/** ⑧ 없는 번호: 셋째마다의 가리킴을 없는 번호로 */
const dangling = () => mapData((s) => s.map(([n, b]) => line([n, refs(b, (r) => (r % 3 ? r : r + 50_000_000))])));
/** ⑧ 자기 고리: 모든 가리킴을 자기 번호로 */
const selfLoop = () => mapData((s) => s.map(([n, b]) => line([n, refs(b, () => n)])));
/** ⑧ 서로 고리: n이 처음 가리키는 r의 첫 가리킴을 n으로(n → r → n) */
const mutualLoop = () =>
  mapData((s) => {
    const back = new Map<number, number>();
    for (const [n, b] of s) {
      const r = Number(/#(\d+)/.exec(b)?.[1] ?? NaN);
      if (r && r !== n && !back.has(r)) back.set(r, n);
    }
    return s.map(([n, b]) => line([n, back.has(n) ? b.replace(/#\d+/, `#${back.get(n)}`) : b]));
  });

/** 앱이 쓰는 꼴만 가진 파일(jsdom 22 File에는 arrayBuffer가 없다) */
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

/** 바라는 끝: error 그 글의 오류 알림 · open 열림(오류 알림 없음) · either 일부가 열리면 해석 경고가 늘고 경고 알림, 못 열면 오류 알림(trunc면 끊김 글) */
type Want = { kind: 'error'; text: string } | { kind: 'open' } | { kind: 'either'; trunc?: boolean };
interface Case {
  id: string;
  name: string;
  bytes: () => Uint8Array;
  want: Want;
}

const failText = (name: string, ...why: string[]) => [`${I(name)}: ${OPEN_FAIL}`, ...why].join(' ');
/** 522차: STEP 없는 ZIP에 든 파일 이름(아홉 — 짧은 글, 이백 — 1,000자 넘는 글) */
const DOCS = Array.from({ length: 9 }, (_, i) => `doc-${i + 1}.pdf`);
const MANY = Array.from({ length: 200 }, (_, i) => `scan-${String(i + 1).padStart(3, '0')}.pdf`);
/** 1부: 문서가 없는 시작 화면에서 — 모두 오류로 끝난다(글은 코드에서 읽은 그대로) */
const PART1: Case[] = [
  { id: '①빈 파일', name: 'empty.stp', bytes: () => new Uint8Array(0), want: { kind: 'error', text: failText('empty.stp', '빈 파일입니다.') } },
  { id: '②머리만', name: 'header-only.stp', bytes: () => enc.encode('ISO-10303-21;'), want: { kind: 'error', text: failText('header-only.stp', '그릴 형상(B-rep·삼각형)을 찾지 못했습니다.') } },
  { id: '⑤UTF-16', name: 'utf16.stp', bytes: utf16, want: { kind: 'error', text: failText('utf16.stp', NOT_STEP) } },
  {
    id: '⑥PNG 머리',
    name: 'image.png',
    bytes: () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    want: { kind: 'error', text: `${I('image.png')}: ${ONLY_STEP} ${NOT_STEP}` },
  },
  { id: '⑥DXF 머리', name: 'drawing.dxf', bytes: () => enc.encode('  0\nSECTION\n  2\nHEADER\n  0\nENDSEC\n  0\nEOF\n'), want: { kind: 'error', text: `${I('drawing.dxf')}: ${ONLY_STEP} ${NOT_STEP}` } },
  { id: '⑥글자 hello', name: 'hello.stp', bytes: () => enc.encode('hello'), want: { kind: 'error', text: failText('hello.stp', NOT_STEP) } },
  {
    id: '⑦STEP 없는 ZIP',
    name: 'parts.zip',
    bytes: () => storedZip('readme.txt', enc.encode('hello')),
    want: { kind: 'error', text: failText('parts.zip', `ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: ${I('readme.txt')}`) },
  },
  {
    // 522차: 들어 있는 파일 아홉 — 전에는 여섯 뒤 「외 3개」라 일곱째부터의 이름은 볼 길이 없었다
    id: '⑦STEP 없는 ZIP(항목 아홉)',
    name: 'docs.zip',
    bytes: () => makeZip(DOCS.map((n) => ({ name: n, data: enc.encode(n), method: 0 }))),
    want: { kind: 'error', text: failText('docs.zip', `ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: ${DOCS.map(I).join(', ')}`) },
  },
  {
    id: '⑦망가진 ZIP',
    name: 'broken.zip',
    bytes: () => new Uint8Array([0x50, 0x4b, 3, 4, ...new Uint8Array(200).fill(0x41)]),
    want: { kind: 'error', text: failText('broken.zip', 'ZIP 끝의 목록(중앙 디렉터리)을 찾지 못했습니다. 파일이 잘렸거나 손상되었을 수 있습니다.') },
  },
  {
    id: '⑨워커 멈춤(메모리)',
    name: CRASH,
    bytes: () => BYTES,
    want: { kind: 'error', text: failText(CRASH, '메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.') },
  },
];
/** 2부: 문서가 열린 채 — 잘리거나 덮이거나 가리킴이 깨진 예제(일부가 열릴 수 있다) */
const PART2: Case[] = [
  { id: '③앞 10%', name: 'cut10.stp', bytes: () => BYTES.slice(0, Math.floor(BYTES.length * 0.1)), want: { kind: 'either', trunc: true } },
  { id: '③앞 50%', name: 'cut50.stp', bytes: () => BYTES.slice(0, Math.floor(BYTES.length * 0.5)), want: { kind: 'either', trunc: true } },
  { id: '③앞 90%', name: 'cut90.stp', bytes: () => BYTES.slice(0, Math.floor(BYTES.length * 0.9)), want: { kind: 'either', trunc: true } },
  { id: '④가운데 1 KB 0바이트', name: 'zeros.stp', bytes: () => overwriteMiddle(false), want: { kind: 'either' } },
  { id: '④가운데 1 KB 임의 바이트', name: 'noise.stp', bytes: () => overwriteMiddle(true), want: { kind: 'either' } },
  { id: '⑤잘못된 UTF-8', name: 'bad-utf8.stp', bytes: badUtf8, want: { kind: 'open' } },
  { id: '⑧번호 겹침', name: 'dup-ids.stp', bytes: duplicated, want: { kind: 'either' } },
  { id: '⑧없는 번호', name: 'dangling.stp', bytes: dangling, want: { kind: 'either' } },
  { id: '⑧자기 고리', name: 'self-loop.stp', bytes: selfLoop, want: { kind: 'either' } },
  { id: '⑧서로 고리', name: 'mutual-loop.stp', bytes: mutualLoop, want: { kind: 'either' } },
];

// ───────────────────────── 실제 앱 ─────────────────────────

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, worker: g.Worker, ro: g.ResizeObserver, mm: g.matchMedia };

/**
 * 308차(307차 main 배포 흔들림 진단): 가짜 워커가 지나간 자리 셈 — 만든 워커 수, 받은 해석 요청, 시계가 울려 해석을 시작한 수, 결과를 보낸 수.
 * 시간 넘김 글(runCase)에 붙여 앱이 어디서 기다렸는지(요청 전·시계 전·해석 중·해석 뒤 화면 쪽) 가른다
 */
const trace = { workers: 0, parseIn: 0, parseStart: 0, parseOut: 0 };

/** 가짜 해석 워커: 워커 본문(parse.worker.ts)과 같은 일 — parseStepFile, 던진 것은 errorText 글로 'error'. CRASH 이름이면 워커가 멈춘 꼴(onerror) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor() {
    trace.workers++;
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (m.type === 'parse') trace.parseIn++;
    setTimeout(() => {
      if (m.type === 'parse') {
        trace.parseStart++;
        if (m.name === CRASH) return void this.onerror?.({ message: 'Uncaught RangeError: Array buffer allocation failed', preventDefault() {} });
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            trace.parseOut++;
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => {
            trace.parseOut++;
            this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } });
          },
        );
      } else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  startEl: HTMLElement;
  busyEl: HTMLElement;
  hostEl: HTMLElement & { inert?: boolean };
}

let root: HTMLElement;
let app: StepApp;
let inner: Inner;
let unlocalize: (() => void) | null = null;
/** 잡히지 않은 예외·약속 거부(창 error·process) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
const consoleError = vi.spyOn(console, 'error');
/** 표(progress.md·README)로 옮길 경우마다의 값 */
const rows: Record<string, unknown>[] = [];
/** 예제가 연 해석 경고 수(2부 — 일부가 열리면 이보다 늘어야 한다) */
let baseWarnings = -1;

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252차와 같음)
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
  g.Worker = FakeWorker;
  // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(jsdomview.ts·252차와 같음 — 브라우저에는 있다)
  g.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
  // main.ts와 같은 차례: 앱 → 번역층 → start
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = new StepApp(root);
  inner = app as unknown as Inner;
  unlocalize = await installLocalization(root);
  await app.start();
});

afterAll(() => {
  console.info(`253차 경우 표: ${JSON.stringify(rows)}`);
  closeMenu();
  closeDialog();
  unlocalize?.();
  root.remove();
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
  consoleError.mockRestore();
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
  Element.prototype.getBoundingClientRect = saved.rect;
  g.Worker = saved.worker;
  g.ResizeObserver = saved.ro;
  g.matchMedia = saved.mm;
});

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252차와 같음) */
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

const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
/** 알림 글(알림 칸의 첫 span — 오류 알림은 앱 글 칸 data-i18n-ui, 경고 알림은 그냥 span) */
const toastText = (t: Element): string => t.querySelector(':scope > span')?.textContent ?? '';
const startError = (): HTMLElement => root.querySelector<HTMLElement>('.start-error')!;
const button = (sel: string, label: string): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>(sel)].find((b) => b.textContent?.includes(label))!;
/** 칸이 보이고 막히지 않았는가(hidden·inert 조상 없음 — jsdom은 inert를 속성으로만 둔다) */
function reachable(el: Element | null): boolean {
  if (!el?.isConnected || el === document.body) return false;
  for (let e: Element | null = el; e; e = e.parentElement) if ((e as HTMLElement).hidden || (e as HTMLElement & { inert?: boolean }).inert) return false;
  return !(el as HTMLButtonElement).disabled;
}

/** 한 경우를 한 번: 열기 → (가)~(라) */
async function runCase(c: Case): Promise<void> {
  process.stderr.write(`253 경우 시작: ${c.id}\n`);
  toasts().replaceChildren();
  const hadDoc = !!app.doc;
  const focusTo = hadDoc ? app.viewer!.canvas : button('.start .start-actions button', '파일 열기');
  focusTo.focus();
  const u0 = uncaught.length;
  const e0 = consoleError.mock.calls.length;
  const t0 = performance.now();
  let ok: boolean | undefined;
  let thrown: unknown;
  let ms = NaN;
  void app.openFile(fileOf(c.name, c.bytes())).then(
    (v) => {
      ok = v;
      ms = performance.now() - t0;
    },
    (e: unknown) => {
      thrown = e;
      ms = performance.now() - t0;
    },
  );
  // (가) 정해진 시간 안에 끝남. 308차(307차 main 배포에서 「⑤잘못된 UTF-8」이 한 번 5초를 넘김 — 다시 돌려 통과, 로그로 까닭을 가리지 못함): 시간 넘김 글에
  // 그때 앱 상태(여는 중 단계·바쁨 카드 글·해석 손님·가짜 워커 셈·문서)와 기다리는 동안 이 확인 사이 가장 긴 틈(gapMs — 수 초면 해석·화면 쪽이 같은 스레드를 막은
  // 동기 멈춤, 짧으면 풀리지 않는 약속)을 붙인다. 상한·다시 시도는 그대로
  let polled = performance.now();
  let gap = 0;
  const stateNow = (): string => {
    const l = app.loading;
    return JSON.stringify({
      ms: Math.round(performance.now() - t0),
      gapMs: Math.round(gap),
      loading: l ? { stage: l.stage, fraction: l.fraction } : null,
      busyCard: inner.busyEl.hidden ? null : inner.busyEl.textContent,
      clientBusy: inner.client.busy,
      worker: trace,
      doc: app.doc?.name ?? null,
    });
  };
  await vi.waitFor(
    () => {
      const now = performance.now();
      gap = Math.max(gap, now - polled);
      polled = now;
      if (ok === undefined && thrown === undefined) throw new Error(`${c.id}: ${LIMIT_MS} ms 안에 끝나지 않음 — 그때 ${stateNow()}`);
    },
    { timeout: LIMIT_MS, interval: 10 },
  );
  await settle();
  const all = [...toasts().children];
  const errors = all.filter((t) => t.classList.contains('error'));
  const warns = all.filter((t) => t.classList.contains('warn'));
  const doc = app.doc;
  rows.push({
    id: c.id,
    ms: Math.round(ms),
    ok,
    alert: errors.map((t) => `${t.getAttribute('role')}: ${toastText(t)}`),
    warn: warns.map((t) => `${t.getAttribute('role')}: ${toastText(t)}`),
    warnings: doc && ok ? (doc.scene.warnings ?? []).length : null,
    uncaught: uncaught.slice(u0),
    consoleError: consoleError.mock.calls.length - e0,
    after: { doc: !!doc, busy: !inner.busyEl.hidden, start: !inner.startEl.hidden, focus: document.activeElement === focusTo },
  });
  // (가)·(나) 끝났고, 던지지 않았고, 잡히지 않은 예외·약속 거부가 없다
  expect([c.id, ms < LIMIT_MS, thrown]).toEqual([c.id, true, undefined]);
  expect([c.id, uncaught.slice(u0)]).toEqual([c.id, []]);
  // (다) 알아볼 글: 오류면 오류 알림(role=alert) 하나 — 문서가 없으면 시작 화면 오류 줄에 같은 글, 일부가 열리면 해석 경고가 늘고 경고 알림(role=status)
  const w = c.want;
  if (w.kind === 'open') expect([c.id, ok, errors.length]).toEqual([c.id, true, 0]);
  else if (w.kind === 'error' || !ok) {
    expect([c.id, ok, errors.length, errors[0]?.getAttribute('role')]).toEqual([c.id, false, 1, 'alert']);
    const text = toastText(errors[0]!);
    if (w.kind === 'error') expect([c.id, text]).toEqual([c.id, w.text]);
    else {
      expect([c.id, text.startsWith(`${I(c.name)}: ${OPEN_FAIL} `)]).toEqual([c.id, true]);
      if (w.trunc) expect([c.id, text.includes(TRUNCATED_WARNING)]).toEqual([c.id, true]);
    }
    if (!doc) expect([c.id, startError().hidden, startError().textContent]).toEqual([c.id, false, text]);
  } else {
    // 일부가 열렸다: 깨진 데를 해석 경고로 세고(예제보다 많음) 경고 알림으로 알린다
    expect([c.id, errors.length, (doc!.scene.warnings ?? []).length > baseWarnings, warns.map((t) => t.getAttribute('role'))]).toEqual([c.id, 0, true, ['status']]);
    if (w.trunc) expect([c.id, toastText(warns[0]!)]).toEqual([c.id, CUT_NOTICE]);
  }
  // (라) 쓸 수 있다: 여는 중 덮개가 닫히고 해석 손님이 기다리는 것이 없고, 초점이 보이는 칸에 남는다
  expect([c.id, app.loading, inner.busyEl.hidden, inner.client.busy]).toEqual([c.id, null, true, false]);
  expect([c.id, document.activeElement === focusTo, reachable(document.activeElement)]).toEqual([c.id, true, true]);
  if (doc) expect([c.id, inner.startEl.hidden, !!inner.hostEl.inert]).toEqual([c.id, true, false]);
  else expect([c.id, inner.startEl.hidden, !!inner.hostEl.inert, reachable(button('.start .start-actions button', '예제 열기'))]).toEqual([c.id, false, true, true]);
  // 오류로 끝나면 앞 상태 그대로(1부는 문서가 없는 채, 2부는 앞 문서가 남음)
  if (!hadDoc && w.kind === 'error') expect([c.id, app.doc]).toEqual([c.id, null]);
  else if (hadDoc && !ok) expect([c.id, app.doc !== null]).toEqual([c.id, true]);
}

/** 「예제 열기」 단추를 눌러 예제가 열리기까지(다시 쓸 수 있음) */
async function openSampleBy(btn: HTMLButtonElement): Promise<void> {
  expect(reachable(btn)).toBe(true);
  const before = app.doc;
  const u0 = uncaught.length;
  toasts().replaceChildren();
  btn.click();
  await vi.waitFor(
    () => {
      if (!app.doc || app.doc === before || app.loading) throw new Error('예제가 아직 열리지 않음');
    },
    { timeout: LIMIT_MS, interval: 10 },
  );
  await settle();
  expect(app.doc!.name).toContain('opencad-sample');
  expect([inner.startEl.hidden, inner.busyEl.hidden, inner.client.busy, [...toasts().querySelectorAll('.toast.error')].length, uncaught.slice(u0)]).toEqual([true, true, false, 0, []]);
}

describe('경우 만들기(메모리 안 — 예제를 바꾼 꼴)', () => {
  it('예제 글은 ASCII이고 DATA 문장을 다시 맞추면 그대로이며, 바꾼 꼴마다 예제와 다르다', () => {
    expect(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(BASE)).toBe(true);
    let got = 0;
    const same = new TextDecoder().decode(
      mapData((s) => {
        got = s.length;
        return s.map(line);
      }),
    );
    expect(same).toBe(BASE);
    const n = BASE.split('\n').filter((l) => /^#\d+=/.test(l)).length;
    expect([got, n > 300]).toEqual([n, true]);
    for (const f of [duplicated, dangling, selfLoop, mutualLoop, badUtf8, () => overwriteMiddle(false), () => overwriteMiddle(true)]) expect(f()).not.toEqual(BYTES);
    expect(indexOfBytes(BYTES, enc.encode("'Aluminium 6061'"))).toBeGreaterThan(0);
  });
});

describe('실제 앱: 망가진·잘린 파일을 열어도 정해진 시간 안에 끝나고, 알아볼 오류·경고 알림을 보이며, 그 뒤에도 쓸 수 있다', () => {
  it.each(PART1)('1부(시작 화면) $id', async (c) => runCase(c), 15_000);

  it('522차 STEP 없는 ZIP(항목 이백 — 오류 글 3,000자 남짓): 오류 알림·시작 화면 오류 칸이 1,000자에서 자르고 「전체 값 보기」를 누르면 이백 이름을 모두 담은 글 칸', async () => {
    expect(app.doc).toBeNull();
    toasts().replaceChildren();
    const why = `ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: ${MANY.map(I).join(', ')}`;
    const head = `${I('many.zip')}: ${OPEN_FAIL}`;
    void app.openFile(fileOf('many.zip', makeZip(MANY.map((n) => ({ name: n, data: enc.encode(n), method: 0 })))));
    await vi.waitFor(
      () => {
        if (app.loading || !root.querySelector('.toast.error')) throw new Error('오류 알림이 아직 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    // 칸마다: 단추 밖 글(보이는 이름 수·1,000자에서 자르고 「…」), 단추 글, 단추를 누른 뒤 글 칸 값이 오류 글 조각 그대로인지·초점·담은 이름 수
    const audit = (box: HTMLElement) => {
      const copy = box.cloneNode(true) as HTMLElement;
      for (const b of copy.querySelectorAll('button')) b.remove();
      const shown = copy.textContent ?? '';
      const btn = box.querySelector<HTMLButtonElement>('button.full-btn');
      btn?.click();
      const area = box.querySelector<HTMLTextAreaElement>('textarea.full-text');
      return {
        seen: MANY.filter((n) => shown.includes(I(n))).length,
        clipped: shown.startsWith(`${head} ${why.slice(0, 900)}`) && shown.endsWith('…') && shown.length <= head.length + 1 + 1_002,
        button: btn?.textContent ?? null,
        value: area?.value === why,
        focus: !!area && document.activeElement === area,
        all: MANY.filter((n) => area?.value.includes(I(n))).length,
      };
    };
    const errs = [...toasts().children].filter((t) => t.classList.contains('error'));
    expect(errs).toHaveLength(1);
    expect([startError().hidden, startError().textContent!.startsWith(`${head} ZIP 안에`)]).toEqual([false, true]);
    const toast = audit(errs[0]!.querySelector<HTMLElement>(':scope > span')!);
    const start = audit(startError());
    rows.push({ id: '522차 항목 이백', toast, start });
    // 자른 줄에도 이름이 여섯보다 많이 보이고(1,000자 안에서), 「전체 값 보기」가 이백 이름을 모두 담은 글 칸을 연다
    const want = { seen: expect.any(Number), clipped: true, button: `전체 값 보기(${fmtCount(why.length)}자)`, value: true, focus: true, all: MANY.length };
    expect({ toast, start, more: [toast.seen > 6, start.seen > 6] }).toEqual({ toast: want, start: want, more: [true, true] });
  }, 15_000);

  it('1부 뒤: 시작 화면 「예제 열기」로 예제가 열린다(워커가 멈춘 뒤에도 새 워커로)', async () => {
    expect(app.doc).toBeNull();
    await openSampleBy(button('.start .start-actions button', '예제 열기'));
    baseWarnings = (app.doc!.scene.warnings ?? []).length;
  }, 15_000);

  it.each(PART2)('2부(문서가 열린 채) $id', async (c) => runCase(c), 15_000);

  it('2부 뒤: 머리 줄 「예제 열기」로 예제가 다시 열리고, 잡히지 않은 예외·약속 거부는 처음부터 없다', async () => {
    await openSampleBy(button('.title-actions button', '예제 열기'));
    // 522차: 항목 이백 경우 한 줄을 더(runCase 밖)
    expect(rows).toHaveLength(PART1.length + PART2.length + 1);
    expect(uncaught).toEqual([]);
  }, 15_000);
});
