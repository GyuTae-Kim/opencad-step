// @vitest-environment jsdom
/**
 * 373차(SKP 379차 꼴 — 작업자가 고름): 손가락을 누른 채 탭이 숨으면(앱 바꾸기·화면 끔) 브라우저는 그 손가락의 pointercancel·pointerup을 보내지 않는다.
 * 그래서 앱 쪽 누름 장부가 남았다 — 3D 보기 정밀 조준·길게 누르기(aim.ts TouchAim: 손가락 장부·조준·작업 메뉴 시계)는 돌아온 뒤 한 손가락 누르기를
 * 둘째 손가락으로 읽어 조준·길게 누르기가 죽고(손가락은 누를 때마다 새 번호라 영영) 옛 손가락을 코어에 다시 누른 것으로 알렸으며, 시계는 숨은 동안 울려
 * 십자선·작업 메뉴를 띄웠다. 나무 줄 길게 누르기(treeview.ts)도 숨은 동안 시계가 울려 작업 메뉴를 열었다.
 * 고친 뒤: 앱의 탭 숨김 듣개(283차 — 새 듣개 0)가 숨을 때 두 장부를 비우고, 정밀 조준은 누르고 있던 손가락마다 코어에 pointercancel을 보내 잊게 한다.
 * 실제 앱(StepApp 생성자 + start — 탭 숨김 듣개)에 정밀 조준(실제 TouchAim — 가짜 캔버스 위)과 나무 조각(실제 treeview — 앱의 뷰어 조각 자리)을 넣어 본다.
 * 반례: 누른 것 없이·뗀 뒤 숨으면 코어에 보내는 것 0 · 창 blur·keyup(291차 letGo 길)은 누름을 비우지 않는다.
 * ci-guard 18·19번: 가짜(document.hidden·Worker)와 가짜 시계는 시험마다 finally·파일 끝에 되돌린다(앱 시계는 공용 설정이 비운다). 13번: 기다림은 가짜 시계로만.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIM_HOLD_MS, HOLD_MENU_MS, TouchAim, touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { Fmt } from '../../src/app/display';
import { createDoc, type ProductNode } from '../../src/app/doc';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PV from '../../src/app/panelview';
import type { ParseResult } from '../../src/app/protocol';
import * as TV from '../../src/app/treeview';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

/** 아무것도 하지 않는 워커(start가 미리 띄우는 해석 워커 — jsdom에는 Worker가 없다) */
class IdleWorker {
  onmessage: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

/** 이 파일 동안 탭 숨김 상태(문서 hidden을 덮어 읽는다 — hiddentab283 꼴) */
let hidden = false;
function setHidden(on: boolean): void {
  hidden = on;
  document.dispatchEvent(new Event('visibilitychange'));
}

let root: HTMLElement;
let app: StepApp;
let wrap: HTMLElement;
let canvas: HTMLCanvasElement;
let layer: HTMLElement;
let aim: TouchAim;
const mode = { enabled: false };
/** 작업 메뉴 길게 누르기를 받은 손가락 */
const holds: number[] = [];
/** 시험이 보낸 사건(코어로 넘긴 것만 따로 세려고) */
const sent = new WeakSet<Event>();
/** 정밀 조준이 코어(캔버스)에 보낸 사건 「종류 손가락」 */
const relayed: string[] = [];

/** 캔버스에 터치 사건(앱이 받는 차례 — 캔버스 부모의 캡처 단계에서 TouchAim이 먼저) */
function touch(type: string, id: number): void {
  const e = touchPointerEvent(type, id, 100, 100);
  sent.add(e);
  canvas.dispatchEvent(e);
}

beforeAll(async () => {
  g.Worker = IdleWorker;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = new StepApp(root);
  await app.start();
  wrap = document.createElement('div');
  canvas = document.createElement('canvas');
  layer = document.createElement('div');
  wrap.append(canvas, layer);
  document.body.append(wrap);
  for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(t, (e) => void (sent.has(e) || relayed.push(`${t} ${(e as PointerEvent).pointerId}`)));
  aim = new TouchAim(canvas, { enabled: () => mode.enabled, layer, onHold: (_x, _y, id) => (holds.push(id), true) });
  // 앱이 뷰어 조각을 받은 뒤의 자리(prepareViewer — this.aim·this.ent)
  const inner = app as unknown as { aim: TouchAim | null; ent: unknown };
  inner.aim = aim;
  inner.ent = TV;
});
afterAll(() => {
  aim?.dispose();
  wrap?.remove();
  root?.remove();
  Reflect.deleteProperty(document, 'hidden');
  g.Worker = saved.worker;
});

const reticle = (): HTMLElement => layer.querySelector<HTMLElement>('.aim-reticle')!;

describe('373차: 누른 채 탭이 숨어도 앱 누름 장부가 남지 않는다', () => {
  it('3D 보기 작업 메뉴 길게 누르기: 숨은 동안 메뉴가 뜨지 않고 코어도 그 손가락을 잊으며, 돌아온 뒤 한 손가락 길게 누르기가 다시 메뉴를 연다', () => {
    const bad: string[] = [];
    mode.enabled = false;
    holds.length = 0;
    relayed.length = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      touch('pointerdown', 11);
      setHidden(true);
      vi.advanceTimersByTime(HOLD_MENU_MS * 4);
      if (holds.length) bad.push(`숨은 동안 작업 메뉴: [${holds}]`);
      if (relayed.join() !== 'pointercancel 11') bad.push(`숨을 때 코어에 보낸 것: [${relayed}] — 그 손가락 pointercancel 하나`);
      setHidden(false);
      holds.length = 0;
      relayed.length = 0;
      touch('pointerdown', 12);
      vi.advanceTimersByTime(HOLD_MENU_MS);
      if (holds.join() !== '12') bad.push(`돌아온 뒤 길게 누르기: [${holds}] — 12 하나(옛 손가락 탓에 둘째로 읽히면 0)`);
      // 받은 길게 누르기는 그 손가락을 코어가 잊게 할 뿐 — 옛 손가락을 다시 누른 것으로 알림(pointerdown 11) 0
      if (relayed.join() !== 'pointercancel 12') bad.push(`돌아온 뒤 코어에 보낸 것: [${relayed}]`);
      touch('pointerup', 12);
    } finally {
      vi.useRealTimers();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('정밀 조준(측정·면 고르기): 누른 채 숨으면 숨은 동안 조준이 시작되지 않고, 조준 중 숨으면 십자선·미리 보기를 거두며, 돌아온 뒤 한 손가락으로 다시 조준한다', () => {
    const bad: string[] = [];
    mode.enabled = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      touch('pointerdown', 21);
      setHidden(true);
      vi.advanceTimersByTime(AIM_HOLD_MS * 4);
      if (aim.aiming || !reticle().hidden) bad.push('숨은 동안 정밀 조준이 시작됨(십자선)');
      setHidden(false);
      touch('pointerdown', 22);
      vi.advanceTimersByTime(AIM_HOLD_MS);
      if (!aim.aiming) bad.push('돌아온 뒤 한 손가락 길게 누르기로 조준이 시작되지 않음(옛 손가락 탓에 둘째로 읽힘)');
      // 조준 중에 숨음: 십자선을 감추고 코어 미리 보기를 지우고(pointerleave) 그 손가락 취소 — 돌아와서 새 손가락이 첫 손가락
      relayed.length = 0;
      setHidden(true);
      if (aim.aiming || !reticle().hidden) bad.push('조준 중 숨어도 십자선이 남음');
      if (relayed.join() !== 'pointerleave 22,pointercancel 22') bad.push(`조준 중 숨을 때 코어에 보낸 것: [${relayed}]`);
      setHidden(false);
      touch('pointerdown', 23);
      vi.advanceTimersByTime(AIM_HOLD_MS);
      if (!aim.aiming) bad.push('조준 중 숨었다 돌아온 뒤 다시 조준이 시작되지 않음');
      relayed.length = 0;
      touch('pointerup', 23);
      // 떼면 십자선 자리를 누른 것으로(그 손가락만 — 옛 손가락 22 없음)
      if (aim.aiming || relayed.join() !== 'pointerleave 23,pointerdown 23,pointerup 23') bad.push(`조준을 떼었을 때: 조준 ${aim.aiming} · [${relayed}]`);
    } finally {
      vi.useRealTimers();
      mode.enabled = false;
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('반례: 누른 것 없이·뗀 뒤 숨으면 코어에 보내는 것 0, 창 blur·keyup(291차 letGo)은 누름을 비우지 않는다', () => {
    const bad: string[] = [];
    mode.enabled = false;
    holds.length = 0;
    relayed.length = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      setHidden(true);
      setHidden(false);
      if (relayed.length) bad.push(`누른 것 없이 숨음: 코어에 보낸 것 [${relayed}]`);
      touch('pointerdown', 31);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' }));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      if (holds.join() !== '31') bad.push(`창 blur·keyup 뒤 길게 누르기: [${holds}] — 31 하나`);
      touch('pointerup', 31);
      relayed.length = 0;
      setHidden(true);
      setHidden(false);
      if (relayed.length) bad.push(`뗀 뒤 숨음: 코어에 보낸 것 [${relayed}]`);
    } finally {
      vi.useRealTimers();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('나무 줄 길게 누르기: 누른 채 숨으면 숨은 동안 작업 메뉴가 뜨지 않고, 돌아온 뒤 길게 누르기는 그대로 연다', () => {
    const bad: string[] = [];
    const calls: string[] = [];
    const part = (p: number): ProductNode => ({ name: `part-${p}`, productId: `pp-${p}`, instance: `p${p}`, meshIds: [`mesh-${p}`], children: [] });
    const products = [{ name: 'asm', productId: 'asm', meshIds: [], children: [part(1), part(2)] }];
    const d = createDoc('hold373.stp', 1, { scene: { meshes: [], lines: [], meta: { products } }, ms: 1 } as unknown as ParseResult);
    const host = new Proxy(
      {
        measuring: false,
        measureKind: 'points',
        touch: true,
        multiPick: false,
        fmt: new Fmt('mm'),
        isVisible: () => true,
        groups: () => [],
        selectKey: (k: string | null) => void (d.selKey = k),
        openContextMenu: () => void calls.push('menu'),
      } as Record<string, unknown>,
      { get: (t, k) => (k in t ? t[k as string] : () => undefined) },
    ) as unknown as PanelHost;
    const panel = new Panel(host);
    panel.kit = { ...TV, ...PV };
    document.body.append(panel.el);
    const body = panel.el.querySelector<HTMLElement>('.panel-body')!;
    Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 280 });
    panel.show(d);
    const row = panel.el.querySelector<HTMLElement>('.tree-row');
    const on = (type: string, id: number): void => void row?.dispatchEvent(touchPointerEvent(type, id, 40, 60));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      if (!row) bad.push('나무 줄 없음(시험 차림)');
      on('pointerdown', 41);
      setHidden(true);
      vi.advanceTimersByTime(HOLD_MENU_MS * 4);
      if (calls.length) bad.push(`숨은 동안 작업 메뉴: [${calls}]`);
      setHidden(false);
      on('pointerdown', 42);
      vi.advanceTimersByTime(HOLD_MENU_MS);
      on('pointerup', 42);
      if (calls.join() !== 'menu') bad.push(`돌아온 뒤 길게 누르기: [${calls}] — 메뉴 하나`);
    } finally {
      vi.useRealTimers();
      panel.el.remove();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
