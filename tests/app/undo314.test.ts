// @vitest-environment jsdom
/**
 * 314차(재발 막기): 되돌리기 어려운 일·실수 회복 — 휴대폰 사용자는 작은 화면에서 옆 단추를 잘못 누른다(리드가 적어 둔 기준 — .runtime/r314 표).
 * (가) 잘못 누른 한 번으로 다시 만들 수 없는 사용자 자료(최근 문서의 파일 바이트·항목·분해 손질)가 말없이 사라지면 어김 — 최근 문서 ✕·「모두 지우기」,
 * (나) 고치는 꼴은 「…지웠습니다」 알림 + 「되돌리기」(있는 알림 동작 단추 꼴 — 10초(503차부터 24시간 — WCAG 2.2.1 20 Hour Exception), 올림·초점이면 멈춤), (다) 되돌리면 차례·크기·마지막 연 때·손질·바이트가 그대로,
 * 그 사이 다른 탭이 같은 파일을 다시 남겼으면 새것을 옛것으로 덮지 않음(266차 두 탭), (다-2) 「모두 지우기」 바이트 합이 한 파일 한도(RECENT_MAX_SIZE)를 넘으면
 * 바이트를 읽지 않고 되돌리기 없이 지금처럼, (라) 누를 자리 과녁, (마) 알림이 알림 칸(화면 낭독기)에 들고 새 원문이 사전 넷에, (바) 지우기·저장 꼴은 그대로
 * (읽지 못하면 알림 없이 지금처럼). 다시 열면 되는 것(보기·숨김·분해)·설정 하나 바꿈은 표에서 지킴.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, twotabs285 꼴): 최근 문서는 메모리 저장(RecentBackend — 일은 마이크로태스크로만, 바이트 읽기 data 셈).
 *   jsdom Blob에는 arrayBuffer가 없어(embed303·swupdate301과 같음) FileReader로 채운다(파일 끝에 되돌림). 시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 시각 안 조건(vi.waitFor·setTimeout/setImmediate 고리)과
 *   마이크로태스크만 비우는 고리(13번 예외). 18·19번: 가짜(Worker·캔버스·관찰자·matchMedia·Blob arrayBuffer)·감시·가짜 시계는 시험마다 finally와 파일 끝에서 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { recentId, RECENT_MAX_SIZE, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const LIMIT_MS = 5_000;
const HANGUL = /[가-힣]/;
/** 알림 동작 단추 글(있는 사전 열쇠)·새 원문 둘(✕는 파일 이름 틀 — 줄 여럿을 지워도 알림끼리 갈린다) */
const UNDO = '되돌리기';
const ONE = '{0}을(를) 최근 문서에서 지웠습니다.';
const ALL = '최근 문서를 모두 지웠습니다.';
const MB = 1024 * 1024;

/** 이 기기의 최근 문서 저장(메모리 — 일은 마이크로태스크로만). 파일 바이트 읽기(data)·지우기·비우기를 센다 */
const disk = { list: new Map<string, RecentEntry>(), data: new Map<string, Blob>(), reads: 0, removes: [] as string[][], clears: 0 };
const mem: RecentBackend = {
  entries: async () => [...disk.list.values()].map((e) => ({ ...e })),
  put: async (e, d) => {
    disk.list.set(e.id, { ...e });
    disk.data.set(e.id, d);
  },
  touch: async (e) => {
    if (disk.list.has(e.id)) disk.list.set(e.id, { ...e });
  },
  data: async (id) => {
    disk.reads++;
    return disk.data.get(id) ?? null;
  },
  remove: async (ids) => {
    disk.removes.push([...ids]);
    for (const id of ids) {
      disk.list.delete(id);
      disk.data.delete(id);
    }
  },
  clear: async () => {
    disk.clears++;
    disk.list.clear();
    disk.data.clear();
  },
};

/** 새것부터 a·b·c(바이트 수가 다르고 b에 분해 손질), 바이트는 줄마다 다른 값. sizes면 항목 크기만 그 값(바이트는 작게 — 합 셈 시험) */
const T0 = Date.UTC(2026, 11, 3, 9, 0, 0);
const FIX: [name: string, n: number, explode?: unknown][] = [
  ['a314.stp', 5],
  ['b314.stp', 7, { v: 1, axes: { x: [['p', 1, 2, 3]] } }],
  ['c314.stp', 9],
];
const idOf = (k: number, sizes?: number[]): string => recentId(FIX[k]![0], sizes?.[k] ?? FIX[k]![1]);
function seed(sizes?: number[]): void {
  disk.list.clear();
  disk.data.clear();
  disk.reads = 0;
  disk.removes = [];
  disk.clears = 0;
  FIX.forEach(([name, n, explode], k) => {
    const id = idOf(k, sizes);
    disk.list.set(id, { id, name, size: sizes?.[k] ?? n, time: T0 - k * 60_000, ...(explode ? { explode } : {}) });
    disk.data.set(id, new Blob([new Uint8Array(n).map((_, i) => (k * 31 + i) & 255)]));
  });
}
const bytesOf = async (b: Blob | undefined): Promise<number[] | null> => (b ? [...new Uint8Array(await b.arrayBuffer())] : null);
/** 저장 전체(항목 — id 차례, 바이트·꼴 포함)를 글로 */
async function snapshot(): Promise<string> {
  const out: unknown[] = [];
  for (const e of [...disk.list.values()].sort((x, y) => x.id.localeCompare(y.id))) out.push({ ...e, bytes: await bytesOf(disk.data.get(e.id)), type: disk.data.get(e.id)?.type });
  return JSON.stringify(out);
}
/** 마이크로태스크만 비운다(메모리 저장·다시 그리기·알림은 마이크로태스크로만 — ci-guard 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}

/** 해석 워커 대신(시작 화면만 — 받기만) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽고 바꾼다) */
interface Inner {
  recent: RecentStore;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('314차 실제 앱: 잘못 누른 최근 문서 ✕·「모두 지우기」를 「되돌리기」로 되살리고, 큰 합은 읽지 않으며, 지우기 꼴은 그대로', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    ab: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(twotabs285와 같은 목록)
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
    if (!saved.ab)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start. jsdom에는 IndexedDB가 없어 최근 문서는 메모리 저장으로(start가 처음 그리기 전에)
    seed();
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await vi.waitFor(() => {
      if (!root.querySelector('.toasts')) throw new Error('알림 칸 없음');
    }, { timeout: LIMIT_MS, interval: 10 });
  });

  afterAll(async () => {
    closeMenu();
    closeDialog();
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    vi.useRealTimers();
    vi.restoreAllMocks();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (saved.ab) Object.defineProperty(Blob.prototype, 'arrayBuffer', saved.ab);
    else Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    await mem.clear();
  });

  const rows = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.recent-list > .recent-row')];
  const names = (): string[] => rows().map((r) => r.querySelector('.recent-name')?.textContent ?? '');
  const delOf = (name: string): HTMLButtonElement | null | undefined => rows().find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del');
  const clearBtn = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('.recent-clear')!;
  /** 「되돌리기」 동작 단추가 든 알림 */
  const undoToast = (): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>('.toasts > .toast')].find((t) => t.querySelector('.toast-act')?.textContent === UNDO);
  const actOf = (t: HTMLElement): HTMLButtonElement => t.querySelector<HTMLButtonElement>('.toast-act')!;
  /** 조건이 설 때까지(마감 ms — 서면 true, 넘으면 false: 어긴 것 목록에 넣으려고 던지지 않는다) */
  async function within(ok: () => boolean, ms = 2_000): Promise<boolean> {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) return false;
      await new Promise((r) => setTimeout(r, 10));
    }
    return true;
  }
  /** 알림 닫고 저장을 처음 셋으로 되돌려 다시 그림 */
  async function reset(sizes?: number[]): Promise<void> {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    seed(sizes);
    await inner.refreshRecent();
  }
  /** 어긴 것 목록을 한 번에(비어야 통과) */
  const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

  it('(가)(나)(다)(마)(바) ✕ 한 번: 지운 뒤 「{0}을(를) 최근 문서에서 지웠습니다.」 + 「되돌리기」(알림 칸 role=status, 설명 = 그 알림 글) — 누르면 차례·크기·마지막 연 때·손질·바이트 그대로', async () => {
    await reset();
    const bad: string[] = [];
    const before = await snapshot();
    const order = names();
    const [b] = FIX[1]!;
    delOf(b)?.click();
    if (!(await within(() => names().length === 2))) bad.push(`✕ 뒤 목록이 다시 그려지지 않음: ${names().join()}`);
    if (JSON.stringify(disk.removes) !== JSON.stringify([[idOf(1)]]) || disk.clears) bad.push(`(바) 지우기 꼴: remove ${JSON.stringify(disk.removes)}·clear ${disk.clears} — 바람 remove [[${idOf(1)}]] 한 번`);
    if (!(await within(() => !!undoToast()))) bad.push('(가)(나) ✕ 뒤 「되돌리기」 알림이 없음 — 파일 바이트·항목·손질이 말없이 사라짐');
    const t = undoToast();
    if (t) {
      const msg = t.children[1];
      if (!msg?.textContent?.includes(b) || !msg.textContent.includes('을(를) 최근 문서에서 지웠습니다.')) bad.push(`(마) 알림 글: 「${msg?.textContent}」 — 파일 이름과 「…최근 문서에서 지웠습니다.」`);
      if (t.getAttribute('role') !== 'status' || t.parentElement?.getAttribute('aria-live') !== 'polite') bad.push(`(마) 알림 칸: role ${t.getAttribute('role')}·aria-live ${t.parentElement?.getAttribute('aria-live')}`);
      if (!msg?.id || actOf(t).getAttribute('aria-describedby') !== msg.id) bad.push('(마) 「되돌리기」 설명이 그 알림 글이 아님(313차)');
      actOf(t).click();
      if (!(await within(() => names().length === 3))) bad.push(`되돌린 뒤 목록: ${names().join()}`);
      await drain();
      if (JSON.stringify(names()) !== JSON.stringify(order)) bad.push(`(다) 되돌린 뒤 차례 ${names().join()} — 앞 ${order.join()}`);
      const after = await snapshot();
      if (after !== before) bad.push(`(다) 되돌린 뒤 저장 ${after}\n  — 앞 ${before}`);
      if (undoToast()) bad.push('되돌린 뒤에도 알림이 남음');
    }
    none(bad);
  }, 20_000);

  it('(가)(다) 「모두 지우기」 한 번: 지운 뒤 「최근 문서를 모두 지웠습니다.」 + 「되돌리기」 — 누르면 셋 모두 차례·손질·바이트 그대로(바이트 읽기는 셋)', async () => {
    await reset();
    const bad: string[] = [];
    const before = await snapshot();
    const order = names();
    clearBtn().click();
    if (!(await within(() => names().length === 0))) bad.push(`모두 지우기 뒤 목록: ${names().join()}`);
    if (disk.clears !== 1 || disk.removes.length) bad.push(`(바) 지우기 꼴: clear ${disk.clears}·remove ${JSON.stringify(disk.removes)} — 바람 clear 한 번`);
    if (!(await within(() => !!undoToast()))) bad.push('(가)(나) 모두 지우기 뒤 「되돌리기」 알림이 없음 — 셋의 바이트·손질이 말없이 사라짐');
    const t = undoToast();
    if (t) {
      if (t.children[1]?.textContent !== ALL) bad.push(`(마) 알림 글: 「${t.children[1]?.textContent}」 — 바람 「${ALL}」`);
      if (disk.reads !== 3) bad.push(`바이트 읽기 ${disk.reads} — 바람 3(지우기 전 셋)`);
      actOf(t).click();
      if (!(await within(() => names().length === 3))) bad.push(`되돌린 뒤 목록: ${names().join()}`);
      await drain();
      if (JSON.stringify(names()) !== JSON.stringify(order)) bad.push(`(다) 되돌린 뒤 차례 ${names().join()} — 앞 ${order.join()}`);
      const after = await snapshot();
      if (after !== before) bad.push(`(다) 되돌린 뒤 저장 ${after}\n  — 앞 ${before}`);
      if (root.querySelector<HTMLElement>('section.recent')?.hidden) bad.push('되돌린 뒤 최근 문서 카드가 숨은 채');
    }
    none(bad);
  }, 20_000);

  // 503차(WCAG 2.2.1 — 되살리는 다른 길이 없는 알림이라 그 알림이 기준에 걸림): 10초 → 20시간 넘음(20 Hour Exception — 24시간, remain503)
  it('(나) 되돌리기 없이 시간이 지나면: 알림은 10초·20시간에도 남고 24시간 뒤 닫히며 지운 것은 지금처럼 지운 그대로(가짜 시계)', async () => {
    await reset();
    const bad: string[] = [];
    const [a] = FIX[0]!;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      delOf(a)?.click();
      // 바이트 읽기(FileReader — setImmediate)·지우기·다시 그리기는 가짜 시계 밖: setImmediate 고리로 마감 시각까지(Date는 진짜)
      const end = Date.now() + LIMIT_MS;
      while (!(undoToast() && names().length === 2) && Date.now() < end) await new Promise((r) => setImmediate(r));
      const t = undoToast();
      if (!t) bad.push('✕ 뒤 「되돌리기」 알림이 없음');
      else {
        vi.advanceTimersByTime(10_000);
        if (!t.isConnected) bad.push('10초에 닫힘 — 되살리는 다른 길이 없어 2.2.1(20시간 넘음)');
        vi.advanceTimersByTime(20 * 60 * 60 * 1000 - 10_000);
        if (!t.isConnected) bad.push('20시간에 닫힘');
        vi.advanceTimersByTime(4 * 60 * 60 * 1000 - 1);
        if (!t.isConnected) bad.push('24시간 전에 닫힘');
        vi.advanceTimersByTime(1);
        if (t.isConnected) bad.push('24시간 뒤에도 남음');
      }
      await drain();
      if (disk.list.has(idOf(0)) || disk.data.has(idOf(0)) || names().includes(a)) bad.push(`시간이 지난 뒤 저장 ${[...disk.list.keys()].join()}·목록 ${names().join()} — 지운 그대로여야`);
    } finally {
      vi.useRealTimers();
    }
    none(bad);
  }, 20_000);

  it('(다) 두 탭: 지운 뒤 다른 탭이 같은 파일을 다시 남겼으면 「되돌리기」가 새것(시각·손질·바이트)을 옛것으로 덮지 않고 나머지만', async () => {
    await reset();
    const bad: string[] = [];
    const [a, size] = FIX[0]!;
    const id = idOf(0);
    delOf(a)?.click();
    if (!(await within(() => !!undoToast() && names().length === 2))) bad.push('✕ 뒤 「되돌리기」 알림이 없음');
    // 다른 탭 B가 같은 파일을 다시 남김(더 늦은 시각·다른 손질·다른 바이트)
    const other: RecentEntry = { id, name: a, size, time: T0 + 3_600_000, explode: { v: 1, axes: { y: [['q', 4, 5, 6]] } } };
    disk.list.set(id, { ...other });
    disk.data.set(id, new Blob([new Uint8Array([9, 9, 9, 9, 9])]));
    const t = undoToast();
    if (t) {
      actOf(t).click();
      expect(await within(() => !undoToast())).toBe(true);
      await drain();
      await inner.refreshRecent();
      if (JSON.stringify(disk.list.get(id)) !== JSON.stringify(other)) bad.push(`다른 탭 항목을 덮음: ${JSON.stringify(disk.list.get(id))} — 바람 ${JSON.stringify(other)}`);
      const bytes = await bytesOf(disk.data.get(id));
      if (JSON.stringify(bytes) !== '[9,9,9,9,9]') bad.push(`다른 탭 바이트를 덮음: ${JSON.stringify(bytes)}`);
      if (JSON.stringify(names()) !== JSON.stringify(FIX.map(([n]) => n))) bad.push(`목록 ${names().join()}`);
    }
    none(bad);
  }, 20_000);

  it(`(다-2) 「모두 지우기」 바이트 합이 한 파일 한도(${RECENT_MAX_SIZE / MB} MB)를 넘으면 바이트를 읽지 않고(data 0) 되돌리기 없이 지금처럼 모두 지우고, 한 줄 ✕(한도 안)는 읽어 되돌린다`, async () => {
    const bad: string[] = [];
    const big = [25 * MB, 25 * MB, 25 * MB];
    await reset(big);
    clearBtn().click();
    if (!(await within(() => names().length === 0))) bad.push(`모두 지우기 뒤 목록: ${names().join()}`);
    await drain();
    if (disk.reads) bad.push(`(다-2) 합 75 MB인데 바이트 ${disk.reads}번 읽음 — 0이어야(휴대폰 탭 메모리)`);
    if (undoToast()) bad.push('(다-2) 합이 한도를 넘는데 「되돌리기」 알림');
    if (disk.clears !== 1 || disk.list.size || disk.data.size) bad.push(`(바) 지금처럼 모두 지움: clear ${disk.clears}·남은 항목 ${disk.list.size}·바이트 ${disk.data.size}`);
    // 한 줄은 한도(한 파일 최대) 안 — 읽어 두고 되돌린다
    await reset(big);
    delOf(FIX[2]![0])?.click();
    if (!(await within(() => !!undoToast() && names().length === 2))) bad.push('한 줄 ✕(25 MB) 뒤 「되돌리기」 알림이 없음');
    else if (disk.reads !== 1) bad.push(`한 줄 ✕ 바이트 읽기 ${disk.reads} — 바람 1`);
    none(bad);
  }, 20_000);

  it('(바) 바이트를 읽지 못하면(저장해 둔 바이트 없음) 알림 없이 지금처럼 지우고, 잡히지 않은 거부가 없다', async () => {
    await reset();
    const bad: string[] = [];
    const [c] = FIX[2]!;
    disk.data.delete(idOf(2));
    delOf(c)?.click();
    if (!(await within(() => names().length === 2))) bad.push(`✕ 뒤 목록: ${names().join()}`);
    await drain();
    if (undoToast()) bad.push('읽지 못했는데 「되돌리기」 알림');
    if (JSON.stringify(disk.removes) !== JSON.stringify([[idOf(2)]]) || disk.list.has(idOf(2))) bad.push(`지금처럼 지우지 않음: remove ${JSON.stringify(disk.removes)}`);
    none(bad);
  }, 20_000);

  it('(라)(마) 누를 자리 과녁(✕ 26px·손가락 44px, 모두 지우기 30·44px — 24px 넘음)과 다섯 언어: 새 원문 둘·「되돌리기」가 사전 넷에 한글 없이(틀 칸 {0} 그대로)', () => {
    const bad: string[] = [];
    const css = read('src/app/styles.css');
    const sizes: [string, RegExp][] = [
      ['✕(.icon-btn 26px)', /\n\.icon-btn \{[^}]*\bwidth: 26px;[^}]*\bheight: 26px;/],
      ['손가락 화면 최근 문서 ✕ 44px', /\.recent \.recent-del \{\s*width: 44px;\s*height: 44px;/],
      ['모두 지우기 30px', /\n\.recent-clear \{[^}]*min-height: 30px;/],
      ['손가락 화면 모두 지우기 44px', /\n {2}\.recent-clear \{\s*min-height: 44px;/],
    ];
    for (const [what, re] of sizes) if (!re.test(css)) bad.push(`(라) ${what} 꼴이 없음`);
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      const cat = JSON.parse(read(`site/locales/${lang}.json`)) as Record<string, string>;
      for (const k of [ONE, ALL, UNDO]) {
        const v = cat[k];
        if (!v || HANGUL.test(v)) bad.push(`(마) ${lang} 「${k}」: ${v ?? '없음'}`);
        else if (k === ONE && !v.includes('{0}')) bad.push(`(마) ${lang} 「${k}」 틀 칸 {0} 없음: ${v}`);
      }
    }
    none(bad);
  });

  it('잡히지 않은 약속 거부·예외가 없다', async () => {
    await drain();
    expect(uncaught).toEqual([]);
  });
});
