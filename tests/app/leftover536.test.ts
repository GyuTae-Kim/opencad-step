// @vitest-environment jsdom
/**
 * 536차(WCAG 3.1.2 — 다른 언어 화면에 남는 한국어 훑기, IFC 15차와 같은 꼴 — 재발 막기): 번역층(src/app/i18n.ts)은 글 마디와 다섯 칸(title·aria-label·aria-description·
 * placeholder·alt)만, 그것도 건너뛰는 칸(SKIP — translate="no"·입력 칸·캔버스 등) 밖에서만 옮긴다. 앱이 만든 한국어가 옮기지 않는 칸(translate="no" 칸, 그 밖의 속성 —
 * data-*·aria-valuetext 등, 입력 값, 내려받기 이름·내용, 클립보드, 캔버스 글, CSV 머리)에 들어가거나, 옮기는 칸이어도 사전 열쇠·틀에 맞지 않으면 다른 언어 화면에 남는다.
 * 이미 있는 감사(i18n-*·filecells209·latecells229·names313·labelname241·plain336)는 칸·상태를 골라 그 칸의 글·이름을 센다 — 이 시험은 상태마다 문서 전체를 센다.
 * - 1부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석·질량 속성 적분·간섭 검사는 가짜 Worker가 같은 함수로): 영어·독일어로 바꿔
 *   상태마다(시작 화면 최근 문서 둘·주소로 열기·표시 설정·키 도움말·앱 설정 메뉴·깨진·빈·다른 형식 파일 오류, 예제 — 패널 다섯 탭·나무 도구·부품마다 속성(물리 속성)·작업 메뉴·
 *   도구 막대 메뉴 모두·두 점 측정(붙잡은 종류 짝 여섯)·개체 측정·면 고르기·면 작업 메뉴·면으로 자르기·PMI 줄·측정 기록과 PMI 표 CSV(클립보드·파일)·보기 링크·X 단면·
 *   분해·격리·간섭 검사·그림 저장 대화 상자·STL·OBJ, 작은 파일 — 패널 다섯 탭·간섭 검사(패널 열림·닫힘)·간섭 쌍·인치 표시) 모든 요소의 모든 속성·입력 값·글 마디와
 *   그 사이 클립보드·내려받기(이름·글 내용)·캔버스 글(2D 문맥 fillText·strokeText)을 모아 한글을 센다. 상태 막대 고른 것 칸의 말풍선은 보이는 글과 같아야 한다.
 * - 2부 STEP STL 변환 쪽(src/convert — 쪽 HTML 정적 틀 + 가짜 변환기, tests/convert/page.test.ts 꼴): 영어·독일어로 파일 다섯(됨·빈 결과·해석기 경고 둘·STEP 여럿 든 ZIP·
 *   STEP이 아닌 파일)을 넣고 내려받기·「모두 ZIP으로 받기」까지 같은 셈.
 * - 셈 밖: 파일 글(예제 STEP의 따옴표 안 글을 모두 풀어 그 글을 지운 뒤 남는 한글만 셈 — 제품·자리·레이어·PMI·속성 이름·값·파일 머리는 옮기지 않는 것이 맞음. 작은 STEP과
 *   변환 쪽 파일은 이름에 한글이 없다), 언어 메뉴의 「한국어」(site-kit — 그 언어 이름), script·style 글.
 * 536차 셈(고치기 전): 남는 자리 1 — 상태 막대 고른 것 칸의 말풍선(59차 — 좁은 막대에서 말줄임된 글을 보이는 title)이 두 점 측정 결과의 붙잡은 종류 짝을
 *   통째 글 하나(「거리 10 mm · 꼭짓점 → 끝점」)로 가져, 번역층이 「 · 」 조각마다 옮기고도 「꼭짓점 → 끝점」 조각은 사전 열쇠·틀에 맞지 않아 그대로 남았다
 *   (영어·독일어 짝 여섯 꼴마다 12글 — 칸의 글 마디는 짝 이름이 마디마다라 옮겨진다. 공용 번역기는 「 · 」·「 | 」·「 — 」·줄바꿈만 가른다). 그 밖 0.
 * 고친 꼴: 번역층의 앱 글 칸(uiTranslate — 상태 막대 고른 것 칸은 211차 data-i18n-ui)이 통째로 옮기고도 한글이 남으면 「 → 」 조각마다 옮겨 다시 잇는다
 *   (한글이 덜 남을 때만 — 공용 번역기의 줄마다 옮기기 꼴). 새 원문·사전 열쇠 0.
 * 537차: 같은 셈을 일본어·중국어 화면에도(상태 언어마다 70 · 변환 쪽 파일 다섯 — 남는 자리 0, 고치지 않음 · 셈만).
 * 539차: 여는 동안 덮개의 단계 원문 data-stage(견줌 값 — 536차 셈은 다 연 뒤라 잡지 않음)가 보이거나 읽히지 않는지(셈만).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를
 * 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { findInterference, volumePair } from '../../src/app/interference';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { overlapVolumes } from '../../src/app/overlap';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { cube, StepText } from '../../src/app/stepText';
import { type MeshWork, mountStlConverter } from '../../src/convert/page';
import { MeshEmpty, type MeshFile, type MeshTarget, outputName } from '../../src/convert/rules';
import { TRUNCATED_WARNING } from '../../src/messages';
import { decodeStepString } from '../../src/part21';
import type { MassPropsJob } from '../../src/scene';
import { fake2d, fakeGL } from './fakeview';

const HANGUL = /[가-힣]/;
/** 셀 화면 언어(537차: 536차의 영어 · 독일어에 일본어 · 중국어 — 고치기 전에도 남은 자리 0, 셈만) */
const LANGS = ['en', 'de', 'ja', 'zh-CN'];

// ───────────────────────── 파일 글 ─────────────────────────

/** STEP 글의 따옴표 안 글을 모두 풀어(Part 21 \X2\ 부호) 한글이 든 것만 — 긴 것부터(긴 이름 안의 짧은 이름보다 먼저 지운다) */
function fileStrings(text: string): string[] {
  const b = new TextEncoder().encode(text);
  const out = new Set<string>();
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== 0x27) continue;
    let j = i + 1;
    for (; j < b.length; j++) {
      if (b[j] !== 0x27) continue;
      if (b[j + 1] === 0x27) j++;
      else break;
    }
    const v = decodeStepString(b, i + 1, j);
    if (HANGUL.test(v)) out.add(v);
    i = j;
  }
  return [...out].sort((a, z) => z.length - a.length);
}

const FILE = fileStrings(sampleStepText());
/** 파일 글을 지운 뒤 한글이 남는가 */
function appKorean(v: string | null | undefined): boolean {
  if (!v || !HANGUL.test(v)) return false;
  let t = v;
  for (const f of FILE) t = t.split(f).join('');
  return HANGUL.test(t);
}

/** 작은 STEP: 이름 없는 제품 둘(겹친 정육면체 — 간섭 쌍 하나)·이름 없는 조립·빈 속성 — 파일 글에 한글 없음 */
function smallStep(): string {
  const w = new StepText();
  const ctx = w.context('mm');
  const p1 = w.product('', [cube(w, 10, [0, 0, 0], '').solid], ctx);
  const p2 = w.product('', [cube(w, 10, [5, 5, 5], '').solid], ctx);
  const a1 = w.ax2([0, 0, 0]);
  const a2 = w.ax2([0, 0, 0]);
  const top = w.product('', [a1, a2], ctx, 'SHAPE_REPRESENTATION');
  w.place(top, p1, a1, '');
  w.place(top, p2, a2, '');
  w.textProperty(p1.pd, '', '', '', ctx);
  return w.toString('cube.stp');
}

// ───────────────────────── 셈 ─────────────────────────

const tagOf = (el: Element): string => `${el.localName}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
/** 건너뛰는 칸(번역층 SKIP 갈래 가운데 이 앱이 쓰는 것 + 키 칩) — 그 안 글 마디의 한글은 「옮기지 않는 칸」으로 가른다 */
const UNTRANSLATED = '[translate="no"], [data-i18n-skip], [data-static-languages], code, pre, kbd, canvas, svg, .anno-layer, .pmi-layer, .doc-name, .file-name';
/** 셈 밖 칸: 언어 메뉴(site-kit — 그 언어 이름 「한국어」), 글이 아닌 칸 */
const OUTSIDE = '.language-control, .language-list, script, style';

interface Tally {
  /** 남은 자리: 언어 | 꼴 | 칸 | 글 */
  hits: string[];
  states: number;
  canvas: number;
  clip: number;
  downloads: string[];
}
const newTally = (): Tally => ({ hits: [], states: 0, canvas: 0, clip: 0, downloads: [] });

/** 모은 바깥 글(클립보드·내려받기·캔버스) — 셀 때마다 비운다 */
const OUT = { canvas: [] as string[], clip: [] as string[], downloads: [] as { name: string; body: Promise<string> }[] };

/** 문서 전체 셈: 모든 요소의 모든 속성·입력 값·글 마디, 그 사이 클립보드·내려받기·캔버스 글 */
async function count(lang: string, state: string, t: Tally): Promise<void> {
  const put = (kind: string, where: string, text: string): void => {
    const line = `${lang} | ${kind} | ${where} | ${text.replace(/\s+/g, ' ').trim().slice(0, 160)}`;
    if (!t.hits.includes(line)) t.hits.push(line);
  };
  t.states++;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest(OUTSIDE)) continue;
    for (const a of el.getAttributeNames()) if (appKorean(el.getAttribute(a))) put(`속성 ${a}`, tagOf(el), el.getAttribute(a)!);
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) && appKorean(el.value)) put('입력 값', tagOf(el), el.value);
  }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement!;
    if (p.closest(OUTSIDE) || !appKorean(n.nodeValue)) continue;
    const skip = p.closest(UNTRANSLATED);
    put(skip ? `옮기지 않는 칸 ${tagOf(skip)}` : '글 마디', tagOf(p), n.nodeValue!);
  }
  t.canvas += OUT.canvas.length;
  for (const s of OUT.canvas.splice(0)) if (appKorean(s)) put('캔버스 글', '2d', s);
  t.clip += OUT.clip.length;
  for (const s of OUT.clip.splice(0)) if (appKorean(s)) put('클립보드', state, s);
  for (const d of OUT.downloads.splice(0)) {
    t.downloads.push(d.name);
    if (appKorean(d.name)) put('내려받기 이름', state, d.name);
    const body = await d.body;
    if (appKorean(body)) put('내려받기 내용', d.name, body);
  }
}

/** 내려받은 Blob의 글(그림·STL·ZIP 바이트는 셈 밖) */
function blobText(b: Blob | undefined): Promise<string> {
  if (!b || !(b instanceof Blob) || /png|stl|octet|zip/.test(b.type)) return Promise.resolve('');
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => res('');
    r.readAsText(b);
  });
}

// ───────────────────────── 가짜 ─────────────────────────

/** 해석·검사 워커 대신: 해석은 같은 해석 함수로(질량 속성 적분 거리를 쥐었다가 'props'에 한 번에), 간섭 검사는 검사 워커와 같은 두 함수로 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly check: boolean;
  props: { id: number; job: MassPropsJob } | null = null;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.check = !!opts?.name?.includes('check');
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions; meshes?: Parameters<typeof findInterference>[0] }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    const later = (f: () => void): void => void setTimeout(f, 0);
    if (this.check)
      return later(() => {
        const result = findInterference(m.meshes!);
        say({ id: m.id, type: 'pairs', result });
        result.volumes = overlapVolumes(m.meshes!, result.pairs);
        say({ id: m.id, type: 'done', result: { ...result, pairs: result.pairs.map(volumePair) } });
      });
    if (m.type === 'parse')
      return later(
        () =>
          void parseStepFile(m.name!, m.bytes!, (fraction, stage) => say({ id: m.id, type: 'progress', fraction, stage }), m.options, (job) => (this.props = { id: m.id, job })).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: errorText(e) }),
          ),
      );
    if (m.type === 'surfaces') return later(() => say({ id: m.id, type: 'surfaces', data: null }));
    if (m.type === 'props')
      later(() => {
        const p = this.props?.id === m.id ? this.props : null;
        const finished = p ? p.job.run(60_000) : true;
        say({ id: m.id, type: 'props', results: p ? p.job.take() : [], done: p?.job.done ?? 0, total: p?.job.total ?? 0, finished, timedOut: p?.job.timedOut ?? 0, ms: 1 });
      });
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 로컬 파일(jsdom File에는 arrayBuffer가 없다 — lowmem267 꼴) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (a?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(a, e).buffer }),
  } as unknown as File;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 한 번 뒤 DOM이 15 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, plain336 꼴 — 상태가 150개 남짓이라 짧게) */
async function settle(): Promise<void> {
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 15 && Date.now() < end) await sleep(5);
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 15) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}
const until = (what: string | (() => string), ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(typeof what === 'string' ? what : what());
    },
    { timeout: 5_000, interval: 10 },
  );

const saved = {
  worker: g.Worker,
  getContext: HTMLCanvasElement.prototype.getContext,
  rect: Element.prototype.getBoundingClientRect,
  ro: g.ResizeObserver,
  mm: g.matchMedia,
  click: HTMLAnchorElement.prototype.click,
  create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
  revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
  clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
};
/** 클립보드: fail이면 거절(복사 뒤 파일 길) */
const clipboard = { fail: false };
const blobs = new Map<string, Blob>();

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어 메뉴가 받는 사전을 먼저(plain336과 같은 목록)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/facesurf');
  // 537차: 일본어 · 중국어도(536차 셈은 영어 · 독일어)
  await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/de.json'), import('../../site/locales/ja.json'), import('../../site/locales/zh-CN.json')]);
  g.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  g.Worker = FakeWorker;
  const gls = new WeakMap<object, unknown>();
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
    if (type === '2d') {
      // 덧그림·뷰 큐브 글을 모은다(그 밖은 fake2d 그대로)
      const c = fake2d() as unknown as Record<string | symbol, unknown>;
      return new Proxy(c, {
        get: (o, k) =>
          k === 'fillText' || k === 'strokeText'
            ? (s: unknown, ...rest: unknown[]) => {
                OUT.canvas.push(String(s));
                return (o[k] as (...a: unknown[]) => unknown)(s, ...rest);
              }
            : o[k],
        set: (o, k, v) => ((o[k] = v), true),
      });
    }
    if (type !== 'webgl2') return null;
    let gl = gls.get(this);
    if (!gl) gls.set(this, (gl = fakeGL(this)));
    return gl;
  };
  Element.prototype.getBoundingClientRect = function (): DOMRect {
    return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
  let n = 0;
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: (b: Blob): string => {
      const u = `blob:fake/${++n}`;
      blobs.set(u, b);
      return u;
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  // 내려받기: jsdom 이동 대신 이름과 글 내용을 모은다
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
    if (this.download) OUT.downloads.push({ name: this.download, body: blobText(blobs.get(this.href)) });
  };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (s: string): Promise<void> => {
        if (clipboard.fail) throw new DOMException('Write permission denied.', 'NotAllowedError');
        OUT.clip.push(s);
      },
    },
  });
}, 30_000);

afterAll(() => {
  closeMenu();
  closeDialog();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  document.documentElement.lang = 'ko';
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
  Element.prototype.getBoundingClientRect = saved.rect;
  g.ResizeObserver = saved.ro;
  g.matchMedia = saved.mm;
  g.Worker = saved.worker;
  HTMLAnchorElement.prototype.click = saved.click;
  const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
  put(URL, 'createObjectURL', saved.create);
  put(URL, 'revokeObjectURL', saved.revoke);
  put(navigator, 'clipboard', saved.clipboard);
});

// ───────────────────────── 1부 실제 앱 ─────────────────────────

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: PanelTab): void };
  themeBtn: HTMLButtonElement;
  recentList: HTMLElement;
  recentCard: HTMLElement;
  recentRow(r: object, now: number, locale: string): HTMLElement;
  onEntityPick(p: object, pointerType: string): void;
  onMeasure(m: object): void;
}

/** 두 점 측정 결과의 붙잡은 종류 짝(snap.ts snapPair — 면 위 점·끝점·중간점·중심·축 잠금·교차점·수직점·나란히·접점) */
const SNAPS: object[] = [
  { snapA: 'vertex', snapB: null },
  { snapA: 'endpoint', snapB: 'midpoint' },
  { snapA: 'center', snapB: 'axis', axisB: 'x', lockedB: true },
  { snapA: 'intersection', snapB: 'perpendicular' },
  { snapA: 'vertex', snapB: 'parallel' },
  { snapA: null, snapB: 'tangent' },
];

describe('536차 1부 실제 앱: 영어·독일어(537차 일본어·중국어) 화면의 상태마다 문서 전체·클립보드·내려받기·캔버스 글에 앱 한국어가 남지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;

  beforeAll(async () => {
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
  }, 30_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
  });

  /** 언어 메뉴로 바꾸고 화면 언어·번역층이 가라앉을 때까지(마감 5초 — latecells229 switchTo 꼴) */
  async function switchTo(code: string): Promise<void> {
    document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
    const end = Date.now() + 5_000;
    while (document.documentElement.lang !== code && Date.now() < end) await settle();
    await settle();
    expect(document.documentElement.lang).toBe(code);
  }

  async function walk(lang: string, t: Tally, tips: string[]): Promise<void> {
    const at = async (state: string): Promise<void> => {
      await settle();
      // 상태 막대 고른 것 칸: 말풍선 = 보이는 글(59차 — 말줄임된 글을 보이는 말풍선)
      const s = root.querySelector<HTMLElement>('.status-sel')!;
      if (s.title !== (s.textContent ?? '')) tips.push(`${lang} ${state}: 말풍선 「${s.title}」 ≠ 글 「${s.textContent}」`);
      await count(lang, state, t);
    };
    // ── 문서 없이 ──
    const now = Date.now();
    inner.recentList.replaceChildren(
      inner.recentRow({ id: 'a.stp:2048', name: 'a.stp', size: 2048, time: now - 60_000 }, now, lang),
      inner.recentRow({ id: 'b.stp:5000000', name: 'b.stp', size: 5_000_000, time: now - 400 * 86_400_000 }, now, lang),
    );
    inner.recentCard.hidden = false;
    await at('시작 화면');
    app.showOpenAddress();
    await at('주소로 열기');
    closeDialog();
    app.showDisplaySettings();
    await at('표시 설정');
    closeDialog();
    app.showKeyHelp();
    await at('키 도움말');
    closeDialog();
    inner.themeBtn.click();
    await at('앱 설정 메뉴');
    closeMenu();
    const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
    for (const [name, text] of [
      ['broken.stp', 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=FOO(;\nENDSEC;\nEND-ISO-10303-21;'],
      ['empty.stp', ''],
      ['x.dwg', 'AC1032'],
    ] as const) {
      expect(await app.openFile(fileOf(name, enc(text)))).toBe(false);
      await at(`열기 오류 ${name}`);
    }
    // ── 예제 ──
    expect(await app.openSample()).toBe(true);
    await at('예제 열림');
    for (const tab of ['tree', 'props', 'layers', 'pmi', 'info'] as PanelTab[]) {
      inner.panel.setTab(tab);
      await at(`패널 ${tab}`);
    }
    inner.panel.setTab('tree');
    await settle();
    for (const b of [...root.querySelectorAll<HTMLButtonElement>('.tree-tools button')]) {
      b.click();
      await at('나무 도구');
      closeMenu();
    }
    // 모두 펼치기(나무 도구 첫 단추 — panel.ts)
    root.querySelector<HTMLButtonElement>('.tree-tools button')!.click();
    await settle();
    // 모두 펼친 나무의 줄마다 속성 탭(부품 속성·물리 속성)
    const keys = [...root.querySelectorAll<HTMLElement>('.tree-row')].map((r) => r.dataset.key!);
    expect(keys.length).toBeGreaterThan(5);
    for (const key of keys) {
      app.selectKey(key);
      inner.panel.setTab('props');
      await at(`속성 ${key}`);
    }
    inner.panel.setTab('tree');
    await settle();
    root.querySelector<HTMLElement>('.tree-row')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    await at('작업 메뉴');
    closeMenu();
    for (const b of [...root.querySelectorAll<HTMLButtonElement>('.toolbar button[aria-haspopup]')].filter((x) => !x.disabled)) {
      b.click();
      await at(`도구 막대 메뉴 ${b.dataset.tool}`);
      closeMenu();
    }
    // 두 점 측정(결과는 코어 측정 알림 그대로 — 붙잡은 종류 짝마다)
    app.toggleMeasure(true);
    await at('두 점 측정');
    for (const [i, snap] of SNAPS.entries()) {
      inner.onMeasure({ a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0, ...snap });
      await at(`두 점 측정 결과 ${i}`);
    }
    // 개체 측정(면 둘 — 최소 거리)
    app.setMeasureKind('entities');
    await at('개체 측정');
    const meshes = app.doc!.scene.meshes;
    inner.onEntityPick({ kind: 'mesh', id: meshes[0]!.id, index: 0, point: [0, 0, 0] }, 'mouse');
    await at('개체 측정 하나');
    inner.onEntityPick({ kind: 'mesh', id: meshes[1]!.id, index: 0, point: [1, 1, 1] }, 'mouse');
    await until('개체 측정 결과', () => !!app.doc?.ent.result);
    await at('개체 측정 둘');
    app.setMeasureKind('points');
    app.toggleMeasure(false);
    // 면 고르기 → 면 작업 메뉴 → 면으로 자르기
    app.toggleFaceMode(true);
    app.onPick({ kind: 'mesh', id: meshes[0]!.id, index: 0, point: [0, 0, 0] } as never);
    expect(app.doc!.face).toBeTruthy();
    await at('면 고름');
    app.openContextMenu(20, 20);
    await at('면 작업 메뉴');
    closeMenu();
    app.sectionByFace();
    await at('면으로 자르기');
    app.setSectionAxis(null);
    app.toggleFaceMode(false);
    inner.panel.setTab('pmi');
    await settle();
    for (const b of [...root.querySelectorAll<HTMLButtonElement>('.pmi-view .link-btn')].slice(0, 3)) {
      b.click();
      await at('PMI 줄');
    }
    // 측정 기록·PMI 표 CSV·보기 링크(클립보드), 클립보드가 막히면 CSV 파일
    await app.copyMeasureCsv();
    await at('측정 기록 CSV 복사');
    await app.copyPmiCsv();
    await at('PMI 표 CSV 복사');
    await app.copyViewLink();
    await at('보기 링크 복사');
    clipboard.fail = true;
    try {
      await app.copyMeasureCsv();
      await at('측정 기록 CSV 파일');
      await app.copyPmiCsv();
      await at('PMI 표 CSV 파일');
    } finally {
      clipboard.fail = false;
    }
    // 단면·분해·격리·간섭 검사
    app.setSectionAxis('x');
    await at('X 단면');
    app.setSectionAxis(null);
    app.toggleExplode(true);
    await until('분해 막대', () => !!root.querySelector('.explode-modes'));
    await at('분해');
    app.toggleExplode(false);
    app.selectKey(keys[1]!);
    app.isolateSelection('hide');
    await at('격리');
    app.unisolate();
    app.runInterference();
    await until('간섭 검사', () => app.doc?.interference?.running === false);
    inner.panel.setTab('tree');
    await at('간섭 검사');
    // 내보내기
    app.showImageDialog();
    await at('그림 저장 대화 상자');
    closeDialog();
    await app.exportMesh('stl', 'visible');
    await at('STL');
    await app.exportMesh('obj', 'visible');
    await at('OBJ');
    // ── 작은 파일(이름 없는 제품 둘 — 겹침) ──
    expect(await app.openFile(fileOf('cube.stp', enc(smallStep())))).toBe(true);
    for (const tab of ['tree', 'props', 'layers', 'pmi', 'info'] as PanelTab[]) {
      inner.panel.setTab(tab);
      await at(`작은 파일 패널 ${tab}`);
    }
    app.runInterference();
    await until('간섭 검사', () => app.doc?.interference?.running === false);
    inner.panel.setTab('tree');
    await at('작은 파일 간섭 검사');
    app.showInterference(app.doc!.interference!.result!.pairs[0]!);
    await at('간섭 쌍');
    app.togglePanel(false);
    await settle();
    app.runInterference();
    await until('간섭 검사', () => app.doc?.interference?.running === false);
    await at('간섭 검사(패널 닫힘)');
    app.togglePanel(true);
    app.setDisplay({ unit: 'in' });
    await at('인치 표시');
    app.setDisplay({ unit: 'file' });
    await settle();
  }

  it('영어·독일어·일본어·중국어: 남은 자리 0, 상태 막대 말풍선 = 보이는 글, 셈이 비지 않음(클립보드·내려받기·캔버스 글을 모음)', async () => {
    const all: Tally[] = [];
    const tips: string[] = [];
    for (const lang of LANGS) {
      await switchTo(lang);
      const t = newTally();
      await walk(lang, t, tips);
      all.push(t);
    }
    const hits = all.flatMap((t) => t.hits);
    expect(hits, hits.join('\n')).toEqual([]);
    expect(tips, tips.join('\n')).toEqual([]);
    for (const t of all) {
      expect(t.states).toBeGreaterThan(60);
      expect(t.clip).toBe(3);
      expect(t.canvas).toBeGreaterThan(20);
      expect(t.downloads).toEqual(['opencad-sample-measure.csv', 'opencad-sample-pmi.csv', 'opencad-sample.stl', 'opencad-sample.obj']);
    }
  }, 120_000);

  it('539차 셈만: 여는 중 덮개의 단계 원문(data-stage — 한국어)은 보이거나 읽히지 않는다 — 보이는 단계 글은 화면 언어, 값을 쓰는 곳은 단계가 바뀌었는지 견주는 app.ts뿐, 스타일시트 attr() 0', async () => {
    const card = root.querySelector<HTMLElement>('.busy-stage')!;
    const seen: Record<string, number> = {};
    const left: string[] = [];
    for (const lang of LANGS) {
      await switchTo(lang);
      /** 단계 원문 → 번역층이 옮긴 뒤 보이는 글(뒤에 만든 관찰자라 번역층 다음에 읽는다) */
      const stages = new Map<string, string>();
      const mo = new MutationObserver(() => {
        if (card.dataset.stage && card.textContent) stages.set(card.dataset.stage, card.textContent);
      });
      mo.observe(card, { attributes: true, childList: true, characterData: true, subtree: true });
      try {
        expect(await app.openSample()).toBe(true);
        await settle();
      } finally {
        mo.disconnect();
      }
      for (const [stage, text] of stages) if (HANGUL.test(text)) left.push(`${lang} ${stage}: ${text}`);
      seen[lang] = [...stages.keys()].filter((x) => HANGUL.test(x)).length;
      // 다 열면 견줌 값도 남지 않는다
      expect(card.hasAttribute('data-stage')).toBe(false);
    }
    expect(left).toEqual([]);
    expect(Object.values(seen).every((n) => n > 1), JSON.stringify(seen)).toBe(true);
    // 접근 이름 · 알림은 글 마디로만(이름표 속성 없음), 스타일시트는 속성 값을 그리지 않는다
    expect(card.getAttributeNames().sort()).toEqual(['class', 'role']);
    const src = (f: string): string => readFileSync(join(__dirname, '../../src/app', f), 'utf8');
    expect(src('styles.css')).not.toMatch(/\battr\(/);
    expect(src('app.ts').split('\n').filter((l) => l.includes('dataset.stage'))).toHaveLength(4);
  }, 60_000);
});

// ───────────────────────── 2부 변환 쪽 ─────────────────────────

const BODY = /<body>([\s\S]*)<\/body>/.exec(readFileSync(join(__dirname, '../../step-stl-converter/index.html'), 'utf8'))![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');
const STEP_HEAD = new TextEncoder().encode('ISO-10303-21;\nHEADER;');
/** 524차 꼴: 삼각화하지 못한 면의 해석기 경고(까닭 목록 — 앱 글) */
const FACES_NOTE = '삼각화하지 못한 면 2개 / 8개 (경계 모서리를 읽지 못함(가리키는 개체가 없거나 값이 잘못됨) 1, 경계 없는 면(정의역이 무한) 1)';
const isolated = (x: string): string => `\u2068${x}\u2069`;
/** 523차 꼴: STEP 여럿 든 ZIP의 알림(이름은 가둠 — 파일 이름에 한글 없음) */
const ZIP_NOTE = `ZIP 안 STEP 파일 3개 가운데 가장 큰 ${isolated('part-1.stp')}을(를) 열었습니다. 나머지: ${isolated('part-2.stp')}, ${isolated('part-3.stp')}`;

/** 가짜 변환기(page.test 꼴): empty… 빈 결과, cut… 해석기 경고 둘, many… ZIP 알림 */
class FakeWork implements MeshWork {
  async make(file: File, _data: ArrayBuffer, t: MeshTarget, progress: (f: number) => void): Promise<MeshFile> {
    progress(0.5);
    if (file.name.startsWith('empty')) throw new MeshEmpty({ geometry: true, reason: '' });
    // 결과 Blob 꼴(page.test blobOf — jsdom Blob에는 arrayBuffer가 없다)
    const blob = { size: 84, type: 'model/stl', arrayBuffer: async () => new Uint8Array(84).buffer } as unknown as Blob;
    return { blob, name: outputName(file.name, t.format), triangles: 1234, meshes: 2, units: 'mm', ...(file.name.startsWith('many') ? { notes: [ZIP_NOTE] } : file.name.startsWith('cut') ? { notes: [TRUNCATED_WARNING, FACES_NOTE] } : {}) };
  }
  cancel(): void {}
  release(): void {}
}

describe('536차 2부 STEP STL 변환 쪽: 영어·독일어(537차 일본어·중국어)로 파일 다섯을 넣고 내려받기·ZIP까지 — 앱 한국어가 남지 않는다', () => {
  it('남은 자리 0(내려받기 이름 셋 + ZIP 하나)', async () => {
    const hits: string[] = [];
    for (const lang of LANGS) {
      history.replaceState(null, '', `/?lang=${lang}`);
      document.body.innerHTML = BODY;
      const root = document.getElementById('app')!;
      const page = mountStlConverter(root, new FakeWork());
      const dispose = await installLocalization(root);
      try {
        await until('화면 언어', () => document.documentElement.lang === lang);
        const t = newTally();
        await settle();
        await count(lang, '처음', t);
        const input = root.querySelector<HTMLInputElement>('#cv-input')!;
        Object.defineProperty(input, 'files', { configurable: true, value: [...['a.stp', 'empty.stp', 'cut.stp', 'many.zip'].map((n) => fileOf(n, STEP_HEAD)), fileOf('x.dwg', new TextEncoder().encode('AC1032'))] });
        input.dispatchEvent(new Event('change'));
        const zip = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('#cv-zip')!;
        await until(() => `다 돎 ${root.querySelector('#cv-status')?.textContent} ${[...root.querySelectorAll('.cv-file')].map((li) => li.textContent).join(' / ')}`, () => !zip().disabled && root.querySelectorAll('.cv-file-action button').length === 3);
        await settle();
        await count(lang, '다 돎', t);
        for (const b of root.querySelectorAll<HTMLButtonElement>('.cv-file-action button')) b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        zip().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await until('ZIP', () => OUT.downloads.some((d) => d.name.endsWith('.zip')));
        await settle();
        await count(lang, '내려받기', t);
        expect(t.downloads).toEqual(['a.stl', 'cut.stl', 'many.stl', 'STEP-STL.zip']);
        hits.push(...t.hits);
      } finally {
        dispose();
        page.dispose();
      }
    }
    expect(hits, hits.join('\n')).toEqual([]);
  }, 60_000);
});

// ───────────────────────── 셈이 헛돌지 않는다 ─────────────────────────

describe('536차: 셈이 헛돌지 않는다', () => {
  it('옮기지 않는 칸·그 밖의 속성·입력 값·캔버스·클립보드·내려받기의 앱 한국어는 잡고, 파일 글·언어 메뉴 이름은 뺀다', async () => {
    document.body.innerHTML = [
      '<div><span translate="no">블록 · 부품 2개</span><span data-x="두 점">a</span><input value="거리"><kbd>왼쪽</kbd></div>',
      '<div aria-valuetext="X = 1 mm" title="받침판-1">받침판</div><div class="language-list"><button>한국어</button></div>',
    ].join('');
    OUT.canvas.push('2 mm', '거리 2 mm');
    OUT.clip.push('No.,종류');
    OUT.downloads.push({ name: '측정.csv', body: Promise.resolve('Type,Name\nSize dimension,폭') });
    const t = newTally();
    await count('xx', '거짓 화면', t);
    expect(t.hits).toEqual([
      'xx | 속성 data-x | span | 두 점',
      'xx | 속성 value | input | 거리',
      'xx | 입력 값 | input | 거리',
      'xx | 옮기지 않는 칸 span | span | 블록 · 부품 2개',
      'xx | 옮기지 않는 칸 kbd | kbd | 왼쪽',
      'xx | 캔버스 글 | 2d | 거리 2 mm',
      'xx | 클립보드 | 거짓 화면 | No.,종류',
      'xx | 내려받기 이름 | 거짓 화면 | 측정.csv',
    ]);
    expect(FILE).toContain('받침판');
    expect(FILE).toContain('폭');
    document.body.replaceChildren();
  });
});
