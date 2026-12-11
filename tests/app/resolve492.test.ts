// @vitest-environment jsdom
/**
 * 492차: README 결정 거리 셋을 근거로 풀기(리드가 정함 — 사용자 지시 12-11 「근거는 찾아서 해결하고 멈추지말고 계속 차수 진행해」).
 * (가) 문맥 잃은 동안 인쇄 칸(gpucontext.ts — 리드 결정 12-11: 앱 사이 판단 맞춤, SKP 481과 같은 꼴): 잃은 동안만 3D 캔버스 바로 앞에 인쇄용 한 줄
 *     (글은 잃음 글, 10초 뒤엔 491차 할 일 글 — 새 원문 0, aria-hidden), 화면에서는 숨기고 인쇄 때만 그 줄을 찍고 빈 캔버스를 숨긴다(styles.css .gl-print-note).
 *     근거: MDN beforeprint 「인쇄에 낼 것은 @media print 규칙으로」(SKP 481이 읽은 글). 고치기 전: 잃은 동안 인쇄하면 빈 칸만 찍혀 까닭을 알 수 없었다.
 * (나) 분해 막대가 열리고 고른 것이 있을 때 가상 커서를 켠 3D 보기의 Enter(README 308차 결정 거리): 근거 WAI-ARIA APG 「Developing a Keyboard Interface」
 *     (초점 자리는 늘 하나이고 모든 동작은 그 자리에서 — 고르기는 Enter). 고친 뒤: 가상 커서가 켜져 있으면 3D 보기 Enter는 커서 자리 고르기(거리 칸은 그 칸에
 *     초점이 있을 때만), 커서가 꺼져 있으면 지금처럼 거리 칸(README 사용법). 고치기 전: 거리 칸으로 가 커서 고르기가 되지 않았다(shortcuts308 (바)가 고정).
 * (다) 최근 문서를 넣을 때 저장 공간이 참(README 289차 결정 거리): 근거 MDN Storage quotas and eviction criteria(자리를 넘으면 QuotaExceededError — try...catch,
 *     「Freeing up space by deleting data before storing new data is also recommended.」). 고친 뒤: 넣기가 QuotaExceededError면 같은 파일 밖 가장 오래된 항목부터
 *     하나씩 지우고 다시 넣는다(옛 항목을 다 지워도 새 파일 크기에 못 미치거나 다른 오류면 전처럼 남기지 않고 지우지 않음). 고치기 전: 남기지 않고 옛 항목 그대로.
 * 가짜 시계는 (가) 시험마다 걸고 거둔다(351차 격리). 기다림은 마감 안 조건뿐(ci-guard 13번). 앱 시계는 setupFiles가 파일 끝에 비운다(18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { CONTEXT_LOST_MESSAGE, CONTEXT_STUCK_MESSAGE, watchGraphicsContext } from '../../src/app/gpucontext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { translate } from '../../site/i18n.mjs';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const CSS = readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8');

// ───────────────────────── (가) 문맥 잃은 동안 인쇄 칸 ─────────────────────────

type Step = 'lose' | 'restore' | 'off' | number;
const NAME: Record<string, string> = { [CONTEXT_LOST_MESSAGE]: '잃음', [CONTEXT_STUCK_MESSAGE]: '할 일' };

/** 인쇄용 줄 셈: 수 · 글(이름) · 캔버스 바로 앞인지 · aria-hidden */
interface Note {
  n: number;
  text: string | null;
  before: boolean;
  hidden: string | null;
}

/** 듣기 두 가지와 감싸개 안 캔버스가 있는 가짜 뷰어 */
function contextSetup() {
  const lost = new Set<() => void>();
  const back = new Set<() => void>();
  const listen = (s: Set<() => void>) => (cb: () => void) => (s.add(cb), () => void s.delete(cb));
  const host = document.createElement('div');
  host.className = 'v3d';
  const canvas = document.createElement('canvas');
  host.append(canvas);
  document.body.append(host);
  const v = { onContextLost: listen(lost), onContextRestore: listen(back), canvas } as unknown as Parameters<typeof watchGraphicsContext>[0];
  const off = watchGraphicsContext(v, () => () => undefined);
  const run = (s: Step): void => {
    if (s === 'lose') for (const cb of lost) cb();
    else if (s === 'restore') for (const cb of back) cb();
    else if (s === 'off') off();
    else vi.advanceTimersByTime(s);
  };
  const note = (): Note => {
    const ps = document.querySelectorAll('.gl-print-note');
    const p = ps[0];
    return { n: ps.length, text: p ? (NAME[p.textContent ?? ''] ?? p.textContent) : null, before: !!p && p.nextElementSibling === canvas, hidden: p?.getAttribute('aria-hidden') ?? null };
  };
  return { run, note, done: () => host.remove() };
}

interface NoteCase {
  what: string;
  steps: Step[];
  note: Note;
}
const NONE: Note = { n: 0, text: null, before: false, hidden: null };
const LOST: Note = { n: 1, text: '잃음', before: true, hidden: 'true' };
const STUCK: Note = { n: 1, text: '할 일', before: true, hidden: 'true' };

/** 고친 뒤 인쇄용 줄이 서는 꼴(고치기 전 실패) */
const NOTE_FIXED: NoteCase[] = [
  { what: '잃음 — 캔버스 바로 앞에 잃음 글 한 줄(aria-hidden)', steps: ['lose'], note: LOST },
  { what: '잃고 9.9초 — 아직 잃음 글', steps: ['lose', 9_900], note: LOST },
  { what: '잃고 10초 — 491차 할 일 글로', steps: ['lose', 10_000], note: STUCK },
  { what: '할 일 글 뒤 다시 잃음 — 잃음 글로, 줄은 하나', steps: ['lose', 10_000, 'lose'], note: LOST },
  { what: '잃음이 거듭 와도 줄은 하나', steps: ['lose', 'lose', 'lose'], note: LOST },
];
/** 대조 — 전과 같음(줄 없음) */
const NOTE_SAME: NoteCase[] = [
  { what: '되찾음만 — 줄 없음', steps: ['restore'], note: NONE },
  { what: '잃고 되찾음 — 줄을 거둠', steps: ['lose', 'restore'], note: NONE },
  { what: '할 일 글 뒤 되찾음 — 줄을 거둠', steps: ['lose', 10_000, 'restore', 20_000], note: NONE },
  { what: '잃고 듣기를 풂 — 줄을 거둠', steps: ['lose', 'off', 20_000], note: NONE },
];

describe('(가) 문맥 잃은 동안 인쇄용 한 줄(492차 — 리드 결정 12-11, SKP 481 꼴)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const check = ({ steps, note }: NoteCase): void => {
    const s = contextSetup();
    try {
      for (const step of steps) s.run(step);
      expect(s.note()).toEqual(note);
    } finally {
      s.run('off');
      s.done();
    }
  };
  it.each(NOTE_FIXED)('$what', (c) => check(c));
  it.each(NOTE_SAME)('대조: $what', (c) => check(c));

  it('화면에서는 숨기고 인쇄 때만 그 줄을 찍고 뒤의 빈 캔버스를 숨긴다(styles.css — @media print)', () => {
    const blocks = [...CSS.matchAll(/@media([^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)];
    const screen = blocks.reduce((t, m) => t.replace(m[0], ''), CSS);
    const print = blocks
      .filter((m) => m[1]!.trim() === 'print')
      .map((m) => m[2])
      .join('\n');
    expect([
      /\.gl-print-note\s*\{\s*display:\s*none;\s*\}/.test(screen),
      /\.v3d > \.gl-print-note\s*\{[^}]*display:\s*block;/.test(print),
      /\.v3d > \.gl-print-note \+ canvas\s*\{[^}]*visibility:\s*hidden;/.test(print),
    ]).toEqual([true, true, true]);
  });

  it('대조: 줄 글은 이미 있는 원문 둘 — 네 언어 사전에 있다(새 원문 0)', () => {
    for (const msg of [CONTEXT_LOST_MESSAGE, CONTEXT_STUCK_MESSAGE]) for (const lang of ['en', 'ja', 'zh-CN', 'de']) expect(translate(msg, lang), lang).not.toMatch(/[가-힣]/);
  });
});

// ───────────────────────── (다) 최근 문서 — 저장 공간이 찼을 때 ─────────────────────────

/** 바이트 합이 한도를 넘으면 IndexedDB처럼 QuotaExceededError(DOMException)로 거절하는 메모리 저장소 */
class QuotaBackend implements RecentBackend {
  readonly rows = new Map<string, { e: RecentEntry; data: Blob }>();
  constructor(
    private readonly cap: number,
    private readonly fail: Error | null = null,
  ) {}
  async entries(): Promise<RecentEntry[]> {
    return [...this.rows.values()].map((r) => ({ ...r.e }));
  }
  async put(e: RecentEntry, data: Blob): Promise<void> {
    if (this.fail) throw this.fail;
    const used = [...this.rows.values()].filter((r) => r.e.id !== e.id).reduce((n, r) => n + r.data.size, 0);
    if (used + data.size > this.cap) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.rows.set(e.id, { e: { ...e }, data });
  }
  async touch(e: RecentEntry): Promise<void> {
    const r = this.rows.get(e.id);
    if (r) r.e = { ...e };
  }
  async data(id: string): Promise<Blob | null> {
    return this.rows.get(id)?.data ?? null;
  }
  async remove(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.rows.delete(id);
  }
  async clear(): Promise<void> {
    this.rows.clear();
  }
}

/** [이름, 바이트, 연 때, 분해 손질 있음] */
type Seed = [name: string, size: number, time: number, explode?: boolean];
interface RecentCase {
  what: string;
  cap: number;
  fail?: boolean;
  seed: Seed[];
  /** 넣을 파일 [이름, 바이트] */
  add: [name: string, size: number];
  /** 넣기 결과 · 남은 이름(새것부터) · 분해 손질이 남은 이름 */
  want: [ok: boolean, names: string[], explode: string[]];
}
const SEVEN: Seed[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n, i): Seed => [n, 12, i + 1]);
const EIGHT: Seed[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((n, i): Seed => [n, 12, i + 1]);

/** 고친 뒤 자리를 내고 남기는 꼴(고치기 전 실패) */
const RECENT_FIXED: RecentCase[] = [
  { what: '가득 참 — 가장 오래된 둘을 지우고 새 파일을 남김', cap: 100, seed: SEVEN, add: ['n', 30], want: [true, ['n', 'g', 'f', 'e', 'd', 'c'], []] },
  {
    what: '같은 파일을 다시 남길 때 가득 참 — 그 파일의 분해 손질은 지키고 다른 옛것을 지움',
    cap: 70,
    seed: [
      ['a', 20, 1],
      ['b', 20, 2],
      ['c', 20, 3],
      ['x', 20, 4, true],
    ],
    add: ['x', 20],
    want: [true, ['x', 'c', 'b'], ['x']],
  },
  {
    what: '가득 참 — 하나만 지워도 들어가면 하나만',
    cap: 60,
    seed: [
      ['a', 25, 1],
      ['b', 25, 2],
    ],
    add: ['n', 20],
    want: [true, ['n', 'b'], []],
  },
];
/** 대조 — 전과 같음 */
const RECENT_SAME: RecentCase[] = [
  {
    what: '자리 있음 — 지우지 않고 남김',
    cap: 1_000,
    seed: [
      ['a', 12, 1],
      ['b', 12, 2],
    ],
    add: ['n', 30],
    want: [true, ['n', 'b', 'a'], []],
  },
  {
    what: '자리 밖 다른 오류 — 남기지 않고 옛것 그대로',
    cap: 1_000,
    fail: true,
    seed: [
      ['a', 12, 1],
      ['b', 12, 2],
    ],
    add: ['n', 30],
    want: [false, ['b', 'a'], []],
  },
  {
    what: '옛것을 다 지워도 새 파일 크기에 못 미침 — 지우지 않고 남기지 않음',
    cap: 50,
    seed: [
      ['a', 12, 1],
      ['b', 12, 2],
    ],
    add: ['n', 40],
    want: [false, ['b', 'a'], []],
  },
  { what: '넘침 8개 — 가장 오래된 하나를 지움(있던 동작)', cap: 10_000, seed: EIGHT, add: ['n', 12], want: [true, ['n', 'h', 'g', 'f', 'e', 'd', 'c', 'b'], []] },
];

async function recentRun({ cap, fail, seed, add }: RecentCase): Promise<RecentCase['want']> {
  const b = new QuotaBackend(cap, fail ? new Error('IndexedDB') : null);
  for (const [name, size, time, explode] of seed)
    b.rows.set(`${name}:${size}`, { e: { id: `${name}:${size}`, name, size, time, ...(explode ? { explode: { moved: 1 } } : {}) }, data: new Blob([new Uint8Array(size)]) });
  const store = new RecentStore(b, () => 100);
  const ok = await store.add(add[0], new Blob([new Uint8Array(add[1])]));
  const list = await store.list();
  return [ok, list.map((e) => e.name), list.filter((e) => e.explode).map((e) => e.name)];
}

describe('(다) 최근 문서 — 저장 공간이 차면 옛 항목을 지워 자리를 냄(492차 — MDN Storage quotas 권고)', () => {
  it.each(RECENT_FIXED)('$what', async (c) => {
    expect(await recentRun(c)).toEqual(c.want);
  });
  it.each(RECENT_SAME)('대조: $what', async (c) => {
    expect(await recentRun(c)).toEqual(c.want);
  });
});

// ───────────────────────── (나) 분해 + 고른 것 + 가상 커서 Enter(실제 앱) ─────────────────────────

const LIMIT_MS = 5_000;

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(shortcuts308 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 키 한 번(keydown → keyup) — 보낸 keydown */
function press(t: EventTarget, key: string, o: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o });
  t.dispatchEvent(e);
  t.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true, ...o }));
  return e;
}

/** 메서드를 기록 가짜로(부른 뒤 원래 것) — done()으로 되돌린다 */
function spy(o: object, name: string): { calls: unknown[][]; done(): void } {
  const own = o as Record<string, unknown>;
  const had = Object.prototype.hasOwnProperty.call(own, name);
  const orig = own[name] as (...a: unknown[]) => unknown;
  const calls: unknown[][] = [];
  own[name] = (...a: unknown[]): unknown => {
    calls.push(a);
    return orig.apply(o, a);
  };
  return { calls, done: () => (had ? (own[name] = orig) : Reflect.deleteProperty(own, name)) };
}

interface EnterCase {
  what: string;
  /** 분해 막대 열기 */
  explode: boolean;
  /** 가상 커서 켜기(3D 보기에서 화살표) */
  cursor: boolean;
  /** Enter를 보낼 곳 */
  at: 'canvas' | 'body';
  /** [가상 커서 켬, 고르기 부른 수, 거리 칸에 초점, 3D 보기에 초점] */
  want: [cursor: boolean, picks: number, field: boolean, canvas: boolean];
}
/** 고친 뒤 가상 커서 자리 고르기가 되는 꼴(고치기 전 실패 — 308차 (바)가 고정한 겹침) */
const ENTER_FIXED: EnterCase[] = [{ what: '분해 + 고른 것 + 가상 커서 켬 — 3D 보기 Enter는 커서 자리 고르기(거리 칸 아님)', explode: true, cursor: true, at: 'canvas', want: [true, 1, false, true] }];
/** 대조 — 전과 같음 */
const ENTER_SAME: EnterCase[] = [
  { what: '분해 + 고른 것 + 가상 커서 꺼짐 — 3D 보기 Enter는 거리 칸', explode: true, cursor: false, at: 'canvas', want: [false, 0, true, false] },
  { what: '분해 + 고른 것 — 초점 없는 쪽(body) Enter는 거리 칸', explode: true, cursor: false, at: 'body', want: [false, 0, true, false] },
  { what: '분해 닫힘 + 고른 것 + 가상 커서 켬 — 커서 자리 고르기', explode: false, cursor: true, at: 'canvas', want: [true, 1, false, true] },
];

describe('(나) 실제 앱: 가상 커서를 켠 3D 보기 Enter는 커서 자리 몫(492차 — APG 초점 자리)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(shortcuts308과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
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
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openSample()).toBe(true);
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, shortcuts308과 같음) */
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
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const partKey = (): string => {
    const d = app.doc!;
    return d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
  };
  const inField = (): boolean => !!(document.activeElement as HTMLElement | null)?.classList.contains('explode-num');

  async function enterRun({ explode, cursor, at }: EnterCase): Promise<EnterCase['want']> {
    const v = app.viewer!;
    // 앞 시험이 켠 가상 커서를 끈다(3D 보기 Esc — 지울 것이 없으면 커서 끄기, 마감 안 조건)
    if (v.keyboardCursor) {
      v.canvas.focus();
      await until('가상 커서가 꺼지지 않음', () => (v.keyboardCursor ? (press(v.canvas, 'Escape', { code: 'Escape' }), false) : true));
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    app.selectKey(partKey());
    if (explode) {
      app.toggleExplode(true);
      await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
      app.setExplode(1);
    }
    await settle();
    if (cursor) {
      v.canvas.focus();
      press(v.canvas, 'ArrowUp', { code: 'ArrowUp' });
    }
    const on = !!v.keyboardCursor;
    const picks = spy(app, 'onPick');
    try {
      press(at === 'canvas' ? v.canvas : document.body, 'Enter', { code: 'Enter' });
      await settle();
      return [on, picks.calls.length, inField(), document.activeElement === v.canvas];
    } finally {
      picks.done();
      const inp = root.querySelector<HTMLInputElement>('.explode-num');
      if (inp && document.activeElement === inp) press(inp, 'Escape', { code: 'Escape' });
      if (explode) app.toggleExplode(false);
      app.selectKey(null);
      await settle();
    }
  }

  it.each(ENTER_FIXED)('$what', async (c) => {
    expect(await enterRun(c)).toEqual(c.want);
  });
  it.each(ENTER_SAME)('대조: $what', async (c) => {
    expect(await enterRun(c)).toEqual(c.want);
  });
});
