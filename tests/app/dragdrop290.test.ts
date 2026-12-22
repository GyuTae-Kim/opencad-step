// @vitest-environment jsdom
/**
 * 290차(재발 막기): 끌어 놓기(파일 드롭) 견딤 — 데스크톱 사용자는 파일을 창에 끌어 놓아 연다. 끌기는 여러 꼴로 온다: 파일 하나·여럿, 폴더(크기 0 항목·빈 목록),
 * 0바이트, 파일이 아닌 끌기(다른 탭의 글·링크, 앱 안 글·링크·그림), 창 밖으로 나갔다 들어옴·아이 칸 지나기, Esc로 그만두기, 여는 중에 또 놓기, 대화 상자·메뉴를 연 채 놓기.
 * 이때 (가) 파일이 아닌 끌기에 「놓으면 STEP 파일을 엽니다」 덮개·오류 알림·기본 동작(탭을 떠남)이 없고, (나) 끌기를 그만둔 뒤 덮개가 남거나 아이 칸마다 깜빡이지 않으며,
 * (다) 여러 파일이면 무엇을 여는지 알리고 연 것은 STEP·STEP XML·ZIP 가리기를 따르고, (라) 폴더·0바이트·못 읽는 항목에 던지지 않고 앞 문서를 잃지 않으며,
 * (마) 여는 중 또 놓기가 앞 일과 섞이지 않고(덮개·진행이 남지 않음) 열린 상자·메뉴는 닫히며 초점이 연 곳으로 돌아간다(리드가 적어 둔 기준 — .runtime 표와 같은 id).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — dragdrop268 꼴). jsdom에는 DragEvent·DataTransfer가 없다 —
 *   types·files·items(getAsFile·webkitGetAsEntry·getAsString)·dropEffect만 가진 가짜를 사건에 붙여 칸에 보낸다(거품으로 창에 닿음). 가짜는 사건마다 만들어 남지 않는다.
 * - 고치기 전 실패: D6(앱이 만든 그림 img가 끌림 — 크롬·파이어폭스는 페이지 그림 끌기에 'Files'를 실어 덮개가 뜨고 놓으면 그 그림을 열어 오류 알림),
 *   Q4(손질 파일을 받는 사이 줄에 선 손질 파일이 뒤에 놓아 연 다른 문서에 걸림), Q6(메뉴를 연 채 파일을 놓으면 메뉴가 닫히며 초점이 body로). 나머지는 고치기 전에도 통과(근거).
 * - 어긴 것은 목록으로 모아 한 번에 메시지로 낸다. ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(dragdrop268과 같은 목록).
 *   13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함·쥔 약속뿐(횟수 고리 없음). 18·19번: 파일 끝에 바꾼 전역·듣개·상자·메뉴를 되돌린다(시계는 setupFiles).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { isTextTarget } from '../../src/app/keys';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, friendlyError, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { STEP_XML_MESSAGE } from '../../src/archive';
import { fake2d, fakeGL } from './fakeview';

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 앱 원문(app.ts openFile·bindWindow, explodetool.ts — 코드에서 옮김) */
const ONLY_STEP = 'STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.';
const BAD_TWEAK = '손질 파일을 읽지 못했습니다 — 이 앱에서 내보낸 분해 손질 JSON이 아닙니다.';
/** 357차: Files 꼴 빈 목록 놓기 알림(app.ts bindWindow 놓기) */
const EMPTY_DROP = '놓은 것에서 파일을 받지 못했습니다 — 파일 열기로 여십시오.';
const oneOnly = (name: string): string => `한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`;
const FILES = ['Files'];
/** 다른 탭의 글을 끌 때 */
const TEXT = ['text/plain'];
/** 링크(다른 탭·앱 안 a href) */
const LINK = ['text/uri-list', 'text/plain', 'text/html'];
/** 앱 안 글 고르기 끌기(말풍선·패널 줄 글) */
const SELECTION = ['text/html', 'text/plain'];

/** 해석·검사 워커 대신: 해석은 같은 해석 함수로, 검사는 붙잡아 둔다(dragdrop268 꼴) */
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
      // 555차: 여럿이면 조립과 부품 파일인지 먼저 묻는다 — 여기 파일들은 조립이 아니다
      else if (m.type === 'bundle') this.onmessage?.({ data: { id: m.id, type: 'bundle', result: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다) */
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
const FOLDERS = new WeakSet<object>();
function folderOf(name: string): File {
  const f = {
    name,
    size: 0,
    type: '',
    lastModified: 0,
    arrayBuffer: () => Promise.reject(FOLDER_ERR),
    slice: () => ({ arrayBuffer: () => Promise.reject(FOLDER_ERR) }),
  } as unknown as File;
  FOLDERS.add(f);
  return f;
}
/** 글을 정해 둔(또는 쥔) 손질 파일(JSON) */
function tweakFile(name: string, text: () => Promise<string>): File {
  return { name, size: 64, type: 'application/json', lastModified: 0, text } as unknown as File;
}

interface Item {
  kind: 'file' | 'string';
  type: string;
  getAsFile(): File | null;
  getAsString(cb: (s: string) => void): void;
  webkitGetAsEntry(): { isFile: boolean; isDirectory: boolean; name: string } | null;
}
interface Transfer {
  types: string[];
  files: File[];
  items: Item[];
  dropEffect: string;
  effectAllowed: string;
}
/** 끌기 사건의 가짜 DataTransfer — 파일은 file 항목(폴더면 webkitGetAsEntry가 폴더), 글 꼴은 string 항목 */
function transfer(types: string[], files: File[], dropEffect: string): Transfer {
  const items: Item[] = types.includes('Files')
    ? files.map<Item>((f) => ({
        kind: 'file',
        type: f.type,
        getAsFile: () => f,
        getAsString: () => {},
        webkitGetAsEntry: () => ({ isFile: !FOLDERS.has(f), isDirectory: FOLDERS.has(f), name: f.name }),
      }))
    : types.map<Item>((t) => ({ kind: 'string', type: t, getAsFile: () => null, getAsString: (cb) => cb(t === 'text/uri-list' ? 'https://example.com/' : 'glyph'), webkitGetAsEntry: () => null }));
  return { types, files, items, dropEffect, effectAllowed: 'all' };
}
/** 끌기 사건(거품·취소 가능, 앱이 읽는 dataTransfer와 relatedTarget만) */
function dragEv(type: string, types: string[], files: File[] = [], dropEffect = 'none', related: EventTarget | null = null): Event & { dataTransfer: Transfer } {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: transfer(types, files, dropEffect) });
  Object.defineProperty(ev, 'relatedTarget', { value: related });
  return ev as Event & { dataTransfer: Transfer };
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  dropEl: HTMLElement;
  themeBtn: HTMLButtonElement;
  tweakDrops: Promise<unknown>;
  showDoc: (doc: { name: string }, carry?: unknown) => void;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('290차 실제 앱: 끌어 놓기 — 파일이 아닌 끌기·덮개·여러 파일·못 읽는 항목·여는 중 또 놓기·열린 상자와 메뉴', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(dragdrop268과 같은 목록)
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, dragdrop268과 같음) */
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
  const titlebar = (): HTMLElement => root.querySelector<HTMLElement>('.titlebar')!;
  const shown = (): boolean => !inner.dropEl.hidden;
  /** 다 열었음: 문서 있음·여는 중 덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 끌기를 놓기로 끝낸 상태로(빈 놓기 — 앱 drop 길이 d를 0으로) */
  const reset = (): void => void window.dispatchEvent(dragEv('drop', FILES));
  /** 칸에 파일을 끌어 들여와 놓는다(dragenter → dragover → drop) */
  function dropOn(el: Element, files: File[]): { drop: Event; shownAfterDrop: boolean } {
    el.dispatchEvent(dragEv('dragenter', FILES));
    el.dispatchEvent(dragEv('dragover', FILES));
    const drop = dragEv('drop', FILES, files);
    el.dispatchEvent(drop);
    return { drop, shownAfterDrop: shown() };
  }
  /** 파일 하나를 놓아 다 열 때까지 */
  async function openDropped(name: string): Promise<void> {
    dropOn(view(), [fileOf(name, SAMPLE)]);
    await until(`${name}이(가) 아직 열리지 않음`, () => idle() && app.doc?.name === name);
    await settle();
  }
  /** 어긴 것 목록을 한 번에(비어야 통과) */
  const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

  it('준비: 파일 하나를 끌어 놓아 연다(덮개는 놓으면 걷힘)', async () => {
    await openDropped('base290.stp');
    expect([app.doc?.name, shown(), errorToasts()]).toEqual(['base290.stp', false, 0]);
  }, 20_000);

  it('D1~D5 (가) 파일이 아닌 끌기(다른 탭 글·링크, 앱 안 글 고르기·링크): 덮개 없음, 글 칸 밖 dragover·drop을 막음(탭을 떠나지 않음), 글 칸은 기본 동작, 알림·열기 없음', async () => {
    reset();
    toasts().replaceChildren();
    app.toast('끌기 290 말풍선 글');
    const bubble = toasts().lastElementChild as HTMLElement;
    const link = root.querySelector<HTMLElement>('a.btn.link')!;
    const input = [...root.querySelectorAll<HTMLElement>('input, textarea')].find((x) => isTextTarget(x))!;
    const d = app.doc;
    const parses = FakeWorker.parses;
    const bad: string[] = [];
    const cases: [string, string[], HTMLElement, string][] = [
      ['D1 다른 탭 글 — 3D 보기', TEXT, view(), 'copy'],
      ['D2 다른 탭 링크 — 머리 줄', LINK, titlebar(), 'link'],
      ['D4 앱 안 글 고르기 — 말풍선에서 3D 보기로', SELECTION, bubble, 'move'],
      ['D5 앱 안 링크 — 도구 모음 링크에서', LINK, link, 'link'],
    ];
    for (const [what, types, el, effect] of cases) {
      const enter = dragEv('dragenter', types, [], effect);
      el.dispatchEvent(enter);
      const over = dragEv('dragover', types, [], effect);
      view().dispatchEvent(over);
      const drop = dragEv('drop', types, [], effect);
      view().dispatchEvent(drop);
      const got = { 덮개: shown(), over막음: over.defaultPrevented, effect: over.dataTransfer.dropEffect, drop막음: drop.defaultPrevented };
      if (got.덮개 || !got.over막음 || got.effect !== 'none' || !got.drop막음) bad.push(`${what}: ${JSON.stringify(got)}`);
    }
    // D3 글 칸에 놓는 기본 동작(글 넣기)은 막지 않는다
    const over = dragEv('dragover', TEXT, [], 'copy');
    input.dispatchEvent(over);
    const drop = dragEv('drop', TEXT, [], 'copy');
    input.dispatchEvent(drop);
    if (over.defaultPrevented || drop.defaultPrevented || over.dataTransfer.dropEffect !== 'copy') bad.push(`D3 글 칸: over ${over.defaultPrevented} drop ${drop.defaultPrevented} ${over.dataTransfer.dropEffect}`);
    await settle();
    const after = toastTexts().filter((t) => !t.includes('끌기 290 말풍선 글'));
    if (after.length) bad.push(`알림이 생김: ${JSON.stringify(after)}`);
    if (app.doc !== d || FakeWorker.parses !== parses) bad.push(`문서가 바뀜·해석이 돎: ${app.doc?.name} · ${FakeWorker.parses - parses}`);
    none(bad);
  }, 20_000);

  it('D6 (가) 앱이 만든 그림(img)은 끌기가 시작되지 않는다(draggable="false") — 크롬·파이어폭스는 페이지 그림 끌기에 Files를 실어 덮개가 뜨고 놓으면 그 그림을 열어 오류 알림', () => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('img')];
    const bad = imgs.filter((i) => i.getAttribute('draggable') !== 'false').map((i) => `${i.className || i.tagName} ${i.getAttribute('src')} — draggable ${i.getAttribute('draggable')}`);
    expect(imgs.length).toBeGreaterThan(0);
    none(bad);
  });

  it('N1~N5 (나) 덮개: 아이 칸을 지나도 깜빡이지 않고, 창 밖으로 나가면·Esc(dragleave)·dragleave 없이 끝난 뒤 첫 움직임·덮개 밖 칸에 놓으면 걷힌다', () => {
    reset();
    const bad: string[] = [];
    const btn = titlebar().querySelector<HTMLElement>('button')!;
    const panel = root.querySelector<HTMLElement>('.panel') ?? titlebar();
    // N2 칸에서 칸으로(새 칸 dragenter가 앞 칸 dragleave보다 먼저 — HTML 끌기 차례)
    const trail: boolean[] = [];
    const step = (el: Element, ev: Event): void => {
      el.dispatchEvent(ev);
      trail.push(shown());
    };
    step(view(), dragEv('dragenter', FILES));
    step(btn, dragEv('dragenter', FILES));
    step(view(), dragEv('dragleave', FILES, [], 'none', btn));
    step(panel, dragEv('dragenter', FILES));
    step(btn, dragEv('dragleave', FILES, [], 'none', panel));
    step(view(), dragEv('dragenter', FILES));
    step(panel, dragEv('dragleave', FILES, [], 'none', view()));
    step(view(), dragEv('dragover', FILES));
    // N1 창 밖으로
    step(view(), dragEv('dragleave', FILES));
    if (JSON.stringify(trail) !== JSON.stringify([true, true, true, true, true, true, true, true, false])) bad.push(`N1·N2 덮개 차례(마지막만 걷혀야): ${JSON.stringify(trail)}`);
    // N3 Esc — dragleave가 옴
    view().dispatchEvent(dragEv('dragenter', FILES));
    view().dispatchEvent(dragEv('dragleave', FILES));
    if (shown()) bad.push('N3 Esc(dragleave) 뒤 덮개 남음');
    // N4 dragleave 없이 끝남 → 첫 움직임
    view().dispatchEvent(dragEv('dragenter', FILES));
    btn.dispatchEvent(dragEv('dragenter', FILES));
    const stuck = shown();
    document.body.dispatchEvent(new Event('pointermove', { bubbles: true }));
    if (!stuck || shown()) bad.push(`N4 끝난 뒤 첫 움직임: 전 ${stuck} 뒤 ${shown()}`);
    // N5 덮개 밖 칸(머리 줄)에 놓음(빈 목록 — 여는 것 없음)
    view().dispatchEvent(dragEv('dragenter', FILES));
    const drop = dragEv('drop', FILES, []);
    titlebar().dispatchEvent(drop);
    if (shown() || !drop.defaultPrevented) bad.push(`N5 머리 줄에 놓음: 덮개 ${shown()} 막음 ${drop.defaultPrevented}`);
    none(bad);
  });

  it('M1·M2·M4 (다) 여러 파일이면 무엇을 여는지 알리고, 연 것은 STEP·STEP XML·ZIP 가리기를 따른다(이름 없는 STEP 글은 열고 .stpx는 STEP XML 알림)', async () => {
    const bad: string[] = [];
    toasts().replaceChildren();
    // M1 이름으로 열 만한 것 먼저(그림·폴더 앞에 있어도)
    dropOn(view(), [fileOf('m290.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), folderOf('dir290'), fileOf('m1-290.stp', SAMPLE), fileOf('m2-290.stp', SAMPLE)]);
    await until('M1 고른 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'm1-290.stp');
    await settle();
    if (count(oneOnly('m1-290.stp')) !== 1 || errorToasts() !== 0) bad.push(`M1 알림: ${JSON.stringify(toastTexts())}`);
    // M2 열 만한 것이 없으면 첫 파일 + 같은 알림 + 실패 알림, 앞 문서 그대로
    toasts().replaceChildren();
    const d = app.doc;
    dropOn(view(), [fileOf('a290.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13])), fileOf('b290.dwg', new TextEncoder().encode('AC1032'))]);
    await until('M2 알림이 아직 없음', () => errorToasts() > 0);
    await settle();
    if (count(oneOnly('a290.png')) !== 1 || count(`${isolateText('a290.png')}: ${ONLY_STEP}`) !== 1 || app.doc !== d) bad.push(`M2: ${JSON.stringify(toastTexts())} 문서 ${app.doc?.name}`);
    // M4 이름에 확장자가 없는 STEP 글은 앞부분 가리기(sniffContainer)로 연다
    toasts().replaceChildren();
    dropOn(view(), [fileOf('plain290', SAMPLE)]);
    await until('M4 이름 없는 STEP이 아직 열리지 않음', () => idle() && app.doc?.name === 'plain290');
    await settle();
    if (errorToasts() !== 0) bad.push(`M4 이름 없는 STEP: ${JSON.stringify(toastTexts())}`);
    // M4 .stpx는 STEP XML 알림(앞 문서 그대로)
    toasts().replaceChildren();
    const d2 = app.doc;
    dropOn(view(), [fileOf('x290.stpx', new TextEncoder().encode('<?xml version="1.0"?><iso_10303_28/>'))]);
    await until('M4 .stpx 알림이 아직 없음', () => errorToasts() > 0);
    await settle();
    if (count(STEP_XML_MESSAGE) !== 1 || app.doc !== d2) bad.push(`M4 .stpx: ${JSON.stringify(toastTexts())} 문서 ${app.doc?.name}`);
    none(bad);
  }, 30_000);

  it('R1~R4 (라) 폴더·0바이트·빈 목록을 놓아도 던지지 않고 앞 문서 그대로(폴더·0바이트는 있는 실패 알림, 빈 목록은 받지 못함 경고 — 357차), 덮개·여는 중 덮개가 걷힌다', async () => {
    const bad: string[] = [];
    const d = app.doc;
    // R1 폴더
    toasts().replaceChildren();
    const r1 = dropOn(view(), [folderOf('parts290')]);
    await until('R1 알림이 아직 없음', () => errorToasts() > 0);
    await settle();
    const want = [`${isolateText('parts290')}: 파일을 읽지 못했습니다.`, friendlyError(errorText(FOLDER_ERR))].join(' ');
    if (r1.shownAfterDrop || app.doc !== d || count(want) !== 1) bad.push(`R1 폴더: ${JSON.stringify(toastTexts())} 문서 ${app.doc?.name}`);
    // R2 0바이트 .stp
    toasts().replaceChildren();
    dropOn(view(), [fileOf('empty290.stp', new Uint8Array(0))]);
    await until('R2 알림이 아직 없음', () => errorToasts() > 0 && !app.loading);
    await settle();
    if (app.doc !== d || count(`${isolateText('empty290.stp')}: 파일을 열지 못했습니다.`) !== 1 || !inner.busyEl.hidden) bad.push(`R2 0바이트: ${JSON.stringify(toastTexts())} 문서 ${app.doc?.name} 여는 중 ${!inner.busyEl.hidden}`);
    // R4 Files 꼴인데 목록이 빔 — 357차: 전에는 아무 일 없이 끝나 까닭을 몰랐다, 이제 받지 못함 알림 하나(경고 — 오류 알림 0, emptydrop357)
    toasts().replaceChildren();
    const r4 = dropOn(view(), []);
    await settle();
    if (r4.shownAfterDrop || !r4.drop.defaultPrevented || app.doc !== d || toastTexts().length !== 1 || count(EMPTY_DROP) !== 1 || errorToasts() || app.loading) bad.push(`R4 빈 목록: 덮개 ${r4.shownAfterDrop} 알림 ${JSON.stringify(toastTexts())} 문서 ${app.doc?.name}`);
    none(bad);
  }, 30_000);

  it('Q1·Q3 (마) 여는 중 또 놓기: STEP 둘을 잇달아 놓으면 마지막 것만 보이고(앞 것은 화면에 올라가지 않음) 여는 중 덮개가 남지 않으며, 열 수 없는 것을 놓으면 앞 열기는 그대로 끝난다', async () => {
    const bad: string[] = [];
    const showDoc = inner.showDoc.bind(app);
    const seen: string[] = [];
    const spy = vi.spyOn(inner, 'showDoc').mockImplementation((doc, carry) => {
      seen.push(doc.name);
      showDoc(doc, carry);
    });
    try {
      toasts().replaceChildren();
      const parses = FakeWorker.parses;
      dropOn(view(), [fileOf('q1a290.stp', SAMPLE)]);
      dropOn(view(), [fileOf('q1b290.stp', SAMPLE)]);
      await until('Q1 뒤 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'q1b290.stp');
      await settle();
      if (JSON.stringify(seen) !== JSON.stringify(['q1b290.stp']) || FakeWorker.parses - parses !== 1 || !inner.busyEl.hidden || errorToasts()) bad.push(`Q1: 보인 문서 ${JSON.stringify(seen)} 해석 ${FakeWorker.parses - parses} 여는 중 ${!inner.busyEl.hidden} 알림 ${JSON.stringify(toastTexts())}`);
      // Q3 여는 중 그림을 놓음
      seen.length = 0;
      toasts().replaceChildren();
      dropOn(view(), [fileOf('q3290.stp', SAMPLE)]);
      dropOn(view(), [fileOf('q3290.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]))]);
      await until('Q3 앞 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'q3290.stp');
      await settle();
      if (JSON.stringify(seen) !== JSON.stringify(['q3290.stp']) || count(`${isolateText('q3290.png')}: ${ONLY_STEP}`) !== 1 || !inner.busyEl.hidden) bad.push(`Q3: 보인 문서 ${JSON.stringify(seen)} 알림 ${JSON.stringify(toastTexts())}`);
    } finally {
      spy.mockRestore();
    }
    none(bad);
  }, 30_000);

  it('Q4 (마) 손질 파일을 받는 사이 손질 파일을 또 놓고 다른 STEP을 놓으면, 줄에 선 손질 파일은 놓을 때의 문서에만 건다(새 문서에 분해 막대·손질·알림 없음)', async () => {
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool);
    if (app.explodeOpen) app.toggleExplode(false);
    await settle();
    toasts().replaceChildren();
    const before = app.doc?.name;
    let release: (s: string) => void = () => {};
    const held = new Promise<string>((r) => (release = r));
    let asked = false;
    // 앞 손질 파일: 읽기를 쥐어 둔다(그사이 줄이 선다)
    dropOn(view(), [tweakFile('q4a290.json', () => held)]);
    // 뒤 손질 파일: 앞 것 뒤에 줄을 선다(읽었는지 적는다)
    dropOn(view(), [
      tweakFile('q4b290.json', async () => {
        asked = true;
        return 'not json';
      }),
    ]);
    // 그사이 다른 STEP을 놓아 연다
    await openDropped('q4290.stp');
    release('not json');
    await inner.tweakDrops;
    await settle();
    const got = { 앞문서: before !== 'q4290.stp', 뒤손질읽음: asked, 손질알림: count(BAD_TWEAK), 분해막대: app.explodeOpen, 문서: app.doc?.name };
    const bad = got.뒤손질읽음 || got.손질알림 || got.분해막대 || got.문서 !== 'q4290.stp' || !got.앞문서 ? [`줄에 선 손질 파일이 새 문서에 걸림: ${JSON.stringify(got)}`] : [];
    none(bad);
  }, 30_000);

  it('Q5·Q6 (마) 대화 상자·메뉴를 연 채 STEP을 놓으면 새 문서를 보일 때 닫히고, 메뉴 안 초점은 연 단추로(열 수 없는 것을 놓으면 메뉴 그대로)', async () => {
    const bad: string[] = [];
    try {
      // Q5 표시 설정 상자
      app.showDisplaySettings();
      const open = dialogOpen();
      await openDropped('q5290.stp');
      if (!open || dialogOpen() || document.querySelectorAll('dialog').length) bad.push(`Q5 상자: 연 ${open} 남음 ${dialogOpen()}`);
      // Q6 앱 설정 메뉴(초점이 첫 항목)
      inner.themeBtn.click();
      const inMenu = !!document.activeElement?.closest('.menu');
      // 열 수 없는 것은 메뉴 그대로
      toasts().replaceChildren();
      dropOn(view(), [fileOf('q6290.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]))]);
      await until('Q6 그림 알림이 아직 없음', () => errorToasts() > 0);
      const keep = menuOpen();
      await openDropped('q6290.stp');
      const at = document.activeElement;
      if (!inMenu || !keep || menuOpen() || at !== inner.themeBtn) bad.push(`Q6 메뉴: 연 뒤 초점이 메뉴 ${inMenu} · 그림 놓기 뒤 열림 ${keep} · STEP 놓기 뒤 열림 ${menuOpen()} · 초점 ${at === document.body ? 'body' : (at?.className ?? at?.tagName)}`);
    } finally {
      closeMenu();
      closeDialog();
    }
    none(bad);
  }, 30_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    none(uncaught);
  });
});
