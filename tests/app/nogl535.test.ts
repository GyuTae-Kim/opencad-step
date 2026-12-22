// @vitest-environment jsdom
/**
 * 535차: 3D 보기(WebGL2)를 만들 수 없는 브라우저에서 파일을 열면 끝까지 읽고 해석한 뒤 올리는 단계에서야 「이 브라우저는 WebGL2를 지원하지 않아 3D 보기를 열 수 없습니다」를
 * 알렸다 — 큰 파일은 그동안 읽기·해석(시간·메모리)을 헛되이 기다렸고, 다시 열어도 같았다. 이제 첫 문서를 여는 동안 코어 조각을 받으면 3D 보기도 그때 만들어 보고,
 * 만들지 못하면 받기를 끊고(주소) 해석을 그만둬(워커) 그 까닭을 바로 알린다(고른 파일은 읽기를 마친 뒤 해석하지 않음). 알림 글·열기 기록은 전에 끝에서 알리던 그대로
 * (464차 올리기 단계 글 · 'parse_error'). 받지 못한 코어 조각(ChunkGone)·올리는 단계에 든 뒤의 실패는 전처럼 끝의 ensureViewer가 알린다.
 * (IFC 11·12차 「3D 보기가 없어 … 쓸 수 없습니다」 꼴을 STEP에서 센 것: STEP은 3D 보기 없이 문서를 열지 않아 도구 막대가 꺼진 채라 명령이 눌리지 않음 — 결함 아님.
 *  대신 알림이 해석 뒤에야 오는 것을 고침)
 * - 1부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어, 해석은 가짜 Worker가 같은 해석 함수로 — buttons298 꼴). WebGL2 문맥을 주지 않는 캔버스로
 *   예제(해석을 붙잡음)·고른 파일(읽기를 붙잡음)을 열고, 대조로 WebGL2가 있으면 여는 동안 3D 보기를 만들고 그대로 열리는지 본다.
 * - 2부 load를 가짜 this로(showmem464 꼴): 주소 받기 끊김(AbortError)·해석 그만둠(ParseCancelled)이 그 까닭 알림으로, 메모리 꼴은 464차 글, 대조로 받지 못한 코어 조각·
 *   차례 바뀜은 전과 같음.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(buttons298과 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor 상한, 마이크로태스크만 비우는 고리.
 * 18·19번: 이 파일이 건 가짜(Worker·캔버스·관찰자·matchMedia)와 듣개는 파일 끝에 되돌리고, 붙잡아 둔 해석은 버린다. 15번: 숨은 방향 글자는 String.fromCharCode로만.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { ParseCancelled } from '../../src/app/client';
import { closeDialog } from '../../src/app/dialog';
import { ChunkGone } from '../../src/app/dom';
import { SAMPLE_NAME } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepBytes } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

/** 코어(viewer.ts)가 WebGL2 문맥을 얻지 못할 때 던지는 글 — 앱은 열기 오류 알림의 둘째 조각으로 그대로(friendlyError) */
const WEBGL2 = '이 브라우저는 WebGL2를 지원하지 않아 3D 보기를 열 수 없습니다';
/** 267·464차: 단계를 가리지 않는 메모리 글(protocol.ts failReason) */
const MEMORY_ANY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';
/** 받지 못한 3D 보기 조각(app.ts ensureViewer) */
const GONE = '3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.';
/** 파일 이름 방향 가둠(ftext.ts isolateText) */
const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
const opened = (name: string): string => `${I(name)}: 파일을 열지 못했습니다.`;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

// ───────────────────────── 1부: 실제 앱 ─────────────────────────

/** 붙잡은 해석(풀면 해석해 답한다)·워커에 보낸 해석 수·끝낸 워커 수·답한 해석 수 */
const W = { hold: false, held: [] as (() => void)[], parses: 0, terminated: 0, done: 0 };
/** 캔버스가 WebGL2 문맥을 주지 않음(GPU 막힘·꺼진 하드웨어 가속 꼴) */
let noGl = false;

/** 해석 워커 대신(화면 쪽 — 같은 해석 함수). hold면 해석을 붙잡아 둔다 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  private dead = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (m.type === 'parse') W.parses++;
    const go = (): void => {
      if (this.dead) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (this.dead) return;
            W.done++;
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    };
    if (m.type === 'parse' && W.hold) W.held.push(go);
    else setTimeout(go, 0);
  }
  terminate(): void {
    if (!this.dead) W.terminated++;
    this.dead = true;
  }
}

/** matchMedia 흉내: 넓은 화면·마우스(바뀜 없음) */
function fakeMatchMedia(q: string): unknown {
  return { matches: false, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => true };
}

/** 고른 파일(jsdom File에는 arrayBuffer가 없다 — twoways511 꼴). gate를 주면 읽기를 그 약속까지 붙잡는다 */
const fileOf = (name: string, bytes: Uint8Array, gate?: Promise<void>): File =>
  ({
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      await gate;
      return bytes.slice().buffer;
    },
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  }) as unknown as File;

/** 잡히지 않은 약속 거부·예외(process·창) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

describe('535차 1부 실제 앱: WebGL2가 없으면 끝까지 읽고 해석하기 전에 알린다', () => {
  let root: HTMLElement | null = null;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { href: location.href, lang: document.documentElement.lang, worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(buttons298과 같은 목록)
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
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = fakeMatchMedia;
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2' || noGl) return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 18번: 붙잡아 둔 해석은 풀지 않고 버린다(끝낸 워커라 풀어도 답하지 않음)
    W.held.length = 0;
    W.hold = false;
    noGl = false;
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, buttons298 꼴) */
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
  /** 새 앱(뷰어 없음) → 번역층 → start(main.ts 차례) */
  async function fresh(): Promise<void> {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }
  /** 붙잡은 해석을 모두 푼다 */
  const release = (): void => {
    W.hold = false;
    for (const go of W.held.splice(0)) go();
  };
  /**
   * 지금 상태: 여는 중 덮개 · 오류 글(조각을 이은 것 — 앞 열기의 것은 다 열 때까지 남음) · 도는 해석(워커에 보냈고 답하지도 끝내지도 않은 것 — 코어 조각과 읽기 중
   * 무엇이 먼저 끝나느냐에 따라 보내기 전에 그만두거나 보낸 뒤 워커째 끝내므로 셋을 뺀 수) · 답한 해석 수 · 뷰어가 있는지
   */
  const state = (): unknown[] => {
    const s = app.snapshot();
    return [s.loading, s.error, W.parses - W.terminated - W.done, W.done, !!app.viewer];
  };
  const reset = (): void => void Object.assign(W, { hold: true, parses: 0, terminated: 0, done: 0 });

  it('예제(해석을 붙잡음) · 고른 파일(읽기를 붙잡음): 해석이 끝나기 전에 알리고 해석을 그만둠 — 대조: WebGL2가 있으면 여는 동안 3D 보기를 만들고 그대로 열림', async () => {
    const rows: [string, unknown][] = [];
    noGl = true;
    await fresh();
    // ① 예제: 해석을 붙잡은 채 — 코어를 받으면 3D 보기를 만들어 보고 못 만들면 해석(워커)을 그만두고 알림
    reset();
    const sample = app.openSample();
    await settle();
    rows.push(['예제: 해석을 붙잡은 동안 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', state()]);
    release();
    rows.push(['예제: 열기 결과', await sample]);
    await settle();
    // ② 고른 파일: 읽기를 붙잡은 채(끊지 못하는 읽기) — 읽기를 마친 뒤 해석을 시작하지 않고 알림
    reset();
    let readDone!: () => void;
    const gate = new Promise<void>((r) => (readDone = r));
    const file = app.openFile(fileOf('b535.stp', sampleStepBytes(), gate), false);
    await settle();
    rows.push(['고른 파일: 읽기를 붙잡은 동안', state()]);
    readDone();
    await settle();
    rows.push(['고른 파일: 읽기를 마친 뒤(해석을 붙잡은 채)', state()]);
    // 고치기 전 꼴이면 해석을 붙잡은 채 기다린다 — 풀어서 끝까지
    release();
    rows.push(['고른 파일: 열기 결과', await file]);
    await settle();
    // ③ 대조: WebGL2가 있으면 여는 동안(해석을 붙잡은 채) 3D 보기를 만들고, 풀면 그대로 열린다
    noGl = false;
    await fresh();
    reset();
    const ok = app.openSample();
    await settle();
    rows.push(['대조(WebGL2 있음): 해석을 붙잡은 동안 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', state()]);
    release();
    rows.push(['대조: 열기 결과', await ok]);
    await settle();
    rows.push(['대조: 끝 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', state()]);
    expect([rows, uncaught]).toEqual([
      [
        ['예제: 해석을 붙잡은 동안 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', [false, `${opened(SAMPLE_NAME)} ${WEBGL2}`, 0, 0, false]],
        ['예제: 열기 결과', false],
        // 끊지 못하는 읽기(고른 파일)는 읽기를 마칠 때까지 기다린다(오류 칸은 앞 열기의 것) — 고치기 전과 같음
        ['고른 파일: 읽기를 붙잡은 동안', [true, `${opened(SAMPLE_NAME)} ${WEBGL2}`, 0, 0, false]],
        ['고른 파일: 읽기를 마친 뒤(해석을 붙잡은 채)', [false, `${opened('b535.stp')} ${WEBGL2}`, 0, 0, false]],
        ['고른 파일: 열기 결과', false],
        ['대조(WebGL2 있음): 해석을 붙잡은 동안 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', [true, null, 1, 0, true]],
        ['대조: 열기 결과', true],
        ['대조: 끝 [여는 중, 오류, 도는 해석, 답한 해석, 뷰어]', [false, null, 0, 1, true]],
      ],
      [],
    ]);
  }, 60_000);

  /**
   * 537차(535차가 남긴 판단 거리 — 셈만, 고치지 않음): 예제를 연 뒤 둘째 파일의 해석을 붙잡은 채 도구 막대 측정 단추를 누르면 단추 눌림 · 측정 상태 · 상태 막대 ·
   * 패널 아래 띠(띠가 숨은 동안 알림 칸)가 모두 측정 중이고 측정 띠만 숨는다 — 띠는 3D 보기 위(z 4)라 여는 중 덮개(z 5)가 덮는 자리이고, 면 고르기 · 여러 개 고르기 ·
   * 고른 부품 카드 띠도 여는 동안 숨는 같은 규칙(refreshBar). 다 열면 · 「취소」하면 · 실패하면 띠가 보이고 단추 · 상태 막대와 맞는다(여는 동안 끈 측정은 다 연 뒤에도 꺼짐)
   */
  it('537차 둘째 파일을 여는 동안 켜고 끈 측정: 단추 · 상태 막대 · 패널 아래 띠는 늘 같고, 측정 띠는 여는 동안만 숨었다가 다 열기 · 취소 · 실패 뒤 보인다', async () => {
    noGl = false;
    await fresh();
    Object.assign(W, { hold: false });
    expect(await app.openSample()).toBe(true);
    await settle();
    const q = <T extends HTMLElement>(sel: string): T => root!.querySelector<T>(sel)!;
    /** [여는 중, 측정(종류), 측정 단추 눌림, 상태 막대 고른 것 칸, 패널 아래 띠가 측정 안내, 측정 띠(보이면 글)] */
    const bar = (): unknown[] => {
      const s = app.snapshot();
      const b = q<HTMLElement>('.measure-bar');
      return [
        s.loading,
        s.measuring ? s.measureKind : '-',
        q('.toolbar button[data-tool="measure"]').getAttribute('aria-pressed'),
        q('.status-sel').textContent,
        /측정/.test(q('.panel-foot').textContent ?? ''),
        b.hidden ? '숨음' : q('.mb-text').textContent,
      ];
    };
    const press = async (): Promise<void> => {
      q<HTMLButtonElement>('.toolbar button[data-tool="measure"]').click();
      await settle();
    };
    const rows: [string, unknown][] = [];
    /** 측정 종류 · 켬을 맞춘 뒤 둘째 파일을 해석을 붙잡은 채 열고 그동안 측정 단추를 눌러 바꾼 다음 end(해석을 풂 · 「취소」)로 끝냄 */
    const during = async (name: string, bytes: Uint8Array, kind: 'points' | 'entities', on: boolean, end: 'release' | 'cancel'): Promise<void> => {
      app.setMeasureKind(kind);
      app.toggleMeasure(on);
      await settle();
      reset();
      const open = app.openFile(fileOf(name, bytes), false);
      await settle();
      await press();
      rows.push([`${name}: 여는 동안 단추`, bar()]);
      if (end === 'cancel') app.cancel();
      else release();
      rows.push([`${name}: 열기 결과`, await open]);
      await settle();
      rows.push([`${name}: 끝`, bar()]);
    };
    const BROKEN = new TextEncoder().encode('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=FOO(;\nENDSEC;\nEND-ISO-10303-21;');
    await during('b537.stp', sampleStepBytes(), 'points', false, 'release');
    await during('c537.stp', sampleStepBytes(), 'points', false, 'cancel');
    await during('d537.stp', sampleStepBytes(), 'points', true, 'release');
    await during('e537.stp', sampleStepBytes(), 'entities', false, 'release');
    await during('broken537.stp', BROKEN, 'points', false, 'release');
    app.toggleMeasure(false);
    W.hold = false;
    const M = '측정: 두 점을 누르십시오';
    const BAR = '측정: 잴 시작점을 누르십시오';
    const ENT = '개체 측정: 면·모서리·꼭짓점을 누르십시오(끝점·중간점에 붙습니다)';
    expect([rows, uncaught]).toEqual([
      [
        ['b537.stp: 여는 동안 단추', [true, 'points', 'true', M, true, '숨음']],
        ['b537.stp: 열기 결과', true],
        ['b537.stp: 끝', [false, 'points', 'true', M, true, BAR]],
        // 「취소」: 앞 문서 그대로 측정 중
        ['c537.stp: 여는 동안 단추', [true, 'points', 'true', M, true, '숨음']],
        ['c537.stp: 열기 결과', false],
        ['c537.stp: 끝', [false, 'points', 'true', M, true, BAR]],
        // 측정 중에 열고 여는 동안 끔: 다 연 뒤에도 꺼짐
        ['d537.stp: 여는 동안 단추', [true, '-', 'false', '', false, '숨음']],
        ['d537.stp: 열기 결과', true],
        ['d537.stp: 끝', [false, '-', 'false', '', false, '숨음']],
        ['e537.stp: 여는 동안 단추', [true, 'entities', 'true', '개체 측정', true, '숨음']],
        ['e537.stp: 열기 결과', true],
        ['e537.stp: 끝', [false, 'entities', 'true', '개체 측정', true, ENT]],
        // 깨진 파일: 열기 오류 뒤 앞 문서 그대로 측정 중
        ['broken537.stp: 여는 동안 단추', [true, 'points', 'true', M, true, '숨음']],
        ['broken537.stp: 열기 결과', false],
        ['broken537.stp: 끝', [false, 'points', 'true', M, true, BAR]],
      ],
      [],
    ]);
  }, 60_000);

  it('544차 열기 실패 알림은 다음 문서를 다 열면 닫힌다 — 여는 동안과 못 연 뒤에는 그대로, 여는 동안 새로 뜬 실패 알림은 남는다', async () => {
    noGl = false;
    await fresh();
    Object.assign(W, { hold: false });
    const errs = (): string[] => [...document.querySelectorAll('.toast.error')].map((t) => /broken\d|새 실패/.exec(t.textContent ?? '')?.[0] ?? '?');
    const BROKEN = new TextEncoder().encode('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=FOO(;\nENDSEC;\nEND-ISO-10303-21;');
    const got: unknown[] = [];
    got.push(await app.openFile(fileOf('broken1.stp', BROKEN), false), errs());
    got.push(await app.openFile(fileOf('broken2.stp', BROKEN), false), errs());
    reset();
    const open = app.openFile(fileOf('good.stp', sampleStepBytes()), false);
    await settle();
    (app as unknown as { showError: (p: string[]) => unknown }).showError(['새 실패']);
    got.push(errs());
    release();
    got.push(await open, errs());
    expect(got).toEqual([false, ['broken1'], false, ['broken1', 'broken2'], ['broken1', 'broken2', '새 실패'], true, ['새 실패']]);
  }, 60_000);
});

// ───────────────────────── 2부: load를 가짜 this로 ─────────────────────────

/** 해석 결과(그릴 형상 있음 — 적분 거리·곡면 정의 없음) */
const RES = { scene: { meshes: [{ id: 'm535', positions: new Float32Array(9) }], lines: [], warnings: [] }, props: null, surfaces: null };
const NAME = 'url535.stp';
type Load = (this: unknown, ...a: unknown[]) => Promise<boolean>;
const LOAD = (StepApp.prototype as unknown as { load: Load }).load;

/** 3D 보기 만들기가 던질 것 · 읽기를 붙잡는지(주소 받기 — 끊으면 AbortError) · 해석을 붙잡는지(그만두면 ParseCancelled) · 만드는 동안 다른 열기(차례 바뀜) */
type Case = { ensure: unknown; holdRead?: boolean; holdParse?: boolean; turn?: boolean };

/**
 * 가짜 this(뷰어 없음 — 첫 문서)로 한 번 열고 [돌려준 값, 오류 알림([조각, 단추 글]), 열기 기록, 일어난 일]. 일어난 일은 차례 없는 셈(코어 조각 받기와 읽기 중
 * 무엇이 먼저 끝나느냐는 정하지 않는다): 3D 보기 만들기 수 · 받기를 끊었는지 · 열기를 시작한 뒤 해석을 그만뒀는지 · 해석이 답했는지
 */
async function run(c: Case): Promise<unknown[]> {
  const errors: [string[], string | null][] = [];
  const kinds: string[] = [];
  const did = { made: 0, cut: false, stopped: false, parsed: false };
  /** 읽기를 시작했는지(load 첫머리의 client.cancel — 앞 열기 그만둠 — 은 세지 않는다) */
  let live = false;
  let readGo: (() => void) | null = null;
  let parseGo: (() => void) | null = null;
  let parseStop: (() => void) | null = null;
  const self = {
    loadSeq: 0,
    abort: null as AbortController | null,
    client: {
      cancel: () => {
        if (live) did.stopped = true;
        (parseStop as (() => void) | null)?.();
      },
      dispose: () => undefined,
      parse: () => {
        const done = (): typeof RES => ((did.parsed = true), RES);
        if (!c.holdParse) return Promise.resolve(done());
        return new Promise((res, rej) => {
          // 한 번만 끝난다(그만둔 해석을 시험 끝에서 풀어도 답하지 않음)
          let over = false;
          parseGo = () => !over && ((over = true), res(done()));
          parseStop = () => !over && ((over = true), rej(new ParseCancelled()));
        });
      },
    },
    setLoading: () => undefined,
    viewer: null,
    display: { quality: 'standard' },
    ensureViewer: async () => {
      did.made++;
      if (c.turn) self.loadSeq++;
      throw c.ensure;
    },
    surfDocs: new Set(),
    showDoc: () => undefined,
    source: null,
    lastError: null,
    errorCloses: [],
    updateAll: () => undefined,
    say: () => undefined,
    startProps: () => undefined,
    ent: { openNotice: () => null },
    toast: () => undefined,
    keepDocQuality: () => undefined,
    showError: (parts: string[], act?: { label: string }) => {
      errors.push([parts, act?.label ?? null]);
      return () => undefined;
    },
    retessellate: async () => undefined,
    fitAddress: () => undefined,
  };
  const read = (signal: AbortSignal): Promise<ArrayBuffer> => {
    live = true;
    if (!c.holdRead) return Promise.resolve(new ArrayBuffer(8));
    return new Promise((res, rej) => {
      readGo = () => res(new ArrayBuffer(8));
      signal.addEventListener('abort', () => {
        did.cut = true;
        rej(new DOMException('aborted', 'AbortError'));
      });
    });
  };
  const attempt = { error: (k: string) => void kinds.push(k), success: () => void kinds.push('success') };
  const p = LOAD.call(self, NAME, read, 'url', attempt, null);
  // 코어 조각을 받은 뒤 3D 보기를 만들어 볼 때까지(고치기 전 꼴은 읽기·해석 뒤에만 — 상한에서 넘어가 붙잡은 것을 푼다)
  await vi
    .waitFor(() => {
      if (!did.made) throw new Error('아직');
    }, { timeout: 3000, interval: 5 })
    .catch(() => undefined);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  (readGo as (() => void) | null)?.();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  (parseGo as (() => void) | null)?.();
  return [await p, errors, kinds, did];
}

const quiet = { error: undefined as unknown };
const CASES: [string, Case, unknown[]][] = [
  [
    '고침: 주소 받기 중 WebGL2 없음 → 받기를 끊고 그 까닭 알림(해석 0)',
    { ensure: new Error(WEBGL2), holdRead: true },
    [false, [[[opened(NAME), WEBGL2], null]], ['parse_error'], { made: 1, cut: true, stopped: true, parsed: false }],
  ],
  [
    '고침: 해석 중 WebGL2 없음 → 해석을 그만두고(또는 해석 전에) 그 까닭 알림',
    { ensure: new Error(WEBGL2), holdParse: true },
    [false, [[[opened(NAME), WEBGL2], null]], ['parse_error'], { made: 1, cut: false, stopped: true, parsed: false }],
  ],
  [
    '고침: 3D 보기를 만들다 메모리 꼴 → 끊고 464차 단계를 가리지 않는 글',
    { ensure: new RangeError('Array buffer allocation failed'), holdRead: true },
    [false, [[[opened(NAME), MEMORY_ANY], null]], ['parse_error'], { made: 1, cut: true, stopped: true, parsed: false }],
  ],
  [
    '대조: 받지 못한 코어 조각(ChunkGone) → 끊지 않고 끝까지 읽고 해석한 뒤 받지 못한 조각 알림(새로 고침) 그대로(끝에서 한 번 더 받아 봄)',
    { ensure: new ChunkGone(GONE), holdRead: true },
    [false, [[[opened(NAME), GONE], '새로 고침']], ['parse_error'], { made: 2, cut: false, stopped: false, parsed: true }],
  ],
  [
    '대조: 만드는 동안 다른 열기·취소(차례 바뀜) → 끊지 않고 알림 없음',
    { ensure: new Error(WEBGL2), holdRead: true, turn: true },
    [false, [], [], { made: 1, cut: false, stopped: false, parsed: false }],
  ],
];

describe('535차 2부: 첫 문서를 여는 동안 3D 보기를 만들지 못하면 받기·해석을 그만두고 알림(가짜 this로 load)', () => {
  beforeAll(async () => {
    // ci-guard 5번: load가 기다리지 않고 받는 코어 조각을 먼저
    await import('../../src/app/viewerkit');
    // 받지 못한 조각 알림(loadFailed)은 콘솔에 남긴다 — 시험 출력에 쌓이지 않게
    quiet.error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });
  it.each(CASES)('%s', async (_name, c, want) => {
    expect(await run(c)).toEqual(want);
  });
});
