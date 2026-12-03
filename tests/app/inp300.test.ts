// @vitest-environment jsdom
/**
 * 300차(재발 막기): 긴 동기 일이 입력을 막는 자리 — 큰 모형에서 누름·키 반응(INP).
 * - 큰 모형 재기(INP300_BIG=1일 때만 — 로컬 한 번, CI는 건너뜀): 부품 1만(하위 조립 100 × 부품 100, 부품마다 바디 둘 — 그물 2만, 모두 펼치면 나무 줄 3만)을
 *   실제 앱(jsdom, 실제 코어·가짜 WebGL2, 해석은 합성 장면을 돌려주는 가짜 Worker)으로 한 번 열고 입력마다 동기 시간·뒤따르는 가장 긴 일·그 안 코어 시간을 잰다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 DOM 조용함(마감). 18·19번: 바꾼 전역은 파일 끝에서 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Viewer3d } from 'opencad-viewer3d';
import type { Scene3d } from 'opencad-viewer3d/types';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { createDoc, docStatus, selectionItemIds, type ProductNode, type StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { selectionSize } from '../../src/app/measure';
import { closeMenu } from '../../src/app/menu';
import { physProps } from '../../src/app/physics';
import type { ParseResult } from '../../src/app/protocol';
import { filterRows, visibleRows } from '../../src/app/tree';
import { fake2d, fakeGL } from './fakeview';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 상자 하나(정점 8 · 삼각형 12) */
const BOX_P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
const BOX_I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

/** 합성 조립: 뿌리 → 하위 조립 mods개 → 부품 per개(부품마다 바디 bodies개 — 상자) */
function bigResult(mods: number, per: number, bodies: number): ParseResult {
  const meshes: Scene3d['meshes'] = [];
  const part = (m: number, p: number): Record<string, unknown> => {
    const ids: string[] = [];
    for (let b = 1; b <= bodies; b++) {
      const id = `m${m}-p${p}-b${b}`;
      ids.push(id);
      meshes.push({ id, name: `part-${m}-${p}`, positions: Float32Array.from(BOX_P), indices: Uint32Array.from(BOX_I), color: [0.7, 0.7, 0.7, 1], closed: true, origin: [p * 3 + b * 1.2, m * 3, 0] } as Scene3d['meshes'][number]);
    }
    return { name: `part-${m}-${p}`, productId: `P-${m}-${p}`, meshIds: ids, children: [] };
  };
  const products = [
    { name: 'asm', productId: 'asm', meshIds: [], children: Array.from({ length: mods }, (_, i) => ({ name: `mod-${i + 1}`, productId: `M-${i + 1}`, meshIds: [], children: Array.from({ length: per }, (_, j) => part(i + 1, j + 1)) })) },
  ];
  const productCounts = [{ name: 'asm', productId: 'asm', instances: 1 }];
  const scene = { meshes, lines: [], units: 'mm', warnings: [], meta: { products, productCounts, schema: ['AUTOMOTIVE_DESIGN'] } } as unknown as Scene3d;
  return { scene, ms: 1 } as ParseResult;
}

/** 해석 워커 대신: 'parse'에 합성 장면(next)을 돌려준다 */
const W: { next: ParseResult | null } = { next: null };
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string }): void {
    setTimeout(() => {
      if (m.type === 'parse') this.onmessage?.({ data: { id: m.id, type: 'done', result: W.next } });
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 실제 앱 세우기·치우기(storedvalues299 꼴) */
function appHarness() {
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  let root: HTMLElement | null = null;
  let unlocalize: (() => void) | null = null;
  return {
    async up(): Promise<StepApp> {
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
      const app = new StepApp(root);
      unlocalize = await installLocalization(root);
      await app.start();
      await settle();
      return app;
    },
    down(): void {
      closeMenu();
      closeDialog();
      unlocalize?.();
      root?.remove();
      (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
      Element.prototype.getBoundingClientRect = saved.rect;
      g.ResizeObserver = saved.ro;
      g.matchMedia = saved.mm;
      g.Worker = saved.worker;
    },
  };
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 30 s — ci-guard 13번) — extra ms는 먼저 기다린다(160 ms 늦춤 등) */
async function settle(extra = 0): Promise<void> {
  if (extra) await new Promise((r) => setTimeout(r, extra));
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 30_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  } finally {
    mo.disconnect();
  }
}

/** 앱 사사로운 칸 */
const priv = (a: StepApp): Record<string, unknown> => a as unknown as Record<string, unknown>;
const body = (a: StepApp): HTMLElement => (priv(a).panel as { body: HTMLElement }).body;
const row = (a: StepApp, key: string): HTMLElement | null => body(a).querySelector<HTMLElement>(`.tree-row[data-key="${key}"]`);

// ───────────────────────── 일의 수(재발 막기 — CI에서도 돈다, 시간 문턱 없음) ─────────────────────────

/** 그물마다 indices 읽기 수(값은 그대로 — 읽을 때마다 센다) */
function tapIndices(meshes: readonly Scene3d['meshes'][number][]): Map<string, number> {
  const reads = new Map<string, number>();
  for (const m of meshes) {
    const I = m.indices;
    reads.set(m.id, 0);
    Object.defineProperty(m, 'indices', { configurable: true, enumerable: true, get: () => (reads.set(m.id, reads.get(m.id)! + 1), I) });
  }
  return reads;
}
const total = (reads: Map<string, number>, keep: (id: string) => boolean = () => true): number => [...reads].reduce((s, [id, n]) => s + (keep(id) ? n : 0), 0);
/** 같은 값인지(NaN·-0까지 vitest toEqual 꼴) */
const same = (a: unknown, b: unknown): boolean => {
  try {
    expect(a).toEqual(b);
    return true;
  } catch {
    return false;
  }
};

describe('300차 (라) 같은 값 다시 셈 — 일의 수', () => {
  it('상태 막대 docStatus: 같은 문서를 거듭 그려도 그물·나무는 한 번만 훑는다(전에는 부를 때마다 — 올리기 걸음·고르기·측정마다)', () => {
    const d = createDoc('a.stp', 1, bigResult(3, 4, 2));
    const reads = tapIndices(d.scene.meshes);
    const root = d.products[0]!;
    const kids = root.children;
    let walks = 0;
    Object.defineProperty(root, 'children', { configurable: true, enumerable: true, get: () => (walks++, kids) });
    const first = docStatus(d);
    const once = [total(reads), walks];
    const again = Array.from({ length: 9 }, () => docStatus(d));
    const bad: string[] = [];
    if (!once[0] || !once[1]) bad.push(`첫 부름이 세지 않았다(그물 읽기 ${once[0]} · 나무 훑기 ${once[1]} — 셈 겉 확인)`);
    const more = [total(reads) - once[0]!, walks - once[1]!];
    if (more[0]) bad.push(`docStatus 9번 더 — 그물 indices 읽기 ${more[0]}번(그물 ${d.scene.meshes.length}개, 0이어야)`);
    if (more[1]) bad.push(`docStatus 9번 더 — 뿌리 children 훑기 ${more[1]}번(0이어야)`);
    // (마) 같은 값: 거듭 부른 것·새로 만든 같은 문서의 값이 첫 값과 같다
    if (!again.every((x) => same(x, first))) bad.push('거듭 부른 값이 첫 값과 다르다');
    if (!same(docStatus(createDoc('a.stp', 1, bigResult(3, 4, 2))), first)) bad.push('새로 만든 같은 문서의 값이 다르다');
    expect(bad).toEqual([]);
  });

  it('물리 속성 physProps: 같은 그물의 세계 범위는 정점을 한 번만 훑는다 — 값은 처음 잰 것·새로 잰 것과 같다(속성 탭은 고르기 풀기·단위·언어·밀도마다 다시 그린다)', () => {
    let gets = 0;
    const make = (counted: boolean): Scene3d['meshes'] =>
      Array.from({ length: 40 }, (_, i) => {
        const P = new Float32Array(300);
        for (let k = 0; k < 300; k++) P[k] = Math.sin(i * 7.1 + k * 1.3) * (1 + i);
        const I = new Uint32Array(270);
        for (let k = 0; k < 270; k++) I[k] = (k * 37 + i) % 100;
        const c = Math.cos(i), s = Math.sin(i);
        const positions = counted
          ? new Proxy(P, {
              get(t, k) {
                if (typeof k === 'string' && /^\d+$/.test(k)) gets++;
                const v = (t as unknown as Record<string | symbol, unknown>)[k];
                return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
              },
            })
          : P;
        return { id: `v${i}`, positions, indices: I, color: [1, 1, 1, 1], closed: true, origin: [i, 2, -1], ...(i % 2 ? { matrix: Float64Array.from([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, i, 3, 1, 1]) } : {}) } as Scene3d['meshes'][number];
      });
    const A = make(true);
    const opts = { sceneMm: 1, picked: 7850 };
    const some = new Set(['v3', 'v4']);
    const p1 = physProps(A, null, opts);
    const g1 = gets;
    const p2 = physProps(A, null, opts);
    const g2 = gets - g1;
    const s1 = physProps(A, some, opts);
    const g3 = gets - g1 - g2;
    const bad: string[] = [];
    if (!g1) bad.push('첫 부름이 정점을 읽지 않았다(셈 겉 확인)');
    if (g2) bad.push(`같은 그물로 다시(모형 전체) — 정점 읽기 ${g2}번(첫 부름 ${g1}번, 0이어야)`);
    if (g3) bad.push(`같은 그물 가운데 둘 — 정점 읽기 ${g3}번(0이어야)`);
    // (마) 같은 값: 쥔 값으로 낸 것 = 처음 잰 것 = 새 배열로 새로 잰 것
    if (!same(p2, p1)) bad.push('다시 부른 모형 전체 값이 처음 값과 다르다');
    if (!same(physProps(make(false), null, opts), p1)) bad.push('새로 잰 모형 전체 값이 다르다');
    if (!same(physProps(make(false), some, opts), s1)) bad.push('새로 잰 둘의 값이 다르다');
    expect(bad).toEqual([]);
  });
});

describe('300차 실제 앱 — 올리기 걸음·나무 줄 누르기마다 상태 막대가 그물을 다시 훑지 않는다', () => {
  const H = appHarness();
  let app: StepApp;
  beforeAll(async () => {
    app = await H.up();
  });
  afterAll(() => H.down());

  it('그물 3,200개(나눠 올리기) 열기 · 나무 줄 누르기 10번', async () => {
    const res = bigResult(32, 50, 2);
    const reads = tapIndices(res.scene.meshes);
    const self = priv(app);
    const up = self.updateStatus as () => void;
    // 문서 칸(docStatus)을 그리는 상태 막대 그림 수와, 그 그림 안(동기)에서 그물을 훑은 그림 수·읽기 수 — 코어 뒤 일(묶어 그리기 등)은 그림 밖이라 세지 않는다
    const st = { drawn: 0, scans: 0, reads: 0 };
    self.updateStatus = function (this: Record<string, unknown>) {
      if (!this.doc || this.loading) return up.call(this);
      st.drawn++;
      const was = total(reads);
      try {
        return up.call(this);
      } finally {
        const n = total(reads) - was;
        if (n) st.scans++;
        st.reads += n;
      }
    };
    try {
      W.next = res;
      const file = Object.assign(new File(['ISO-10303-21;'], 'mid.stp'), { arrayBuffer: async () => new ArrayBuffer(16) });
      const opened = await app.openFile(file, false);
      await settle();
      const bad: string[] = [];
      const d = app.doc as StepDoc | null;
      if (!opened || d?.scene.meshes[0] !== res.scene.meshes[0]) bad.push('열지 못했거나 문서 그물이 넘긴 그물과 다르다(시험 차림 확인)');
      if (st.drawn < 5) bad.push(`열기 동안 상태 막대 그림 ${st.drawn}번(나눠 올리기 걸음이 적다 — 시험 차림 확인)`);
      // 전에는 올리기 걸음마다 그물 전체 삼각형을 다시 셌다(그림마다 훑음). 쥔 뒤에는 첫 그림 한 번만
      if (st.scans > 1) bad.push(`열기 — 상태 막대 그림 ${st.drawn}번 가운데 ${st.scans}번이 그물을 훑음(읽기 ${st.reads}번, 1번이어야)`);
      Object.assign(st, { drawn: 0, scans: 0, reads: 0 });
      for (let i = 0; i < 10; i++) row(app, `0/0/${i % 5}`)!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await settle();
      if (st.drawn < 10) bad.push(`나무 줄 누르기 10번에 상태 막대 그림 ${st.drawn}번(시험 차림 확인)`);
      if (st.scans) bad.push(`나무 줄 누르기 10번 — 상태 막대 그림 ${st.drawn}번 가운데 ${st.scans}번이 그물을 훑음(읽기 ${st.reads}번, 0이어야)`);
      expect(bad).toEqual([]);
    } finally {
      delete self.updateStatus;
    }
  });
});

// ───────────────────────── 큰 모형 재기(INP300_BIG=1) ─────────────────────────

describe.skipIf(!process.env.INP300_BIG)('300차 큰 모형 재기(로컬 한 번 — 부품 1만·그물 2만)', () => {
  const H = appHarness();
  let app: StepApp;
  /** 코어(Viewer3d 메서드) 안에서 보낸 시간(겹친 부름은 바깥 것만) */
  const core = { ms: 0, depth: 0 };
  const restoreCore: (() => void)[] = [];
  const out: string[] = [];

  beforeAll(async () => {
    const proto = Viewer3d.prototype as unknown as Record<string, unknown>;
    for (const k of Object.getOwnPropertyNames(proto)) {
      const d = Object.getOwnPropertyDescriptor(proto, k);
      if (!d || typeof d.value !== 'function' || k === 'constructor') continue;
      const f = d.value as (...a: unknown[]) => unknown;
      proto[k] = function (this: unknown, ...a: unknown[]) {
        if (core.depth++) {
          try {
            return f.apply(this, a);
          } finally {
            core.depth--;
          }
        }
        const t = performance.now();
        try {
          return f.apply(this, a);
        } finally {
          core.ms += performance.now() - t;
          core.depth--;
        }
      };
      restoreCore.push(() => (proto[k] = f));
    }
    app = await H.up();
  });

  afterAll(() => {
    H.down();
    for (const r of restoreCore) r();
  });

  /** 사이사이 가장 긴 일(setTimeout 0 맥박 사이 틈) */
  function watch(): () => number {
    let last = performance.now();
    let max = 0;
    let on = true;
    const beat = (): void => {
      const now = performance.now();
      max = Math.max(max, now - last);
      last = now;
      if (on) setTimeout(beat, 0);
    };
    setTimeout(beat, 0);
    return () => {
      on = false;
      return Math.max(max, performance.now() - last);
    };
  }

  /** 입력 하나: 동기 시간(그 안 코어)·뒤따르는 가장 긴 일(그 동안 코어 합) */
  async function measure(id: string, what: string, fn: () => void, extra = 0): Promise<void> {
    core.ms = 0;
    const t = performance.now();
    fn();
    const sync = performance.now() - t;
    const coreSync = core.ms;
    core.ms = 0;
    const stop = watch();
    await settle(extra);
    const longest = stop();
    out.push(`${id} | ${what} | 동기 ${sync.toFixed(1)} ms(코어 ${coreSync.toFixed(1)}) | 뒤 가장 긴 틈 ${longest.toFixed(1)} ms(뒤 코어 합 ${core.ms.toFixed(1)})`);
  }

  it('열고 입력마다 잰다', async () => {
    const res = bigResult(100, 100, 2);
    // 순수 함수(앱 쪽 — 한 번)
    let t = performance.now();
    const d0 = createDoc('big.stp', 1, res);
    out.push(`P1 | createDoc(문서 만들기 — 나무·정보 읽기) | ${(performance.now() - t).toFixed(1)} ms`);
    t = performance.now();
    const vr = visibleRows(d0.products, d0.expanded, d0.treeLimit);
    out.push(`P2 | visibleRows(처음 펼침 ${vr.rows.length}줄) | ${(performance.now() - t).toFixed(1)} ms`);
    t = performance.now();
    const fr = filterRows(d0.products, 'part-1', d0.expanded, d0.treeLimit);
    out.push(`P3 | filterRows('part-1' — 맞음 ${fr.matches}) | ${(performance.now() - t).toFixed(1)} ms`);
    t = performance.now();
    for (let i = 0; i < 10; i++) docStatus(d0);
    out.push(`P4 | docStatus × 10(상태 막대 왼쪽 — 부품 수·삼각형 수 셈) | ${(performance.now() - t).toFixed(1)} ms`);
    t = performance.now();
    physProps(res.scene.meshes, null, { sceneMm: 1 });
    out.push(`P5 | physProps(모형 전체 2만 그물·16만 정점) | ${(performance.now() - t).toFixed(1)} ms`);
    t = performance.now();
    selectionSize(res.scene, res.scene.meshes.map((m) => m.id));
    out.push(`P6 | selectionSize(모두 — 고른 부품 카드 외형 크기) | ${(performance.now() - t).toFixed(1)} ms`);

    // 열기(가장 긴 일)
    W.next = res;
    core.ms = 0;
    const stop = watch();
    t = performance.now();
    // jsdom File에는 arrayBuffer가 없다 — 이 파일 하나에만(전역은 그대로)
    const file = Object.assign(new File(['ISO-10303-21;'], 'big.stp'), { arrayBuffer: async () => new ArrayBuffer(16) });
    const opened = await app.openFile(file, false);
    expect([opened, priv(app).lastErrorParts]).toEqual([true, []]);
    const openMs = performance.now() - t;
    await settle();
    const longest = stop();
    out.push(`O1 | 열기(합성 결과 받기 → 화면) | 전체 ${openMs.toFixed(1)} ms · 가장 긴 일 ${longest.toFixed(1)} ms · 코어 합 ${core.ms.toFixed(1)} ms`);
    const d = app.doc as StepDoc;
    out.push(`O2 | 연 문서 | 그물 ${d.scene.meshes.length} · 나무 뿌리 ${d.products.length} · 처음 펼침 ${d.expanded.size}`);

    await measure('I1', '나무 부품 줄 누르기(고르기)', () => row(app, '0/0/3')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
    await measure('I2', '같은 줄 다시 누르기(풀기)', () => row(app, '0/0/3')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
    await measure('I3', '하위 조립 줄 고르기(그물 200)', () => row(app, '0/0')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
    await measure('I4', '뿌리 줄 고르기(그물 2만)', () => row(app, '0')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
    await measure('I5', '하위 조립 접기(펼침 단추)', () => row(app, '0/0')!.querySelector<HTMLElement>('.twisty')!.click());
    await measure('I6', '하위 조립 펼치기(펼침 단추)', () => row(app, '0/0')!.querySelector<HTMLElement>('.twisty')!.click());
    const btn = (label: string): HTMLButtonElement => [...body(app).querySelectorAll<HTMLButtonElement>('.tree-tools button')].find((b) => b.textContent === label)!;
    await measure('I7', '모두 펼치기(줄 3만)', () => btn('모두 펼치기').click());
    await measure('I8', '↓ 키(다음 줄)', () => row(app, '0/0')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    await measure('I9', '모두 접기', () => btn('모두 접기').click());
    await measure('I10', '모두 펼치기 다시', () => btn('모두 펼치기').click());
    const filter = (): HTMLInputElement => body(app).querySelector<HTMLInputElement>('.tree-filter')!;
    await measure(
      'I11',
      '찾기 칸 글자 하나("part-1" — 160 ms 늦춤 뒤 거르기)',
      () => {
        filter().value = 'part-1';
        filter().dispatchEvent(new Event('input', { bubbles: true }));
      },
      220,
    );
    await measure(
      'I12',
      '찾기 칸 글자 하나 더("part-12")',
      () => {
        filter().value = 'part-12';
        filter().dispatchEvent(new Event('input', { bubbles: true }));
      },
      220,
    );
    await measure('I13', '찾기 칸 Esc(지움)', () => filter().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    // 그려진 부품 줄(굴린 자리에 따라 — 화면에 있는 첫 부품 줄)
    const partKey = [...body(app).querySelectorAll<HTMLElement>('.tree-row')].map((r) => r.dataset.key!).find((k) => /^0\/\d+\/\d+$/.test(k))!;
    out.push(`K1 | 눈 단추 줄 | ${partKey}`);
    await measure('I14', '부품 줄 눈 단추(숨기기)', () => row(app, partKey)!.querySelector<HTMLElement>('.eye')!.click());
    await measure('I15', '같은 눈 단추(보이기)', () => row(app, partKey)!.querySelector<HTMLElement>('.eye')!.click());
    const last = d.scene.meshes[d.scene.meshes.length - 1]!.id;
    const pk = (id: string) => ({ kind: 'mesh', id, index: 0, point: [0, 0, 0], normal: [0, 0, 1] }) as unknown as Parameters<StepApp['onPick']>[0];
    await measure('I16', '3D 누르기(끝 부품 — 나무 끝으로 굴림)', () => app.onPick(pk(last)));
    await measure('I17', 'Ctrl + 나무 줄 누르기(여러 개 고르기에 더함)', () => row(app, '0/0')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, ctrlKey: true })));
    await measure('I18', 'Ctrl + 다른 줄 누르기(더함)', () => row(app, '0/0/2')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, ctrlKey: true })));
    await measure('I19', '나무 줄 오른쪽 누르기(작업 메뉴)', () => row(app, '0/0/2')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })));
    closeMenu();
    await measure('I20', 'Esc 고르기 풀기(clearSelection)', () => void app.clearSelection());
    await measure('I21', '속성 탭 열기(고른 것 없음 — 모형 전체 물리 속성)', () => app.showProps());
    await measure('I22', '속성 탭에서 3D 누르기(부품 하나)', () => app.onPick(pk('m5-p5-b1')));
    await measure('I23', '속성 탭에서 고르기 풀기(다시 모형 전체)', () => void app.clearSelection());
    await measure('I24', '속성 탭에서 3D 누르기 다시', () => app.onPick(pk('m6-p6-b1')));
    await measure('I25', '패널 닫기', () => app.togglePanel(false));
    await measure('I26', '패널 닫힘 — 3D 누르기(고른 부품 카드)', () => app.onPick(pk('m7-p7-b1')));
    await measure('I27', '패널 닫힘 — 뿌리 고르기(selectKey "0" — 카드 외형 크기 2만)', () => app.selectKey('0'));
    await measure('I28', '패널 열기', () => app.togglePanel(true));
    await measure('I29', '분해 막대 열기(첫 계획)', () => app.toggleExplode(true));
    const slider = priv(app).explodeSlider as HTMLInputElement;
    for (const v of [60, 70, 80])
      await measure(`I30-${v}`, `분해 밀대 끌기 ${v}%`, () => {
        slider.value = String(v);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await measure('I31', '분해 막대 닫기', () => app.toggleExplode(false));
    await measure('I32', '단면 X 켜기', () => app.setSectionAxis('x'));
    await measure('I33', '단면 위치 0.3', () => app.setSectionPosition(0.3));
    await measure('I34', '단면 끄기', () => app.setSectionAxis(null));
    await measure('I35', '표시 단위 바꿈(in)', () => app.setDisplay({ unit: 'in' }));
    await measure('I36', '표시 단위 되돌림(mm)', () => app.setDisplay({ unit: 'mm' }));
    await measure('I37', '모델 트리 탭으로', () => (priv(app).panel as { setTab(t: string): void }).setTab('tree'));
    // 큰 장면 올리기 동안 상태 막대(프레임마다): 부른 수는 위 O1에 들었다 — 한 번 값
    t = performance.now();
    for (let i = 0; i < 10; i++) (priv(app).updateStatus as () => void).call(app);
    out.push(`U1 | updateStatus × 10(올리기 프레임마다 부름) | ${(performance.now() - t).toFixed(1)} ms`);
    out.push(`S1 | 고른 것 | ${selectionItemIds(d).length}개`);
    console.log(`\n[inp300 큰 모형]\n${out.join('\n')}`);
  });

  it('정점이 많은 장면(그물 2천 × 정점 1천 = 200만, 절반은 돌린 자리)에서 정점을 훑는 순수 함수 — 첫 부름·같은 값 다시 부름', () => {
    const meshes: Scene3d['meshes'] = [];
    for (let i = 0; i < 2000; i++) {
      const P = new Float32Array(3000);
      for (let k = 0; k < 3000; k++) P[k] = Math.sin(i * 7.1 + k * 1.3);
      const I = new Uint32Array(900);
      for (let k = 0; k < 900; k++) I[k] = (k * 37 + i) % 1000;
      const c = Math.cos(i), s = Math.sin(i);
      meshes.push({ id: `v${i}`, positions: P, indices: I, color: [1, 1, 1, 1], closed: true, origin: [i, 0, 0], ...(i % 2 ? { matrix: Float64Array.from([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, i, 0, 0, 1]) } : {}) } as Scene3d['meshes'][number]);
    }
    const scene = { meshes, lines: [] } as unknown as Scene3d;
    const ids = meshes.map((m) => m.id);
    const lines: string[] = [];
    for (const k of [1, 2]) {
      let t = performance.now();
      physProps(meshes, null, { sceneMm: 1 });
      lines.push(`V${k} | physProps(정점 200만 — ${k}번째) | ${(performance.now() - t).toFixed(1)} ms`);
      t = performance.now();
      selectionSize(scene, ids);
      lines.push(`V${k} | selectionSize(정점 200만 — ${k}번째) | ${(performance.now() - t).toFixed(1)} ms`);
    }
    console.log(`\n[inp300 정점 많음]\n${lines.join('\n')}`);
  });
});

/** 나무 마디 수 */
export function nodeCount(nodes: readonly ProductNode[]): number {
  let n = 0;
  for (const x of nodes) n += 1 + nodeCount(x.children);
  return n;
}
