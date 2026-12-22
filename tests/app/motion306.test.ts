// @vitest-environment jsdom
/**
 * 306차(재발 막기): 움직임 줄이기(WCAG 2.3.3·2.2.2, prefers-reduced-motion: reduce) — 운영 체제 「동작 줄이기」를 켠 사용자(전정 장애·멀미)에게 앱 UI의
 * 전환·애니메이션·스크립트 움직임이 멈추는지. 리드 기준: (가) CSS 전환·애니메이션이 줄이기에서도 움직이면 어김(진행 표시처럼 뜻이 있는 것은 움직이지 않는 꼴로 남김),
 * (나) 스크립트 움직임(부드러운 굴림·rAF 고리·카메라 옮김 — 앱이 코어에 넘기는 animate 옵션)이 줄이기를 보지 않으면 어김, (다) 연 채 OS 설정을 바꾸면 바로 따르는지
 * (새 듣개 0), (라) 5초 넘게 스스로 움직이거나 깜박이는 것, (마) 줄이기를 켜지 않은 사용자의 움직임은 그대로.
 * - 소스 글 표(ci-guard 6번 꼴): styles.css의 전환·애니메이션·굴림 선언마다 움직임 줄이기 블록(55차 — `*`·`*::before`·`*::after`에 0s !important)이 덮는지,
 *   src 스크립트에 부드러운 굴림·Web Animations·인라인 전환·카메라 animate 덮어쓰기·setInterval이 없는지, rAF 자리 표(다음 그림에 한 번 — 화면을 옮기는 고리 없음),
 *   분해 조각에 rAF·타이머 0(「분해」는 밀대 값을 바로 건다).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수 — numdisplay305 꼴)을 matchMedia 가짜(줄이기 질의 — change 사건을 보냄)로
 *   만들어 전체 보기·표준 뷰·홈 뷰·면 정면·저장된 보기·고른 것 맞춰 보기를 부르고: 부른 그때 끝 자리이고 끝 알림이 그림 없이(rAF 셈 0) 오는지, 코어 animate 인자를
 *   덮지 않는지, 고른 줄 따라가기에 부드러운 굴림이 없는지. 연 채 설정을 끄면 다시 움직이고(마) 옮기는 중 켜면 그 자리에서 끝 자리로(다), 줄이기 질의 듣개는 코어 하나뿐.
 * - 시험은 어긴 것 목록 전체를 메시지로 낸다. ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·약속.
 *   18·19번: 파일 끝에 matchMedia·rAF·굴림 함수와 바꾼 전역을 되돌린다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { CameraState, Pick3d, Viewer3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import type { StepSavedView } from '../../src/scene';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

const SRC = join(__dirname, '../../src');
const read = (f: string): string => readFileSync(f, 'utf8');

/** src 아래 .ts 파일 모두(하위 폴더 포함) */
function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}
const rel = (f: string): string => relative(SRC, f).split('\\').join('/');
const lineOf = (text: string, at: number): number => text.slice(0, at).split('\n').length;

/** 블록 밖 움직임 선언 한 줄 */
interface Decl {
  sel: string;
  prop: string;
  value: string;
  line: number;
}

/** styles.css를 움직임 줄이기 블록(들)과 그 밖의 전환·애니메이션·굴림 선언으로 나눈다(주석은 같은 자리 빈칸 — 줄 번호 그대로) */
function cssMotion(text: string): { blocks: string[]; nested: number; outside: Decl[]; keyframes: number[] } {
  const t = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const spans: [number, number][] = [];
  let nested = 0;
  for (const m of t.matchAll(/@media[^{]*prefers-reduced-motion\s*:\s*reduce[^{]*\{/g)) {
    const at = m.index!;
    let depth = 0;
    for (let i = 0; i < at; i++) depth += t[i] === '{' ? 1 : t[i] === '}' ? -1 : 0;
    // 다른 @media·규칙 안이면 그 조건에서만 덮는다
    if (depth) nested++;
    let d = 1;
    let i = at + m[0].length;
    for (; i < t.length && d; i++) d += t[i] === '{' ? 1 : t[i] === '}' ? -1 : 0;
    spans.push([at, i]);
  }
  const inside = (i: number): boolean => spans.some(([a, b]) => i >= a && i < b);
  const outside: Decl[] = [];
  for (const m of t.matchAll(/(^|[{;\s])((?:transition|animation)(?:-[a-z-]+)?|scroll-behavior)\s*:\s*([^;}]+)/gm)) {
    const at = m.index! + m[1]!.length;
    if (inside(at)) continue;
    const open = t.lastIndexOf('{', at);
    outside.push({ sel: t.slice(t.lastIndexOf('}', open) + 1, open).trim().replace(/\s+/g, ' '), prop: m[2]!, value: m[3]!.trim(), line: lineOf(t, at) });
  }
  const keyframes = [...t.matchAll(/@keyframes\s/g)].filter((m) => !inside(m.index!)).map((m) => lineOf(t, m.index!));
  return { blocks: spans.map(([a, b]) => t.slice(a, b)), nested, outside, keyframes };
}

/**
 * 306차 표: styles.css 블록 밖 움직임(선택자 · 속성) — 모두 위 블록이 덮는다. 새 전환·애니메이션을 더하면 (가)를 보고(진행 표시처럼 뜻이 있으면 움직이지 않는
 * 꼴로 남는지) 여기에 더한다
 */
const CSS_TABLE = ['.busy-fill · transition', '@media (prefers-reduced-motion: no-preference) { .busy-bar:not([aria-valuenow]) .busy-fill · animation', '.panel-resizer::after · transition'];
/** 따로 본 키프레임(510차): 여는 중 카드의 모름 꼴 막대 — 불러오는 동안만(WCAG 2.2.2 Note 4 essential), 줄이기를 켜지 않은 묶음(no-preference) 안에만 있고 줄이기 블록에도 덮인다 */
const LOOKED = /@media \(prefers-reduced-motion: no-preference\) \{\s*\.busy-bar:not\(\[aria-valuenow\]\) \.busy-fill \{[^}]*\}\s*@keyframes busy-slide \{\s*to \{[^}]*\}\s*\}\s*\}/;

/** 306차 표: src의 requestAnimationFrame 자리 수(파일마다) — 모두 다음 그림에 한 번 부르기(화면을 옮기는 고리 없음). 새 자리는 (나)를 보고 더한다 */
const RAF_TABLE: Record<string, number> = { 'app/app.ts': 8, 'app/dom.ts': 2, 'app/keysnap.ts': 1, 'app/treeview.ts': 1 };

/** src 스크립트에 없어야 할 꼴 */
const SCRIPT_BAD: [RegExp, string][] = [
  [/['"`]smooth['"`]/, '(나) 부드러운 굴림(behavior smooth) — 줄이기를 보지 않음'],
  [/\.style\.(?:transition|animation|scrollBehavior)(?![A-Za-z])|setProperty\(\s*['"](?:transition|animation|scroll-behavior)/, '(가) 인라인 전환·애니메이션(styles.css 블록이 덮지 못할 수 있음)'],
  [/\.animate\(/, '(나) Web Animations API(element.animate) — 줄이기를 보지 않음'],
  [/\.(?:fit|fitItems|setView|setViewDir|zoomToRect|flyTo)\((?:[^()]|\([^()]*\))*,\s*true\s*[,)]|\.fit\(\s*true\s*\)/, '(나) 카메라 함수에 animate true — 코어 auto(선호 따름)를 덮음'],
  [/setAnimate\(|animate:\s*(?:true|false)(?![A-Za-z])/, '(나) 카메라 움직임 설정을 고정 — 코어 auto(선호 따름)를 덮음'],
  [/setInterval\(/, '(라) setInterval — 스스로 되풀이(5초 넘는 움직임·깜박임 후보)'],
];

describe('306차 움직임 줄이기(소스 글 표)', () => {
  it('(가)(라) styles.css: 전환·애니메이션·굴림 선언마다 맨 위 움직임 줄이기 블록이 덮고(블록 밖 !important 0), 키프레임 애니메이션은 따로 본 모름 꼴 막대 하나(510차)', () => {
    const css = cssMotion(read(join(SRC, 'app/styles.css')));
    const all = css.blocks.join('\n');
    const bad: string[] = [];
    if (!css.blocks.length) bad.push('움직임 줄이기 블록 없음');
    if (css.nested) bad.push(`다른 조건 안에 든 움직임 줄이기 블록 ${css.nested}개(그 조건에서만 덮음)`);
    const need: [RegExp, string][] = [
      [/\*\s*,\s*\*::before\s*,\s*\*::after\s*\{/, '모든 요소·::before·::after 선택자'],
      [/transition-duration:\s*0s\s*!important/, 'transition-duration: 0s !important'],
      [/animation-duration:\s*0s\s*!important/, 'animation-duration: 0s !important'],
      [/animation-iteration-count:\s*1\s*!important/, 'animation-iteration-count: 1 !important'],
      [/scroll-behavior:\s*auto\s*!important/, 'scroll-behavior: auto !important'],
    ];
    for (const [re, what] of need) if (!re.test(all)) bad.push(`블록에 ${what} 없음`);
    // 블록 밖 선언에 !important가 붙으면 블록(* — 선택자 무게 0)이 진다
    for (const d of css.outside) if (/!important/.test(d.value)) bad.push(`styles.css:${d.line} ${d.sel} { ${d.prop}: ${d.value} } — 블록이 덮지 못함(!important)`);
    if (css.keyframes.length !== 1 || !LOOKED.test(read(join(SRC, 'app/styles.css')))) bad.push(`styles.css:${css.keyframes.join(' · ')} @keyframes — 따로 본 busy-slide 하나가 아님(스스로 움직임 — (가)(라)를 보고 표에)`);
    const table = css.outside.map((d) => `${d.sel} · ${d.prop}`);
    if (JSON.stringify(table) !== JSON.stringify(CSS_TABLE))
      bad.push(`블록 밖 움직임 표가 다름(새 것은 (가)를 보고 CSS_TABLE에): ${css.outside.map((d) => `styles.css:${d.line} ${d.sel} { ${d.prop}: ${d.value} }`).join(' / ')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나)(라) src 스크립트: 부드러운 굴림·Web Animations·인라인 전환·카메라 animate 덮어쓰기·setInterval 0, 뷰어는 animate auto, rAF 자리 표 그대로, 분해 조각 rAF·타이머 0', () => {
    const files = tsFiles(SRC);
    const bad: string[] = [];
    const raf: Record<string, number> = {};
    for (const f of files) {
      const text = read(f);
      const lines = text.split('\n');
      lines.forEach((ln, i) => {
        for (const [re, why] of SCRIPT_BAD) if (re.test(ln)) bad.push(`${rel(f)}:${i + 1} ${why} — ${ln.trim().slice(0, 120)}`);
      });
      const n = text.split('requestAnimationFrame(').length - 1;
      if (n) raf[rel(f)] = n;
      if (/^app\/explode[a-z]*\.ts$/.test(rel(f)) && /requestAnimationFrame\(|setTimeout\(|setInterval\(/.test(text)) bad.push(`${rel(f)}: 분해 조각에 rAF·타이머(자동 펼침 움직임 후보 — 줄이기 판정과 함께 표에)`);
    }
    const app = read(join(SRC, 'app/app.ts'));
    if (!/new core\.Viewer3d\(this\.hostEl, \{[^}]*animate: 'auto' \}\)/.test(app)) bad.push("app.ts: 뷰어를 animate 'auto'로 만들지 않음(코어가 줄이기를 따르지 않음)");
    if (JSON.stringify(Object.entries(raf).sort()) !== JSON.stringify(Object.entries(RAF_TABLE).sort()))
      bad.push(`rAF 자리 표가 다름(새 자리는 (나)를 보고 RAF_TABLE에): ${JSON.stringify(raf)}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

/** 해석 워커 대신(253·262·265·305차 꼴 — 같은 해석 함수) */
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
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

type G = Record<string, unknown>;
type Listener = (e: { matches: boolean; media: string }) => void;
const REDUCE_Q = /prefers-reduced-motion\s*:\s*reduce/;

/** 움직임 줄이기 선호를 흉내 내는 matchMedia(줄이기 질의만 값이 있고 change 사건을 보낸다 — 다른 질의는 늘 거짓) */
function motionPref(on: boolean): { mm: (q: string) => unknown; listeners: () => number; set: (v: boolean) => void } {
  let matches = on;
  const ls = new Set<Listener>();
  const mql = {
    media: '(prefers-reduced-motion: reduce)',
    get matches() {
      return matches;
    },
    onchange: null,
    addEventListener: (_t: string, cb: Listener) => void ls.add(cb),
    removeEventListener: (_t: string, cb: Listener) => void ls.delete(cb),
    addListener: (cb: Listener) => void ls.add(cb),
    removeListener: (cb: Listener) => void ls.delete(cb),
    dispatchEvent: () => true,
  };
  const quiet = (q: string): unknown => ({ media: q, matches: false, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true });
  return {
    mm: (q: string) => (REDUCE_Q.test(q) ? mql : quiet(q)),
    listeners: () => ls.size,
    set: (v) => {
      matches = v;
      for (const cb of [...ls]) cb({ matches: v, media: mql.media });
    },
  };
}

/** 코어 카메라를 옮기는 함수(앱이 부르는 것) — 부름·인자·끝 알림·그때 그림 셈을 적는다 */
const MOVES = ['fit', 'fitItems', 'setView', 'setViewDir', 'zoomToRect', 'flyTo'];

interface Call {
  name: string;
  args: unknown[];
  frame: number;
  done: Promise<unknown> | null;
}

describe('306차 실제 앱: 움직임 줄이기에서 카메라·굴림이 바로, 연 채 바꾸면 따름', () => {
  let root: HTMLElement;
  let app: StepApp;
  const pref = motionPref(true);
  const g = globalThis as unknown as G;
  const w = window as unknown as G;
  /** 바꾼 전역(globalThis·window — 같은 것이면 한 번) */
  const saved: [G, string, unknown, boolean][] = [];
  const put = (name: string, value: unknown): void => {
    for (const o of w === g ? [g] : [g, w]) {
      saved.push([o, name, o[name], Object.prototype.hasOwnProperty.call(o, name)]);
      o[name] = value;
    }
  };
  const proto = Element.prototype as unknown as G;
  const savedProto: [string, unknown, boolean][] = [];
  const savedGl = { getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect };
  /** 그림(rAF 부름)이 돈 수 */
  let framesRan = 0;
  const calls: Call[] = [];
  /** 부드러운 굴림 부름 */
  const smooth: string[] = [];
  let unwatch: (() => void) | null = null;
  const uncaught: string[] = [];
  const onRejection = (x: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(x)}`);
  const onException = (x: unknown): void => void uncaught.push(`uncaughtException: ${errorText(x)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(265·304·305차와 같은 목록)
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
    put('ResizeObserver', class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    });
    put('matchMedia', pref.mm);
    put('Worker', FakeWorker);
    const raf = g.requestAnimationFrame as typeof requestAnimationFrame;
    put('requestAnimationFrame', (cb: FrameRequestCallback) =>
      raf((t) => {
        framesRan++;
        cb(t);
      }),
    );
    // 부드러운 굴림 적기(jsdom에 없는 scrollIntoView도 — 부르면 적고 아무것도 하지 않는다)
    const note = (where: string) =>
      function (this: unknown, ...a: unknown[]): void {
        if (a.some((x) => !!x && typeof x === 'object' && (x as { behavior?: unknown }).behavior === 'smooth')) smooth.push(where);
      };
    for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy']) {
      savedProto.push([name, proto[name], Object.prototype.hasOwnProperty.call(proto, name)]);
      proto[name] = note(`Element.${name}`);
    }
    put('scrollTo', note('window.scrollTo'));
    put('scrollBy', note('window.scrollBy'));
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
    await app.start();
    await settle();
    const t = new StepText();
    const ctx = t.context('mm');
    t.product('box', [cube(t, 12, [0, 0, 0], 'body').solid], ctx);
    // jsdom Blob에는 arrayBuffer가 없다 — 앱이 읽는 칸만 가진 파일(265차 fileOf 꼴)
    const bytes = t.bytes('box306.stp');
    const file = { name: 'box306.stp', size: bytes.length, type: '', lastModified: 0, arrayBuffer: async () => bytes.slice().buffer, slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }) };
    const ok = await app.openFile(file as unknown as File, false);
    await settle();
    if (!ok || !app.doc || !app.viewerRef) throw new Error('(시험 차림) 상자를 열지 못함');
    unwatch = watch(app.viewerRef);
  });

  afterAll(() => {
    unwatch?.();
    closeMenu();
    closeDialog();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = savedGl.getContext;
    Element.prototype.getBoundingClientRect = savedGl.rect;
    for (const [name, value, own] of savedProto.reverse()) {
      if (own) proto[name] = value;
      else delete proto[name];
    }
    for (const [o, name, value, own] of saved.reverse()) {
      if (own) o[name] = value;
      else delete o[name];
    }
  });

  /** 뷰어의 카메라 함수를 감싸 부름을 적는다(돌려준 것으로 되돌린다) */
  function watch(v: Viewer3d): () => void {
    const rec = v as unknown as Record<string, unknown>;
    const back: [string, unknown, boolean][] = [];
    for (const name of [...MOVES, 'setAnimate']) {
      const orig = rec[name] as (...a: unknown[]) => unknown;
      back.push([name, orig, Object.prototype.hasOwnProperty.call(v, name)]);
      rec[name] = (...args: unknown[]): unknown => {
        const frame = framesRan;
        const r = orig.apply(v, args);
        calls.push({ name, args, frame, done: r instanceof Promise ? r : null });
        return r;
      };
    }
    return () => {
      for (const [name, orig, own] of back) {
        if (own) rec[name] = orig;
        else delete rec[name];
      }
    };
  }

  const frame = (): Promise<void> => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 305차와 같음) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((res) => setTimeout(res, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }

  /** 약속의 값(마감 ms 안 — 넘으면 「마감 넘김」) */
  async function within(p: Promise<unknown>, ms: number): Promise<unknown> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([p, new Promise((res) => (timer = setTimeout(() => res('마감 넘김'), ms)))]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** 마이크로 작업만 비우고(그림·시계는 돌지 않음) 약속이 끝났는지 */
  async function settledNow(p: Promise<unknown>): Promise<boolean> {
    let done = false;
    void p.then(() => (done = true));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    return done;
  }

  const near = (a: CameraState, b: CameraState): boolean => {
    const tol = 1e-6 * Math.max(1, Math.abs(b.distance));
    return [a.distance - b.distance, a.yaw - b.yaw, a.pitch - b.pitch, ...a.target.map((x, i) => x - b.target[i]!)].every((d) => Math.abs(d) < tol);
  };
  /** 홈 뷰에서 멀리 둔 카메라(어느 길로 옮겨도 자리가 바뀐다) */
  const odd = (): CameraState => {
    const h = app.doc!.home ?? app.viewerRef!.getCamera();
    return { ...h, yaw: h.yaw + 0.9, pitch: 0.15, distance: h.distance * 2.5, target: [h.target[0] + 3, h.target[1] - 2, h.target[2] + 1] };
  };

  /** 줄이기를 켠 채 한 길을 불러: 코어 카메라 함수를 불렀고, animate true 인자 0, 끝 알림 true가 그림 없이, 부른 그때 끝 자리, 실제로 옮김 */
  async function instant(label: string, run: () => unknown, bad: string[]): Promise<void> {
    const v = app.viewerRef!;
    v.setCamera(odd());
    await settle();
    calls.length = 0;
    const before = v.getCamera();
    const f0 = framesRan;
    const r = run();
    const sync = v.getCamera();
    const mine = calls.filter((c) => MOVES.includes(c.name));
    if (r === false) bad.push(`${label}: (시험 차림) 길이 false를 돌려줌`);
    if (!mine.length) bad.push(`${label}: (시험 차림) 코어 카메라 함수를 부르지 않음`);
    for (const c of mine) {
      if (c.args.some((a) => a === true)) bad.push(`${label}: ${c.name}에 animate true(코어 auto를 덮음)`);
      const res = c.done ? await within(c.done, 3000) : '약속 없음';
      if (res !== true) bad.push(`${label}: ${c.name} 끝 알림 ${String(res)}(바로 옮기면 true)`);
    }
    if (framesRan !== f0) bad.push(`${label}: 끝 알림까지 그림 ${framesRan - f0}번(줄이기면 그림 없이 바로)`);
    if (calls.some((c) => c.name === 'setAnimate')) bad.push(`${label}: 앱이 setAnimate를 부름(코어 auto를 덮음)`);
    await settle();
    const after = v.getCamera();
    if (!near(sync, after)) bad.push(`${label}: 부른 그때 카메라가 끝 자리가 아님(그림 뒤에 옮겨짐 — 움직임)`);
    if (near(before, after)) bad.push(`${label}: (시험 차림) 카메라가 옮겨지지 않음`);
  }

  it('(나) 줄이기를 켜고 연 앱: 뷰어 animate auto·지금 끔, 전체 보기·표준 뷰·홈 뷰·면 정면·저장된 보기·고른 것 맞춰 보기가 부른 그때 끝 자리(그림 0번), 고른 줄 따라가기에 부드러운 굴림 0', async () => {
    const v = app.viewerRef!;
    const d = app.doc!;
    const bad: string[] = [];
    if (v.animateSetting !== 'auto' || v.animate !== false) bad.push(`뷰어 움직임 설정 ${String(v.animateSetting)}·지금 ${String(v.animate)} — auto·false여야`);
    const id = d.scene.meshes[0]!.id;
    const face = app.findFace(d, { id, index: 0, kind: 'mesh' } as unknown as Pick3d);
    if (!face) bad.push('(시험 차림) 면을 찾지 못함');
    const c = d.home ?? v.getCamera();
    const n = Math.hypot(0.4, -0.5, 0.75);
    const view: StepSavedView = { id: 1, name: 'v306', target: [c.target[0], c.target[1], c.target[2]], dir: [0.4 / n, -0.5 / n, 0.75 / n], up: [0, 0, 1], distance: c.distance * 1.5, projection: 'perspective', width: 0, height: 0 };
    try {
      await instant('전체 보기(app.fit)', () => app.fit(), bad);
      await instant('표준 뷰(app.setView top)', () => app.setView('top'), bad);
      await instant('홈 뷰(app.goHome — flyTo)', () => app.goHome(), bad);
      if (face) await instant('면 정면(app.lookAtFace — flyTo)', () => app.lookAtFace(face), bad);
      await instant('저장된 보기(app.applySavedView — flyTo)', () => app.applySavedView(view), bad);
      await instant('고른 것 맞춰 보기(app.selectItems — fitItems)', () => app.selectItems([id], '상자', true), bad);
      await instant('맞춰 보기(app.fitSelection — fitItems)', () => app.fitSelection(), bad);
      // 고른 줄 따라가기(3D에서 고르면 나무가 그 줄로 굴린다 — 바로 scrollTop)
      app.togglePanel(true, false);
      await settle();
      app.onPick({ id, index: 0, kind: 'mesh' } as unknown as Pick3d);
      await settle();
      if (smooth.length) bad.push(`부드러운 굴림 ${smooth.length}번: ${smooth.join(' · ')}`);
    } finally {
      app.clearSelection();
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다)(마) 연 채 OS 설정을 끄면 다시 움직이고(켜지 않은 사용자 그대로), 옮기는 중 켜면 그 자리에서 끝 자리로 — 줄이기 질의 듣개는 코어 하나(앱 새 듣개 0)', async () => {
    const v = app.viewerRef!;
    const bad: string[] = [];
    try {
      if (pref.listeners() !== 1) bad.push(`줄이기 질의 듣개 ${pref.listeners()}개 — 코어 하나여야(앱이 새 듣개를 달지 않음)`);
      pref.set(false);
      if (v.animate !== true) bad.push(`(다) 설정을 껐는데 뷰어 animate ${String(v.animate)}`);
      v.setCamera(odd());
      await settle();
      calls.length = 0;
      const before = v.getCamera();
      app.goHome();
      const sync = v.getCamera();
      const fly = calls.find((c) => c.name === 'flyTo');
      if (!fly?.done) bad.push('(시험 차림) 홈 뷰가 flyTo를 부르지 않음');
      if (!near(sync, before)) bad.push('(마) 줄이기를 끈 사용자: 부른 그때 이미 끝 자리(움직임이 사라짐)');
      if (fly?.done && (await settledNow(fly.done))) bad.push('(마) 줄이기를 끈 사용자: 끝 알림이 그림 없이 옴(움직임이 사라짐)');
      if (fly?.args.length !== 1) bad.push(`(마) 앱이 flyTo에 인자를 더 넘김: ${JSON.stringify(fly?.args.slice(1))}`);
      // 옮기는 중 켬 — 코어가 끝 자리로 마친다(그림을 기다리지 않음)
      pref.set(true);
      const end = v.getCamera();
      if (v.animate !== false) bad.push(`(다) 설정을 켰는데 뷰어 animate ${String(v.animate)}`);
      if (!near(end, app.doc!.home!)) bad.push('(다) 옮기는 중 줄이기를 켜도 그 자리에서 홈 뷰로 마치지 않음');
      const res = fly?.done ? await within(fly.done, 3000) : '약속 없음';
      if (res !== true) bad.push(`(다) 옮기던 flyTo 끝 알림 ${String(res)}(끝 자리로 마치면 true)`);
      if (pref.listeners() !== 1) bad.push(`바꾼 뒤 줄이기 질의 듣개 ${pref.listeners()}개`);
    } finally {
      pref.set(true);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
