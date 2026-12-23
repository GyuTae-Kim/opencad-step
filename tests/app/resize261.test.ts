// @vitest-environment jsdom
/**
 * 261차(재발 막기): 화면 크기 바뀜 견딤 — 작업하는 도중 화면 크기가 바뀌어도(휴대폰을 돌림·화면 나누기·창 크기·화면 자판·좁은 ↔ 넓은 경계)
 * (가) 잡히지 않은 예외가 없고, (나) 열린 메뉴·작업 메뉴·대화 상자·띠·손잡이·시트가 화면 밖에 남거나 잘리지 않고(다시 놓이거나 닫힘 — 닫히면 초점이 갈 곳),
 * (다) 3D 보기 캔버스가 새 크기·화소 비율에 맞고 보던 것(카메라 대상·고른 것)이 그대로이며, (라) 끈 크기(시트 높이·패널 폭)는 새 크기 안으로 잘리고,
 * (마) 화면 자판은 레이아웃을 바꾸지 않는 브라우저 기본(앱이 visualViewport를 보지 않음 — 근거만), (바) 잇단 크기 바뀜에 일이 쌓이지 않는다(리드가 적어 둔 기준).
 * - 감사 표(README 개발 절 261차 문단·.runtime 표와 같은 id Z1~Z26): src 전체 .ts의 크기 자리(창 resize·ResizeObserver·matchMedia(·innerWidth·innerHeight·미디어 목록 change 듣기,
 *   visualViewport·orientationchange·screen.orientation 0)를 파일마다 세어 표(SITES)와 같다 — 표 밖 새 자리면 실패. 통과 자리의 근거 원문(GUARDS)과 261차 고침 줄(FIXES).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — reentry259·olddoc260 꼴):
 *   창 크기(innerWidth·innerHeight)·미디어 질의(좁은 화면·휴대폰·손가락 기기 — 지금 크기로 맞고 바뀐 목록에 change)·ResizeObserver(첫 알림은 마이크로태스크,
 *   그 뒤 지켜보는 칸 크기가 바뀐 것만)·상자 자리(getBoundingClientRect — 창 크기, 표준 뷰 단추·메뉴 기준점은 제 자리)를 가짜로 두고 브라우저 차례(resize → 미디어 change →
 *   크기 관찰자)로 바꾼다. 끝나면 모두 원래대로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252~260차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음).
 * src·스타일시트를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 크기 자리·근거 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen, openMenuAt } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { clampPanelWidth } from '../../src/app/resize';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);

const APP = 'src/app/app.ts';
const DIALOG = 'src/app/dialog.ts';
const KEYNAV = 'src/app/keynav.ts';
const LAVOID = 'src/app/labelavoid.ts';
const MENU = 'src/app/menu.ts';
const RESIZE = 'src/app/resize.ts';
const SECTION = 'src/app/sectionbar.ts';
const TREE = 'src/app/treeview.ts';
const CSS = 'src/app/styles.css';
const INDEX = 'index.html';
const CORE = 'node_modules/opencad-viewer3d/src/viewer.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 크기 자리 갈래(정규식 — 주석의 낱말은 꼴이 달라 걸리지 않는다) */
const KINDS: [kind: string, re: RegExp][] = [
  ["'resize'", /'resize'/g],
  ['new ResizeObserver(', /new ResizeObserver\(/g],
  ['matchMedia(', /matchMedia\(/g],
  ['innerWidth', /innerWidth/g],
  ['innerHeight', /innerHeight/g],
  ['목록 change', /\?\.addEventListener\('change'/g],
  ['visualViewport·orientationchange·screen.orientation', /visualViewport|orientationchange|screen\.orientation/g],
];
/** 파일 → 갈래마다 수(261차 표 — 리드 셈 'resize' 4줄·ResizeObserver 관찰자 넷·matchMedia( 4·visualViewport 등 0, 셈 밖 innerWidth 6·innerHeight 2·목록 change 셋) */
const SITES: Record<string, Record<string, number>> = {
  // 278차: 손가락 질의 change 하나(파일 고르기 거르개·측정 안내를 지금 입력 방식으로 — inputswitch278)
  // 282차: 휴대폰 질의 change의 폭 셋(폭이 그대로이고 글 칸 초점이면 화면 자판 — 패널을 여닫지 않음, softkeyboard282)
  // 309차: 독립 창 판정 하나(standaloneWindow — 부를 때마다 지금 값, 목록·change 아님 — 크기 자리 아님, standalone309) 4 → 5
  [APP]: { 'matchMedia(': 5, innerWidth: 3, '목록 change': 3 },
  [KEYNAV]: { "'resize'": 2 },
  [LAVOID]: { 'new ResizeObserver(': 1 },
  [MENU]: { "'resize'": 2, 'new ResizeObserver(': 1, innerWidth: 3, innerHeight: 1 },
  [RESIZE]: { 'new ResizeObserver(': 1, innerWidth: 3, '목록 change': 1 },
  [TREE]: { 'new ResizeObserver(': 1, innerHeight: 1 },
};

/** 통과 자리의 근거(표 id) */
const GUARDS: [id: string, what: string, proof: [file: string, re: RegExp][]][] = [
  ['Z3', '메뉴 제 크기 관찰자 하나 — 닫을 때 끊음', [
    [MENU, /const sized = typeof ResizeObserver === 'function' \? new ResizeObserver\(\(\) => current\?\.el === el && place\(\)\) : null;/],
    [MENU, /const close = \(\) => \{\s*sized\?\.disconnect\(\);/],
  ]],
  ['Z4', '대화 상자 — 맨 위 층(가운데)·창 단위 폭·높이', [
    [DIALOG, /el\.showModal\(\)/],
    [CSS, /\.dlg \{\s*width: min\(420px, calc\(100vw - 32px\)\);\s*max-height: calc\(100dvh - 32px\);/],
  ]],
  ['Z6', '글상자 비킴·알림 자리 — 캔버스·띠 크기 관찰자 하나', [[LAVOID, /const ro = new ResizeObserver\(\(\) => this\.update\(\)\);\s*ro\.observe\(v\.canvas\);/]]],
  ['Z7', '단면 손잡이 — 코어 카메라 알림이 크기 바뀜에도 옴', [
    [APP, /v\.onCameraChange\(\(\) => \{\s*this\.sectionBar\?\.place\(\);/],
    [CORE, /\|\$\{this\.cssW\}x\$\{this\.cssH\}\|/],
  ]],
  ['Z8', '단면 끌기 — 화소 차이만(단면 자리는 장면 단위)', [[SECTION, /if \(dx \|\| dy\) host\.viewerRef\?\.moveSectionByPixels\(dx, dy\);/]]],
  ['Z13', '패널 크기를 끄는 동안 — 움직일 때마다 그때 크기로 자름', [
    [RESIZE, /const h = clampSheetHeight\(px, this\.workspace\.getBoundingClientRect\(\)\.height\);/],
    [RESIZE, /const w = clampPanelWidth\(px, window\.innerWidth\);/],
  ]],
  ['Z14', '손잡이 값·방향 — 목록 듣기 하나·관찰자 하나', [
    [RESIZE, /this\.narrow\?\.addEventListener\('change', \(\) => this\.sync\(\)\);/],
    [RESIZE, /const ro = new ResizeObserver\(\(\) => this\.value\(\)\);\s*ro\.observe\(panel\);\s*ro\.observe\(workspace\);/],
  ]],
  ['Z19', '도구 막대 Tab 멈춤 — 창 resize 듣기 하나(앱 한 번, 같은 결과)', [[KEYNAV, /const onResize = \(\): void => \{\s*for \(const tb of root\.querySelectorAll\('\[role=toolbar\]'\)\) syncToolbar\(tb\);\s*\};/]]],
  ['Z20', '나무 가상 목록 — 크기 알림을 rAF 하나로 모음', [
    [TREE, /this\.raf \|\|= requestAnimationFrame\(/],
    // 294차: 다시 재기와 rAF 사이에 보이던 탭 멈춤 줄을 줄어든 높이에 다시 보이게(새 듣개 없음 — doubletap294 A2②), 끝은 그대로 onScroll(rAF 하나)
    [TREE, /private readonly onResize = \(\): void => \{\s*this\.measured = false;[\s\S]{0,900}?this\.viewH = vh;\s*this\.onScroll\(\);\s*\};/],
  ]],
  ['Z24', '코어 캔버스 — 감싸개 크기 관찰자·그릴 때 화소 비율·비율 질의 하나(코어 몫)', [
    [CORE, /this\.ro = new ResizeObserver\(\(entries\) => \{/],
    [CORE, /const dpr = Math\.max\(0\.5, Math\.min\(window\.devicePixelRatio \|\| 1, this\.opts\.maxPixelRatio\)\);/],
    [CORE, /mql = matchMedia\(`\(resolution: \$\{window\.devicePixelRatio\}dppx\)`\);/],
  ]],
  ['Z25', '화면 자판 — 레이아웃을 바꾸지 않는 브라우저 기본(viewport 메타)', [[INDEX, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" \/>/]]],
];

/** 261차 고침(어김 꼴 셋 — 표 Z1·Z2, Z11·Z12, Z15) */
const FIXES: [id: string, what: string, proof: [file: string, re: RegExp][]][] = [
  ['F1', '메뉴 — 높이만 바뀌면 새 높이에 다시 놓고, 폭이 바뀌어 닫으면 메뉴 안 초점은 연 곳으로', [
    // 293차: 높이만 바뀌어도 연 단추가 숨으면 닫는다(resize293 F3)
    [MENU, /const onResize = \(\) => \{\s*if \(innerWidth === width && anchor\.checkVisibility\?\.\(\) !== false\) return place\(\);\s*const had = el\.contains\(document\.activeElement\);\s*closeMenu\(\);\s*if \(had\) back\(\);\s*\};/],
  ]],
  ['F2', '끈 시트 높이는 그릴 때 3D 보기 120px을 남기고(256차 되살림 꼴), 패널 폭은 창 70% 안(스타일시트)', [
    [RESIZE, /const h = clampSheetHeight\(px, this\.workspace\.getBoundingClientRect\(\)\.height\);\s*\/\/ 261차[^\n]*\n\s*this\.root\.style\.setProperty\('--sheet-h', `min\(\$\{h\}px, 100% - 120px\)`\);/],
    [CSS, /\n\.panel \{[^}]*\n {2}width: min\(var\(--panel-w\), 70vw\);/],
  ]],
  ['F3', '휴대폰 ↔ 넓은 화면 — 저절로 닫는 길은 카메라를 맞추지 않고, 닫힌 패널 안 초점은 도구 막대 패널 단추로', [
    [APP, /togglePanel\(on = !this\.panelOpen, fit = true\): void \{/],
    [APP, /if \(fit && this\.narrow\?\.matches && this\.viewer\) requestAnimationFrame\(/],
    [APP, /const had = this\.panel\.el\.contains\(document\.activeElement\);\s*this\.togglePanel\(!this\.phone\?\.matches, false\);\s*if \(had && !this\.panel\.open\) this\.root\.querySelector<HTMLElement>\('\.toolbar \[data-tool=panel\]'\)\?\.focus\(\{ preventScroll: true \}\);/],
  ]],
];

describe('261차: 화면 크기 바뀜 감사 표', () => {
  it('크기 자리(창 resize·ResizeObserver·matchMedia(·innerWidth·innerHeight·목록 change)가 파일마다 표와 같고 visualViewport·orientationchange·screen.orientation은 0', () => {
    const got: Record<string, Record<string, number>> = {};
    for (const [f, t] of SRC)
      for (const [kind, re] of KINDS) {
        const n = t.match(re)?.length ?? 0;
        if (n) (got[f] ??= {})[kind] = n;
      }
    expect(got).toEqual(SITES);
  });

  it('통과 자리마다 근거 원문이 있고, 화면 자판은 브라우저 기본(interactive-widget 없음)', () => {
    expect(GUARDS.flatMap(([id, what, proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`))).toEqual([]);
    expect(read(INDEX)).not.toMatch(/interactive-widget/);
  });

  it('261차 고침 줄(메뉴 다시 놓기·닫을 때 초점, 끈 크기 자르기, 경계를 넘을 때 맞추지 않음·초점)', () => {
    expect(FIXES.flatMap(([id, what, proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`))).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 가짜 메뉴 크기(px — jsdom은 배치를 하지 않는다): 높이는 maxHeight가 있으면 그만큼 */
const MENU_W = 200;
const MENU_H = 300;
const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
const COARSE = '(pointer: coarse)';

/** 지금 화면(창 크기·손가락 기기) */
const scr = { w: 1280, h: 800, coarse: false };
const matchesOf = (q: string): boolean => {
  const narrow = scr.w < 760;
  if (q === NARROW) return narrow;
  if (q === PHONE) return narrow || (scr.coarse && scr.h < 500);
  if (q === COARSE) return scr.coarse;
  return false;
};
type ChangeFn = (e: { matches: boolean; media: string }) => void;
const lists: { media: string; matches: boolean; fns: Set<ChangeFn> }[] = [];
function fakeMatchMedia(q: string): unknown {
  const l = { media: q, matches: matchesOf(q), fns: new Set<ChangeFn>() };
  lists.push(l);
  return {
    get matches() {
      return l.matches;
    },
    media: q,
    onchange: null,
    addEventListener: (type: string, fn: ChangeFn) => void (type === 'change' && l.fns.add(fn)),
    removeEventListener: (type: string, fn: ChangeFn) => void (type === 'change' && l.fns.delete(fn)),
    addListener: (fn: ChangeFn) => void l.fns.add(fn),
    removeListener: (fn: ChangeFn) => void l.fns.delete(fn),
    dispatchEvent: () => true,
  };
}

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
/** 상자 자리: 메뉴 기준점(인라인 자리)·메뉴(제 자리·크기)·도구 막대 표준 뷰 단추(위 40px), 그 밖은 창 전체 */
function rectOf(el: Element): DOMRect {
  if (el instanceof HTMLElement) {
    if (el.classList.contains('menu-point')) return box(parseFloat(el.style.left), parseFloat(el.style.top), 1, 1);
    if (el.classList.contains('menu')) return box(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0, el.offsetWidth, el.offsetHeight);
    if (el.matches('.toolbar [data-tool=views]')) return box(100, 40, 36, 36);
  }
  return box(0, 0, scr.w, scr.h);
}
const sizeKey = (el: Element): string => {
  const r = rectOf(el);
  return `${r.width}x${r.height}`;
};

/** 가짜 ResizeObserver: observe 뒤 첫 알림은 마이크로태스크(브라우저처럼 한 번), 그 뒤 resized()가 크기가 바뀐 칸만 알린다 */
interface Obs {
  cb: ResizeObserverCallback;
  self: unknown;
  seen: Map<Element, string>;
  live: boolean;
}
const observers: Obs[] = [];
class FakeResizeObserver {
  private readonly o: Obs;
  constructor(cb: ResizeObserverCallback) {
    this.o = { cb, self: this, seen: new Map(), live: true };
    observers.push(this.o);
  }
  observe(el: Element): void {
    const o = this.o;
    o.seen.set(el, '');
    queueMicrotask(() => {
      if (!o.live || o.seen.get(el) !== '') return;
      o.seen.set(el, sizeKey(el));
      o.cb([{ target: el, contentRect: rectOf(el) } as unknown as ResizeObserverEntry], o.self as ResizeObserver);
    });
  }
  unobserve(el: Element): void {
    this.o.seen.delete(el);
  }
  disconnect(): void {
    this.o.live = false;
    this.o.seen.clear();
  }
}
function resized(): void {
  for (const o of observers) {
    if (!o.live) continue;
    const changed: ResizeObserverEntry[] = [];
    for (const [el, k] of o.seen) {
      if (k === '') continue;
      const now = sizeKey(el);
      if (now === k) continue;
      o.seen.set(el, now);
      changed.push({ target: el, contentRect: rectOf(el) } as unknown as ResizeObserverEntry);
    }
    if (changed.length) o.cb(changed, o.self as ResizeObserver);
  }
}
/** 창 크기를 바꾼다 — 브라우저 차례: 창 resize → 미디어 질의 change → 크기 관찰자 */
function setScreen(w: number, h: number, coarse = scr.coarse): void {
  scr.w = w;
  scr.h = h;
  scr.coarse = coarse;
  window.dispatchEvent(new Event('resize'));
  for (const l of lists) {
    const m = matchesOf(l.media);
    if (m === l.matches) continue;
    l.matches = m;
    for (const fn of [...l.fns]) fn({ matches: m, media: l.media });
  }
  resized();
}

/** CSS 길이 셈(시험이 쓰는 꼴만): Npx·N%·Nvw·「N% - Mpx」·min(…) — %는 담는 칸 크기, vw는 창 폭 */
function cssPx(expr: string, vars: Record<string, string>, pct: number): number {
  const parts = (s: string): string[] => {
    const out: string[] = [];
    let depth = 0;
    let at = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      else if (s[i] === ',' && depth === 0) {
        out.push(s.slice(at, i));
        at = i + 1;
      }
    }
    return [...out, s.slice(at)];
  };
  const one = (raw: string): number => {
    const s = raw.trim();
    let m = /^min\((.*)\)$/.exec(s);
    if (m) return Math.min(...parts(m[1]!).map(one));
    if ((m = /^(-?[\d.]+)px$/.exec(s))) return Number(m[1]);
    if ((m = /^(-?[\d.]+)%$/.exec(s))) return (Number(m[1]) * pct) / 100;
    if ((m = /^(-?[\d.]+)vw$/.exec(s))) return (Number(m[1]) * scr.w) / 100;
    if ((m = /^(-?[\d.]+)% - (-?[\d.]+)px$/.exec(s))) return (Number(m[1]) * pct) / 100 - Number(m[2]);
    return NaN;
  };
  return one(expr.replace(/var\((--[\w-]+)\)/g, (_, k: string) => vars[k] ?? ''));
}
const STYLES = read(CSS);
/** 넓은 화면 패널 폭 선언·좁은 화면 시트 높이 선언(스타일시트 글) */
const PANEL_W_DECL = /\n\.panel \{[^}]*\n {2}width: ([^;]+);/.exec(STYLES)?.[1] ?? '';
const SHEET_H_DECL = /@media \(max-width: 759\.98px\) \{\s*\.workspace \{[^}]*\}\s*\.panel \{[^}]*\n {4}height: ([^;]+);/.exec(STYLES)?.[1] ?? '';

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만 */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { el: HTMLElement; open: boolean };
  resizer: { el: HTMLElement; workspace: HTMLElement };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('261차 실제 앱: 화면 크기가 바뀌어도 메뉴·시트·패널·캔버스·보던 것이 새 크기에 맞고 일이 쌓이지 않는다', () => {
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
    raf: g.requestAnimationFrame as (cb: FrameRequestCallback) => number,
    caf: g.cancelAnimationFrame as (id: number) => void,
    iw: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
    dpr: Object.getOwnPropertyDescriptor(window, 'devicePixelRatio'),
    ow: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
    oh: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'),
  };
  /** 아직 돌지 않은 그림 틀 요청(requestAnimationFrame을 감싸 셈 — 걸면 넣고 돌거나 거두면 뺀다) */
  const pending = new Set<number>();
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~260차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => scr.w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => scr.h });
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('menu') ? MENU_W : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.classList.contains('menu')) return 0;
        const cap = parseFloat(this.style.maxHeight);
        return cap > 0 ? Math.min(MENU_H, cap) : MENU_H;
      },
    });
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      const id = saved.raf((t) => {
        pending.delete(id);
        cb(t);
      });
      pending.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      pending.delete(id);
      saved.caf(id);
    };
    g.ResizeObserver = FakeResizeObserver;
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
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      return rectOf(this);
    };
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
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
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.requestAnimationFrame = saved.raf;
    g.cancelAnimationFrame = saved.caf;
    for (const [k, d] of [['innerWidth', saved.iw], ['innerHeight', saved.ih], ['devicePixelRatio', saved.dpr]] as const) {
      if (d) Object.defineProperty(window, k, d);
      else Reflect.deleteProperty(window, k);
    }
    if (saved.ow) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', saved.ow);
    if (saved.oh) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', saved.oh);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~260차와 같음) */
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
  const menuEl = (): HTMLElement | null => document.querySelector<HTMLElement>('.menu');
  /** 열린 메뉴의 아래 끝(위 + 높이) */
  const menuBottom = (): number => parseFloat(menuEl()!.style.top) + menuEl()!.offsetHeight;
  const tool = (name: string): HTMLElement => root.querySelector<HTMLElement>(`.toolbar [data-tool=${name}]`)!;
  /** 카메라에서 보던 것(대상·거리·방향 — 크기 밖) */
  const view = (): string => {
    const c = app.viewer!.getCamera();
    return JSON.stringify([c.target, c.distance, c.yaw, c.pitch]);
  };
  const key = (el: HTMLElement, k: string): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  it('(나) 단추 메뉴를 연 채 높이만 줄면(창 높이·화면 나누기) 새 높이 안에 다시 놓이고, 폭이 바뀌면 닫히며 초점은 연 단추로', async () => {
    const views = tool('views');
    try {
      views.click();
      await settle();
      expect([menuOpen(), parseFloat(menuEl()!.style.top), menuBottom() <= scr.h - 8, menuEl()!.contains(document.activeElement)]).toEqual([true, 80, true, true]);
      setScreen(1280, 320);
      await settle();
      // 아래 자리 320 − 76 − 12 = 232px까지 펴고 그 안에서 굴린다(위 28px는 더 좁다)
      expect([menuOpen(), menuBottom(), menuBottom() <= scr.h - 8]).toEqual([true, 80 + 232, true]);
      setScreen(1100, 320);
      await settle();
      expect([menuOpen(), document.activeElement === views, views.getAttribute('aria-expanded')]).toEqual([false, true, 'false']);
    } finally {
      closeMenu();
      setScreen(1280, 800);
      await settle();
    }
  }, 20_000);

  it('(나) 화면 점 메뉴(작업 메뉴)를 연 채 높이가 줄면 새 높이 안(위로 펴기), 폭이 바뀌면 닫히고 초점은 연 때 칸(3D 보기)으로', async () => {
    const canvas = app.viewer!.canvas;
    try {
      canvas.focus();
      openMenuAt(400, 300, [{ label: '맞춰 보기', run: () => {} }], '작업 메뉴');
      await settle();
      expect([menuOpen(), menuBottom(), menuEl()!.contains(document.activeElement)]).toEqual([true, 305 + MENU_H, true]);
      setScreen(1280, 500);
      await settle();
      // 아래 187px < 위 288px: 위로 288px까지 펴고 기준점 4px 위에 — 위 끝 8
      expect([menuOpen(), parseFloat(menuEl()!.style.top), menuBottom(), menuBottom() <= scr.h - 8]).toEqual([true, 8, 296, true]);
      setScreen(1000, 500);
      await settle();
      expect([menuOpen(), document.activeElement === canvas]).toEqual([false, true]);
    } finally {
      closeMenu();
      setScreen(1280, 800);
      await settle();
    }
  }, 20_000);

  it('(다) 3D 보기 감싸개 크기·화소 비율이 바뀌면 코어 캔버스 바탕이 새 크기 × 비율(흐리거나 늘어나지 않음)이고 카메라 대상·거리·방향은 그대로(코어 몫)', async () => {
    const v = app.viewer!;
    const before = view();
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    try {
      setScreen(1000, 700);
      await vi.waitFor(
        () => {
          if (v.canvas.width !== 2000) throw new Error('캔버스 바탕이 아직 새 크기가 아님');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
      await settle();
      expect([v.canvas.width, v.canvas.height, view() === before]).toEqual([2000, 1400, true]);
    } finally {
      if (saved.dpr) Object.defineProperty(window, 'devicePixelRatio', saved.dpr);
      else Reflect.deleteProperty(window, 'devicePixelRatio');
      setScreen(1280, 800);
      await settle();
    }
  }, 20_000);

  it('(다)(나) 넓은 화면 → 좁은 화면(창 1280 → 700): 패널이 저절로 닫혀도 맞춰 둔 카메라·고른 것은 그대로, 패널 탭에 있던 초점은 도구 막대 패널 단추로', async () => {
    const v = app.viewer!;
    const d = app.doc!;
    const k = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((x) => !!x)!;
    app.selectKey(k);
    const c0 = v.getCamera();
    v.setCamera({ ...c0, distance: c0.distance * 0.5, yaw: c0.yaw + 0.3 });
    await settle();
    const cam = view();
    const sel = d.selKey;
    expect(inner.panel.open).toBe(true);
    const tab = inner.panel.el.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    tab.focus();
    const fit = vi.spyOn(v, 'fit');
    try {
      setScreen(700, 800);
      await settle();
      expect([fit.mock.calls.length, inner.panel.open, view() === cam, d.selKey === sel, document.activeElement === tool('panel')]).toEqual([0, false, true, true, true]);
      // 넓은 화면으로 돌아오면 패널 기본(열림) — 카메라는 그대로
      setScreen(1280, 800);
      await settle();
      expect([fit.mock.calls.length, inner.panel.open, view() === cam]).toEqual([0, true, true]);
    } finally {
      fit.mockRestore();
      app.clearSelection();
    }
  }, 20_000);

  it('(라) 좁은 화면 시트를 화살표로 키운 뒤 휴대폰을 가로로(390×844 → 667×375) 돌리면 시트가 작업 영역 − 120px 안 — 3D 보기가 남는다', async () => {
    setScreen(390, 844, true);
    await settle();
    app.togglePanel(true);
    await settle();
    const el = inner.resizer.el;
    try {
      key(el, 'ArrowUp');
      const set = root.style.getPropertyValue('--sheet-h');
      expect(cssPx(SHEET_H_DECL, { '--sheet-h': set }, 844)).toBe(844 - 120);
      setScreen(667, 375, true);
      await settle();
      const ws = inner.resizer.workspace.getBoundingClientRect().height;
      expect([ws, cssPx(SHEET_H_DECL, { '--sheet-h': root.style.getPropertyValue('--sheet-h') }, ws) <= ws - 120]).toEqual([375, true]);
    } finally {
      key(el, 'Home');
      setScreen(1280, 800, false);
      await settle();
    }
  }, 20_000);

  it('(라) 넓은 화면 패널을 화살표로 가장 넓게(720px) 둔 뒤 창을 800px로 줄이면 패널 폭이 창 70%(560px) 안 — 3D 보기가 남는다', async () => {
    expect(inner.panel.open).toBe(true);
    const el = inner.resizer.el;
    try {
      key(el, 'ArrowLeft');
      expect(root.style.getPropertyValue('--panel-w')).toBe('720px');
      setScreen(800, 800);
      await settle();
      expect(cssPx(PANEL_W_DECL, { '--panel-w': root.style.getPropertyValue('--panel-w') }, scr.w)).toBeLessThanOrEqual(clampPanelWidth(Infinity, 800));
    } finally {
      key(el, 'Home');
      setScreen(1280, 800);
      await settle();
    }
  }, 20_000);

  it('(바) 크기가 잇달아 여덟 번 바뀌어도(넓음 ↔ 좁음·세로 ↔ 가로) 맞추기 0이고 걸린 그림 틀 요청이 한 번 바뀔 때와 같다', async () => {
    const v = app.viewer!;
    const fit = vi.spyOn(v, 'fit');
    try {
      await settle();
      const p0 = pending.size;
      setScreen(700, 800);
      const one = pending.size - p0;
      await settle();
      setScreen(1280, 800);
      await settle();
      const q0 = pending.size;
      const burst: [number, number, boolean][] = [
        [700, 800, false],
        [1280, 800, false],
        [390, 844, true],
        [844, 390, true],
        [1280, 800, false],
        [700, 800, false],
        [1100, 700, false],
        [700, 600, false],
      ];
      for (const [w, h, c] of burst) setScreen(w, h, c);
      const many = pending.size - q0;
      await settle();
      expect([fit.mock.calls.length, many - one, menuOpen()]).toEqual([0, 0, false]);
    } finally {
      fit.mockRestore();
      setScreen(1280, 800, false);
      await settle();
    }
  }, 20_000);

  it('(가) 처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
