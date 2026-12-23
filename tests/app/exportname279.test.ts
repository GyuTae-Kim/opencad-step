// @vitest-environment jsdom
/**
 * 279차(재발 막기): 내보내는 파일 이름 견딤 — 앱은 문서 이름(고른·끌어다 놓은 파일, 넣은 쪽·연결 프로그램이 넘긴 파일, ?open= 주소 끝 마디 — 사용자가 고를 수
 * 없는 글)에서 그림 저장·STL/OBJ·CSV·분해 손질 파일 이름을 만들어 `<a download>`나 공유 시트(Web Share — new File 이름·title)로 건넨다. 리드가 적어 둔 기준:
 * (가) 운영 체제가 못 쓰는 글자·이름(Windows 금지 글자 < > : " / \ | ? *·제어 글자·끝 점·끝 빈칸·예약 이름 CON·PRN·AUX·NUL·COM1~9·LPT1~9 — 확장자가 붙어도),
 * (나) UTF-8 255바이트 넘음·꼬리(-selection·@2x)·확장자 잘림, (다) 방향 바꿈 글자로 보이는 확장자 속이기, (라) 비거나 점뿐인 이름(숨은 파일·빈 줄기)이면 어김.
 * - 1부 순수 함수 safeFileName(줄기, 꼴 — filename.ts, 첫 화면 JS 밖의 늦은 조각): 바꿀 글자는 _로, 앞뒤 점·빈칸 지움, 예약 이름은 앞에 _, 비면 model(주소 열기 기본 이름 model.stp의 줄기),
 *   255바이트에서 꼴 몫을 뺀 만큼 글자 묶음(서로게이트 쌍·결합 문자·풀어 쓴 한글·ZWJ 그림 글자) 경계로. 이름을 만드는 자리(deliver·copyText에 넘기는 줄)가
 *   모두 이 함수를 거치는지(소스 글 — 새 내보내기 자리가 줄기를 그냥 이으면 실패).
 * - 2부 실제 앱(StepApp — jsdom, export257 꼴: 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로): 나쁜 이름 넷으로 예제 바이트를 열어 그림 저장
 *   (PNG·큰 PNG)·STL·CSV 둘(클립보드 없음 → 파일)·분해 손질 파일을 내보내고 `<a download>` 이름과 손가락 기기 공유 시트 이름을 본다. 어긴 이름 목록 전체를 메시지로.
 * - 방향 바꿈 글자는 날 글자로 쓰지 않는다(ci-guard 15번 — String.fromCharCode). 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(278차와 같은 목록).
 *   13번: 기다림은 마감 안 DOM 조용함. 18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { ExplodeAxis } from '../../src/app/explode';
import { safeFileName } from '../../src/app/filename';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

/** 글자 번호로 글(방향 바꿈·제어·서로게이트 글자를 소스에 날 글자로 쓰지 않게 — 15번) */
const ch = (...c: number[]): string => String.fromCharCode(...c);
const bytes = (s: string): number => new TextEncoder().encode(s).length;
/** 글자 묶음(사용자에게 한 글자로 보이는 단위) */
const graphemes = (s: string): string[] => Array.from(new Intl.Segmenter().segment(s), (x) => x.segment);
const BIDI = new RegExp(`[${ch(0x61c, 0x200e, 0x200f)}${ch(0x202a)}-${ch(0x202e)}${ch(0x2066)}-${ch(0x2069)}]`);
const RESERVED = new RegExp(`^(con|prn|aux|nul|(com|lpt)[0-9${ch(0xb9, 0xb2, 0xb3)}]) *(\\.|$)`, 'i');

/** 이름의 어김((가)~(라)) — tail은 앱이 붙인 꼴(꼬리·확장자) */
function faults(name: string, tail: string): string[] {
  const f: string[] = [];
  if (/[<>:"/\\|?*]/.test(name)) f.push('(가) 금지 글자');
  if (/\p{Cc}/u.test(name)) f.push('(가) 제어 글자');
  if (/\p{Cs}/u.test(name)) f.push('(가) 짝 없는 서로게이트');
  if (/[. ]$/.test(name)) f.push('(가) 끝 점·빈칸');
  if (RESERVED.test(name)) f.push('(가) 예약 이름');
  if (bytes(name) > 255) f.push(`(나) ${bytes(name)}바이트`);
  if (!name.endsWith(tail)) f.push('(나) 꼴 잘림');
  if (BIDI.test(name)) f.push('(다) 방향 바꿈 글자');
  if (/^[\s.]/.test(name) || name === tail) f.push('(라) 숨은 파일·빈 줄기');
  return f;
}
/** 메시지용 이름(긴 것은 앞뒤만, 보이지 않는 서식 글자는 \u 꼴 — 시험 기록이 방향 바꿈 글자로 뒤집히지 않게) */
const show = (s: string): string =>
  JSON.stringify(s.length > 40 ? `${s.slice(0, 20)}…(${s.length}자)…${s.slice(-16)}` : s).replace(/\p{Cf}/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), intervals: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  g.setInterval = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setInterval(() => {
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.intervals.add(id);
    return id;
  };
  g.clearInterval = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.intervals.delete(id);
    real.clearInterval(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  for (const id of clocks.timeouts) real.clearTimeout(id);
  for (const id of clocks.intervals) real.clearInterval(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.intervals.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 1부: 순수 함수·소스 글 ─────────────────────────

describe('279차 1부: safeFileName(줄기, 꼴)', () => {
  const R = ch(0x202e);
  /** [줄기, 꼴, 바라는 이름] */
  const CASES: [stem: string, tail: string, want: string][] = [
    ['a<b>c:d"e/f\\g|h?i*j', '.png', 'a_b_c_d_e_f_g_h_i_j.png'],
    [`x${ch(0)}y${ch(0x1f)}z${ch(0x7f)}w${ch(0x9f)}v`, '-measure.csv', 'x_y_z_w_v-measure.csv'],
    [`report${R}gnp.exe`, '.png', 'report_gnp.exe.png'],
    [`a${ch(0x200e)}b${ch(0x200f)}c${ch(0x202a)}d${ch(0x202b)}e${ch(0x202c)}f${ch(0x202d)}g${ch(0x2066)}h${ch(0x2067)}i${ch(0x2068)}j${ch(0x2069)}k${ch(0x61c)}l`, '.stl', 'a_b_c_d_e_f_g_h_i_j_k_l.stl'],
    [`a${ch(0xd800)}b${ch(0xdc00)}c`, '.png', 'a_b_c.png'],
    [`smile${ch(0xd83d, 0xde00)}`, '.png', `smile${ch(0xd83d, 0xde00)}.png`],
    ['CON', '.png', '_CON.png'],
    ['con', '-selection.stl', 'con-selection.stl'],
    ['Aux', '@2x.png', 'Aux@2x.png'],
    ['nul.tar', '.png', '_nul.tar.png'],
    ['PRN ', '.obj', '_PRN.obj'],
    ['prn .v2', '.png', '_prn .v2.png'],
    ['COM1', '.stl', '_COM1.stl'],
    [`lpt${ch(0xb3)}`, '.png', `_lpt${ch(0xb3)}.png`],
    ['LPT9', '-explode.json', 'LPT9-explode.json'],
    ['COM10', '.png', 'COM10.png'],
    ['console', '.png', 'console.png'],
    ['.step', '.png', 'step.png'],
    ['.hidden.', '@2x-transparent.png', 'hidden@2x-transparent.png'],
    ['...', '.png', 'model.png'],
    ['', '-pmi.csv', 'model-pmi.csv'],
    ['   ', '.png', 'model.png'],
    ['name. . ', '.png', 'name.png'],
    ['?', '.png', '_.png'],
    ['part.v2', '.png', 'part.v2.png'],
    ['부품 이름', '.png', '부품 이름.png'],
  ];

  it('금지 글자·제어 글자·방향 바꿈 글자·짝 없는 서로게이트는 _로, 앞뒤 점·빈칸은 지우고, 예약 이름은 앞에 _, 비거나 점뿐이면 model', () => {
    const bad = CASES.flatMap(([s, t, want]) => {
      const got = safeFileName(s, t);
      const f = faults(got, t);
      return got === want && !f.length ? [] : [`${show(s)} + ${t} → ${show(got)}(바람 ${show(want)}) ${f.join('·')}`];
    });
    expect(bad).toEqual([]);
  });

  const fam = ch(0xd83d, 0xdc68, 0x200d, 0xd83d, 0xdc69, 0x200d, 0xd83d, 0xdc67);
  /** [이름, 줄기, 꼴, 남길 글자 묶음 수(손셈 — 255 − 꼴 바이트를 넘지 않는 가장 많은 수)] */
  const LONG: [label: string, stem: string, tail: string, keep: number][] = [
    ['한글 100자(3바이트) + .png', '가'.repeat(100), '.png', 83],
    ['한글 100자 + -selection.stl', '가'.repeat(100), '-selection.stl', 80],
    ['한글 100자 + @2x-transparent.png', '가'.repeat(100), '@2x-transparent.png', 78],
    ['한글 84자(252바이트) + .png = 256', '가'.repeat(84), '.png', 83],
    ['한글 83자 + ab + .png = 255(그대로)', `${'가'.repeat(83)}ab`, '.png', 85],
    ['ASCII 300자', 'a'.repeat(300), '.png', 251],
    ['그림 글자(서로게이트 쌍 — 4바이트) 70개', ch(0xd83d, 0xde00).repeat(70), '.png', 62],
    ['결합 문자 e + U+0301(3바이트) 100개', `e${ch(0x301)}`.repeat(100), '.png', 83],
    ['풀어 쓴 한글(NFD 각 — 9바이트) 30자', ch(0x1100, 0x1161, 0x11a8).repeat(30), '.png', 27],
    ['ZWJ 가족 그림 글자(18바이트) 20개', fam.repeat(20), '.png', 13],
    ['10만 자', 'L'.repeat(100_000), '-explode.json', 242],
  ];

  it('UTF-8 255바이트: 꼴(확장자·꼬리)은 그대로, 줄기만 글자 묶음 경계(서로게이트 쌍·결합 문자·풀어 쓴 한글·ZWJ)에서 줄인다', () => {
    const bad = LONG.flatMap(([label, stem, tail, keep]) => {
      const got = safeFileName(stem, tail);
      const g = graphemes(stem);
      const want = g.slice(0, keep).join('') + tail;
      const most = keep >= g.length || bytes(g.slice(0, keep + 1).join('') + tail) > 255;
      const f = faults(got, tail);
      return got === want && most && !f.length ? [] : [`${label}: ${show(got)} ${bytes(got)}바이트(바람 ${bytes(want)}바이트·가장 많음 ${most}) ${f.join('·')}`];
    });
    // 예약 이름 + 긴 줄기: 앞에 붙인 _ 몫까지 255바이트 안
    const reserved = safeFileName(`con.${'x'.repeat(300)}`, '.png');
    if (reserved !== `_con.${'x'.repeat(246)}.png`) bad.push(`예약 이름 + 긴 줄기: ${show(reserved)} ${bytes(reserved)}바이트`);
    expect(bad).toEqual([]);
  });

  it('이름을 만드는 자리(deliver·copyText에 넘기는 이름)는 모두 safeFileName을 거친다 — 꼴을 붙이는 함수(imageFileName·tweakFileName)도', () => {
    const sites: string[] = [];
    const bad: string[] = [];
    for (const f of tsFiles('src')) {
      read(f)
        .split('\n')
        .forEach((l, i) => {
          // 부르는 줄만(정의·분해 손질 도구에 넘기는 `deliver: (b, name) =>`·copyText 안에서 받은 이름을 그대로 건네는 줄은 뺀다)
          if (!/\b(this|host)\.(deliver|copyText)\(/.test(l) || /deliver: \(/.test(l) || /new Blob\(\[text\]/.test(l)) return;
          sites.push(`${f}:${i + 1}`);
          if (!/\b(safeFileName|imageFileName|tweakFileName|shareHtmlName)\(/.test(l)) bad.push(`${f}:${i + 1} ${l.trim()}`);
        });
    }
    expect(bad).toEqual([]);
    // 그림 저장 둘·STL/OBJ·CSV 둘·분해 손질 — 새 자리가 생기면 이 표와 README 279차 표를 함께
    // 공유용 HTML로 저장(sharehtml): 공유 모듈의 shareHtmlName(원본 이름 + .html — 경로·금지 글자를 빼는 공용 규칙)을 거친 이름 하나 더(6 → 7)
    // 553차: 부품표 CSV(-parts.csv) 하나 더(7 → 8)
    // 560차: 단면 성질 복사가 막혔을 때의 파일(-section.txt) 하나 더(8 → 9)
    expect(sites.length).toBe(9);
    expect([
      /export function imageFileName\(stem: string, o: \{ scale: number; transparent: boolean \}\): string \{\n\s+return safeFileName\(stem, /.test(read('src/app/filename.ts')),
      /export const tweakFileName = \(stem: string\): string => safeFileName\(stem, '-explode\.json'\);/.test(read('src/app/explodefile.ts')),
    ]).toEqual([true, true]);
    // 첫 화면 JS 밖(apps-firstscreen-allow — 늦은 조각): filename.ts는 뷰어 조각(app.ts는 this.ent로)·내보내기 조각(565차: PDF 표제란의 이름도)·분해 손질 파일만 가져온다
    expect(tsFiles('src').filter((f) => /from '\.\/filename'/.test(read(f)))).toEqual(['src/app/explodefile.ts', 'src/app/export.ts', 'src/app/pdfdlg.ts', 'src/app/viewerkit.ts']);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 278차 꼴: 같은 해석 함수) */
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
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  coarse: { matches: boolean } | null;
  viewer: object | null;
  loadExplode(): Promise<unknown>;
  explodeUi: { plan(d: unknown, mode: string, axis: ExplodeAxis, view: unknown): { units: Map<string, { token?: string; level?: number }> } } | null;
  tweakTool: { of(d: unknown): { replace(axis: ExplodeAxis, e: [string, number[]][]): boolean }; exportFile(): Promise<boolean> } | null;
}

const SAMPLE = new TextEncoder().encode(sampleStepText());
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
/** 앱이 붙이는 꼴 — 아래 내보내기 차례(PNG·큰 PNG 2배 투명·STL 보이는 것·측정 CSV·PMI CSV·분해 손질) */
const TAILS = ['.png', '@2x-transparent.png', '.stl', '-measure.csv', '-pmi.csv', '-explode.json'];
/**
 * 나쁜 문서 이름: Windows 금지 글자·주소 꼴 %2F·%5C·제어 글자·방향 바꿈 글자로 「gnp.exe」를 뒤집어 보이게.
 * 523차: 문서 이름은 파일 이름이라 %를 풀지 않는다(전에는 stemName이 풀어 / \가 됨 — % 는 운영 체제가 받는 글자, STL 변환 쪽 저장 이름과 같다)
 */
const BAD = `bad<1>:"|*%2F%5C${ch(1, 0x7f, 0x200f, 0x2066, 0x202e)}gnp.exe.step`;
/** [이름표, 문서 이름, 꼴 → 바라는 이름] */
const DOCS: [label: string, name: string, want: (tail: string) => string][] = [
  ['금지·제어·방향 글자', BAD, (t) => `bad_1${'_'.repeat(5)}%2F%5C${'_'.repeat(5)}gnp.exe${t}`],
  ['예약 이름', 'COM1.step', (t) => (t === '.png' || t === '.stl' ? `_COM1${t}` : `COM1${t}`)],
  ['한글 84자(252바이트)', `${'가'.repeat(84)}.step`, (t) => '가'.repeat(Math.floor((255 - bytes(t)) / 3)) + t],
  ['점뿐', '...', (t) => `model${t}`],
];

describe('279차 2부 실제 앱: 나쁜 문서 이름에서도 내려받기·공유 파일 이름이 운영 체제가 받는 이름', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const downloads: string[] = [];
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(278차와 같은 목록)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 마우스 기기)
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
    // 내려받기: jsdom 이동 대신 이름만 센다. 임시 주소는 가짜(jsdom에 없다), 클립보드는 없음(보안 문맥이 아님 — CSV는 파일로)
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.hasAttribute('download')) downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    let n = 0;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: () => `blob:fake-${++n}` });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => {} });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
    // jsdom Blob에 없는 arrayBuffer(앱이 파일을 읽는 길 — bfcache274 꼴) — 이 파일 동안만
    if (!saved.arrayBuffer)
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        writable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result as ArrayBuffer);
            fr.onerror = () => reject(fr.error);
            fr.readAsArrayBuffer(this);
          });
        },
      });
    // main.ts와 같은 차례: 앱 → 번역층 → start
    history.replaceState(null, '', '/');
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
    root?.remove();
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
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 278차 꼴) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }

  /** 지금 문서를 여섯 꼴로 내보낸다(TAILS 차례) — 그림은 가짜 뷰어 그림(화면 밖 그리기는 큰 버퍼라), 나머지는 실제 길 */
  async function exportAll(): Promise<string[]> {
    downloads.length = 0;
    const v = inner.viewer!;
    Object.defineProperty(v, 'toBlob', { configurable: true, writable: true, value: () => Promise.resolve(new Blob([PNG], { type: 'image/png' })) });
    try {
      await app.savePng();
      await app.saveImage({ scale: 2, transparent: true, overlays: false });
    } finally {
      Reflect.deleteProperty(v, 'toBlob');
    }
    await app.exportMesh('stl', 'visible');
    const d = app.doc!;
    if (!d.measureLog.length) d.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 });
    await app.copyMeasureCsv();
    await app.copyPmiCsv();
    // 분해 손질 파일(분해 막대 「손질 내보내기」가 부르는 exportFile — 손질 하나를 넣고)
    await inner.loadExplode();
    app.toggleExplode(true);
    await settle();
    try {
      const plan = inner.explodeUi!.plan(d, app.explodeMode, app.explodeAxis, app.explodeView);
      const token = [...plan.units.values()].find((u) => u.token && u.level)?.token;
      expect(!!token && inner.tweakTool!.of(d).replace(app.explodeAxis, [[token!, [1, 2, 3]]])).toBe(true);
      await inner.tweakTool!.exportFile();
    } finally {
      app.toggleExplode(false);
      await settle();
    }
    return [...downloads];
  }

  it('나쁜 이름 넷(금지·제어·방향 글자, 예약 이름, 255바이트 넘는 한글, 점뿐)으로 연 문서의 그림 저장·STL·CSV 둘·분해 손질 파일 이름 — 어긴 이름 0, 꼴은 그대로', async () => {
    const got: [string, string[]][] = [];
    for (const [label, name] of DOCS) {
      // 최근 문서에 남기지 않는 길(넣은 쪽이 넘긴 파일과 같다 — jsdom에는 IndexedDB가 없다). 이름이 문서 이름이 되는 길은 같다
      expect([label, await app.openFile(new File([SAMPLE], name), false)]).toEqual([label, true]);
      await settle();
      got.push([label, await exportAll()]);
    }
    const bad = got.flatMap(([label, names]) =>
      TAILS.flatMap((tail, i) => {
        const n = names[i];
        const f = n === undefined ? ['내려받기 없음'] : faults(n, tail);
        return f.length ? [`${label} ${tail}: ${show(n ?? '')} — ${f.join('·')}`] : [];
      }),
    );
    expect(bad).toEqual([]);
    expect(got).toEqual(DOCS.map(([label, , want]) => [label, TAILS.map(want)]));
  });

  it('손가락 기기 공유 시트(Web Share)에 넘기는 new File 이름·title도 같은 다듬은 이름', async () => {
    expect(await app.openFile(new File([SAMPLE], BAD), false)).toBe(true);
    await settle();
    const nav = navigator as unknown as Record<string, unknown>;
    const coarse = inner.coarse;
    const v = inner.viewer!;
    const shared: string[] = [];
    inner.coarse = { matches: true };
    nav.share = (x: { files: File[]; title: string }): Promise<void> => (shared.push(x.files[0]!.name, x.title), Promise.resolve());
    nav.canShare = (): boolean => true;
    Object.defineProperty(v, 'toBlob', { configurable: true, writable: true, value: () => Promise.resolve(new Blob([PNG], { type: 'image/png' })) });
    try {
      await app.savePng();
    } finally {
      inner.coarse = coarse;
      Reflect.deleteProperty(nav, 'share');
      Reflect.deleteProperty(nav, 'canShare');
      Reflect.deleteProperty(v, 'toBlob');
    }
    expect(shared.flatMap((n) => faults(n, '.png').map((f) => `${show(n)} — ${f}`))).toEqual([]);
    expect(shared).toEqual([DOCS[0]![2]('.png'), DOCS[0]![2]('.png')]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
