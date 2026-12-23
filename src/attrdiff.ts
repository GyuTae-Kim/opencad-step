/**
 * 모양 말고 달라진 것: 치수 · 기하 공차 · 데이텀(의미 PMI), 색, 재질 · 밀도, 제품 번호 · 설명 · 사용자 속성(568차 — 순수, 견주기 워커에서 돈다).
 *
 * 부품은 compareparts.ts가 짝지은 대로 받는다. 같다고 보는 것:
 *   PMI   같은 면(facetags.ts)에 붙은 같은 종류끼리. 값은 단위를 바꾸어 견주고, 한쪽이 다른 쪽을 반올림해 적은 것은 같다(sameNumber)
 *   색    파일이 면 · 바디 · 부품 · 놓인 자리에 적은 색 가운데 그려지는 것. 8비트 한 단의 차이는 같다
 *   글    앞뒤 빈칸과 유니코드 꼴만 다른 것은 같다. 밀도는 단위를 바꾸어
 * 짝을 하나로 정할 수 없으면 지어내지 않고 앞 판과 지금의 개수와 값을 적는다(many). 기하 공차의 이름(내보낼 때마다 바뀌는 번호), 형상 검증 값, 저장된 보기, 레이어는 보지 않는다
 */
import type { Mesh3d, Scene3d } from 'opencad-viewer3d/types';
import type { FaceRef } from './facediff';
import { faceKey, type FaceTags, faceTags } from './facetags';
import { type M4, transformPoint, type V3 } from './math';
import type { StepPmiSemantic } from './pmi';
import type { StepProductProps } from './props';
import type { StepMeta } from './scene';
import type { Shape } from './shapesame';

export type SpecWhat = 'dimension' | 'tolerance' | 'datum' | 'drawn' | 'color' | 'material' | 'density' | 'number' | 'description' | 'version' | 'definition' | 'prop';
/** 바뀐 몫: 값 · 공차(한계) · 데이텀 차례 · 데이텀 글자 · 붙은 면의 수 · 색 · 글 */
export type SpecRole = 'value' | 'tol' | 'datums' | 'letter' | 'faces' | 'color' | 'text';
export interface SpecLine {
  what: SpecWhat;
  /** PMI의 STEP 종류 이름 */
  type?: string;
  /** PMI · 속성의 이름 */
  name?: string;
  /** new 더해짐 · gone 빠짐 · place 같은 글자의 데이텀이 다른 면에 · many 짝을 정할 수 없어 개수와 값만. 없으면 was가 바뀐 것 */
  op?: 'new' | 'gone' | 'place' | 'many';
  /** 같은 말을 할 것의 수(색이면 면의 수, 0은 부품 전체) */
  n: number;
  /** 앞 판의 글과 지금 글. 적혀 있지 않으면 빈 글 */
  was: { role: SpecRole; a: string; b: string }[];
  /** 더해지거나 빠진 것의 값 */
  text?: string;
  /** many: 앞 판과 지금의 수. 붙은 면을 몰라 짝을 정할 수 없으면 loose */
  count?: [number, number];
  loose?: true;
  /** 밀도(kg/m³) */
  rho?: [number, number];
  /** 붙은 지금 문서의 면(빠진 것은 그 면이 남아 있을 때만) */
  now: [id: string, face: number][];
  /** 붙은 면의 상자(지금 문서 좌표, mm) */
  box?: [V3, V3];
}

/** 부품 자리 하나 */
export interface Half {
  /** 제품 정의 번호(모르면 0) */
  def: number;
  name: string;
  pid: string;
  props: StepProductProps | undefined;
  bodies: readonly { mesh: Mesh3d; table: number }[];
}
/** 겹쳐 놓은 모양 한 쌍. at은 모양의 바디 차례대로 Half.bodies의 칸, T는 앞 모양 → 지금 모양, links는 facediff.ts가 짝지은 면들 */
export interface Link {
  a: { shape: Shape; at: readonly number[] };
  b: { shape: Shape; at: readonly number[] };
  T: M4;
  links?: readonly (readonly [readonly FaceRef[], readonly FaceRef[]])[];
}
/** 부품 짝. links가 비면 두 판의 면을 이을 수 없다. turns는 대칭이라 어느 쪽으로 돌아갔는지 모를 때의 다른 겹침들 */
export interface HalfPair {
  a: Half;
  b: Half;
  links: () => readonly Link[];
  turns?: () => readonly (readonly Link[])[];
}

// ───────────────────────── 값 견주기 ─────────────────────────

/** 단위 기호 → [갈래, mm · 도로 바꾸는 배율] */
const UNITS = new Map<string, [string, number]>([['mm', ['mm', 1]], ['cm', ['mm', 10]], ['m', ['mm', 1000]], ['µm', ['mm', 1e-3]], ['in', ['mm', 25.4]], ['ft', ['mm', 304.8]], ['°', ['°', 1]], ['rad', ['°', 180 / Math.PI]]]);
/** 앞 글자(낱말의 일부가 아니게) · 부호 · 수 · 단위. 「H7」 「M8」의 수는 글자다 */
const NUMBER = /(^|[^\w.])([+-]?)(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(\s?(?:mm|cm|µm|ft|in|rad|m|°)(?!\w))?(?!\w)/g;
const PLUS_MINUS = /±\s?(\d+(?:\.\d+)?(?:e[+-]?\d+)?(?:\s?(?:mm|cm|µm|ft|in|rad|m|°)(?!\w))?)/g;
interface Num {
  v: number;
  /** 적힌 소수 자리와 유효 숫자 */
  places: number;
  digits: number;
  unit: string;
}
function numberOf(sign: string, raw: string, unit: string): Num {
  const [m, e] = raw.split('e');
  const [i, d = ''] = m!.split('.');
  return { v: Number(sign + raw), places: Math.max(0, d.length - Number(e ?? 0)), digits: (i! + d).replace(/^0+/, '').length, unit };
}
/**
 * 같은 값인지: 상대 차 2e−7까지이거나, 한쪽이 다른 쪽을 제 소수 자리로 반올림해 적은 것. 뒤의 것은 아주 가까울 때만(0.5 µm와 1% 안).
 * 단위가 다르거나 한쪽이 일곱 자리 넘게 적혀 단위를 바꾼 값으로 보이면 0.01 mm와 2% 안(0.05 mm를 0.002 in으로 적는다)이거나 넷째 유효 숫자까지 같을 때.
 * 넷째 자리까지 같아도 인치 소수 둘째 자리(단위가 같으면 셋째 자리)의 반올림보다 크게 다르면 다른 값이다 — 1008과 1007.500019, 2400 mm와 94.47 in.
 * 25와 25.002, 0.1과 0.05도 다른 값이다
 */
export function sameNumber(x: Num, y: Num): boolean {
  const [ux, uy] = [UNITS.get(x.unit), UNITS.get(y.unit)];
  if (ux && uy && ux[0] !== uy[0]) return false;
  const [kx, ky] = [ux?.[1] ?? uy?.[1] ?? 1, uy?.[1] ?? ux?.[1] ?? 1];
  const [a, b] = [x.v * kx, y.v * ky];
  const d = Math.abs(a - b);
  const most = Math.max(Math.abs(a), Math.abs(b));
  if (d <= 2e-7 * most) return true;
  const round = (c: Num, kc: number, f: Num, mf: number): boolean =>
    Math.abs(mf / kc - c.v) <= 0.5000001 * 10 ** -c.places && (kx !== ky || f.digits >= 7 ? (c.digits >= 4 && d <= (kx !== ky ? 0.13 : 0.013)) || (d <= 0.01 && d <= 0.02 * most) : d <= 5e-4 && d <= 0.01 * most);
  return round(x, kx, y, b) || round(y, ky, x, a);
}
/** 글을 수와 나머지로. ±는 두 한계로 푼다 */
function parse(s: string, unit: string): { rest: string; nums: Num[] } {
  const nums: Num[] = [];
  const rest = s.normalize('NFC').replace(PLUS_MINUS, '+$1/-$1').replace(NUMBER, (_, before: string, sign: string, raw: string, u?: string) => {
    nums.push(numberOf(sign, raw, u?.trim() ?? unit));
    return `${before}#`;
  });
  return { rest: rest.replace(/\s+/g, ' ').trim(), nums };
}
/** 수는 값으로, 나머지는 글자로 견준다. unit은 적지 않은 단위 */
export function sameText(a: string, b: string, ua = '', ub = ''): boolean {
  if (a === b && ua === ub) return true;
  const [p, q] = [parse(a, ua), parse(b, ub)];
  return p.rest === q.rest && p.nums.length === q.nums.length && p.nums.every((x, i) => sameNumber(x, q.nums[i]!));
}
/** 치수의 위아래 한계(「24.9 ~ 25.1」이나 공칭에 ±를 더한 것). 가를 수 없으면 null */
function limits(value: string, tol: string, unit: string): [Num, Num] | null {
  const [v, t] = [parse(value, unit), parse(tol, unit)];
  for (const x of tol ? [t] : [v]) if (x.rest === '# ~ #') return [x.nums[0]!, x.nums[1]!];
  if (t.rest !== '#/#' || !v.nums.length) return null;
  const [n, hi, lo] = [v.nums[0]!, t.nums[0]!, t.nums[1]!];
  if ([hi, lo].some((x) => x.unit !== n.unit)) return null;
  const at = (x: Num): Num => numberOf('', String(Number((n.v + x.v).toPrecision(10))), n.unit);
  return [at(lo), at(hi)];
}

const clean = (s: string | undefined): string => (s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
/** 속성 값: 수와 단위뿐인 글(여럿이면 쉼표로)만 값으로 견준다 — 「Rev 01」과 「Rev 1」은 다른 글이다 */
const sameValue = (a: string, b: string): boolean => {
  const [x, y] = [clean(a), clean(b)];
  const only = /^#(, #)*$/;
  return x === y || (only.test(parse(x, '').rest) && only.test(parse(y, '').rest) && sameText(x, y));
};

// ───────────────────────── PMI ─────────────────────────

/** 파일 하나의 의미 PMI와 붙은 면([형상 표, 면]) */
interface Note {
  r: StepPmiSemantic;
  faces: [table: number, face: number][];
}
/** 짝을 볼 PMI 하나: 붙은 면의 번호(모르면 null)와 그 면([그물 id, 면]) */
interface Pinned {
  r: StepPmiSemantic;
  set: ReadonlySet<string> | null;
  at: [string, number][];
}
const split = (x: Pinned): NonNullable<StepPmiSemantic['split']> => x.r.split ?? { value: x.r.value, tol: '', datums: '', unit: '', owner: 0 };
/** 공차 글에 단위가 없으면 붙인다 */
const withUnit = (tol: string, unit: string): string => (tol && unit && !/[a-zµ°]/i.test(tol) ? `${tol}${unit === '°' ? '' : ' '}${unit}` : tol);

/** 두 PMI의 다른 몫(같으면 빈 목록) */
function changes(x: Pinned, y: Pinned): SpecLine['was'] {
  const [p, q] = [split(x), split(y)];
  if (x.r.kind === 'datum') return clean(p.value) === clean(q.value) ? [] : [{ role: 'letter', a: p.value, b: q.value }];
  const out: SpecLine['was'] = [];
  const [value, tol] = [sameText(p.value, q.value, p.unit, q.unit), sameText(p.tol, q.tol, p.unit, q.unit)];
  // 한쪽은 공칭과 ± 공차로, 다른 쪽은 위아래 한계로 적었을 수 있다
  const both = (value && tol) || !(value || p.value.includes('~') !== q.value.includes('~')) ? null : [limits(p.value, p.tol, p.unit), limits(q.value, q.tol, q.unit)];
  if (!both?.[0]?.every((v, i) => both[1] && sameNumber(v, both[1][i]!))) {
    if (!value) out.push({ role: 'value', a: p.value, b: q.value });
    if (!tol) out.push({ role: 'tol', a: withUnit(p.tol, p.unit), b: withUnit(q.tol, q.unit) });
  }
  if (clean(p.datums) !== clean(q.datums)) out.push({ role: 'datums', a: p.datums, b: q.datums });
  return out;
}

const texts = (l: readonly Pinned[]): string => {
  const n = new Map<string, number>();
  for (const x of l) n.set(x.r.value, (n.get(x.r.value) ?? 0) + 1);
  return [...n].map(([t, k]) => `${t || '—'}${k > 1 ? ` ×${k}` : ''}`).join(', ');
};
const push = <K, T>(m: Map<K, T[]>, k: K, v: T): void => {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
};

/** 두 판의 PMI 목록 → 다른 것들. seat는 앞 판 PMI가 붙었던 면 가운데 지금 문서에 남은 것 */
function diffNotes(A: readonly Pinned[], B: readonly Pinned[], seat: (x: Pinned) => [string, number][]): SpecLine[] {
  const out: SpecLine[] = [];
  const say = (x: Pinned | null, y: Pinned | null, line: Partial<SpecLine>): void => {
    const { r } = (y ?? x)!;
    out.push({ what: r.kind, type: r.type, ...(r.name ? { name: r.name } : {}), n: 1, was: [], now: y ? y.at : seat(x!), ...line });
  };
  const only = (x: Pinned, op: 'new' | 'gone'): void => say(op === 'gone' ? x : null, op === 'new' ? x : null, { op, text: x.r.value });
  const kinds = new Map<string, { a: Pinned[]; b: Pinned[] }>();
  const slot = ({ r }: Pinned): string => (r.kind === 'datum' ? 'datum' : `${r.type}|${r.kind === 'dimension' ? clean(r.name).toLowerCase() : ''}`);
  for (const [side, l] of [['a', A], ['b', B]] as const) for (const x of l) (kinds.get(slot(x)) ?? kinds.set(slot(x), { a: [], b: [] }).get(slot(x))!)[side].push(x);
  const where = (x: Pinned): string => (x.set ? [...x.set].sort((p, q) => (p < q ? -1 : 1)).join(' ') : '');
  for (const { a, b } of kinds.values()) {
    const spots = new Map<string, { a: Pinned[]; b: Pinned[] }>();
    for (const [side, l] of [['a', a], ['b', b]] as const) for (const x of l) (spots.get(where(x)) ?? spots.set(where(x), { a: [], b: [] }).get(where(x))!)[side].push(x);
    let [gone, fresh]: Pinned[][] = [[], []];
    for (const [key, s] of spots) {
      // 1. 같은 면에 붙은 같은 값은 지운다
      let [p, q] = [s.a, [...s.b]];
      p = p.filter((x) => {
        const i = q.findIndex((y) => !changes(x, y).length);
        if (i >= 0) q.splice(i, 1);
        return i < 0;
      });
      if (!p.length || !q.length) {
        if (key) (gone.push(...p), fresh.push(...q));
        else for (const x of [...p, ...q]) only(x, p.length ? 'gone' : 'new');
        continue;
      }
      const many = (): void => {
        const now = q.flatMap((y) => y.at);
        say(p[0]!, q[0]!, { op: 'many', n: 1, count: [p.length, q.length], was: [{ role: 'value', a: texts(p), b: texts(q) }], now, ...(key ? {} : { loose: true as const }) });
      };
      if (!key) {
        many();
        continue;
      }
      // 2. 여럿이면 공칭 값이 같은 것끼리 먼저. 그래도 하나씩 남지 않으면 짝을 정하지 않는다
      const like = (x: Pinned, y: Pinned): boolean => !changes(x, y).some((c) => c.role === 'value' || c.role === 'letter');
      if (p.length + q.length > 2)
        for (const x of [...p]) {
          const [m, l] = [q.filter((y) => like(x, y)), p.filter((y) => like(y, x))];
          if (m.length !== 1 || l.length !== 1) continue;
          say(x, m[0]!, { was: changes(x, m[0]!) });
          p = p.filter((y) => y !== x);
          q = q.filter((y) => y !== m[0]);
        }
      const [x, y] = [p[0], q[0]];
      if (!x || !y) (gone.push(...p), fresh.push(...q));
      else if (p.length === q.length && p.every((z) => !changes(z, x).length) && q.every((z) => !changes(z, y).length)) p.forEach((z, i) => say(z, q[i]!, { was: changes(z, q[i]!) }));
      else many();
    }
    // 3. 붙은 면이 늘거나 준 것: 한쪽이 다른 쪽을 품고, 그런 것이 서로 하나뿐일 때. 값까지 같은 것이 먼저다
    const holds = (x: Pinned, y: Pinned): boolean => {
      const [s, l] = x.set!.size < y.set!.size ? [x.set!, y.set!] : [y.set!, x.set!];
      return s.size > 0 && [...s].every((t) => l.has(t));
    };
    for (const fit of [(x: Pinned, y: Pinned): boolean => holds(x, y) && !changes(x, y).length, holds]) {
      const met = new Set<Pinned>();
      for (const x of gone) {
        const m = fresh.filter((y) => fit(x, y));
        if (m.length !== 1 || gone.filter((z) => fit(z, m[0]!)).length !== 1) continue;
        say(x, m[0]!, { was: [...changes(x, m[0]!), { role: 'faces', a: String(x.set!.size), b: String(m[0]!.set!.size) }] });
        met.add(x).add(m[0]!);
      }
      [gone, fresh] = [gone, fresh].map((l) => l.filter((x) => !met.has(x))) as [Pinned[], Pinned[]];
    }
    // 4. 데이텀은 글자가 이름이다: 두 판에 하나씩만 있는 글자는 같은 데이텀
    for (const x of a[0]?.r.kind === 'datum' ? [...gone] : []) {
      const same = (l: readonly Pinned[]): Pinned[] => l.filter((y) => clean(split(y).value) === clean(split(x).value));
      const [y] = same(fresh);
      if (!y || same(a).length !== 1 || same(b).length !== 1) continue;
      say(x, y, { op: 'place', text: y.r.value });
      gone = gone.filter((z) => z !== x);
      fresh = fresh.filter((z) => z !== y);
    }
    for (const x of gone) only(x, 'gone');
    for (const y of fresh) only(y, 'new');
  }
  return merged(out);
}

const ORDER: readonly SpecWhat[] = ['dimension', 'tolerance', 'datum', 'drawn', 'color', 'material', 'density', 'number', 'description', 'version', 'definition', 'prop'];
/** 같은 말을 하는지(붙은 면과 기하 공차의 이름은 보지 않는다) */
export const specKey = (l: SpecLine): string => JSON.stringify([l.what, l.type, l.what === 'tolerance' ? '' : l.name, l.op, l.n, l.was, l.text, l.count, l.loose, l.rho]);
/** 파일에 적은 차례에 매이지 않게 */
const ordered = (lines: readonly SpecLine[]): SpecLine[] =>
  lines.map((l) => ({ l, w: ORDER.indexOf(l.what), k: specKey(l) })).sort((x, y) => x.w - y.w || (x.k < y.k ? -1 : +(x.k > y.k))).map((x) => x.l);

/** 똑같은 말은 한 줄로(공차의 이름은 저마다라 여럿이면 적지 않는다) */
function merged(lines: readonly SpecLine[]): SpecLine[] {
  const out = new Map<string, SpecLine>();
  for (const l of lines) {
    const key = JSON.stringify([l.what, l.type, l.what === 'dimension' ? l.name : '', l.op, l.was, l.text, l.count]);
    const had = out.get(key);
    if (!had) {
      out.set(key, { ...l, now: [...l.now] });
      continue;
    }
    had.n += l.n;
    if (had.name !== l.name) delete had.name;
    for (const f of l.now) if (!had.now.some((g) => g[0] === f[0] && g[1] === f[1])) had.now.push(f);
  }
  return [...out.values()];
}

// ───────────────────────── 색 ─────────────────────────

type Color = readonly number[];
/** 파일이 색을 적지 않은 형상의 색(scene.ts DEFAULT_COLOR) */
const PLAIN: Color = [0.75, 0.75, 0.78, 1];
const sameColor = (a: Color, b: Color): boolean => [0, 1, 2, 3].every((i) => Math.abs((a[i] ?? 1) - (b[i] ?? 1)) <= 0.006);
/** #RRGGBB(반투명하면 뒤에 불투명도). 파일이 적지 않았으면 빈 글 */
const colorText = (c: Color): string =>
  PLAIN.every((v, i) => Math.fround(c[i] ?? 1) === Math.fround(v)) ? '' : `#${c.slice(0, 3).map((v) => Math.round(Math.fround(Math.max(0, Math.min(1, v))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}${(c[3] ?? 1) < 0.994 ? ` ${Math.round(c[3]! * 100)}%` : ''}`;
const plainOf = (h: Half): Color | null => {
  const c = h.bodies[0]?.mesh.color ?? PLAIN;
  return h.bodies.every((b) => !b.mesh.colors && sameColor(b.mesh.color ?? PLAIN, c)) ? c : null;
};

// ───────────────────────── 모으기 ─────────────────────────

const CHECKED = /validation/i;
const MEASURED = /volume|area|cent(er|re|roid)/i;
/** 견줄 사용자 속성: 형상 검증 값은 모양 견주기의 몫이다 */
const itemsOf = (p: StepProductProps | undefined): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const [k, v] of p?.items ?? []) if (!CHECKED.test(k) && !(p!.check && MEASURED.test(k))) push(m, clean(k), v);
  return m;
};

/** 재질 · 제품 번호 · 설명 · 사용자 속성 */
export function diffProps(a: Pick<Half, 'name' | 'pid' | 'props'>, b: Pick<Half, 'name' | 'pid' | 'props'>): SpecLine[] {
  const out: SpecLine[] = [];
  const line = (what: SpecWhat, x: string, y: string, more: Partial<SpecLine> = {}): void => {
    out.push({ what, n: 1, was: [{ role: 'text', a: x, b: y }], now: [], ...more });
  };
  const [p, q] = [a.props ?? {}, b.props ?? {}];
  const text = (what: SpecWhat, x: string | undefined, y: string | undefined): void => {
    if (clean(x) !== clean(y)) line(what, clean(x), clean(y));
  };
  text('material', p.material, q.material);
  const [d, e] = [p.density ?? 0, q.density ?? 0];
  if (Math.abs(d - e) > 5e-4 * Math.max(d, e)) out.push({ what: 'density', n: 1, was: [], rho: [d, e], now: [] });
  // 번호가 두 판 모두 이름 그대로면 이름 바뀜이 말한다. 빈 번호는 파일이 적지 않은 것이다
  if (a.pid && b.pid && !(a.pid === a.name && b.pid === b.name)) text('number', a.pid, b.pid);
  text('description', p.description, q.description);
  text('version', p.version, q.version);
  text('definition', p.definition, q.definition);
  const [m, n] = [itemsOf(a.props), itemsOf(b.props)];
  for (const name of new Set([...m.keys(), ...n.keys()])) {
    const right = [...(n.get(name) ?? [])];
    const left = (m.get(name) ?? []).filter((x) => {
      const i = right.findIndex((y) => sameValue(x, y));
      if (i >= 0) right.splice(i, 1);
      return i < 0;
    });
    const more = name ? { name } : {};
    if (left.length === 1 && right.length === 1) line('prop', clean(left[0]), clean(right[0]), more);
    else if (left.length && right.length) line('prop', left.map(clean).join(', '), right.map(clean).join(', '), { ...more, op: 'many', count: [left.length, right.length] });
    else for (const x of [...left, ...right]) out.push({ what: 'prop', op: left.length ? 'gone' : 'new', n: 1, was: [], text: clean(x), now: [], ...more });
  }
  return merged(out);
}

/** 파일 하나 */
interface File {
  meta: StepMeta;
  meshes: Map<string, { mesh: Mesh3d; table: number }>;
  /** 제품 정의 → 그 부품에만 붙은 PMI. 0은 여러 부품에 걸치거나 조립의 것 */
  notes: Map<number, Note[]>;
}

/** 두 파일의 PMI · 색 · 속성을 쥐고 부품 짝마다 견준다 */
export class Specs {
  private readonly files: [File, File];
  private readonly tags = new Map<Shape, { b: Shape; T: M4; links: Link['links']; tags: FaceTags }[]>();

  /** mm는 지금 문서의 장면 단위 1이 몇 mm인지 */
  constructor(sides: readonly [Scene3d, Scene3d], halves: readonly [readonly Half[], readonly Half[]], private readonly mm: number) {
    // 두 파일이 모두 부품 하나면 조립에 붙은 것도 그 부품의 것이다
    const lone = halves.every((l) => l.length === 1);
    this.files = [0, 1].map((k) => {
      const [scene, list] = [sides[k]!, halves[k]!];
      const meta = scene.meta as unknown as StepMeta;
      return { meta, meshes: new Map(scene.meshes.map((mesh, i) => [mesh.id, { mesh, table: meta.meshFaceTable?.[i] ?? -1 }])), notes: notesOf(meta, list, lone ? list[0]!.def : 0) };
    }) as [File, File];
  }

  /** 부품 짝 하나에서 다른 것. alone이면 파일에 이 부품뿐이라 그림 PMI도 */
  part(p: HalfPair, alone = false): SpecLine[] {
    const { a, b } = p;
    const drawn = alone ? this.drawn() : [];
    const [x, y] = this.files.map((f, k) => f.notes.get([a, b][k]!.def) ?? []) as [Note[], Note[]];
    const props = diffProps(a, b);
    const [ca, cb] = [plainOf(a), plainOf(b)];
    const whole = ca && cb;
    const colors = whole && a.bodies.length && b.bodies.length && !sameColor(ca, cb) ? [paint(ca, cb, 0, [])] : [];
    if (whole && ![...x, ...y].some((n) => n.faces.length)) return ordered([...diffNotes(this.pin(x, a), this.pin(y, b), () => []), ...drawn, ...colors, ...props]);
    // 옮겨진 대칭 부품은 어느 면이 어느 면인지 정할 수 없다: 가장 적게 달라 보이는 쪽으로
    let best: SpecLine[] | null = null;
    const look = (links: readonly Link[]): boolean => {
      const t = this.join(p, links);
      const got = [...diffNotes(this.pin(x, a, t?.old), this.pin(y, b, t?.now), (n) => this.left(n, b, t)), ...(whole || !t ? [] : this.repaint(a, b, t))];
      if (!best || got.length < best.length) best = got;
      return !best.length;
    };
    if (!look(p.links())) for (const l of p.turns?.() ?? []) if (look(l)) break;
    return ordered(this.boxed([...best!, ...drawn, ...colors, ...props]));
  }

  /** 조립에 붙은 것: 여러 부품에 걸친 치수 · 공차, 부품에 붙지 않은 것, 그림 PMI. pairs는 이 파일들의 부품 짝 */
  top(pairs: readonly HalfPair[]): SpecLine[] {
    const [x, y] = this.files.map((f) => f.notes.get(0) ?? []) as [Note[], Note[]];
    // 걸친 부품마다 처음 놓인 짝에서 면의 번호를 얻는다
    const firsts = [0, 1].map((k) => {
      const m = new Map<number, number>();
      pairs.forEach((p, i) => {
        for (const { table } of (k ? p.b : p.a).bodies) if (!m.has(table)) m.set(table, i);
      });
      return m;
    });
    const memo = new Map<number, ReturnType<Specs['join']>>();
    const at = (i: number): ReturnType<Specs['join']> => {
      if (!memo.has(i)) memo.set(i, this.join(pairs[i]!, pairs[i]!.links()));
      return memo.get(i)!;
    };
    const pin = (l: readonly Note[], k: 0 | 1): Pinned[] =>
      l.map((n): Pinned => {
        const set = new Set<string>();
        const on: Pinned['at'] = [];
        let known = n.faces.length > 0;
        for (const [table, f] of n.faces) {
          const i = firsts[k]!.get(table);
          const half = i === undefined ? undefined : k ? pairs[i]!.b : pairs[i]!.a;
          const j = half ? half.bodies.findIndex((b) => b.table === table) : -1;
          const t = i === undefined ? undefined : at(i);
          const tag = t?.[k ? 'now' : 'old'].get(faceKey(j, f));
          // 짝이 없는 부품(더해지거나 빠짐)의 면은 저마다 다른 면이다
          if (i === undefined) set.add(`${k}|${table}/${f}`);
          else if (tag === undefined) known = false;
          else set.add(`${i}|${tag}`);
          if (half) on.push([half.bodies[j]!.mesh.id, f]);
        }
        return { r: n.r, set: known ? set : null, at: on };
      });
    const seat = (n: Pinned): [string, number][] =>
      [...(n.set ?? [])].flatMap((s) => {
        const [i, tag] = s.split('|');
        return tag!.includes('/') ? [] : this.nowFaces(pairs[Number(i)]!.b, at(Number(i)), tag!);
      });
    return ordered(this.boxed([...diffNotes(pin(x, 0), pin(y, 1), seat), ...this.drawn()]));
  }

  /** 그림 PMI(선으로만 그린 것): 개수와 이름만 */
  drawn(): SpecLine[] {
    const [a, b] = this.files.map((f) => (f.meta.pmi?.presentations ?? []).map((x) => clean(x.name))) as [string[], string[]];
    const right = [...b];
    const left = a.filter((x) => {
      const i = right.indexOf(x);
      if (i >= 0) right.splice(i, 1);
      return i < 0;
    });
    if (!left.length && !right.length) return [];
    // 이름이 거의 맞지 않으면 내보낼 때마다 새로 매긴 이름이다
    const named = (a.length - left.length) * 2 >= Math.max(a.length, b.length) || !a.length || !b.length;
    if (!named && a.length === b.length) return [];
    const list = (l: readonly string[]): string => [...new Set(l.filter(Boolean))].join(', ');
    return [{ what: 'drawn', op: 'many', n: 1, count: [a.length, b.length], was: named ? [{ role: 'text', a: list(left), b: list(right) }] : [], now: [] }];
  }

  /** 짝지은 바디들의 면 번호를 부품 하나로(Half.bodies의 칸/면 → 번호 글) */
  private join(p: HalfPair, links: readonly Link[]): { old: Map<string, string>; now: Map<string, string> } | null {
    if (!links.length) return null;
    const out = { old: new Map<string, string>(), now: new Map<string, string>() };
    const put = (at: readonly number[], from: ReadonlyMap<string, number>, to: Map<string, string>, i: number): void => {
      for (const [k, tag] of from) {
        const [b, f] = k.split('/');
        to.set(`${at[Number(b)]!}/${f}`, `${i}.${tag}`);
      }
    };
    links.forEach((l, i) => {
      const t = this.tagsOf(l);
      put(l.a.at, t.old, out.old, i);
      put(l.b.at, t.now, out.now, i);
    });
    // 짝이 없는 바디(더해지거나 빠진 것)의 면도 저마다 다른 면이다
    for (const [h, m, k] of [[p.a, out.old, 'a'], [p.b, out.now, 'b']] as const)
      h.bodies.forEach((x, i) => {
        const n = this.files[k === 'a' ? 0 : 1].meta.faceTables?.[x.table]?.kinds.length ?? 0;
        if (links.some((l) => l[k].at.includes(i))) return;
        for (let f = 0; f < n; f++) m.set(faceKey(i, f), `${k}${i}.${f}`);
      });
    return out;
  }
  private tagsOf(l: Link): FaceTags {
    const list = this.tags.get(l.a.shape) ?? this.tags.set(l.a.shape, []).get(l.a.shape)!;
    const near = (T: M4): boolean => T.every((v, i) => Math.abs(v - l.T[i]!) <= (i > 11 ? l.b.shape.tol / 8 : 1e-8));
    let hit = list.find((x) => x.b === l.b.shape && x.links === l.links && near(x.T));
    if (!hit) list.push((hit = { b: l.b.shape, T: l.T, links: l.links, tags: faceTags(l.a.shape, l.b.shape, l.T, l.links) }));
    return hit.tags;
  }

  /** PMI마다 붙은 면의 번호 */
  private pin(l: readonly Note[], h: Half, tags?: ReadonlyMap<string, string>): Pinned[] {
    return l.map((n): Pinned => {
      const set = new Set<string>();
      const at: Pinned['at'] = [];
      let known = n.faces.length > 0;
      for (const [table, f] of n.faces)
        h.bodies.forEach((b, i) => {
          if (b.table !== table) return;
          at.push([b.mesh.id, f]);
          const t = tags?.get(faceKey(i, f));
          if (t === undefined) known = false;
          else set.add(t);
        });
      return { r: n.r, set: known ? set : null, at };
    });
  }
  /** 번호가 tag인 지금 면들 */
  private nowFaces(b: Half, t: { now: Map<string, string> } | null, tag: string): [string, number][] {
    return [...(t?.now ?? [])].flatMap(([k, v]): [string, number][] => {
      const [i, f] = k.split('/');
      return v === tag ? [[b.bodies[Number(i)]!.mesh.id, Number(f)]] : [];
    });
  }
  private left(n: Pinned, b: Half, t: { now: Map<string, string> } | null): [string, number][] {
    return [...(n.set ?? [])].flatMap((tag) => this.nowFaces(b, t, tag));
  }

  /** 면마다 색이 다른 부품: 같은 면끼리 */
  private repaint(a: Half, b: Half, t: { old: Map<string, string>; now: Map<string, string> }): SpecLine[] {
    const by = [0, 1].map((k) => {
      const m = new Map<string, { c: Color; at: [string, number] }[]>();
      for (const [key, tag] of k ? t.now : t.old) {
        const [i, f] = key.split('/').map(Number) as [number, number];
        const { mesh, table } = (k ? b : a).bodies[i]!;
        const start = this.files[k]!.meta.faceTables?.[table]?.triStart;
        if (!start || start[f + 1]! <= start[f]!) continue;
        const v = 4 * (mesh.indices ? mesh.indices[3 * start[f]!]! : 3 * start[f]!);
        push(m, tag, { c: mesh.colors ? Array.from(mesh.colors.subarray(v, v + 4)) : (mesh.color ?? PLAIN), at: [mesh.id, f] });
      }
      return m;
    }) as [Map<string, { c: Color; at: [string, number] }[]>, Map<string, { c: Color; at: [string, number] }[]>];
    const lines = new Map<string, SpecLine>();
    let same = 0;
    for (const [tag, now] of by[1]) {
      const old = by[0].get(tag);
      if (!old) continue;
      const lost = old.find((x) => !now.some((y) => sameColor(x.c, y.c)));
      const fresh = now.find((x) => !old.some((y) => sameColor(x.c, y.c)));
      if (!lost && !fresh) {
        same++;
        continue;
      }
      const [from, to] = [(lost ?? old[0]!).c, (fresh ?? now[0]!).c];
      const key = `${colorText(from)}>${colorText(to)}`;
      const l = lines.get(key);
      if (l) for (const x of now) (l.now.push(x.at), l.n++);
      else lines.set(key, paint(from, to, now.length, now.map((x) => x.at)));
    }
    // 모든 면이 똑같이 바뀌었으면 부품 전체다
    const list = [...lines.values()];
    return list.length === 1 && !same && list[0]!.n === [...by[1].values()].reduce((s, l) => s + l.length, 0) ? [{ ...list[0]!, n: 0, now: [] }] : list;
  }

  /** 줄마다 붙은 면의 상자. 지금 문서에 남은 면이 없으면 두지 않는다 */
  private boxed(lines: SpecLine[]): SpecLine[] {
    const { meshes, meta } = this.files[1];
    for (const l of lines) {
      if (!l.now.length) continue;
      const box: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      for (const [id, f] of l.now) {
        const { mesh, table } = meshes.get(id)!;
        const start = meta.faceTables![table]!.triStart;
        const o = mesh.origin ?? [0, 0, 0];
        for (let i = 3 * start[f]!; i < 3 * start[f + 1]!; i++) {
          const k = 3 * (mesh.indices ? mesh.indices[i]! : i);
          const p = [0, 1, 2].map((c) => mesh.positions[k + c]! + o[c]!) as V3;
          const q = mesh.matrix ? transformPoint(Float64Array.from(mesh.matrix), p) : p;
          for (let c = 0; c < 3; c++) [box[0][c], box[1][c]] = [Math.min(box[0][c]!, q[c]! * this.mm), Math.max(box[1][c]!, q[c]! * this.mm)];
        }
      }
      l.box = box;
    }
    return lines;
  }
}

const paint = (a: Color, b: Color, n: number, now: SpecLine['now']): SpecLine => ({ what: 'color', n, was: [{ role: 'color', a: colorText(a), b: colorText(b) }], now });

/** 의미 PMI를 부품마다 나눈다. 붙은 면을 하나도 그리지 않은 것(숨긴 부품)은 뺀다 */
function notesOf(meta: StepMeta, halves: readonly Half[], lone: number): Map<number, Note[]> {
  const out = new Map<number, Note[]>();
  const list = meta.pmi?.semantic ?? [];
  if (!list.length) return out;
  const want = new Set(list.flatMap((r) => r.faces ?? []));
  const at = new Map<number, [number, number][]>();
  meta.faceTables?.forEach((t, table) => {
    for (let f = 0; f < t.stepIds.length; f++) if (want.has(t.stepIds[f]!)) push(at, t.stepIds[f]!, [table, f] as [number, number]);
  });
  const defs = new Map<number, Set<number>>();
  for (const h of halves) for (const { table } of h.bodies) (defs.get(table) ?? defs.set(table, new Set()).get(table)!).add(h.def);
  const parts = new Set(halves.map((h) => h.def));
  for (const r of list) {
    const faces = (r.faces ?? []).flatMap((id) => at.get(id) ?? []);
    if (r.faces?.length && !faces.length) continue;
    const own = r.split?.owner ?? 0;
    const homes = [...(defs.get(faces[0]?.[0] ?? -1) ?? [])].filter((d) => faces.every(([t]) => defs.get(t)?.has(d)));
    const home = !faces.length ? (parts.has(own) ? own : 0) : homes.includes(own) ? own : (homes[0] ?? 0);
    push(out, home || lone, { r, faces });
  }
  return out;
}
