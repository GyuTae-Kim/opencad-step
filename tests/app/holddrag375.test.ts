// @vitest-environment jsdom
/**
 * 375차(DWG 485차 꼴 — 리드가 좁힘): 끌기 손잡이를 누른 채 탭이 숨으면(탭 옮김·앱 바꾸기·화면 끔) 브라우저는 그 포인터의 pointerup·pointercancel을
 * 보내지 않는다. 그래서 끌기가 남았다 — 패널 크기 손잡이(resize.ts)는 돌아와 단추 없이 손잡이 위를 지나기만 해도 패널 폭이 커서를 따라갔고(마우스는 늘 같은
 * 포인터 번호), body.resizing이 남아 3D 보기가 누르기를 받지 않았다(styles.css — 손가락도, 손잡이를 다시 누를 때까지). 단면 손잡이(sectionbar.ts)는
 * 지나기만 해도 단면이 움직였고, 마우스로 끄던 분해 부품(explodedrag.ts 바로 끌기 — 코어가 맡긴 포인터)은 커서를 따라가다 다음 떼기에 그 자리로 남았다.
 * 고친 뒤: 앱의 탭 숨김 듣개(283차 — 새 듣개 0)가 숨을 때 셋을 끝낸다 — 패널 손잡이는 293차 방향 바뀜과 같은 길(끈 크기를 한 번 씀), 단면 손잡이는 놓고,
 * 분해 끌기는 Esc와 같은 취소(앞 자리로).
 * 실제 앱(StepApp 생성자 + start — 탭 숨김 듣개·패널 손잡이)에 실제 단면 막대(가짜 뷰어 자리)와 실제 분해 끌기(가짜 코어 맡기 훅 — 손질 도구 자리)를 넣어 본다.
 * 반례: 끌지 않을 때 숨으면 쓰기·옮김·끝 0 · 창 blur·keyup(291차 letGo 길)은 끌기를 끝내지 않는다(떼기가 온다).
 * ci-guard 18·19번: 가짜(document.hidden·Worker)·spy는 시험마다 finally·파일 끝에 되돌린다(앱 시계는 공용 설정이 비운다). 가짜 시계 0.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { Fmt } from '../../src/app/display';
import { ExplodeDrag } from '../../src/app/explodedrag';
import { SectionBar, type SectionBarHost } from '../../src/app/sectionbar';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };
const KEY_W = 'opencad-step.panelWidth';

/** 아무것도 하지 않는 워커(start가 미리 띄우는 해석 워커 — jsdom에는 Worker가 없다) */
class IdleWorker {
  onmessage: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

/** 이 파일 동안 탭 숨김 상태(문서 hidden을 덮어 읽는다 — hiddenpress373 꼴) */
let hidden = false;
function setHidden(on: boolean): void {
  hidden = on;
  document.dispatchEvent(new Event('visibilitychange'));
}

interface Press {
  id?: number;
  kind?: string;
  x?: number;
  y?: number;
  buttons?: number;
}
/** 포인터 사건(PointerEvent가 없는 jsdom이면 MouseEvent + 번호·종류 — buttons298 꼴) */
function pev(type: string, o: Press = {}): MouseEvent {
  const init = { bubbles: true, cancelable: true, composed: true, clientX: o.x ?? 0, clientY: o.y ?? 0, button: type === 'pointermove' ? -1 : 0, buttons: o.buttons ?? 0, pointerId: o.id ?? 1, pointerType: o.kind ?? 'mouse', isPrimary: true };
  if (typeof PointerEvent === 'function') return new PointerEvent(type, init);
  const e = new MouseEvent(type, init);
  Object.defineProperty(e, 'pointerId', { value: init.pointerId });
  Object.defineProperty(e, 'pointerType', { value: init.pointerType });
  Object.defineProperty(e, 'isPrimary', { value: true });
  return e;
}

let root: HTMLElement;
let app: StepApp;
let grip: HTMLElement;
let bar: SectionBar;
/** 단면 손잡이가 코어에 보낸 옮김(화소) */
const sectionMoves: string[] = [];
/** 분해 끌기가 앱에 알린 것(움직임 자리·끝) */
const explodeLog: string[] = [];
let drag: ExplodeDrag;
let claimHook: { claim(q: unknown): boolean; move(p: unknown): void; end(p: unknown, why: string): void } | null = null;
const inner = (): { resizer: { drag: unknown } } => app as unknown as { resizer: { drag: unknown } };
const panelW = (): string => root.style.getPropertyValue('--panel-w');
const resizing = (): boolean => document.body.classList.contains('resizing') || grip.classList.contains('active');

beforeAll(async () => {
  g.Worker = IdleWorker;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = new StepApp(root);
  await app.start();
  grip = root.querySelector<HTMLElement>('.panel-resizer')!;
  // 앱이 뷰어 조각을 받은 뒤의 자리(prepareViewer — this.sectionBar): 실제 단면 막대, 뷰어는 옮김만 듣는 가짜
  const host = { viewerRef: { moveSectionByPixels: (dx: number, dy: number) => void sectionMoves.push(`${dx},${dy}`) }, fmt: new Fmt('mm'), hasDoc: true, setSectionAxis: () => {} } as unknown as SectionBarHost;
  bar = new SectionBar(host);
  bar.handle.hidden = false;
  document.body.append(bar.handle);
  // 분해 조각을 받은 뒤의 자리(this.tweakTool — ExplodeTweakTool.cancel은 그 끌기의 cancel, letGo는 flush): 실제 분해 끌기, 코어 맡기 훅은 가짜
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  drag = new ExplodeDrag({ canvas, setPointerClaim: (h: typeof claimHook) => void (claimHook = h) } as never, {
    direct: () => true,
    start: () => true,
    move: (x, y) => void explodeLog.push(`move ${x},${y}`),
    end: (commit) => void explodeLog.push(`end ${commit}`),
  });
  const a = app as unknown as { sectionBar: SectionBar | null; tweakTool: unknown };
  a.sectionBar = bar;
  a.tweakTool = { cancel: () => drag.cancel(), flush: () => {} };
});
afterAll(() => {
  drag?.dispose();
  bar?.handle.remove();
  root?.remove();
  document.body.classList.remove('resizing');
  localStorage.removeItem(KEY_W);
  Reflect.deleteProperty(document, 'hidden');
  g.Worker = saved.worker;
});

describe('375차: 끌기 손잡이를 누른 채 탭이 숨어도 끌기가 남지 않는다', () => {
  it('패널 크기 손잡이: 마우스로 끄는 중 숨으면 끌기를 끝내고 끈 폭을 한 번 쓰며, 돌아와 단추 없이 지나도 폭이 따라오지 않는다 — 손가락도 3D 보기를 막는 끌기 표시가 남지 않는다', () => {
    const bad: string[] = [];
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const widthWrites = (): string[] => writes.mock.calls.filter((c) => c[0] === KEY_W).map((c) => String(c[1]));
    try {
      grip.dispatchEvent(pev('pointerdown', { id: 1, x: 500, buttons: 1 }));
      grip.dispatchEvent(pev('pointermove', { id: 1, x: 460, buttons: 1 }));
      if (panelW() !== '240px' || !resizing()) bad.push(`끌기 시작(대조): 폭 「${panelW()}」 · 끌기 표시 ${resizing()}`);
      setHidden(true);
      if (inner().resizer.drag || resizing()) bad.push(`숨어도 끌기가 남음(장부 ${!!inner().resizer.drag} · active·body.resizing ${resizing()})`);
      if (widthWrites().join() !== '240') bad.push(`숨을 때 쓴 폭: [${widthWrites()}] — 끈 폭 240 한 번`);
      setHidden(false);
      grip.dispatchEvent(pev('pointermove', { id: 1, x: 100 }));
      if (panelW() !== '240px') bad.push(`돌아와 단추 없이 지남: 폭 「${panelW()}」 — 240px 그대로여야`);
      if (widthWrites().length !== 1) bad.push(`돌아온 뒤 더 쓴 폭: [${widthWrites()}]`);
      // 돌아온 뒤 새로 누르면 그대로 끈다(대조 — 떼면 잰 폭을 씀: jsdom은 패널을 재면 0이라 가장 작은 240)
      grip.dispatchEvent(pev('pointerdown', { id: 1, x: 500, buttons: 1 }));
      grip.dispatchEvent(pev('pointermove', { id: 1, x: 100, buttons: 1 }));
      if (panelW() !== '400px' || !resizing()) bad.push(`돌아온 뒤 끌기: 폭 「${panelW()}」 · 끌기 표시 ${resizing()}`);
      grip.dispatchEvent(pev('pointerup', { id: 1, x: 100 }));
      if (resizing() || widthWrites().length !== 2) bad.push(`돌아온 뒤 떼기: 끌기 표시 ${resizing()} · 쓴 폭 [${widthWrites()}] — 둘째 쓰기 하나`);
      // 손가락(누를 때마다 새 번호): 누른 채 숨었다 돌아오면 끌기 표시(body.resizing — 3D 보기 pointer-events: none)가 남지 않는다
      grip.dispatchEvent(pev('pointerdown', { id: 7, kind: 'touch', x: 500, buttons: 1 }));
      setHidden(true);
      setHidden(false);
      if (inner().resizer.drag || resizing()) bad.push(`손가락: 숨었다 돌아와도 끌기 남음(3D 보기가 누르기를 받지 않음) — 장부 ${!!inner().resizer.drag} · 표시 ${resizing()}`);
    } finally {
      writes.mockRestore();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('단면 손잡이: 끄는 중 숨으면 놓고, 돌아와 단추 없이 손잡이 위를 지나도 단면이 움직이지 않는다', () => {
    const bad: string[] = [];
    sectionMoves.length = 0;
    const h = bar.handle;
    h.dispatchEvent(pev('pointerdown', { id: 1, x: 500, y: 300, buttons: 1 }));
    h.dispatchEvent(pev('pointermove', { id: 1, x: 500, y: 260, buttons: 1 }));
    if (sectionMoves.join() !== '0,-40' || !h.classList.contains('dragging')) bad.push(`끌기(대조): [${sectionMoves}] · dragging ${h.classList.contains('dragging')}`);
    setHidden(true);
    if (h.classList.contains('dragging')) bad.push('숨어도 끄는 표시(dragging — 쥔 손 커서)가 남음');
    setHidden(false);
    h.dispatchEvent(pev('pointermove', { id: 1, x: 500, y: 200 }));
    if (sectionMoves.length !== 1) bad.push(`돌아와 단추 없이 지남: 단면 옮김 [${sectionMoves}] — 하나 그대로여야`);
    // 돌아온 뒤 새로 누르면 그대로 끈다(대조)
    h.dispatchEvent(pev('pointerdown', { id: 1, x: 500, y: 200, buttons: 1 }));
    h.dispatchEvent(pev('pointermove', { id: 1, x: 510, y: 200, buttons: 1 }));
    h.dispatchEvent(pev('pointerup', { id: 1, x: 510, y: 200 }));
    if (sectionMoves.at(-1) !== '10,0' || h.classList.contains('dragging')) bad.push(`돌아온 뒤 끌기: [${sectionMoves}] · dragging ${h.classList.contains('dragging')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('마우스로 끄던 분해 부품(코어가 맡긴 포인터): 숨으면 Esc처럼 취소(앞 자리로)하고, 돌아와 코어가 넘기는 단추 없는 움직임·떼기로 부품이 따라가거나 남지 않는다', () => {
    const bad: string[] = [];
    explodeLog.length = 0;
    const p = (x: number) => ({ pointerId: 1, x, y: 10 });
    const took = claimHook?.claim({ phase: 'drag', pointerId: 1, pointerType: 'mouse', button: 0, x: 10, y: 10, at: { x: 20, y: 10 }, pointers: 1, held: 0 });
    claimHook?.move(p(30));
    if (!took || explodeLog.join() !== 'move 20,10,move 30,10') bad.push(`끌기(대조): 맡음 ${took} · [${explodeLog}]`);
    setHidden(true);
    if (explodeLog.at(-1) !== 'end false') bad.push(`숨을 때: [${explodeLog}] — 끝에 취소(end false)`);
    setHidden(false);
    const n = explodeLog.length;
    claimHook?.move(p(80));
    claimHook?.end(p(80), 'up');
    if (explodeLog.length !== n) bad.push(`돌아온 뒤 코어가 넘긴 움직임·떼기: [${explodeLog.slice(n)}] — 0(따라감·남김 없음)`);
    // 돌아온 뒤 새로 끌면 그대로 끈다(대조)
    const again = claimHook?.claim({ phase: 'drag', pointerId: 1, pointerType: 'mouse', button: 0, x: 10, y: 10, at: { x: 25, y: 10 }, pointers: 1, held: 0 });
    claimHook?.end(p(25), 'up');
    if (!again || explodeLog.slice(n).join() !== 'move 25,10,end true') bad.push(`돌아온 뒤 끌기: 맡음 ${again} · [${explodeLog.slice(n)}]`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('반례: 끌지 않을 때 숨으면 쓰기·옮김·끝 0, 창 blur·keyup(291차 letGo)은 끄던 패널 손잡이를 끝내지 않는다(떼기가 와서 끝냄)', () => {
    const bad: string[] = [];
    sectionMoves.length = 0;
    explodeLog.length = 0;
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const widthWrites = (): string[] => writes.mock.calls.filter((c) => c[0] === KEY_W).map((c) => String(c[1]));
    try {
      const w0 = panelW();
      setHidden(true);
      setHidden(false);
      if (widthWrites().length || sectionMoves.length || explodeLog.length || panelW() !== w0) bad.push(`끌지 않을 때 숨음: 쓴 폭 [${widthWrites()}] · 단면 [${sectionMoves}] · 분해 [${explodeLog}] · 폭 「${w0}」 → 「${panelW()}」`);
      grip.dispatchEvent(pev('pointerdown', { id: 1, x: 500, buttons: 1 }));
      grip.dispatchEvent(pev('pointermove', { id: 1, x: 300, buttons: 1 }));
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' }));
      if (!inner().resizer.drag || !resizing() || widthWrites().length) bad.push(`창 blur·keyup이 끌기를 끝냄(장부 ${!!inner().resizer.drag} · 표시 ${resizing()} · 쓴 폭 [${widthWrites()}])`);
      grip.dispatchEvent(pev('pointerup', { id: 1, x: 300 }));
      if (inner().resizer.drag || resizing() || widthWrites().join() !== '240') bad.push(`떼기: 장부 ${!!inner().resizer.drag} · 표시 ${resizing()} · 쓴 폭 [${widthWrites()}] — 240 한 번`);
    } finally {
      writes.mockRestore();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
