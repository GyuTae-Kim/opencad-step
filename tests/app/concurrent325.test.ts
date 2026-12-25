// @vitest-environment jsdom
/**
 * 325차(WCAG 2.5.6 동시 입력 방식 + 2.1.1 키보드 — 재발 막기, NC 314·SKP 328차와 같은 주제): 손 떨림·한 손 사용자는 손가락과 마우스·키보드를 섞어 쓰고,
 * 태블릿에 트랙패드·키보드를 붙인 사람·터치 노트북 사용자는 「손가락 기기」로 판정되기 쉽다 — 판정 하나로 마우스 길(맴돌기 말풍선·오른쪽 누름·휠·끌기)이나
 * 키보드 길(단축키·Tab 차례)을 끄면 그 사람은 쓸 수 없다(리드가 적어 둔 기준 — .runtime 표와 같은 id).
 * - 1부 소스 글: 판정 자리 표(SITES — src/app .ts의 미디어 목록·판정 식, styles.css 판정 덩이 조건), 판정 덩이가 숨기는 선택자 표(HIDES — 다른 길 판정),
 *   any-pointer·any-hover·hover:·ontouchstart·maxTouchPoints 0, mousedown·touchstart 꼴 듣기 0(모두 포인터 사건 — 사건마다 pointerType), 판정 덩이 안 초점 테두리 지우기 0,
 *   325차 고침 줄(K1 — 판정 듣기 둘이 숨은 칸 안 초점을 옮김).
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로): 창 크기·미디어 질의(좁은 화면·휴대폰·손가락 — 바뀐 목록에 change)와
 *   보이기(checkVisibility — styles.css 대신: 측정 띠 783·899, 넓은 화면 전용 도구 단추 1853, 손가락 휴대폰 나무 도구 1893)를 가짜로 둔다. 네 꼴:
 *   (나) 손가락 판정 + 마우스(휠·끌기·오른쪽 누름·말풍선), (다) 마우스 판정 + 손가락(한 손가락 끌기·길게 눌러 정밀 조준·나무 줄 길게 누름 메뉴),
 *   (라) 손가락 판정 + 키보드(단축키·Tab 멈춤이 마우스 판정과 같음), (마) 판정 바뀜(숨는 칸 안 초점이 문서로 빠지지 않음 — 보이는 곳).
 *   어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐(길게 누름은 가짜 시계). 18·19번: 파일 끝에 창 크기·가짜를
 *   되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app .ts·styles.css를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIM_HOLD_MS, HOLD_MENU_MS, touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const APP = 'src/app/app.ts';
const CSS = 'src/app/styles.css';
const TS = readdirSync(join(ROOT, 'src/app'))
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => [`src/app/${f}`, read(`src/app/${f}`)] as const);

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** @media 덩이마다 [조건, 몸](주석을 뺀 글에서 중괄호 짝으로 — inputswitch278 꼴) */
function mediaBlocks(css: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of css.matchAll(/@media([^{]*)\{/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < css.length && depth; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    out.push([m[1]!.trim(), css.slice(start, i - 1)]);
  }
  return out;
}
/** 판정 덩이: 입력 방식(pointer)·휴대폰(759.98·499.98) 조건(1759.98 넓은 창 덩이는 아님) */
const JUDGED = /pointer|\b759\.98|499\.98/;

/**
 * 판정 덩이가 숨기는(display: none) 선택자 → 다른 길·판정(325차 표 C2~C9). 새 숨김이 생기면 그 칸이 한 입력 길을 없애는지 보고 여기에
 * (초점을 받는 칸이면 판정 바뀜에 그 안 초점이 갈 곳도 — 아래 2부 (마))
 */
const HIDES: Record<string, string> = {
  '(pointer: coarse) and (max-width: 479.98px) → .view:has(.aim-reticle:not([hidden])) .measure-bar > .mb-kind': 'C3 손가락 정밀 조준 동안만 — 조준이 끝나면 측정 종류 칸',
  'not all and (pointer: coarse) → .coarse-only': 'C4 안내 글(초점 없음)',
  '(pointer: coarse) → .fine-only': 'C4 안내 글(초점 없음) — 끌어 놓기는 판정 없이 받음',
  '(max-width: 759.98px) → .doc-name': '폭(입력 아님) — 제목은 문서 제목·상태 막대',
  '(max-width: 759.98px) → .section-bar > .icon': '폭(입력 아님) — 꾸밈 그림',
  '(max-width: 759.98px) → .section-props': '폭(입력 아님) — 도구 막대 「단면」 메뉴의 「단면 성질」(같은 일, 560차)',
  '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px) → .section-add': 'C5 도구 막대 「단면」 메뉴의 「도면에 더하기」(같은 일, 574차) — 판정 바뀜 초점은 K1',
  '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px) → .toolbar .wide-only': 'C5 「보기 설정」 메뉴(같은 일) — 판정 바뀜 초점은 K1',
  '(pointer: coarse) and (max-width: 759.98px) → .tree-tools:has(> .tree-more-btn) > .btn:not(.tree-more-btn)': 'C7 「나무 도구 ⋯」 메뉴(같은 단추를 누름) — 판정 바뀜 초점은 K1',
  '(pointer: coarse) → .menu kbd': 'C8 단축키 글만(단축키는 그대로 됨 — 키 도움말)',
  '(pointer: coarse) and (min-width: 375px) and (max-width: 389.98px) → :lang(ja) .brand-icon,\n  :lang(zh) .brand-icon': '꾸밈 그림(이름은 글로)',
  '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px) → .explode-label': 'C9 이름표 글',
  '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px) → .section-lbl': 'C9 이름표 글(축 단추가 축을 보임)',
  '(min-width: 480px) and (max-width: 999.98px) and (max-height: 499.98px) → .view:has(.explode-bar:not([hidden])) .measure-bar .mb-btn > span': 'C9 이름표 글(586차 — 단추는 아이콘으로 그대로, 이름은 aria-label · 말풍선)',
};

describe('325차 소스 글: 판정 자리 표·숨김 표·입력 길을 막는 꼴 0·고침 줄', () => {
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = mediaBlocks(css).filter(([q]) => JUDGED.test(q));

  it('(가) 판정 자리: 앱 미디어 목록 넷·판정 식 셋, 판정 덩이 조건 표, 쓰지 않는 판정(any-pointer·hover·ontouchstart·maxTouchPoints) 0', () => {
    const bad: string[] = [];
    const app = read(APP);
    const lists = [...app.matchAll(/this\.(\w+) = typeof matchMedia === 'function' \? matchMedia\((\w+|'[^']*')\)/g)].map((m) => `${m[1]}=${m[2]}`);
    const consts = [...app.matchAll(/^const (NARROW|PHONE|COARSE) = (.+);$/gm)].map((m) => `${m[1]} ${m[2]}`);
    for (const [f, t] of TS) {
      if (/any-pointer|any-hover|hover:\s*(none|hover)|ontouchstart|maxTouchPoints/.test(t)) bad.push(`${f}: 쓰지 않던 판정(any-pointer·hover·ontouchstart·maxTouchPoints) — 325차 표에`);
      if (f !== APP && /matchMedia\(/.test(t)) bad.push(`${f}: 앱 목록 밖 미디어 질의`);
    }
    if (/any-pointer|any-hover|\(hover:/.test(css)) bad.push(`${CSS}: any-pointer·any-hover·hover 질의 — 325차 표에`);
    const conds = [...new Set(blocks.map(([q]) => q))].sort();
    expect([lists, consts, conds, bad], bad.join('\n')).toEqual([
      ["systemDark='(prefers-color-scheme: dark)'", 'narrow=NARROW', 'phone=PHONE', 'coarse=COARSE'],
      ["NARROW '(max-width: 759.98px)'", 'PHONE `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`', "COARSE '(pointer: coarse)'"],
      [
        '(forced-colors: active) and (max-width: 759.98px)',
        '(max-width: 759.98px)',
        // 392차 낮은 시트(포인터 없음 — 좁고 낮은 마우스 창도 패널째 굴림·본문 최소, 숨김 없음 — shortsheet392)
        '(max-width: 759.98px) and (max-height: 499.98px)',
        // 566차: 견주기의 오가는 줄을 붙이지 않는 화면(좁거나 낮은 창 — 숨김 없음)
        '(max-width: 759.98px), (max-height: 599.98px)',
        // 586차: 분해 막대가 열린 동안 막대 · 단면 막대 · 3D 화면이 저마다 한 칸(포인터와 상관없이 — 숨김 없음)
        '(max-width: 759.98px), (min-width: 480px) and (max-height: 499.98px)',
        '(max-width: 759.98px), (pointer: coarse)',
        '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)',
        // 584차: 낮은 창에서 분해 막대를 왼쪽 칸에(포인터와 상관없이 — 숨김 없음)
        '(min-width: 480px) and (max-height: 499.98px)',
        // 586차: 그 칸이 3D 화면을 좁힌 창에서 카드 단추는 아이콘만(아래 HIDES)
        '(min-width: 480px) and (max-width: 999.98px) and (max-height: 499.98px)',
        '(pointer: coarse)',
        '(pointer: coarse) and (max-width: 420px)',
        '(pointer: coarse) and (max-width: 479.98px)',
        '(pointer: coarse) and (max-width: 759.98px)',
        '(pointer: coarse) and (max-width: 759.98px) and (max-height: 499.98px)',
        '(pointer: coarse) and (max-width: 759.98px) and (max-height: 640px)',
        '(pointer: coarse) and (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)',
        '(pointer: coarse) and (min-width: 375px) and (max-width: 389.98px)',
        '(pointer: fine) and (max-height: 320px)',
        'not all and (pointer: coarse)',
      ],
      [],
    ]);
  });

  it('(가)(라) 판정 덩이가 숨기는 선택자 = 표(다른 길 있음), 판정 덩이 안 초점 테두리 지우기 0', () => {
    const hid: string[] = [];
    const bad: string[] = [];
    for (const [q, body] of blocks) {
      for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const sel = m[1]!.trim();
        if (/display:\s*none/.test(m[2]!)) hid.push(`${q} → ${sel}`);
        if (/outline:\s*(none|0)\b/.test(m[2]!)) bad.push(`${q} → ${sel}: 초점 테두리 지움(판정에 따라 초점 보임이 꺼짐)`);
      }
    }
    const extra = hid.filter((x) => !(x in HIDES)).map((x) => `표 밖 판정 숨김 「${x}」 — 한 입력 길을 없애는지 보고 HIDES에`);
    const gone = Object.keys(HIDES).filter((x) => !hid.includes(x)).map((x) => `표에 있는데 없음 「${x}」`);
    expect([...extra, ...gone, ...bad], [...extra, ...gone, ...bad].join('\n')).toEqual([]);
  });

  it('(나)(다) 마우스·손가락 사건은 포인터 사건뿐(mousedown·touchstart 꼴 듣기 0) — pointerType은 사건마다 읽는다', () => {
    const bad: string[] = [];
    for (const [f, t] of TS) {
      const m = t.match(/addEventListener\('(mouse(down|up|move|over|enter|leave)|touch(start|move|end|cancel))'/g);
      if (m) bad.push(`${f}: ${m.join(' ')} — 한 입력 길만 듣는다(포인터 사건으로)`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(마) 325차 고침 줄(K1): 판정 듣기 둘(휴대폰·손가락)이 판정 바뀜에 숨은 칸 안 초점을 보이는 곳(도구 막대 Tab 멈춤·패널 고른 탭·3D 보기)으로', () => {
    const app = read(APP);
    const want: [string, RegExp][] = [
      ['K1 옮기는 함수', /private keepFocus\(\): void \{\s*const a = document\.activeElement as HTMLElement \| null;\s*if \(a\?\.checkVisibility\?\.\(\) !== false \|\| !this\.root\.contains\(a\)\) return;/],
      ['K1 휴대폰 듣기', /if \(had && !this\.panel\.open\) this\.root\.querySelector<HTMLElement>\('\.toolbar \[data-tool=panel\]'\)\?\.focus\(\{ preventScroll: true \}\);\s*this\.keepFocus\(\);/],
      ['K1 손가락 듣기', /this\.panel\.onMeasure\(\);\s*this\.keepFocus\(\);\s*\}\);/],
    ];
    const miss = want.filter(([, re]) => !re.test(app)).map(([id, re]) => `${id}: ${re}`);
    expect(miss, miss.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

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
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();

const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
const COARSE = '(pointer: coarse)';
/** 지금 화면(창 크기·손가락 판정) */
const scr = { w: 1280, h: 800, coarse: true };
const isNarrow = (): boolean => scr.w < 760;
const isPhone = (): boolean => isNarrow() || (scr.coarse && scr.h < 500);
const matchesOf = (q: string): boolean => (q === NARROW ? isNarrow() : q === PHONE ? isPhone() : q === COARSE ? scr.coarse : false);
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
/** 화면 바꿈(브라우저 차례: 크기가 바뀌면 resize → 바뀐 목록에 change) — 손가락 판정만 바뀌면 change만(2-in-1에서 키보드·트랙패드를 붙이고 뗌) */
function setScreen(next: Partial<typeof scr>): void {
  const sized = (next.w ?? scr.w) !== scr.w || (next.h ?? scr.h) !== scr.h;
  Object.assign(scr, next);
  if (sized) window.dispatchEvent(new Event('resize'));
  for (const l of lists) {
    const m = matchesOf(l.media);
    if (m === l.matches) continue;
    l.matches = m;
    for (const fn of [...l.fns]) fn({ matches: m, media: l.media });
  }
}
/** 스타일시트 대신 보이기(styles.css 783·899 측정 띠, 1853 넓은 화면 전용·좁은 화면 전용 도구 단추, 1160·1893 손가락 휴대폰 나무 도구) */
function visible(el: Element): boolean {
  if (el.closest('[hidden]')) return false;
  const bar = el.closest('.measure-bar');
  if (bar && !(bar.classList.contains('measuring') || bar.classList.contains('multi') || isNarrow() || scr.coarse)) return false;
  if (el.closest('.toolbar .wide-only')) return !isPhone();
  if (el.closest('.toolbar .narrow-only')) return isPhone();
  const tools = el.closest('.tree-tools');
  if (tools?.querySelector(':scope > .tree-more-btn') && el.matches('.tree-tools > .btn')) return el.classList.contains('tree-more-btn') === (scr.coarse && isNarrow());
  return true;
}

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  measureClose: HTMLButtonElement;
  aim: { aiming: boolean } | null;
  panel: { setTab(t: PanelTab): void; open: boolean };
}

describe('325차 실제 앱: 판정과 다른 입력을 섞어도 막히는 길이 없고, 판정이 바뀌어도 초점이 문서로 빠지지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    iw: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
    cv: Object.getOwnPropertyDescriptor(Element.prototype, 'checkVisibility'),
  };
  /** 잡히지 않은 약속 거부·예외 */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${String(r)}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(linkpurpose324와 같은 목록)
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
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = fakeMatchMedia;
    g.Worker = FakeWorker;
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => scr.w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => scr.h });
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true,
      writable: true,
      value(this: Element): boolean {
        return visible(this);
      },
    });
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
    // 넓은 태블릿(1280×800)·손가락 판정으로 시작 → 예제
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    await app.start();
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    process.off('unhandledRejection', onRejection);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(window, 'innerWidth', saved.iw);
    put(window, 'innerHeight', saved.ih);
    put(Element.prototype, 'checkVisibility', saved.cv);
    lists.length = 0;
    fast.restore();
  });

  const cam = (): string => JSON.stringify(app.viewer!.getCamera());
  const fire = (t: EventTarget, type: string, id: number, x: number, y: number, kind: string, button = 0): boolean => {
    const e = touchPointerEvent(type, id, x, y, kind);
    if (button) Object.defineProperty(e, 'button', { value: button });
    return t.dispatchEvent(e);
  };
  /** 끌기 한 번(누름 → 세 번 움직임 → 뗌) 뒤 카메라가 바뀌었는지 */
  async function dragMoves(kind: string, id: number): Promise<boolean> {
    const v = app.viewer!;
    const before = cam();
    fire(v.canvas, 'pointerdown', id, 400, 300, kind);
    for (const dx of [20, 50, 90]) fire(v.canvas, 'pointermove', id, 400 + dx, 300 + dx / 3, kind);
    fire(v.canvas, 'pointerup', id, 490, 330, kind);
    await frame();
    return cam() !== before;
  }
  /** 이름 붙은 초점 자리(도구 막대 data-tool·이름·역할·칸 이름) */
  const where = (el: Element | null): string =>
    !el || el === document.body ? '문서(body)' : el instanceof HTMLElement ? (el.dataset.tool ?? el.getAttribute('aria-label') ?? el.getAttribute('role') ?? el.localName) : el.localName;
  /** 보이는 Tab 멈춤(도구 막대·패널·3D 보기 — 판정이 같으면 같아야 하는 차례) */
  const stops = (): string[] =>
    [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')]
      .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && visible(el))
      .map(where);

  it('(나) 손가락 판정 + 마우스: 휠 확대·끌기 돌리기·오른쪽 누름 작업 메뉴·말풍선(title)이 된다', async () => {
    const bad: string[] = [];
    const v = app.viewer!;
    expect(scr.coarse).toBe(true);
    const before = cam();
    v.canvas.dispatchEvent(new WheelEvent('wheel', { clientX: 400, clientY: 300, deltaY: 120, bubbles: true, cancelable: true }));
    if (cam() === before) bad.push('휠: 카메라 그대로');
    if (!(await dragMoves('mouse', 1))) bad.push('마우스 끌기: 카메라 그대로');
    fire(v.canvas, 'pointerdown', 1, 300, 200, 'mouse', 2);
    fire(v.canvas, 'pointerup', 1, 300, 200, 'mouse', 2);
    v.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 200, button: 2 }));
    if (!menuOpen()) bad.push('오른쪽 누름: 작업 메뉴 안 열림');
    closeMenu();
    for (const b of root.querySelectorAll<HTMLElement>('.toolbar > button')) if (!b.title.trim()) bad.push(`말풍선 없음: 도구 단추 ${where(b)}`);
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(다) 마우스 판정 + 손가락: 한 손가락 끌기·길게 눌러 정밀 조준(측정)·나무 줄 길게 누름 작업 메뉴가 된다', async () => {
    setScreen({ coarse: false });
    await settle();
    const bad: string[] = [];
    const v = app.viewer!;
    if (!(await dragMoves('touch', 31))) bad.push('한 손가락 끌기: 카메라 그대로');
    app.toggleMeasure(true);
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let aimed = false;
    let held = false;
    try {
      fire(v.canvas, 'pointerdown', 32, 400, 300, 'touch');
      vi.advanceTimersByTime(AIM_HOLD_MS);
      aimed = !!inner.aim?.aiming;
      fire(v.canvas, 'pointercancel', 32, 400, 300, 'touch');
    } finally {
      vi.useRealTimers();
    }
    if (!aimed) bad.push('길게 눌러 정밀 조준: 조준 안 됨');
    app.toggleMeasure(false);
    inner.panel.setTab('tree');
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]');
    if (!row) bad.push('나무 줄 없음');
    else {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        fire(row, 'pointerdown', 33, 40, 200, 'touch');
        vi.advanceTimersByTime(HOLD_MENU_MS);
        held = menuOpen();
        closeMenu();
        fire(document, 'pointerup', 33, 40, 200, 'touch');
      } finally {
        vi.useRealTimers();
      }
      if (!held) bad.push('나무 줄 길게 누름: 작업 메뉴 안 열림');
    }
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(라) 손가락 판정 + 키보드: 단축키(F7 격자)가 되고 보이는 Tab 멈춤이 마우스 판정과 같다', async () => {
    setScreen({ coarse: false });
    await settle();
    const fine = stops();
    setScreen({ coarse: true });
    await settle();
    const bad: string[] = [];
    const coarse = stops();
    if (JSON.stringify(coarse) !== JSON.stringify(fine)) bad.push(`Tab 멈춤이 다름 — 마우스 ${fine.join(' · ')} / 손가락 ${coarse.join(' · ')}`);
    if (app.viewer!.canvas.tabIndex !== 0) bad.push('3D 보기 캔버스가 Tab 멈춤 아님');
    const grid = root.querySelector<HTMLElement>('.toolbar [data-tool=grid]')!;
    const was = grid.getAttribute('aria-pressed');
    const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key('F7');
    if (grid.getAttribute('aria-pressed') === was) bad.push('F7: 격자 그대로');
    key('F7');
    if (grid.getAttribute('aria-pressed') !== was) bad.push('F7 두 번: 처음으로 안 돌아옴');
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(마) 판정이 바뀌어 숨는 칸(측정 띠·넓은 화면 전용 도구 단추·나무 도구) 안 초점은 보이는 곳으로 — 문서로 빠지지 않고, 그대로 보이면 옮기지 않는다', async () => {
    const rows: string[] = [];
    const bad: string[] = [];
    const check = (name: string, from: HTMLElement): void => {
      const a = document.activeElement;
      rows.push(`${name}: ${where(from)} → ${where(a)}`);
      if (!a || a === document.body || !root.contains(a) || !visible(a)) bad.push(`${name}: 초점이 ${a === from ? '숨은 그 칸에 남음(브라우저는 문서로 뺌)' : where(a)}`);
    };
    // M1 넓은 태블릿 손가락 → 키보드·트랙패드를 붙임(마우스 판정): 면 고르기 띠(넓은 마우스는 숨음) 안 「면 고르기 끝내기」
    setScreen({ w: 1280, h: 800, coarse: true });
    app.toggleFaceMode(true);
    await settle();
    const close = inner.measureClose;
    close.focus();
    if (document.activeElement !== close || !visible(close)) bad.push('M1 준비: 띠 끝내기 단추에 초점 못 둠');
    setScreen({ coarse: false });
    await settle();
    check('M1 손가락 → 마우스(면 고르기 띠)', close);
    app.toggleFaceMode(false);
    // M2 측정 띠(넓은 화면에서도 보임): 판정이 바뀌어도 초점 그대로
    app.toggleMeasure(true);
    await settle();
    close.focus();
    setScreen({ coarse: true });
    await settle();
    if (document.activeElement !== close) bad.push(`M2 측정 띠(늘 보임): 초점이 ${where(document.activeElement)}로 옮겨짐`);
    rows.push(`M2 마우스 → 손가락(측정 띠): ${where(close)} → ${where(document.activeElement)}`);
    app.toggleMeasure(false);
    // M3 낮은 넓은 창(1000×450) 마우스 → 손가락(휴대폰 꼴): 넓은 화면 전용 「격자」
    setScreen({ w: 1000, h: 450, coarse: false });
    await settle();
    const grid = root.querySelector<HTMLElement>('.toolbar [data-tool=grid]')!;
    grid.focus();
    if (document.activeElement !== grid || !visible(grid)) bad.push('M3 준비: 격자 단추에 초점 못 둠');
    setScreen({ coarse: true });
    await settle();
    check('M3 마우스 → 손가락(휴대폰 꼴 도구 막대)', grid);
    // M4 좁은 손가락 휴대폰(700×800) 시트 나무 탭 → 마우스 판정: 「나무 도구 ⋯」(마우스 꼴은 숨고 도구 줄)
    setScreen({ w: 700, h: 800, coarse: true });
    await settle();
    app.togglePanel(true, false);
    inner.panel.setTab('tree');
    await settle();
    const more = root.querySelector<HTMLElement>('.tree-more-btn');
    if (!more || !visible(more)) bad.push('M4 준비: 나무 도구 ⋯ 단추 없음·안 보임');
    else {
      more.focus();
      setScreen({ coarse: false });
      await settle();
      check('M4 손가락 → 마우스(나무 도구 ⋯)', more);
    }
    setScreen({ w: 1280, h: 800, coarse: true });
    await settle();
    expect([bad, uncaught], `${bad.join('\n')}\n— ${rows.join(' / ')}`).toEqual([[], []]);
  }, 30_000);
});
