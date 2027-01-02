// @vitest-environment jsdom
/**
 * 291차(재발 막기): 키를 누르고 있을 때(자동 반복) 견딤 둘째 — 운영 체제는 약 0.5초 뒤부터 초당 약 30번 keydown을 repeat true로 거듭 보내고 뗄 때 keyup 한 번(리드가 적어 둔 기준).
 * 270차(keyrepeat270)가 앱 키 처리의 켜고 끄기·한 번만 할 일을 막았다. 이번에는 앱 듣개 밖(브라우저 기본 동작)과 반복마다 하는 무거운 일까지:
 * (가) 켜고 끄는 키·한 번만 할 일이 반복으로 거듭 돌면 어김 — 브라우저가 되풀이마다 초점 단추·메뉴 항목을 누르는 Enter, 옮기면 고르는 탭·라디오 화살표,
 * (나) 이어서 할 일의 되풀이가 무거운 일을 반복마다 하면 어김 — 1초에 저장소 쓰기·알림 칸 바뀜은 한 번 꼴(누름 처음·뗄 때), 다시 그리기 요청은 keydown마다 하나 이하(프레임에 묶임),
 *     되돌리기 되풀이는 되돌릴 것만큼이되 되돌리기 기록은 늘지 않음,
 * (다) 뗄 때 끝낼 것(되풀이가 미룬 쓰기)은 누른 채 창을 떠나도(창 blur) 끝난다, (라) 글 칸에서 누르고 있는 키는 앱 단축키로 새지 않는다, (마) 앱이 받은 반복 keydown은 기본 동작을 막는다.
 * - 1부 정적 글: 키 사건 듣개 자리 표(keydown 15·keyup 2 — .runtime/r291 (A) 표·README 개발 절 291차 문단)·repeat를 보는 자리 수(keyrepeat270 표와 같다)·291차 고침 줄(F1~F4).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start → 예제, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 270·288차 꼴).
 *   누르고 있기 = 가짜 시계(setTimeout·rAF·performance)로 처음 keydown → 0.5초 → repeat true 30번(33 ms마다 — 1초) → keyup(또는 누른 채 창을 떠남 — 초점 칸·창 blur) → 1초.
 *   되풀이는 그때 초점 칸에 보낸다(브라우저처럼). jsdom은 기본 동작을 하지 않으니 브라우저처럼 막히지 않은 Enter는 초점 단추·링크를 누르고(click), 밀대 화살표는 값을 한 걸음 옮긴다.
 *   셈: 부른 수(앱·도구 함수 감싸기)·다시 그리기 요청(requestAnimationFrame 부름)·저장소 쓰기(Storage.prototype setItem·removeItem 감시, 분해 손질의 최근 문서 남기기)·
 *   알림 칸 글 바뀜(MutationObserver — 288차 「듣는 글」)·되돌리기 기록 수. 시험은 어긴 것 목록 전체를 메시지로 낸다. 셈은 [r291] 줄로 남긴다(.runtime 표의 수).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(270·288차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·조건·가짜 시계뿐(누르고 있기의 for는 사건 보내기).
 *   18·19번: 이 파일이 건 시계·관찰자·감시·가짜 시계는 파일 끝에 모두 비우고 되돌린다(setupFiles도 맡지만 직접도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Viewer3d } from 'opencad-viewer3d';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(270차 keyrepeat270과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), frames: new Set<number>() };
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
  vi.useRealTimers();
  for (const id of clocks.timeouts) real.clearTimeout(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 1부: 정적 글 ─────────────────────────

const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const EBAR = 'src/app/explodebar.ts';
const ETOOL = 'src/app/explodetool.ts';
const KEYNAV = 'src/app/keynav.ts';
const KSNAP = 'src/app/keysnap.ts';
const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
const RESIZE = 'src/app/resize.ts';
const SBAR = 'src/app/sectionbar.ts';
const TANG = 'src/app/tangent.ts';
const TREE = 'src/app/treeview.ts';
const PROPS = 'src/app/propsview.ts';
const CUTS = 'src/app/cutlist.ts';
const STEPS = 'src/app/stepview.ts';
const FITS = 'src/app/findgroup.ts';
const FLAT = 'src/app/flatview.ts';
const INSP = 'src/app/inspectview.ts';

/**
 * 키 사건 듣개 자리(표 R1~R20의 듣개): keydown 15 — app 2(창 onKey·창 캡처), dom 1(알림), explodebar 1(거리 칸), explodetool 1(끄는 동안 Alt), keynav 2(묶음·초점 되찾기),
 * keysnap 1(캔버스 Shift+F10), menu 1(메뉴 열린 동안), panel 1(거르기 칸 Esc), resize 1(패널 손잡이), sectionbar 1(단면 숫자 칸), treeview 3(창 Ctrl·⌘+F·거르기 칸 ↓·나무 줄).
 * 501차: propsview 1(밀도 칸 Enter — 거절한 글을 남기고 되풀이는 다시 알리지 않음, 단면 칸 꼴).
 * 575차: cutlist 1(꺾는 자리 칸 Enter — 밀도 칸과 같은 꼴).
 * 596차: moldview 1(두께와 구배의 줄 사이 ↑↓ — 초점만).
 * 597차: moveview 2(움직여 보기의 줄 사이 ↑↓ — 초점만 · 막대의 화살표와 Page — 누르고 있으면 이어서 움직임).
 * 599차: stackview 1(공차 쌓기의 줄 사이 ↑↓ — 초점만).
 * 598차: inspectview 2(검사표의 줄 사이 ↑↓ — 초점만 · 칸의 Enter — 되풀이는 버림).
 * 591차: findgroup 2(끼움 표와 체결 부품 표 — 593차 — 의 한계 칸 Enter — 되풀이는 다시 걸지 않음 · 줄 사이 ↑↓ — 초점만).
 * 588차: flatview 1(판금 전개도의 숫자 칸 Enter).
 * 587차: stepview 2(「할 일」 칸 Enter · 목록의 Ctrl·⌘+Z — 되풀이는 다시 걸지 않음).
 * 548차: panelview 1(간섭 쌍 목록 ↑↓·Home·End — 초점만 옮기므로 되풀이는 그대로 이어 옮김, 나무 줄 화살표와 같음).
 * keyup 2 — app 1(Shift·291차 letGo), explodetool 1(Alt). 새 자리면 그 자리의 되풀이를 (가)~(마)로 보고 표에
 */
const KEYDOWN: Record<string, number> = { [APP]: 2, 'src/app/coatview.ts': 1, [CUTS]: 1, [DOM]: 1, 'src/app/drainview.ts': 1, [EBAR]: 1, [ETOOL]: 1, [FITS]: 2, 'src/app/flatview.ts': 1, 'src/app/holesview.ts': 1, 'src/app/hoseview.ts': 1, 'src/app/inspectview.ts': 2, [KEYNAV]: 2, [KSNAP]: 1, 'src/app/liftview.ts': 1, 'src/app/madeview.ts': 1, [MENU]: 1, 'src/app/moldview.ts': 1, 'src/app/moveview.ts': 2, 'src/app/packview.ts': 1, [PANEL]: 1, 'src/app/panelview.ts': 1, [PROPS]: 1, 'src/app/pullview.ts': 1, [RESIZE]: 1, [SBAR]: 1, 'src/app/stackview.ts': 1, [STEPS]: 2, [TREE]: 3 };
const KEYUP: Record<string, number> = { [APP]: 1, [ETOOL]: 1 };
/** 키 사건의 repeat를 보는 자리(문자열 되풀이 함수 .repeat( 는 빼고) — keyrepeat270 REPEAT_SITES와 같다(291차: app 4 → 7 — F1·F3 둘, resize 3 — F2, keynav 1 — F4; 318차: sectionbar 1 — 단면 숫자 칸 Enter 되풀이; 501차: propsview 1 — 밀도 칸 Enter 되풀이) */
const REPEAT_SITES: Record<string, number> = { [APP]: 7, [CUTS]: 1, [EBAR]: 1, [FITS]: 1, [FLAT]: 1, [INSP]: 1, [KEYNAV]: 1, [KSNAP]: 2, [PROPS]: 1, [RESIZE]: 3, [SBAR]: 1, [STEPS]: 2, [TANG]: 1, [TREE]: 2 };

/** 291차 고침 줄(표 고침 F1~F4) */
const FIXES: [id: string, what: string, proof: [file: string, p: string | RegExp][]][] = [
  ['F1', '창 캡처 첫 줄 — 글 칸 밖 Enter 되풀이는 막기만(브라우저가 초점 단추·메뉴 항목을 되풀이마다 누르지 않게 — 대화 상자 안도)', [[APP, /\(ev\) => \{\s*if \(ev\.repeat && ev\.key === 'Enter' && !isTextTarget\(ev\.target\)\) return void ev\.preventDefault\(\);\s*if \(dialogOpen\(\)\) return;/]]],
  [
    'F2',
    '패널 손잡이 — 화살표 되풀이는 크기만(쓰기는 뗄 때·창이 흐려질 때 flush), Home 되풀이는 막기만',
    [
      [RESIZE, "if (e.key === 'Home') return void (e.repeat || this.reset());"],
      [RESIZE, /this\.held = e\.repeat;\s*this\.apply\(this\.size\(\) \+ \(e\.key === grow \? 16 : -16\), !e\.repeat\);/],
      [RESIZE, /flush\(\): void \{\s*if \(this\.held\) this\.apply\(this\.size\(\), true\);\s*\}/],
      [RESIZE, /private save\(k: string, v: number\): void \{\s*this\.held = false;/],
      [RESIZE, /reset\(\): void \{\s*this\.stopTap\(\);\s*this\.held = false;/],
    ],
  ],
  [
    'F3',
    '분해 손질 되돌리기·다시 하기 — 되풀이면 최근 문서 남기기는 뗄 때·창이 흐려질 때 한 번(app letGo → explodetool flush)',
    [
      [APP, 'if (!this.tweakTool?.undo(ev.repeat)) return;'],
      [APP, 'if (!this.tweakTool?.redo(ev.repeat)) return;'],
      [APP, /private letGo\(\): void \{\s*this\.resizer\.flush\(\);\s*this\.tweakTool\?\.flush\(\);\s*\}/],
      [APP, /window\.addEventListener\('keyup', \(ev\) => \{\s*this\.letGo\(\);\s*if \(ev\.key !== 'Shift'\) return;/],
      [APP, /window\.addEventListener\('blur', \(\) => \{\s*this\.letGo\(\);\s*this\.tangentShift\(false\);/],
      [ETOOL, /if \(this\.held !== d\) this\.flush\(\);\s*this\.held = hold \? d : null;\s*if \(!hold\) this\.save\(d\);/],
      [ETOOL, /flush\(\): void \{\s*const d = this\.held;\s*this\.held = null;\s*if \(d\) this\.save\(d\);\s*\}/],
    ],
  ],
  ['F4', '탭·라디오 묶음 — 옮기면 고르는 화살표 되풀이는 막기만(도구 막대 초점 옮기기는 그대로)', [[KEYNAV, /if \(j < 0\) return;\s*e\.preventDefault\(\);\s*if \(e\.repeat && g\.kind !== 'tool'\) return;/]]],
];

const has = (file: string, p: string | RegExp): boolean => (typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)));
const census = (re: RegExp): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [f, t] of SRC) {
    const n = t.match(re)?.length ?? 0;
    if (n) out[f] = n;
  }
  return out;
};

describe('291차: 키 누르고 있기 감사 표(소스 글)', () => {
  it('keydown·keyup 듣개 자리와 repeat를 보는 자리가 파일마다 표와 같고(keyrepeat270 표와도 같다) 291차 고침 줄(F1~F4)이 있다', () => {
    const bad: string[] = [];
    const down = census(/addEventListener\(\s*'keydown'/g);
    const up = census(/addEventListener\(\s*'keyup'/g);
    const rep = census(/\.repeat\b(?!\()/g);
    if (JSON.stringify(down) !== JSON.stringify(KEYDOWN)) bad.push(`keydown 듣개 ${JSON.stringify(down)}`);
    if (JSON.stringify(up) !== JSON.stringify(KEYUP)) bad.push(`keyup 듣개 ${JSON.stringify(up)}`);
    if (JSON.stringify(rep) !== JSON.stringify(REPEAT_SITES)) bad.push(`repeat 자리 ${JSON.stringify(rep)}`);
    const k270 = read('tests/app/keyrepeat270.test.ts').match(/const REPEAT_SITES: Record<string, number> = \{([^}]*)\};/)?.[1] ?? '';
    const t270 = Object.fromEntries([...k270.matchAll(/\[(\w+)\]: (\d+)/g)].map((m) => [m[1]!, Number(m[2])]));
    const NAMES: Record<string, string> = { APP, CUTS, EBAR, FITS, FLAT, INSP, KEYNAV, KSNAP, PROPS, RESIZE, SBAR, STEPS, TANG, TREE };
    if (JSON.stringify(Object.fromEntries(Object.entries(t270).map(([k, n]) => [NAMES[k] ?? k, n]))) !== JSON.stringify(REPEAT_SITES)) bad.push(`keyrepeat270 표 ${JSON.stringify(t270)}`);
    for (const [id, what, proof] of FIXES) for (const [file, p] of proof) if (!has(file, p)) bad.push(`${id} ${what} — ${file} ${p}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(270차 꼴) */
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

/** 알림 칸(aria-live off도 칸 — 그동안 듣지 않음 — 288차와 같다) */
const LIVE = '[role=status], [role=alert], [role=log], [aria-live]';
/** 화면 낭독기가 듣는 글: 칸이 트리 밖이면 null, 아니면 aria-hidden 마디를 뺀 글(288차 heard) */
function heard(el: Element): string | null {
  if (!el.isConnected || el.closest('[hidden], [aria-hidden="true"]') || el.getAttribute('aria-live') === 'off') return null;
  const walk = (n: Node): string =>
    n.nodeType === Node.TEXT_NODE ? (n.nodeValue ?? '') : n instanceof Element && n.getAttribute('aria-hidden') === 'true' ? '' : [...n.childNodes].map(walk).join('');
  return walk(el).replace(/\s+/g, ' ').trim();
}
const nameOf = (el: Element): string => el.classList[0] ?? el.tagName.toLowerCase();

/** 바깥 알림 칸마다 듣는 글이 비지 않은 다른 글로 바뀐 때(= 읽힘)를 모은다(288차 Watch) */
class Watch {
  private readonly said: string[] = [];
  private readonly last = new Map<Element, string | null>();
  private readonly mo: MutationObserver;
  constructor(private readonly root: Element) {
    this.mo = new MutationObserver(() => this.sample());
    this.mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    this.sample(true);
  }
  sample(quiet = false): void {
    this.mo.takeRecords();
    const regions = [...this.root.querySelectorAll(LIVE)].filter((el) => !el.parentElement?.closest(LIVE));
    for (const el of regions) {
      const now = heard(el);
      const was = this.last.has(el) ? this.last.get(el)! : null;
      if (now === was) continue;
      this.last.set(el, now);
      if (!quiet && now) this.said.push(`${nameOf(el)}: ${now.slice(0, 60)}`);
    }
    for (const el of [...this.last.keys()]) if (!regions.includes(el)) this.last.set(el, null);
  }
  take(): string[] {
    this.sample();
    return this.said.splice(0);
  }
  stop(): void {
    this.mo.disconnect();
  }
}

/** 처음 누름 뒤(운영 체제 첫 지연)·되풀이 사이(초당 약 30번)·되풀이 수(1초) */
const FIRST_MS = 500;
const EVERY_MS = 33;
const REPEATS = 30;

/**
 * 브라우저 기본 동작 흉내(jsdom은 하지 않는다): 막히지 않은 Enter는 초점 단추·링크를 누른다(크롬·파이어폭스·사파리 — 되풀이 keydown마다),
 * 밀대의 화살표는 값을 한 걸음 옮기고 input을 낸다
 */
function native(t: Element, e: KeyboardEvent): void {
  if (e.defaultPrevented) return;
  if (e.key === 'Enter' && (t instanceof HTMLButtonElement || t instanceof HTMLAnchorElement) && !(t as HTMLButtonElement).disabled) t.click();
  else if (t instanceof HTMLInputElement && t.type === 'range' && /^Arrow(?:Right|Up|Left|Down)$/.test(e.key)) {
    const v = Number(t.value) + (/Right|Up/.test(e.key) ? 1 : -1);
    if (v < Number(t.min || 0) || v > Number(t.max || 100)) return;
    t.value = String(v);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/** 누르고 있기 1초의 셈 */
interface Held {
  downs: KeyboardEvent[];
  /** 다시 그리기 요청(requestAnimationFrame 부름) */
  raf: number;
  /** 저장소 쓰기(setItem·removeItem — 열쇠) */
  writes: string[];
  /** 알림 칸이 읽힌 글 */
  said: string[];
}

/** 지금 초점 칸(없으면 body — 브라우저가 되풀이를 보내는 곳) */
const focused = (): Element => (document.activeElement && document.activeElement !== document.documentElement ? document.activeElement : document.body);

interface Inner {
  viewer: Viewer3d | null;
  panel: { setTab(t: string): void };
  resizer: { reset(): void };
}

describe('291차 실제 앱: 키를 누르고 있어도 켜고 끄기·한 번 할 일은 한 번, 이어서 할 일은 저장·알림을 되풀이마다 하지 않고, 뗄 때 끝낼 것은 창을 떠나도 끝난다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let watch: Watch | null = null;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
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
  /** 이 시험이 덮은 앱·도구 함수(afterEach가 걷음) */
  const stubbed: [object, string][] = [];

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(270·288차와 같은 목록)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start → 예제
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openSample()).toBe(true);
    await settle();
    watch = new Watch(root);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const [o, k] of stubbed.splice(0)) Reflect.deleteProperty(o, k);
  });

  afterAll(() => {
    watch?.stop();
    vi.useRealTimers();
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
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(상한 — ci-guard 13번) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: 5_000, interval: 10 },
    );
  /** 앱·도구 함수를 부른 수를 세며 원래 것으로(이 시험 동안 — afterEach가 걷음) */
  function count<T extends object>(o: T, k: string): { n: number } {
    const c = { n: 0 };
    const fn = (o as unknown as Record<string, (...a: unknown[]) => unknown>)[k]!;
    (o as unknown as G)[k] = (...a: unknown[]): unknown => (c.n++, fn.apply(o, a));
    stubbed.push([o, k]);
    return c;
  }
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();

  /**
   * 누르고 있기 1초(가짜 시계): 처음 keydown은 t에, FIRST_MS 뒤 되풀이 REPEATS번은 EVERY_MS마다 그때 초점 칸에(브라우저 기본 동작 흉내 — native), 끝에 keyup(leave면 keyup 없이
   * 누른 채 창을 떠남 — 초점 칸 blur·창 blur), 그 뒤 1초. each는 keydown마다 부른다
   */
  async function hold(t: Element, init: KeyboardEventInit, opt: { leave?: boolean; each?: () => void } = {}): Promise<Held> {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const rm = vi.spyOn(Storage.prototype, 'removeItem');
    watch!.take();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const fr = g.requestAnimationFrame as (cb: FrameRequestCallback) => number;
    let raf = 0;
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => (raf++, fr(cb));
    const downs: KeyboardEvent[] = [];
    const press = (to: Element, repeat: boolean): void => {
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, repeat });
      to.dispatchEvent(e);
      native(to, e);
      downs.push(e);
      opt.each?.();
    };
    try {
      press(t, false);
      await vi.advanceTimersByTimeAsync(FIRST_MS);
      watch!.sample();
      for (let i = 0; i < REPEATS; i++) {
        press(focused(), true);
        await vi.advanceTimersByTimeAsync(EVERY_MS);
        watch!.sample();
      }
      if (opt.leave) {
        focused().dispatchEvent(new FocusEvent('blur'));
        window.dispatchEvent(new Event('blur'));
      } else focused().dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }));
      await vi.advanceTimersByTimeAsync(1000);
      watch!.sample();
    } finally {
      g.requestAnimationFrame = fr;
      vi.useRealTimers();
    }
    const writes = [...set.mock.calls.map((c) => `set ${String(c[0])}`), ...rm.mock.calls.map((c) => `remove ${String(c[0])}`)];
    set.mockRestore();
    rm.mockRestore();
    return { downs, raf, writes, said: watch!.take() };
  }
  /** 셈 줄(.runtime 표의 수)과 함께 보는 공통 기준: 저장소 쓰기 maxWrites 이하, 알림 칸마다 한 번 이하, 다시 그리기 요청은 keydown마다 하나 이하(+4 — 뗀 뒤·앞 그림) */
  function common(name: string, h: Held, bad: string[], runs: number, maxWrites = 0): void {
    process.stderr.write(`[r291] ${name}: keydown ${h.downs.length} · 실행 ${runs} · 다시 그리기 요청 ${h.raf} · 저장소 쓰기 ${h.writes.length} · 알림 칸 ${h.said.length}\n`);
    if (h.writes.length > maxWrites) bad.push(`${name}: 1초에 저장소 쓰기 ${h.writes.length}번(${maxWrites}번 이하여야) — ${[...new Set(h.writes)].join(', ')}`);
    const by = new Map<string, number>();
    for (const s of h.said) by.set(s.split(':')[0]!, (by.get(s.split(':')[0]!) ?? 0) + 1);
    for (const [who, n] of by) if (n > 1) bad.push(`${name}: 알림 칸 ${who} ${n}번 읽힘 — ${h.said.filter((s) => s.startsWith(who)).slice(0, 3).join(' / ')} …`);
    if (h.raf > h.downs.length + 4) bad.push(`${name}: 다시 그리기 요청 ${h.raf}번(keydown ${h.downs.length}번 — 프레임에 묶이지 않음)`);
  }

  it('(가) 고침 F1 — Enter를 누르고 있어도 켜고 끄는 단추(도구 막대 측정)·나무 눈 단추는 한 번 눌리고, 되풀이 Enter는 막는다(브라우저가 다시 누르지 않게)', async () => {
    const bad: string[] = [];
    blur();
    const btn = root.querySelector<HTMLButtonElement>('.toolbar [data-tool=measure]')!;
    expect(btn).not.toBeNull();
    btn.focus();
    const tm = count(app, 'toggleMeasure');
    const a = await hold(btn, { key: 'Enter', code: 'Enter' });
    common('도구 막대 측정 Enter', a, bad, tm.n);
    if (tm.n !== 1) bad.push(`도구 막대 측정: 켜고 끄기 ${tm.n}번(한 번이어야)`);
    if (!app.measuring) bad.push('도구 막대 측정: 뗀 뒤 꺼짐');
    if (!a.downs.slice(1).every((e) => e.defaultPrevented)) bad.push('도구 막대 측정: 되풀이 Enter를 막지 않음');
    Reflect.deleteProperty(app, 'toggleMeasure');
    app.toggleMeasure(false);
    await settle();
    // 나무 눈 단추(보이기·숨기기 — 다시 그린 나무에서 초점이 새 눈 단추로 돌아온다)
    inner.panel.setTab('tree');
    app.selectKey(null);
    await settle();
    const eye = root.querySelector<HTMLButtonElement>('.tree-row .eye:not(:disabled)')!;
    expect(eye).not.toBeNull();
    eye.focus();
    const vis = count(app, 'setItemsVisible');
    const ids = app.doc!.scene.meshes.map((m) => m.id);
    const b = await hold(eye, { key: 'Enter', code: 'Enter' });
    common('나무 눈 단추 Enter', b, bad, vis.n);
    if (vis.n !== 1) bad.push(`나무 눈 단추: 보이기 바꿈 ${vis.n}번(한 번이어야)`);
    Reflect.deleteProperty(app, 'setItemsVisible');
    app.setItemsVisible(ids, true);
    blur();
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가) 고침 F1 — 메뉴 단추(그리기 모드)에서 Enter를 누르고 있어도 메뉴는 한 번 열리고 열린 채, 항목 명령은 되풀이로 돌지 않는다', async () => {
    const bad: string[] = [];
    blur();
    const shade = root.querySelector<HTMLButtonElement>('.toolbar [data-tool=shade]')!;
    expect(shade).not.toBeNull();
    shade.focus();
    let opens = 0;
    const seen = (recs: MutationRecord[]): void => {
      for (const r of recs) for (const n of r.addedNodes) if (n instanceof Element && n.classList.contains('menu')) opens++;
    };
    const mo = new MutationObserver(seen);
    mo.observe(document.body, { childList: true });
    const mode = count(app, 'setRenderMode');
    try {
      const h = await hold(shade, { key: 'Enter', code: 'Enter' });
      seen(mo.takeRecords());
      common('그리기 모드 메뉴 단추 Enter', h, bad, opens);
      if (opens !== 1) bad.push(`그리기 모드 메뉴: ${opens}번 열림(한 번이어야)`);
      if (mode.n) bad.push(`그리기 모드 메뉴: 항목 명령(setRenderMode) ${mode.n}번(0이어야 — 되풀이가 항목을 누름)`);
      if (!menuOpen()) bad.push('그리기 모드 메뉴: 뗀 뒤 닫힘');
    } finally {
      mo.disconnect();
      closeMenu();
      blur();
    }
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가) 고침 F4 — 측정 종류 라디오·패널 탭에서 화살표를 누르고 있어도 한 걸음만 고른다(끝에서 돌아 되풀이마다 고르지 않음 — 되풀이는 막기만)', async () => {
    const bad: string[] = [];
    blur();
    app.toggleMeasure(true);
    await settle();
    const radio = root.querySelector<HTMLElement>('.mb-kind [role=radio][aria-checked=true]')!;
    expect(radio).not.toBeNull();
    radio.focus();
    const kind = count(app, 'setMeasureKind');
    const a = await hold(radio, { key: 'ArrowRight', code: 'ArrowRight' });
    common('측정 종류 라디오 →', a, bad, kind.n);
    if (kind.n !== 1) bad.push(`측정 종류: 고름 ${kind.n}번(한 번이어야)`);
    if (app.measureKind !== 'entities') bad.push(`측정 종류: 뗀 뒤 ${app.measureKind}(한 걸음 — entities여야)`);
    if (!a.downs.every((e) => e.defaultPrevented)) bad.push('측정 종류: 화살표를 막지 않은 keydown이 있음');
    Reflect.deleteProperty(app, 'setMeasureKind');
    app.setMeasureKind('points');
    app.toggleMeasure(false);
    await settle();
    // 패널 탭(옮기면 고름 — 본문 다시 그리기)
    inner.panel.setTab('tree');
    await settle();
    const tab = root.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    expect(tab).not.toBeNull();
    tab.focus();
    const ids: string[] = [];
    const now = (): string => root.querySelector('[role=tab][aria-selected=true]')?.id ?? '';
    let was = now();
    let moves = 0;
    const b = await hold(tab, { key: 'ArrowRight', code: 'ArrowRight' }, { each: () => (now() !== was && (moves++, ids.push(now())), (was = now())) });
    common('패널 탭 →', b, bad, moves);
    if (moves !== 1) bad.push(`패널 탭: 고름 ${moves}번(한 번이어야) — ${ids.slice(0, 6).join(' → ')}`);
    inner.panel.setTab('tree');
    blur();
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나)·(다) 고침 F2 — 패널 손잡이 화살표를 누르고 있어도 크기 쓰기는 처음과 뗄 때 두 번(누른 채 창을 떠나도), Home 되풀이는 다시 지우지 않는다', async () => {
    const bad: string[] = [];
    blur();
    const sep = root.querySelector<HTMLElement>('.panel-resizer')!;
    expect(sep).not.toBeNull();
    sep.focus();
    const w = (h: Held): number => h.writes.filter((x) => x.includes('panelWidth')).length;
    const a = await hold(sep, { key: 'ArrowLeft', code: 'ArrowLeft' });
    common('패널 손잡이 ←', a, bad, a.downs.length, 2);
    if (w(a) !== 2) bad.push(`패널 손잡이 ←: 크기 쓰기 ${w(a)}번(처음·뗄 때 둘이어야)`);
    if (!a.downs.every((e) => e.defaultPrevented)) bad.push('패널 손잡이 ←: 막지 않은 keydown이 있음');
    sep.focus();
    const b = await hold(sep, { key: 'ArrowRight', code: 'ArrowRight' }, { leave: true });
    common('패널 손잡이 → 누른 채 창을 떠남', b, bad, b.downs.length, 2);
    if (w(b) !== 2) bad.push(`패널 손잡이 → 누른 채 창을 떠남: 크기 쓰기 ${w(b)}번(처음·떠날 때 둘이어야 — 떠날 때 쓰지 않으면 되풀이 크기를 잃음)`);
    sep.focus();
    const c = await hold(sep, { key: 'Home', code: 'Home' });
    common('패널 손잡이 Home', c, bad, c.downs.length, 1);
    if (c.writes.filter((x) => x === 'remove opencad-step.panelWidth').length !== 1) bad.push(`패널 손잡이 Home: 지우기 ${c.writes.length}번(한 번이어야)`);
    inner.resizer.reset();
    blur();
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나)·(다) 고침 F3 — 분해 손질 Ctrl/⌘+Z를 누르고 있으면 되돌림은 되풀이마다(기록은 늘지 않음), 최근 문서 남기기는 처음과 뗄 때 두 번(다시 하기를 누른 채 창을 떠나도)', async () => {
    const bad: string[] = [];
    blur();
    app.selectKey(null);
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    const d: StepDoc = app.doc!;
    const axis = app.explodeAxis;
    // 손질 마흔 단계(계획의 단위 낱말에 — 되돌리면 겉모습이 실제로 바뀐다)
    const plan = (tool as unknown as { host: { plan(x: StepDoc): { units: Map<string, { level: number }> } } }).host.plan(d);
    const toks = [...plan.units].filter(([, u]) => u.level).map(([k]) => k);
    expect(toks.length).toBeGreaterThan(0);
    const tw = tool.of(d);
    for (let i = 0; i < 40; i++) {
      tw.begin(axis);
      tw.put(toks[i % toks.length]!, [i + 1, 0, 0]);
      tw.commit();
    }
    const steps = (tw as unknown as { sets: Map<string, { undo: unknown[]; redo: unknown[] }> }).sets.get(axis)!;
    expect(steps.undo.length).toBe(40);
    const saves = count(tool, 'save');
    const undo = count(tool, 'undo');
    try {
      const a = await hold(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
      common('분해 손질 Ctrl+Z', a, bad, undo.n);
      process.stderr.write(`[r291] 분해 손질 Ctrl+Z: 최근 문서 남기기 ${saves.n} · 되돌림 ${steps.redo.length} · 기록 ${steps.undo.length + steps.redo.length}\n`);
      if (steps.redo.length !== REPEATS + 1) bad.push(`Ctrl+Z: 되돌림 ${steps.redo.length}번(누른 수 ${REPEATS + 1}만큼이어야)`);
      if (steps.undo.length + steps.redo.length !== 40) bad.push(`Ctrl+Z: 되돌리기 기록 ${steps.undo.length + steps.redo.length}(40 그대로여야)`);
      if (saves.n !== 2) bad.push(`Ctrl+Z: 최근 문서 남기기 ${saves.n}번(처음·뗄 때 둘이어야)`);
      if (!a.downs.every((e) => e.defaultPrevented)) bad.push('Ctrl+Z: 막지 않은 keydown이 있음');
      saves.n = 0;
      const b = await hold(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }, { leave: true });
      common('분해 손질 Ctrl+Shift+Z 누른 채 창을 떠남', b, bad, b.downs.length);
      if (steps.undo.length !== 40 || steps.redo.length) bad.push(`Ctrl+Shift+Z: 다시 하기 뒤 기록 ${steps.undo.length}·${steps.redo.length}(40·0이어야)`);
      if (saves.n !== 2) bad.push(`Ctrl+Shift+Z 누른 채 창을 떠남: 최근 문서 남기기 ${saves.n}번(처음·떠날 때 둘이어야)`);
    } finally {
      Reflect.deleteProperty(tool, 'save');
      Reflect.deleteProperty(tool, 'undo');
      tw.clear(axis);
      app.toggleExplode(false);
      blur();
      await settle();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나) 대조 — 이어서 할 일(나무 줄 ↓·분해 밀대 →)은 되풀이마다 한 걸음이되 저장소 쓰기·알림 칸 바뀜 0, 다시 그리기 요청은 keydown마다 하나 이하', async () => {
    const bad: string[] = [];
    inner.panel.setTab('tree');
    app.selectKey(null);
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]:not(.body-row)')!;
    expect(row).not.toBeNull();
    row.focus();
    const at = (): number => Number((document.activeElement as HTMLElement).dataset.i);
    const from = at();
    const a = await hold(row, { key: 'ArrowDown', code: 'ArrowDown' });
    common('나무 줄 ↓', a, bad, at() - from);
    if (at() <= from) bad.push('나무 줄 ↓: 옮기지 않음');
    if (!a.downs.every((e) => e.defaultPrevented)) bad.push('나무 줄 ↓: 막지 않은 keydown이 있음');
    blur();
    app.toggleExplode(true);
    await until('분해 막대가 열리지 않음', () => app.explodeOpen);
    await settle();
    const slider = root.querySelector<HTMLInputElement>('.explode-slider')!;
    expect(slider).not.toBeNull();
    slider.focus();
    const ex = count(app, 'setExplode');
    const b = await hold(slider, { key: 'ArrowRight', code: 'ArrowRight' });
    common('분해 밀대 →', b, bad, ex.n);
    if (ex.n !== REPEATS + 1) bad.push(`분해 밀대 →: 걸음 ${ex.n}번(누른 수 ${REPEATS + 1}만큼이어야)`);
    Reflect.deleteProperty(app, 'setExplode');
    app.toggleExplode(false);
    blur();
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(라) 글 칸에서 누르고 있는 글자·숫자·Backspace·화살표는 앱 단축키로 새지 않는다(나무 거르기 칸·단면 숫자 칸)', async () => {
    const bad: string[] = [];
    const v = app.viewer!;
    const did: string[] = [];
    const spy = (o: object, k: string): void => {
      (o as G)[k] = (): boolean => (did.push(k), true);
      stubbed.push([o, k]);
    };
    for (const k of ['hideSelection', 'isolateSelection', 'goHome', 'toggleGrid', 'pickFile']) spy(app, k);
    for (const k of ['handleKey', 'setView', 'fit']) spy(v, k);
    inner.panel.setTab('tree');
    await settle();
    const f = root.querySelector<HTMLInputElement>('.tree-filter')!;
    expect(f).not.toBeNull();
    for (const [key, code] of [
      ['h', 'KeyH'],
      ['Backspace', 'Backspace'],
      ['ArrowLeft', 'ArrowLeft'],
    ]) {
      f.focus();
      const h = await hold(f, { key, code });
      common(`거르기 칸 ${key}`, h, bad, did.length);
    }
    app.setSectionAxis('x');
    await settle();
    const num = root.querySelector<HTMLInputElement>('.section-num')!;
    expect(num).not.toBeNull();
    for (const [key, code] of [
      ['1', 'Digit1'],
      ['ArrowUp', 'ArrowUp'],
    ]) {
      num.focus();
      const h = await hold(num, { key, code });
      common(`단면 숫자 칸 ${key}`, h, bad, did.length);
    }
    for (const [o, k] of stubbed.splice(0)) Reflect.deleteProperty(o, k);
    if (did.length) bad.push(`글 칸 키가 단축키로 샘: ${[...new Set(did)].join(', ')} (${did.length}번)`);
    app.setSectionAxis(null);
    blur();
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
