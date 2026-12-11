// @vitest-environment jsdom
/**
 * 308차(재발 막기): 단축키 도움말과 실제 동작 일치 감사 — 도움말(「키보드로 3D 보기 다루기」 표)·메뉴 키 글(kbd)·말풍선(title)·aria-keyshortcuts·README 사용법에
 * 적힌 키를 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — keyrepeat270 꼴)에서
 * 줄마다 보내(KeyboardEvent key·code·ctrlKey/metaKey — Windows 흉내 Ctrl, macOS 흉내 ⌘) 그 일이 일어나는지(부른 수·상태)를 본다.
 * (가) 적힌 키가 아무 일도 하지 않거나 다른 일을 하면 실패 — 308차 고침: README 사용법 「Home·End는 홈 뷰 글쇠로」(End는 받지 않음)·「Ctrl/⌘+O·Z·Y」(⌘+Y는 받지 않음)
 * (나) 실제로 일을 하는 키(src/app 키 처리 자리의 키 이름 — 소스 글)가 표(HANDLED — 적힌 곳)에 다 있다. 지우는 키(Delete·Backspace·Insert)를 말없이 더하면 실패
 * (다) Ctrl·⌘ 표기 = 받는 꾸밈 키(앱은 운영 체제를 가르지 않는다 — 둘 다 보내 본다, Ctrl+Y만 Ctrl 하나)
 * (라) 자판 배치: 라틴 자판은 적힌 글자(key — 독일어 QWERTZ·프랑스어 AZERTY의 Z·Y), 라틴 밖 글자(한글 두벌식·키릴)는 물리 키(code — 263차 shortcutKey)
 * (마) 다섯 언어 키 이름: 독일어 Shift·Umschalt, Ctrl(번역하지 않는 키 글)·Strg 섞임은 사용자 결정 거리 — 지금 목록을 고정(새 섞임이면 실패)
 *      → 496차 풀림(Microsoft 독일어 바로 가기 표 STRG·UMSCHALT·EINGABE — SKP 481 꼴): 풀이 글은 Umschalt·Strg 한 갈래, 칩은 display.ts chipText
 * (바) 키 동작은 바꾸지 않았다 — 분해 막대가 열리고 고른 것이 있으면 3D 보기 Enter가 거리 칸(README 445)이라 가상 커서 Enter(도움말 「찍기·고르기」)가 되지 않는 겹침은
 *      사용자 결정 거리로 지금 동작을 고정했다 → 492차 풀림(WAI-ARIA APG 초점 자리): 가상 커서를 켠 3D 보기 Enter는 커서 자리 고르기, 꺼져 있으면 거리 칸 그대로
 * - 키 글이 적힌 곳(src/app 줄머리 주석 밖 — 한글 화면 글 가운데 키 이름이 든 것, 메뉴 키 글 hint, aria-keyshortcuts 값, 도움말 표 줄)이 표(WRITTEN)와 같다 — 새 자리면 표와 대조에 더한다
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VIEW_KEYS } from 'opencad-viewer3d/viewkeys';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(keyrepeat270·ime263과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const APP_SRC: [file: string, code: string][] = readdirSync(join(ROOT, 'src/app'))
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => [f, codeOf(read(`src/app/${f}`))]);

// ───────────────────────── 키 글이 적힌 곳(소스 글) ─────────────────────────

const MEASURE_TIP = '두 점 거리·dx·dy·dz 재기 — 축·모서리와 나란한 방향에 붙고 Shift·화살표로 방향 잠금 (Esc = 지우기)';
const LOCK_HINT = 'Shift·화살표로 방향 잠금';
const TAB_HINT = '두 점 측정에서 가상 커서가 꺼져 있고 마우스 자리에 스냅 후보가 둘 이상이면 Tab · Shift+Tab으로 후보를 돌리고, 누르면 보이는 후보를 찍습니다(Esc는 돌리기를 풀고 첫 후보로).';
const PICK_TIP = '고르기 단위: 부품 · 바디(한 부품 안의 입체 하나) · 면·모서리(종류·넓이·지름·길이 — Alt/⌥ + 누르기로도), 여러 개 고르기(Ctrl·⌘·Shift + 누르기로도)';
const PROPS_TIP = '부품을 고르면(3D에서 누르거나 모델 트리에서) 그 부품의 속성을 보입니다. Ctrl·⌘·Shift를 누른 채 누르거나 "여러 개 고르기"를 켜면 여러 개를 고릅니다.';
const REDO_TIP = '되돌린 손질 한 단계 다시 하기 (Ctrl·⌘+Shift+Z·Ctrl+Y)';

/**
 * 파일 → 키 글(한글 화면 글은 원문, 값은 aria-keyshortcuts·메뉴 키 글). 줄마다 아래 실제 앱 시험(또는 적은 시험)이 그 키를 보낸다:
 * 열기 Ctrl·⌘+O · 전체 보기 F · 표준 뷰 1~7 · 홈 뷰 Home · 격자 F7 · 숨기기 H · 이것만 보기·격리 풀기 I · 손질 Ctrl·⌘+Z / Ctrl·⌘+Shift+Z·Ctrl+Y ·
 * 거르기 칸 Ctrl·⌘+F · 측정 Esc · 방향 잠금 화살표·X·Y·Z·L · 도움말 표 여덟 줄 · 설정(H·I·F·1~7) · 거리 칸 Enter · 나무 줄 누르기 꾸밈 키 · 패널 손잡이 화살표.
 * Alt/⌥ + 누르기(면 고르기·스냅 잠시 풀기)는 누르기 꾸밈 키라 키 보내기 밖(picking·explodedrag 시험)
 */
const WRITTEN: Record<string, string[]> = {
  'app.ts': ['3D 보기 밖에서도 한 글자 단축키(H·I·F·1~7)', 'Control+O Meta+O', 'I', 'STEP 파일 열기 (Ctrl·⌘+O)', '격리 풀기 (I)', '끌기 회전 · 오른쪽 끌기 이동 · 휠 확대 · F 전체 보기 · 1~7 표준 뷰 · F7 격자'],
  'ctxmenu.ts': ['F', 'H', 'I'],
  'explodebar.ts': [
    'Control+Shift+Z Meta+Shift+Z Control+Y',
    'Control+Z Meta+Z',
    '스냅 켬: 끄는 부품이 다른 부품 면에 닿거나 같은 높이가 되는 자리에 붙습니다 — 눌러서 끄기(마우스는 끄는 동안 Alt/⌥를 누르고 있으면 잠시 풉니다)',
    '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(가로; 세로 두 수도 됩니다)',
    '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(음수는 반대쪽)',
    '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(ΔX; ΔY; ΔZ 세 수도 됩니다)',
    '옮길 거리 — ΔX; ΔY; ΔZ 세 수를 쳐 넣고 Enter를 누르면 고른 것을 그만큼 옮깁니다',
    '옮길 거리 — 가로; 세로 두 수를 쳐 넣고 Enter를 누르면 고른 것을 그만큼 옮깁니다',
    '옮길 거리 — 수를 쳐 넣고 Enter를 누르면 고른 것을 지금 분해 방향으로 그만큼 옮깁니다(음수는 반대쪽)',
  ],
  // 474차: 분해 막대 말풍선 원문 둘은 explodetool.ts 상수(UNDO_TIP·REDO_TIP — explodebar.ts title이 가져다 씀), 메뉴 키 글은 그 원문 끝 괄호의 화면 언어 꼴(tipKeys — 원문 글 0)
  'explodetool.ts': ['Alt/⌥로 풀기', 'Control+Shift+Z Meta+Shift+Z Control+Y', 'Control+Z Meta+Z', 'Enter', REDO_TIP, '손질 한 단계 되돌리기 (Ctrl·⌘+Z)'],
  'keysnap.ts': [
    '3D 보기를 Tab으로 고른 뒤 화살표를 누르면 가상 커서가 켜집니다. 마우스처럼 측정 점에 스냅하고 면·모서리를 고르며, 바뀔 때마다 화면 읽기 프로그램에 알립니다.',
    'Shift+F10',
    'X · Y · Z · L',
    '두 점 측정에서 가상 커서가 꺼져 있고 마우스가 3D 보기 위에 있으면 화살표는 방향 잠금입니다(→ X축 · ← Y축 · ↑ Z축 · ↓ 지금 방향).',
    TAB_HINT,
  ],
  'measure.ts': [
    '개체 측정: 두 번째 면·모서리·꼭짓점을 누르십시오 · Esc 지우기',
    '측정: 끝점을 누르십시오 · Esc 취소',
    '측정: 다시 누르면 새로 잽니다 · Esc 지우기',
    '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기',
  ],
  'propsview.ts': [PROPS_TIP],
  'resize.ts': ['패널 높이 바꾸기(끌기·위아래 화살표, 두 번 누르면 기본)', '패널 폭 바꾸기(끌기·좌우 화살표, 두 번 누르면 기본)'],
  'snap.ts': [LOCK_HINT, 'X·Y·Z로 축 방향, L로 지금 방향 잠금', 'X·Y·Z로 축 잠금', '화살표로 축 잠금'],
  'toolbar.ts': ['Alt', 'F', 'F7', 'Home', MEASURE_TIP, PICK_TIP, '바닥 격자 (F7)', '전체 보기 (F)'],
  'treeview.ts': ['Control+F Meta+F', 'Ctrl·⌘+F로 이 칸에 옵니다 — 칸에서 한 번 더 누르면 브라우저 찾기(화면 밖 나무 줄은 브라우저 찾기에 걸리지 않습니다)'],
};

/** 한글 화면 글 가운데 키 이름이 든 것(키 이름·괄호 한 글자 키·잠금 글자) */
const KEY_RE = /Esc|Enter|Shift|Ctrl|⌘|Alt|Tab|Space|화살표|F7|F10|Home|1~7|X·Y·Z로|\((?:[A-Z]|F\d+)\)$/;

function writtenSites(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [f, code] of APP_SRC) {
    const got = new Set<string>();
    for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (/[가-힣]/.test(m[1]!) && KEY_RE.test(m[1]!)) got.add(m[1]!);
    for (const re of [/\bhint: '([^']+)'/g, /'aria-keyshortcuts': '([^']+)'/g, /setAttribute\('aria-keyshortcuts', '([^']+)'\)/g, /markKeys\([^,]+, '([^']+)'/g, /\bkeys: '([^']+)'/g, /rows\.push\(\['([^'$]+)'/g])
      for (const m of code.matchAll(re)) got.add(m[1]!);
    if (got.size) out[f] = [...got].sort();
  }
  return out;
}

/** 실제로 일을 하는 키(키 처리 자리의 키 이름)와 그 키가 적힌 곳 — (나) */
const HANDLED: Record<string, string> = {
  Enter: '도움말 표 찍기·고르기 · 분해 거리 칸 말풍선 · 작업 메뉴 「거리로 옮기기…」 · README(나무 줄·메뉴·445)',
  Escape: '측정 띠 안내·측정 말풍선 · 도움말 표 · README 145·155',
  Tab: '도움말 표·안내 줄 · README 169~172',
  Shift: '측정 말풍선 · 잠금 안내 · 도움말 표 Shift+ · 고르기 말풍선',
  Alt: '고르기 메뉴 키 글·말풍선 · 분해 스냅 말풍선 · 끄는 글 「Alt/⌥로 풀기」',
  ArrowLeft: '도움말 표 · 잠금 안내 · 패널 손잡이 이름 · README',
  ArrowRight: '도움말 표 · 잠금 안내 · 패널 손잡이 이름 · README',
  ArrowUp: '도움말 표 · 잠금 안내 · 패널 손잡이 이름 · README',
  ArrowDown: '도움말 표 · 잠금 안내 · 패널 손잡이 이름 · README',
  Home: '표준 뷰 메뉴 키 글·값 · README 153·170',
  End: 'README 171·176·865(메뉴·탭·나무 줄 — 위젯 표준)',
  PageUp: 'README 178(탭 본문 굴림 — 앱은 받지 않고 본문 몫)',
  PageDown: 'README 178(탭 본문 굴림 — 앱은 받지 않고 본문 몫)',
  F7: '격자 말풍선·값 · 시작 화면 · README 155',
  F10: '도움말 표 Shift+F10 · README 180·186',
  ContextMenu: '3D 보기 값 · README 180·186(메뉴 글쇠)',
  Space: 'README 170·171·866(단추·메뉴·나무 줄)',
  o: '열기 말풍선·값(Ctrl·⌘+O)',
  z: '분해 막대 말풍선·값·작업 메뉴(Ctrl·⌘+Z) · 도움말 X·Y·Z·L',
  y: '분해 막대 말풍선·값·작업 메뉴(Ctrl+Y) · 도움말 X·Y·Z·L',
  h: '작업 메뉴 키 글 · 설정 이름',
  i: '작업 메뉴 키 글 · 격리 띠 말풍선·값 · 설정 이름',
  x: '도움말 X·Y·Z·L · 잠금 안내',
  l: '도움말 X·Y·Z·L · 잠금 안내',
  f: '거르기 칸 말풍선·값(Ctrl·⌘+F)',
  '0-9.,+-−<': 'README 444(끄는 동안 숫자·부호·소수점 글쇠는 거리 칸)',
};

function handledKeys(): string[] {
  const got = new Set<string>();
  for (const [, code] of APP_SRC) {
    for (const m of code.matchAll(/'(Enter|Escape|Esc|Tab|Home|End|PageUp|PageDown|Arrow(?:Left|Right|Up|Down)|F\d{1,2}|ContextMenu|Delete|Backspace|Insert|Shift|Alt|Control|Meta|Process|Unidentified)'/g)) got.add(m[1]!);
    for (const m of code.matchAll(/(?:\bkey|\bk|\bc) [!=]== '([^'])'/g)) got.add(m[1] === ' ' ? 'Space' : m[1]!.toLowerCase());
    if (code.includes('!/^f$/i.test(shortcutKey(ev))')) got.add('f');
    if (code.includes('const TYPE_START = /^[0-9.,+\\-−<]$/;')) got.add('0-9.,+-−<');
  }
  return [...got].sort();
}

describe('308차: 키 글이 적힌 곳·실제로 받는 키(소스 글)', () => {
  it('키 글이 적힌 곳이 표와 같다(새 자리면 표와 실제 앱 대조에 더한다)', () => {
    const want = Object.fromEntries(Object.entries(WRITTEN).map(([f, l]) => [f, [...l].sort()]));
    expect(writtenSites()).toEqual(want);
  });

  it('(나) 키 처리 자리의 키 이름이 모두 표에 있고(적힌 곳과 함께) 표 밖 키가 없다 — 지우는 키(Delete·Backspace·Insert) 0', () => {
    const got = handledKeys();
    const missing = got.filter((k) => !(k in HANDLED));
    const stale = Object.keys(HANDLED).filter((k) => !got.includes(k));
    expect({ missing, stale }).toEqual({ missing: [], stale: [] });
    expect(got.filter((k) => /^(Delete|Backspace|Insert)$/.test(k))).toEqual([]);
  });

  it('(가) README 사용법의 키 글: 받지 않는 End·⌘+Y를 홈 뷰·다시 하기 키로 적지 않는다(308차 고침 — 실제 동작은 아래 실제 앱 시험)', () => {
    const md = read('README.md');
    const use = md.slice(md.indexOf('## 앱 쓰는 법'), md.indexOf('## 해석기 쓰는 법'));
    const bad = ['Home·End는 홈 뷰 글쇠로', 'Ctrl/⌘+O·Z·Y는 그대로'].filter((s) => use.includes(s));
    const need = ['Home은 홈 뷰 글쇠로 남기고 End는 받지 않습니다', 'Ctrl·⌘+O·Z와 Ctrl+Y는 그대로'].filter((s) => !use.includes(s));
    expect({ bad, need }).toEqual({ bad: [], need: [] });
  });

  // 496차 풀림(근거: Microsoft 독일어 바로 가기 표 STRG·UMSCHALT·EINGABE — SKP 481 인용): 독일어 풀이 글의 Shift 셋을 Umschalt로(칩은 display.ts chipText — fields496)
  it('(마) 다섯 언어 키 이름: 영·일·중은 Latin 키 이름 하나, 독일어는 Umschalt·Strg 한 갈래(Shift·Ctrl 0 — 496차)', () => {
    const cat = (l: string): Record<string, string> => JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
    const with_ = (c: Record<string, string>, re: RegExp): string[] => Object.entries(c).filter(([, v]) => re.test(v)).map(([k]) => k).sort();
    const de = cat('de');
    expect({ shift: with_(de, /Shift/), umschalt: with_(de, /Umschalt/), ctrl: with_(de, /Ctrl/), strg: with_(de, /Strg/).length }).toEqual({
      shift: [],
      umschalt: [MEASURE_TIP, LOCK_HINT, TAB_HINT, PICK_TIP, PROPS_TIP, REDO_TIP].sort(),
      ctrl: [],
      strg: 6,
    });
    for (const l of ['en', 'ja', 'zh-CN']) expect([l, with_(cat(l), /Umschalt|Strg|シフト|上档|コントロール|エスケープ/)]).toEqual([l, []]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;
const WIN = { ctrlKey: true };
const MAC = { metaKey: true };

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(keyrepeat270 꼴) */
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
  setLetterKeys(on: boolean): void;
}

/** 키 한 번(keydown → keyup) — 보낸 keydown(막았는지 읽게) */
function press(t: EventTarget, key: string, o: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o });
  t.dispatchEvent(e);
  t.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true, ...o }));
  return e;
}

/** 메서드를 기록 가짜로(impl이 없으면 부른 뒤 원래 것) — done()으로 되돌린다(자기 칸이던 것은 다시 넣는다) */
function spy(o: object, name: string, impl?: (...a: unknown[]) => unknown): { calls: unknown[][]; done(): void } {
  const own = o as Record<string, unknown>;
  const had = Object.prototype.hasOwnProperty.call(own, name);
  const orig = own[name] as (...a: unknown[]) => unknown;
  const calls: unknown[][] = [];
  own[name] = (...a: unknown[]): unknown => {
    calls.push(a);
    return impl ? impl(...a) : orig.apply(o, a);
  };
  return { calls, done: () => (had ? (own[name] = orig) : Reflect.deleteProperty(own, name)) };
}

describe('308차 실제 앱: 적힌 키를 보내면 적힌 일을 한다(Windows Ctrl·macOS ⌘ 둘 다, 자판 배치)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(keyrepeat270과 같은 목록)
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
    try {
      localStorage.removeItem('opencad-step-letter-keys');
    } catch {
      /* 저장소 없음 */
    }
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, keyrepeat270과 같음) */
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
      { timeout: LIMIT_MS, interval: 10 },
    );
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();
  const partKey = (): string => {
    const d = app.doc!;
    return d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
  };
  /** 어긴 것(줄 이름: 받은 값 ≠ 바란 값) — 모두 모아 한 번에 낸다 */
  const bad: string[] = [];
  const want = (id: string, got: unknown, exp: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${id}: ${JSON.stringify(got)} ≠ ${JSON.stringify(exp)}`);
  };

  it('창 키 표: Ctrl·⌘+O·F·1~7·Home(End는 아무 일 없음)·F7·H·I·Ctrl·⌘+F — 3D 보기 밖·안, Windows·macOS 꾸밈 키', async () => {
    const v = app.viewer!;
    blur();
    // 열기(말풍선 「Ctrl·⌘+O」·값 Control+O Meta+O)
    const pick = spy(app, 'pickFile', () => undefined);
    try {
      for (const m of [WIN, MAC]) press(document.body, 'o', { code: 'KeyO', ...m });
      want('Ctrl·⌘+O 열기(Windows Ctrl·macOS ⌘)', pick.calls.length, 2);
    } finally {
      pick.done();
    }
    // 전체 보기 F(말풍선·작업 메뉴·도움말·시작 화면) — 3D 보기 밖·안, 표준 뷰 1~7(코어 VIEW_KEYS)
    const fit = spy(v, 'fit', () => true);
    const view = spy(v, 'setView', () => undefined);
    try {
      press(document.body, 'f', { code: 'KeyF' });
      press(v.canvas, 'f', { code: 'KeyF' });
      for (const k of Object.keys(VIEW_KEYS)) press(document.body, k, { code: `Digit${k}` });
      want('F 전체 보기(밖·안)', fit.calls.length, 2);
      want('1~7 표준 뷰', view.calls.map((c) => c[0]), Object.values(VIEW_KEYS));
    } finally {
      fit.done();
      view.done();
    }
    // 홈 뷰 Home(표준 뷰 메뉴 키 글) — 도구 막대 단추에서도 Home은 홈 뷰, End는 아무 일 없음(README 170 — 308차 고침)
    const home = spy(app, 'goHome', () => undefined);
    const fit2 = spy(v, 'fit', () => true);
    const view2 = spy(v, 'setView', () => undefined);
    try {
      press(document.body, 'Home', { code: 'Home' });
      const btn = root.querySelector<HTMLButtonElement>('.toolbar [data-tool="fit"]')!;
      btn.focus();
      const h = press(btn, 'Home', { code: 'Home' });
      const end = press(btn, 'End', { code: 'End' });
      want('Home 홈 뷰(밖·도구 막대)', [home.calls.length, h.defaultPrevented], [2, true]);
      want('도구 막대 End(README — 받지 않음)', [end.defaultPrevented, home.calls.length, fit2.calls.length, view2.calls.length, document.activeElement === btn], [false, 2, 0, 0, true]);
    } finally {
      home.done();
      fit2.done();
      view2.done();
      blur();
    }
    // 격자 F7(말풍선·값·시작 화면): 두 번 누르면 제자리
    const g0 = v.gridVisible;
    press(document.body, 'F7', { code: 'F7' });
    const g1 = v.gridVisible;
    press(document.body, 'F7', { code: 'F7' });
    want('F7 격자', [g1, v.gridVisible], [!g0, g0]);
    // 숨기기 H(작업 메뉴 키 글): 고른 부품을 숨긴다
    const d = app.doc!;
    const key = partKey();
    const mine = d.scene.meshes.map((m) => m.id).filter((id) => productKeyOf(d.products, id) === key);
    app.selectKey(key);
    await settle();
    press(document.body, 'h', { code: 'KeyH' });
    want('H 숨기기', [mine.every((id) => !app.isVisible(id)), d.selKey], [true, null]);
    app.setItemsVisible(mine, true);
    // 이것만 보기 I(작업 메뉴) → 격리 띠 「격리 풀기 (I)」 — 같은 I가 푼다
    app.selectKey(key);
    await settle();
    press(document.body, 'i', { code: 'KeyI' });
    const iso = !!d.vis.isolated;
    press(document.body, 'i', { code: 'KeyI' });
    want('I 이것만 보기 · 격리 풀기', [iso, !!d.vis.isolated], [true, false]);
    app.selectKey(null);
    await settle();
    // 모델 트리 거르기 칸 Ctrl·⌘+F(말풍선·값) — 칸에서 한 번 더면 브라우저 찾기(막지 않음)
    inner.panel.setTab('tree');
    await settle();
    const filter = root.querySelector<HTMLInputElement>('.tree-filter')!;
    const hits: boolean[] = [];
    for (const m of [WIN, MAC]) {
      blur();
      press(document.body, 'f', { code: 'KeyF', ...m });
      hits.push(document.activeElement === filter);
    }
    const again = press(filter, 'f', { code: 'KeyF', ...WIN });
    want('Ctrl·⌘+F 거르기 칸(Windows·macOS) · 칸에서 한 번 더는 브라우저 찾기', [hits, again.defaultPrevented], [[true, true], false]);
    blur();
    await settle();
    expect(bad).toEqual([]);
  });

  it('분해 손질 Ctrl·⌘+Z · Ctrl·⌘+Shift+Z · Ctrl+Y(⌘+Y는 받지 않음 — README 173 고침), 거리 칸 Enter(작업 메뉴 「거리로 옮기기… Enter」·말풍선) — QWERTZ·AZERTY·한글 자판', async () => {
    app.selectKey(partKey());
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    blur();
    const undo = spy(tool, 'undo', () => true);
    const redo = spy(tool, 'redo', () => true);
    let meY: KeyboardEvent | null = null;
    try {
      for (const m of [WIN, MAC]) press(document.body, 'z', { code: 'KeyZ', ...m });
      for (const m of [WIN, MAC]) press(document.body, 'Z', { code: 'KeyZ', shiftKey: true, ...m });
      press(document.body, 'y', { code: 'KeyY', ...WIN });
      meY = press(document.body, 'y', { code: 'KeyY', ...MAC });
      want('Ctrl·⌘+Z 되돌리기 · Ctrl·⌘+Shift+Z·Ctrl+Y 다시 하기 · ⌘+Y 받지 않음', [undo.calls.length, redo.calls.length, meY.defaultPrevented], [2, 3, false]);
      // (라) 자판 배치: 적힌 글자(key)로 — 독일어 QWERTZ(Z는 KeyY 자리, Y는 KeyZ 자리)·프랑스어 AZERTY(Z는 KeyW 자리)·한글 두벌식(ㅋ — 물리 키 KeyZ)
      press(document.body, 'z', { code: 'KeyY', ...WIN });
      press(document.body, 'y', { code: 'KeyZ', ...WIN });
      press(document.body, 'z', { code: 'KeyW', ...MAC });
      press(document.body, 'ㅋ', { code: 'KeyZ', ...WIN });
      want('(라) QWERTZ Ctrl+Z·Ctrl+Y · AZERTY ⌘+Z · 한글 Ctrl+ㅋ', [undo.calls.length, redo.calls.length], [2 + 3, 3 + 1]);
    } finally {
      undo.done();
      redo.done();
    }
    // 거리 칸 Enter: 단추·메뉴·글 칸 밖의 Enter는 거리 칸으로(README 445·작업 메뉴 키 글) → 쳐 넣고 Enter면 건다(말풍선 「… Enter를 누르면 …」)
    const inp = root.querySelector<HTMLInputElement>('.explode-num')!;
    const typed = spy(tool, 'typed', () => true);
    try {
      press(document.body, 'Enter', { code: 'Enter' });
      const into = document.activeElement === inp;
      inp.value = '0';
      press(inp, 'Enter', { code: 'Enter' });
      want('Enter 거리 칸 · 칸 Enter 걸기', [into, typed.calls.map((c) => c[0])], [true, ['0']]);
    } finally {
      typed.done();
      press(inp, 'Escape', { code: 'Escape' });
    }
    // (바) 492차 풀림(WAI-ARIA APG — 초점 자리는 하나이고 고르기는 그 자리의 Enter): 가상 커서를 켠 3D 보기에서는 분해 + 고른 것이어도 Enter는 커서 자리 고르기
    // (도움말 표 「Enter 찍기(측정)·고르기」 그대로 — 거리 칸으로 가지 않음). 308~491차는 거리 칸으로 가는 겹침을 결정 거리로 고정했다(꼴마다 tests/app/resolve492.test.ts)
    const v = app.viewer!;
    const picks = spy(app, 'onPick');
    try {
      v.canvas.focus();
      press(v.canvas, 'ArrowUp', { code: 'ArrowUp' });
      const cursor = !!v.keyboardCursor;
      press(v.canvas, 'Enter', { code: 'Enter' });
      want('(바) 492차: 분해 + 고른 것 + 가상 커서 Enter → 커서 자리 고르기(거리 칸 아님)', [cursor, picks.calls.length, document.activeElement === inp], [true, 1, false]);
    } finally {
      picks.done();
      press(inp, 'Escape', { code: 'Escape' });
      app.toggleExplode(false);
      app.selectKey(null);
      await settle();
    }
    expect(bad).toEqual([]);
  });

  it('도움말 「키보드로 3D 보기 다루기」 표 여덟 줄을 실제 3D 보기에 보낸다 — 커서 켜기·옮기기(Shift 크게)·Shift+F10 작업 메뉴·Enter 고르기·찍기·Esc·Tab 돌리기·X·Y·Z·L 잠금·F·1~7', async () => {
    const v = app.viewer!;
    app.showKeyHelp();
    await settle();
    const rows = [...document.querySelectorAll('.key-help kbd')].map((k) => k.textContent ?? '');
    closeDialog();
    await settle();
    const ks = v.keyboardSnap!;
    const done: string[] = [];
    const cursorOn = (): void => {
      v.canvas.focus();
      if (!v.keyboardCursor) press(v.canvas, 'ArrowUp', { code: 'ArrowUp' });
    };
    // 고르기 모드
    cursorOn();
    const x0 = v.keyboardCursor?.x ?? NaN;
    press(v.canvas, 'ArrowRight', { code: 'ArrowRight' });
    const x1 = v.keyboardCursor?.x ?? NaN;
    press(v.canvas, 'ArrowRight', { code: 'ArrowRight', shiftKey: true });
    const x2 = v.keyboardCursor?.x ?? NaN;
    want('←→↑↓ 켜기·옮기기 · Shift 크게', [x1 - x0, x2 - x1], [ks.step, ks.bigStep]);
    done.push('←→↑↓', 'Shift+←→↑↓');
    press(v.canvas, 'F10', { code: 'F10', shiftKey: true });
    want('Shift+F10 커서 자리 작업 메뉴', !!document.querySelector('.menu'), true);
    closeMenu();
    done.push('Shift+F10');
    cursorOn();
    const picks = spy(app, 'onPick');
    try {
      press(v.canvas, 'Enter', { code: 'Enter' });
      want('Enter 고르기', picks.calls.length, 1);
    } finally {
      picks.done();
    }
    press(v.canvas, 'Escape', { code: 'Escape' });
    want('Esc 지울 것이 없으면 커서 끄기', v.keyboardCursor, null);
    app.selectKey(null);
    await settle();
    // 두 점 측정
    app.toggleMeasure(true);
    await settle();
    cursorOn();
    const tab = press(v.canvas, 'Tab', { code: 'Tab' });
    const back = press(v.canvas, 'Tab', { code: 'Tab', shiftKey: true });
    want('Tab · Shift+Tab 후보 돌리기', [tab.defaultPrevented, back.defaultPrevented], [true, true]);
    done.push('Tab · Shift+Tab');
    press(v.canvas, 'Enter', { code: 'Enter' });
    want('Enter 찍기', v.measurePointCount, 1);
    done.push('Enter');
    const locks: (string | null)[] = [];
    const lockOf = (): string | null => {
      const l = v.measureInferenceLock as { kind?: string; axis?: string } | null;
      return l ? (l.kind === 'axis' ? (l.axis ?? null) : (l.kind ?? null)) : null;
    };
    for (const k of ['x', 'y', 'z']) {
      press(v.canvas, k, { code: `Key${k.toUpperCase()}` });
      locks.push(lockOf());
      press(v.canvas, k, { code: `Key${k.toUpperCase()}` });
      locks.push(lockOf());
    }
    const arrow = spy(app, 'lockArrow');
    try {
      press(v.canvas, 'l', { code: 'KeyL' });
      want('X · Y · Z · L 방향 잠금(같은 키로 풀기, L은 ↓ 길)', [locks, arrow.calls.map((c) => c[0])], [['x', null, 'y', null, 'z', null], ['ArrowDown']]);
    } finally {
      arrow.done();
    }
    done.push('X · Y · Z · L');
    if (lockOf()) press(v.canvas, 'l', { code: 'KeyL' });
    press(v.canvas, 'Escape', { code: 'Escape' });
    const cleared = v.measurePointCount;
    press(v.canvas, 'Escape', { code: 'Escape' });
    want('Esc 측정 지우기 → 커서 끄기', [cleared, v.keyboardCursor], [0, null]);
    done.push('Esc');
    // 측정 띠 안내 「Esc 취소」·말풍선 「Shift·화살표로 방향 잠금 (Esc = 지우기)」: 3D 보기 밖에서도 — 첫 점 뒤 →는 X축 잠금, Esc는 점 지우기, 지울 것이 없으면 측정 끄기
    cursorOn();
    press(v.canvas, 'Enter', { code: 'Enter' });
    blur();
    press(document.body, 'ArrowRight', { code: 'ArrowRight' });
    const lx = lockOf();
    press(document.body, 'ArrowRight', { code: 'ArrowRight' });
    const lx2 = lockOf();
    press(document.body, 'Escape', { code: 'Escape' });
    const pts = v.measurePointCount;
    press(document.body, 'Escape', { code: 'Escape' });
    want('측정 화살표 잠금 · Esc 취소 → 측정 끄기', [lx, lx2, pts, app.measuring], ['x', null, 0, false]);
    await settle();
    // F · 1~7(3D 보기 안)
    const fit = spy(v, 'fit', () => true);
    const view = spy(v, 'setView', () => undefined);
    try {
      v.canvas.focus();
      press(v.canvas, 'f', { code: 'KeyF' });
      for (const k of Object.keys(VIEW_KEYS)) press(v.canvas, k, { code: `Digit${k}` });
      want('F · 1~7(3D 보기 안)', [fit.calls.length, view.calls.map((c) => c[0])], [1, Object.values(VIEW_KEYS)]);
    } finally {
      fit.done();
      view.done();
    }
    done.push('F · 1~7');
    blur();
    // 도움말 표의 줄이 모두 대조됐다(새 줄이면 여기에 대조를 더한다)
    want('도움말 표 줄', rows, ['←→↑↓', 'Shift+←→↑↓', 'Tab · Shift+Tab', 'Enter', 'Esc', 'X · Y · Z · L', 'Shift+F10', 'F · 1~7']);
    want('대조한 줄', [...done].sort(), [...rows].sort());
    await settle();
    expect(bad).toEqual([]);
  });

  it('설정 「3D 보기 밖에서도 한 글자 단축키(H·I·F·1~7)」를 끄면 그 키는 3D 보기 안에서만, F7·Home·Ctrl·⌘+O는 그대로 — (라) 한글·키릴·AZERTY 글자 키', async () => {
    const v = app.viewer!;
    const d = app.doc!;
    const key = partKey();
    const hide = spy(app, 'hideSelection', () => true);
    const iso = spy(app, 'isolateSelection', () => true);
    const home = spy(app, 'goHome', () => undefined);
    const pick = spy(app, 'pickFile', () => undefined);
    const fit = spy(v, 'fit', () => true);
    const view = spy(v, 'setView', () => undefined);
    const all = [hide, iso, home, pick, fit, view];
    try {
      inner.setLetterKeys(false);
      app.selectKey(key);
      await settle();
      blur();
      for (const k of ['h', 'i', 'f', '1']) press(document.body, k, { code: k === '1' ? 'Digit1' : `Key${k.toUpperCase()}` });
      const off = all.map((s) => s.calls.length);
      const g0 = v.gridVisible;
      press(document.body, 'F7', { code: 'F7' });
      const g1 = v.gridVisible;
      press(document.body, 'F7', { code: 'F7' });
      press(document.body, 'Home', { code: 'Home' });
      press(document.body, 'o', { code: 'KeyO', ...MAC });
      v.canvas.focus();
      press(v.canvas, 'f', { code: 'KeyF' });
      want('설정 끔: 밖 H·I·F·1 받지 않음 · F7·Home·⌘+O 그대로 · 안 F', [off, g1 === !g0, home.calls.length, pick.calls.length, fit.calls.length], [[0, 0, 0, 0, 0, 0], true, 1, 1, 1]);
      inner.setLetterKeys(true);
      blur();
      for (const s of all) s.calls.length = 0;
      // (라) 라틴 밖 글자는 물리 키(한글 두벌식 ㅗ·ㄹ, Ctrl+ㅐ, 키릴 а = KeyF), 라틴 자판은 적힌 글자(AZERTY 숫자 줄: & = Digit1은 1이 아님, Shift+& = 1)
      press(document.body, 'ㅗ', { code: 'KeyH' });
      press(document.body, 'ㄹ', { code: 'KeyF' });
      press(document.body, 'а', { code: 'KeyF' });
      press(document.body, 'ㅐ', { code: 'KeyO', ...WIN });
      press(document.body, '&', { code: 'Digit1' });
      press(document.body, '1', { code: 'Digit1', shiftKey: true });
      want('(라) 한글 ㅗ 숨기기·ㄹ·а 전체 보기·Ctrl+ㅐ 열기 · AZERTY & 아님·Shift+& = 1', [hide.calls.length, fit.calls.length, pick.calls.length, view.calls.map((c) => c[0])], [1, 2, 1, ['front']]);
    } finally {
      for (const s of all) s.done();
      inner.setLetterKeys(true);
      app.selectKey(null);
      blur();
      await settle();
    }
    expect(d.selKey).toBeNull();
    expect(bad).toEqual([]);
  });

  it('누르기 꾸밈 키 「Ctrl·⌘·Shift를 누른 채 누르거나」(속성 탭·고르기 말풍선 — 나무 줄)·패널 손잡이 「좌우 화살표」(Home 기본 — README 266)', async () => {
    inner.panel.setTab('tree');
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]:not(.body-row)')!;
    const add = spy(app, 'toggleInSelection', () => undefined);
    try {
      for (const m of [WIN, MAC, { shiftKey: true }]) row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...m }));
      want('Ctrl·⌘·Shift + 누르기 여러 개 고르기', add.calls.length, 3);
    } finally {
      add.done();
    }
    const handle = root.querySelector<HTMLElement>('.panel-resizer')!;
    const got = ['ArrowLeft', 'ArrowRight', 'Home', 'ArrowUp'].map((k) => press(handle, k, { code: k }).defaultPrevented);
    want('패널 손잡이 좌우 화살표·Home(넓은 화면 — 위아래는 받지 않음)', got, [true, true, true, false]);
    blur();
    await settle();
    expect(bad).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
