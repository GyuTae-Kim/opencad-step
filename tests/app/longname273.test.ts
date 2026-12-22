// @vitest-environment jsdom
/**
 * 273차(재발 막기): 파일에서 온 아주 긴 이름 넘침 — 부품·제품·몸체·자리 이름, PMI 이름·평면·값, 레이어 이름, 저장된 보기 이름, 파일 머리·스키마·길이 단위,
 * 경고 속 개체 이름, 파일·최근 문서 이름은 띄어쓰기 없이 아주 길 수 있다(라틴 200자 ASSEMBLY_PART_NO_…·한중일 300자·경로 꼴 C:\…\part.step·결합 문자·이모지).
 * 320 px 폭(1280 px 창 400% — WCAG 1.4.10)에서 (가) 이름 칸이 창보다 넓어져 패널 본문을 가로로 굴리게 하거나 위 칸에서 잘려 잃지 않고, (나) 잘라 보이는
 * 이름은 전체를 볼 길(말풍선·다른 칸)이 있고, (다) 가상 목록 줄(고정 줄 높이)은 줄을 바꾸지 않고 말줄임이며, (라) 이름이 든 글 틀의 뒤 글이 보이는지
 * (줄바꿈이면 그대로 — 자르면 말풍선이나 다른 길)(리드가 적어 둔 기준).
 * jsdom은 배치를 재지 않으니 판정은 CSS 글과 DOM 꼴로: 실제 앱(StepApp — 262차 filetext 꼴, 가짜 Worker가 같은 해석 함수로 해석한 뒤 파일 글 칸을 긴 이름으로)을
 * 둘러보며 긴 이름이 든 글 마디마다 그 요소와 조상에 styles.css 규칙을 맞춰(el.matches — 환경 셋의 미디어 조건, 중요도·구체성·차례, 물려받는 white-space·
 * overflow-wrap) 넘침 처리(말줄임·두 줄 자름·막대 안 굴림·줄바꿈)를 가르고, 칸이 줄어들 수 있는지(flex 자식 min-width — 넘침을 자르는 칸은 자동 최소 폭 0,
 * max-width·세로 flex 맞춤·absolute 폭 한도)를 본다. overflow-wrap: anywhere는 min-content 셈에 들어가 flex 자식의 min-width auto가 막지 않는다(CSS Text 3 §5.5).
 * 표(CELLS — README 개발 절 273차 문단·.runtime 표와 같은 id N1~N22) 밖 자리에 긴 이름이 들면 실패한다.
 * styles.css를 소스 글로 읽는다(ci-guard 12·17번 — 그 줄을 바꾸면 이 시험도). ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(262차 목록).
 * 13번: 기다림은 마감 안 DOM 조용함뿐.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productAt, productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, openMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const CSS = readFileSync(join(__dirname, '../../src/app/styles.css'), 'utf8');

// ───────────────────────── 스타일시트 규칙(238차 textspacing 꼴 — 환경 셋) ─────────────────────────

type Env = 'wide' | 'narrow' | 'phone';
const ENVS: Record<Env, { pointer: 'fine' | 'coarse'; width: number; height: number }> = {
  wide: { pointer: 'fine', width: 1280, height: 800 },
  narrow: { pointer: 'fine', width: 320, height: 256 },
  phone: { pointer: 'coarse', width: 320, height: 568 },
};
const ENV_NAMES = Object.keys(ENVS) as Env[];

/** 미디어 조건 하나가 그 환경에 맞는지 — 이 스타일시트가 쓰는 조건만(모르는 조건이면 멈춘다) */
function feature(f: string, env: Env): boolean {
  // 275차: 미디어 종류 — 이 시험의 환경은 모두 화면(인쇄 덩이는 맞지 않는다)
  if (f.trim() === 'screen' || f.trim() === 'print') return f.trim() === 'screen';
  const m = /^\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)$/.exec(f.trim());
  if (!m) throw new Error(`모르는 미디어 조건: ${f}`);
  const e = ENVS[env];
  const name = m[1]!;
  const v = m[2]!;
  if (name === 'max-width') return e.width <= parseFloat(v);
  if (name === 'min-width') return e.width >= parseFloat(v);
  if (name === 'max-height') return e.height <= parseFloat(v);
  if (name === 'pointer') return e.pointer === v;
  if (name === 'forced-colors') return v === 'none';
  if (name === 'prefers-reduced-motion') return v === 'no-preference';
  // 312차: 투명도 줄이기 덩이(바탕만 — 보통 설정 아님)
  if (name === 'prefers-reduced-transparency') return v === 'no-preference';
  if (name === 'display-mode') return v === 'browser';
  throw new Error(`모르는 미디어 조건: ${f}`);
}

/** 미디어 목록(쉼표 = 또는, and = 그리고, 앞 not = 뒤집기) */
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

interface Rule {
  media: string | null;
  sels: string[];
  decl: Record<string, string>;
}
/** 스타일시트 글 → 규칙 차례(주석 뺌, @media 한 겹, 선택자 낱낱 — 빈칸을 하나로) */
function parse(css: string): Rule[] {
  const out: Rule[] = [];
  let at: string | null = null;
  let sel: string | null = null;
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)([{}])/g)) {
    const head = m[1]!.trim();
    if (m[2] === '{') {
      if (head.startsWith('@media')) at = head.slice(6).trim();
      else sel = head;
    } else if (sel === null) at = null;
    else {
      const decl: Record<string, string> = {};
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

/** 넘침 처리를 가르는 데 쓰는 속성 */
const PROPS = new Set([
  'display',
  'position',
  'left',
  'right',
  'inset',
  'width',
  'max-width',
  'min-width',
  'flex',
  'flex-shrink',
  'flex-direction',
  'align-items',
  'align-self',
  'overflow',
  'overflow-x',
  'text-overflow',
  'white-space',
  'overflow-wrap',
  'word-wrap',
  'word-break',
  '-webkit-line-clamp',
  'line-clamp',
  'clip',
]);

/** 괄호를 모두 지운 글(:not(.x)·:has(…) 안의 클래스는 열쇠가 아니다) */
function unparen(s: string): string {
  let t = s;
  while (/\([^()]*\)/.test(t)) t = t.replace(/\([^()]*\)/g, '');
  return t;
}
/** 선택자의 마지막 겹(괄호 밖 결합자 뒤) */
function lastCompound(sel: string): string {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) start = i + 1;
  }
  return sel.slice(start);
}
/** 마지막 겹의 열쇠(첫 클래스 — 없으면 태그, 없으면 *): 요소마다 맞춰 볼 선언만 고른다 */
function keyOf(sel: string): string {
  const last = unparen(lastCompound(sel));
  const cls = /\.([\w-]+)/.exec(last);
  if (cls) return `.${cls[1]}`;
  const tag = /^([a-z][\w-]*)/i.exec(last);
  return tag ? tag[1]!.toLowerCase() : '*';
}
/** 구체성(근사 — :where는 0, :not·:is·:has는 안쪽 글로, :lang(x)의 x는 태그로 세지 않음) */
function specificity(sel: string): number {
  const s = sel
    .replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/:(lang|nth-[\w-]+)\([^)]*\)/g, ':$1')
    .replace(/:(?:not|is|has)\(/g, ' (');
  const a = (s.match(/#[\w-]+/g) ?? []).length;
  const b = (s.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) ?? []).length;
  const c = (s.replace(/\[[^\]]*\]/g, '').match(/(?:^|[\s>+~(])[a-z][\w-]*/gi) ?? []).length;
  return a * 10000 + b * 100 + c;
}

interface Decl {
  sel: string;
  /** 이기는 차례(중요도 → 구체성 → 규칙 차례) */
  prio: number;
  value: string;
}
/** 열쇠 → 속성 → 선언(이기는 차례) */
type Sheet = Map<string, Map<string, Decl[]>>;
function sheetOf(css: string, env: Env): Sheet {
  const out: Sheet = new Map();
  parse(css).forEach((r, order) => {
    if (r.media !== null && !media(r.media, env)) return;
    for (const sel of r.sels) {
      // 가짜 요소(::before 등)는 이름 칸이 아니다
      if (sel.includes('::')) continue;
      for (const [p, raw] of Object.entries(r.decl)) {
        if (!PROPS.has(p)) continue;
        const imp = /!important\s*$/.test(raw);
        const k = keyOf(sel);
        const byProp = out.get(k) ?? out.set(k, new Map()).get(k)!;
        const list = byProp.get(p) ?? byProp.set(p, []).get(p)!;
        list.push({ sel, prio: (imp ? 1e12 : 0) + specificity(sel) * 1e4 + order, value: raw.replace(/\s*!important\s*$/, '').trim() });
      }
    }
  });
  for (const byProp of out.values()) for (const list of byProp.values()) list.sort((x, y) => y.prio - x.prio);
  return out;
}

const UA_BLOCK = /^(DIV|P|SECTION|UL|OL|DL|DT|DD|H[1-6]|HEADER|FOOTER|MAIN|NAV|ASIDE|FORM|ARTICLE|BODY|HTML|FIGURE)$/;
/** 브라우저 기본 display */
function uaDisplay(el: Element): string {
  const t = el.tagName.toUpperCase();
  if (UA_BLOCK.test(t)) return 'block';
  if (t === 'LI') return 'list-item';
  if (t === 'TABLE') return 'table';
  if (t === 'TR') return 'table-row';
  if (t === 'TD' || t === 'TH') return 'table-cell';
  if (t === 'THEAD' || t === 'TBODY' || t === 'TFOOT') return 'table-row-group';
  if (/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t)) return 'inline-block';
  if (t === 'DIALOG') return (el as HTMLDialogElement).open ? 'block' : 'none';
  return 'inline';
}
/** flex·grid 자식과 absolute는 블록이 된다 */
const BLOCKIFY: Record<string, string> = { inline: 'block', 'inline-block': 'block', 'inline-flex': 'flex', 'inline-grid': 'grid', 'inline-table': 'table' };

/** 한 환경의 요소 스타일(이긴 선언 — 맞춤 결과는 같은 DOM 한 장 동안 환경 셋이 함께 쓴다) */
class Style {
  private readonly memo = new Map<Element, Map<string, string | undefined>>();
  constructor(
    private readonly sheet: Sheet,
    private readonly hits: Map<Element, Map<string, boolean>>,
  ) {}

  private matches(el: Element, sel: string): boolean {
    let m = this.hits.get(el);
    if (!m) this.hits.set(el, (m = new Map()));
    let v = m.get(sel);
    if (v === undefined) {
      try {
        v = el.matches(sel);
      } catch {
        v = false;
      }
      m.set(sel, v);
    }
    return v;
  }

  /** 그 요소에 이긴 선언(없으면 undefined) */
  own(el: Element, p: string): string | undefined {
    let m = this.memo.get(el);
    if (!m) this.memo.set(el, (m = new Map()));
    if (m.has(p)) return m.get(p);
    let best: Decl | undefined;
    for (const k of ['*', el.tagName.toLowerCase(), ...[...el.classList].map((c) => `.${c}`)])
      for (const d of this.sheet.get(k)?.get(p) ?? []) {
        if (best && best.prio >= d.prio) break;
        if (this.matches(el, d.sel)) {
          best = d;
          break;
        }
      }
    m.set(p, best?.value);
    return best?.value;
  }

  /** 물려받는 속성(white-space·overflow-wrap·word-break) */
  inherit(el: Element, p: string): string {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const v = this.own(e, p);
      if (v !== undefined && v !== 'inherit') return v;
    }
    return 'normal';
  }

  display(el: Element): string {
    let m = this.memo.get(el);
    if (!m) this.memo.set(el, (m = new Map()));
    const had = m.get('@display');
    if (had !== undefined) return had;
    const base = this.own(el, 'display') ?? uaDisplay(el);
    const pos = this.own(el, 'position');
    const p = el.parentElement;
    const pd = p ? this.display(p) : 'block';
    const blockify = base !== 'none' && base !== 'contents' && (pos === 'absolute' || pos === 'fixed' || /flex|grid/.test(pd));
    const d = blockify ? (BLOCKIFY[base] ?? base) : base;
    m.set('@display', d);
    return d;
  }
}

const ovX = (s: Style, el: Element): string => s.own(el, 'overflow-x') ?? (s.own(el, 'overflow') ?? 'visible').split(/\s+/)[0]!;
const noWrap = (s: Style, el: Element): boolean => /^(nowrap|pre)$/.test(s.inherit(el, 'white-space'));
const anywhere = (s: Style, el: Element): boolean => s.inherit(el, 'overflow-wrap') === 'anywhere' || /^break-(all|word)$/.test(s.inherit(el, 'word-break'));
const breakWord = (s: Style, el: Element): boolean => s.inherit(el, 'overflow-wrap') === 'break-word' || s.inherit(el, 'word-wrap') === 'break-word';
const maxW = (s: Style, el: Element): boolean => {
  const v = s.own(el, 'max-width');
  return !!v && v !== 'none';
};
/** 0·길이 — 자동 최소 폭(min-width: auto)이 아님 */
const minW = (s: Style, el: Element): boolean => {
  const v = s.own(el, 'min-width');
  return !!v && v !== 'auto' && !/content/.test(v);
};
/** 정한 폭(auto·max-content 꼴 아님) */
const definite = (v: string | undefined): boolean => !!v && v !== 'auto' && v !== 'none' && !/content/.test(v);
/** 스크롤 칸(hidden·auto·scroll — flex 자식이면 자동 최소 폭 0) */
const scroller = (s: Style, el: Element): boolean => /^(hidden|auto|scroll)$/.test(ovX(s, el));
function shrink(s: Style, el: Element): number {
  const fs = s.own(el, 'flex-shrink');
  if (fs !== undefined) return Number(fs);
  const f = s.own(el, 'flex');
  if (!f || f === 'auto' || f === 'initial') return 1;
  if (f === 'none') return 0;
  const t = f.split(/\s+/);
  return t.length >= 2 && /^[\d.]+$/.test(t[1]!) ? Number(t[1]) : 1;
}
/** 보이는지(display none·화면 읽기 전용 1px clip이 아님) */
function shown(s: Style, el: Element): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (s.display(e) === 'none') return false;
    if (s.own(e, 'clip') === 'rect(0 0 0 0)') return false;
  }
  return true;
}

/** 자리 이름(가장 가까운 클래스 있는 조상 > 태그.클래스) */
function desc(el: Element | null): string {
  if (!el) return '?';
  const cls = (e: Element): string => (typeof e.className === 'string' && e.className ? `.${e.className.split(' ')[0]}` : '');
  let a = el.parentElement;
  while (a && !cls(a)) a = a.parentElement;
  return `${a ? cls(a) : ''}>${el.tagName.toLowerCase()}${cls(el)}`;
}

/**
 * 칸(start)이 창 폭 안으로 줄어들 수 있는지 — 위로 올라가며 자식·부모 걸음마다: absolute는 폭 한도(max-width·정한 폭·inset·left+right),
 * 가로 flex 자식은 max-width·정한 폭이거나 줄어듦(flex-shrink > 0) + (min-width 0·길이 또는 스크롤 칸), 세로 flex 자식은 늘임(stretch)이거나 폭 한도,
 * grid 자식은 min-width·스크롤 칸·폭 한도, 표 칸은 max-width, 블록 안 줄 수준 상자(inline-block·inline-flex)는 폭 한도. 블록 수준 자식은 부모 폭을 따른다
 */
function chain(s: Style, start: Element): string[] {
  const out: string[] = [];
  for (let x: Element = start; x.parentElement; x = x.parentElement) {
    const p = x.parentElement;
    const pos = s.own(x, 'position');
    if (pos === 'absolute' || pos === 'fixed') {
      if (!(maxW(s, x) || definite(s.own(x, 'width')) || s.own(x, 'inset') !== undefined || (s.own(x, 'left') !== undefined && s.own(x, 'right') !== undefined))) out.push(`${desc(x)} absolute 폭 한도 없음`);
      break;
    }
    const pd = s.display(p);
    const own = s.display(x);
    const w = s.own(x, 'width');
    if (/flex$/.test(pd)) {
      if (/^column/.test(s.own(p, 'flex-direction') ?? 'row')) {
        const al = s.own(x, 'align-self') ?? s.own(p, 'align-items') ?? 'normal';
        const stretched = /^(normal|stretch|auto)$/.test(al) && (!w || w === 'auto');
        if (!stretched && !maxW(s, x) && !definite(w)) out.push(`${desc(x)} 세로 flex(${al}) 안 폭 한도 없음`);
      } else if (!maxW(s, x) && !definite(w) && !(shrink(s, x) > 0 && (minW(s, x) || scroller(s, x)))) out.push(`${desc(x)} flex 자식 min-width auto`);
      continue;
    }
    if (/grid$/.test(pd)) {
      if (!maxW(s, x) && !minW(s, x) && !scroller(s, x) && !definite(w)) out.push(`${desc(x)} grid 자식 min-width auto`);
      continue;
    }
    if (own === 'table-cell') {
      if (!maxW(s, x)) out.push(`${desc(x)} 표 칸 폭 한도 없음`);
      break;
    }
    if (/^inline-/.test(own)) {
      if (!maxW(s, x) && !definite(w)) out.push(`${desc(x)} 줄 수준 상자 폭 한도 없음`);
      break;
    }
    // 정한 px 폭(min()·calc 포함) — 그 위는 보지 않아도 된다
    if (w && /px/.test(w)) break;
  }
  return out;
}

type Mode = 'ellipsis' | 'clamp' | 'scroll' | 'wrap' | 'overflow' | 'cut' | 'none';
/** 막대 안 가로 굴림(같은 글이 다른 칸에 — 238·55차 판정): 상태 막대 문서 칸 */
const STRIPS = ['.status-doc'];
const nearestBlock = (s: Style, el: Element): Element => {
  let x: Element = el;
  while (x.parentElement && /^(inline|contents)$/.test(s.display(x))) x = x.parentElement;
  return x;
};

/**
 * 이름을 든 요소 E의 넘침 처리: 위로 올라가며 처음 만나는 넘침 칸 — overflow hidden이면 두 줄 자름(line-clamp)·말줄임(ellipsis)·줄바꿈(안에서 줄을 바꿈)·
 * 자름(말줄임 없이 — 어김), auto·scroll이면 줄바꿈·막대 안 굴림(STRIPS)·넘침(그 칸을 가로로 굴려야 보임 — 어김). 말줄임·두 줄 자름·막대 굴림 칸은 줄어들 수 있어야(chain)
 */
function classify(s: Style, E: Element): { mode: Mode; cell: Element; problems: string[] } {
  if (!shown(s, E)) return { mode: 'none', cell: E, problems: [] };
  const any = anywhere(s, E);
  const wraps = !noWrap(s, E) && (any || breakWord(s, E));
  // break-word만이면 min-content가 줄지 않아 flex 자식이 줄어들어야 한다
  const wrapProblems = (): string[] => (any ? [] : chain(s, nearestBlock(s, E)));
  for (let x: Element | null = E; x; x = x.parentElement) {
    if (/^(inline|contents)$/.test(s.display(x))) continue;
    const ov = ovX(s, x);
    if (ov === 'hidden' || ov === 'clip') {
      if ([s.own(x, '-webkit-line-clamp'), s.own(x, 'line-clamp')].some((v) => v !== undefined && v !== 'none'))
        return { mode: 'clamp', cell: x, problems: [...(wraps ? [] : ['두 줄 자름인데 줄을 바꾸지 못함']), ...chain(s, x)] };
      if (s.own(x, 'text-overflow') === 'ellipsis') return { mode: 'ellipsis', cell: x, problems: [...(noWrap(s, x) ? [] : ['말줄임 칸이 줄을 바꿈']), ...chain(s, x)] };
      if (wraps) return { mode: 'wrap', cell: x, problems: wrapProblems() };
      return { mode: 'cut', cell: x, problems: [`${desc(x)}가 말줄임 없이 자름`] };
    }
    if (ov === 'auto' || ov === 'scroll') {
      if (wraps) return { mode: 'wrap', cell: x, problems: wrapProblems() };
      const strip = x;
      if (STRIPS.some((q) => strip.matches(q))) return { mode: 'scroll', cell: x, problems: chain(s, x) };
      return { mode: 'overflow', cell: x, problems: [`${desc(x)}를 가로로 굴려야 보임`] };
    }
  }
  return wraps ? { mode: 'wrap', cell: E, problems: wrapProblems() } : { mode: 'overflow', cell: E, problems: ['창 밖으로 넘침'] };
}

// ───────────────────────── 감사 표(.runtime/r273 표 — README 개발 절 273차 문단) ─────────────────────────

interface Cell {
  id: string;
  /** 칸(이름이 든 요소의 가장 가까운 조상 — 앞 줄이 먼저) */
  sel: string;
  what: string;
  mode: Mode;
}
const CELLS: Cell[] = [
  { id: 'N1', sel: '.doc-name', what: '제목 막대 문서 이름(좁으면 숨김)', mode: 'ellipsis' },
  { id: 'N2', sel: '.recent-name', what: '최근 문서 이름', mode: 'ellipsis' },
  { id: 'N3', sel: '.busy-name', what: '여는 중 카드 파일 이름', mode: 'ellipsis' },
  { id: 'N4', sel: '.status-doc', what: '상태 막대 문서 칸(여는 중 글·스키마)', mode: 'scroll' },
  { id: 'N5', sel: '.status-sel', what: '상태 막대 고른 것', mode: 'ellipsis' },
  { id: 'N6', sel: '.mb-name', what: '고른 부품 카드 이름', mode: 'clamp' },
  { id: 'N7', sel: '.iso-text', what: '격리 띠 이름', mode: 'ellipsis' },
  { id: 'N8', sel: '.toast', what: '알림(파일 이름 글 틀)', mode: 'wrap' },
  { id: 'N9', sel: '.start-error', what: '시작 화면 오류 줄', mode: 'wrap' },
  { id: 'N10', sel: '.tree-row', what: '모델 트리 줄', mode: 'ellipsis' },
  { id: 'N13', sel: '.prop-row > .link-btn', what: '간섭 쌍 이름 버튼(549차: 자리까지 붙어 길어 줄을 바꿔 끝까지)', mode: 'wrap' },
  { id: 'N12', sel: 'table.grid .link-btn', what: '레이어 이름 버튼', mode: 'ellipsis' },
  // 551차: 한 줄에 들지 않는 값이 있는 의미 PMI 표(.two)는 모든 줄이 두 줄 높이 — 이름 · 값을 두 줄까지 접는다
  { id: 'N23', sel: '.pmi-grid.two .link-btn', what: '의미 PMI 이름 버튼(두 줄 표)', mode: 'clamp' },
  { id: 'N24', sel: '.pmi-grid.two .vgrid-row', what: '의미 PMI 이름·값 칸(두 줄 표)', mode: 'clamp' },
  { id: 'N19', sel: '.pmi-grid .link-btn', what: 'PMI 이름 버튼(표현·의미)', mode: 'ellipsis' },
  { id: 'N20', sel: '.pmi-grid .vgrid-row', what: 'PMI 평면·의미 이름·값 칸', mode: 'ellipsis' },
  { id: 'N11', sel: '.vgrid-row', what: '부품별 보이기 이름', mode: 'ellipsis' },
  { id: 'N14', sel: '.panel-foot', what: '패널 아래 띠', mode: 'wrap' },
  { id: 'N15', sel: '.prop-row .k', what: '사용자 속성 이름', mode: 'wrap' },
  { id: 'N16', sel: '.prop-row .v', what: '속성·정보 탭 값', mode: 'wrap' },
  { id: 'N17', sel: '.prop-group h2', what: '물리 속성 묶음 제목(몸체 이름·묶음 이름표 — 491차 h3 → h2)', mode: 'wrap' },
  { id: 'N18', sel: '.warn-list li', what: '정보 탭 경고(개체 이름)', mode: 'wrap' },
  { id: 'N21', sel: '.view-btn', what: '저장된 보기 버튼', mode: 'ellipsis' },
  { id: 'N22', sel: '.menu-file', what: '겹친 것 고르기 이름', mode: 'ellipsis' },
];
const cellOf = (E: Element): Cell | undefined => CELLS.find((c) => E.closest(c.sel));

/** 말풍선에 이름이 없는 잘린 칸의 다른 길(아래 둘러보기에서 실제로 보인다 — 238차 판정과 같다) */
const ALT: [sel: string, why: string][] = [
  ['.tree-row .tree-name', '부품 줄 — 고르면 패널 아래 띠 「고른 제품」에 전체(줄바꿈)'],
  ['.link-btn', '레이어·PMI·간섭 쌍 이름 버튼 — 누르면 패널 아래 띠 「고른 것 …」에 전체(줄바꿈)'],
  ['.status-doc', '여는 중 글 — 같은 때 늘 보이는 여는 중 카드(이름 말풍선·단계·백분율 따로 칸)'],
];
/** 말풍선을 찾는 범위의 끝(그 칸이 든 줄·항목) */
const ITEM = '.tree-row, .vgrid-row, .prop-row, li, .menu-item, tr, .recent-row, .status-sel, .iso-bar, .busy-card, .toast';
/** FSI…PDI(파일 글 가둠 — 글자 코드로 둔다)·빈칸 */
const ISO = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}\\s]+`, 'g');
const norm = (t: string | null | undefined): string => (t ?? '').replace(ISO, ' ').trim();
/** E에서 그 칸의 줄·항목까지 title에 want가 있는지 */
function titled(E: Element, cell: Element, want: string): boolean {
  const stop = cell.closest(ITEM) ?? cell;
  for (let x: Element | null = E; x; x = x.parentElement) {
    if (norm(x.getAttribute('title')).includes(norm(want))) return true;
    if (x === stop) break;
  }
  return false;
}

// ───────────────────────── 아주 긴 이름 ─────────────────────────

const LATIN = 'ASSEMBLY_PART_NO_1234567890_';
const CJK = '組立部品番号機械設計図面検査用部品名称한국어부품이름日本語の部品名称です';
const PATH = 'C:\\Users\\engineer\\Documents\\projects\\very\\long\\path\\to\\the\\assembly\\';
/** 결합 문자(U+0301)·이모지(U+1F529) — 글자 코드로 */
const MARKS = `e${String.fromCharCode(0x301)}${String.fromCodePoint(0x1f529)}`;
/** n번째 아주 긴 이름(꼴 넷을 돌려 — 꼴마다 앞부분이 같고 끝 번호만 다르다: 말줄임이면 둘이 같아 보인다) */
function longName(n: number): string {
  const tail = `_${n}#`;
  if (n % 4 === 0) return `${LATIN.repeat(7)}${tail}`;
  if (n % 4 === 1) return `${CJK.repeat(10).slice(0, 300)}${tail}`;
  if (n % 4 === 2) return `${PATH.repeat(3)}part${tail}.step`;
  return `${MARKS.repeat(60)}${tail}`;
}
const DOC_NAME = `${LATIN.repeat(8)}doc#.stp`;
const BAD_NAME = `${PATH.repeat(4)}drawing#.png`;
const RECENT_NAME = `${CJK.repeat(10).slice(0, 300)}recent#.step`;
const BUSY_NAME = `${MARKS.repeat(50)}busy#.stp`;
const MENU_NAME = `${LATIN.repeat(9)}menu#`;
const WARN_NAME = `${LATIN.repeat(10)}warn#`;

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253·260·262차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}
/** 해석 결과의 파일 글 칸(열쇠 이름 — 262차 filetext와 같다) */
const TEXT_KEYS = new Set(['name', 'productId', 'instance', 'description', 'plane', 'model', 'value', 'version', 'definition', 'material', 'densityText', 'group', 'items', 'timeStamp', 'author', 'organization', 'preprocessorVersion', 'originatingSystem', 'authorization', 'implementationLevel', 'schemas', 'schema', 'lengthUnit']);
/** 원래 글 → 아주 긴 이름(같은 글은 같은 이름 — 제품 이름·묶음·제품 셈이 맞게) */
const memo = new Map<string, string>();
const lengthen = (s: string): string => {
  let v = memo.get(s);
  if (v === undefined) memo.set(s, (v = longName(memo.size)));
  return v;
};
/** 장면의 파일 글 칸을 아주 긴 이름으로(문자열·문자열 배열 — 사용자 속성 [이름, 값] 줄 포함). 바꾼 수 */
function lengthenAll(scene: unknown): number {
  const seen = new Set<object>();
  let n = 0;
  const swap = (v: unknown): unknown => (typeof v === 'string' ? (n++, lengthen(v)) : Array.isArray(v) ? v.map(swap) : v);
  const visit = (o: unknown): void => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o) || o instanceof ArrayBuffer) return;
    seen.add(o);
    if (Array.isArray(o)) return void o.forEach(visit);
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (TEXT_KEYS.has(k) && (typeof v === 'string' || Array.isArray(v))) rec[k] = swap(v);
      else visit(v);
    }
  };
  visit(scene);
  return n;
}
const P = { on: false, changed: 0 };

/** 해석 워커 대신(262차 꼴 — 같은 해석 함수로 해석한 뒤 파일 글 칸을 아주 긴 이름으로, 경고에 아주 긴 개체 이름 하나) */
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
            if (P.on) {
              P.changed = lengthenAll(result.scene);
              result.scene.warnings = [...(result.scene.warnings ?? []), `지원하지 않는 개체 ${WARN_NAME} 1개`];
            }
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
  setLoading(l: { name: string; fraction: number; stage: string } | null): void;
  recentRow(r: RecentEntry, now: number, locale: string): HTMLElement;
  recentList: HTMLElement;
  recentCard: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 본 칸 한 줄(둘러보기 한 장 × 환경 × 이름이 든 요소) */
interface Seen {
  snap: string;
  env: Env;
  cell: string;
  where: string;
  mode: Mode;
  problems: string[];
  name: string;
  titled: boolean;
  alt: string | null;
  /** 잘린 칸 안에 이름 뒤 글이 더 있음 — 그 글까지 말풍선에 있는지 */
  tail: boolean;
  tailTitled: boolean;
  inVlist: boolean;
  /** 그 칸의 글(줄바꿈 칸 뒤 글 확인) */
  text: string;
}
const seen: Seen[] = [];
/** 다른 길이 실제로 전체 이름을 보이는지 [다른 길, 보임] */
const altProofs: [string, boolean][] = [];

/** 셈이 헛돌지 않는지: 스타일시트에 규칙 하나를 더한 꼴(좁은 창)에서 그 칸이 잡히는지 [이름, 더한 규칙, 칸, 둘러보기 한 장] */
const MUTANTS: [name: string, extra: string, cell: string, snap: string][] = [
  ['나무 줄 줄바꿈 허용', '.tree-row { white-space: normal; }', 'N10', 'tree'],
  ['부품별 보이기 말줄임 뺌', '.vgrid-row span { text-overflow: clip; }', 'N11', 'tree'],
  ['속성 값 줄바꿈 뺌', '.prop-row .v { overflow-wrap: normal; }', 'N16', 'props-part'],
  ['상태 막대 고른 것 폭 한도 뺌', '.status-sel { max-width: none; }', 'N5', 'props-part'],
  ['패널 아래 띠 줄바꿈 뺌', '.panel-foot { overflow-wrap: normal; }', 'N14', 'props-part'],
];
const caught = new Map<string, string[]>();

describe('273차 실제 앱: 파일에서 온 아주 긴 이름이 320 px에서 넘치지 않고 전체를 볼 길이 있다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let SHEETS: Record<Env, Sheet>;
  let MUTANT_SHEETS: Sheet[];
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(262차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    SHEETS = Object.fromEntries(ENV_NAMES.map((e) => [e, sheetOf(CSS, e)])) as Record<Env, Sheet>;
    MUTANT_SHEETS = MUTANTS.map(([, extra]) => sheetOf(`${CSS}\n${extra}\n`, 'narrow'));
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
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
    P.on = false;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~262차와 같음) */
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
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  const foot = (): string => norm(root.querySelector('.panel-foot')?.textContent);

  /** 아주 긴 이름이 든 글 마디의 요소 → 그 이름(긴 것부터 맞춘다) */
  function holders(): Map<Element, string> {
    const names = [...memo.values(), DOC_NAME, BAD_NAME, RECENT_NAME, BUSY_NAME, MENU_NAME, WARN_NAME].sort((a, b) => b.length - a.length);
    const out = new Map<Element, string>();
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const v = n.nodeValue ?? '';
      const name = names.find((x) => v.includes(x));
      if (name && n.parentElement && !out.has(n.parentElement)) out.set(n.parentElement, name);
    }
    return out;
  }

  /** 지금 화면 한 장을 환경 셋으로 가른다(mutants면 좁은 창의 덧붙인 꼴도) */
  function snapshot(snap: string): void {
    const hits = new Map<Element, Map<string, boolean>>();
    const found = holders();
    for (const env of ENV_NAMES) {
      const s = new Style(SHEETS[env], hits);
      for (const [E, name] of found) {
        const v = classify(s, E);
        if (v.mode === 'none') continue;
        const c = cellOf(E);
        const clipped = v.mode === 'ellipsis' || v.mode === 'clamp' || v.mode === 'scroll';
        const text = v.cell.textContent ?? '';
        const after = norm(text.slice(text.indexOf(name) + name.length));
        seen.push({
          snap,
          env,
          cell: c?.id ?? `표 밖 ${desc(E)}`,
          where: desc(E),
          mode: v.mode,
          problems: v.problems,
          name,
          titled: titled(E, v.cell, name),
          alt: ALT.find(([q]) => v.cell.matches(q) || !!E.closest(q))?.[0] ?? null,
          tail: clipped && text.includes(name) && after !== '',
          tailTitled: titled(E, v.cell, text),
          inVlist: !!E.closest('.vlist'),
          text: norm((c ? E.closest(c.sel) : v.cell)?.textContent),
        });
      }
    }
    MUTANTS.forEach(([mname, , cell, at], i) => {
      if (at !== snap) return;
      const s = new Style(MUTANT_SHEETS[i]!, new Map());
      const got = [...found].filter(([E]) => cellOf(E)?.id === cell).flatMap(([E]) => classify(s, E).problems);
      caught.set(mname, got);
    });
  }

  it('둘러보기: 시작 화면(최근 문서·오류 알림·오류 줄) → 아주 긴 이름 문서(제목 막대·상태 막대·모델 트리·간섭 쌍·부품별 보이기·속성·레이어·PMI·저장된 보기·정보) → 고른 부품 카드·격리 띠 → 여는 중 카드 → 겹친 것 고르기 메뉴 — 잡히지 않은 것 0', async () => {
    // 시작 화면: 최근 문서 줄 하나(이 브라우저 저장소 대신 그리는 함수로)와 열지 못한 파일의 오류 알림·오류 줄
    inner.recentList.replaceChildren(inner.recentRow({ id: `${RECENT_NAME}:1234`, name: RECENT_NAME, size: 1234, time: Date.now() }, Date.now(), 'ko'));
    inner.recentCard.hidden = false;
    expect(await app.openFile(fileOf(BAD_NAME, PNG), false)).toBe(false);
    await settle();
    snapshot('start');

    P.on = true;
    expect(await app.openFile(fileOf(DOC_NAME, SAMPLE), false)).toBe(true);
    await settle();
    expect([app.doc?.name === DOC_NAME, P.changed > 20]).toEqual([true, true]);
    const d = app.doc!;
    // 간섭 쌍 한 줄(검사 워커 대신 결과를 넣고 탭을 다시 그린다)
    const [m0, m1] = d.scene.meshes;
    d.interference = { running: false, done: 1, total: 1, result: { pairs: [{ a: m0!.id, b: m1!.id, count: 3, trisA: [], trisB: [] }], tested: 1, ms: 1 } };
    inner.panel.setTab('props');
    await settle();
    inner.panel.setTab('tree');
    await settle();
    snapshot('tree');
    // 다른 길: 간섭 쌍 버튼을 누르면 패널 아래 띠에 두 이름 전체
    const pair = body().querySelector<HTMLButtonElement>('.prop-row > .link-btn')!;
    const pairNames = [m0!, m1!].map((m) => m.name ?? '');
    pair.click();
    await settle();
    altProofs.push(['간섭 쌍 → 아래 띠', pairNames.every((n) => n.length > 150 && foot().includes(norm(n)))]);

    // 나무 부품 줄을 누르면 아래 띠 「고른 제품」에 전체 이름(나무 부품 줄의 다른 길)
    const row = [...body().querySelectorAll<HTMLElement>('.tree-row')].find((r) => !r.classList.contains('body-row') && r.querySelector('.tree-name .ftext'))!;
    const rowName = holders().get(row.querySelector('.tree-name .ftext')!);
    row.click();
    await settle();
    altProofs.push(['나무 부품 줄 → 아래 띠', !!rowName && foot().includes(norm(rowName))]);
    // 사용자 속성(이름·값 — 파일 글)이 있는 부품을 골라 속성 탭
    const keys = [...new Set(d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).filter((k): k is string => !!k))];
    const key = keys.find((k) => productAt(d.products, k)?.props?.items?.length) ?? keys[0]!;
    app.selectKey(key);
    await settle();
    inner.panel.setTab('props');
    await settle();
    snapshot('props-part');

    // 레이어 이름 버튼 → 아래 띠 「고른 것 레이어 …」·상태 막대, 그 뒤 속성 탭 물리 속성 묶음 제목 「물리 속성 · 레이어 …」
    inner.panel.setTab('layers');
    await settle();
    const layerBtn = body().querySelector<HTMLButtonElement>('table.grid .link-btn')!;
    const layerName = holders().get(layerBtn.querySelector('.ftext')!)!;
    layerBtn.click();
    await settle();
    altProofs.push(['레이어 이름 버튼 → 아래 띠', !!layerName && foot().includes(norm(layerName))]);
    snapshot('layers');
    inner.panel.setTab('props');
    await settle();
    snapshot('props-items');

    // PMI 탭(표현·의미 표, 저장된 보기) → 표현 PMI 이름 버튼 → 아래 띠
    inner.panel.setTab('pmi');
    await settle();
    snapshot('pmi');
    const pmiBtn = body().querySelector<HTMLButtonElement>('.pmi-view .pmi-grid .link-btn')!;
    const pmiName = holders().get(pmiBtn.querySelector('.ftext')!)!;
    pmiBtn.click();
    await settle();
    altProofs.push(['PMI 이름 버튼 → 아래 띠', !!pmiName && foot().includes(norm(pmiName))]);

    inner.panel.setTab('info');
    await settle();
    snapshot('info');

    // 패널을 닫고 부품을 고르면 고른 부품 카드(좁은 화면), 이것만 보기면 격리 띠
    app.selectKey(key);
    app.togglePanel(false, false);
    await settle();
    snapshot('card');
    app.isolateSelection('hide');
    await settle();
    snapshot('iso');
    app.unisolate();
    app.togglePanel(true, false);
    await settle();

    // 여는 중 카드·상태 막대 여는 중 글(다른 길: 카드 이름 말풍선에 전체)
    inner.setLoading({ name: BUSY_NAME, fraction: 0.5, stage: '읽는 중' });
    snapshot('busy');
    altProofs.push(['여는 중 글 → 여는 중 카드', root.querySelector('.busy-name')?.getAttribute('title') === BUSY_NAME && norm(root.querySelector('.status-doc')?.textContent).includes(norm(BUSY_NAME))]);
    inner.setLoading(null);
    await settle();

    // 겹친 것 고르기 메뉴(64차 — 3D에서 누른 자리의 부품 목록)
    const anchor = root.querySelector<HTMLButtonElement>('.toolbar .btn')!;
    openMenu(anchor, [{ label: '평면', file: MENU_NAME, run: () => {} }], '겹친 것 고르기');
    snapshot('menu');
    closeMenu();

    expect(uncaught).toEqual([]);
    expect([...new Set(seen.map((r) => r.snap))]).toEqual(['start', 'tree', 'props-part', 'layers', 'props-items', 'pmi', 'info', 'card', 'iso', 'busy', 'menu']);
  });

  /** 줄들 → 겹치지 않는 글 목록 */
  const uniq = (xs: string[]): string[] => [...new Set(xs)].sort();

  it('표(N1~N24): 아주 긴 이름이 든 칸이 모두 표에 있고(표 밖 자리 0) 칸마다 넘침 처리가 표와 같으며, 표의 24칸을 모두 보았다', () => {
    const mode = new Map(CELLS.map((c) => [c.id, c.mode]));
    expect(uniq(seen.filter((r) => mode.get(r.cell) !== r.mode).map((r) => `${r.env} ${r.cell} ${r.where} ${r.mode}`))).toEqual([]);
    expect(CELLS.filter((c) => !seen.some((r) => r.cell === c.id)).map((c) => c.id)).toEqual([]);
    // N1 제목 막대 문서 이름은 좁은 창·휴대폰에서 숨는다(759.98 px 이하 display none — 3D 보기 자리)
    expect(uniq(seen.filter((r) => r.cell === 'N1').map((r) => r.env))).toEqual(['wide']);
  });

  it('고침 F1 — (가) 물리 속성 묶음 제목(몸체 이름·묶음 이름표)은 줄을 바꾼다: 빈칸 없는 긴 이름이 패널 폭을 넘어 패널 본문을 가로로 굴려야 보이던 것', () => {
    const rows = seen.filter((r) => r.cell === 'N17');
    expect(uniq(rows.map((r) => r.env))).toEqual(['narrow', 'phone', 'wide']);
    expect(uniq(rows.flatMap((r) => r.problems.map((p) => `${r.env} ${r.where} ${p}`)))).toEqual([]);
    expect(uniq(rows.map((r) => r.mode))).toEqual(['wrap']);
  });

  it('고침 F2 — (가)(나) 저장된 보기 버튼은 줄 폭 안에서 이름을 말줄임하고 이름 칸 말풍선에 전체 이름: 버튼이 이름 길이만큼 넓어져 패널을 가로로 굴려야 보이던 것', () => {
    const rows = seen.filter((r) => r.cell === 'N21');
    expect(uniq(rows.map((r) => r.env))).toEqual(['narrow', 'phone', 'wide']);
    expect(uniq(rows.flatMap((r) => r.problems.map((p) => `${r.env} ${r.where} ${p}`)))).toEqual([]);
    expect(uniq(rows.map((r) => `${r.mode} 말풍선 ${r.titled}`))).toEqual(['ellipsis 말풍선 true']);
  });

  it('(가) 나머지 22칸: 환경 셋(1280 마우스·320 마우스 창·320 휴대폰)에서 넘침 0 — 말줄임 칸은 nowrap이고 위로 줄어들 수 있다(flex 자식 min-width·max-width·absolute 폭 한도)', () => {
    const rows = seen.filter((r) => r.cell !== 'N17' && r.cell !== 'N21');
    expect(uniq(rows.flatMap((r) => r.problems.map((p) => `${r.env} ${r.cell} ${r.where} ${p}`)))).toEqual([]);
    const count = (m: Mode): string[] => uniq(rows.filter((r) => r.mode === m).map((r) => r.cell));
    expect([count('ellipsis'), count('clamp'), count('scroll'), count('wrap')]).toEqual([
      ['N1', 'N10', 'N11', 'N12', 'N19', 'N2', 'N20', 'N22', 'N3', 'N5', 'N7'],
      ['N23', 'N24', 'N6'],
      ['N4'],
      ['N13', 'N14', 'N15', 'N16', 'N18', 'N8', 'N9'],
    ]);
  });

  it('(나) 잘라 보이는 이름은 말풍선에 전체 이름이 있거나 다른 길(나무 부품 줄·레이어·PMI·간섭 쌍 버튼 → 아래 띠, 여는 중 글 → 여는 중 카드)이 있고, 그 길은 실제로 전체 이름을 보인다', () => {
    const clipped = seen.filter((r) => r.mode === 'ellipsis' || r.mode === 'clamp' || r.mode === 'scroll');
    expect(uniq(clipped.filter((r) => !r.titled && !r.alt).map((r) => `${r.env} ${r.cell} ${r.where}`))).toEqual([]);
    // 말풍선 없이 다른 길로 보이는 칸(238차 판정과 같다 — 다른 칸은 말풍선)
    expect(uniq(clipped.filter((r) => !r.titled).map((r) => `${r.cell} ${r.alt}`))).toEqual(expect.arrayContaining(['N10 .tree-row .tree-name', 'N12 .link-btn', 'N19 .link-btn', 'N4 .status-doc']));
    expect(uniq(clipped.filter((r) => r.titled).map((r) => r.cell))).toEqual(expect.arrayContaining(['N1', 'N11', 'N2', 'N20', 'N22', 'N3', 'N5', 'N6', 'N7']));
    expect(altProofs).toEqual([
      ['간섭 쌍 → 아래 띠', true],
      ['나무 부품 줄 → 아래 띠', true],
      ['레이어 이름 버튼 → 아래 띠', true],
      ['PMI 이름 버튼 → 아래 띠', true],
      ['여는 중 글 → 여는 중 카드', true],
    ]);
  });

  it('(다) 가상 목록 줄(모델 트리·부품별 보이기·PMI 표 — 고정 줄 높이)의 이름은 모두 한 줄 말줄임이다(551차: 두 줄 높이로 둔 의미 PMI 표만 두 줄 자름)', () => {
    const rows = seen.filter((r) => r.inVlist);
    expect(uniq(rows.map((r) => r.cell))).toEqual(['N10', 'N11', 'N19', 'N20', 'N23', 'N24']);
    expect(uniq(rows.map((r) => `${r.mode}${/^N2[34]$/.test(r.cell) ? ' 두 줄 표' : ''}`))).toEqual(['clamp 두 줄 표', 'ellipsis']);
  });

  it('(라) 이름이 든 글 틀: 줄바꿈 칸(알림·시작 화면 오류 줄)은 뒤 글까지 그 칸에 있고, 자르는 칸 안에 이름 뒤 글이 더 있으면 말풍선에 그 글 전체이거나 다른 길이다', () => {
    const tail = '만 열 수 있습니다.';
    expect(uniq(seen.filter((r) => r.cell === 'N8' || r.cell === 'N9').map((r) => `${r.cell} ${r.mode} ${r.text.includes(norm(BAD_NAME)) && r.text.includes(tail)}`))).toEqual(['N8 wrap true', 'N9 wrap true']);
    const tails = seen.filter((r) => r.tail);
    expect(uniq(tails.filter((r) => !r.tailTitled && !r.alt).map((r) => `${r.env} ${r.cell} ${r.where}`))).toEqual([]);
    // 여는 중 글(「{이름} 여는 중… N%」 — 여는 중 카드)은 늘 뒤 글이 있다(간섭 쌍 「{이름} ↔ {이름}」은 549차부터 줄을 바꿔 자르지 않는다)
    expect(uniq(tails.map((r) => `${r.cell} ${r.tailTitled ? '말풍선' : r.alt}`))).toEqual(expect.arrayContaining(['N4 .status-doc']));
  });

  it('셈이 헛돈지 않는다: 줄바꿈 허용·말줄임 뺌·줄바꿈 뺌·폭 한도 뺌을 더한 스타일시트(320 마우스 창)에서는 그 칸이 잡힌다', () => {
    expect(MUTANTS.map(([name]) => [name, (caught.get(name) ?? []).length > 0])).toEqual(MUTANTS.map(([name]) => [name, true]));
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
