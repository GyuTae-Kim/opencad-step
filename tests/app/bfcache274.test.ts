// @vitest-environment jsdom
/**
 * 274차(재발 막기): 뒤로·앞으로 가기와 페이지 되살림(bfcache) 견딤 — 사용자가 이 앱에서 다른 쪽(머리말의 다른 앱·도움말·같은 탭의 바깥 링크)으로 갔다가
 * 「뒤로」로 돌아오면 브라우저는 페이지를 다시 읽지 않고 멈춰 둔 그대로 되살린다(JS 더미·DOM·워커·타이머가 그대로, 떠날 때 pagehide(persisted), 돌아올 때
 * pageshow(persisted) — 그사이 타이머·storage 사건·워커 소식은 오지 않거나 늦게 몰려온다: 리드가 적어 둔 기준).
 * (가) 되살린 뒤 화면이 떠날 때의 한때 상태를 거짓으로 남기면 어김 — 시각 글(최근 문서 — 그린 날 기준, 같은 날이면 시각만)이 날이 바뀐 뒤에도 그대로면 어김.
 * (나) 그사이 다른 탭이 바꾼 저장소(최근 문서)를 되살린 탭이 옛 목록으로 덮으면 어김(266차 — 쓰기는 항목마다라 덮지 않음; 되살릴 때 다시 읽는다).
 * (다) 주소와 뒤로 가기: 기록 항목은 replaceState만(pushState 0 — 뒤로 가기 한 번에 앱을 떠나는 것이 맞다), 앱 칸이 브라우저의 뒤로·앞으로 가기 단축키
 * (Alt·⌘ + ←·→)를 가로채면 어김. (라) 떠날 때 하던 일(열기)이 되살린 뒤 끝까지 간다. (마) bfcache를 막는 것(unload 듣기·no-store·열린 채 남는 연결) 0.
 * - 1부 소스 글: 떠남·되살림·기록 자리 셈과 사이트 설정의 no-store 0, 274차 고침 줄.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — tabs266 꼴): 「상태를 만든다 →
 *   pagehide(persisted) → 그사이 다른 탭 저장소 바꿈·시계 진행 → pageshow(persisted)」 차례. 최근 문서는 메모리 저장(탭마다 RecentStore를 따로 세워 함께 쓴다 —
 *   일은 마이크로태스크로만), 시계는 Date.now만 바꾼다(그동안 시간 기다림 없음). 되살림이 아닌 첫 읽기(persisted false)는 아무것도 바꾸지 않는다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(256~270차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)와
 *   마이크로태스크만 비우는 고리(13번 예외)뿐. 12번: src를 소스 글로 읽는다(아래 셈 줄·고침 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { recentTimeLabel, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 파일 전부(저장소 기준 경로, 이름 차례) 가운데 ext에 맞는 것 */
function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? files(`${dir}/${f}`, ext) : ext.test(f) ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = files('src', /\.ts$/).map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)![1];
/** 파일마다 맞는 수(0은 뺌) */
const count = (re: RegExp, list: [string, string][] = SRC): Record<string, number> =>
  Object.fromEntries(list.map(([f, t]): [string, number] => [f, t.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`))?.length ?? 0]).filter(([, n]) => n > 0));

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('274차 감사 표(소스 글): 떠남·되살림·기록 자리', () => {
  it('pageshow 듣기는 앱 하나, pagehide·unload·beforeunload·popstate 듣기와 pushState 0, replaceState 여섯(보기 링크·파일 링크 주소 막대·공유 받기 한 번 인자·다른 사이트 열기 취소·언어 바꿈·새 문서의 주소 줄 문서 인자 맞추기), hashchange 듣기 하나, 열린 채 남는 연결 0 — 사이트 설정에 no-store·unload 0, 274차 고침 줄(되살릴 때 최근 문서 다시 읽기·나무 줄과 패널 손잡이의 Alt·⌘ + ←·→)', () => {
    expect([
      count(/addEventListener\('pageshow'/),
      count(/addEventListener\('(?:pagehide|unload|beforeunload|popstate|freeze|resume)'|\bon(?:pagehide|pageshow|unload|beforeunload|popstate)\s*=/),
      count(/history\.pushState\(/),
      count(/history\.replaceState\(/),
      count(/addEventListener\('hashchange'/),
      count(/\bnew (?:BroadcastChannel|WebSocket|EventSource)\(/),
      // 파일 주소로 열기(openurl): replaceState 둘 더 — 다른 사이트 파일 열기를 취소하면 ?open 지우기(공유 받기 한 번 인자와 같은 길)·파일 링크 복사의 클립보드 대신 주소 막대(보기 링크와 같은 길)
      // 484차(startparam484): 하나 더 — 새 문서를 열 때 주소 줄의 문서 인자(?open·?sample)가 그 문서를 가리키지 않으면 지움(fitStartParams — 같은 withoutOnceParams 길, pushState 0 그대로)
    ]).toEqual([{ 'src/app/app.ts': 1 }, {}, {}, { 'src/app/app.ts': 5, 'src/app/i18n.ts': 1 }, { 'src/app/app.ts': 1 }, {}]);
    // 사이트 설정·서비스 워커 원본·쪽 글: bfcache를 막는 머리(Cache-Control: no-store)·unload 듣기 0(GitHub Pages는 머리를 바꿀 수 없다 — 쪽 글 meta만)
    const site: [string, string][] = ['index.html', ...files('site', /\.(?:html|json|js|mjs|webmanifest)$/), ...files('public', /\.(?:html|json|js|mjs|webmanifest|txt)$/), ...files('tools', /\.(?:mjs|js|json)$/)].map((f) => [f, read(f)]);
    expect([site.length > 5, count(/no-store|http-equiv=["']?cache-control|'unload'|beforeunload/i, site)]).toEqual([true, {}]);
    expect([
      textOf('src/app/app.ts').includes("window.addEventListener('pageshow', (e) => {\n      if (e.persisted) void this.refreshRecent();"),
      textOf('src/app/treeview.ts').includes("if ((ev.altKey || ev.metaKey) && (k === 'ArrowLeft' || k === 'ArrowRight')) return;"),
      textOf('src/app/resize.ts').includes("if ((e.altKey || e.metaKey) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;"),
    ]).toEqual([true, true, true]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
const IDLE = [null, true, false];
/** 브라우저 뒤로·앞으로 가기 단축키(Windows·Linux Alt, macOS ⌘) */
const HISTORY_KEYS: KeyboardEventInit[] = [
  { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true },
  { key: 'ArrowLeft', code: 'ArrowLeft', metaKey: true },
  { key: 'ArrowRight', code: 'ArrowRight', altKey: true },
  { key: 'ArrowRight', code: 'ArrowRight', metaKey: true },
];

/** 떠남·되살림 사건(PageTransitionEvent가 없으면 Event에 persisted를 붙여) */
function transition(type: 'pagehide' | 'pageshow', persisted: boolean): Event {
  if (typeof PageTransitionEvent === 'function') return new PageTransitionEvent(type, { persisted });
  const e = new Event(type);
  Object.defineProperty(e, 'persisted', { value: persisted });
  return e;
}

/** 이 기기의 최근 문서 저장(메모리 — 탭마다 RecentStore를 따로 세워 함께 쓴다: 266차 「다른 탭」 꼴을 줄인 것, 일은 마이크로태스크로만) */
const disk = { list: new Map<string, RecentEntry>(), data: new Map<string, Blob>() };
const mem: RecentBackend = {
  entries: async () => [...disk.list.values()].map((e) => ({ ...e })),
  put: async (e, d) => {
    disk.list.set(e.id, { ...e });
    disk.data.set(e.id, d);
  },
  touch: async (e) => {
    if (disk.list.has(e.id)) disk.list.set(e.id, { ...e });
  },
  data: async (id) => disk.data.get(id) ?? null,
  remove: async (ids) => {
    for (const id of ids) {
      disk.list.delete(id);
      disk.data.delete(id);
    }
  },
  clear: async () => {
    disk.list.clear();
    disk.data.clear();
  },
};
/** 마이크로태스크만 비운다(메모리 저장·다시 그리기는 마이크로태스크로만 돈다 — 이벤트 고리를 넘기지 않아 차례가 정해짐: ci-guard 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}

/** 해석 워커 대신(화면 쪽 — tabs266 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 고르기·끌어 놓기로 받은 파일 */
const fileOf = (name: string): File => new File([SAMPLE], name);

/** 앱 안쪽(시험에서만 읽고 바꾼다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  resizer: { el: HTMLElement };
  panel: { setTab(t: string): void };
  recent: RecentStore;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('274차 실제 앱: 떠났다 되살아난 쪽(bfcache)이 거짓 한때 상태·옛 목록을 남기지 않고, 뒤로·앞으로 가기 단축키를 가로채지 않는다', () => {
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
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(256~270차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다)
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
    // jsdom Blob에 없는 arrayBuffer(앱이 파일을 읽는 길) — 이 파일 동안만
    if (!saved.arrayBuffer)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start. jsdom에는 IndexedDB가 없어 최근 문서는 메모리 저장으로(start가 처음 그리기 전에)
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(async () => {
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
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    await mem.clear();
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~270차와 같음) */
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
  /** 조건이 설 때까지(상한 — ci-guard 13번) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.querySelector(':scope > span')?.textContent ?? '');
  /** 최근 문서 줄 이름(차례 그대로) */
  const rows = (): string[] => [...root.querySelectorAll('.recent-list > .recent-row .recent-name')].map((e) => e.textContent ?? '');
  /** 최근 문서 줄의 시각 글(「크기 · 시각」의 뒤 조각) */
  const metaOf = (name: string): string | undefined =>
    [...root.querySelectorAll('.recent-list > .recent-row')]
      .find((r) => r.querySelector('.recent-name')?.textContent === name)
      ?.querySelector('.recent-meta')
      ?.textContent?.split(' · ')[1];
  /** 앱과 같은 셈의 시각 글 */
  const label = (time: number, now: number): string => recentTimeLabel(time, now, document.documentElement.lang || 'ko');
  const idle = (): unknown[] => [app.loading, inner.busyEl.hidden, inner.client.busy];
  /** 지금 초점 칸에 keydown — 막지 않았으면 true(브라우저 기본 동작 — 뒤로·앞으로 가기 — 이 일어난다) */
  const press = (init: KeyboardEventInit): boolean => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  it('(가)(나) 고침 F1 — 되살린 쪽(pageshow persisted)은 최근 문서를 다시 읽는다: 떠난 사이 다른 탭이 남긴 파일이 보이고, 그린 날 기준이던 시각 글(같은 날이면 시각만)이 날이 바뀐 뒤 날짜와 함께', async () => {
    const T0 = new Date(2026, 11, 1, 23, 58).getTime();
    const T1 = new Date(2026, 11, 1, 23, 59).getTime();
    const T2 = new Date(2026, 11, 2, 0, 5).getTime();
    const now = vi.spyOn(Date, 'now').mockReturnValue(T1);
    try {
      await new RecentStore(mem, () => T0).add('night.stp', new Blob([SAMPLE]));
      await inner.refreshRecent();
      await drain();
      const left = [rows(), metaOf('night.stp')];
      window.dispatchEvent(transition('pagehide', true));
      // 떠난 사이: 다른 탭이 파일 하나를 남기고(이 탭은 storage 사건을 듣지 않는다 — 266차) 날이 바뀐다
      await new RecentStore(mem, () => T2 - 60_000).add('other.stp', new Blob([SAMPLE]));
      now.mockReturnValue(T2);
      await drain();
      const away = rows();
      window.dispatchEvent(transition('pageshow', true));
      await drain();
      expect([left, away, rows(), metaOf('night.stp')]).toEqual([[['night.stp'], label(T0, T1)], ['night.stp'], ['other.stp', 'night.stp'], label(T0, T2)]);
      // 셈이 헛돌지 않는지: 같은 날 글(시각만)과 다음 날 글(날짜와 함께)이 다르다
      expect(label(T0, T1)).not.toBe(label(T0, T2));
    } finally {
      now.mockRestore();
      await mem.clear();
      await inner.refreshRecent();
    }
  });

  it('되살림이 아닌 pageshow(첫 읽기 — persisted false)와 떠남(pagehide)만으로는 아무것도 바꾸지 않는다: 목록·시각 글·알림·열기 상태 그대로', async () => {
    try {
      await new RecentStore(mem).add('a.stp', new Blob([SAMPLE]));
      await inner.refreshRecent();
      await drain();
      toasts().replaceChildren();
      const before = [rows(), metaOf('a.stp')];
      // 다른 탭이 남긴다(이 탭은 따라가지 않는다 — 어김 아님)
      await new RecentStore(mem).add('b.stp', new Blob([SAMPLE]));
      for (const [t, p] of [
        ['pagehide', false],
        ['pageshow', false],
        ['pagehide', true],
      ] as const)
        window.dispatchEvent(transition(t, p));
      await drain();
      expect([[rows(), metaOf('a.stp')], toastTexts(), idle()]).toEqual([before, [], IDLE]);
    } finally {
      await mem.clear();
      await inner.refreshRecent();
    }
  });

  it('(라) 여는 중에 떠났다 되살아나도 열기는 끝까지 — 여는 중 표시·덮개가 남지 않고 최근 문서 맨 앞에 한 번', async () => {
    const opening = app.openFile(fileOf('trip.stp'));
    await until('여는 중', () => app.loading !== null);
    const leaving = app.loading !== null;
    window.dispatchEvent(transition('pagehide', true));
    window.dispatchEvent(transition('pageshow', true));
    expect(await opening).toBe(true);
    await until('trip.stp가 아직 목록 맨 앞에 없음', () => rows()[0] === 'trip.stp');
    await settle();
    expect([leaving, idle(), rows().filter((n) => n === 'trip.stp').length, !!app.doc]).toEqual([true, IDLE, 1, true]);
  }, 30_000);

  it('(다) 고침 F2 — 나무 줄에 초점이 있어도 Alt·⌘ + ←·→(브라우저 뒤로·앞으로 가기)는 막지 않고 줄을 접거나 옮기지 않는다, 수식 글쇠 없는 ←·→는 그대로 접고 편다', async () => {
    inner.panel.setTab('tree');
    await settle();
    const first = root.querySelector<HTMLElement>('.tree-row[aria-expanded="true"]');
    expect(first).not.toBeNull();
    const key = first!.dataset.key;
    const row = (): HTMLElement => [...root.querySelectorAll<HTMLElement>('.tree-row')].find((r) => r.dataset.key === key)!;
    row().focus();
    const browser = HISTORY_KEYS.map(press);
    await settle();
    const kept = [row().getAttribute('aria-expanded'), document.activeElement === row()];
    row().focus();
    const left = press({ key: 'ArrowLeft', code: 'ArrowLeft' });
    await settle();
    const closed = row().getAttribute('aria-expanded');
    row().focus();
    const right = press({ key: 'ArrowRight', code: 'ArrowRight' });
    await settle();
    expect([browser, kept, left, closed, right, row().getAttribute('aria-expanded')]).toEqual([[true, true, true, true], ['true', true], false, 'false', false, 'true']);
  });

  it('(다) 고침 F2 — 패널 크기 손잡이도 Alt·⌘ + ←·→는 막지 않고 폭을 바꾸지 않는다, 수식 글쇠 없는 ←는 그대로 넓힌다', () => {
    const el = inner.resizer.el;
    const width = (): string => root.style.getPropertyValue('--panel-w');
    /** 손잡이에 keydown(초점 칸과 상관없이) — 막지 않았으면 true */
    const send = (init: KeyboardEventInit): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    try {
      el.dispatchEvent(new MouseEvent('dblclick'));
      const before = width();
      const browser = HISTORY_KEYS.map(send);
      const kept = width();
      const plain = send({ key: 'ArrowLeft', code: 'ArrowLeft' });
      expect([before, browser, kept, plain, width() !== '']).toEqual(['', [true, true, true, true], '', false, true]);
    } finally {
      el.dispatchEvent(new MouseEvent('dblclick'));
    }
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
