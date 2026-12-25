// @vitest-environment jsdom
/**
 * 496차(다른 앱과 판단 맞춤 셋 — NC 502·SKP 481 꼴):
 * ① 입력 칸 테두리 대비(WCAG 2.2 Understanding 1.4.11 — 칸을 알리는 온 테두리는 3:1; NC 502가 읽은 Figure 32·45 인용): STEP은 54차부터 칸 경계 토큰
 *    `--border-input`(밝은 #7d8693 · 어두운 #76808f)이 두 테마 바탕 일곱 곳 위 3.23~3.95:1이고(`tests/app/contrast.test.ts` 119·189줄이 지킴) 대비 높이기 덩이는 없다
 *    (`forced-colors`만 — 시스템 색) → 풀림 — 어김 아님. 여기서는 src가 만드는 글·숫자·주소·찾기 칸과 고르기 칸의 class가 그 시험의 다섯 선택자 안인지만 더 본다
 *    (새 칸이 경계 토큰 밖으로 새지 않게).
 * ② 숫자 칸의 뜻 있는 범위(HTML `min`·`max` · WCAG 3.3.1·3.3.3 — NC 502 인용; 결정(12-11 — 원칙: 물리적으로 뜻 있는 넉넉한 끝)):
 *    - 단면 위치 칸: 받는 끝 = 코어 SectionState min·max(장면 범위 — 밀대 0~1과 같은 끝, 지금 위치 포함)를 칸 간격으로 바깥쪽 반올림. 밖이면 걸지 않고
 *      155·318차 꼴(떠나면 앞 위치로 되돌림 · Enter면 친 글을 칸에 남김) + 새 경고. 전에는 유한한 수를 모두 코어에 넘겨(코어는 그대로 받음) 평면이 모형을
 *      지나지 않는 자리(모두 보이거나 모두 잘림)로 말없이 옮겼다.
 *    - 밀도 칸: 0.01~100 g/cm³(가장 무거운 원소 오스뮴 22.59의 네 배 넘게). 넘으면 칸 되돌림 + 새 경고. 전에는 99999999999 g/cm³도 말없이 받았다.
 * ③ 단축키 칩·풀이 글 키 이름(독일어 — SKP 481 꼴, Microsoft 독일어 바로 가기 표 「STRG」·「UMSCHALT」·「EINGABE」 인용): 칩(kbd — 메뉴 키 글·도움말 키 표)은
 *    번역층 밖이라 de에서도 Shift·Enter였고, de 사전 풀이 글은 Umschalt·Strg와 Shift·Enter가 섞였다 → de만 칩을 독일어 이름으로(chipText) + 풀이 글 아홉을 맞춤.
 * 작은 합성 입력(상자 하나·가짜 뷰어·모듈 바로) — 가짜 시계·기다림·전역 가짜 0. 파일 끝에 화면 언어를 되돌린다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KEY_SNAP_KEYS, type SectionState, type Viewer3d } from 'opencad-viewer3d';
import { Fmt, setScreenLanguage } from '../../src/app/display';
import { createDoc, type StepDoc } from '../../src/app/doc';
import { keyHelpBody } from '../../src/app/keysnap';
import { closeMenu, openMenuAt, type MenuItem } from '../../src/app/menu';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PHYS from '../../src/app/propsview';
import { SectionBar } from '../../src/app/sectionbar';
import { stepToSceneDeferred } from '../../src/scene';
import { cube, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

/** 496차 새 원문 둘 */
const SECTION_RANGE = '단면 위치가 모형 범위 밖입니다 — 모형 안의 위치를 쳐 넣으십시오.';
const DENSITY_MAX = '밀도를 바꾸지 않았습니다 — 100 g/cm³ 이하인 수를 쳐 넣으십시오.';

afterEach(() => {
  closeMenu();
  setScreenLanguage('');
  document.body.replaceChildren();
});

// ───────────────────────── ① 칸 테두리 ─────────────────────────

/** contrast.test.ts 189줄이 `--border-input`을 보는 선택자(거르기 칸은 감싼 .tree-search가 경계) */
const BORDERED: Record<string, string> = { 'dlg-input': '.dlg-input', 'dlg-input cut-at': '.dlg-input', 'dlg-input flat-num': '.dlg-input', 'dlg-input steps-note': '.dlg-input', 'dlg-select': '.dlg-select', 'dlg-select cut-half': '.dlg-select', 'section-num': '.section-num', 'explode-num': '.explode-num', 'tree-filter': '.tree-search' };
/** 경계가 칸을 알리는 꼴(범위 막대·파일·확인 칸 밖) */
const TEXTISH = /^(?:text|number|url|search|email|tel|password)$/;

function fieldClasses(): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(join(ROOT, 'src/app')).filter((n) => n.endsWith('.ts')).sort()) {
    const code = read(`src/app/${f}`);
    for (const m of code.matchAll(/h\('input',\s*\{([^}]*)\}/g)) {
      const type = /\btype:\s*'([a-z]+)'/.exec(m[1]!)?.[1] ?? 'text';
      const cls = /\bclass:\s*'([^']+)'/.exec(m[1]!)?.[1];
      if (TEXTISH.test(type)) out.add(cls ?? `(class 없음 — ${f})`);
    }
    for (const m of code.matchAll(/h\('select',\s*\{([^}]*)\}/g)) out.add(/\bclass:\s*'([^']+)'/.exec(m[1]!)?.[1] ?? `(class 없음 — ${f})`);
  }
  return [...out].sort();
}

describe('496차 ① 입력 칸 테두리: 풀림 — 어김 아님(경계 토큰 3:1은 contrast.test가 지킴)', () => {
  it('src가 만드는 글·숫자·주소·찾기 칸과 고르기 칸은 모두 경계 토큰 선택자 다섯 안', () => {
    const got = fieldClasses();
    expect(got.filter((c) => !(c in BORDERED))).toEqual([]);
    expect(got).toEqual(['dlg-input', 'dlg-input cut-at', 'dlg-input flat-num', 'dlg-input steps-note', 'dlg-select', 'dlg-select cut-half', 'explode-num', 'section-num', 'tree-filter']);
  });
});

// ───────────────────────── ② 단면 위치 칸 ─────────────────────────

/** [이름, 장면 min, max, 지금 위치, 친 글, 걸리는 위치] — 받는 꼴(표시 소수 셋 — 칸 간격 0.001) */
const SECTION_IN: [string, number, number, number, string, number][] = [
  ['범위 안', 0, 100, 50, '30', 30],
  ['끝 max', 0, 100, 50, '100', 100],
  ['끝 min', 0, 100, 50, '0', 0],
  ['음수 범위 안', -50, -10, -30, '-45', -45],
  ['칸 간격으로 바깥쪽 반올림한 min', -12.3456, 7.0004, 0, '-12.346', -12.346],
  ['칸 간격으로 바깥쪽 반올림한 max', -12.3456, 7.0004, 0, '7.001', 7.001],
];
/** [이름, 장면 min, max, 지금 위치, 친 글] — 받는 끝 밖 */
const SECTION_OUT: [string, number, number, number, string][] = [
  ['max 밖', 0, 100, 50, '150'],
  ['min 밖', 0, 100, 50, '-20'],
  ['반올림한 min 밖 한 간격', -12.3456, 7.0004, 0, '-12.347'],
  ['반올림한 max 밖 한 간격', -12.3456, 7.0004, 0, '7.002'],
  ['아주 큰 수', 0, 100, 50, '1e9'],
];

/** 단면 막대(가짜 뷰어 — 받은 위치를 적음) */
function sectionBar(min: number, max: number, position: number): { num: HTMLInputElement; pos: number[]; toasts: string[]; shown: string } {
  const pos: number[] = [];
  const toasts: string[] = [];
  const viewer = { section: null, sectionHandle: () => null, setSectionPosition: (v: number) => void pos.push(v) };
  const bar = new SectionBar({
    viewerRef: viewer as unknown as Viewer3d,
    fmt: new Fmt('mm', { unit: 'file', decimals: 3, quality: 'normal' }),
    hasDoc: true,
    setSectionAxis: () => {},
    toast: (m) => void toasts.push(m),
  });
  document.body.append(bar.el);
  const st = { normal: [1, 0, 0], offset: position, axis: 'x', dir: [1, 0, 0], flip: false, position, min, max, t: (position - min) / (max - min), caps: {} };
  bar.sync(st as unknown as SectionState);
  const num = bar.el.querySelector<HTMLInputElement>('.section-num')!;
  return { num, pos, toasts, shown: num.value };
}
const typeChange = (num: HTMLInputElement, s: string): void => {
  num.value = s;
  num.dispatchEvent(new Event('change', { bubbles: true }));
};
const typeEnter = (num: HTMLInputElement, s: string): void => {
  num.value = s;
  num.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
};

describe('496차 ② 단면 위치 칸: 장면 범위(칸 간격 바깥쪽)만 받고 밖이면 앞 위치를 지켜 알림', () => {
  it.each(SECTION_IN)('받음 — %s(장면 %d~%d, 지금 %d): 「%s」 → 그 위치, 경고 0', (_n, min, max, at, typed, want) => {
    const b = sectionBar(min, max, at);
    typeChange(b.num, typed);
    expect(b.pos).toHaveLength(1);
    expect(b.pos[0]).toBeCloseTo(want, 9);
    expect(b.toasts).toEqual([]);
  });

  it.each(SECTION_OUT)('밖 — %s(장면 %d~%d, 지금 %d): 「%s」는 칸을 떠나면 걸지 않고 앞 위치 글로 되돌려 새 경고 하나', (_n, min, max, at, typed) => {
    const b = sectionBar(min, max, at);
    typeChange(b.num, typed);
    expect({ pos: b.pos, toasts: b.toasts, value: b.num.value }).toEqual({ pos: [], toasts: [SECTION_RANGE], value: b.shown });
  });

  it.each(SECTION_OUT)('밖 — %s: Enter는 걸지 않고 친 글을 칸에 남겨(318차 꼴) 새 경고 하나', (_n, min, max, at, typed) => {
    const b = sectionBar(min, max, at);
    typeEnter(b.num, typed);
    expect({ pos: b.pos, toasts: b.toasts, value: b.num.value }).toEqual({ pos: [], toasts: [SECTION_RANGE], value: typed });
  });

  it('칸 min·max가 받는 끝을 알린다(브라우저 제약 검증·돌림 칸 최솟값·최댓값) — 장면 범위를 감싸고 한 간격 안', () => {
    const b = sectionBar(-12.3456, 7.0004, 0);
    expect([Number(b.num.min), Number(b.num.max)]).toEqual([-12.346, 7.001]);
    const c = sectionBar(0, 100, 50);
    expect([Number(c.num.min), Number(c.num.max)]).toEqual([0, 100]);
  });

  it('지금 위치가 장면 범위 밖이어도(보기 링크 등) 그 위치 글은 다시 받는다', () => {
    const b = sectionBar(0, 100, 120);
    typeChange(b.num, '120');
    expect([b.pos, b.toasts]).toEqual([[120], []]);
  });
});

// ───────────────────────── ② 밀도 칸 ─────────────────────────

/** 상자 하나(닫힌 입체 — 밀도가 없어 재질 고르기·밀도 칸이 보임) */
function boxDoc(): StepDoc {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([0, 0, 0]), 'b');
  const def = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const job = def.props!;
  return createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
}
/** 속성 탭의 밀도 칸(466차 꼴 — 모듈 바로)과 알림 */
function densityField(): { doc: StepDoc; inp: HTMLInputElement; toasts: string[] } {
  const doc = boxDoc();
  const toasts: string[] = [];
  const t: Record<string, unknown> = {
    measuring: false,
    measureKind: 'points',
    touch: false,
    fmt: new Fmt('mm'),
    isVisible: () => true,
    groups: () => [],
    setDensity: (v: number | null) => (doc.density = v),
    toast: (m: string) => void toasts.push(m),
  };
  const host = new Proxy(t, { get: (o, k) => (k in o ? o[k as string] : () => {}) }) as unknown as PanelHost;
  const panel = Object.assign(new Panel(host), { phys: PHYS });
  document.body.append(panel.el);
  panel.show(doc);
  panel.setTab('props');
  return { doc, inp: panel.el.querySelector<HTMLInputElement>('input.dlg-input')!, toasts };
}

/** [이름, 친 글, 걸리는 밀도(kg/m³)] */
const DENSITY_OK: [string, string, number][] = [
  ['철', '7.85', 7850],
  ['끝 100', '100', 100_000],
  ['작은 끝 0.01', '0.01', 10],
];
/** [이름, 친 글] — 100 g/cm³ 넘음 */
const DENSITY_BIG: [string, string][] = [
  ['101', '101'],
  ['292차 큰 수', '99999999999'],
  ['지수 꼴 1e5', '1e5'],
];

describe('496차 ② 밀도 칸: 0.01~100 g/cm³ — 넘으면 앞 밀도를 지켜 알림', () => {
  it.each(DENSITY_OK)('받음 — %s 「%s」', (_n, typed, want) => {
    const f = densityField();
    typeChange(f.inp, typed);
    expect([f.doc.density, f.toasts]).toEqual([want, []]);
  });

  it.each(DENSITY_BIG)('넘음 — %s 「%s」: 밀도 그대로(없음)·칸 되돌림·새 경고 하나', (_n, typed) => {
    const f = densityField();
    typeChange(f.inp, typed);
    expect([f.doc.density, f.inp.value, f.toasts]).toEqual([null, '', [DENSITY_MAX]]);
  });

  it('칸 max = 100(min 0.01·step 0.01 그대로 — 247·248차)', () => {
    const f = densityField();
    expect([f.inp.min, f.inp.max, f.inp.step]).toEqual(['0.01', '100', '0.01']);
  });
});

// ───────────────────────── ③ 독일어 키 이름 ─────────────────────────

const MENU: MenuItem[] = [
  { label: '거리로 옮기기…', hint: 'Enter', run: () => {} },
  { label: '홈 뷰', hint: 'Home', keys: 'Home', run: () => {} },
  { label: '작업 메뉴', hint: 'Shift+F10', run: () => {} },
  { label: '다시 하기', hint: 'Ctrl+Y', run: () => {} },
];
/** [화면 언어, 메뉴 칩 글] — 497차: 독일어 Home 칩은 Pos1(독일어 자판 이름 — keepfields497) */
const MENU_CHIPS: [string, string[]][] = [
  ['de', ['Eingabe', 'Pos1', 'Umschalt+F10', 'Strg+Y']],
  ['en', ['Enter', 'Home', 'Shift+F10', 'Ctrl+Y']],
  ['ja', ['Enter', 'Home', 'Shift+F10', 'Ctrl+Y']],
  ['zh-CN', ['Enter', 'Home', 'Shift+F10', 'Ctrl+Y']],
  ['ko', ['Enter', 'Home', 'Shift+F10', 'Ctrl+Y']],
];
const LATIN = /\b(?:Ctrl|Shift|Enter)\b/;

describe('496차 ③ 단축키 칩·풀이 글: 독일어는 Strg·Umschalt·Eingabe 한 갈래, 다른 언어는 라틴 이름 그대로', () => {
  it.each(MENU_CHIPS)('메뉴 키 글(%s)', (lang, want) => {
    setScreenLanguage(lang);
    const menu = openMenuAt(0, 0, MENU, '메뉴')!;
    expect([...menu.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(want);
  });

  it('도움말 키 표(de): 칩에 Ctrl·Shift·Enter 없음 — Umschalt+·Eingabe', () => {
    setScreenLanguage('de');
    const chips = keyHelpBody({ keyboardSnap: { step: 5, bigStep: 50, keys: KEY_SNAP_KEYS } } as unknown as Pick<Viewer3d, 'keyboardSnap'>).flatMap((el) => [...el.querySelectorAll('kbd')].map((k) => k.textContent ?? ''));
    expect({ latin: chips.filter((c) => LATIN.test(c)), umschalt: chips.some((c) => c.startsWith('Umschalt+')), eingabe: chips.includes('Eingabe') }).toEqual({ latin: [], umschalt: true, eingabe: true });
  });

  it('도움말 키 표(en): 라틴 이름 그대로(Shift+F10·Enter)', () => {
    setScreenLanguage('en');
    const chips = keyHelpBody({ keyboardSnap: { step: 5, bigStep: 50, keys: KEY_SNAP_KEYS } } as unknown as Pick<Viewer3d, 'keyboardSnap'>).flatMap((el) => [...el.querySelectorAll('kbd')].map((k) => k.textContent ?? ''));
    expect([chips.includes('Shift+F10'), chips.includes('Enter'), chips.some((c) => /Umschalt|Eingabe|Strg/.test(c))]).toEqual([true, true, false]);
  });

  it('de 사전 풀이 글: Shift·Enter 0 — Umschalt 여섯·Eingabetaste 여섯(전에는 Shift 셋·Enter 여섯이 섞임)', () => {
    const de = JSON.parse(read('site/locales/de.json')) as Record<string, string>;
    const keysWith = (re: RegExp): number => Object.values(de).filter((v) => re.test(v)).length;
    expect({ shift: keysWith(/\bShift\b/), enter: keysWith(/\bEnter\b/), umschalt: keysWith(/Umschalt/), eingabe: keysWith(/Eingabetaste/) }).toEqual({ shift: 0, enter: 0, umschalt: 6, eingabe: 6 });
  });
});
