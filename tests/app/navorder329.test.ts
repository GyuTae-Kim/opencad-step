// @vitest-environment jsdom
/**
 * 329차(WCAG 3.2.3 일관된 내비게이션 AA · 1.3.2 · 2.4.3 — 재발 막기, NC 318차와 같은 주제): 인지 장애·저시력(확대해 한 부분만 보는)·화면 낭독기 사용자는
 * 「늘 같은 자리에 있는」 단추 차례를 외워 쓴다 — 화면 상태·폭이 바뀌어 차례가 뒤섞이면 다른 단추를 누른다.
 * - (가)(나)(다) 실제 앱: 되풀이해 나오는 묶음(GROUPS — 항목 열쇠는 앱 필드·data-tool·id·원문 이름(한국어 화면 그대로))을 상태(시작 화면·연 화면·단면·측정·
 *   간섭 검사·PMI 탭·고른 것·여러 개 고르기·분해·패널 닫힘·오류 알림·한 부품 문서) × 폭 둘(넓은 화면 마우스 ↔ 휴대폰 세로 손가락 — matchMedia 가짜와 그 바뀜 알림)마다
 *   DOM 차례로 뽑아, 그 폭에서 보이는 항목(숨김·aria-hidden·폭 전용 칸 뺌 — jsdom은 배치를 하지 않아 styles.css 숨김 규칙을 손으로 옮기고 그 규칙이 있는지 소스 글로
 *   본다)끼리 두 항목의 앞뒤가 어디서나 같은지 — 빠지고 더해지는 것은 지킴(3.2.3). 같은 명령을 옮겨 담는 묶음(넓은 도구 막대 ↔ 휴대폰 「보기 설정」, 고른 부품 카드 ↔
 *   작업 메뉴와 접힌 「그 밖의 작업」, 나무 도구 줄 ↔ ⋯ 메뉴, 단면 메뉴 ↔ 단면 막대 축)도 명령 열쇠로 견준다.
 * - (라) 3D 보기 위 겹친 띠(단면 막대·위 띠 묶음·알림 칸·측정 띠)의 DOM 차례 = 보이는 위아래 차례(근거는 styles.css 자리 규칙 VIS).
 *   329차에 고친 것: 알림 칸이 늘 측정 띠 위에 보이는데(측정 띠가 보이면 bottom max(68px, …)) DOM은 측정 띠 뒤라 Tab이 아래 측정 띠 → 위 알림으로 거슬렀다 →
 *   알림 칸을 측정 띠 앞에(app.ts viewEl — 둘 다 absolute라 화면 그대로).
 * - (라) 스타일시트의 order·-reverse 규칙 표(ORDER — 판정과 까닭). 보이는 차례 ≠ DOM 차례 둘(휴대폰 단면 밀대 둘째 줄·휴대폰 분해 갈래 묶음 둘째 줄)은 맞추면
 *   넓은 화면이나 휴대폰 막대 모양이 바뀌어 사용자 결정 거리(250차 sensory250 S2·S9 「뜻 지킴」 판정 그대로 — 시험이 지금 꼴로 고정).
 *   KNOWN(판단): 단면 메뉴 「끔」은 맨 위 라디오, 단면 막대 「단면 끄기」 ✕는 막대 끝(모든 띠 ✕가 끝 — 서로 옮겨 담는 묶음이 아님).
 * 셈 밖: 코어(.viewer-host — 뷰 큐브), site-kit(언어 메뉴 — 제목 막대 끝, wcag22new277이 차례 고정), 사용자 문서 안 목록(모델 트리 마디 차례), 사용자가 바꾼 차례(없음).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: styles.css를 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const CSS = readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8');

// ───────────────────────── 스타일시트(소스 글) ─────────────────────────

interface Decl {
  media: string;
  sel: string;
  prop: string;
  val: string;
}
/** 선언 목록(주석 뺌 — 미디어는 감싼 @ 덩이를 「 ⟩ 」로, 선택자는 빈칸 하나로) */
function decls(css: string): Decl[] {
  const out: Decl[] = [];
  const stack: string[] = [];
  let buf = '';
  const flush = (): void => {
    const m = /^([a-z-]+)\s*:\s*([\s\S]+)$/.exec(buf.trim());
    if (m && stack.length)
      out.push({ media: stack.filter((s) => s.startsWith('@')).join(' ⟩ ') || '—', sel: stack[stack.length - 1]!.replace(/\s+/g, ' '), prop: m[1]!, val: m[2]!.trim().replace(/\s+/g, ' ') });
    buf = '';
  };
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === ';') flush();
    else if (ch === '}') {
      flush();
      stack.pop();
    } else buf += ch;
  }
  return out;
}
const DECLS = decls(CSS);
const line = (d: Decl): string => `${d.media} ⟩ ${d.sel} ⟩ ${d.prop}: ${d.val}`;
const has = (media: string, sel: string, prop: string, val: string): boolean => DECLS.some((d) => d.media === media && d.sel === sel && d.prop === prop && d.val === val);

const NARROW_M = '@media (max-width: 759.98px)';
const PHONE_M = '@media (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)';
const SHEET_M = '@media (pointer: coarse) and (max-width: 759.98px)';
const TOUCH_M = '@media (max-width: 759.98px), (pointer: coarse)';

/** (라) 스타일시트의 차례 바꿈(order·*-reverse) — 판정과 까닭 */
const ORDER: { rule: string; mark: '지킴' | '결정 거리'; why: string }[] = [
  {
    rule: `${NARROW_M} ⟩ .measure-bar.measuring .mb-text ⟩ order: 3`,
    mark: '지킴',
    why: '휴대폰 측정 띠 글 칸(aria-live — 초점 칸 없음)만 둘째 줄: Tab(종류 → 단추)은 화면 차례 그대로, 읽는 차례는 종류 → 결과 → 단추(250차 S1)',
  },
  {
    rule: `${NARROW_M} ⟩ .section-slider ⟩ order: 9`,
    mark: '결정 거리',
    why: '휴대폰 단면 막대: 밀대만 둘째 줄 — Tab은 축 → 밀대(아랫줄) → 숫자(윗줄) → 뒤집기·끄기(아랫줄 끝 — 543차 · 546차). DOM을 화면에 맞추면 넓은 화면 밀대가 막대 끝으로, CSS를 DOM에 맞추면 휴대폰 막대가 세 줄(250차 S2 「같은 값 칸」 지킴 판정)',
  },
  { rule: `${NARROW_M} ⟩ .section-dxf, .section-bar > .icon-btn:last-child ⟩ order: 10`, mark: '지킴', why: '543차 휴대폰 단면 끄기: DOM에서도 막대 맨 끝이고 보이는 자리도 밀대 줄 끝(맨 끝) — 전에는 밀대 앞 줄에 혼자 섰다. 559차 「DXF」는 DOM에서도 바로 그 앞' },
  {
    rule: '@media (min-width: 360px) and (max-width: 599.98px) ⟩ .section-bar .icon-btn ⟩ order: 10',
    mark: '지킴',
    why: '546차 휴대폰 단면 「뒤집기」: DOM에서도 끄기 바로 앞이고 보이는 자리도 밀대 줄의 끄기 앞(둘은 같은 10 — DOM 차례). Tab은 축 → 밀대(아랫줄) → 숫자(윗줄) → 뒤집기 · 끄기(아랫줄)로 줄을 오가는 횟수가 전과 같다',
  },
  { rule: '— ⟩ .explode-bar > .icon-btn ⟩ order: 1', mark: '지킴', why: '분해 끄기는 DOM에서도 막대 맨 끝 — 혼자서는 차례를 바꾸지 않음(250차 S8). 543차: 자리는 첫 줄 오른쪽 끝에 못 박음(닫기 단추의 보통 자리 — 막대가 두 줄이면 Tab은 휴대폰처럼 갈래(아랫줄) → 끄기)' },
  {
    rule: `${PHONE_M} ⟩ .explode-axes, .explode-tweak ⟩ order: 1`,
    mark: '지킴',
    why: '544차 휴대폰 분해 갈래: 단계 글(「단계 1/2」 — 초점 칸 없음)만 방식 단추 옆 빈자리로 — Tab(방식 → 방향 → 손질)은 화면 차례 그대로',
  },
  {
    rule: `${PHONE_M} ⟩ .explode-opts ⟩ order: 2`,
    mark: '결정 거리',
    why: '휴대폰 분해 막대: 갈래 묶음 둘째 줄·끄기 윗줄 끝 — Tab은 갈래(아랫줄) → 끄기(윗줄). DOM을 바꾸면 넓은 화면 끄기가 갈래 앞으로, CSS를 바꾸면 휴대폰 막대가 세 줄(250차 S9)',
  },
];

/** jsdom이 배치를 하지 않아 손으로 옮긴 숨김 규칙(shown) — 스타일시트에 그대로 있어야 한다 */
const HIDE: [media: string, sel: string, prop: string, val: string][] = [
  ['—', '.toolbar .narrow-only', 'display', 'none'],
  [PHONE_M, '.toolbar .wide-only', 'display', 'none'],
  [PHONE_M, '.toolbar .narrow-only', 'display', 'inline-flex'],
  ['—', '.tree-more-btn', 'display', 'none'],
  [SHEET_M, '.tree-tools > .tree-more-btn', 'display', 'inline-flex'],
  [SHEET_M, '.tree-tools:has(> .tree-more-btn) > .btn:not(.tree-more-btn)', 'display', 'none'],
  ['—', '.measure-bar', 'display', 'none'],
  ['—', '.measure-bar.measuring:not([hidden]), .measure-bar.multi:not([hidden])', 'display', 'flex'],
  [TOUCH_M, '.measure-bar:not([hidden])', 'display', 'flex'],
  ['@media not all and (pointer: coarse)', '.coarse-only', 'display', 'none !important'],
  ['@media (pointer: coarse)', '.fine-only', 'display', 'none !important'],
];

/** (라) 3D 보기 위 겹친 띠의 보이는 위아래 차례와 그 근거(자리 규칙) */
const VISUAL = ['section-bar', 'top-bars', 'toasts', 'measure-bar'];
const VIS: [media: string, sel: string, prop: string, val: string, why: string][] = [
  ['—', '.section-bar', 'top', '10px', '단면 막대: 위 왼쪽'],
  ['—', '.top-bars', 'top', '10px', '위 띠 묶음(분해·격리): 위 가운데'],
  ['—', '.view:has(.section-bar:not([hidden])) .top-bars', 'top', '56px', '단면 막대가 보이면 위 띠 묶음은 그 아래'],
  [PHONE_M, '.view', 'flex-direction', 'column', '휴대폰: 단면 막대 → 위 띠 묶음을 흐름 차례로 쌓음'],
  ['—', '.measure-bar', 'bottom', '10px', '측정 띠: 아래 가운데'],
  ['—', '.toasts', 'bottom', '12px', '알림 칸: 아래 가운데(측정 띠가 없을 때)'],
  ['—', '.view:has(.measure-bar.measuring:not([hidden])) .toasts, .view:has(.measure-bar.multi:not([hidden])) .toasts', 'bottom', 'max(68px, var(--toast-over-bar, 0px))', '넓은 화면 측정·여러 개 고르기 띠가 보이면 알림은 그 위'],
  [TOUCH_M, '.view:has(.measure-bar:not([hidden])) .toasts', 'bottom', 'max(68px, var(--toast-over-bar, 0px))', '휴대폰·손가락 띠(고른 부품 카드 포함)가 보이면 알림은 그 위'],
];

describe('329차 스타일시트: 차례 바꿈 규칙 표(라)·손으로 옮긴 숨김 규칙·겹친 띠 자리 근거', () => {
  it('order·*-reverse 선언 = ORDER 표(판정·까닭), *-reverse 0 — 보이는 차례 ≠ DOM 차례 둘은 사용자 결정 거리', () => {
    const found = DECLS.filter((d) => d.prop === 'order' || /-reverse\b/.test(d.val)).map(line);
    expect(found.sort(), found.join('\n')).toEqual(ORDER.map((r) => r.rule).sort());
    expect(found.filter((l) => /-reverse/.test(l))).toEqual([]);
    expect(ORDER.map((r) => r.mark)).toEqual(['지킴', '결정 거리', '지킴', '지킴', '지킴', '지킴', '결정 거리']);
    for (const r of ORDER) expect(r.why.length, r.rule).toBeGreaterThan(20);
  });

  it('shown()이 옮긴 숨김 규칙과 겹친 띠 자리 근거(VIS)가 스타일시트에 그대로 있다', () => {
    const miss = [...HIDE.map(([m, s, p, v]) => [m, s, p, v, '숨김'] as const), ...VIS].filter(([m, s, p, v]) => !has(m, s, p, v)).map(([m, s, p, v, w]) => `${w}: ${m} ⟩ ${s} ⟩ ${p}: ${v}`);
    expect(miss, miss.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — consistent321 꼴). 간섭 검사는 받기만 한다(검사 중 상태로 남음) */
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
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}
/** 조건을 마감(10 s) 안에서 기다린다(ci-guard 13번) */
async function until(what: string, ok: () => boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`기다림 끝: ${what}`);
    await sleep(5);
  }
}
const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

/** 폭 둘: 넓은 화면 마우스 ↔ 휴대폰 세로 손가락(앱이 듣는 질의 셋 — app.ts NARROW·PHONE·COARSE) */
type Width = 'wide' | 'phone';
let W: Width = 'wide';
const MQ: Record<string, Record<Width, boolean>> = {
  '(max-width: 759.98px)': { wide: false, phone: true },
  '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)': { wide: false, phone: true },
  '(pointer: coarse)': { wide: false, phone: true },
};
type Fn = (e: { matches: boolean; media: string }) => void;
const mqls: { media: string; fns: Set<Fn> }[] = [];
function fakeMatchMedia(media: string): unknown {
  const fns = new Set<Fn>();
  mqls.push({ media, fns });
  return {
    media,
    get matches(): boolean {
      return MQ[media]?.[W] ?? false;
    },
    addEventListener: (_: string, f: Fn) => fns.add(f),
    removeEventListener: (_: string, f: Fn) => fns.delete(f),
    addListener: (f: Fn) => fns.add(f),
    removeListener: (f: Fn) => fns.delete(f),
  };
}

/** 그 폭에서 보이는지(숨김·aria-hidden·HIDE 표의 폭 전용 규칙 — 조상까지) */
function shown(el: Element): boolean {
  const phone = W === 'phone';
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
    if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true') return false;
    if (e.matches('.toolbar .narrow-only') && !phone) return false;
    if (e.matches('.toolbar .wide-only') && phone) return false;
    if (e.matches('.tree-more-btn') && !phone) return false;
    if (phone && e.matches('.tree-tools > .btn:not(.tree-more-btn)') && e.parentElement?.querySelector(':scope > .tree-more-btn')) return false;
    if (e.matches('.measure-bar') && !phone && !e.matches('.measuring, .multi')) return false;
    if (e.matches('.coarse-only') && !phone) return false;
    if (e.matches('.fine-only') && phone) return false;
  }
  return true;
}

/** 되풀이해 나오는 묶음(이름, 담는 칸) — 담는 칸이 그 폭에서 숨었으면 그 관찰에서 뺀다 */
const GROUPS: [string, string][] = [
  ['제목 막대 단추', '.title-actions'],
  ['도구 막대', '.toolbar'],
  ['패널 머리(탭·닫기)', '.panel-head'],
  ['나무 도구 줄', '.tree-tools'],
  ['모델 트리 줄 단추', '.tree-row'],
  ['측정 띠·고른 부품 카드', '.measure-bar'],
  ['단면 막대', '.section-bar'],
  ['분해 막대', '.explode-bar'],
  ['격리 띠', '.iso-bar'],
  ['알림', '.toasts'],
];
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex], [role="tab"]';
/** 앱 필드 → 열쇠(이름이 상태마다 바뀌는 띠 단추 — ✕ 「측정 끝내기」·「고르기 풀기」 등) */
const FIELDS = ['measureLock', 'measureClear', 'selFit', 'selProps', 'selMulti', 'selMore', 'faceLook', 'faceCut', 'measureClose', 'isoOff'] as const;
const fieldKey = new Map<Element, string>();
/** 항목 열쇠: 앱 필드 → data-tool → id → 원문 aria-label → 보이는 글 → 말풍선(한국어 화면 그대로 — 번역 글이 아님) */
function keyOf(el: HTMLElement): string {
  return fieldKey.get(el) ?? (el.dataset.tool ? `tool:${el.dataset.tool}` : el.id || el.getAttribute('aria-label') || norm(el.textContent) || el.getAttribute('title') || String(el.className));
}

interface Seen {
  group: string;
  where: string;
  keys: string[];
}
const seen: Seen[] = [];
const wheres = new Set<string>();
/** 지금 화면의 묶음마다 보이는 항목 열쇠(DOM 차례) */
function snap(state: string): void {
  const where = `${W === 'wide' ? '넓은' : '휴대폰'}·${state}`;
  wheres.add(where);
  for (const [group, sel] of GROUPS) {
    const box = document.querySelector<HTMLElement>(sel);
    if (!box || !shown(box)) continue;
    const keys = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown).map(keyOf);
    if (keys.length) seen.push({ group, where, keys });
  }
  const bar = document.querySelector('.statusbar');
  if (bar) seen.push({ group: '상태 줄', where, keys: [...bar.children].filter(shown).map((c) => c.classList[0] ?? c.localName) });
}
/** 열린 메뉴(이름표 — 원문)를 묶음 「메뉴 이름」으로 */
function menuSnap(state: string): string[] {
  const m = [...document.querySelectorAll<HTMLElement>('.menu[role="menu"]')].at(-1);
  if (!m) throw new Error(`메뉴 없음: ${state}`);
  const keys = [...m.querySelectorAll<HTMLElement>('[role^="menuitem"]')].map((x) => norm(x.querySelector('.menu-label')?.textContent ?? x.textContent));
  const where = `${W === 'wide' ? '넓은' : '휴대폰'}·${state}`;
  wheres.add(where);
  seen.push({ group: `메뉴 ${m.getAttribute('aria-label')}`, where, keys });
  return keys;
}
const item = (label: string): HTMLElement => {
  const m = [...document.querySelectorAll<HTMLElement>('.menu[role="menu"]')].at(-1)!;
  const x = [...m.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((b) => norm(b.querySelector('.menu-label')?.textContent ?? b.textContent) === label);
  if (!x) throw new Error(`메뉴 항목 없음: ${label}`);
  return x;
};

/** 두 항목의 앞뒤가 관찰마다 같은지 — 다르면 어긴 쌍(처음 본 곳 ↔ 다른 곳). 같은 열쇠가 되풀이되면 처음 자리 */
function conflicts(list: { where: string; keys: string[] }[]): string[] {
  const first = new Map<string, { ab: boolean; where: string }>();
  const bad = new Set<string>();
  for (const s of list) {
    const keys = [...new Set(s.keys)];
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++) {
        const [a, b] = [keys[i]!, keys[j]!];
        const [x, y, ab]: [string, string, boolean] = a < b ? [a, b, true] : [b, a, false];
        const k = `${x} | ${y}`;
        const f = first.get(k);
        if (!f) first.set(k, { ab, where: s.where });
        else if (f.ab !== ab) bad.add(`「${x}」·「${y}」: ${f.where} ${f.ab ? '앞' : '뒤'} ↔ ${s.where} ${ab ? '앞' : '뒤'}`);
      }
  }
  return [...bad];
}

/** 휴대폰 「보기 설정」 항목 → 넓은 도구 막대 data-tool(PNG 저장은 넓은 화면 내보내기 메뉴 안 — 막대에 없음) */
const MORE_TOOL: Record<string, string> = { '고른 부품 보기': 'focus', '원근 투영': 'perspective', '평행 투영': 'perspective', '그리기 모드…': 'shade', 격자: 'grid', '뷰 큐브': 'cube', 좌표축: 'axes', 'PNG 저장': 'png', '내보내기…': 'image' };
/** 고른 부품 카드 필드·작업 메뉴 항목 → 같은 명령 */
const CARD_FIELD: Record<string, string> = { selFit: 'fit-sel', selProps: 'props', selMulti: 'multi', faceLook: 'look', faceCut: 'cut' };
const CARD_MENU: Record<string, string> = { '맞춰 보기': 'fit-sel', 속성: 'props', '여러 개 고르기': 'multi', '정면으로 보기': 'look', '이 면으로 자르기': 'cut', '축을 지나게 자르기': 'cut' };
/** 같은 명령을 옮겨 담는 묶음(묶음 → 항목 열쇠를 명령 열쇠로 — null은 견주지 않음) */
const MOVED: { id: string; groups: Record<string, (k: string) => string | null> }[] = [
  { id: '넓은 도구 막대 ↔ 휴대폰 「보기 설정」', groups: { '도구 막대': (k) => k.replace(/^tool:/, ''), '메뉴 보기 설정': (k) => MORE_TOOL[k] ?? null } },
  {
    id: '고른 부품 카드 ↔ 작업 메뉴·그 밖의 작업',
    groups: { '측정 띠·고른 부품 카드': (k) => CARD_FIELD[k] ?? null, '메뉴 작업 메뉴': (k) => CARD_MENU[k] ?? k, '메뉴 그 밖의 작업': (k) => CARD_MENU[k] ?? k },
  },
  { id: '나무 도구 줄 ↔ ⋯ 메뉴', groups: { '나무 도구 줄': (k) => (k === '나무 도구' ? null : k), '메뉴 나무 도구': (k) => k } },
  // KNOWN(판단): 「끔」(메뉴 맨 위 라디오) ↔ 「단면 끄기」(막대 끝 ✕ — 모든 띠 ✕가 끝)는 견주지 않는다
  {
    id: '단면 메뉴 ↔ 단면 막대 축',
    groups: { '메뉴 단면 보기': (k) => /^[XYZ] 단면/.exec(k)?.[0]?.[0]?.toLowerCase() ?? null, '단면 막대': (k) => (/^[XYZ]$/.test(k) ? k.toLowerCase() : null) },
  },
];

/** 표(메시지에 함께 — 고치기 전 실패 출력으로 셈을 읽는다) */
function table(): string {
  const groups = [...new Set(seen.map((s) => s.group))];
  return [`관찰 꼴 ${wheres.size} · 묶음 ${groups.length} · 관찰 ${seen.length}`, ...groups.map((gr) => `${gr}: ${[...new Set(seen.filter((s) => s.group === gr).map((s) => s.keys.join(' › ')))].join(' ‖ ')}`)].join('\n');
}

describe('329차 실제 앱: 묶음 차례가 상태·폭·문서마다 같고(나)(다)(마), 겹친 띠 DOM 차례 = 보이는 위아래(라)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { panel: { setTab(t: PanelTab): void }; themeBtn: HTMLElement } => app as unknown as { panel: { setTab(t: PanelTab): void }; themeBtn: HTMLElement };
  const tool = (t: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool="${t}"]`)!;
  let overlays: string[] = [];
  async function setWidth(w: Width): Promise<void> {
    W = w;
    // 값이 바뀐 질의(MQ — 앱이 듣는 셋)만 알린다(브라우저와 같이). 지금 목록의 사본을 돈다 — 듣개가 새 질의를 만들면(코어의 화소 비율 질의 꼴) 늘어나는 목록을 끝없이 돌았다
    for (const { media, fns } of [...mqls]) if (MQ[media]) for (const f of [...fns]) f({ matches: MQ[media]![w], media });
    await settle();
  }

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(consistent321과 같은 목록)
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
    W = 'wide';
    app = new StepApp(root);
    for (const f of FIELDS) fieldKey.set((app as unknown as Record<string, HTMLElement>)[f]!, f);
    await app.start();
    await settle();
    snap('시작 화면');
    inner().themeBtn.click();
    menuSnap('시작 화면');
    closeMenu();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    overlays = [...root.querySelector('.view')!.children].map((c) => c.classList[0] ?? '').filter((c) => VISUAL.includes(c));
    // ── 넓은 화면 ──
    snap('연 화면(조립·PMI)');
    for (const t of ['views', 'shade', 'section', 'pick', 'image']) {
      tool(t).click();
      menuSnap('연 화면');
      closeMenu();
    }
    inner().themeBtn.click();
    menuSnap('연 화면');
    closeMenu();
    app.openContextMenu(10, 10);
    menuSnap('고른 것 없음');
    closeMenu();
    app.setSectionAxis('x');
    await settle();
    snap('단면 켬');
    tool('section').click();
    menuSnap('단면 켬');
    closeMenu();
    app.toggleMeasure(true);
    await settle();
    snap('측정 중');
    app.toast('열기를 취소했습니다.', 'error', 60_000, { label: '다시 시도', run: () => {} });
    await settle();
    snap('측정 중·오류 알림');
    app.toggleMeasure(false);
    app.runInterference();
    await settle();
    snap('간섭 검사');
    inner().panel.setTab('pmi');
    await settle();
    snap('PMI 탭');
    inner().panel.setTab('tree');
    app.selectKey('0');
    await settle();
    snap('고른 것');
    app.openContextMenu(10, 10);
    menuSnap('고른 것');
    closeMenu();
    app.isolateSelection('hide');
    await settle();
    snap('격리');
    app.unisolate();
    app.toggleMultiPick(true);
    await settle();
    snap('여러 개 고르기');
    app.toggleMultiPick(false);
    app.toggleExplode(true);
    await until('분해 막대', () => !!root.querySelector('.explode-undo'));
    await settle();
    snap('분해');
    app.toggleExplode(false);
    app.togglePanel(false);
    await settle();
    snap('패널 닫힘');
    // ── 휴대폰(바뀜 알림 — 앱이 패널을 닫는다) ──
    await setWidth('phone');
    snap('고른 것·패널 닫힘');
    tool('sliders').click();
    menuSnap('보기 설정');
    item('그리기 모드…').click();
    menuSnap('보기 설정 → 그리기 모드…');
    closeMenu();
    tool('sliders').click();
    item('내보내기…').click();
    menuSnap('보기 설정 → 내보내기…');
    closeMenu();
    // 손가락 기기 작업 메뉴는 more 항목을 「그 밖의 작업…」으로 접는다(ctxmenu.ts foldMenu)
    app.openContextMenu(10, 10);
    menuSnap('고른 것');
    item('그 밖의 작업…').click();
    menuSnap('고른 것 → 그 밖의 작업…');
    closeMenu();
    app.togglePanel(true);
    await settle();
    snap('패널 열림');
    root.querySelector<HTMLElement>('.tree-more-btn')!.click();
    menuSnap('나무 ⋯');
    closeMenu();
    app.toggleMultiPick(true);
    await settle();
    snap('여러 개 고르기');
    app.toggleMultiPick(false);
    app.toggleMeasure(true);
    await settle();
    snap('측정 중·오류 알림');
    app.toggleMeasure(false);
    app.setSectionAxis('y');
    app.toggleExplode(true);
    await settle();
    snap('단면·분해');
    app.toggleExplode(false);
    app.setSectionAxis(null);
    // ── 한 부품 문서(PMI·레이어·간섭 검사 없음) — 두 폭 ──
    const w = new StepText();
    w.product('one', [cube(w, 10).solid], w.context());
    const bytes = w.bytes('one.stp');
    // jsdom File은 조각 읽기가 없어 파일 꼴만 흉내 낸다(extremes265 fileOf 꼴)
    const file = { name: 'one.stp', size: bytes.length, type: '', lastModified: 0, arrayBuffer: async () => bytes.slice().buffer, slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }) } as unknown as File;
    if (!(await app.openFile(file, false))) throw new Error(`한 부품 문서가 열리지 않음: ${norm(root.querySelector('.toasts')?.textContent)}`);
    await settle();
    snap('한 부품 문서');
    await setWidth('wide');
    app.togglePanel(true);
    await settle();
    snap('한 부품 문서');
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    app?.clearInterference();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    W = 'wide';
  });

  it('(가) 묶음 목록: 열두 묶음 이상·메뉴 일곱 이상을 두 폭·스무 꼴 넘게 보았다(빈 관찰 없음)', () => {
    const groups = new Set(seen.map((s) => s.group));
    const bad: string[] = [];
    for (const [gr] of GROUPS) if (!groups.has(gr)) bad.push(`못 본 묶음: ${gr}`);
    for (const m of ['메뉴 표준 뷰', '메뉴 그리기 모드', '메뉴 단면 보기', '메뉴 고르기', '메뉴 내보내기', '메뉴 앱 설정', '메뉴 작업 메뉴', '메뉴 보기 설정', '메뉴 그 밖의 작업', '메뉴 나무 도구']) if (!groups.has(m)) bad.push(`못 본 메뉴: ${m}`);
    if (![...wheres].some((x) => x.startsWith('넓은')) || ![...wheres].some((x) => x.startsWith('휴대폰'))) bad.push('폭 둘을 다 보지 못함');
    if (wheres.size < 20) bad.push(`관찰 꼴 ${wheres.size}(스물 이상)`);
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table()}`).toEqual([]);
  });

  it('(나)(다)(마) 묶음마다 남은 항목끼리 앞뒤가 모든 상태·폭·문서에서 같다(빠지고 더해지는 것은 지킴)', () => {
    const bad: string[] = [];
    for (const gr of new Set(seen.map((s) => s.group))) for (const c of conflicts(seen.filter((s) => s.group === gr))) bad.push(`${gr} — ${c}`);
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table()}`).toEqual([]);
  });

  it('(다) 같은 명령을 옮겨 담는 묶음(넓은 도구 막대 ↔ 보기 설정, 카드 ↔ 작업 메뉴·접힌 메뉴, 나무 도구 ↔ ⋯, 단면 메뉴 ↔ 막대 축)도 명령 차례가 같다', () => {
    const bad: string[] = [];
    for (const mv of MOVED) {
      const list = seen
        .filter((s) => s.group in mv.groups)
        .map((s) => ({ where: `${s.group}(${s.where})`, keys: s.keys.map((k) => mv.groups[s.group]!(k)).filter((k): k is string => !!k) }));
      if (new Set(list.map((l) => l.where.split('(')[0])).size < Object.keys(mv.groups).length) bad.push(`${mv.id}: 묶음을 다 보지 못함`);
      for (const c of conflicts(list)) bad.push(`${mv.id} — ${c}`);
    }
    // KNOWN(판단 — 지금 꼴 고정): 단면 메뉴는 「끔」이 맨 위, 단면 막대는 「단면 끄기」가 끝
    const sectionMenu = seen.find((s) => s.group === '메뉴 단면 보기')?.keys ?? [];
    const sectionBar = seen.find((s) => s.group === '단면 막대')?.keys ?? [];
    if (sectionMenu[0] !== '끔' || sectionBar.at(-1) !== '단면 끄기') bad.push(`KNOWN 바뀜: 단면 메뉴 ${sectionMenu.join(' › ')} / 단면 막대 ${sectionBar.join(' › ')}`);
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table()}`).toEqual([]);
  });

  it('(라) 3D 보기 위 겹친 띠의 DOM 차례 = 보이는 위아래(단면 막대 → 위 띠 묶음 → 알림 칸 → 측정 띠) — Tab이 화면을 거스르지 않는다', () => {
    expect(overlays, `DOM ${overlays.join(' › ')} / 보이는 위아래 ${VISUAL.join(' › ')}\n— 표 —\n${table()}`).toEqual(VISUAL);
  });
});
