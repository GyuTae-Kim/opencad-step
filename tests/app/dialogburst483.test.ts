// @vitest-environment jsdom
/**
 * 483차(리드 원칙 ⑴ — 사용자 동작의 결과로 한 번 생기는 상태는 알림 영역에, WCAG 2.2 SC 4.1.3 Status Messages): 482차 다음 후보
 * 「상자 안 알림 칸이 하나라 열기 끝 경고가 「열었습니다」를 덮음」.
 * 모달 상자가 열린 동안 상태 막대 알림 칸(say — 482차)·알림 상자(toast — 481차)의 글은 상자 안 보이지 않는 알림 칸(dialog.ts dialogSay)에 사본으로 든다.
 * 열기 끝은 같은 일 안에서 「…을(를) 열었습니다.」(app.ts load의 say) 뒤에 경고 알림(끊긴 파일 등 — openNotice의 toast)을 잇달아 부르는데, 칸이 하나라
 * (replaceChildren) 뒤 글이 앞 글을 아직 읽히기 전에(hearLate — 한 그림 늦게 드러냄) 갈아 끼우면 「열었습니다」는 화면 읽기 프로그램에 닿지 않는다 —
 * 상자 밖은 상태 막대 칸과 알림 상자가 각자 칸이라 둘 다 읽혔다.
 * 실제 앱(jsdom — 482차 dialogsay482 틀)으로 끊긴 파일(예제의 앞 90% — brokenfile253 「③앞 90%」)을 여는 동안 「표시 설정」을 열고 문을 연 뒤, 두 글이
 * 새로 든 알림 영역 가운데 읽히는 것(모달이 열려 있으면 그 상자 안)에 각각 정확히 한 번 있는지와 상자 안 칸의 마디(차례대로)를 센다.
 * 대조: 상자 없이 같은 열기(상태 막대 칸·알림 상자 각자 — 전과 같음).
 * 가드: 앞 글이 드러난 뒤(다음 그림) 같은 상자에서 다시 삼각화하면 칸은 새 글로 갈아 끼운다(쌓이지 않음 — 앞 「열었습니다」 0).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함뿐.
 * 18·19번: 파일 끝에 전역·가짜·저장소를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

/** 해석 차례를 멈추는 문(여는 동안 상자를 열려고 — interrupt328·dialogsay482 꼴) */
const gate = { on: false, held: [] as (() => void)[] };
/** 문을 열고 잡아 둔 해석을 보낸다 */
function release(): void {
  gate.on = false;
  for (const go of gate.held.splice(0)) go();
}

/** 해석 워커 대신(같은 해석 함수 — dialogsay482 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse') {
      const go = (): void =>
        void setTimeout(
          () =>
            void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
              (result) => {
                packSceneNormals(result.scene);
                say({ id: m.id, type: 'done', result });
              },
              (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
            ),
          0,
        );
      if (gate.on) gate.held.push(go);
      else go();
    } else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 끊긴 파일: 예제의 앞 90%(brokenfile253 「③앞 90%」 — 일부가 열리고 끊김 경고 알림) */
const BYTES = new TextEncoder().encode(sampleStepText());
const CUT_BYTES = BYTES.slice(0, Math.floor(BYTES.length * 0.9));
/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — brokenfile253 꼴) */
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, dialogsay482와 같음) */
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
/** 조건이 설 때까지(마감 15 s — ci-guard 13번) */
async function until(cond: () => boolean): Promise<void> {
  const end = Date.now() + 15_000;
  while (!cond()) {
    if (Date.now() > end) throw new Error('기다림 끝: 조건이 서지 않음');
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** 파일 글을 가두는 방향 표시(FSI…PDI — 59차)는 견줄 때 뺀다(날 글자 대신 수로 — ci-guard 15번) */
const ISOLATES = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const plain = (s: string | null | undefined): string => (s ?? '').replace(ISOLATES, '').trim();

/** 알림 영역(aria-live가 off가 아닌 것·role status/alert/log) */
const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"]';
const live = (el: Element): boolean => (el.getAttribute('aria-live') ?? 'polite') !== 'off';

/** 읽히는지: 모달 상자가 열려 있으면 그 상자 안(HTML — 모달 밖은 inert)이고, 숨은 조상(hidden)·aria-hidden·inert가 없음 */
function readable(el: Element, modal: Element | null): boolean {
  if (modal && !modal.contains(el)) return false;
  for (let e: Element | null = el; e; e = e.parentElement) if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true' || (e as HTMLElement).inert) return false;
  return true;
}
/** 겹친 알림 영역(알림 상자 칸 안 알림 하나)은 가장 안쪽 하나로 센다 */
const innermost = (els: Element[]): Element[] => els.filter((e) => !els.some((o) => o !== e && e.contains(o)));
/** 지금 알림 영역마다 글·마디(뒤에 새로 든 글을 가리려고) */
const snapshot = (): Map<Element, { text: string | null; nodes: Set<Node> }> => new Map([...document.querySelectorAll(LIVE)].map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));

const OPENED = '을(를) 열었습니다';
const CUT_NOTICE = '파일이 중간에 끊긴 것 같습니다 — 읽은 데까지만 보입니다.';
const RETESS = '곡면 품질을 바꿔 다시 삼각화했습니다';
/** 열기를 문으로 잡고(덮개가 뜬 뒤) 상자를 연 다음 문을 열어 끝까지 */
async function openHeld(cut: boolean, dialog: boolean): Promise<void> {
  gate.on = true;
  try {
    const p = cut ? app.openFile(fileOf('cut90.stp', CUT_BYTES), false) : app.openSample();
    await until(() => gate.held.length === 1);
    if (dialog) app.showDisplaySettings();
    release();
    if (!(await p)) throw new Error('파일이 열리지 않음');
  } finally {
    release();
  }
}

/** 상자를 연 채 끊긴 파일 열기 끝(이번 셈) · 상자 없이(대조) · 앞 글이 드러난 뒤 같은 상자에서 다시 삼각화(가드 — 쌓이지 않음) */
const CASES: [string, { cut: boolean; dialog: boolean; retess: boolean; want: string[]; none: string | null; slot: string[] }][] = [
  [
    '여는 동안 연 「표시 설정」을 연 채 끊긴 파일 열기가 끝남 — 열린 상자 안 알림 칸이 「열었습니다」와 끊김 경고를 둘 다 한 번씩(뒤 글이 앞 글을 덮지 않음)',
    { cut: true, dialog: true, retess: false, want: [OPENED, CUT_NOTICE], none: null, slot: [OPENED, CUT_NOTICE] },
  ],
  ['상자 없이 끊긴 파일 열기(대조 — 상태 막대 칸과 알림 상자 각자, 전과 같음)', { cut: true, dialog: false, retess: false, want: [OPENED, CUT_NOTICE], none: null, slot: [] }],
  [
    '앞 글이 드러난 뒤 같은 상자에서 곡면 품질을 바꾼 다시 삼각화(가드 — 칸이 쌓이지 않음: 다시 삼각화 글만, 앞 「열었습니다」 0)',
    { cut: false, dialog: true, retess: true, want: [RETESS], none: OPENED, slot: [RETESS] },
  ],
];

let app: StepApp;

describe('483차 실제 앱: 모달 상자가 열린 채 같은 그림 안에 잇달아 든 알림(「열었습니다」·끊김 경고)은 상자 안 알림 칸이 둘 다 알린다(드러난 뒤의 새 글은 갈아 끼움)', () => {
  let root: HTMLElement;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 넓은 화면·마우스
    g.matchMedia = (q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  }, 30_000);

  afterAll(() => {
    release();
    closeDialog();
    closeMenu();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    localStorage.clear();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  it.each(CASES)('%s', async (_, c) => {
    closeDialog();
    await settle();
    let before = snapshot();
    if (c.retess) {
      // 앞 글(「열었습니다」)이 든 상자를 먼저 — 그 글이 드러난 뒤(settle) 같은 상자에서 곡면 품질을 바꿈
      await openHeld(false, true);
      await settle();
      before = snapshot();
      const sel = [...document.querySelectorAll<HTMLSelectElement>('dialog.dlg select')].find((s) => s.getAttribute('aria-label') === '곡면 품질');
      if (!sel) throw new Error('곡면 품질 칸이 없음');
      sel.value = app.displaySettings.quality === 'fine' ? 'normal' : 'fine';
      sel.dispatchEvent(new Event('change'));
      await until(() => plain(document.body.textContent).includes(RETESS) && !document.querySelector('.busy:not([hidden])'));
    } else await openHeld(c.cut, c.dialog);
    await settle();
    const modal = document.querySelector('dialog.dlg[open]');
    /** 글이 새로 든 알림 영역 가운데 읽히는 것(가장 안쪽) */
    const heard = (text: string): string[] =>
      innermost(
        [...document.querySelectorAll(LIVE)].filter((el) => {
          const b = before.get(el);
          return (!b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n))) && live(el) && plain(el.textContent).includes(text);
        }),
      )
        .filter((el) => readable(el, modal))
        .map((el) => `${modal?.contains(el) ? '상자 안' : '상자 밖'} ${el.className || el.tagName}: ${plain(el.textContent)}`);
    const got = Object.fromEntries(c.want.map((w) => [w, heard(w)]));
    const slot = modal?.querySelector(':scope > .dlg-say');
    expect(
      { modal: !!modal, heard: got, none: c.none ? heard(c.none) : [], slot: slot ? [...slot.children].map((n) => plain(n.textContent)) : [] },
      `읽히는 알림 영역에 ${c.want.map((w) => `「${w}」`).join('·')} 한 번씩${c.none ? `, 「${c.none}」 0` : ''} · 상자 안 칸의 마디(차례대로)`,
    ).toEqual({
      modal: c.dialog,
      heard: Object.fromEntries(c.want.map((w) => [w, [expect.stringContaining(w)]])),
      none: [],
      slot: c.slot.map((s) => expect.stringContaining(s)),
    });
    if (c.dialog) expect(Object.values(got).flat().every((s) => s.startsWith('상자 안')), '열린 모달 상자 안').toBe(true);
  });
});
