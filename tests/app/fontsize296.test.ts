// @vitest-environment jsdom
/**
 * 296차(브라우저 글꼴 크기 설정 — 재발 막기): 눈이 어두운 사용자는 브라우저 「최소 글꼴 크기」(크롬 글꼴 맞춤 설정·파이어폭스 — 16·20·24px)를 정한다.
 * 그러면 px로 적은 작은 글(9~14px)도 그 크기로 커지는데(확대와 달리 칸의 px 크기는 그대로) 높이를 px로 못 박은 글 칸은 글이 칸 밖으로 넘쳐 잘리거나 겹친다.
 * styles.css 규칙을 환경 셋(238차 꼴 — 넓은 화면 1280 마우스·320px 마우스 창·휴대폰 390 손가락)의 미디어 조건으로 덮어 읽고, 글 칸의 못 박은 높이
 * (height·max-height px, px 줄 높이 — font 줄임 꼴 포함)마다 커진 줄 높이(max(글 크기, 최소 글꼴) × 줄 높이 — 숫자, 정하지 않으면 물려받은 1.45,
 * font 줄임 꼴에 줄 높이가 없거나 px 줄 높이면 normal ≈ 1.2)가 칸 안 높이(max(height, min-height) − 위아래 여백·테두리, 또는 px 줄 높이)를 넘는지 셈한다
 * (리드 판정 근거) — 넘는 칸 목록 전체를 메시지로. 표 밖 새 못 박은 높이(글 칸인지 모름)도 잡는다. jsdom은 배치를 하지 않아 크기는 규칙 손셈이다.
 * 296차 고침: 못 박은 높이 → 최소 높이(.btn·.btn.small·.toolbar .btn·.tab·.tree-search·.explode-num·.section-num — 기본 13px 내용 높이가 옛 높이보다 작아
 * 칸 크기 그대로, 부모가 늘이지 않음), px 줄 높이 → 같은 값의 숫자·여백(.chip·.mb-hover·.menu kbd), 대화 상자·속성 줄 값 칸 최소 폭(.dlg-row — 커진 이름이
 * 값 칸을 0px로 굶겼다). 기본 글꼴 크기 설정(뿌리 글 크기)은 px 글이라 따르지 않는다 — 사용자 결정 거리(README 296차).
 * styles.css와 src/app의 app.ts·panel.ts·panelview.ts·pmiview.ts·imagedlg.ts·keysnap.ts·resize.ts를 소스 글로 읽는다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { selectRow } from '../../src/app/dialog';
import { closeMenu, openMenu } from '../../src/app/menu';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('src/app/styles.css');
const src = (f: string): string => read(`src/app/${f}`);

// ───────────────────────── 스타일시트 규칙(환경마다 — 238차 꼴) ─────────────────────────

type Env = 'wide' | 'narrow' | 'phone';
const ENVS: Record<Env, { pointer: 'fine' | 'coarse'; width: number; height: number }> = {
  wide: { pointer: 'fine', width: 1280, height: 800 },
  narrow: { pointer: 'fine', width: 320, height: 256 },
  phone: { pointer: 'coarse', width: 390, height: 844 },
};
const ENV_NAMES = Object.keys(ENVS) as Env[];

function feature(f: string, env: Env): boolean {
  if (f.trim() === 'screen' || f.trim() === 'print') return f.trim() === 'screen';
  const m = /^\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)$/.exec(f.trim());
  if (!m) throw new Error(`모르는 미디어 조건: ${f}`);
  const e = ENVS[env];
  const v = m[2]!;
  switch (m[1]) {
    case 'max-width':
      return e.width <= parseFloat(v);
    case 'min-width':
      return e.width >= parseFloat(v);
    case 'max-height':
      return e.height <= parseFloat(v);
    case 'pointer':
      return e.pointer === v;
    case 'forced-colors':
      return v === 'none';
    case 'prefers-reduced-motion':
      return v === 'no-preference';
    // 312차: 투명도 줄이기 덩이(바탕만 — 보통 설정 아님)
    case 'prefers-reduced-transparency':
      return v === 'no-preference';
    case 'display-mode':
      return v === 'browser';
  }
  throw new Error(`모르는 미디어 조건: ${f}`);
}
function media(text: string, env: Env): boolean {
  return text.split(',').some((q) => {
    let s = q.trim();
    const not = s.startsWith('not ');
    if (not) s = s.slice(4);
    const ok = s
      .split(/\s+and\s+/)
      .filter((p) => p.trim() !== 'all')
      .every((p) => feature(p, env));
    return not ? !ok : ok;
  });
}

type Decl = Record<string, string>;
type Rules = Map<string, Decl>;
function parse(css: string): { media: string | null; sels: string[]; decl: Decl }[] {
  const out: { media: string | null; sels: string[]; decl: Decl }[] = [];
  let at: string | null = null;
  let sel: string | null = null;
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)([{}])/g)) {
    const head = m[1]!.trim();
    if (m[2] === '{') {
      if (head.startsWith('@media')) at = head.slice(6).trim();
      else sel = head;
    } else if (sel === null) at = null;
    else {
      const decl: Decl = {};
      for (const d of head.split(';')) {
        const i = d.indexOf(':');
        if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      out.push({ media: at, sels: sel.split(',').map((s) => s.replace(/\s+/g, ' ').trim()), decl });
      sel = null;
    }
  }
  return out;
}
function envRules(css: string): Record<Env, Rules> {
  const sheet = parse(css);
  const of = (env: Env): Rules => {
    const out: Rules = new Map();
    for (const r of sheet) if (r.media === null || media(r.media, env)) for (const s of r.sels) out.set(s, { ...out.get(s), ...r.decl });
    return out;
  };
  return { wide: of('wide'), narrow: of('narrow'), phone: of('phone') };
}
const RULES = envRules(CSS);

const bare = (v: string | undefined): string => (v ?? '').replace(/\s*!important\s*$/, '').trim();
const PX = /^-?[\d.]+px$/;
const px = (R: Rules, sel: string, p: string): number => (PX.test(bare(R.get(sel)?.[p])) ? parseFloat(bare(R.get(sel)?.[p])) : NaN);
/** font 줄임 꼴: 글 크기와(있으면) 줄 높이 */
const FONT = /(?:^|\s)([\d.]+)px(?:\s*\/\s*([\d.]+(?:px)?))?(?:\s|$)/;
/** 글 크기(규칙의 font-size·font 줄임 꼴, 없으면 물려받는 값 d) */
function size(R: Rules, sel: string, d: number): number {
  const v = px(R, sel, 'font-size');
  if (!Number.isNaN(v)) return v;
  const f = FONT.exec(bare(R.get(sel)?.font));
  return f ? parseFloat(f[1]!) : d;
}
/** 줄 높이: 숫자(n) 또는 px — 정하지 않으면 undefined(물려받음), font 줄임 꼴에 줄 높이가 없으면 normal(1.2) */
function lineOf(d: Decl | undefined): { n?: number; px?: number } | undefined {
  const lh = bare(d?.['line-height']);
  if (lh) return PX.test(lh) ? { px: parseFloat(lh) } : lh === 'normal' ? { n: 1.2 } : { n: parseFloat(lh) };
  const f = FONT.exec(bare(d?.font));
  if (!f) return undefined;
  if (!f[2]) return { n: 1.2 };
  return PX.test(f[2]) ? { px: parseFloat(f[2]) } : { n: parseFloat(f[2]) };
}
/** 위아래 여백 합(padding 줄임 꼴, padding-block 줄임 꼴이 뒤에 오면 그것 — 이 스타일시트는 낱 속성을 같은 규칙에 섞지 않는다) */
function padY(d: Decl | undefined): number {
  const block = bare(d?.['padding-block']);
  if (block) {
    const b = block.split(/\s+/).map((x) => parseFloat(x) || 0);
    return (b[0] ?? 0) + (b[1] ?? b[0] ?? 0);
  }
  const p = bare(d?.padding).split(/\s+/).map((x) => parseFloat(x) || 0);
  return (p[0] ?? 0) + (p[2] ?? p[0] ?? 0);
}
/** 화면 읽기 전용 1px·clip 꼴(보이는 글이 아님) */
const srOnly = (d: Decl): boolean => bare(d.clip).startsWith('rect') && bare(d.height) === '1px';

// ───────────────────────── 글 칸 표(.runtime/r296 progress.md 표 — README 개발 절 296차 문단) ─────────────────────────

/** text 글 칸(셈) · notext 글 없음(아이콘·선·밀대·손잡이) · inline 줄 안 칸(테두리가 글 크기를 따름 — px 줄 높이는 줄 상자 몫) */
type Kind = 'text' | 'notext' | 'inline';
interface Cell {
  sels: string[];
  kind: Kind;
  text: string;
  /** 글 크기(규칙에 없으면 물려받는 값) */
  font?: (R: Rules) => number;
  /** 위아래 테두리 합 */
  border?: number;
  why: string;
  /** 296차가 고친 칸 */
  fixed?: boolean;
}
const F13 = (sel: string) => (R: Rules) => size(R, sel, 13);
const CELLS: Cell[] = [
  { sels: ['.btn'], kind: 'text', text: '단추 이름(제목 막대·여는 중 취소·그림 저장)', font: F13('.btn'), border: 2, why: '한 줄(nowrap) — 296차 최소 높이 30', fixed: true },
  { sels: ['.btn.small'], kind: 'text', text: '작은 단추(나무·표 도구·결과 지우기·더 보기·저장된 보기·알림 동작)', font: F13('.btn.small'), border: 2, why: '한 줄 12px — 296차 최소 높이 24', fixed: true },
  { sels: ['.btn.large'], kind: 'text', text: '시작 화면 큰 단추', font: F13('.btn.large'), border: 2, why: '한 줄 14px — 40(안 38) ≥ 24 × 1.45' },
  { sels: ['.toolbar .btn'], kind: 'text', text: '도구 막대 단추 이름(1260px 이상)', font: F13('.toolbar .btn'), border: 2, why: '한 줄 + 막대 overflow-y hidden — 296차 최소 높이 32', fixed: true },
  { sels: ['.title-actions .btn'], kind: 'text', text: '제목 막대 단추(손가락 44)', font: F13('.title-actions .btn'), border: 2, why: '한 줄' },
  { sels: ['.tab'], kind: 'text', text: '패널 탭', font: F13('.tab'), border: 2, why: '한 줄 + 탭 줄 굴림 칸이 자름(아래 테두리 2) — 296차 최소 높이 36', fixed: true },
  { sels: ['.titlebar'], kind: 'text', text: '앱 이름·문서 이름(제목 막대)', font: (R) => size(R, '.brand', 15), border: 1, why: '한 줄 — 앱 이름 15·14·13px, 문서 이름 말줄임' },
  { sels: ['.tree-search'], kind: 'text', text: '이름 거르기 입력', font: (R) => size(R, '.tree-filter', 13), border: 2, why: '입력 칸이 자름 — 296차 최소 높이 30(입력은 늘여 채움)', fixed: true },
  { sels: ['.mb-btn'], kind: 'text', text: '측정 띠·고른 부품 카드·격리 띠 단추', font: F13('.mb-btn'), border: 2, why: '한 줄 — 38(안 36) ≥ 24 × 1.45' },
  { sels: ['.explode-num'], kind: 'text', text: '분해 거리 칸', font: F13('.explode-num'), border: 2, why: '입력 칸 — 296차 최소 높이 26', fixed: true },
  {
    sels: ['.section-num'],
    kind: 'text',
    text: '단면 위치 칸',
    font: (R) => size(R, '.section-num', size(R, '.section-val', size(R, '.section-bar', 13))),
    border: 2,
    why: '입력 칸(단면 막대 12px·좁은 값 칸 11px·손가락 16px) — 296차 최소 높이 26',
    fixed: true,
  },
  { sels: ['.chip'], kind: 'text', text: '나무·PMI·간섭·레이어 칩(수·숨김·안에 듦)', font: F13('.chip'), why: 'px 줄 높이 18 — PMI 의미 표는 .vgrid-row span이 자름, 296차 숫자 1.2 + 여백 2.4px', fixed: true },
  { sels: ['.mb-hover'], kind: 'text', text: '측정 띠 스냅 이름', font: F13('.mb-hover'), why: 'px 줄 높이 20 — 휴대폰은 줄 바꿈이라 줄끼리 겹침, 296차 1.6667', fixed: true },
  { sels: ['.menu kbd'], kind: 'text', text: '메뉴 키 글(메뉴 항목 flex의 자식 — 블록 칸)', font: F13('.menu kbd'), why: 'font 줄임 꼴 px 줄 높이 16 — 296차 1.4546', fixed: true },
  { sels: ['.key-help kbd'], kind: 'inline', text: '키 도움말 표 키 글(th 안 줄 안 칸)', why: '테두리는 글 크기를 따르고 px 줄 높이는 th 줄(1.45) 안 — 겹치지 않음' },

  { sels: ['.icon-btn', '.explode-bar > .icon-btn', '.recent .recent-del'], kind: 'notext', text: '아이콘 단추', why: '아이콘 — 이름은 말풍선·aria-label' },
  { sels: ['.language-trigger', '.titlebar .language-trigger'], kind: 'notext', text: '언어 단추(지구 아이콘)', why: '아이콘' },
  { sels: ['.twisty', '.eye'], kind: 'notext', text: '나무 펼침·눈', why: '아이콘' },
  { sels: ['.tool-sep', '.menu-sep'], kind: 'notext', text: '구분선', why: '선' },
  { sels: ['.busy-bar'], kind: 'notext', text: '여는 중 진행 막대', why: '막대' },
  { sels: ['.section-slider', '.explode-slider', '.move-slider', '.cb-hit input'], kind: 'notext', text: '밀대·확인 칸', why: '입력 꼴(글 없음)' },
  { sels: ['.panel-resizer', '.panel-resizer::after'], kind: 'notext', text: '패널 크기 손잡이', why: '손잡이 막대' },
  { sels: ['.section-handle', '.aim-reticle'], kind: 'notext', text: '단면 손잡이·정밀 조준 십자선', why: '그림(svg)' },
  { sels: ['.tree-row.match .tree-name::before', '.tree-row.match .tree-name-gen::before'], kind: 'notext', text: '거르기에 맞은 줄 점', why: '점 6px' },
];
const KNOWN = new Map(CELLS.flatMap((c) => c.sels.map((s): [string, Cell] => [s, c])));
const MINS = [16, 20, 24] as const;

/** 못 박은 높이(height·max-height px, px 줄 높이)를 둔 칸 — 화면 읽기 전용 1px·clip 꼴과 숨긴 칸은 뺀다 */
function fixedSels(R: Rules): string[] {
  return [...R]
    .filter(([, d]) => !srOnly(d) && bare(d.display) !== 'none' && (PX.test(bare(d.height)) || PX.test(bare(d['max-height'])) || lineOf(d)?.px !== undefined))
    .map(([s]) => s);
}

/** 그 환경의 글 칸 셈: 칸 안 높이와 최소 글꼴마다 커진 줄 높이 */
function measure(R: Rules, c: Cell, sel: string): { inner: number; need: (m: number) => number } | null {
  const d = R.get(sel);
  if (!d || bare(d.display) === 'none') return null;
  const lh = lineOf(d);
  const font = c.font!(R);
  const fixedH = [px(R, sel, 'height'), px(R, sel, 'max-height')].filter((v) => !Number.isNaN(v));
  let inner: number;
  if (fixedH.length) inner = Math.max(...fixedH, px(R, sel, 'min-height') || 0) - padY(d) - (c.border ?? 0);
  else if (lh?.px !== undefined) inner = lh.px;
  else return null;
  return { inner, need: (m) => Math.max(font, m) * (lh?.n ?? (lh?.px !== undefined ? 1.2 : 1.45)) };
}

/** 넘치는 글 칸 목록 · 표 밖 못 박은 높이 */
function audit(R: Record<Env, Rules>): { over: string[]; missing: string[] } {
  const over: string[] = [];
  const missing: string[] = [];
  for (const env of ENV_NAMES)
    for (const s of fixedSels(R[env])) {
      const c = KNOWN.get(s);
      if (!c) {
        missing.push(`${env} ${s}`);
        continue;
      }
      if (c.kind !== 'text') continue;
      const x = measure(R[env], c, s);
      if (!x) continue;
      for (const m of MINS) if (x.need(m) > x.inner + 1e-9) over.push(`${env} ${s} 최소 글꼴 ${m}px: 줄 ${+x.need(m).toFixed(2)} > 칸 ${+x.inner.toFixed(2)}`);
    }
  return { over, missing };
}

/** 296차가 고친 칸의 옛 크기(기본 설정 생김새 — 넓은 화면·320 마우스 창) */
const OLD_HEIGHT: Record<string, number> = { '.btn': 30, '.btn.small': 24, '.toolbar .btn': 32, '.tab': 36, '.tree-search': 30, '.explode-num': 26, '.section-num': 26 };
const OLD_LINE: Record<string, number> = { '.chip': 18, '.mb-hover': 20, '.menu kbd': 16 };
/** 화면이 그리는 줄 높이(1/64px 단위 — 크롬 LayoutUnit) */
const snap = (v: number): number => Math.round(v * 64) / 64;

describe('296차: 최소 글꼴 크기(16·20·24px) — 글 칸 셈(넓은 화면 1280 마우스·320px 마우스 창·휴대폰 390 손가락)', () => {
  it('높이를 못 박은 글 칸은 커진 글의 줄 높이가 칸 안에 든다 — 넘치는 칸 없음, 표 밖 새 못 박은 높이 없음', () => {
    expect(audit(RULES)).toEqual({ over: [], missing: [] });
  });

  it('고친 칸은 기본 설정(13px·최소 글꼴 없음)에서 크기가 그대로다 — 최소 높이 = 옛 높이이고 기본 내용 높이가 그보다 작다, 숫자 줄 높이 = 옛 px', () => {
    const bad: string[] = [];
    for (const env of ['wide', 'narrow'] as const) {
      const R = RULES[env];
      for (const [sel, old] of Object.entries(OLD_HEIGHT)) {
        const c = KNOWN.get(sel)!;
        if (!Number.isNaN(px(R, sel, 'height'))) bad.push(`${env} ${sel} 못 박은 높이 남음`);
        if (px(R, sel, 'min-height') !== old) bad.push(`${env} ${sel} 최소 높이 ${R.get(sel)?.['min-height']} ≠ ${old}`);
        const content = c.font!(R) * (lineOf(R.get(sel))?.n ?? 1.45) + padY(R.get(sel)) + c.border!;
        if (!(content < old)) bad.push(`${env} ${sel} 기본 내용 ${content} ≥ ${old}`);
      }
      for (const [sel, old] of Object.entries(OLD_LINE)) {
        const lh = lineOf(R.get(sel));
        const line = c13(R, sel) * (lh?.n ?? NaN) + padY(R.get(sel));
        if (snap(line) !== old) bad.push(`${env} ${sel} 기본 칸 ${line} ≠ ${old}`);
      }
    }
    expect(bad).toEqual([]);
    // 손가락 기기 칸은 44 그대로(못 박은 높이 또는 최소 높이)
    for (const sel of Object.keys(OLD_HEIGHT)) expect(Math.max(px(RULES.phone, sel, 'height') || 0, px(RULES.phone, sel, 'min-height') || 0), sel).toBe(44);
  });

  it('칩은 커져도 나무 이름 줄·줄 최소 높이를 넘지 않는다 — 가상 목록(첫 줄로 잰 줄 높이)의 줄 높이가 칩 있는 줄과 같게 남는다', () => {
    const R = RULES.wide;
    const chip = (m: number) => Math.max(size(R, '.chip', 13), m) * lineOf(R.get('.chip'))!.n! + padY(R.get('.chip'));
    const row = (m: number) => Math.max(px(R, '.tree-row', 'min-height'), Math.max(13, m) * 1.45, px(R, '.twisty', 'height'));
    expect(MINS.filter((m) => chip(m) > row(m) + 1e-9).map((m) => `${m}px 칩 ${chip(m)} > 줄 ${row(m)}`)).toEqual([]);
    expect(MINS.map((m) => +chip(m).toFixed(2))).toEqual([24, 28.8, 33.6]);
    // 가상 목록은 처음 어림 rowH를 그린 첫 줄 높이로 다시 잰다(55차 — 글이 커지면 지켜보는 줄로 다시)
    expect(src('treeview.ts')).toMatch(/this\.ro\.observe\(\(this\.watched = first!\)\)/);
  });

  it('리드 덧붙임 — 최소 높이로 바꾼 칸의 부모는 늘이지 않는다(가운데 맞춤, 또는 늘여도 자식이 모두 같은 칸)', () => {
    const W = RULES.wide;
    for (const sel of ['.title-actions', '.toolbar', '.foot-sel', '.tree-more', '.explode-distance', '.section-val', '.tree-search']) expect(bare(W.get(sel)?.['align-items']), sel).toBe('center');
    // 늘이는 부모(기본 stretch)는 자식이 같은 칸 하나뿐이거나 모두 같은 칸
    expect(src('app.ts')).toMatch(/h\('div', \{ class: 'busy-actions' \}, cancel\)/);
    expect(src('imagedlg.ts')).toMatch(/h\('div', \{ class: 'dlg-actions' \}, btn\)/);
    // 603차: 간섭 쌍의 「CSV로 저장」은 목록 앞의 제 칸에 하나
    expect(src('panelview.ts')).toMatch(/h\('div', \{ class: 'tree-tools' \}, clear\)/);
    expect(src('panelview.ts')).toMatch(/h\('div', \{ class: 'tree-tools' \}, clashSaver\(d, host as Host\)\)/);
    expect(src('panel.ts')).toMatch(/const b = h\('button', \{ type: 'button', class: 'btn small', title \}, label\);/);
    expect(src('pmiview.ts')).toMatch(/class: 'btn small view-btn'/);
    // 거르기 입력은 칸 높이를 % 대신 늘임으로 채운다(최소 높이 칸은 높이가 정해지지 않아 100%가 auto가 된다 — 한 줄 flex 줄은 칸 최소 높이로 묶임)
    expect(W.get('.tree-filter')?.height).toBeUndefined();
    expect(bare(W.get('.tree-filter')?.['align-self'])).toBe('stretch');
    expect(bare(W.get('.tree-search')?.display)).toBe('flex');
    // 넓은 화면에서 .btn 최소 높이 30이 아이콘 단추 꼴 .btn(나무 "⋯")을 키우지 않는다 — 그 단추는 손가락 시트에서만 보인다(44)
    expect(bare(W.get('.tree-more-btn')?.display)).toBe('none');
  });

  it('대화 상자·속성 줄 값 칸은 커진 이름에 굶지 않는다 — 값 칸 최소 폭 ≥ 24(누를 자리), 기본 설정에서 값 칸이 그 폭 이상이던 화면은 그대로', () => {
    const cols = bare(RULES.wide.get('.dlg-row')?.['grid-template-columns']);
    const m = /^minmax\((\d+)px, auto\) minmax\((\d+)px, 1fr\)$/.exec(cols);
    expect(m, cols).not.toBeNull();
    const [labelMin, valueMin] = [Number(m![1]), Number(m![2])];
    const gap = parseFloat(bare(RULES.wide.get('.dlg-row')?.gap).split(/\s+/).at(-1)!);
    expect(valueMin).toBeGreaterThanOrEqual(24);
    // 가장 좁은 줄(속성 패널 최소 폭 − 테두리 1 − 묶음 여백 20 − 손가락 왼쪽 띠 15, 320 창 대화 상자 본문)에도 두 칸 최소가 든다
    const panelMin = Number(/export const PANEL_MIN = (\d+);/.exec(src('resize.ts'))![1]);
    for (const row of [panelMin - 1 - 20 - 15, 320 - 32 - 32 - 2]) expect(labelMin + gap + valueMin, `줄 ${row}`).toBeLessThanOrEqual(row);
    // 격자 셈(이름 칸 auto는 남는 폭을 먼저 받고 값 칸 1fr은 나머지): 값 칸 = 줄 − 틈 − min(max(이름 최소, 이름 글 폭), 줄 − 틈 − 값 최소)
    const value = (row: number, text: number, vmin: number) => row - gap - Math.min(Math.max(labelMin, text), row - gap - vmin);
    const changed: string[] = [];
    for (const row of [219, 254, 300, 358])
      for (let text = 0; text <= 500; text += 1) if (value(row, text, 0) >= valueMin && value(row, text, valueMin) !== value(row, text, 0)) changed.push(`${row}/${text}`);
    expect(changed).toEqual([]);
    // 24px 영어 「Material (parts without density)」(어림 384px)·일본어(264px): 휴대폰 시트 줄 300에서 옛 값 칸 0·24 → 48
    expect([value(300, 384, 0), value(300, 384, valueMin), value(300, 264, 0), value(300, 264, valueMin)]).toEqual([0, 48, 24, 48]);
  });
});

/** 기본 글 크기(13px 물려받음) */
const c13 = (R: Rules, sel: string): number => size(R, sel, 13);

describe('296차: 실제 칸 꼴(셈의 바탕)', () => {
  afterEach(() => {
    closeMenu();
    document.body.replaceChildren();
  });

  it('메뉴 키 글은 메뉴 항목(flex)의 자식이라 블록 칸 — px 줄 높이가 칸 높이였다(줄 안 칸이 아님)', () => {
    const anchor = document.createElement('button');
    document.body.append(anchor);
    openMenu(anchor, [{ label: '전체 보기', hint: 'F', run: () => {} }], '보기');
    const kbd = document.querySelector('.menu .menu-item > kbd');
    expect(kbd?.textContent).toBe('F');
    expect(kbd?.parentElement?.classList.contains('menu-item')).toBe(true);
    expect(bare(RULES.wide.get('.menu-item')?.display)).toBe('flex');
  });

  it('키 도움말 키 글은 th 안 줄 안 칸, 대화 상자 줄은 label.dlg-row > 이름 + 고르기(격자 두 칸)', () => {
    // 496차: 키 글은 chipText(k)(독일어 화면 Umschalt·Eingabe — 칸 꼴은 그대로 th 안 kbd)
    expect(src('keysnap.ts')).toMatch(/h\('th', \{ scope: 'row' \}, h\('kbd', \{ translate: 'no' \}, chipText\(k\)\)\)/);
    const row = selectRow('길이 단위', [['mm', 'mm']], 'mm', () => {});
    document.body.append(row);
    expect([...row.children].map((e) => `${e.tagName.toLowerCase()}.${e.className}`)).toEqual(['span.dlg-label', 'select.dlg-select']);
    expect(bare(RULES.wide.get('.dlg-row')?.display)).toBe('grid');
  });
});

describe('296차: 셈이 헛돌지 않는다', () => {
  it('옛 못 박은 높이·px 줄 높이는 넘치는 칸으로, 표 밖 새 못 박은 높이는 빠진 칸으로 잡는다', () => {
    const extra = envRules(`${CSS}\n.btn.small { height: 24px; }\n.chip { padding: 0 6px; line-height: 18px; }\n@media (max-width: 759.98px) { .new-cell { height: 20px; font-size: 12px; } }\n`);
    const r = audit(extra);
    expect(r.missing).toEqual(['narrow .new-cell', 'phone .new-cell']);
    expect(r.over.filter((s) => s.startsWith('wide '))).toEqual([
      'wide .btn.small 최소 글꼴 16px: 줄 23.2 > 칸 22',
      'wide .btn.small 최소 글꼴 20px: 줄 29 > 칸 22',
      'wide .btn.small 최소 글꼴 24px: 줄 34.8 > 칸 22',
      'wide .chip 최소 글꼴 16px: 줄 19.2 > 칸 18',
      'wide .chip 최소 글꼴 20px: 줄 24 > 칸 18',
      'wide .chip 최소 글꼴 24px: 줄 28.8 > 칸 18',
    ]);
    // 손가락 기기 .btn.small은 높이 44라 넘치지 않는다
    expect(r.over.filter((s) => s.startsWith('phone .btn.small'))).toEqual([]);
  });
});
