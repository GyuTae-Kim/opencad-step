/**
 * 검사표의 셈(598차 — 순수, DOM 없음. 검사표 조각): 잴 것의 한계, 잰 값의 읽기와 판정, 파일을 고쳐 다시 열었을 때의 짝짓기.
 *
 * 손으로 검사표를 쓸 때 잘못하는 일들을 막는 것이 이 파일의 규칙이다
 * - 반올림해서 합격시키지 않는다: 한계와 잰 값을 부동소수가 아니라 적힌 십진수 그대로 견준다. 25 + 0.1의 한계에 25.1은 꼭 맞아 합격이고 25.1001은 벗어난다
 * - 넷 가운데 하나만 재고 합격시키지 않는다: 같은 구멍이 넷인 줄은 넷을 모두 적어야 합격이다. 재지 않은 칸은 합격이 아니다
 * - 없는 한계를 지어내지 않는다: 공차가 없거나 끼움 기호만 있으면 가리지 않는다. 참고 치수와 이론 치수도 가리지 않는다. 일반 공차는 사용자가 넣은 표의 것만 쓴다
 * - 재료 조건(Ⓜ · Ⓛ)이 있는 기하 공차는 그 형체의 크기를 같은 시료에서 쟀을 때만 여유를 더한다. 재지 않았으면 벗어났다고도 합격이라고도 하지 않는다
 * - 쉼표 소수(25,03)를 2503으로 읽지 않는다. 쉼표가 천 단위인지 소수인지 헷갈리면 공칭에 가까운 쪽으로 읽고, 다른 단위가 붙은 값은 읽지 않는다
 * - 반지름을 지름 자리에, 인치를 mm 자리에 적은 듯하면 그렇게 말한다(판정은 적힌 그대로)
 * - 한 번 쓴 번호는 다른 것에 다시 쓰지 않는다
 */
import type { V3 } from '../math';
import { fmtCount } from './format';
import type { Mark } from './inspectask';

// ───────────────────────── 십진수 ─────────────────────────

/** n ÷ 10^s */
export interface Dec {
  n: bigint;
  s: number;
}
const TEN = 10n;
/** 부호 · 숫자 · 점 하나(지수까지)의 글 → 십진수. 다른 꼴이면 null */
export function dec(text: string): Dec | null {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i.exec(text);
  if (!m || !(m[2] || m[3])) return null;
  const [, sign, whole = '', part = '', e] = m;
  let n = BigInt(`${whole}${part}` || '0');
  let s = part.length - Number(e ?? 0);
  if (s < 0) [n, s] = [n * TEN ** BigInt(-s), 0];
  while (s > 0 && n % TEN === 0n) [n, s] = [n / TEN, s - 1];
  return { n: sign === '-' ? -n : n, s };
}
const level = (a: Dec, b: Dec): [bigint, bigint, number] => {
  const s = Math.max(a.s, b.s);
  return [a.n * TEN ** BigInt(s - a.s), b.n * TEN ** BigInt(s - b.s), s];
};
export function plus(a: Dec, b: Dec, sign: 1 | -1 = 1): Dec {
  const [x, y, s] = level(a, b);
  return dec(show({ n: sign > 0 ? x + y : x - y, s }))!;
}
export const minus = (a: Dec, b: Dec): Dec => plus(a, b, -1);
export function cmp(a: Dec, b: Dec): number {
  const [x, y] = level(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}
/** 십진수 → 글. places보다 짧으면 0을 채운다(긴 것을 줄이지 않는다) */
export function show(d: Dec, places = 0): string {
  const neg = d.n < 0n;
  const digits = String(neg ? -d.n : d.n).padStart(d.s + 1, '0');
  const [whole, part] = [digits.slice(0, digits.length - d.s), d.s ? digits.slice(-d.s) : ''];
  const full = part.padEnd(places, '0');
  return `${neg ? '-' : ''}${whole}${full ? `.${full}` : ''}`;
}
const signed = (d: Dec, places = 0): string => `${d.n > 0n ? '+' : ''}${show(d, places)}`;
const value = (d: Dec): number => Number(show(d));

// ───────────────────────── 잴 것 ─────────────────────────

/** 잴 것의 갈래: PMI의 치수 · 기하 공차, 구멍에서 읽은 것, 전체 치수, 사용자가 잰 것 */
export type Group = 'dim' | 'geo' | 'hole' | 'size' | 'own';
/** 허용차: 공칭에 더하는 위아래(low · high)나 한계 그 자체(min · max), 끼움 기호만, 참고 치수. 모두 글로 둔다 */
export interface Tol {
  low?: string;
  high?: string;
  min?: string;
  max?: string;
  fit?: string;
  ref?: 'ref' | 'basic';
}
export interface Item {
  /** 무엇인지(화면 글의 열쇠 — 한국어)와, 짝을 지을 갈래 이름 */
  what: string;
  group: Group;
  code: string;
  /** 파일의 이름이나 도면의 꼬리표 */
  name: string;
  sign: string;
  nominal: string | null;
  unit: string;
  /** 적을 소수 자리(모자라면 0을 채운다) */
  places: number;
  /** 파일에 적힌 공차 */
  tol: Tol | null;
  mods: string;
  datums: string;
  /** 같은 것이 몇 곳인지 */
  count: number;
  /** 자리들(제 좌표). 짝을 지을 때와 3D의 번호 */
  at: V3[];
  /** 전체 치수를 3D에 보일 선 */
  span?: [V3, V3];
  /** 도면에 붙일 데(자리마다). 없으면 도면에 자리가 없는 것 */
  marks: Mark[];
  /** 구멍의 규격(자리가 옮겨진 구멍을 찾을 때 — 규격이 같은 것끼리만 짝짓는다) */
  spec?: string;
  /** 재료 조건의 여유를 셈할 크기 치수(code)와, 그것이 안쪽(구멍)인지 */
  size?: { code: string; inner: boolean };
  /** 공차에 딸린 면들(STEP 번호 — 누르면 강조) */
  faces?: number[];
}
/** 번호를 매긴 것 */
export interface Row extends Item {
  no: string;
  /** 사용자가 넣은 공차(넣지 않았으면 없다. 비운 것은 null) */
  own?: Tol | null;
  /** 시료마다 적은 글 */
  cells: string[];
  /** 고친 파일에서 달라진 것: 앞의 공칭 · 공차 · 개수. gone이면 이 파일에 없다 */
  was?: { nominal?: string; tol?: string; count?: number; moved?: true };
  gone?: true;
}
/** 부품 하나의 검사표(그대로 저장한다) */
export interface Sheet {
  v: 1;
  /** 다음에 쓸 번호 */
  next: number;
  rows: Row[];
  samples: string[];
  /** 부품 이름 · 판 · 잰 사람 · 날짜(사용자가 넣는다) */
  head: { part: string; rev: string; by: string; date: string };
  /** 번호를 매기지 않고 둔 후보들(signs) — 고친 파일에서 새로 생긴 것을 말할 때 */
  left?: string[];
}
/** 후보를 알아보는 글: 갈래 · 공칭과, 구멍이면 자리 */
export const signs = (list: readonly Item[]): string[] => list.map((x) => `${kindOf(x)} ${x.nominal ?? ''} ${x.marks[0] && 'r' in x.marks[0] ? x.at.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ') : ''}`);

/** 일반 공차의 표 한 줄: from 초과 to 이하면 ±tol(첫 줄만 from도 든다) */
export interface General {
  from: Dec;
  to: Dec;
  tol: string;
}
/** 「6 30 0.2」 꼴의 줄들. 읽지 못한 줄은 그 번호 */
export function readGeneral(text: string): { list: General[]; bad: number } {
  const list: General[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.trim()) continue;
    const all = [...lines[i]!.normalize('NFKC').replace(/(\d),(\d)/g, '$1.$2').matchAll(/\d+(?:\.\d+)?/g)].map((m) => dec(m[0])!);
    const [from, to, tol] = all;
    if (all.length !== 3 || !from || !to || !tol || cmp(from, to) >= 0 || tol.n <= 0n || list.some((x) => cmp(from, x.to) < 0 && cmp(x.from, to) < 0)) return { list, bad: i + 1 };
    list.push({ from, to, tol: show(tol) });
  }
  return { list: list.sort((a, b) => cmp(a.from, b.from)), bad: 0 };
}
const generalFor = (n: Dec, list: readonly General[]): string | null => list.find((x, i) => (cmp(n, x.from) > 0 || (!i && !cmp(n, x.from))) && cmp(n, x.to) <= 0)?.tol ?? null;

export interface Limits {
  lo: Dec | null;
  hi: Dec | null;
  /** 어디서 온 것인지 */
  from: 'file' | 'own' | 'general';
}
/** 견줄 한계. 가릴 수 없으면 null */
export function limitsOf(x: Pick<Row, 'group' | 'nominal' | 'tol' | 'own' | 'unit'>, general: readonly General[] = []): Limits | null {
  const t = x.own === undefined ? x.tol : x.own;
  const from = x.own === undefined ? 'file' : 'own';
  const n = x.nominal === null ? null : dec(x.nominal);
  if (t?.ref) return null;
  if (x.group === 'geo') {
    const hi = dec(t?.max ?? '') ?? (x.own === undefined ? n : null);
    return hi && { lo: null, hi, from };
  }
  const [min, max] = [dec(t?.min ?? ''), dec(t?.max ?? '')];
  if (min || max) return { lo: min, hi: max, from };
  const [low, high] = [dec(t?.low ?? ''), dec(t?.high ?? '')];
  if (n && low && high) return { lo: plus(n, low), hi: plus(n, high), from };
  if (t?.fit || !n || x.unit === '°' || x.unit === 'rad') return null;
  const g = dec(generalFor(n.n < 0n ? { n: -n.n, s: n.s } : n, general) ?? '');
  return g && { lo: minus(n, g), hi: plus(n, g), from: 'general' };
}

/** 넣은 공차의 글 → 공차. 빈 글은 null(공차 없음), 읽지 못하면 undefined */
export function readTol(text: string, group: Group): Tol | null | undefined {
  const s = text.normalize('NFKC').replace(/[\u2212\u2013\u2014]/g, '-').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)\s*(?:mm|in|°|")(?=$|[\s/~)])/gi, '$1').trim();
  if (!s) return null;
  if (/^(?:ref|reference|참고)$/i.test(s)) return { ref: 'ref' };
  if (/^(?:basic|ted|theoretical|이론)$/i.test(s)) return { ref: 'basic' };
  // 끼움 기호 뒤에 한계까지 적은 것(H7 +0.021/0). 기호의 등급은 두 자리까지 모두 읽는다: h11은 h1과 ±1이 아니다(624차)
  const both = group === 'geo' ? null : /^([a-z]{1,2}\d{1,2})(?!\d)\s*\(?\s*([+\-±\d.≤≥].*?)\)?$/i.exec(s);
  if (both) {
    const rest = readTol(both[2]!, group);
    return rest && !rest.ref && !rest.fit ? { ...rest, fit: both[1]! } : undefined;
  }
  const tidy = (v: string): string => show(dec(v)!);
  if (group === 'geo') {
    const m = /^[⌀Ø]?\s*(\d*\.?\d+)$/.exec(s);
    return m ? { max: tidy(m[1]!) } : undefined;
  }
  const even = /^(?:±|\+\/?-)?\s*(\d*\.?\d+)$/.exec(s)?.[1];
  if (even) return { low: show(minus({ n: 0n, s: 0 }, dec(even)!)), high: tidy(even) };
  const range = /^(\d*\.?\d+)\s*~\s*(\d*\.?\d+)$/.exec(s);
  if (range) return cmp(dec(range[1]!)!, dec(range[2]!)!) > 0 ? undefined : { min: tidy(range[1]!), max: tidy(range[2]!) };
  const top = (/^(?:≤|<=|max\.?|최대)\s*(\d*\.?\d+)$/i.exec(s) ?? /^(\d*\.?\d+)\s*(?:max\.?|이하)$/i.exec(s))?.[1];
  if (top) return { max: tidy(top) };
  const low = (/^(?:≥|>=|min\.?|최소)\s*(\d*\.?\d+)$/i.exec(s) ?? /^(\d*\.?\d+)\s*(?:min\.?|이상)$/i.exec(s))?.[1];
  if (low) return { min: tidy(low) };
  const two = /^([+-]?\s*\d*\.?\d+)\s*(?:\/|\s)\s*([+-]?\s*\d*\.?\d+)$/.exec(s)?.slice(1);
  if (two) {
    const pair = two.map((v) => dec(v.replace(/\s/g, ''))!);
    // 부호가 하나도 없으면 무엇이 아래인지 모른다
    if (!two.some((v) => /[+-]/.test(v))) return undefined;
    const [a, b] = pair as [Dec, Dec];
    if (!cmp(a, b)) return undefined;
    const [lo, hi] = cmp(a, b) < 0 ? [a, b] : [b, a];
    return { low: show(lo), high: show(hi) };
  }
  return /^[a-z]{1,2}\d{1,2}$/i.test(s) ? { fit: s } : undefined;
}
/** 공차 → 적을 글(도면과 같은 꼴) */
export function tolText(t: Tol | null | undefined, places = 0): string {
  if (!t) return '';
  if (t.ref) return t.ref === 'ref' ? 'REF' : 'BASIC';
  const of = (v: string, sign = false): string => { const d = dec(v)!; return sign ? signed(d, places) : show(d, places); };
  const fit = t.fit ? `${t.fit} ` : '';
  if (t.low !== undefined && t.high !== undefined) {
    const [a, b] = [dec(t.low)!, dec(t.high)!];
    return `${fit}${a.n <= 0n && !cmp({ n: -a.n, s: a.s }, b) ? `±${show(b, places)}` : `${b.n ? of(t.high, true) : '0'}/${a.n ? of(t.low, true) : '0'}`}`;
  }
  if (t.min !== undefined && t.max !== undefined) return `${fit}${of(t.min)} ~ ${of(t.max)}`;
  if (t.max !== undefined) return `${fit}≤ ${of(t.max)}`;
  return t.min !== undefined ? `${fit}≥ ${of(t.min)}` : fit.trim();
}

// ───────────────────────── 잰 값 ─────────────────────────

/** 읽은 값 하나: 수, 게이지로 본 답(ok · ng), 읽지 못한 글 */
export type Read = { d: Dec } | { gauge: boolean } | { bad: string };
const GO = /^(?:ok|pass|go|합격|合格|io|gut)$/i;
const NG = /^(?:ng|nok|fail|nogo|no-go|불합격|不合格|不良|nio|n\.i\.o\.)$/i;
/** 수 하나의 글 → 십진수의 글. 쉼표가 소수인지 천 단위인지는 nominal에 가까운 쪽으로 */
function plainNumber(s: string, nominal: number | null): string | null {
  /** 세 자리씩 묶은 글인지 */
  const grouped = (sep: string, t = s): boolean => (sep === ',' ? /^[+-]?[1-9]\d{0,2}(?:,\d{3})+$/ : /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+$/).test(t);
  const [commas, dots] = [s.split(',').length - 1, s.split('.').length - 1];
  if (commas && dots) {
    const last = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const other = last === ',' ? '.' : ',';
    const [whole, part, more] = s.split(last);
    return more === undefined && grouped(other, whole) ? `${whole!.replaceAll(other, '')}.${part}` : null;
  }
  if (commas > 1) return grouped(',') ? s.replaceAll(',', '') : null;
  if (dots > 1) return grouped('.') ? s.replaceAll('.', '') : null;
  if (!commas) return s;
  const point = s.replace(',', '.');
  if (!grouped(',') || !nominal) return point;
  const far = (v: string): number => Math.abs(Math.log(Math.abs(Number(v) / nominal)));
  return far(s.replace(',', '')) < far(point) ? s.replace(',', '') : point;
}
/** 칸 하나에 적은 글 → 값들. 빈칸 · 빗금 · 쌍반점, 쉼표와 빈칸으로 여럿을 나눈다 */
export function readCell(text: string, x: Pick<Item, 'nominal' | 'unit'>): Read[] {
  const deg = x.unit === '°';
  const s = text.normalize('NFKC').replace(/[\u2212\u2013]/g, '-').replace(/[\u2032\u2019]/g, "'").replace(/[\u2033\u201d]/g, '"')
    .replace(/(\d)\s+(?=(?:mm|in|inch|°|"|cm|m|deg)(?:$|[\s;|/,]))/gi, '$1').replace(/°\s+(?=\d+')/g, '°').replace(/'\s+(?=\d+(?:\.\d+)?")/g, "'").replace(/([+-])\s+(?=\d)/g, '$1').trim();
  if (!s) return [];
  const n = x.nominal === null ? null : Number(x.nominal);
  return s.split(/\s*[;|/\n]\s*|,\s+|\s+/).filter(Boolean).map((one): Read => {
    if (GO.test(one)) return { gauge: true };
    if (NG.test(one)) return { gauge: false };
    const dms = deg && /^([+-]?)(\d+)°(?:(\d+)'(?:(\d+(?:\.\d+)?)")?)?$/.exec(one);
    if (dms) return { d: dec(String(Number(((dms[1] === '-' ? -1 : 1) * (Number(dms[2]) + Number(dms[3] ?? 0) / 60 + Number(dms[4] ?? 0) / 3600)).toPrecision(10))))! };
    const m = /^(?:S?[Ø⌀ΦφR])?([+-]?[\d.,]+(?:e[+-]?\d+)?)(mm|in|inch|"|cm|m|°|deg)?$/i.exec(one);
    const unit = m?.[2]?.toLowerCase().replace(/^(?:inch|")$/, 'in').replace('deg', '°');
    // 다른 단위로 적은 값은 바꿔 셈하지 않는다
    if (!m || (unit && unit !== x.unit)) return { bad: one };
    const d = dec(plainNumber(m[1]!, n) ?? '');
    return d ? { d } : { bad: one };
  });
}

/** 판정: ok 합격 · out 벗어남 · bad 읽지 못함 · size 가릴 수 없음(재료 조건) · part 덜 잼 · blank 아직 · none 한계 없음 · fit 끼움 기호만 · ref 참고 · 이론 치수 · gone 이 파일에 없음 */
export type Verdict = 'ok' | 'out' | 'bad' | 'size' | 'part' | 'blank' | 'none' | 'fit' | 'ref' | 'gone';
export interface Judged {
  verdict: Verdict;
  reads: Read[];
  /** 한계를 가장 크게 벗어난 만큼(위로 +, 아래로 −) */
  off: Dec | null;
  /** 공칭에서 가장 멀리 벗어난 것(값 − 공칭). 기하 공차면 없다 */
  dev: Dec | null;
  /** 재료 조건으로 더한 여유: 잰 크기마다 하나씩, 잰 차례대로 */
  bonus: Dec[] | null;
  /** 잘못 적은 듯한 것 */
  doubt?: 'radius' | 'diameter' | 'inch' | 'mm' | 'sign';
}
const abs = (d: Dec): Dec => ({ n: d.n < 0n ? -d.n : d.n, s: d.s });
const NONE = { off: null, dev: null, bonus: null };

/** 칸 하나를 가린다. size는 재료 조건의 여유를 셈할 크기 치수의 한계와 같은 시료의 값(재지 않았으면 values가 비었다) */
export function judge(x: Row, cell: string, general: readonly General[] = [], size?: { limits: Limits | null; values: readonly Dec[]; inner: boolean } | null): Judged {
  const reads = readCell(cell, x);
  if (x.gone) return { verdict: 'gone', reads, ...NONE };
  const t = x.own === undefined ? x.tol : x.own;
  const limits = limitsOf(x, general);
  const values = reads.flatMap((r) => ('d' in r ? [r.d] : []));
  const n = x.nominal === null ? null : dec(x.nominal);
  const most = (l: readonly Dec[]): Dec | null => l.reduce<Dec | null>((m, d) => (!m || cmp(abs(d), abs(m)) > 0 ? d : m), null);
  const dev = x.group === 'geo' || !n ? null : most(values.map((d) => minus(d, n)));
  const doubt = doubtOf(x, values, n, limits);
  const say = (verdict: Verdict, off: Dec | null = null, bonus: Dec[] | null = null): Judged => ({ verdict, reads, off, dev, bonus, ...(doubt ? { doubt } : {}) });
  if (!reads.length) return say(limits ? 'blank' : t?.ref ? 'ref' : t?.fit ? 'fit' : 'blank');
  if (reads.some((r) => 'gauge' in r && !r.gauge)) return say('out');
  /** 재료 조건: 크기가 가장 큰 살의 한계(구멍은 아래, 축은 위. Ⓛ은 반대)에서 떨어진 만큼 */
  let [bonus, open] = [null as Dec[] | null, false];
  const cond = x.group === 'geo' && limits ? /[ⓂⓁ]/.exec(x.mods)?.[0] : undefined;
  if (cond) {
    const { lo, hi } = size?.limits ?? {};
    const low = (cond === 'Ⓜ') === !!size?.inner;
    const edge = low ? lo : hi;
    if (!size || !edge || !lo || !hi || size.values.length < 1 || (size.values.length !== values.length && size.values.length !== 1)) open = true;
    else {
      const gaps = size.values.map((d) => (low ? minus(d, edge) : minus(edge, d)));
      const span = minus(hi, lo);
      // 여럿을 쟀으면 차례대로 짝이다. 여유도 모두 적는다: 가장 작은 것 하나만 적으면 0.2 + 0.02에 0.29가 합격으로 보였다(598차 검토)
      const each = gaps.map((g) => (g.n < 0n ? { n: 0n, s: 0 } : cmp(g, span) > 0 ? span : g));
      const outs = values.map((d, i) => minus(d, plus(limits!.hi!, each[each.length > 1 ? i : 0]!)));
      bonus = each;
      const worst = outs.reduce<Dec | null>((m, d) => (d.n > 0n && (!m || cmp(d, m) > 0) ? d : m), null);
      if (worst) return say(/[ⓂⓁ]/.test(x.datums) ? 'size' : 'out', worst, bonus);
    }
  } else if (x.group === 'geo' && /[ⓂⓁ]/.test(x.datums)) open = true;
  if (limits && !bonus) {
    const outs = values.flatMap((d) => (limits.hi && cmp(d, limits.hi) > 0 ? [minus(d, limits.hi)] : limits.lo && cmp(d, limits.lo) < 0 ? [minus(d, limits.lo)] : []));
    const worst = most(outs);
    if (worst) return say(open ? 'size' : 'out', worst);
  }
  if (reads.some((r) => 'bad' in r)) return say('bad');
  // 기하 공차는 음수일 수 없다
  if (x.group === 'geo' && values.some((d) => d.n < 0n)) return { ...say('bad'), doubt: 'sign' };
  const gauges = reads.some((r) => 'gauge' in r);
  if (!limits && !gauges) return say(t?.ref ? 'ref' : t?.fit ? 'fit' : 'none');
  return say(reads.length < x.count ? 'part' : 'ok', null, bonus);
}
/** 반지름 · 지름을 바꿔 적었거나 단위를 바꿔 적은 듯한지: 벗어난 값을 고쳐 읽으면 한계 안(한계가 없으면 공칭의 1% 안)일 때만 */
function doubtOf(x: Row, values: readonly Dec[], n: Dec | null, l: Limits | null): Judged['doubt'] {
  if (!n || !n.n || x.group === 'geo' || !values.length) return undefined;
  const near = (v: number): boolean => (l ? (!l.lo || v >= value(l.lo) - 1e-9) && (!l.hi || v <= value(l.hi) + 1e-9) : false) || Math.abs(v / value(n) - 1) < 0.01;
  const all = values.map(value);
  if (all.every(near)) return undefined;
  const fits = (k: number): boolean => all.every((v) => near(v * k));
  if (/[Ø⌀]/.test(x.sign) && fits(2)) return 'radius';
  if (/R/.test(x.sign) && fits(0.5)) return 'diameter';
  if (x.unit === 'mm' && fits(25.4)) return 'inch';
  if (x.unit === 'in' && fits(1 / 25.4)) return 'mm';
  return all.some((v) => v < 0) && fits(-1) ? 'sign' : undefined;
}

/** 한 줄의 시료마다의 판정과, 줄의 판정(하나라도 벗어났으면 벗어남, 모두 재어 모두 합격이어야 합격) */
export function judgeRow(sheet: Pick<Sheet, 'rows' | 'samples'>, x: Row, general: readonly General[] = []): { cells: Judged[]; verdict: Verdict; off: Dec | null } {
  const sub = x.no.split('.')[1];
  const sizes = x.size ? sheet.rows.filter((r) => r.code === x.size!.code && !r.gone).sort(byNo) : [];
  // 나눈 줄이면 같은 차례의 것만
  const one = sizes.filter((r) => sub !== undefined && r.no.split('.')[1] === sub);
  const own = one.length ? one : sizes;
  const cells = sheet.samples.map((_, i) => {
    const read = own.map((r) => readCell(r.cells[i] ?? '', r).flatMap((q) => ('d' in q ? [q.d] : [])));
    // 여럿을 적은 크기의 줄이면 그 차례의 값
    const values = sub !== undefined && own.length === 1 && own[0]!.count > 1 ? (read[0]!.length === own[0]!.count ? read[0]!.slice(Number(sub) - 1, Number(sub)) : []) : read.flat();
    return judge(x, x.cells[i] ?? '', general, x.size && own[0] ? { limits: limitsOf(own[0], general), inner: x.size.inner, values } : null);
  });
  const ORDER: readonly Verdict[] = ['gone', 'out', 'bad', 'size', 'part', 'blank', 'none', 'fit', 'ref', 'ok'];
  const verdict = ORDER.find((v) => cells.some((c) => c.verdict === v)) ?? 'blank';
  // 어느 시료만 재고 나머지가 비었으면 덜 잰 것이다
  const some = verdict === 'blank' && cells.some((c) => c.reads.length > 0);
  return { cells, verdict: some ? 'part' : verdict, off: cells.reduce<Dec | null>((m, c) => (c.off && (!m || cmp(abs(c.off), abs(m)) > 0) ? c.off : m), null) };
}
export const signedText = signed;

// ───────────────────────── 번호 ─────────────────────────

/** 새 번호를 매긴다(쓴 번호는 되쓰지 않는다) */
export function addRows(s: Sheet, list: readonly Item[]): void {
  for (const x of list) s.rows.push({ ...x, no: String(s.next++), cells: s.samples.map(() => '') });
}
export const byNo = (a: Pick<Row, 'no'>, b: Pick<Row, 'no'>): number => {
  const [x, y] = [a.no, b.no].map((n) => n.split('.').map(Number)) as [number[], number[]];
  return x[0]! - y[0]! || (x[1] ?? 0) - (y[1] ?? 0);
};
/** 여럿인 줄을 자리마다 한 줄로(5 → 5.1 · 5.2 …). 적어 둔 값은 차례대로 나눈다 */
export function splitRow(s: Sheet, x: Row): void {
  if (x.count < 2 || x.at.length !== x.count || x.no.includes('.')) return;
  const names = tagsOf(x.name);
  const parts = x.at.map((at, i): Row => ({
    ...x, no: `${x.no}.${i + 1}`, count: 1, at: [at], marks: x.marks.length === x.count ? [x.marks[i]!] : [], name: names.length === x.count ? names[i]! : x.name,
    cells: x.cells.map((c) => pieces(c, x)[i] ?? ''),
  }));
  s.rows.splice(s.rows.indexOf(x), 1, ...parts);
}
/** 나눈 줄들을 다시 하나로 */
export function joinRow(s: Sheet, x: Row): void {
  const base = x.no.split('.')[0]!;
  const list = s.rows.filter((r) => r.no.split('.')[0] === base && r.no.includes('.')).sort(byNo);
  if (list.length < 2) return;
  const names = list.map((r) => r.name);
  const one: Row = {
    ...list[0]!, no: base, count: list.length, at: list.flatMap((r) => r.at), marks: list.flatMap((r) => r.marks), name: new Set(names).size > 1 ? names.join(', ') : names[0]!,
    // 덜 잰 줄의 자리는 비워 둘 길이 없어, 모두 적었을 때만 차례가 남는다
    cells: list[0]!.cells.map((_, i) => list.map((r) => r.cells[i]!.trim()).filter(Boolean).join(' ')),
  };
  s.rows.splice(s.rows.indexOf(list[0]!), 1, one);
  s.rows = s.rows.filter((r) => !list.includes(r));
}
const tagsOf = (name: string): string[] => name.split(', ');
/** 칸의 글을 값마다의 토막으로(적힌 글 그대로) */
function pieces(cell: string, x: Pick<Item, 'nominal' | 'unit'>): string[] {
  return readCell(cell, x).map((r) => ('d' in r ? show(r.d) : 'gauge' in r ? (r.gauge ? 'OK' : 'NG') : r.bad));
}
export const cellText = (cell: string, x: Pick<Item, 'nominal' | 'unit'>): string => pieces(cell, x).join(' ');

// ───────────────────────── 고친 파일 ─────────────────────────

/** 앞의 줄들을 지금 파일에서 찾은 것과 짝짓는다: 같은 것에는 번호와 잰 값이 남고, 달라진 것은 was에 앞의 것을 적고, 없어진 것은 gone. near는 같은 자리로 볼 거리(장면 단위) */
export function carry(old: Sheet, found: readonly Item[], near: number): Sheet {
  // 나눈 줄은 묶음째로 짝을 짓는다
  const bases = new Map<string, Row[]>();
  for (const r of old.rows) bases.set(r.no.split('.')[0]!, [...(bases.get(r.no.split('.')[0]!) ?? []), r]);
  const sets = [...bases.values()].map((l) => ({ rows: l.sort(byNo), at: l.flatMap((r) => r.at), count: l.reduce((n, r) => n + r.count, 0) }));
  const mate = new Map<(typeof sets)[number], Item>();
  const left = new Set(found);
  const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const shared = (a: readonly V3[], b: readonly V3[]): number => a.reduce((n, p) => n + (b.some((q) => far(p, q) <= near) ? 1 : 0), 0);
  const kin = (a: Item, b: Item): boolean => a.group === b.group && kindOf(a) === kindOf(b) && a.sign === b.sign && a.unit === b.unit;
  const same = (a: Item, b: Item): boolean => a.nominal === b.nominal || (a.nominal !== null && b.nominal !== null && Math.abs(Number(a.nominal) - Number(b.nominal)) <= 1e-7 * Math.abs(Number(a.nominal)));
  /** test가 가장 큰 점수를 준 것과 짝. only면 그런 것이 하나뿐일 때만 */
  const pass = (test: (s: (typeof sets)[number], r: Row, x: Item) => number, only = false): void => {
    for (const s of sets) {
      if (mate.has(s)) continue;
      const r = s.rows[0]!;
      const hits = [...left].filter((x) => kin(r, x)).map((x) => ({ x, n: test(s, r, x) })).filter((q) => q.n > 0);
      if (!hits.length || (only && (hits.length > 1 || sets.filter((o) => !mate.has(o) && kin(o.rows[0]!, hits[0]!.x) && test(o, o.rows[0]!, hits[0]!.x) > 0).length > 1))) continue;
      const best = hits.reduce((m, q) => (q.n > m.n ? q : m)).x;
      mate.set(s, best);
      left.delete(best);
    }
  };
  const bare = (s: (typeof sets)[number], x: Item): boolean => !s.at.length && !x.at.length;
  pass((s, r, x) => (same(r, x) && s.at.length === x.at.length && shared(s.at, x.at) === s.at.length && s.at.length && r.name === x.name ? 1 : 0));
  pass((s, r, x) => (same(r, x) && s.at.length === x.at.length && shared(s.at, x.at) === s.at.length && s.at.length ? 1 : 0));
  pass((s, r, x) => (bare(s, x) && same(r, x) && r.name === x.name ? 1 : 0), true);
  pass((s, r, x) => (same(r, x) ? shared(s.at, x.at) : 0));
  pass((s, _, x) => shared(s.at, x.at));
  pass((_, r, x) => (r.name && r.name === x.name && r.group !== 'hole' ? 1 : 0), true);
  pass((s, _, x) => (bare(s, x) ? 1 : 0), true);
  // 구멍의 가로 · 세로 자리는 뺀다: 세로가 같은 데에 새로 낸 구멍의 자리를 앞의 구멍의 것으로 잇게 된다(옮긴 구멍은 바로 아래에서)
  pass((s, r, x) => (same(r, x) && s.at.length && x.at.length && !/^hole\.[xy]$/.test(kindOf(r)) ? 1 : 0), true);
  // 옮긴 구멍: 남은 것 가운데 서로 가장 가까운 것끼리. 규격이 같으면 부품 크기의 10분의 1까지(더 멀면 빼고 새로 낸 것과 가를 수 없다), 지름까지 바뀌었으면 앞의 구멍과 겹칠 때만
  const closest = <T extends { at: readonly V3[] }>(list: readonly T[], p: V3): T | null => list.reduce<T | null>((m, q) => (!m || far(q.at[0]!, p) < far(m.at[0]!, p) ? q : m), null);
  for (const alike of [true, false])
    for (const x of [...left]) {
      if (!x.spec || x.at.length !== 1) continue;
      const m = x.marks[0];
      const most = alike ? 1000 * near : m && m.axis === undefined ? (m.r ?? 0) : 0;
      const pair = (r: Item, q: Item): boolean => kin(r, q) && (!alike || r.spec === q.spec);
      const s = closest(sets.filter((q) => !mate.has(q) && q.at.length === 1 && pair(q.rows[0]!, x)), x.at[0]!);
      if (!s || far(s.at[0]!, x.at[0]!) > most || closest([...left].filter((q) => q.at.length === 1 && pair(s.rows[0]!, q)), s.at[0]!) !== x) continue;
      mate.set(s, x);
      left.delete(x);
    }
  const rows = sets.flatMap((s): Row[] => {
    const x = mate.get(s);
    if (!x) return s.rows.map((r) => ({ ...r, gone: true as const, marks: [], was: undefined }));
    const r = s.rows[0]!;
    const was: NonNullable<Row['was']> = {};
    if (!same(r, x)) was.nominal = r.nominal ?? '';
    if (tolText(r.tol) !== tolText(x.tol)) was.tol = tolText(r.tol);
    if (s.count !== x.count) was.count = s.count;
    // 평평한 면의 점은 삼각형을 나눈 꼴에 따라 달라, 자리가 옮겨졌는지는 구멍과 축에서만 말한다
    const round = !!x.marks[0] && 'r' in x.marks[0];
    const { own, cells, no } = r;
    const note = Object.keys(was).length ? { was } : {};
    const kept = { ...(own === undefined ? {} : { own }), ...(round && s.at.length && shared(s.at, x.at) < Math.min(s.at.length, x.at.length) ? { was: { ...was, moved: true as const } } : note) };
    if (s.rows.length === 1 && !no.includes('.')) return [{ ...x, no, cells: [...cells], ...kept }];
    // 나눈 줄: 개수가 그대로면 자리마다, 달라졌으면 가장 가까운 자리의 값을 남긴다
    const names = tagsOf(x.name);
    const free = new Set(s.rows);
    /** 새로 생긴 자리에는 쓰지 않은 번호를 */
    let last = s.rows.reduce((m, q) => Math.max(m, Number(q.no.split('.')[1] ?? 0)), 0);
    return x.at.map((at, i): Row => {
      const prev = [...free].reduce<Row | null>((m, q) => (q.at[0] && far(q.at[0], at) <= near && (!m || far(q.at[0], at) < far(m.at[0]!, at)) ? q : m), null) ?? (s.count === x.count ? s.rows[i]! : null);
      if (prev) free.delete(prev);
      return { ...x, no: prev?.no ?? '', count: 1, at: [at], marks: x.marks.length === x.count ? [x.marks[i]!] : [], name: names.length === x.count ? names[i]! : x.name, cells: prev ? [...prev.cells] : old.samples.map(() => ''), ...(prev?.own === undefined ? {} : { own: prev.own }), ...(round && prev?.at[0] && far(prev.at[0], at) > near ? { was: { ...was, moved: true as const } } : note) };
    }).map((q) => (q.no ? q : { ...q, no: `${no.split('.')[0]}.${++last}` })).concat([...free].map((q) => ({ ...q, gone: true as const, marks: [], was: undefined })));
  });
  return { ...old, rows: rows.map((r) => { if (r.was === undefined) delete r.was; return r; }).sort(byNo) };
}
/** 짝을 지을 갈래: code에서 자리마다 다른 끝(@…)을 뺀 것 */
const kindOf = (x: Pick<Item, 'code'>): string => x.code.replace(/@.*$/, '');
/** 짝지은 것이 반은 되어야 같은 부품의 표로 본다 */
export const fitsPart = (s: Sheet): boolean => s.rows.length > 0 && s.rows.filter((r) => !r.gone).length * 2 >= s.rows.length;

/** 번호를 도면에 붙일 묶음으로: 같은 자리의 번호들은 하나로, 여럿인 줄은 첫 자리에 */
export function marksOf(rows: readonly Row[]): Mark[] {
  const out = new Map<string, Mark>();
  for (const r of rows) {
    const m = r.gone ? undefined : r.marks[0];
    if (!m) continue;
    const key = JSON.stringify(m.axis === undefined ? [m.at.map((v) => Number(v.toPrecision(7))), m.shaft ?? 0] : m.axis);
    const had = out.get(key);
    if (had) had.texts.push(r.no);
    else out.set(key, { ...m, texts: [r.no] });
  }
  return [...out.values()];
}

// ───────────────────────── 말 ─────────────────────────

/** 판정의 말(화면 글의 열쇠) */
export const VERDICTS: Record<Verdict, string> = { ok: '합격', out: '벗어남', bad: '읽지 못함', size: '가릴 수 없음', part: '덜 잼', blank: '아직 재지 않음', none: '한계 없음', fit: '끼움 기호만', ref: '참고 치수', gone: '이 파일에 없음' };
const DOUBTS: Record<NonNullable<Judged['doubt']>, string> = { radius: '반지름을 적은 듯합니다', diameter: '지름을 적은 듯합니다', inch: '인치로 적은 듯합니다', mm: 'mm로 적은 듯합니다', sign: '부호를 잘못 적은 듯합니다' };
/** 잴 것의 도면 꼴: 4× Ø8 +0.1/0 */
export function needText(x: Pick<Row, 'sign' | 'nominal' | 'count' | 'places' | 'tol' | 'own' | 'group' | 'mods' | 'datums' | 'unit'>): string {
  const n = x.nominal === null ? null : dec(x.nominal);
  const t = x.own === undefined ? x.tol : x.own;
  const deg = x.unit === '°' ? '°' : '';
  const size = x.group === 'geo' ? (dec(t?.max ?? '') ?? n) : n;
  return [x.count > 1 ? `${fmtCount(x.count)}×` : '', size ? `${x.sign}${show(size, x.places)}${deg}` : '', x.group === 'geo' ? x.mods : tolText(t, x.places), x.datums ? `| ${x.datums.replaceAll('|', ' | ')}` : ''].filter(Boolean).join(' ');
}
/** 데이텀이 있어야 뜻이 있는 기하 공차 */
const NEEDS = /^pmi\.(?:POSITION|ANGULARITY|PARALLELISM|PERPENDICULARITY|CONCENTRICITY|COAXIALITY|SYMMETRY|CIRCULAR_RUNOUT|TOTAL_RUNOUT)/;
/** 줄에 덧붙일 말(화면 글의 열쇠들) */
export function notesOf(x: Row, cells: readonly Judged[], l: Limits | null): string[] {
  const out: string[] = [];
  if (l?.from === 'general') out.push('일반 공차로 가렸습니다');
  if (x.group === 'geo' && NEEDS.test(x.code) && !x.datums) out.push('데이텀이 적혀 있지 않습니다');
  if (x.was?.nominal !== undefined) out.push(`앞 판의 공칭 ${x.was.nominal || '-'}`);
  if (x.was?.tol !== undefined) out.push(`앞 판의 공차 ${x.was.tol || '-'}`);
  if (x.was?.count) out.push(`앞 판의 개수 ${fmtCount(x.was.count)}`);
  if (x.was?.moved) out.push('자리가 옮겨졌습니다');
  if (cells.some((c) => c.verdict === 'part')) out.push(`모두 재야 합격입니다: ${fmtCount(x.count)}곳`);
  // 시료마다 「 / 」로. 많으면 가장 작은 것과 큰 것만
  const bonus = cells.flatMap(({ bonus: l }) => {
    if (!l?.some((d) => d.n > 0n)) return [];
    const [lo, hi] = [l.reduce((m, d) => (cmp(d, m) < 0 ? d : m)), l.reduce((m, d) => (cmp(d, m) > 0 ? d : m))];
    return [l.length > 6 ? `${show(lo)} ~ ${show(hi)}` : l.map((d) => show(d)).join(' ')];
  });
  if (bonus.length) out.push(`재료 조건으로 더한 여유 ${[...new Set(bonus)].join(' / ')}`);
  if (cells.some((c) => c.verdict === 'size')) out.push(/[ⓂⓁ]/.test(x.datums) && (x.size || !/[ⓂⓁ]/.test(x.mods)) ? '데이텀에 붙은 재료 조건은 셈하지 않습니다' : '같은 형체의 크기를 재야 재료 조건의 여유를 셈합니다');
  for (const q of new Set(cells.flatMap((c) => c.doubt ?? []))) out.push(DOUBTS[q]);
  return out;
}
/** 꼬리표들을 짧게: A1, A2, A3 → A1 – A3 */
export function shortName(name: string): string {
  const l = name.split(', ');
  if (l.length < 3) return name;
  const all = l.map((t) => /^([A-Z]+)(\d+)$/.exec(t));
  return all.every((m, i) => m && m[1] === all[0]![1] && Number(m[2]) === Number(all[0]![2]) + i) ? `${l[0]} – ${l[l.length - 1]}` : name;
}
