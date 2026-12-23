/** 568차: 치수 · 공차 · 색 · 재질 · 속성 견주기 시험의 도우미 — 면마다 이름표를 단 부품에 PMI · 색 · 재질 · 속성을 적고, 나온 줄을 글로 낸다 */
import type { SpecLine } from '../src/attrdiff';
import { compareParts, type CompareResult, type CompareRow } from '../src/compareparts';
import { stepToSceneDeferred } from '../src/scene';
import { type Form, type Node, NONE, shift, shuffled, write } from './comparecheck';
import { type Bore, panel, type Tagged } from './facecheck';
import { type M, mulMM, rot } from './sameForms';
import { r, type P3 } from './stepText';

/** PMI 하나. at은 붙은 면의 이름표(비면 제품에만 붙고 면은 없다). 거리 치수는 앞의 하나와 나머지 사이 */
export interface Mark {
  type: string;
  name?: string;
  at: string[];
  /** 공칭 값이나 기하 공차의 크기(mm, 각이면 도) */
  value?: number;
  /** ± 공차 [아래, 위] · 위아래 한계 · 끼움 */
  tol?: [number, number];
  limits?: [number, number];
  fit?: string;
  datums?: string[];
  letter?: string;
  /** 값 옆에 적은 글 · 공차 수정자(STEP 낱말) */
  note?: string;
  mod?: string;
}
export interface Spec {
  marks?: Mark[];
  /** 이름표(빈 글은 입체) → 색. 넷째 값은 투명도 */
  colors?: Record<string, number[]>;
  material?: string;
  rho?: number;
  items?: [string, string][];
  /** 그림 PMI의 이름들 */
  drawn?: string[];
}
/** 이 파일을 적는 꼴: 길이 단위와 PMI 값의 소수 자리 */
export interface Pen {
  unit?: 'mm' | 'inch' | 'm';
  digits?: number;
}
const MM = { mm: 1, inch: 25.4, m: 1000 };

/** 부품 하나(또는 조립 — tags가 비면 면 이름표를 made에서 찾는다)에 적는다 */
export function dress(spec: Spec, tags: readonly string[], pen: Pen = {}): NonNullable<Node['dress']> {
  return (w, p, ctx, faces, all) => {
    const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
    const unit = pen.unit === 'm' ? w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT($,.METRE.))`) : pen.unit === 'inch' ? w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`) : mm;
    const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
    const deg = w.raw(`(CONVERSION_BASED_UNIT('DEGREE',#${w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(0.0174532925199433),#${rad}`)}) NAMED_UNIT(*) PLANE_ANGLE_UNIT())`);
    const num = (v: number, turn = false): string => r(Number((turn ? v : v / MM[pen.unit ?? 'mm']).toFixed(pen.digits ?? 9)));
    const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${p.pd}`);
    const own = new Map<string, number>();
    tags.forEach((t, i) => own.set(t, faces[i]!));
    const faceOf = (t: string): number => own.get(t) ?? all.get(t) ?? 0;
    const aspect = (at: readonly string[]): number => {
      const sa = w.add('SHAPE_ASPECT', `'','',#${pds},.T.`);
      for (const t of at) w.add('GEOMETRIC_ITEM_SPECIFIC_USAGE', `'','',#${sa},#${p.rep},#${faceOf(t)}`);
      return sa;
    };
    const measure = (v: number, turn = false): number => (turn ? w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(${num(v, true)}),#${deg}`) : w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${num(v)}),#${unit}`));
    const letters = new Map<string, number>();
    const datum = (l: string): number => letters.get(l) ?? letters.set(l, w.add('DATUM', `'${l}','',#${pds},.F.,'${l}'`)).get(l)!;
    for (const m of spec.marks ?? []) {
      if (m.letter !== undefined) {
        w.add('SHAPE_ASPECT_RELATIONSHIP', `'','',#${aspect(m.at)},#${datum(m.letter)}`);
        continue;
      }
      if (m.type.endsWith('_TOLERANCE')) {
        const parts = [`GEOMETRIC_TOLERANCE('${m.name ?? ''}','',#${measure(m.value!)},#${aspect(m.at)})`];
        if (m.datums) {
          const cells = m.datums.map((d) => w.add('DATUM_REFERENCE_COMPARTMENT', `'','',#${pds},.F.,#${datum(d)},$`));
          parts.push(`GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE((#${w.add('DATUM_SYSTEM', `'','',#${pds},.F.,(${cells.map((c) => `#${c}`).join(',')})`)}))`);
        }
        if (m.mod) parts.push(`GEOMETRIC_TOLERANCE_WITH_MODIFIERS((.${m.mod}.))`);
        w.raw(`(${parts.join(' ')} ${m.type}())`);
        continue;
      }
      const turn = m.type.startsWith('ANGULAR');
      const item = (v: number, name: string): string =>
        `#${w.raw(turn ? `(MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(${num(v, true)}),#${deg}) PLANE_ANGLE_MEASURE_WITH_UNIT() REPRESENTATION_ITEM('${name}'))` : `(LENGTH_MEASURE_WITH_UNIT() MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(LENGTH_MEASURE(${num(v)}),#${unit}) REPRESENTATION_ITEM('${name}'))`)}`;
      const items = [...(m.value === undefined ? [] : [item(m.value, 'nominal value')]), ...(m.limits ? [item(m.limits[0], 'lower limit'), item(m.limits[1], 'upper limit')] : []), ...(m.note ? [`#${w.add('DESCRIPTIVE_REPRESENTATION_ITEM', `'','${m.note}'`)}`] : [])];
      const id = m.type.includes('SIZE') ? w.add(m.type, `#${aspect(m.at)},'${m.name ?? ''}'${turn ? ',.EQUAL.' : ''}`) : w.add(m.type, `'${m.name ?? ''}','',#${aspect(m.at.slice(0, 1))},#${aspect(m.at.slice(1))}${turn ? ',.EQUAL.' : ''}`);
      w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${id},#${w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items.join(',')}),#${ctx}`)}`);
      if (m.tol) w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${measure(m.tol[0], turn)},#${measure(m.tol[1], turn)}`)},#${id}`);
      if (m.fit) w.add('PLUS_MINUS_TOLERANCE', `#${w.add('LIMITS_AND_FITS', `'${m.fit.slice(0, 1)}','hole','${m.fit.slice(1)}',''`)},#${id}`);
    }
    const styled = Object.entries(spec.colors ?? {}).map(([t, c]) => w.color(t ? faceOf(t) : p.item, c.slice(0, 3) as P3, c[3]));
    if (styled.length) w.add('MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', `'',(${styled.map((x) => `#${x}`).join(',')}),#${ctx}`);
    if (spec.material) w.textProperty(p.pd, 'material property', 'material name', spec.material, ctx);
    if (spec.rho) w.density(p.pd, spec.rho, ctx);
    for (const [k, v] of spec.items ?? []) w.textProperty(p.pd, 'user defined attribute', k, v, ctx);
    if (spec.drawn?.length) {
      const notes = spec.drawn.map((n, i) => {
        const line = w.add('POLYLINE', `'',(#${w.pt([0, 0, i])},#${w.pt([5, 0, i])})`);
        return w.add('ANNOTATION_CURVE_OCCURRENCE', `'${n}',(),#${line}`);
      });
      w.add('DRAUGHTING_MODEL', `'',(${notes.map((x) => `#${x}`).join(',')}),#${ctx}`);
    }
  };
}
/** 이름표 단 부품에 PMI 등을 적은 마디 */
export const part = (name: string, t: Tagged, spec: Spec = {}, at?: Node['at'], pen: Pen = {}): Node => ({ name, solid: t.solid, dress: dress(spec, t.tags, pen), ...(at ? { at } : {}) });

const read = (text: string) => {
  const { scene, props } = stepToSceneDeferred(new TextEncoder().encode(text), { name: 'a.stp', pmiSplit: true });
  return { scene, jobs: props?.sources() ?? new Map() };
};
export const compareSpec = (a: string, b: string): CompareResult => compareParts(read(a), read(b));

const SHORT: [RegExp, string][] = [[/^DIMENSIONAL_/, ''], [/_TOLERANCE$/, ''], [/_WITH_\w+$/, '']];
export const typeText = (t: string): string => SHORT.reduce((s, [p, q]) => s.replace(p, q), t).toLowerCase();
/** 줄 하나 → 「무엇(종류 이름) ×수 앞>지금」 */
export const specText = (l: SpecLine): string =>
  [
    l.what === 'dimension' || l.what === 'tolerance' ? typeText(l.type!) : l.what, ...(l.what === 'prop' || l.what === 'dimension' ? [l.name ?? ''] : []), ...(l.what === 'color' ? [l.n ? `면${l.n}` : '전체'] : l.n > 1 ? [`×${l.n}`] : []),
    ...(l.op ? [l.op] : []), ...(l.count ? [l.count.join('>')] : []), ...(l.loose ? ['면 모름'] : []), ...(l.text === undefined ? [] : [`[${l.text}]`]), ...(l.rho ? [l.rho.map((v) => Number(v.toPrecision(6))).join('>')] : []),
    ...l.was.map((w) => `${{ value: '', tol: '공차 ', datums: '데이텀 ', letter: '', faces: '면수 ', color: '', text: '' }[w.role]}[${w.a}]>[${w.b}]`),
  ].join(' ');
export const rowText = (x: CompareRow): string => [x.kind, ...(x.tree ? ['조립'] : []), x.name + (x.was === undefined ? '' : `←${x.was}`), ...(x.count > 1 ? [`×${x.count}`] : [])].join(' ');
/** 줄마다 「머리: 차이 | 차이」 */
export const specsOf = (c: CompareResult): string[] => c.rows.map((x) => `${rowText(x)}${x.spec ? `: ${x.spec.map(specText).join(' | ')}` : ''}`);

// ───────────────────────── 무작위 손질 ─────────────────────────

/** 글에 든 수를 mm로 바꾸어 소수 둘째 자리까지. 단위를 적지 않은 수는 앞 수의 단위다 */
export const inMm = (s: string): string => {
  let k = 1;
  return s.replace(/(?<![\w#.])(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?![\w.])( (?:mm|in|m)\b|°)?/g, (_, n: string, u?: string) => {
    if (u) k = u === ' in' ? 25.4 : u === ' m' ? 1000 : 1;
    return (Number(n) * k).toFixed(2);
  });
};
/** 줄의 수를 모두 mm로. 단위가 뒤에 하나만 적힌 공차(「+0.1/-0.05 mm」)는 그 단위로 읽는다 */
const plain = (line: string): string => line.replace(/\[([^\]]*)\]/g, (_, t: string) => `[${inMm(t.replace(/([+±-][\d.e-]+)(?:\/([+-][\d.e-]+))? (mm|in|m)$/, (__, a: string, b: string | undefined, u: string) => `${a} ${u}${b ? `/${b} ${u}` : ''}`))}]`);

export interface SpecScenario {
  a: string;
  b: string;
  want: string[];
  same: number;
  tags: string[];
}
const valueOf = (m: Mark): string => {
  const turn = m.type.startsWith('ANGULAR');
  const v = (x: number): string => (turn ? `${x}°` : `${x} mm`);
  const said = m.limits ? `${v(m.limits[0])} ~ ${v(m.limits[1])}` : v(m.value!);
  return [said, ...(m.note ? [`(${m.note})`] : []), ...(tolOf(m) ? [tolOf(m)] : []), ...(m.mod ? ['Ⓜ'] : []), ...(m.datums ? [`| ${m.datums.join('|')}`] : [])].join(' ');
};
const tolOf = (m: Mark): string => m.fit ?? (m.tol ? (m.tol[0] === -m.tol[1] ? `±${m.tol[1]}` : `+${m.tol[1]}/${m.tol[0]}`) : '');
const hex = (c: number[] | undefined): string => (c ? `#${c.map((v) => Math.round(Math.fround(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}` : '');

/** 부품 하나와, 아는 손질을 한 것 */
interface Made {
  t: [Tagged, Tagged];
  s: [Spec, Spec];
  /** 있어야 할 말과 바뀐 모양 */
  want: string[];
  shape: string;
  tags: string[];
}
function makePart(R: () => number, i: number): Made {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const some = (p: number): boolean => R() < p;
  const tags: string[] = [];
  const want: string[] = [];
  let seq = 0;
  /** 겹치지 않는 값: 줄이 한데 묶이지 않는다 */
  const next = (): number => Number((0.01 * (3 + 2 * seq++)).toFixed(2));
  const [W, D, H] = [60 + 14 * i, 40, 8 + i];
  const bores: Bore[] = [{ id: 'a', at: [14, 12], r: pick([2.5, 3]) }, { id: 'b', at: [W - 16, 25], ...pick([{ r: 4 }, { r: 2, bore: [4, 2] as [number, number] }, { r: 3, deep: 5 }]) }];
  const corner: [number, number, number, number] = [0, some(0.4) ? 5 : 0, 0, 0];
  const A = { size: [W, D, H] as P3, corner, bores };
  const B = { size: [...A.size] as P3, corner: [...corner] as typeof corner, bores: bores.map((b) => ({ ...b })) };
  const shape = some(0.35) ? pick(['구멍 옮김', '지름', '두께', '구멍 더함', '구멍 뺌', ...(corner[1] ? ['모서리'] : [])]) : '';
  if (shape === '구멍 옮김') B.bores[1]!.at = [W - 19, 25];
  if (shape === '지름') B.bores[0]!.r += 0.5;
  if (shape === '두께') B.size[2] += 2;
  if (shape === '구멍 더함') B.bores.push({ id: 'c', at: [W / 2, 20], r: 2 });
  if (shape === '구멍 뺌') B.bores.shift();
  if (shape === '모서리') B.corner[1] = 8;
  const t: [Tagged, Tagged] = [panel(A), panel(B)];
  const hole = (id: string): string[] => t[0].tags.filter((x) => x === `구멍 ${id}` || x.startsWith(`구멍 ${id}.`));
  tags.push(`모양 ${shape || '그대로'}`);

  // 붙은 자리와 종류가 저마다 다른 PMI
  const pool: (() => Mark)[] = [
    () => ({ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: hole('a'), value: 2 * bores[0]!.r, tol: [-next(), next()] }),
    () => ({ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: hole('b'), value: 2 * bores[1]!.r, fit: 'H7' }),
    () => ({ type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['왼쪽', '오른쪽'], value: W, tol: ((v) => [-v, v])(next()) as [number, number] }),
    () => ({ type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['앞', '뒤'], limits: [D - next(), D + next()] }),
    () => ({ type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['왼쪽', ...hole('a')], value: 14 }),
    () => ({ type: 'ANGULAR_LOCATION', name: 'angle', at: ['앞', '왼쪽'], value: 90, tol: [-1, 1] }),
    () => ({ type: 'DIMENSIONAL_SIZE', name: 'length', at: [], value: 100 + next() }),
    () => ({ type: 'FLATNESS_TOLERANCE', name: 'f1', at: ['위'], value: next() }),
    () => ({ type: 'PERPENDICULARITY_TOLERANCE', name: 'p1', at: ['앞'], value: next(), datums: ['A'] }),
    () => ({ type: 'POSITION_TOLERANCE', name: 'p2', at: hole('b'), value: next(), datums: ['A', 'B'] }),
    () => ({ type: 'POSITION_TOLERANCE', name: 'p3', at: hole('a'), value: next(), datums: ['A', 'B', 'C'], mod: 'MAXIMUM_MATERIAL_REQUIREMENT' }),
    () => ({ type: 'SURFACE_PROFILE_TOLERANCE', name: 's1', at: ['앞', '오른쪽', '뒤'], value: next() }),
  ];
  const [fixed, moreA]: Mark[][] = [(['A', 'B', 'C'] as const).map((l, k) => ({ type: 'datum', at: [['바닥', '왼쪽', '뒤'][k]!], letter: l })), shuffled(pool, R).slice(0, 3 + Math.floor(R() * 5)).map((f) => f())];
  const marks = [...fixed, ...moreA];
  const now = marks.map((m): Mark | null => ({ ...m }));
  const added: Mark[] = [];
  const typed = (m: Mark): string => (m.letter !== undefined ? 'datum' : typeText(m.type) + (m.type.endsWith('_TOLERANCE') ? '' : ` ${m.name}`));
  const gone = new Set<number>();
  // 구멍이 없어지면 거기 붙은 것도 없어진다(거리는 남은 면에만 붙는다)
  if (shape === '구멍 뺌')
    marks.forEach((m, k) => {
      if (!m.at.some((x) => hole('a').includes(x))) return;
      const rest = m.at.filter((x) => !hole('a').includes(x));
      gone.add(k);
      if (rest.length) now[k]!.at = rest;
      else now[k] = null;
      want.push(rest.length ? `${typed(m)} 면수 [${m.at.length}]>[${rest.length}]` : `${typed(m)} gone [${valueOf(m)}]`);
    });
  const free = (f: (m: Mark) => boolean): number => pick(shuffled(marks.flatMap((m, k) => (!gone.has(k) && f(m) ? [k] : [])), R).slice(0, 1));
  const edit = (op: string, f: (m: Mark) => boolean, act: (m: Mark, k: number) => string[]): void => {
    const k = free(f);
    if (k === undefined) return;
    gone.add(k);
    tags.push(op, marks[k]!.at.length ? (marks[k]!.at.length > 1 ? '면 여럿' : '면 하나') : '붙은 면 없음');
    want.push(...act(now[k]!, k));
  };
  const loose = (m: Mark, was: Mark): string => `${typed(m)} many 1>1 면 모름 [${valueOf(was)}]>[${valueOf(m)}]`;
  const isTol = (m: Mark): boolean => m.type.endsWith('_TOLERANCE');
  const value = (): void =>
    edit('값', (m) => m.value !== undefined, (m, k) => {
      m.value = Number((m.value! + next()).toFixed(2));
      const base = (x: Mark): string => valueOf({ ...x, tol: undefined, fit: undefined, datums: undefined });
      return [m.at.length ? `${typed(m)} [${base(marks[k]!)}]>[${base(m)}]` : loose(m, marks[k]!)];
    });
  const edits: Record<string, () => void> = {
    값: value,
    공차: () =>
      edit('공차', (m) => !!(m.tol ?? m.fit) || m.limits !== undefined, (m, k) => {
        const was = marks[k]!;
        const v = next();
        if (m.limits) {
          m.limits = [m.limits[0], Number((m.limits[1] + v).toFixed(2))];
          return [`${typed(m)} [${valueOf(was)}]>[${valueOf(m)}]`];
        }
        if (m.fit) m.fit = 'H8';
        else m.tol = [m.tol![0], Number((m.tol![1] + v).toFixed(2))];
        return [`${typed(m)} 공차 [${tolOf(was)}]>[${tolOf(m)}]`];
      }),
    '데이텀 차례': () =>
      edit('데이텀 차례', (m) => !!m.datums, (m, k) => {
        m.datums = pick([[...m.datums!].reverse().concat(m.datums!.length < 2 ? ['B'] : []), m.datums!.length < 3 ? [...m.datums!, 'C'].reverse() : m.datums!.slice(0, 2)]);
        return [`${typed(m)} 데이텀 [${marks[k]!.datums!.join('|')}]>[${m.datums.join('|')}]`];
      }),
    글: () =>
      edit('글', (m) => !isTol(m) && m.letter === undefined && m.value !== undefined && m.at.length > 0, (m) => {
        const base = (x: Mark): string => valueOf({ ...x, tol: undefined, fit: undefined });
        const was = base(m);
        m.note = 'THRU';
        return [`${typed(m)} [${was}]>[${base(m)}]`];
      }),
  };
  /** 붙은 자리나 종류가 바뀌는 손질은 하나까지 */
  const seats: Record<string, () => void> = {
    뺌: () =>
      edit('뺌', (m) => m.letter === undefined, (m, k) => {
        now[k] = null;
        return [`${typed(m)} gone [${valueOf(m)}]`];
      }),
    더함: () => {
      const m: Mark = pick([{ type: 'FLATNESS_TOLERANCE', at: ['바닥'], value: next() }, { type: 'PARALLELISM_TOLERANCE', at: ['위'], value: next(), datums: ['A'] }, { type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['바닥', '위'], value: H }]);
      added.push(m);
      tags.push('더함');
      want.push(`${typed(m)} new [${valueOf(m)}]`);
    },
    '지우고 다른 면에': () =>
      edit('지우고 다른 면에', (m) => m.type === 'FLATNESS_TOLERANCE' || m.type === 'PERPENDICULARITY_TOLERANCE', (m, k) => {
        m.at = ['오른쪽'];
        const was = valueOf(marks[k]!);
        if (some(0.5)) m.value = Number((m.value! + next()).toFixed(2));
        return [`${typed(m)} gone [${was}]`, `${typed(m)} new [${valueOf(m)}]`];
      }),
    '공차 종류': () =>
      edit('공차 종류', (m) => m.type === 'PERPENDICULARITY_TOLERANCE', (m, k) => {
        m.type = 'ANGULARITY_TOLERANCE';
        return [`${typed(marks[k]!)} gone [${valueOf(marks[k]!)}]`, `${typed(m)} new [${valueOf(m)}]`];
      }),
    '붙은 면 늘림': () =>
      edit('붙은 면 늘림', (m) => isTol(m) && !m.at.includes('바닥'), (m, k) => {
        m.at = [...m.at, '바닥'];
        return [`${typed(m)} 면수 [${marks[k]!.at.length}]>[${m.at.length}]`];
      }),
    '데이텀 글자': () =>
      edit('데이텀 글자', (m) => m.letter === 'C', (m) => {
        m.letter = 'D';
        // 공차가 아직 부르는 글자는 면이 없는 데이텀으로 남는다
        return ['datum [C]>[D]', ...([...now, ...added].some((x) => x?.datums?.includes('C')) ? ['datum new [C]'] : [])];
      }),
    '데이텀 자리': () =>
      edit('데이텀 자리', (m) => m.letter === 'B', (m) => {
        m.at = ['오른쪽'];
        return ['datum place [B]'];
      }),
  };
  const n = pick([0, 0, 1, 1, 2, 3]);
  const names = shuffled(Object.keys(edits), R).slice(0, n);
  for (const k of names) edits[k]!();
  if (some(0.4)) seats[pick(Object.keys(seats))]!();

  // 재질 · 속성 · 색
  const s: [Spec, Spec] = [{ marks }, { marks: [...now.flatMap((m) => m ?? []), ...added] }];
  const both = (f: (x: Spec, k: number) => void): void => s.forEach(f);
  if (some(0.6)) both((x) => (x.material = 'AL6061-T6'));
  if (some(0.5)) both((x) => (x.rho = 2700));
  if (some(0.5)) both((x) => (x.items = [['Finish', 'Anodize'], ['Lot', '12']]));
  if (some(0.2)) {
    s[1].material = 'SUS304';
    tags.push('재질');
    want.push(`material [${s[0].material ?? ''}]>[SUS304]`);
  }
  if (some(0.15)) {
    s[1].rho = 7930;
    tags.push('밀도');
    want.push(`density ${s[0].rho ?? 0}>7930`);
  }
  if (some(0.2)) {
    const had = s[0].items;
    s[1].items = [['Finish', 'Paint'], ...(had ? [had[1]!] : [])];
    tags.push('속성');
    want.push(had ? 'prop Finish [Anodize]>[Paint]' : 'prop Finish new [Paint]');
  }
  const [grey, red, blue, green]: number[][] = [[0.5, 0.5, 0.5], [1, 0, 0], [0, 0, 1], [0, 0.6, 0.2]];
  const paint = pick(['', '입체', '면', '입체와 면']);
  const base: Record<string, number[]> = { ...(paint.includes('입체') ? { '': grey! } : {}), ...(paint.includes('면') ? { 위: red!, 바닥: green! } : {}) };
  const change = some(0.3) ? pick(['면 색', '입체 색', '색 지움']) : '';
  const [ca, cb] = [base, { ...base }];
  if (change === '면 색') cb['위'] = blue!;
  if (change === '입체 색') cb[''] = [0.9, 0.8, 0.1];
  if (change === '색 지움') for (const k of Object.keys(cb)) delete cb[k];
  [s[0].colors, s[1].colors] = [ca, cb];
  if (change) tags.push(change);
  const lines = new Map<string, number>();
  const of = (c: Record<string, number[]>, x: string): string => hex(c[x] ?? c['']);
  let still = 0;
  for (const x of t[1].tags) {
    if (!t[0].tags.includes(x)) continue;
    const l = `[${of(ca, x)}]>[${of(cb, x)}]`;
    if (of(ca, x) === of(cb, x)) still++;
    else lines.set(l, (lines.get(l) ?? 0) + 1);
  }
  const flat = (c: Record<string, number[]>): boolean => Object.keys(c).every((k) => !k);
  const all = (flat(ca) && flat(cb)) || (lines.size === 1 && !still && [...lines.values()][0] === t[1].tags.length);
  for (const [l, k] of lines) want.push(`color ${all ? '전체' : `면${k}`} ${l}`);
  return { t, s, want, shape, tags };
}

/** 무작위 부품들 · 조립과 아는 손질. 답은 손질에서 바로 적는다(두 판을 견주어 얻지 않는다) */
export function specScenario(R: () => number): SpecScenario {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const n = pick([1, 1, 2, 3]);
  const parts = Array.from({ length: n }, (_, i) => makePart(R, i));
  const tags = parts.flatMap((p) => p.tags);
  const want: string[] = [];
  let same = 0;
  const form = (side: string): [Form, Pen] => {
    const unit = pick(['mm', 'mm', 'inch'] as const);
    const pen = pick<Pen>([{}, {}, { unit: 'inch', digits: 4 }, { unit: 'inch' }, { unit: 'm' }, { digits: 3 }]);
    const flat = n > 1 && R() < 0.3;
    tags.push(`${side} ${unit}`, `${side} PMI ${pen.unit ?? 'mm'} ${pen.digits ?? '온'}자리`, ...(flat ? [`${side} 좌표에 바로`] : []));
    return [{ unit, mix: R, flat }, pen];
  };
  const [[fa, pa], [fb, pb]] = [form('앞'), form('지금')];
  const row = (kind: string, name: string, count: number, l: readonly string[]): void => void want.push(`${kind} ${name}${count > 1 ? ` ×${count}` : ''}${l.length ? `: ${[...l].sort().join(' | ')}` : ''}`);
  const drawn: [string[], string[]] = [['치수 1', '메모'], ['치수 1', '메모']];
  const lines: string[] = [];
  if (R() < 0.3) {
    drawn[1] = pick([['치수 1', '메모', '치수 2'], ['치수 1']]);
    tags.push('그림 PMI');
    lines.push(drawn[1].length > 2 ? 'drawn many 2>3 []>[치수 2]' : 'drawn many 2>1 [메모]>[]');
  }
  if (n === 1) {
    const [p] = parts as [Made];
    const own = [...p.want, ...lines];
    tags.push('부품 하나');
    if (p.shape || own.length) row(p.shape ? 'changed' : 'spec', '판0', 1, own);
    else same++;
    return { a: write(part('판0', p.t[0], { ...p.s[0], drawn: drawn[0] }, undefined, pa), fa), b: write(part('판0', p.t[1], { ...p.s[1], drawn: drawn[1] }, undefined, pb), fb), want: want.map(plain).sort(), same, tags };
  }
  // 놓인 자리: 마지막 부품은 여러 번, 하나는 옮긴다
  const times = parts.map((_, i) => (i === n - 1 ? pick([1, 2, 3]) : 1));
  const total = times.reduce((s, x) => s + x, 0);
  // 전체 옮김은 모양이 그대로인 것이 여럿일 때만(그래야 답이 하나다)
  const whole = R() < 0.35 && times.reduce((s, x, i) => s + (parts[i]!.shape ? 0 : x), 0) > 2 ? mulMM(shift(300, -70, 40), rot(1, 35)) : NONE;
  if (whole !== NONE) tags.push('전체 옮김');
  const mover = total > 2 && !parts[0]!.shape && R() < 0.5 && parts.slice(1).every((p) => !p.shape) ? pick(['옮김', '돌림']) : '';
  if (mover) tags.push(mover);
  const [ka, kb]: Node[][] = [[], []];
  parts.forEach((p, i) => {
    const [da, db] = [dress(p.s[0], p.t[0].tags, pa), dress(p.s[1], p.t[1].tags, pb)];
    for (let k = 0; k < times[i]!; k++) {
      const at: M = { ...rot(pick([0, 1, 2]), pick([0, 0, 90, 30])), t: [160 * i, 90 * k, 10 * i] };
      ka!.push({ name: `판${i}`, solid: p.t[0].solid, dress: da, at });
      kb!.push({ name: `판${i}`, solid: p.t[1].solid, dress: db, at: mulMM(whole, i || !mover ? at : mover === '옮김' ? { ...at, t: [at.t[0], at.t[1], at.t[2] + 25] } : mulMM(at, rot(0, 40))) });
    }
    if (times[i]! > 1) tags.push('여러 번 놓임');
    const kind = p.shape ? 'changed' : !i && mover ? 'moved' : p.want.length ? 'spec' : '';
    if (kind) row(kind, `판${i}`, times[i]!, p.want);
    else same += times[i]!;
  });
  // 조립에 붙은 것: 한 번씩 놓인 두 부품 사이
  const top: [Mark[], Mark[]] = [[], []];
  const [x, y] = ['위', '앞'].map((f, i) => `판${i}/${parts[i]!.t[0].tags.indexOf(f)}`) as [string, string];
  const [x2, y2] = ['위', '앞'].map((f, i) => `판${i}/${parts[i]!.t[1].tags.indexOf(f)}`) as [string, string];
  if (times[0] === 1 && times[1] === 1) {
    const gap: Mark = { type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: [x, y], value: 77 };
    const loose: Mark = { type: 'FLATNESS_TOLERANCE', at: [], value: 0.33 };
    top[0].push(gap, loose);
    const op = pick(['그대로', '값', '뺌', '붙은 데 없는 것']);
    tags.push(`조립 PMI ${op}`);
    if (op !== '뺌') top[1].push({ ...gap, at: [x2, y2], value: op === '값' ? 78 : 77 });
    top[1].push({ ...loose, value: op === '붙은 데 없는 것' ? 0.44 : 0.33 });
    if (op === '값') lines.push('location linear distance [77 mm]>[78 mm]');
    if (op === '뺌') lines.push('location linear distance gone [77 mm]');
    if (op === '붙은 데 없는 것') lines.push('flatness many 1>1 면 모름 [0.33 mm]>[0.44 mm]');
  }
  if (lines.length) want.push(`spec 조립 조립: ${lines.sort().join(' | ')}`);
  const root = (kids: Node[], k: 0 | 1, pen: Pen): Node => ({ name: '조립', kids, dress: dress({ marks: top[k], drawn: drawn[k] }, [], pen) });
  return { a: write(root(ka!, 0, pa), fa), b: write(root(kb!, 1, pb), fb), want: want.map(plain).sort(), same, tags };
}
/** 견준 줄을 답과 같은 꼴로 */
export const specRows = (c: CompareResult): string[] => c.rows.map((x) => plain(`${rowText(x)}${x.spec ? `: ${x.spec.map((l) => plain(specText(l))).sort().join(' | ')}` : ''}`)).sort();
