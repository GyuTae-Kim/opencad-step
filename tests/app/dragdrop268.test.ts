// @vitest-environment jsdom
/**
 * 268차(재발 막기): 파일 끌어 놓기 — 창 어디에나 파일을 끌어 놓아 여는 길(app.ts bindWindow — dragenter·dragover·dragleave·drop, 덮개 dropEl)이
 * 실제 사용에서 끊기거나 엇나갈 때 (가) 끌기가 끝난 뒤 덮개가 남아 앱을 가리지 않고, (나) 파일이 아닌 것(링크·그림·글)을 글 칸 밖에 놓으면 브라우저 기본 동작
 * (놓은 주소로 옮겨 가 연 모형을 잃음 — jsdom은 defaultPrevented로 본다)을 막고 글 칸에 글을 놓는 것은 그대로이며, (다) 폴더·0바이트·안 여는 종류는 이미 있는
 * 열기 실패 알림으로 끝나 앞 문서가 그대로이고, 여는 중·검사 중 놓기는 마지막 것이 이기고, 대화 상자가 옛 문서 값으로 남지 않으며, (라) 덮개가 화면 읽기·키보드를
 * 가두지 않는다(리드가 적어 둔 기준 — README 개발 절 268차 문단·.runtime 표와 같은 id).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로, 간섭 검사 워커는 붙잡음 — reentry259 꼴).
 *   jsdom에는 DragEvent·DataTransfer가 없다 — 앱이 읽는 꼴(types·files·dropEffect)만 가진 dataTransfer를 사건에 붙인다(reentry259 drop 꼴). 칸에 보낸 사건은 거품으로 창에 닿는다.
 * - 고치기 전 실패: K4(Esc 취소에 dragleave가 없음)·K5(포인터 밑 알림이 끄는 사이 빠짐) — 덮개 남음, K9 — 링크를 글 칸 밖에 놓아도 막지 않음,
 *   K13 — 손질 파일 여럿의 「한 번에 파일 하나만」 알림 없음, K22 — 「표시 설정」이 새 문서 뒤에 앞 문서 값으로 남음. 나머지(보통 놓기·손질 파일·여러 파일·폴더·0바이트·
 *   안 여는 종류·글 칸·여는 중·검사 중·덮개 꼴)는 고치기 전에도 통과(근거).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(reentry259와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음).
 * src를 소스 글로 읽는다(styles.css의 덮개 꼴 — ci-guard 12번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { isTextTarget } from '../../src/app/keys';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, friendlyError, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const CSS = readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8');

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 앱 원문(app.ts openFile·bindWindow, explodetool.ts — 코드에서 옮김) */
const ONLY_STEP = 'STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.';
const BAD_TWEAK = '손질 파일을 읽지 못했습니다 — 이 앱에서 내보낸 분해 손질 JSON이 아닙니다.';
const oneOnly = (name: string): string => `한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`;
const FILES = ['Files'];
/** 다른 페이지의 링크를 끌 때의 종류(파일 없음) */
const LINK = ['text/uri-list', 'text/plain', 'text/html'];

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 붙잡아 둔다(응답 없음 — 오래 걸리는 검사, reentry259 꼴) */
class FakeWorker {
  static made: FakeWorker[] = [];
  static parses = 0;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    if (m.type === 'parse') FakeWorker.parses++;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음) */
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
/** 폴더를 놓으면 files에 오는 항목(크기 0·종류 빈 글 — 읽으면 브라우저가 거절) */
const FOLDER_ERR = new DOMException('A requested file or directory could not be found at the time an operation was processed.', 'NotFoundError');
function folderOf(name: string): File {
  return {
    name,
    size: 0,
    type: '',
    lastModified: 0,
    arrayBuffer: () => Promise.reject(FOLDER_ERR),
    slice: () => ({ arrayBuffer: () => Promise.reject(FOLDER_ERR) }),
  } as unknown as File;
}
/** 글을 정해 둔(또는 읽었는지 적는) 손질 파일(JSON) */
function tweakFile(name: string, text: () => Promise<string>): File {
  return { name, size: 64, type: 'application/json', lastModified: 0, text } as unknown as File;
}

interface Transfer {
  types: string[];
  files: File[];
  dropEffect: string;
  effectAllowed: string;
}
/** 끌기 사건(거품·취소 가능, 앱이 읽는 dataTransfer와 relatedTarget만) */
function dragEv(type: string, types: string[], files: File[] = [], dropEffect = 'none', related: EventTarget | null = null): Event & { dataTransfer: Transfer } {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types, files, dropEffect, effectAllowed: 'all' } satisfies Transfer });
  Object.defineProperty(ev, 'relatedTarget', { value: related });
  return ev as Event & { dataTransfer: Transfer };
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  dropEl: HTMLElement;
  startEl: HTMLElement;
  checkWorker: unknown;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('268차 실제 앱: 끌어 놓기가 끊기거나 엇나가도 덮개가 남지 않고, 파일이 아닌 것은 글 칸 밖에 놓이지 않으며, 열기 실패·겹침·대화 상자가 바르다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(reentry259와 같은 목록)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면: 패널이 열린다)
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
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
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, reentry259와 같음) */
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
  /** 조건이 설 때까지(상한) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const count = (text: string): number => toastTexts().filter((t) => t.includes(text)).length;
  const errorToasts = (): number => toasts().querySelectorAll('.toast.error').length;
  const view = (): HTMLElement => root.querySelector<HTMLElement>('.view')!;
  const shown = (): boolean => !inner.dropEl.hidden;
  const titleSample = (): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>('.title-actions button')].find((b) => b.textContent?.includes('예제 열기'))!;
  /** 다 열었음: 문서 있음·여는 중 덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 끌기를 놓기로 끝낸 상태로(빈 놓기 — 앱 drop 길이 d를 0으로) */
  const reset = (): void => void window.dispatchEvent(dragEv('drop', FILES));
  /** 칸에 파일을 끌어 들여와 놓는다(dragenter → dragover → drop) — 각 사건 */
  function dropOn(el: Element, files: File[]): { enter: Event; over: Event & { dataTransfer: Transfer }; drop: Event; shownAfterEnter: boolean; shownAfterDrop: boolean } {
    const enter = dragEv('dragenter', FILES);
    el.dispatchEvent(enter);
    const shownAfterEnter = shown();
    const over = dragEv('dragover', FILES);
    el.dispatchEvent(over);
    const drop = dragEv('drop', FILES, files);
    el.dispatchEvent(drop);
    return { enter, over, drop, shownAfterEnter, shownAfterDrop: shown() };
  }
  /** 파일 하나를 놓아 다 열 때까지 */
  async function openDropped(name: string): Promise<void> {
    dropOn(view(), [fileOf(name, SAMPLE)]);
    await until(`${name}이(가) 아직 열리지 않음`, () => idle() && app.doc?.name === name);
    await settle();
  }
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;

  it('K24·K2 보통(문서 없음): 끌어 들여오면 덮개가 보이고 뷰어를 미리 만들며(알림 없음), 창 밖으로 나가면 덮개가 걷히고 시작 화면 그대로', async () => {
    toasts().replaceChildren();
    const start = inner.startEl;
    const enter = dragEv('dragenter', FILES);
    start.dispatchEvent(enter);
    const during = shown();
    await until('뷰어를 아직 만들지 않음', () => !!app.viewerRef);
    start.dispatchEvent(dragEv('dragleave', FILES));
    await settle();
    expect([enter.defaultPrevented, during, shown(), !!app.viewerRef, app.doc, start.hidden, toastTexts()]).toEqual([true, true, false, true, null, false, []]);
  }, 20_000);

  it('K18 문서 없이 놓은 .json은 열기 길 — 이미 있는 「STEP 파일…만 열 수 있습니다」 알림, 덮개 걷힘', async () => {
    toasts().replaceChildren();
    const r = dropOn(inner.startEl, [fileOf('a268.json', new TextEncoder().encode('{"format":"opencad-step-explode"}'))]);
    await until('알림이 아직 없음', () => errorToasts() > 0);
    await settle();
    expect([r.shownAfterEnter, r.shownAfterDrop, r.drop.defaultPrevented, app.doc, count(`${isolateText('a268.json')}: ${ONLY_STEP}`)]).toEqual([true, false, true, null, 1]);
  }, 20_000);

  it('K1 보통: 파일 하나를 끌어 놓으면 dragover가 copy로 받고, 놓으면 덮개가 걷히고 그 파일이 열린다', async () => {
    toasts().replaceChildren();
    const parses = FakeWorker.parses;
    const r = dropOn(view(), [fileOf('one268.stp', SAMPLE)]);
    await until('놓은 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'one268.stp');
    await settle();
    expect([r.shownAfterEnter, r.over.defaultPrevented, r.over.dataTransfer.dropEffect, r.shownAfterDrop, r.drop.defaultPrevented, app.doc?.name, FakeWorker.parses - parses, errorToasts()]).toEqual([
      true,
      true,
      'copy',
      false,
      true,
      'one268.stp',
      1,
      0,
    ]);
  }, 20_000);

  it('K19 문서를 연 채 놓은 .json은 분해 손질 파일로(열기 길이 아님 — 해석 없음, 문서 그대로)', async () => {
    if (!app.doc) await openDropped('one268.stp');
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool);
    if (app.explodeOpen) app.toggleExplode(false);
    await settle();
    toasts().replaceChildren();
    const d = app.doc;
    const parses = FakeWorker.parses;
    dropOn(view(), [tweakFile('t268.json', async () => 'not json')]);
    await until('손질 파일 알림이 아직 없음', () => count(BAD_TWEAK) > 0);
    await settle();
    expect([app.doc === d, FakeWorker.parses - parses, count(BAD_TWEAK), app.explodeOpen, errorToasts()]).toEqual([true, 0, 1, false, 0]);
  }, 20_000);

  it('K12 여러 개(폴더·그림·STEP)를 놓으면 이름으로 열 만한 STEP을 열고 「한 번에 파일 하나만」 알림이 그 이름', async () => {
    toasts().replaceChildren();
    dropOn(view(), [folderOf('parts268'), fileOf('x268.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), fileOf('y268.stp', SAMPLE)]);
    await until('고른 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'y268.stp');
    await settle();
    expect([app.doc?.name, count(oneOnly('y268.stp')), errorToasts()]).toEqual(['y268.stp', 1, 0]);
  }, 20_000);

  it('K13 문서를 연 채 손질 파일 여럿을 놓으면 첫 파일을 받고 「한 번에 파일 하나만」 알림(나머지가 알림 없이 버려지지 않음)', async () => {
    if (!app.doc) await openDropped('y268.stp');
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool);
    if (app.explodeOpen) app.toggleExplode(false);
    await settle();
    toasts().replaceChildren();
    let asked = false;
    dropOn(view(), [
      tweakFile('a268.json', async () => 'not json'),
      tweakFile('b268.json', async () => {
        asked = true;
        return 'not json';
      }),
    ]);
    await until('손질 파일 알림이 아직 없음', () => count(BAD_TWEAK) > 0);
    await settle();
    expect([count(BAD_TWEAK), asked, count(oneOnly('a268.json'))]).toEqual([1, false, 1]);
  }, 20_000);

  it('K15 폴더 하나를 놓으면 이미 있는 「파일을 읽지 못했습니다」 알림 하나·앞 문서 그대로·덮개 걷힘', async () => {
    if (!app.doc) await openDropped('y268.stp');
    toasts().replaceChildren();
    const d = app.doc;
    const r = dropOn(view(), [folderOf('parts268')]);
    await until('알림이 아직 없음', () => errorToasts() > 0);
    await settle();
    const want = [`${isolateText('parts268')}: 파일을 읽지 못했습니다.`, friendlyError(errorText(FOLDER_ERR))].join(' ');
    expect([r.shownAfterDrop, app.doc === d, errorToasts(), count(want), app.loading]).toEqual([false, true, 1, 1, null]);
  }, 20_000);

  it('K16 0바이트 .stp를 놓으면 이미 있는 「파일을 열지 못했습니다」 알림·앞 문서 그대로·여는 중 덮개 닫힘', async () => {
    if (!app.doc) await openDropped('y268.stp');
    toasts().replaceChildren();
    const d = app.doc;
    dropOn(view(), [fileOf('empty268.stp', new Uint8Array(0))]);
    await until('알림이 아직 없음', () => errorToasts() > 0 && !app.loading);
    await settle();
    expect([app.doc === d, errorToasts(), count(`${isolateText('empty268.stp')}: 파일을 열지 못했습니다.`), inner.busyEl.hidden]).toEqual([true, 1, 1, true]);
  }, 20_000);

  it('K17 안 여는 종류(.png·.dwg·.skp)를 놓으면 이미 있는 「STEP 파일…만 열 수 있습니다」 알림·앞 문서 그대로', async () => {
    if (!app.doc) await openDropped('y268.stp');
    const d = app.doc;
    const kinds: [string, number[]][] = [
      ['p268.png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]],
      ['d268.dwg', [...new TextEncoder().encode('AC1032'), 0, 0, 0, 0]],
      ['s268.skp', [0xff, 0xfe, 0xff, 0x0e, 0x53, 0x00, 0x6b, 0x00, 0x65, 0x00]],
    ];
    const got: [string, number, boolean][] = [];
    for (const [name, bytes] of kinds) {
      toasts().replaceChildren();
      dropOn(view(), [fileOf(name, new Uint8Array(bytes))]);
      await until(`${name} 알림이 아직 없음`, () => errorToasts() > 0);
      got.push([name, count(`${isolateText(name)}: ${ONLY_STEP}`), app.doc === d]);
    }
    await settle();
    expect(got).toEqual(kinds.map(([name]) => [name, 1, true]));
  }, 20_000);

  it('K3 창 위에서 Esc로 끌기를 그만둘 때 dragleave가 오면 덮개가 곧 걷힌다', () => {
    reset();
    view().dispatchEvent(dragEv('dragenter', FILES));
    const during = shown();
    view().dispatchEvent(dragEv('dragleave', FILES));
    expect([during, shown()]).toEqual([true, false]);
  });

  it('K4 Esc 취소에 dragleave를 보내지 않는 브라우저: 끌기 뒤 첫 포인터 움직임에 덮개가 걷히고 다음 끌기는 보통처럼', () => {
    reset();
    view().dispatchEvent(dragEv('dragenter', FILES));
    // 그만둠 — 사건 없음(덮개가 남는다)
    const left = shown();
    view().dispatchEvent(new Event('pointermove', { bubbles: true }));
    const moved = shown();
    view().dispatchEvent(dragEv('dragenter', FILES));
    const again = shown();
    view().dispatchEvent(dragEv('dragleave', FILES));
    expect([left, moved, again, shown()]).toEqual([true, false, true, false]);
  });

  it('K5 포인터 밑 알림이 끄는 사이 빠지면(그 칸의 dragleave는 창에 오지 않음) 창 밖으로 나가도 남던 덮개가 끌기 뒤 첫 움직임에 걷히고 다음 끌기는 보통처럼', () => {
    reset();
    toasts().replaceChildren();
    app.toast('끌기 시험 알림');
    const t = toasts().lastElementChild!;
    t.dispatchEvent(dragEv('dragenter', FILES));
    t.remove();
    view().dispatchEvent(dragEv('dragenter', FILES));
    t.dispatchEvent(dragEv('dragleave', FILES, [], 'none', view()));
    view().dispatchEvent(dragEv('dragleave', FILES));
    const left = shown();
    document.body.dispatchEvent(new Event('pointermove', { bubbles: true }));
    const moved = shown();
    view().dispatchEvent(dragEv('dragenter', FILES));
    view().dispatchEvent(dragEv('dragleave', FILES));
    expect([left, moved, shown()]).toEqual([true, false, false]);
  });

  it('K9 파일이 아닌 링크·글을 글 칸 밖(3D 보기)에 끌어 놓으면 dragover·drop을 막고(놓을 수 없음) 덮개·열기·알림 없음', async () => {
    reset();
    toasts().replaceChildren();
    const d = app.doc;
    const enter = dragEv('dragenter', LINK, [], 'link');
    view().dispatchEvent(enter);
    const during = shown();
    const over = dragEv('dragover', LINK, [], 'link');
    view().dispatchEvent(over);
    const drop = dragEv('drop', LINK, [], 'link');
    view().dispatchEvent(drop);
    await settle();
    expect([during, over.defaultPrevented, over.dataTransfer.dropEffect, drop.defaultPrevented, app.doc === d, toastTexts()]).toEqual([false, true, 'none', true, true, []]);
  }, 20_000);

  it('K10 파일이 아닌 글을 글 칸(나무 거르기 칸)에 놓는 기본 동작은 막지 않는다', () => {
    reset();
    const input = root.querySelector<HTMLInputElement>('input.tree-filter') ?? [...root.querySelectorAll<HTMLElement>('input, textarea')].find((x) => isTextTarget(x));
    expect(input && isTextTarget(input)).toBe(true);
    const over = dragEv('dragover', LINK, [], 'copy');
    input!.dispatchEvent(over);
    const drop = dragEv('drop', LINK, [], 'copy');
    input!.dispatchEvent(drop);
    expect([over.defaultPrevented, over.dataTransfer.dropEffect, drop.defaultPrevented, shown()]).toEqual([false, 'copy', false, false]);
  });

  it('K20 예제를 여는 사이(여는 중 덮개) 파일을 놓으면 덮개가 걷히고 놓은 파일만 열린다(마지막 것이 이김)', async () => {
    reset();
    toasts().replaceChildren();
    const parses = FakeWorker.parses;
    titleSample().click();
    const loading = !!app.loading;
    const r = dropOn(view(), [fileOf('z268.stp', SAMPLE)]);
    await until('놓은 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'z268.stp');
    await settle();
    expect([loading, r.shownAfterDrop, app.doc?.name, FakeWorker.parses - parses, inner.busyEl.hidden, errorToasts()]).toEqual([true, false, 'z268.stp', 1, true, 0]);
  }, 20_000);

  it('K21 간섭 검사 중 파일을 놓으면 앞 검사 워커를 멈추고 새 문서가 열린다(검사 중이 남지 않음)', async () => {
    if (!app.doc) await openDropped('z268.stp');
    toasts().replaceChildren();
    try {
      app.runInterference();
      const w = lastCheck();
      const running = !!app.doc?.interference?.running;
      await openDropped('w268.stp');
      expect([running, w.terminated, inner.checkWorker, !!app.doc?.interference?.running, app.doc?.name]).toEqual([true, true, null, false, 'w268.stp']);
    } finally {
      app.clearInterference();
    }
  }, 20_000);

  it('K22 「표시 설정」이 열린 채 다른 파일을 놓으면 새 문서를 보일 때 그 상자를 닫는다(앞 문서 단위로 만든 칸이 남지 않음)', async () => {
    if (!app.doc) await openDropped('w268.stp');
    try {
      app.showDisplaySettings();
      const open = dialogOpen();
      await openDropped('v268.stp');
      expect([open, app.doc?.name, dialogOpen(), document.querySelectorAll('dialog').length]).toEqual([true, 'v268.stp', false, 0]);
    } finally {
      closeDialog();
    }
  }, 20_000);

  it('K25 덮개는 화면 읽기에서 숨고(aria-hidden), 초점 받는 칸이 없으며, 누름을 받지 않는다(pointer-events: none)', () => {
    const el = inner.dropEl;
    expect([el.getAttribute('aria-hidden'), el.querySelectorAll('a[href], button, input, select, textarea, [tabindex]').length, /\.drop-hint \{[^}]*pointer-events: none;/.test(CSS)]).toEqual(['true', 0, true]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
