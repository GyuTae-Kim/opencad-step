// @vitest-environment jsdom
/**
 * 276차(재발 막기): 브라우저 쪽 번역(Chrome·Edge 「이 페이지 번역」) 견딤 — 앱은 다섯 언어를 스스로 내지만 그 밖 언어(베트남어·태국어 등) 사용자는 브라우저 번역을 켠다.
 * 번역기는 글 마디를 `<font style="vertical-align: inherit;"><font …>옮긴 글</font></font>`로 바꿔 넣고(원래 마디는 DOM에서 떨어진다) `<html lang>`을 대상 언어로 바꾼다(리드가 적어 둔 기준).
 * (가) 앱이 쥐고 있던 글 마디를 고쳐도 화면에 남은 것이 번역기가 넣은 옛 글이면 어김(분해 띠 값 — 쥔 Text 마디의 nodeValue) — 값 칸을 통째로 갈고, 수·단위 칸은 translate="no".
 * (나) 앱 번역층(MutationObserver — i18n.ts)과 번역기가 서로를 다시 부르며 돌면 어김(영어 화면을 한국어로 번역하면 번역기 글이 사전 원문이라 앱이 영어로 되돌리고 번역기가 다시 …)
 *     — 번역층은 번역기 `<font>` 안 글을 옮기지 않는다(SKIP).
 * (다) 번역되면 뜻이 깨지는 글(파일 이름·부품 이름·수와 단위)이 translate="no"인지 — 앱 번역층이 파일 글로 건너뛰는 칸(SKIP 클래스)을 만드는 곳은 translate="no"도.
 * (라) 화면 글을 읽어 판단하는 코드가 번역된 글에서 다르게 동작하면 어김(도구 막대 setLabel이 화면 글과 견줘 다시 그릴 때마다 번역 글을 지우고 원문을 넣었다).
 * (마) `<html lang>`으로 화면 언어를 읽던 곳(수 꼴·캔버스 측정 글·CSV 머리·최근 문서 시각)이 번역기가 바꾼 lang(사전 없는 언어)을 따라 앱 화면 언어와 갈리면 어김 —
 *     번역층이 고른 화면 언어(display.ts screenLanguage)로.
 * - 1부 소스 글: 위 다섯 꼴을 src 전체 .ts에서 세어 어긴 것 목록 전체를 메시지로 낸다(고치기 전 N → 고친 뒤 0).
 * - 2부 분해 손질 도구(jsdom — explodetool 시험 꼴: 실제 코어 Viewer3d·앱이 건네는 것): 끄는 동안 번역 흉내를 켜고 더 끌면 보이는 값이 새 값.
 * - 3부·4부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — print275 꼴):
 *   한국어 화면을 베트남어로(표시 글자를 붙인 흉내), 영어 화면을 한국어로(사전을 거꾸로 — 번역기가 사전 원문과 같은 글을 내는 꼴) 번역한다. 번역을 켜기 전 보통 화면은 그대로인지도.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(275차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐. 12번: src를 소스 글로 읽는다.
 *   18번: 이 파일이 건 시계(앱·코어·번역 흉내의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { computeFrame, projectToScreen, type CameraState } from 'opencad-viewer3d/camera';
import type { Mesh3d, Pick3d, Viewer3d } from 'opencad-viewer3d';
import { touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { Fmt } from '../../src/app/display';
import type { ProductNode, StepDoc } from '../../src/app/doc';
import { EXPLODE_SCALE, explodeMoves, explodePlan, type ExplodePlan } from '../../src/app/explode';
import { ExplodeTweakTool, type TweakHost } from '../../src/app/explodetool';
import { dragDistanceLines } from '../../src/app/explodetweak';
import { formatBytes } from '../../src/app/format';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { jsdomViewer } from './jsdomview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);
/** 파일마다 맞은 수(0은 뺌) */
function tally(re: RegExp): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [f, t] of SRC) {
    const n = [...t.matchAll(re)].length;
    if (n) o[f] = n;
  }
  return o;
}
/** 셈 표가 다르면 어긴 줄(파일마다 셈·기대) */
function differ(what: string, got: Record<string, number>, want: Record<string, number>): string[] {
  return [...new Set([...Object.keys(got), ...Object.keys(want)])].sort().flatMap((f) => (got[f] === want[f] ? [] : [`${what}: ${f} ${got[f] ?? 0} (기대 ${want[f] ?? 0})`]));
}

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), intervals: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  g.setInterval = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setInterval(() => {
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.intervals.add(id);
    return id;
  };
  g.clearInterval = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.intervals.delete(id);
    real.clearInterval(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  for (const id of clocks.timeouts) real.clearTimeout(id);
  for (const id of clocks.intervals) real.clearInterval(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.intervals.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 번역 흉내 ─────────────────────────

/** 베트남어 흉내: 글 앞에 표시 글자(이미 옮긴 글은 그대로) */
const MARK = '⟦vi⟧';
const toVi = (s: string): string => (s.trim() && !s.includes(MARK) ? MARK + s : s);
const stripVi = (s: string): string => s.split(MARK).join('');

/**
 * 브라우저 쪽 번역 흉내(Chrome·Edge 꼴): 켜면 `<html lang>`을 대상 언어로·translated-ltr 표지, 문서 글 마디(translate="no"·notranslate·script·style·textarea 밖,
 * 빈칸만인 마디 빼고)를 `<font style="vertical-align: inherit;"><font …>옮긴 글</font></font>`로 바꿔 넣는다(원래 마디는 떨어진다). 그 뒤 들어오거나 바뀐 글은
 * 모아 다음 시계에 옮긴다(제 `<font>` 안 글이 바뀌면 그 글을 다시 옮김). 옮기는 차례는 cap번까지(서로 부르며 돌면 거기서 멈춘다 — 셈은 passes)
 */
class PageTranslator {
  passes = 0;
  writes = 0;
  private mo: MutationObserver | null = null;
  private readonly queued = new Set<Node>();
  private timer: Timer | null = null;
  private saved: [lang: string, marked: boolean] = ['', false];
  constructor(
    private readonly to: string,
    private readonly tr: (s: string) => string,
    readonly cap = 60,
  ) {}
  start(): void {
    const html = document.documentElement;
    this.saved = [html.lang, html.classList.contains('translated-ltr')];
    html.lang = this.to;
    html.classList.add('translated-ltr');
    for (const t of this.texts(document.body)) this.put(t);
    this.mo = new MutationObserver((rs) => {
      for (const r of rs) {
        if (r.type === 'characterData') this.queued.add(r.target);
        else r.addedNodes.forEach((n) => this.queued.add(n));
      }
      if (!this.timer && this.passes < this.cap) this.timer = setTimeout(() => this.pass(), 0);
    });
    this.mo.observe(document.body, { subtree: true, childList: true, characterData: true });
  }
  stop(): void {
    this.mo?.disconnect();
    this.mo = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const html = document.documentElement;
    html.lang = this.saved[0];
    html.classList.toggle('translated-ltr', this.saved[1]);
  }
  private texts(n: Node): Text[] {
    if (n.nodeType === Node.TEXT_NODE) return [n as Text];
    const out: Text[] = [];
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let x = w.nextNode(); x; x = w.nextNode()) out.push(x as Text);
    return out;
  }
  private put(t: Text): void {
    const p = t.parentElement;
    if (!p || !t.isConnected || !t.data.trim() || p.closest('[translate="no"], .notranslate, script, style, textarea')) return;
    if (p.localName === 'font') {
      const v = this.tr(t.data);
      if (v !== t.data) {
        t.data = v;
        this.writes++;
      }
      return;
    }
    const outer = document.createElement('font');
    outer.setAttribute('style', 'vertical-align: inherit;');
    const inner = outer.cloneNode() as HTMLElement;
    inner.textContent = this.tr(t.data);
    outer.append(inner);
    t.replaceWith(outer);
    this.writes++;
  }
  private pass(): void {
    this.timer = null;
    this.passes++;
    const q = [...this.queued];
    this.queued.clear();
    for (const n of q) for (const t of this.texts(n)) this.put(t);
  }
}

// ───────────────────────── 1부: 소스 글 ─────────────────────────

const I18N = 'src/app/i18n.ts';
const ETOOL = 'src/app/explodetool.ts';

describe('276차 감사 표(소스 글): 브라우저 쪽 번역에 닿는 자리', () => {
  it('(가) 쥔 글 마디 고치기·(나) 번역기 <font> 건너뛰기·(다) 번역하지 않을 칸 translate="no"·(라) 화면 글과 견주기·(마) <html lang> 읽기 — 어긴 것 0', () => {
    const bad: string[] = [];
    // (가) 글 마디의 글을 고치는 곳(nodeValue·data 쓰기)은 번역층 마디 옮기기(i18n.ts update) 하나, 글 마디를 만들어 쥐는 곳 0(app.ts 여는 중 단계는 replaceChildren으로 통째 갈기)
    bad.push(...differ('(가) 글 마디 글 고치기', tally(/\.(?:nodeValue|data)\s*=(?![=>])/g), { [I18N]: 1 }));
    bad.push(...differ('(가) 글 마디 만들기', tally(/createTextNode\(/g), { 'src/app/app.ts': 2 }));
    // (나) 번역층은 번역기 <font>(앱은 만들지 않는다) 안 글을 옮기지 않는다
    if (!/const SKIP = '[^']*, font';/.test(textOf(I18N))) bad.push('(나) i18n.ts SKIP에 font 없음 — 번역층이 번역기 글을 다시 옮김');
    // (다) 앱 번역층이 파일 글로 건너뛰는 칸(SKIP 클래스)을 만드는 h()는 브라우저 번역에도 translate="no"
    const skip = textOf(I18N).match(/const SKIP = '([^']*)'/)?.[1] ?? '';
    // 선택자마다 맨 뒤 칸(건너뛰는 그 칸 — 「.tree .name」의 .name, :not() 안은 뺌)의 클래스
    const classes = [...new Set(skip.split(',').flatMap((sel) => [...sel.trim().split(/\s+/).at(-1)!.replace(/:not\([^)]*\)/g, '').matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]!)))];
    for (const [f, t] of SRC)
      for (const m of t.matchAll(/h\('[a-z0-9]+', \{ class: '([\w -]+)'[^}]*\}/g))
        if (m[1]!.split(' ').some((c) => classes.includes(c)) && !m[0].includes("translate: 'no'")) bad.push(`(다) ${f}: ${m[0]} — 번역층이 파일 글로 건너뛰는 칸인데 translate="no" 없음`);
    if (!textOf(ETOOL).includes("const t = h('span', { translate: 'no' }, v);")) bad.push('(다) explodetool.ts: 분해 띠 값(수·단위) 칸이 translate="no" 칸이 아님');
    bad.push(
      ...differ("(다) translate: 'no'", tally(/translate: [^,}]*'no'/g), {
        // 파일 주소로 열기(openurl): 다른 사이트 확인 창의 주소 전체(code — 남이 준 주소 글) 하나 더(2 → 3)
        'src/app/app.ts': 3,
        [ETOOL]: 1,
        'src/app/ftext.ts': 1,
        'src/app/keysnap.ts': 1,
        'src/app/menu.ts': 1,
        'src/app/panelview.ts': 1,
        // 555차: 파일이 적은 형상 검증 값의 수 칸(뒤의 견준 글은 번역한다)
        'src/app/propsview.ts': 2,
        // 560차: 단면 성질의 값 칸(수와 단위 · 축 — 「모든 방향」만 번역한다)
        'src/app/sectionview.ts': 1,
        'src/app/treeview.ts': 1,
        // STEP STL 변환 쪽 결과 줄: 파일 이름·크기 글·해석기·브라우저 날 글(영어 — lang="en")
        'src/convert/tool.ts': 3,
      }),
    );
    // (라) 화면 글(textContent)과 견줘 판단하는 곳은 언어 메뉴 항목 이름(site-kit — translate="no" 칸)뿐, innerText 0
    bad.push(...differ('(라) 화면 글과 견주기', tally(/textContent\s*[!=]==|[!=]==\s*[\w.$?!]*\.textContent/g), { [I18N]: 1 }));
    bad.push(...differ('(라) innerText', tally(/\.innerText/g), {}));
    // (마) <html lang> 읽기는 화면 언어 한 곳(display.ts screenLanguage — 번역층이 서기 전만)과 가상 커서 알림 영역(keysnap.ts — 앱 언어 알림 때만 견줌)
    bad.push(...differ('(마) <html lang> 읽기', tally(/documentElement\.lang(?!\s*=[^=])/g), { 'src/app/display.ts': 1, 'src/app/keysnap.ts': 3 }));
    if (!/document\.documentElement\.lang = language;\s*setScreenLanguage\(language\);/.test(textOf(I18N))) bad.push('(마) i18n.ts: <html lang>을 쓸 때 화면 언어(setScreenLanguage)를 함께 적지 않음');
    expect(bad).toEqual([]);
  });
});

// ───────────────────────── 2부: 분해 손질 도구 ─────────────────────────

const box = (id: string, c: [number, number, number]): Mesh3d => ({
  id,
  positions: Float32Array.from([c[0] - 1, c[1] - 1, c[2] - 1, c[0] + 1, c[1] + 1, c[2] + 1, c[0] + 1, c[1] - 1, c[2] - 1]),
  indices: Uint32Array.from([0, 1, 2]),
  color: [0.7, 0.7, 0.7, 1],
});
const node = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
const MESHES = [box('a', [-3, 0, 0]), box('b', [3, 0, 0])];
const CAM: CameraState = { target: [0, 0, 0], distance: 40, yaw: 0, pitch: 0, projection: 'perspective', fovY: (40 * Math.PI) / 180 };
const FRAME = computeFrame(CAM, 800, 600, { center: CAM.target, radius: CAM.distance });
const add = (a: readonly number[], b: readonly number[]): number[] => a.map((x, i) => x + b[i]!);

describe('276차 분해 손질 도구: 끄는 동안 번역을 켜도 옮긴 거리 글이 새 값', () => {
  it('(가) 번역 흉내가 거리 글을 <font>로 바꿔 넣은 뒤 더 끌면 보이는 값 칸마다 새 값(같은 글상자) — 번역 전 보통 끌기도 그대로', () => {
    document.body.innerHTML = '';
    const env = jsdomViewer();
    const canvas = env.viewer.canvas;
    const doc = { id: 1, name: 'f.stp', size: 10, scene: { units: 'mm' }, products: [node('R', [], [node('a', ['a']), node('b', ['b'])])], vis: { pmiIds: new Set() }, explode: 0.5, selKey: null, items: null, pick: null, body: null } as unknown as StepDoc;
    let plan: ExplodePlan | null = null;
    const planOf = (d: StepDoc): ExplodePlan => (plan ??= explodePlan(MESHES, d.products, 'all', 'free'));
    const shownB = (): number[] => add([3.5, -1, 0.5], explodeMoves(planOf(doc), doc.explode, EXPLODE_SCALE, doc.tweaks?.resolve(planOf(doc), 'free', undefined)).get('b') ?? [0, 0, 0]);
    const viewer = { canvas, getCamera: () => ({ ...CAM }) } as unknown as Viewer3d;
    const host: TweakHost = {
      live: () => ({ doc, viewer }),
      opened: () => doc,
      setup: () => ({ mode: 'all', axis: 'free', view: null }),
      pick: (x) => (x < 100 ? null : ({ kind: 'mesh', id: 'b', index: 0, point: shownB() } as Pick3d)),
      select: () => void (doc.selKey = '0/1'),
      plan: planOf,
      redraw: () => {},
      looks: () => {},
      toast: () => {},
      menu: () => {},
      recent: { backend: null },
      deliver: async () => 'saved',
      aim: () => {},
      fmt: () => new Fmt('mm'),
    };
    const tool = new ExplodeTweakTool(host);
    tool.attach(env.viewer);
    const tr = new PageTranslator('vi', toVi);
    const fire = (type: string, x: number, y: number): boolean => canvas.dispatchEvent(touchPointerEvent(type, 1, x, y, 'mouse'));
    try {
      tool.move(true);
      const p0 = shownB();
      const s = projectToScreen(FRAME, p0)!;
      const label = (): HTMLElement | null => canvas.parentElement!.querySelector<HTMLElement>('.explode-dist');
      /** 값 칸마다 [보이는 글, 그 줄의 새 값] — 보이는 글이 새 값으로 끝나지 않으면 어김 */
      const stale = (): string[] => {
        const want = dragDistanceLines('free', null, add(shownB(), p0.map((v) => -v)), new Fmt('mm')).flat();
        const parts = [...(label()?.querySelectorAll('.explode-dist-part') ?? [])];
        return parts.length !== want.length ? [`칸 ${parts.length} (기대 ${want.length})`] : parts.flatMap((p, i) => (p.textContent!.endsWith(` ${want[i]![1]}`) ? [] : [`${p.textContent} — 새 값 ${want[i]![1]}`]));
      };
      fire('pointerdown', s[0], s[1]);
      fire('pointermove', s[0] + 41.3, s[1] - 17.9);
      const el = label();
      // 번역 전 보통 끌기: 같은 글상자에서 값만 바뀐다
      fire('pointermove', s[0] + 60.2, s[1] - 22.4);
      const plain = [label() === el, stale()];
      // 번역을 켜면 거리 이름 글(「옮긴 거리」)은 <font>로 바뀌고, 더 끌면 값 칸은 새 값이어야 한다
      tr.start();
      const fonts = el?.querySelectorAll('font').length ?? 0;
      fire('pointermove', s[0] + 83.7, s[1] - 29.1);
      expect([el !== null, plain, fonts > 0, label() === el, stale()]).toEqual([true, [true, []], true, true, []]);
      fire('pointerup', s[0] + 83.7, s[1] - 29.1);
    } finally {
      tr.stop();
      tool.cancel();
      env.restore();
      document.body.innerHTML = '';
    }
  });
});

// ───────────────────────── 3부·4부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — print275 꼴: 같은 해석 함수) */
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

/** 영어 사전(원문 ← 값 — 영어 화면을 한국어로 옮기는 번역기가 사전 원문과 같은 글을 내는 꼴) */
const EN = JSON.parse(read('site/locales/en.json')) as Record<string, string>;
const BACK = new Map(Object.entries(EN).map(([k, v]) => [v, k]));
const toKo = (s: string): string => {
  const k = BACK.get(s.trim());
  return k === undefined ? s : s.replace(s.trim(), k);
};
/** 측정 글 시험 값(코어가 그리는 캔버스 글 — 번역기가 못 옮긴다) */
const MEASURE = { distance: 1234.5678, dx: 1000.25, dy: -2.5, dz: 3 };

describe('276차 실제 앱: 브라우저 쪽 번역을 켜도 살아 있는 글·번역하지 않을 칸·도구 막대·화면 언어가 바르고, 번역층과 번역기가 서로 부르며 돌지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(275차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await import('../../site/locales/en.json');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다, 시스템 테마는 밝음)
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
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, print275 꼴: 조용함은 그림 두 번 전부터 잰다) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  /** 주소(언어)를 그 꼴로 두고 앱 → 번역층 → start → 예제 열기(main.ts 차례) */
  async function boot(url: string): Promise<void> {
    unlocalize?.();
    root?.remove();
    history.replaceState(null, '', url);
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
  }
  /** 측정 글 꼴(코어 캔버스 글 — 앱이 넘긴 함수)과 크기 글: 표시 설정을 바꾼 꼴(refreshFmt)로 다시 받는다 */
  function formats(): [string[], string] {
    const spy = vi.spyOn(app.viewer!, 'setMeasureFormat');
    try {
      app.refreshFmt();
      const f = spy.mock.calls.at(-1)?.[0] as ((m: typeof MEASURE) => string[]) | undefined;
      return [f ? f(MEASURE) : [], formatBytes(12_900)];
    } finally {
      spy.mockRestore();
    }
  }
  const toolbar = (): { refresh(): void } => (app as unknown as { toolbar: { refresh(): void } }).toolbar;
  const labelOf = (tool: string): HTMLElement => root.querySelector<HTMLElement>(`.toolbar [data-tool="${tool}"] .btn-label`)!;

  it('한국어 화면을 베트남어로: (다) 파일 이름 칸은 그대로, (라) 도구 막대를 다시 그려도 번역 글이 남고 바뀐 글만 갈림, (가) 고른 것 글이 새 값, (마) 수 꼴·측정 글은 앱 화면 언어 그대로, (나) 번역 차례가 끝난다', async () => {
    await boot('/');
    const name = app.doc!.name;
    // 번역을 켜기 전 보통 화면: 도구 막대를 다시 그려도 글 칸을 갈지 않는다, 측정 글·크기 글 기준
    const plainLabels = [...root.querySelectorAll('.toolbar .btn-label')].map((s) => s.firstChild);
    toolbar().refresh();
    const plainKept = [...root.querySelectorAll('.toolbar .btn-label')].every((s, i) => s.firstChild === plainLabels[i]);
    const base = formats();
    const tr = new PageTranslator('vi', toVi);
    try {
      tr.start();
      await settle();
      // (다) 파일 이름(제목 막대)은 번역하지 않는 칸
      const docName = root.querySelector('.doc-name')!.textContent;
      // (라) 다시 그려도 번역기 <font>가 그대로(같은 원문을 다시 넣어 번역 글을 지우지 않는다)
      toolbar().refresh();
      const erased = [...root.querySelectorAll('.toolbar .btn-label')].filter((s) => s.textContent!.trim() && !s.querySelector('font')).map((s) => s.textContent);
      // 원근 → 평행: 바뀐 글은 새 글로 갈리고 번역기가 다시 옮긴다
      root.querySelector<HTMLButtonElement>('.toolbar [data-tool="perspective"]')!.click();
      await settle();
      const proj = labelOf('perspective').textContent;
      root.querySelector<HTMLButtonElement>('.toolbar [data-tool="perspective"]')!.click();
      await settle();
      // (가) 통째로 가는 살아 있는 글(상태 막대 고른 것)은 새 값이 보인다
      app.selectKey('0');
      await settle();
      const sel = root.querySelector('.status-sel')!.textContent!;
      // (마) 번역기가 <html lang>을 vi로 바꿔도 수 꼴(소수점·묶음)·측정 글은 앱 화면 언어(한국어) 그대로
      const after = formats();
      expect([plainKept, docName, erased, proj, sel.includes(MARK), stripVi(sel).startsWith('고른 것: '), after, tr.passes < tr.cap, uncaught]).toEqual([
        true,
        name,
        [],
        `${MARK}평행`,
        true,
        true,
        base,
        true,
        [],
      ]);
    } finally {
      tr.stop();
    }
  }, 30_000);

  it('영어 화면을 한국어로(번역기 글 = 사전 원문): (나) 번역층이 번역기 글을 영어로 되돌리지 않아 번역 차례가 곧 끝나고, (마) 측정 글은 영어 그대로 — 번역 전 보통 화면도 영어', async () => {
    await boot('/?lang=en');
    const open = (): string => root.querySelector('.titlebar .btn.primary .btn-label')!.textContent!;
    const before = [document.documentElement.lang, open(), labelOf('perspective').textContent];
    const base = formats();
    const tr = new PageTranslator('ko', toKo);
    try {
      tr.start();
      await settle();
      const shown = [open(), labelOf('perspective').textContent];
      const after = formats();
      expect([before, base[0][0]!.startsWith(`${EN['거리']} `), shown, tr.passes < tr.cap, after, uncaught]).toEqual([['en', EN['열기'], EN['원근']], true, ['열기', '원근'], true, base, []]);
    } finally {
      tr.stop();
    }
  }, 30_000);
});
