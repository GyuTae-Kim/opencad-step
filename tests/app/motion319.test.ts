// @vitest-environment jsdom
/**
 * 319차(재발 막기): 저절로 움직이거나 바뀌는 내용 — 멈추거나 숨길 수 있는지·번쩍임이 없는지(WCAG 2.2.2 일시 정지·멈춤·숨김, 2.3.1 세 번 번쩍임 — NC 308차와 같은 주제).
 * 주의력·읽기·전정 장애 사용자에게 저절로 움직이는 것은 다른 내용을 읽지 못하게 하고, 화면 낭독기는 저절로 바뀌는 글을 거듭 읽는다(리드가 적어 둔 기준).
 * - 319차 감사(.runtime 표 M1~M14·알림 칸 L1~L9): 5초 넘게 움직이거나 바뀌는 것은 사용자가 시작한 일의 진행(읽는 중·다시 삼각화 덮개 — 「취소」·Esc, 간섭 검사 —
 *   「멈추기」, 질량 속성 적분 「계산 중」 — 다른 탭으로 숨김)뿐이고 끝나면 멈춘다. 저절로 도는 3D·분해·단면 움직임, CSS 애니메이션·깜박임, 되풀이 시계는 0.
 *   어긴 것 하나를 고쳤다: 간섭 검사 진행(100 ms마다)이 묶음째 갈아 끼워 Tab으로 간 「멈추기」 초점이 진행마다 새 단추로 옮겨졌고(139차 swap) 화면 낭독기가 검사 내내
 *   「멈추기 단추」를 초당 열 번까지 다시 읽었다(멈출 길에 머무는 동안 끌 수 없는 잦은 알림) → 진행 수만 바뀌면 그 글만 고친다(panelview.ts interferenceView —
 *   질량 속성 「계산 중」 propsview refresh와 같은 꼴).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 하고 그 앞에 진행 알림 71번을 따로 보냄 — reentry318 꼴):
 *   (1) 문서를 연 채 가만히 10초(가짜 시계): DOM 바뀜·그림 예약·카메라 바뀜 0(저절로 움직임·깜박임·번쩍임 0), (2) 읽는 중·다시 삼각화 중 알림 칸에 읽히는 글은
 *   단계가 바뀔 때만이고 진행률·수는 알림 칸 밖(진행 막대 aria-valuenow), 덮개가 떠 있는 동안 「취소」가 키보드로 닿고 Esc가 멈춘다, (3) 간섭 검사 진행 동안
 *   「멈추기」 초점이 그 단추에 머물고(focusin 0) 진행 수 글은 바뀐다. 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - 소스 글: styles.css·index.html에 CSS 애니메이션(@keyframes·animation) 0(움직임 줄이기 덩이의 끄기 줄만), 전환은 1초 안, src에 setInterval·Web Animations 0.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)·가짜 시계뿐. 18·19번: 파일 끝에 전역·가짜·
 *   표시 설정 기억을 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: styles.css·index.html·src .ts를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DISPLAY_KEY } from '../../src/app/display';
import type { PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

// ───────────────────────── 소스 글 ─────────────────────────

describe('319차 소스 글: 스스로 켜고 끄는 깜박임·되풀이 움직임 길 0', () => {
  it('styles.css·index.html에 @keyframes·animation 선언은 여는 중 모름 꼴 막대(busy-slide — 510차) 하나(그 밖은 움직임 줄이기 덩이의 끄기 줄만), 전환은 모두 1초 안, src에 setInterval·Web Animations(.animate) 0', () => {
    const bad: string[] = [];
    // 주석은 같은 자리 빈칸(줄 번호 그대로)
    const css = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    const line = (at: number): number => css.slice(0, at).split('\n').length;
    const start = css.search(/@media[^{]*prefers-reduced-motion\s*:\s*reduce/);
    let end = start;
    if (start < 0) bad.push('styles.css: 움직임 줄이기 덩이 없음');
    else
      for (let i = css.indexOf('{', start), d = 0; i < css.length; i++) {
        d += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
        if (!d) {
          end = i;
          break;
        }
      }
    const inBlock = (at: number): boolean => at > start && at < end;
    for (const m of css.matchAll(/@keyframes|(?:^|[\s;{])animation(?:-[a-z-]+)?\s*:\s*[^;}]+/g)) if (!inBlock(m.index!) && !/^(?:@keyframes$|animation: busy-slide )/.test(m[0].trim())) bad.push(`styles.css:${line(m.index!)} ${m[0].trim()}`);
    // 510차: 키프레임은 busy-slide 하나 — 옆으로 오가기만 하고(깜박임 아님) 한 번에 1.2초
    const frames = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    if (frames.join() !== 'busy-slide') bad.push(`styles.css: 키프레임 ${frames.join(' · ') || '없음'}`);
    for (const m of css.matchAll(/(?:^|[\s;{])transition(?:-duration)?\s*:\s*([^;}]+)/g)) {
      if (inBlock(m.index!)) continue;
      for (const t of m[1]!.matchAll(/(\d*\.?\d+)(ms|s)\b/g)) {
        const s = Number(t[1]) / (t[2] === 'ms' ? 1000 : 1);
        if (s >= 1) bad.push(`styles.css:${line(m.index!)} 전환 ${s}s`);
      }
    }
    if (/@keyframes|animation\s*:|<marquee|<blink/i.test(read('index.html'))) bad.push('index.html: CSS 애니메이션·marquee·blink');
    for (const f of tsFiles('src')) {
      const code = read(f);
      for (const re of [/\bsetInterval\(/g, /\.animate\(\s*[[{]/g]) for (const m of code.matchAll(re)) bad.push(`${f}:${code.slice(0, m.index).split('\n').length} ${m[0]}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 앞 진행 알림(읽기 5·구조 5·삼각화 60·완료 1 — 알림마다 다른 진행률, 따로 보냄) */
const STREAM: [number, string][] = [
  ...Array.from({ length: 5 }, (_, i): [number, string] => [i / 100, '읽기']),
  ...Array.from({ length: 5 }, (_, i): [number, string] => [0.05 + i / 100, '구조']),
  ...Array.from({ length: 60 }, (_, i): [number, string] => [0.1 + (0.85 * i) / 60, '삼각화']),
  [1, '완료'],
];

/** 해석 워커 대신(같은 해석 함수 — 그 앞에 STREAM을 한 알림씩), 검사 워커는 받은 요청 번호만 쥔다(시험이 알림을 보냄) */
class FakeWorker {
  static check: FakeWorker | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  lastId = 0;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    if (this.kind === 'check') FakeWorker.check = this;
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    this.lastId = m.id;
    if (this.kind === 'check') return;
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse') {
      let i = 0;
      const next = (): void => {
        if (this.terminated) return;
        const s = STREAM[i++];
        if (s) {
          say({ id: m.id, type: 'progress', fraction: s[0], stage: s[1] });
          setTimeout(next, 0);
          return;
        }
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          },
          (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
        );
      };
      setTimeout(next, 0);
    } else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, reentry318과 같음) */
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
    { timeout: 10_000, interval: 5 },
  );

/** 알림 칸(화면 낭독기가 바뀐 글을 읽는 칸) */
const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';
/** 가장 바깥 알림 칸(안쪽 알림은 바깥 칸의 더함으로 — liveregion288 꼴) */
function liveOf(n: Node): Element | null {
  let el = (n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement)?.closest(LIVE) ?? null;
  for (let up = el?.parentElement?.closest(LIVE); up; up = up.parentElement?.closest(LIVE)) el = up;
  return el;
}
/** 알림 칸의 듣는 글(칸이 숨은 조상 아래면 없음 — 읽지 않는다, liveregion288 꼴) */
const heard = (el: Element): string => (el.closest('[hidden], [aria-hidden="true"]') ? '' : (el.textContent ?? '').trim());
/** 알림 칸마다 듣는 글이 비지 않은 다른 글로 바뀐 때(= 읽힘)를 모은다(처음 글은 시작할 때 본 것 — 같은 글을 다시 넣은 것은 읽힘이 아님) */
function hear(): { reads: { who: string; text: string }[]; stop(): void } {
  const reads: { who: string; text: string }[] = [];
  const last = new Map<Element, string>();
  for (const el of document.querySelectorAll(LIVE)) {
    const top = liveOf(el);
    if (top) last.set(top, heard(top));
  }
  const mo = new MutationObserver((recs) => {
    const hit = new Set<Element>();
    for (const r of recs) {
      const el = liveOf(r.target);
      if (el) hit.add(el);
    }
    for (const el of hit) {
      const t = heard(el);
      if (t && t !== last.get(el)) reads.push({ who: el.classList[0] ?? el.getAttribute('role') ?? el.tagName, text: t });
      last.set(el, t);
    }
  });
  mo.observe(document.body, { subtree: true, childList: true, characterData: true });
  return { reads, stop: () => mo.disconnect() };
}

describe('319차 실제 앱: 저절로 움직이는 것 0, 진행은 단계만 알리고 멈출 길이 닿는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;
  const q = <T extends Element>(s: string): T | null => root.querySelector<T>(s);
  const busy = (): HTMLElement => q<HTMLElement>('.busy')!;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(reentry318과 같은 목록)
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
    history.replaceState(null, '', '/');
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
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    localStorage.removeItem(DISPLAY_KEY);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    FakeWorker.check = null;
  });

  it('(가)(다)(라) 문서를 연 채 가만히 10초(가짜 시계): DOM 바뀜·그림 예약·카메라·단면·분해 바뀜 0 — 저절로 시작하는 움직임·깜박임·번쩍임이 없다', async () => {
    const v = app.viewer!;
    const before = JSON.stringify({ cam: v.getCamera(), sec: v.section, exp: app.doc!.explode });
    const seen: string[] = [];
    let now = 0;
    let frames = 0;
    const mo = new MutationObserver((recs) => {
      for (const r of recs) seen.push(`${now} ms ${r.type}${r.attributeName ? `:${r.attributeName}` : ''} ${(r.target as Element).className ?? r.target.nodeName}`);
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const raf = g.requestAnimationFrame as (cb: FrameRequestCallback) => number;
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => (frames++, raf(cb));
    try {
      mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      for (now = 100; now <= 10_000; now += 100) await vi.advanceTimersByTimeAsync(100);
    } finally {
      mo.disconnect();
      g.requestAnimationFrame = raf;
      vi.useRealTimers();
    }
    const bad = [...seen.slice(0, 20)];
    if (frames) bad.push(`가만히 있는 동안 그림 예약 ${frames}번`);
    const after = JSON.stringify({ cam: v.getCamera(), sec: v.section, exp: app.doc!.explode });
    if (after !== before) bad.push(`카메라·단면·분해가 저절로 바뀜: ${before} → ${after}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가)(나) 읽는 중·다시 삼각화 중: 알림 칸은 단계가 바뀔 때만 읽히고(진행 알림 71번 — 진행률·수는 알림 칸 밖, 진행 막대 값), 「취소」가 키보드로 닿고 Esc가 멈춘다', async () => {
    const bad: string[] = [];
    const STAGE_TEXT = ['파일 읽는 중…', '제품 구조 읽는 중…', '곡면 삼각화 중…', '결과 넘기는 중…', '화면에 올리는 중…'];
    const flows: [string, () => unknown][] = [
      ['예제 다시 열기', () => void app.openSample()],
      ['다시 삼각화(곡면 품질 높임)', () => app.setDisplay({ quality: 'fine' })],
      ['다시 삼각화(곡면 품질 보통)', () => app.setDisplay({ quality: 'normal' })],
    ];
    for (const [flow, run] of flows) {
      const d0 = app.doc;
      const ears = hear();
      const values = new Set<string | null>();
      const bar = q<HTMLElement>('.busy-bar')!;
      const mo = new MutationObserver(() => values.add(bar.getAttribute('aria-valuenow')));
      mo.observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'] });
      run();
      await until(`${flow}: 덮개`, () => !busy().hidden);
      // 덮개가 떠 있는 동안 멈출 길: 「취소」가 보이고 이름이 있고 Tab으로 닿는다(inert·aria-hidden·숨김 조상 없음), 진행 글은 알림 칸 밖
      const cancel = q<HTMLButtonElement>('.busy-actions button');
      const blocked = (el: Element): boolean => !!el.closest('[hidden], [inert], [aria-hidden="true"]');
      if (!cancel || cancel.textContent !== '취소' || cancel.disabled || cancel.tabIndex < 0 || blocked(cancel)) bad.push(`${flow}: 「취소」가 키보드로 닿지 않음`);
      for (const s of ['.busy-pct', '.status-doc', '.busy-name']) if (q(s) && liveOf(q(s)!)) bad.push(`${flow}: ${s}(진행률·이름)가 알림 칸 안`);
      await until(`${flow}: 끝`, () => busy().hidden && !app.loading && app.doc !== d0);
      await settle();
      ears.stop();
      mo.disconnect();
      const stages = ears.reads.filter((x) => x.who === 'busy-stage').map((x) => x.text);
      const others = ears.reads.filter((x) => x.who !== 'busy-stage');
      if (stages.some((t) => !STAGE_TEXT.includes(t)) || new Set(stages).size !== stages.length || stages.length < 2)
        bad.push(`${flow}: 단계 칸이 단계가 바뀔 때만이 아님(${stages.length}번): ${stages.join(' | ')}`);
      if (others.length > 2 || others.some((x) => /\d\s*%|\d+\s*\/\s*\d+/.test(x.text))) bad.push(`${flow}: 다른 알림 칸 ${others.length}번: ${others.map((x) => `${x.who}=${x.text}`).join(' | ')}`);
      if (values.size < 50) bad.push(`${flow}: 진행 막대 값이 진행마다 바뀌지 않음(${values.size})`);
    }
    // Esc: 여는 중 멈춤(앞 문서 그대로)
    const d1 = app.doc;
    const opened = app.openSample();
    await until('Esc 앞 덮개', () => !busy().hidden);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    if (!busy().hidden || app.loading) bad.push('Esc가 여는 중을 멈추지 않음');
    if ((await opened) !== false || app.doc !== d1) bad.push('Esc 뒤 문서가 바뀜');
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가)(나) 간섭 검사 진행(쌍 찾기 20번·겹친 부피 10번) 동안 「멈추기」 초점이 그 단추에 머물고(focusin 0 — 화면 낭독기가 다시 읽지 않음) 진행 수 글은 바뀐다', async () => {
    const bad: string[] = [];
    app.togglePanel(true, false);
    panel().setTab('tree');
    await settle();
    app.runInterference();
    const w = FakeWorker.check!;
    const sec = (): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사');
    const stop = (): HTMLButtonElement => [...sec()!.querySelectorAll<HTMLButtonElement>('button')].at(-1)!;
    const send = (data: Record<string, unknown>): void => w.onmessage!({ data: { id: w.lastId, ...data } });
    let moves = 0;
    const onIn = (): void => void moves++;
    document.addEventListener('focusin', onIn);
    try {
      for (const [phase, n, extra] of [
        ['쌍 찾기', 20, {}],
        ['겹친 부피', 10, { phase: 'volume' }],
      ] as const) {
        if (phase === '겹친 부피') send({ type: 'pairs', result: { pairs: [], tested: 0, ms: 1 } });
        const first = stop();
        first.focus();
        moves = 0;
        for (let i = 1; i <= n; i++) send({ type: 'progress', done: i, total: n, ...extra });
        if (stop().textContent !== '멈추기') bad.push(`${phase}: 끝 단추가 「멈추기」가 아님(${stop().textContent})`);
        if (document.activeElement !== first || moves) bad.push(`${phase}: 진행 ${n}번에 「멈추기」 초점이 ${moves}번 새 단추로 옮겨짐(같은 단추 ${document.activeElement === first})`);
        const want = `${phase === '쌍 찾기' ? '검사 중…' : '겹친 부피 계산 중…'} ${n} / ${n}`;
        if (![...sec()!.querySelectorAll('.hint')].some((p) => p.textContent === want)) bad.push(`${phase}: 진행 수 글 「${want}」 없음`);
      }
      // 끝: 「결과 지우기」(상태가 바뀌어 묶음을 갈아 끼운다 — 초점은 같은 자리 단추로, 139차)
      send({ type: 'done', result: { pairs: [], tested: 0, ms: 1 } });
      if (stop().textContent !== '결과 지우기' || document.activeElement !== stop()) bad.push(`끝: 초점이 「결과 지우기」가 아님(${document.activeElement?.textContent})`);
    } finally {
      document.removeEventListener('focusin', onIn);
      app.clearInterference();
    }
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
