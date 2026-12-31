// @vitest-environment jsdom
/**
 * 342차(WCAG 4.1.2 이름·역할·값 — NC 331차와 같은 주제, 재발 막기): 값 위젯(밀대·진행 막대·창 가르개·숫자 칸)은 화면 읽기에 사람이 읽는 값을 주어야 한다 —
 * input range·progressbar는 aria-valuetext가 없으면 속 수(0~1000·0~100)를 날 숫자로 읽어 단위·뜻이 빠진다(1.3.1과 맞물림).
 * - 값 위젯 표(WIDGETS — README 개발 342차 (A) 표): src에서 값 위젯을 만드는 자리 6(단면 위치 밀대·단면 위치 숫자 칸·분해 정도 밀대·여는 중 진행 막대·패널 크기 손잡이·
 *   밀도 직접 입력)과 값 글(aria-valuetext)을 두는 자리 3을 파일마다 센다 — 새 값 위젯이 생기면 표에 적고 이 감사를 다시 해야 통과.
 * - 342차 고침(V4): 여는 중 진행 막대는 aria-valuenow만 있어, 주소로 받는 동안 크기를 모르면(content-length 없음) 보이는 글은 받은 양(「48.8 KB」 — 248차)인데
 *   화면 읽기는 늘 「0%」를, 크기를 알면 「48.8 KB / 293 KB」 대신 「17%」를 읽었다. 이제 그 보이는 글(백분율 자리 .busy-pct)을 같은 자리에서 aria-valuetext로(새 원문·새 듣개 0).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — help333 꼴)에서 ①~⑤를 단언(어긴 것 목록 전체를 메시지로):
 *   ① 값 글이 옆에 보이는 값 글과 같다(단면 「X = 12.5 mm」·분해 「42%」·진행 「48.8 KB」), ② 다섯 언어에서 수 꼴이 그 언어(독일어 「12,5」·「48,8 KB」),
 *   ③ 값이 바뀌면(끌기·단위 바꿈·다른 길·받는 조각마다) 값 글도 — 「값이 실제로 바뀐」 속성 바뀜만 센다(같은 값을 다시 넣는 차례는 셈 밖 — NC 331 시험 흠),
 *   ④ 값이 바뀌는 동안 알림 칸(aria-live·status) 바뀜 0(진행은 단계가 바뀔 때 한 번), ⑤ 밀대·숫자 칸의 화살표·Page·Home·End를 앱이 막지 않고(브라우저 몫) 한 걸음이 앱 값을 옮긴다.
 * 판단 거리(지금 꼴 그대로 — 표 J1~J4): 손잡이 값 글(0~100 정수 — 186차), 단면 숫자 칸 step(10^-자리), 손잡이 End·Page 키, 크기를 모르는 받기의 값 없는 막대.
 * 셈 밖: 코어(.viewer-host 안·뷰 큐브), site-kit(언어 메뉴·방문 통계), 메뉴 구분선(초점·값 없음).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor. 18·19번: 파일 끝에 전역·가짜·화면 언어·저장소를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: app.ts·sectionbar.ts·resize.ts·propsview.ts를 소스 글로 읽는다(값 위젯 표).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { setScreenLanguage } from '../../src/app/display';
import type { PanelTab } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(블록·한 줄)을 뺀 코드 */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

/** 값 위젯을 만드는 꼴: input range·number, 값 역할, progress·meter 요소, 역할을 setAttribute로 다는 초점 가르개 */
const WIDGET = /\btype: '(?:range|number)'|\brole: '(?:progressbar|slider|spinbutton|meter|scrollbar)'|setAttribute\('role', '(?:progressbar|slider|spinbutton|meter|scrollbar|separator)'\)|\bh\('(?:progress|meter)'/g;
/** 값 글을 두는 꼴 */
const VALUETEXT = /setAttribute\('aria-valuetext'|'aria-valuetext':/g;
/** 값 위젯 표(342차 — 자리 6, STEP STL 변환 쪽 진행 막대 하나를 더해 7, 566차 견주기 진행 막대로 8, 570차 차이 보고서 진행 막대로 9, 575차 꺾는 자리 칸으로 10): [id, 파일, 무엇, 꼴, 값 글] */
const WIDGETS: [id: string, file: string, what: string, kind: string, text: string][] = [
  ['V1', 'src/app/sectionbar.ts', '단면 위치', 'range 0~1000 step 1', 'aria-valuetext 「X = 12.5 mm」(146·233차 — 화면 언어 수 꼴)'],
  ['V2', 'src/app/sectionbar.ts', '단면 위치(숫자)', 'number step 10^-자리', '값 + 설명 단위(174차) — J2 step'],
  ['V3', 'src/app/app.ts', '분해 정도', 'range 0~100 step 1', 'aria-valuetext 「42%」(146차 — 옆 값 글)'],
  ['V4', 'src/app/app.ts', '해석 진행률', 'progressbar 0~100', 'aria-valuetext = 보이는 백분율·받은 양(342차 고침)'],
  ['V5', 'src/app/resize.ts', '패널 폭·시트 높이', 'separator 0~100', 'aria-valuenow 정수만(186차) — J1 값 글·J3 End·Page'],
  ['V6', 'src/app/propsview.ts', '밀도 직접 입력(g/cm³)', 'number 0.01~ step 0.01', '이름에 단위'],
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 결과 줄마다 진행(바뀔 때 알리지 않음 — 시작·끝은 상태 칸이 알림)
  ['V7', 'src/convert/tool.ts', 'STEP STL 변환 쪽 파일 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 = 파일 이름(aria-labelledby) — 따로 둔 값 글 없음'],
  // 566차: 단계 글은 상태 줄(role=status)이 단계마다 알린다
  ['V8', 'src/app/compareview.ts', '앞 판과 견주기의 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「앞 판과 견주기」 — 따로 둔 값 글 없음'],
  ['V12', 'src/app/drawset.ts', '부품 도면을 그리는 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「부품 도면을 그리는 중」, 옆에 그린 수와 남은 시간의 글(590차)'],
  ['V13', 'src/app/findgroup.ts', '끼움 표와 체결 부품 표의 한계 셋씩', 'number step any', '감싼 라벨이 이름과 단위를 품음(591 · 593차)'],
  ['V14', 'src/app/quoteview.ts', '가공 견적의 소재를 찾는 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「소재와 가공을 찾는 중」, 위에 하는 일의 글(592차)'],
  ['V15', 'src/app/quoteview.ts', '가공 견적의 값 다섯과 여유', 'number step any', '감싼 라벨이 이름과 단위를 품음(592차)'],
  ['V16', 'src/app/revisefield.ts', '앞 판을 읽어 견주는 진행(부품 도면 · 견적의 창)', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「앞 판을 읽어 견주는 중」, 단계는 옆의 상태 글(595차)'],
  ['V17', 'src/app/moveview.ts', '움직여 보기의 막대', 'range 처음~끝 step any', 'aria-valuetext 「42.5°」 · 「12 mm」(597차 — 화면 언어 수 꼴)'],
  ['V18', 'src/app/moveview.ts', '움직여 보기의 지금 각 · 길이', 'number step any', '감싼 라벨이 이름과 단위를 품음(597차)'],
  ['V19', 'src/app/nestview.ts', '원판에 앉히기의 값 칸들', 'number step any', 'aria-label이 보이는 글에 묶음의 이름을 더한 것, 단위는 감싼 라벨에(606차)'],
  ['V20', 'src/app/nestview.ts', '배치에서 한 번에 옮기는 거리', 'number step any', '감싼 라벨이 단위를 품음(606차)'],
  ['V21', 'src/app/nestview.ts', '원판에 앉히는 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「원판에 앉히는 중」, 아래에 하는 일의 글(606차)'],
  ['V22', 'src/app/foldview.ts', '접는 차례의 공구와 인장 강도', 'number step any', '감싼 라벨이 이름과 단위를 품음(607차)'],
  ['V23', 'src/app/drillview.ts', '드릴 프로그램의 높이 · 공구의 값 · 나사 깊이', 'number step any', '감싼 라벨이 이름과 단위를 품고, 공구와 규격의 이름은 aria-label에(608차)'],
  ['V11', 'src/app/flatview.ts', '판금 전개도의 K 값 · 펼친 길이 · 공제값', 'number step any', '감싼 라벨이나 aria-label이 이름, 단위는 열 머리(588차)'],
  ['V10', 'src/app/cutlist.ts', '이은 단면의 꺾는 자리', 'number step any', '감싼 라벨이 이름과 단위를 품음'],
  ['V9', 'src/app/compareview.ts', '차이 보고서를 만드는 진행', 'progress 0~줄 수(브라우저가 백분율로 읽음)', '이름 「차이 보고서를 만드는 중」 — 따로 둔 값 글 없음'],
  ['V9a', 'src/app/madeview.ts', '전에 만든 부품을 찾는 진행', 'progress 0~1(브라우저가 백분율로 읽음)', '이름 「전에 만든 부품 찾기」 — 따로 둔 값 글 없음(617차)'],
];

describe('342차 값 위젯 표(소스 글)', () => {
  it('src의 값 위젯 자리 23이 표와 같고(새 위젯은 표에 적고 감사), 값 글을 두는 자리는 밀대 셋·진행 막대 하나', () => {
    const count = (re: RegExp): Record<string, number> =>
      Object.fromEntries(
        tsFiles('src').flatMap((f) => {
          const n = codeOf(readFileSync(join(ROOT, f), 'utf8')).match(re)?.length ?? 0;
          return n ? [[f, n]] : [];
        }),
      );
    const by = (rows: typeof WIDGETS): Record<string, number> => rows.reduce<Record<string, number>>((o, [, f]) => ({ ...o, [f]: (o[f] ?? 0) + 1 }), {});
    expect(count(WIDGET)).toEqual(by(WIDGETS));
    expect(count(VALUETEXT)).toEqual(by(WIDGETS.filter(([, , , , t]) => t.startsWith('aria-valuetext'))));
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — help333 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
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
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();
/** 넓은 화면 마우스(앱이 듣는 질의 — 모두 아님) */
function fakeMatchMedia(media: string): unknown {
  return { media, matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} };
}
const tidy = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const q = <T extends Element = HTMLElement>(s: string): T | null => document.querySelector<T>(s);
/** 알림 칸(화면 읽기 프로그램이 바뀐 글을 알리는 칸 — status244와 같은 꼴) */
const LIVE = '[role=status], [role=alert], [role=log], [aria-live]:not([aria-live=off])';
const WAIT = { timeout: 5000 };
/** 밀대가 스스로 쓰는 키(브라우저가 값을 옮김 — 앱이 막으면 안 됨) */
const RANGE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];
const key = (el: Element, k: string): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};

/** el의 속성 name이 실제로 바뀐 새 값들 — 같은 값을 다시 넣은 기록은 뺀다(기록 i의 새 값 = 기록 i+1의 옛 값, 끝은 지금 값) */
function changes(el: Element, name: string): () => string[] {
  const olds: (string | null)[] = [];
  const mo = new MutationObserver((rs) => rs.forEach((r) => olds.push(r.oldValue)));
  mo.observe(el, { attributes: true, attributeFilter: [name], attributeOldValue: true });
  return () => {
    mo.takeRecords().forEach((r) => olds.push(r.oldValue));
    mo.disconnect();
    const news = [...olds.slice(1), el.getAttribute(name)];
    return olds.flatMap((old, i) => (old !== news[i] ? [String(news[i])] : []));
  };
}
/** 알림 칸 안에 글이 든 바뀜(넣은 마디·글 바꿈 — status244 꼴): 「칸 class: 글」 */
function liveChanges(): () => string[] {
  const seen: string[] = [];
  const take = (rs: MutationRecord[]): void => {
    for (const r of rs) {
      const el = r.target instanceof Element ? r.target : r.target.parentElement;
      const live = el?.closest(LIVE);
      if (live && (r.addedNodes.length > 0 || r.type === 'characterData')) seen.push(`${live.classList[0] ?? live.tagName}: ${tidy(live.textContent).slice(0, 60)}`);
    }
  };
  const mo = new MutationObserver(take);
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    take(mo.takeRecords());
    mo.disconnect();
    return seen;
  };
}

type Read = { done: boolean; value?: Uint8Array };
/** 가짜 주소 받기(remain248 꼴): 몸통 읽기를 시험이 조각마다 넘긴다. total이 없으면 content-length 머리 없음(받은 양만) */
function feed(total: number | null) {
  const waiting: ((r: Read) => void)[] = [];
  const res = {
    ok: true,
    status: 200,
    headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' && total ? String(total) : null) },
    body: { getReader: () => ({ read: () => new Promise<Read>((r) => waiting.push(r)) }) },
  };
  return {
    res,
    ready: (): boolean => waiting.length === 1,
    push: (n: number | null): void => waiting.shift()!(n === null ? { done: true } : { done: false, value: new Uint8Array(n) }),
  };
}

describe('342차 실제 앱: 값 위젯이 사람이 읽는 값을 주고 값이 바뀌면 함께 바뀐다(WCAG 4.1.2)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { panel: { setTab(t: PanelTab): void } } => app as unknown as { panel: { setTab(t: PanelTab): void } };

  /** 주소로 받는 동안 조각마다 [백분율 자리 글, 막대 aria-valuetext, 막대 aria-valuenow]와 그동안 알림 칸 바뀜 — 끝에 취소 */
  async function download(total: number | null, chunks: number[]): Promise<{ rows: string[][]; heard: string[]; inLive: boolean }> {
    const f = feed(total);
    vi.stubGlobal('fetch', vi.fn(async () => f.res));
    const opened = app.openUrl('files/a.stp');
    const bar = q('.busy-bar')!;
    const pct = q('.busy-pct')!;
    // 숨었던 카드는 빈 단계 칸을 한 번 그린 뒤 첫 글(157차), 받기 고리가 첫 조각을 기다림
    await vi.waitFor(() => expect([q('.busy-stage')?.textContent, f.ready()]).toEqual(['파일 받는 중…', true]), WAIT);
    // 받기 고리는 앞 진행에서 80 ms가 지나야 다음 진행을 넘긴다 — 시계를 부를 때마다 100 ms씩(remain248 꼴)
    let t = performance.now();
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const ears = liveChanges();
    const rows: string[][] = [];
    for (const n of chunks) {
      f.push(n);
      await vi.waitFor(() => expect(f.ready()).toBe(true), WAIT);
      rows.push([pct.textContent ?? '', bar.getAttribute('aria-valuetext') ?? '(없음)', bar.getAttribute('aria-valuenow') ?? '']);
    }
    const heard = ears();
    clock.mockRestore();
    const inLive = !!bar.closest(LIVE) || !!pct.closest(LIVE);
    app.cancel();
    f.push(null);
    expect(await opened).toBe(false);
    vi.unstubAllGlobals();
    return { rows, heard, inLive };
  }

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(help333과 같은 목록)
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
    g.matchMedia = fakeMatchMedia;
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
    await app.start();
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setScreenLanguage('');
    closeMenu();
    closeDialog();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    localStorage.clear();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    fast.restore();
  });

  it('단면·분해 밀대, 단면·밀도 숫자 칸, 패널 크기 손잡이: ① 보이는 값 글 ② 다섯 언어 ③ 값이 바뀌면 함께 ④ 알림 칸 조용 ⑤ 키는 브라우저 몫·한 걸음이 앱 값을 옮김', async () => {
    const bad: string[] = [];

    // ── 화면의 값 위젯(코어 안 빼고 — 속성 탭의 밀도 칸은 그 탭에서)이 표의 여섯 ──
    inner().panel.setTab('props');
    await settle();
    const sel = 'input[type=range], input[type=number], [role=slider], [role=progressbar], [role=spinbutton], [role=meter], progress, meter, [role=separator][tabindex]';
    const found = [...new Set([...document.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.closest('.viewer-host')).map((el) => el.classList[0] ?? el.tagName))].sort();
    if (found.join(' ') !== 'busy-bar dlg-input explode-slider panel-resizer section-num section-slider') bad.push(`화면의 값 위젯: ${found.join(' · ')}`);

    // ── V6 밀도 칸: 이름에 단위, 받는 값 간격, ↑↓는 브라우저 몫 ──
    const rho = q<HTMLInputElement>('input.dlg-input[type=number]');
    if (!rho || !rho.getAttribute('aria-label')?.includes('g/cm³') || rho.step !== '0.01' || rho.min !== '0.01') bad.push(`① V6 밀도 칸: ${rho?.getAttribute('aria-label')} · step ${rho?.step} · min ${rho?.min}`);
    else for (const k of ['ArrowUp', 'ArrowDown']) if (key(rho, k).defaultPrevented) bad.push(`⑤ V6 밀도 칸 ${k}를 앱이 막음`);
    inner().panel.setTab('tree');
    await settle();

    // ── V1·V2 단면: 숫자 칸으로 12.5 mm(떠날 때의 change 길) ──
    app.setSectionAxis('x');
    await settle();
    const slider = q<HTMLInputElement>('input.section-slider')!;
    const num = q<HTMLInputElement>('#section-pos')!;
    const vt = (): string => slider.getAttribute('aria-valuetext') ?? '(없음)';
    /** 막대 옆에 보이는 값 글(이름표 · 숫자 칸 · 단위) */
    const shown = (): string => `${tidy(q('.section-lbl')?.textContent)} ${num.value} ${tidy(q('.section-unit')?.textContent)}`;
    num.focus();
    num.value = '12.5';
    num.dispatchEvent(new Event('change'));
    num.blur();
    await settle();
    // ① 값 글 = 옆에 보이는 글(한국어 화면 — 천 단위 묶음 쉼표는 숫자 칸에 없어 빼고 견줌)
    if (vt() !== 'X = 12.5 mm' || shown() !== 'X = 12.5 mm') bad.push(`① V1 단면 밀대: 값 글 「${vt()}」 · 보이는 글 「${shown()}」`);
    if (slider.getAttribute('aria-label') !== '단면 위치' || slider.max !== '1000' || slider.step !== '1') bad.push(`V1 단면 밀대 이름·범위: ${slider.getAttribute('aria-label')} · ${slider.max} · ${slider.step}`);
    if (num.getAttribute('aria-describedby') !== 'section-unit' || tidy(q('#section-unit')?.textContent) !== 'mm' || num.step !== '0.001') bad.push(`① V2 단면 숫자 칸: 설명 ${num.getAttribute('aria-describedby')} · 단위 「${tidy(q('#section-unit')?.textContent)}」 · step ${num.step}`);
    for (const k of ['ArrowUp', 'ArrowDown']) if (key(num, k).defaultPrevented) bad.push(`⑤ V2 단면 숫자 칸 ${k}를 앱이 막음`);

    // ② 다섯 언어: 수 꼴이 그 화면 언어(번역층 언어 알림 → refreshFmt → 단면 sync), 낱말 없는 값 글
    const LANGS: [string, string][] = [
      ['en', 'X = 12.5 mm'],
      ['ja', 'X = 12.5 mm'],
      ['zh-CN', 'X = 12.5 mm'],
      ['de', 'X = 12,5 mm'],
      ['ko', 'X = 12.5 mm'],
    ];
    for (const [l, want] of LANGS) {
      setScreenLanguage(l === 'ko' ? '' : l);
      root.dispatchEvent(new CustomEvent('languagechange', { detail: l }));
      await settle();
      if (vt() !== want) bad.push(`② V1 ${l}: 「${vt()}」(「${want}」이어야)`);
    }

    // ③④ 밀대 끌기 셋(막대에 초점 — sync는 막대 값을 두고 값 글·숫자 칸만): 실제로 바뀐 값 글이 보이는 글을 따라가고 알림 칸은 조용
    const real = changes(slider, 'aria-valuetext');
    const ears = liveChanges();
    const steps: [string, string][] = [];
    slider.focus();
    for (const v of ['250', '500', '750']) {
      slider.value = v;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      steps.push([vt(), shown()]);
    }
    // ⑤ 밀대 키는 앱이 막지 않는다(routeKey — 밀대 키는 3D 보기·홈 뷰로 보내지 않음), 브라우저 PageUp 한 걸음(범위의 10%)이 앱 단면을 옮긴다
    for (const k of RANGE_KEYS) if (key(slider, k).defaultPrevented) bad.push(`⑤ V1 단면 밀대 ${k}를 앱이 막음`);
    const from = Math.round((app.viewer?.section?.t ?? NaN) * 1000);
    slider.value = String(Number(slider.value) + 100 * Number(slider.step));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    const to = Math.round((app.viewer?.section?.t ?? NaN) * 1000);
    steps.push([vt(), shown()]);
    slider.blur();
    if (from !== 750 || to !== 850) bad.push(`⑤ V1 PageUp 한 걸음: 단면 ${from} → ${to}(750 → 850이어야)`);
    for (const [a, b] of steps) if (a.replace(/,/g, '') !== b) bad.push(`①③ V1 끌기 뒤 값 글 「${a}」 ≠ 보이는 글 「${b}」`);
    // 표시 단위 바꿈(표시 설정 → refreshFmt): 값 글도 새 단위
    app.setDisplay({ unit: 'in' });
    await settle();
    steps.push([vt(), shown()]);
    if (!/^X = -?[\d.,]+ in$/.test(vt()) || vt().replace(/,/g, '') !== shown()) bad.push(`③ V1 단위 인치: 「${vt()}」 · 보이는 글 「${shown()}」`);
    app.setDisplay({ unit: 'file' });
    await settle();
    const realV1 = real();
    if (steps.some(([a]) => !realV1.includes(a)) || realV1.at(-1) !== vt()) bad.push(`③ V1 실제로 바뀐 값 글: ${realV1.join(' / ')}(보인 차례 ${steps.map(([a]) => a).join(' / ')})`);
    const heardV1 = ears();
    if (heardV1.length) bad.push(`④ 단면 밀대·단위 바꿈 동안 알림 칸: ${heardV1.join(' / ')}`);
    if (slider.closest(LIVE) || q('.section-val')?.closest(LIVE)) bad.push('④ 단면 밀대·값 글이 알림 칸 안');
    app.setSectionAxis(null);
    await settle();

    // ── V3 분해: 켜면 앱이 정한 정도, 값 글 = 옆 % 글 ──
    app.toggleExplode(true);
    await settle();
    const ex = q<HTMLInputElement>('input.explode-slider')!;
    const xv = (): string => ex.getAttribute('aria-valuetext') ?? '(없음)';
    const exShown = (): string => tidy(q('.explode-val')?.textContent);
    if (xv() !== exShown() || !/^\d+%$/.test(exShown()) || ex.getAttribute('aria-label') !== '분해 정도' || ex.max !== '100' || ex.step !== '1') bad.push(`① V3 분해 밀대: 「${xv()}」 · 보이는 「${exShown()}」 · ${ex.getAttribute('aria-label')} · ${ex.max} · ${ex.step}`);
    const realX = changes(ex, 'aria-valuetext');
    const earsX = liveChanges();
    ex.focus();
    for (const v of ['30', '60', '90']) {
      ex.value = v;
      ex.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      if (xv() !== `${v}%` || exShown() !== `${v}%` || Math.round((app.doc?.explode ?? NaN) * 100) !== Number(v)) bad.push(`③ V3 끌기 ${v}: 값 글 「${xv()}」 · 보이는 「${exShown()}」 · 분해 ${app.doc?.explode}`);
    }
    for (const k of RANGE_KEYS) if (key(ex, k).defaultPrevented) bad.push(`⑤ V3 분해 밀대 ${k}를 앱이 막음`);
    // 브라우저 PageDown 한 걸음(범위의 10%)
    ex.value = String(Number(ex.value) - 10 * Number(ex.step));
    ex.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    if (Math.round((app.doc?.explode ?? NaN) * 100) !== 80 || xv() !== '80%') bad.push(`⑤ V3 PageDown 한 걸음: 분해 ${app.doc?.explode} · 값 글 「${xv()}」(80%이어야)`);
    ex.blur();
    // 다른 길(앱 setExplode — 손질·접기·문서 바꿈과 같은 syncExplode)
    app.setExplode(0.25);
    await settle();
    if (xv() !== '25%' || exShown() !== '25%') bad.push(`③ V3 다른 길 25%: 값 글 「${xv()}」 · 보이는 「${exShown()}」`);
    const realV3 = realX();
    if (['30%', '60%', '90%', '80%', '25%'].some((w) => !realV3.includes(w)) || realV3.at(-1) !== '25%') bad.push(`③ V3 실제로 바뀐 값 글: ${realV3.join(' / ')}`);
    const heardV3 = earsX();
    if (heardV3.length) bad.push(`④ 분해 밀대 동안 알림 칸: ${heardV3.join(' / ')}`);
    if (ex.closest(LIVE) || q('.explode-val')?.closest(LIVE)) bad.push('④ 분해 밀대·값 글이 알림 칸 안');
    app.toggleExplode(false);
    await settle();

    // ── V5 패널 크기 손잡이: 0~100 정수(값 글 없음 — J1), ←는 앱이 받아 크기를 바꾼다 ──
    const sep = q('.panel-resizer')!;
    const now = Number(sep.getAttribute('aria-valuenow'));
    if (sep.tabIndex !== 0 || sep.getAttribute('aria-valuemin') !== '0' || sep.getAttribute('aria-valuemax') !== '100' || !Number.isInteger(now) || now < 0 || now > 100 || sep.hasAttribute('aria-valuetext'))
      bad.push(`① V5 손잡이 값: now ${sep.getAttribute('aria-valuenow')} · min ${sep.getAttribute('aria-valuemin')} · max ${sep.getAttribute('aria-valuemax')} · 값 글 ${sep.getAttribute('aria-valuetext')}`);
    const grow = key(sep, 'ArrowLeft');
    if (!grow.defaultPrevented || !root.style.getPropertyValue('--panel-w')) bad.push(`⑤ V5 손잡이 ←: 막음 ${grow.defaultPrevented} · --panel-w 「${root.style.getPropertyValue('--panel-w')}」`);
    await settle();

    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  it('V4 여는 중 진행 막대(342차 고침): 주소로 받는 조각마다 값 글 = 보이는 백분율 자리 글(독일어 화면 「48,8 KB」·「48,8 KB / 293 KB」), 알림 칸은 단계 한 번', async () => {
    const bad: string[] = [];
    const bar = q('.busy-bar')!;
    if (bar.getAttribute('role') !== 'progressbar' || bar.getAttribute('aria-label') !== '해석 진행률' || bar.getAttribute('aria-valuemin') !== '0' || bar.getAttribute('aria-valuemax') !== '100') bad.push(`V4 진행 막대 역할·이름·범위: ${bar.getAttribute('role')} · ${bar.getAttribute('aria-label')}`);
    // ② 받은 양은 화면 언어 꼴(formatBytes — 독일어 소수점 쉼표)
    setScreenLanguage('de');
    const unknown = await download(null, [50_000, 50_000, 50_000]);
    const known = await download(300_000, [50_000, 100_000, 150_000]);
    setScreenLanguage('');
    await settle();
    // ①③ [보이는 글, 값 글, 값] — 값 글이 받은 양. 350차(진행 표시): 크기를 모르면 값 없는 막대(J4 판단 거리를 모름 꼴로 고침 — 전에는 0),
    // 크기를 알면 받기는 막대 앞 몫(0~30% — 해석은 그 뒤, 전에는 17·50·100 뒤 해석이 0%부터 다시)
    const WANT = {
      unknown: [
        ['48,8 KB', '48,8 KB', ''],
        ['97,7 KB', '97,7 KB', ''],
        ['146 KB', '146 KB', ''],
      ],
      known: [
        ['48,8 KB / 293 KB', '48,8 KB / 293 KB', '5'],
        ['146 KB / 293 KB', '146 KB / 293 KB', '15'],
        ['293 KB / 293 KB', '293 KB / 293 KB', '30'],
      ],
    };
    if (JSON.stringify(unknown.rows) !== JSON.stringify(WANT.unknown)) bad.push(`①③ V4 크기 모름: ${JSON.stringify(unknown.rows)}`);
    if (JSON.stringify(known.rows) !== JSON.stringify(WANT.known)) bad.push(`①③ V4 크기 앎: ${JSON.stringify(known.rows)}`);
    // ④ 받는 동안 알림 칸은 단계 칸(「파일 받는 중…」) 한 번뿐, 막대·백분율 자리는 알림 칸 밖
    for (const [k, d] of [['모름', unknown], ['앎', known]] as const)
      if (d.heard.length > 1 || d.heard.some((x) => !x.startsWith('busy-stage')) || d.inLive) bad.push(`④ V4 받기(크기 ${k}): 알림 칸 ${d.heard.join(' / ')} · 막대가 알림 칸 안 ${d.inLive}`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});
