// @vitest-environment jsdom
/**
 * 263차(재발 막기): 입력기(IME)·자판 배치 키 견딤 — 한국어 사용자가 먼저 겪는 키 쪽(리드가 적어 둔 기준).
 * (가) 라틴 밖 자판(한글 두벌식 ㄹ·러시아 а·일본어 かな は)이나 입력기가 가로챈 키('Process')로 누른 한 글자·수식 글쇠 단축키는 물리 키(code KeyF)가 같은
 *     라틴 자판의 키와 같은 일을 한다(라틴 자판 — AZERTY·Dvorak·독일어 — 은 적힌 글자 key가 먼저). 도움말 글자(3D 보기 aria-keyshortcuts·버튼 말풍선)와 듣는 키가 맞는다.
 * (나) 글 칸에서 입력기 조합 중(isComposing — Safari는 조합을 끝내는 Enter의 keydown이 isComposing false·keyCode 229) 누른 Enter·Esc·화살표가 앱 동작을 하지 않는다.
 * (다) 사람이 치는 숫자 칸에 전각 숫자·기호(１２.５·１２．５·－３·ｍｍ·전각 공백)를 넣으면 같은 값으로 읽거나 이미 있는 오류 글(조용히 NaN·0·빈 값으로 걸지 않음).
 * (라) input에 바로 반응하는 칸(나무 거르기)은 조합 중 깨지지 않고 compositionend 뒤 마지막 값으로 거른다.
 * - 감사 표(README 개발 절 263차 문단·.runtime 표와 같은 id K1~K16·R1·D1~D4): src 전체 .ts의 키 사건 자리(keydown·keyup)를 파일마다 세어 표와 같다 — 표 밖 새 자리면 실패.
 *   263차 고침 줄(keys.ts shortcutKey·composing과 부르는 자리, 거르기 칸 조합 늦춤)을 소스 글로 고정한다(ci-guard 12번 — 아래 파일의 그 줄을 바꾸면 이 시험도).
 * - 순수 함수: shortcutKey(216차 lockKeyOf와 같은 규칙)·composing·parseTypedLengths(전각).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — resize261·filetext262 꼴)에서
 *   키 사건(key·code·isComposing·keyCode)·compositionstart/compositionend·조합 중 input·전각 숫자 값을 보내 단언한다. 앱·뷰어 함수 가짜(기록만)와 칸의 validity 가짜는
 *   그 시험 끝에 거둔다. jsdom KeyboardEvent가 init의 keyCode를 받는지는 stderr 한 줄([r263]).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(257~262차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함·정한 시간(조합 중
 *   다시 그리지 않음을 늦춤 160 ms보다 긴 400 ms 동안 본다)뿐(횟수 고리 없음).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { VIEW_KEYS } from 'opencad-viewer3d/viewkeys';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { parseTypedLengths } from '../../src/app/explodetweak';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { composing, shortcutKey } from '../../src/app/keys';
import { lockKeyOf } from '../../src/app/keysnap';
import { closeMenu } from '../../src/app/menu';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(244차 status244·252차 listeners252와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const EBAR = 'src/app/explodebar.ts';
const ETOOL = 'src/app/explodetool.ts';
const KEYNAV = 'src/app/keynav.ts';
const KEYS = 'src/app/keys.ts';
const KSNAP = 'src/app/keysnap.ts';
const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
const PROPS = 'src/app/propsview.ts';
const RESIZE = 'src/app/resize.ts';
const SECT = 'src/app/sectionbar.ts';
const TREE = 'src/app/treeview.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 키 사건 자리(따옴표 사건 이름 — 다는 줄·떼는 줄·사건 꼴 견줌): 263차 표 K1~K16(리드 셈 keydown 20줄 — 다는 자리 15·떼는 줄 4·견줌 1, keyup 3줄) · 501차 밀도 칸 Enter(조합 중이면 걸지 않음) +1 · 548차 간섭 쌍 목록 ↑↓·Home·End(단추 위 — 글 칸이 아니라 조합이 없음) +1 · 575차 꺾는 자리 칸 Enter(밀도 칸과 같음 — 조합 중이면 걸지 않음) +1 · 587차 조립 차례의 「할 일」 칸 Enter(조합 중이면 걸지 않음)와 목록의 Ctrl·⌘+Z(글 칸 밖에서만) +2 */
const KEY_SITES: Record<string, Record<string, number>> = {
  keydown: { [APP]: 2, 'src/app/cutlist.ts': 1, 'src/app/findgroup.ts': 2, 'src/app/flatview.ts': 1, 'src/app/stepview.ts': 2, [DOM]: 1, [EBAR]: 1, [ETOOL]: 3, [KEYNAV]: 4, [KSNAP]: 1, [MENU]: 2, 'src/app/inspectview.ts': 2, 'src/app/moldview.ts': 1, 'src/app/moveview.ts': 2, [PANEL]: 1, 'src/app/holesview.ts': 1, 'src/app/hoseview.ts': 1, 'src/app/liftview.ts': 1, 'src/app/drainview.ts': 1, 'src/app/coatview.ts': 1, 'src/app/packview.ts': 1, 'src/app/pullview.ts': 1, 'src/app/madeview.ts': 1, 'src/app/panelview.ts': 1, [PROPS]: 1, [RESIZE]: 1, [SECT]: 1, 'src/app/stackview.ts': 1, [TREE]: 3 },
  keyup: { [APP]: 1, [ETOOL]: 2 },
};

/** 263차 고침 자리 셈(부르는 자리·정의) */
const COUNTS: [name: string, re: RegExp, want: Record<string, number>][] = [
  // 263차 리드 검토: keysnap.ts lockKeyOf도 shortcutKey 위에(라틴 밖 글자·Process·Unidentified만 물리 키 — 물리 키 대체는 keys.ts 하나)
  ['shortcutKey(', /\bshortcutKey\(/g, { [KEYS]: 1, [APP]: 2, [KSNAP]: 1, [TREE]: 1 }],
  // 501차: 밀도 칸 Enter(propsview — 단면 칸 꼴). 575차: 꺾는 자리 칸 Enter(cutlist — 같은 꼴)
  ['composing(', /\bcomposing\(/g, { 'src/app/cutlist.ts': 1, 'src/app/findgroup.ts': 1, 'src/app/flatview.ts': 1, 'src/app/inspectview.ts': 1, 'src/app/stepview.ts': 1, [KEYS]: 1, [EBAR]: 1, [PANEL]: 1, [PROPS]: 1, [SECT]: 1, [TREE]: 1 }],
  ["'compositionstart'·'compositionend'", /'composition(?:start|end|update)'/g, { [PANEL]: 2 }],
  ['isComposing·keyCode', /\b(?:isComposing|keyCode)\b/g, { [KEYS]: 4 }],
  ['물리 키 대체(code.slice)', /\.code\.slice\(3\)/g, { [KEYS]: 1 }],
];

/** 263차 고침 줄(표 F1~F7) */
const FIXES: [id: string, what: string, proof: [file: string, p: string | RegExp][]][] = [
  ['F0', 'keys.ts 도움 함수 — 라틴 밖 글자·Process·Unidentified만 물리 키(리드 검토 — 라틴 자판의 기호·악센트 글자는 적힌 대로), 조합 판정', [
    [KEYS, 'return (/^(?:Process|Unidentified)$/.test(e.key) || (/^\\p{L}$/u.test(e.key) && !/\\p{Script=Latin}/u.test(e.key))) && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key;'],
    [KEYS, 'return e.isComposing || e.keyCode === 229;'],
  ]],
  ['F8', 'keysnap.ts lockKeyOf — shortcutKey 위에(Dvorak ;(KeyZ)가 Z 잠금이던 것)', [[KSNAP, 'const c = shortcutKey(e).toLowerCase();']]],
  ['F1', '창 글쇠 — routeKey에 물리 키 글자, 바뀐 글자는 코어 보기 키에 그 글자로', [
    [APP, 'const action = routeKey({ key: shortcutKey(ev), '],
    [APP, /const key = shortcutKey\(ev\);\s*if \(action === 'viewer' && key !== ev\.key\) \{\s*v\?\.handleKey\(\{ key, code: ev\.code, target: ev\.target, shiftKey: ev\.shiftKey, repeat: ev\.repeat, preventDefault: \(\) => ev\.preventDefault\(\) \} as unknown as KeyboardEvent\);\s*return;\s*\}/],
  ]],
  ['F2', '분해 거리 칸 — 조합 중 Enter·Esc', [[EBAR, /this\.distInput\.addEventListener\('keydown', \(e\) => \{\s*(?:\/\/[^\n]*\s*)*if \(composing\(e\)\) return;\s*if \(e\.key === 'Enter'\) \{/]]],
  ['F3', '거르기 칸 — 조합 중 Esc', [[PANEL, /input\.addEventListener\('keydown', \(ev\) => \{\s*(?:\/\/[^\n]*\s*)*if \(composing\(ev\)\) return;\s*if \(ev\.key === 'Escape' && input\.value\) \{/]]],
  ['F4', '단면 위치 칸 — 조합 중 Enter', [[SECT, "if (e.key === 'Enter' && !composing(e)) {"]]],
  ['F5', 'Ctrl·⌘+F — 물리 키 글자', [[TREE, '|| !(ev.ctrlKey || ev.metaKey) || !/^f$/i.test(shortcutKey(ev))) return false;']]],
  ['F6', '거르기 칸 ↓ — 조합 중', [[TREE, /if \(ev\.key !== 'ArrowDown'\) return;\s*(?:\/\/[^\n]*\s*)*if \(composing\(ev\)\) return;/]]],
  ['F7', '거르기 칸 늦춤 — 조합 중에는 다시 그리지 않고 compositionend에서 한 번', [
    [PANEL, /this\.filterTimer = window\.setTimeout\(\(\) => \{\s*if \(typing\) return;/],
    [PANEL, "input.addEventListener('input', refilter);"],
    [PANEL, /input\.addEventListener\('compositionstart', \(\) => \(typing = true\)\);\s*input\.addEventListener\('compositionend', \(\) => \{\s*typing = false;\s*refilter\(\);\s*\}\);/],
  ]],
];

const has = (file: string, p: string | RegExp): boolean => (typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)));

describe('263차: 입력기·자판 키 감사 표', () => {
  it('키 사건 자리(keydown·keyup)가 파일마다 표와 같다(표 밖 새 자리면 그 자리를 (가)~(라)로 보고 표에)', () => {
    const got: Record<string, Record<string, number>> = {};
    for (const [f, t] of SRC)
      for (const [k, re] of [['keydown', /'keydown'/g], ['keyup', /'keyup'/g]] as const) {
        const n = t.match(re)?.length ?? 0;
        if (n) (got[k] ??= {})[f] = n;
      }
    expect(got).toEqual(KEY_SITES);
  });

  it('263차 고침 줄과 자리 셈(물리 키 대체·조합 판정은 keys.ts 도움 함수 둘 — 부르는 자리만, 조합 사건은 거르기 칸에만)', () => {
    const counts: string[] = [];
    for (const [name, re, want] of COUNTS) {
      const got: Record<string, number> = {};
      for (const [f, t] of SRC) {
        const n = t.match(re)?.length ?? 0;
        if (n) got[f] = n;
      }
      if (JSON.stringify(got) !== JSON.stringify(Object.fromEntries(Object.entries(want).sort()))) counts.push(`${name}: ${JSON.stringify(got)}`);
    }
    expect(counts).toEqual([]);
    expect(FIXES.flatMap(([id, what, proof]) => proof.filter(([file, p]) => !has(file, p)).map(([file, p]) => `${id} ${what} ${file} ${p}`))).toEqual([]);
  });
});

// ───────────────────────── 순수 함수 ─────────────────────────

/** 반각 ASCII(!~~) → 전각(U+FF01~FF5E) */
const wide = (s: string): string => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
/** 전각 공백 U+3000 */
const IDEO_SPACE = String.fromCharCode(0x3000);

describe('263차 순수: shortcutKey·composing·거리 칸 읽기', () => {
  it('shortcutKey — 라틴 a~z는 적힌 대로(대소문자 그대로), 라틴 밖 글자·Process는 물리 키(KeyA~KeyZ) 소문자, 숫자·기호·이름 키는 그대로(Digit 대체 없음) — 216차 lockKeyOf와 같은 규칙', () => {
    const s = (key: string, code: string): string => shortcutKey({ key, code });
    expect([s('h', 'KeyH'), s('H', 'KeyH'), s('ㅗ', 'KeyH'), s('р', 'KeyH'), s('く', 'KeyH'), s('Process', 'KeyF'), s('Unidentified', 'KeyI'), s('ㄹ', '')]).toEqual(['h', 'H', 'h', 'h', 'h', 'f', 'i', 'ㄹ']);
    // 라틴 자판은 적힌 글자: AZERTY a(KeyQ 자리)·q(KeyA 자리), Dvorak d(KeyH 자리), 독일어 z(KeyY 자리)·y(KeyZ 자리)
    expect([s('a', 'KeyQ'), s('q', 'KeyA'), s('d', 'KeyH'), s('z', 'KeyY'), s('y', 'KeyZ')]).toEqual(['a', 'q', 'd', 'z', 'y']);
    // 이름 키·숫자·기호(프랑스 자판 &·é, かな 숫자 줄 ぬ)는 그대로
    expect([s('Escape', 'Escape'), s('F7', 'F7'), s('1', 'Digit1'), s('&', 'Digit1'), s('é', 'Digit2'), s('ぬ', 'Digit1'), s('ArrowDown', 'ArrowDown'), s(' ', 'Space')]).toEqual(['Escape', 'F7', '1', '&', 'é', 'ぬ', 'ArrowDown', ' ']);
    const pairs: [string, string][] = [['x', 'KeyX'], ['X', 'KeyX'], ['ㅌ', 'KeyX'], ['ㅛ', 'KeyY'], ['ㅋ', 'KeyZ'], ['ㅣ', 'KeyL'], ['Process', 'KeyL'], ['z', 'KeyY'], ['y', 'KeyZ'], ['q', 'KeyX'], ['ㅂ', 'KeyQ'], ['Escape', 'Escape'], ['1', 'Digit1'], ['ч', 'KeyX']];
    for (const [key, code] of pairs) {
      const c = s(key, code).toLowerCase();
      expect(lockKeyOf({ key, code }), `${key} ${code}`).toBe(c === 'x' || c === 'y' || c === 'z' || c === 'l' ? c : null);
    }
  });

  it('리드 검토: 라틴 자판의 기호·악센트 글자·죽은 키는 물리 키로 읽지 않는다 — AZERTY ?(Shift+KeyM), Dvorak \'(KeyQ)·,(KeyW)·.(KeyE)·;(KeyZ)는 적힌 대로, 방향 잠금도 Dvorak ;가 Z가 아님', () => {
    const s = (key: string, code: string): string => shortcutKey({ key, code });
    expect([s('?', 'KeyM'), s("'", 'KeyQ'), s(',', 'KeyW'), s('.', 'KeyE'), s(';', 'KeyZ'), s('é', 'KeyE'), s('ñ', 'KeyN'), s('Dead', 'KeyE')]).toEqual(['?', "'", ',', '.', ';', 'é', 'ñ', 'Dead']);
    // 라틴 밖 글자(한글·키릴·그리스·かな)·Process는 그대로 물리 키
    expect([s('ㄹ', 'KeyF'), s('а', 'KeyF'), s('φ', 'KeyF'), s('は', 'KeyF'), s('Process', 'KeyF')]).toEqual(['f', 'f', 'f', 'f', 'f']);
    expect([lockKeyOf({ key: ';', code: 'KeyZ' }), lockKeyOf({ key: ',', code: 'KeyX' }), lockKeyOf({ key: 'ㅋ', code: 'KeyZ' })]).toEqual([null, null, 'z']);
  });

  it('composing — isComposing, 또는 Safari의 조합을 끝내는 keydown(isComposing false·keyCode 229)', () => {
    const c = (isComposing: boolean, keyCode: number): boolean => composing({ isComposing, keyCode });
    expect([c(true, 13), c(false, 229), c(true, 229), c(false, 13), c(false, 0)]).toEqual([true, true, true, false, false]);
  });

  it('(다) 분해 거리 칸 읽기(parseTypedLengths): 전각 숫자·기호·단위는 null(이미 있는 「거리를 읽지 못했습니다」 길), 전각 공백은 반각 공백과 같은 값', () => {
    const o = { comma: false, factor: 1, sceneMm: 1 };
    expect([
      parseTypedLengths(`${wide('12')}.${wide('5')}`, o),
      parseTypedLengths(wide('12.5'), o),
      parseTypedLengths(wide('-3'), o),
      parseTypedLengths(`12${wide('mm')}`, o),
      parseTypedLengths(`${IDEO_SPACE}12.5${IDEO_SPACE}`, o),
      parseTypedLengths(`1;${IDEO_SPACE}2;${IDEO_SPACE}3`, o),
    ]).toEqual([null, null, null, null, [12.5], [1, 2, 3]]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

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
  panel: { setTab(t: string): void };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** jsdom KeyboardEvent가 init의 keyCode를 받는지(받으면 'init', 아니면 Object.defineProperty로) */
let keyCodeWay = '';
/** 키 사건 하나(창까지 오르고 막을 수 있게) */
function kev(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  if (init.keyCode !== undefined) {
    if (e.keyCode === init.keyCode) keyCodeWay ||= 'init';
    else {
      Object.defineProperty(e, 'keyCode', { value: init.keyCode });
      keyCodeWay ||= 'defineProperty';
    }
  }
  return e;
}

/** 라틴 밖 자판 꼴(물리 키 F·H·I·O 자리의 적힌 글자 — 두벌식·ЙЦУКЕН·JIS かな), 입력기가 가로챈 키는 Process·keyCode 229 */
const LAYOUTS: Record<string, Record<'F' | 'H' | 'I' | 'O', string>> = {
  한글: { F: 'ㄹ', H: 'ㅗ', I: 'ㅑ', O: 'ㅐ' },
  러시아: { F: 'а', H: 'р', I: 'ш', O: 'щ' },
  かな: { F: 'は', H: 'く', I: 'に', O: 'ら' },
  입력기: { F: 'Process', H: 'Process', I: 'Process', O: 'Process' },
};

describe('263차 실제 앱: 라틴 밖 자판·입력기 조합·전각 숫자에도 단축키·글 칸·숫자 칸이 바르게 듣는다', () => {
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
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(257~262차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    process.stderr.write(`[r263] jsdom KeyboardEvent init keyCode: ${keyCodeWay || '안 씀'}\n`);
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
      { timeout: LIMIT_MS, interval: 10 },
    );
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  const filter = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.tree-filter')!;
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();

  /** 앱·코어가 받은 일 — 앱 함수(숨기기·격리·열기)와 코어 뷰어(전체 보기·표준 뷰)는 기록만 하고 상태를 바꾸지 않는다(거두는 함수를 돌려준다) */
  const did: string[] = [];
  function record(): () => void {
    const a = app as unknown as G;
    const names = ['hideSelection', 'isolateSelection', 'pickFile'];
    for (const m of names) a[m] = () => (did.push(m), true);
    const v = app.viewer as unknown as G;
    v.fit = () => void did.push('fit');
    v.setView = (n: string) => void did.push(`view:${n}`);
    return () => {
      for (const m of names) Reflect.deleteProperty(a, m);
      Reflect.deleteProperty(v, 'fit');
      Reflect.deleteProperty(v, 'setView');
    };
  }
  /** 그 칸에서 키를 누른 결과(받은 일·기본 동작을 막았는지) */
  const press = (t: Element, init: KeyboardEventInit): { did: string[]; prevented: boolean } => {
    did.length = 0;
    const e = kev(init);
    t.dispatchEvent(e);
    return { did: [...did], prevented: e.defaultPrevented };
  };

  it('(가) 라틴 밖 자판(한글·러시아·かな)·입력기(Process)의 F·H·I와 Ctrl·⌘+O는 문서·3D 보기·도구 막대 버튼·나무 줄 어디서나 물리 키가 같은 라틴 키와 같은 일 — 도움말 글자와 듣는 키가 맞고, Ctrl+а(KeyF)도 거르기 칸으로', async () => {
    inner.panel.setTab('tree');
    await settle();
    blur();
    const canvas = app.viewer!.canvas;
    // 3D 보기 도움말(aria-keyshortcuts)의 한 글자 키 — X·Y·Z·L(측정 방향 잠금 — 216차 lockKeyOf, 위 순수 시험)을 뺀 것이 앱·코어 단축키 F·H·I
    const letters = (canvas.getAttribute('aria-keyshortcuts') ?? '').split(' ').filter((k): k is 'F' | 'H' | 'I' => /^[A-Z]$/.test(k) && !'XYZL'.includes(k));
    expect([...letters].sort()).toEqual(['F', 'H', 'I']);
    const targets: [string, HTMLElement][] = [
      ['문서', document.body],
      ['3D 보기', canvas],
      ['도구 막대', root.querySelector<HTMLElement>('.toolbar [data-tool=fit]')!],
      ['나무 줄', root.querySelector<HTMLElement>('.tree-row[data-key]')!],
    ];
    expect(targets.map(([, t]) => !!t)).toEqual([true, true, true, true]);
    const undo = record();
    const off: string[] = [];
    let latin: string[][] = [];
    try {
      for (const [where, t] of targets)
        for (const [name, map] of Object.entries(LAYOUTS)) {
          const ime = name === '입력기' ? { keyCode: 229 } : {};
          for (const L of letters) {
            const want = press(t, { key: L.toLowerCase(), code: `Key${L}` });
            const got = press(t, { key: map[L], code: `Key${L}`, ...ime });
            if (JSON.stringify(got) !== JSON.stringify(want)) off.push(`${where} ${name} ${L}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
          }
          const mod = where === '3D 보기' ? { metaKey: true } : { ctrlKey: true };
          const want = press(t, { key: 'o', code: 'KeyO', ...mod });
          const got = press(t, { key: map.O, code: 'KeyO', ...mod, ...ime });
          if (JSON.stringify(got) !== JSON.stringify(want)) off.push(`${where} ${name} O+수식: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
        }
      // 라틴 쪽이 헛돌지 않음: 숨기기·격리(Shift도)·전체 보기·열기를 실제로 받는다
      latin = [press(document.body, { key: 'h', code: 'KeyH' }).did, press(document.body, { key: 'I', code: 'KeyI', shiftKey: true }).did, press(canvas, { key: 'f', code: 'KeyF' }).did, press(document.body, { key: 'o', code: 'KeyO', ctrlKey: true }).did];
    } finally {
      undo();
    }
    expect(off).toEqual([]);
    expect(latin).toEqual([['hideSelection'], ['isolateSelection'], ['fit'], ['pickFile']]);
    // Ctrl·⌘+F(거르기 칸 — 말풍선 「Ctrl·⌘+F로 이 칸에 옵니다」): 라틴 f와 같게 러시아 а·한글 ㄹ·Process(KeyF)도
    const f = filter();
    const find = (init: KeyboardEventInit): boolean => {
      blur();
      document.body.dispatchEvent(kev(init));
      return document.activeElement === f;
    };
    expect([find({ key: 'f', code: 'KeyF', ctrlKey: true }), find({ key: 'а', code: 'KeyF', ctrlKey: true }), find({ key: 'ㄹ', code: 'KeyF', metaKey: true }), find({ key: 'Process', code: 'KeyF', ctrlKey: true, keyCode: 229 })]).toEqual([true, true, true, true]);
    blur();
  }, 20_000);

  it('(가) 라틴 자판은 적힌 글자 먼저 — Dvorak d(KeyH 자리)는 숨기기가 아니고 h(KeyJ 자리)는 숨기기, AZERTY &(Digit1)·é(Digit2)는 표준 뷰가 아니고 1은 표준 뷰, かな 숫자 줄 ぬ(Digit1)는 그대로(둠 — 코어 몫)', () => {
    blur();
    const undo = record();
    const b = document.body;
    let got: string[][] = [];
    try {
      got = [b, b, b, b, b, b].map((t, i) => press(t, [{ key: 'd', code: 'KeyH' }, { key: 'h', code: 'KeyJ' }, { key: '&', code: 'Digit1' }, { key: 'é', code: 'Digit2' }, { key: '1', code: 'Digit1' }, { key: 'ぬ', code: 'Digit1' }][i]!).did);
    } finally {
      undo();
    }
    expect(got).toEqual([[], ['hideSelection'], [], [], [`view:${VIEW_KEYS['1']}`], []]);
  });

  it('(가) 리드 검토: 라틴 자판의 기호 키는 코어에 적힌 글자 그대로 — AZERTY ?(Shift+KeyM)·Dvorak ,(KeyW)·.(KeyE)는 m·w·e로 바뀌지 않고(이 앱에 ? 단축키는 없어 하는 일 없음 — 지금 그대로), 한글 ㄹ·키릴 а·Process(KeyF)는 그대로 F 전체 보기', () => {
    blur();
    const v = app.viewer!;
    const own = v as unknown as G;
    const hk = v.handleKey.bind(v);
    const seen: string[] = [];
    own.handleKey = (e: KeyboardEvent): boolean => {
      seen.push(e.key);
      return hk(e);
    };
    const undo = record();
    let got: [string[], string[]][] = [];
    try {
      const keys: KeyboardEventInit[] = [{ key: '?', code: 'KeyM', shiftKey: true }, { key: ',', code: 'KeyW' }, { key: '.', code: 'KeyE' }, { key: 'ㄹ', code: 'KeyF' }, { key: 'а', code: 'KeyF' }, { key: 'Process', code: 'KeyF', keyCode: 229 }];
      got = keys.map((init): [string[], string[]] => {
        seen.length = 0;
        const r = press(document.body, init);
        return [r.did, [...seen]];
      });
    } finally {
      undo();
      Reflect.deleteProperty(own, 'handleKey');
    }
    expect(got).toEqual([[[], ['?']], [[], [',']], [[], ['.']], [['fit'], ['f']], [['fit'], ['f']], [['fit'], ['f']]]);
  });

  it('(나) 나무 거르기 칸: 조합 중 Esc(isComposing·Safari keyCode 229)는 쓴 글을 지우지 않고, 조합 중 ↓는 칸에 남고, 조합 중 글자 키는 창 단축키가 아니다 — 조합 밖 Esc는 지운다', async () => {
    inner.panel.setTab('tree');
    await settle();
    const f = filter();
    f.focus();
    f.value = '보';
    const undo = record();
    let got: unknown[] = [];
    try {
      f.dispatchEvent(kev({ key: 'Escape', code: 'Escape', isComposing: true }));
      const a = [f.value, filter() === f];
      f.dispatchEvent(kev({ key: 'Escape', code: 'Escape', keyCode: 229 }));
      const b = [f.value, filter() === f];
      f.dispatchEvent(kev({ key: 'ArrowDown', code: 'ArrowDown', isComposing: true }));
      const c = document.activeElement === f;
      got = [a, b, c, press(f, { key: 'ㅗ', code: 'KeyH', isComposing: true }).did, press(f, { key: 'Process', code: 'KeyH', keyCode: 229 }).did];
    } finally {
      undo();
    }
    expect(got).toEqual([['보', true], ['보', true], true, [], []]);
    f.dispatchEvent(kev({ key: 'Escape', code: 'Escape' }));
    await settle();
    expect([filter().value, app.doc!.treeFilter]).toEqual(['', '']);
    blur();
  }, 20_000);

  it('(라) 나무 거르기 칸: 조합 중 input에는 늦춤이 지나도 칸을 다시 그리지 않고(같은 칸·거르기 그대로), compositionend 뒤 마지막 값으로 한 번 거른다 — 조합 밖 input은 그대로 거른다', async () => {
    inner.panel.setTab('tree');
    await settle();
    const f0 = filter();
    f0.focus();
    const type = (el: HTMLInputElement, v: string, comp: boolean): void => {
      el.value = v;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: comp, data: v.slice(-1), inputType: comp ? 'insertCompositionText' : 'insertText' }));
    };
    f0.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    type(f0, 'ㅂ', true);
    type(f0, '보', true);
    // 늦춤(160 ms)보다 길게 기다려도 조합 중인 칸은 그대로
    await sleep(400);
    const during = [filter() === f0, app.doc!.treeFilter, document.activeElement === f0, f0.value];
    type(f0, '볼', true);
    f0.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '볼' }));
    await until('거르기가 아직 마지막 조합 글이 아님', () => app.doc!.treeFilter === '볼');
    await settle();
    const f1 = filter();
    const after = [f1 !== f0, f1.value, document.activeElement === f1];
    // 조합 밖(라틴) 글은 지금처럼 늦춤 뒤 거른다
    type(f1, '볼a', false);
    await until('조합 밖 글을 아직 거르지 않음', () => app.doc!.treeFilter === '볼a');
    await settle();
    expect([during, after, filter().value]).toEqual([[true, '', true, '보'], [true, '볼', true], '볼a']);
    filter().dispatchEvent(kev({ key: 'Escape', code: 'Escape' }));
    await settle();
    expect(app.doc!.treeFilter).toBe('');
    blur();
  }, 20_000);

  it('(나)(다) 분해 거리 칸: 조합 중 Enter(isComposing·keyCode 229)·Esc는 걸거나 칸을 떠나지 않고, 전각 숫자는 걸지 않고 이미 있는 「거리를 읽지 못했습니다」 경고·칸 오류 표시', async () => {
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    app.selectKey(key);
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    const log: [string, boolean][] = [];
    const typed = tool.typed.bind(tool);
    (tool as unknown as { typed: (s: string) => boolean }).typed = (s: string): boolean => {
      const r = typed(s);
      log.push([s, r]);
      return r;
    };
    const inp = root.querySelector<HTMLInputElement>('.explode-num')!;
    try {
      expect(tool.enterDistance()).toBe(true);
      expect(document.activeElement).toBe(inp);
      inp.value = '1; 2; 3';
      inp.dispatchEvent(kev({ key: 'Enter', code: 'Enter', isComposing: true }));
      inp.dispatchEvent(kev({ key: 'Enter', code: 'Enter', keyCode: 229 }));
      inp.dispatchEvent(kev({ key: 'Escape', code: 'Escape', isComposing: true }));
      const composed = [[...log], inp.value, document.activeElement === inp];
      toasts().replaceChildren();
      const W = `${wide('1')}; ${wide('2')}; ${wide('-3')}`;
      inp.value = W;
      inp.dispatchEvent(kev({ key: 'Enter', code: 'Enter' }));
      const said = toastTexts();
      expect([composed, log, said.length, said.every((s) => s.includes('거리를 읽지 못했습니다')), inp.getAttribute('aria-invalid'), inp.value]).toEqual([[[], '1; 2; 3', true], [[W, false]], 1, true, 'true', W]);
    } finally {
      Reflect.deleteProperty(tool, 'typed');
      inp.dispatchEvent(kev({ key: 'Escape', code: 'Escape' }));
      app.toggleExplode(false);
      await settle();
    }
    blur();
  }, 20_000);

  it('(나)(다) 단면 위치 칸: 조합 중 Enter(isComposing·keyCode 229)는 걸지 않고, 전각 숫자는 브라우저 값 정리로 빈 값 → 이미 있는 「단면 위치를 읽지 못했습니다」 경고·단면 그대로, 조합 밖 Enter는 건다', async () => {
    app.setSectionAxis('x');
    await until('단면 막대가 아직 없음', () => !!root.querySelector('.section-num') && root.querySelector<HTMLElement>('.section-bar')?.hidden === false);
    await settle();
    const v = app.viewer!;
    const own = v as unknown as G;
    const set = v.setSectionPosition.bind(v) as (...a: unknown[]) => unknown;
    const pos: unknown[] = [];
    own.setSectionPosition = (...a: unknown[]): unknown => {
      pos.push(a[0]);
      return set(...a);
    };
    const num = root.querySelector<HTMLInputElement>('.section-num')!;
    try {
      num.focus();
      num.value = '12';
      num.dispatchEvent(kev({ key: 'Enter', code: 'Enter', isComposing: true }));
      num.dispatchEvent(kev({ key: 'Enter', code: 'Enter', keyCode: 229 }));
      const composed = [...pos];
      toasts().replaceChildren();
      num.value = `${wide('12')}.${wide('5')}`;
      const sanitized = num.value;
      num.dispatchEvent(new Event('change', { bubbles: true }));
      const said = toastTexts().filter((s) => s.includes('단면 위치를 읽지 못했습니다')).length;
      const kept = pos.length;
      num.value = '12';
      num.dispatchEvent(kev({ key: 'Enter', code: 'Enter' }));
      expect([composed, sanitized, said, kept, pos.length]).toEqual([[], '', 1, 0, 1]);
    } finally {
      Reflect.deleteProperty(own, 'setSectionPosition');
      num.blur();
      app.setSectionAxis(null);
      await settle();
    }
  }, 20_000);

  it('(다) 밀도 직접 입력 칸: 전각 숫자는 브라우저가 읽지 못한 글(badInput — 빈 값)이라 이미 있는 「밀도를 바꾸지 않았습니다」 경고, 밀도 그대로', async () => {
    inner.panel.setTab('props');
    await settle();
    const inp = body().querySelector<HTMLInputElement>('input.dlg-input')!;
    expect(inp).not.toBeNull();
    const before = app.doc!.density;
    toasts().replaceChildren();
    inp.value = wide('12.5');
    const sanitized = inp.value;
    // jsdom은 badInput을 세우지 않는다 — 브라우저처럼 그 칸만(끝나면 거둠)
    Object.defineProperty(inp, 'validity', { configurable: true, value: { badInput: true } });
    try {
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      Reflect.deleteProperty(inp, 'validity');
    }
    expect([sanitized, app.doc!.density === before, toastTexts().filter((s) => s.includes('밀도를 바꾸지 않았습니다')).length]).toEqual(['', true, 1]);
    inner.panel.setTab('tree');
    await settle();
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
