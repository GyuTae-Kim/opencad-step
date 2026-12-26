/**
 * 검사할 것 모으기(598차 — 순수, DOM 없음. 검사표 조각): 파일에 적힌 치수와 기하 공차(PMI), 도면과 같은 셈으로 읽은 구멍과 전체 치수(partread.ts), 지금 잰 것을 한 꼴의 후보로 바꾼다. 무엇에 번호를 매길지는 사람이 고른다.
 *
 * - 점은 모두 부품의 제 좌표다(도면과 같다). 단위는 PMI면 그 치수의 단위, 나머지는 파일의 단위
 * - 공차는 파일에 적힌 것만 붙인다. 구멍 · 전체 치수에는 없다
 * - 같은 구멍을 가리키는 PMI와 크기 치수를 이어, 재료 조건의 여유를 셈할 수 있게 한다
 */
import type { V3 } from '../math';
import type { StepPmiSemantic } from '../pmi';
import type { StepDoc } from './doc';
import { faceDetails } from './faces';
import type { Item, Tol } from './inspect';
import type { Mark, PartRead } from './inspectask';
import { semanticLabel } from './pmiview';

type Mesh = StepDoc['scene']['meshes'][number];
type Units = StepDoc['scene']['units'];
export const UNIT: Readonly<Partial<Record<Units, string>>> = { mm: 'mm', inch: 'in', m: 'm' };
/** 형상에서 읽은 길이의 소수 자리(파일 좌표의 끝자리를 뺀다) */
export const PLACES: Readonly<Partial<Record<Units, number>>> = { mm: 4, inch: 5, m: 7 };
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const long = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** 면 하나에서 번호를 붙일 데 */
interface Spot {
  key: string;
  at: V3;
  mark: Mark;
  round: boolean;
  hole: boolean;
}

export interface Found {
  items: Item[];
  /** 어느 부품의 것인지 몰라 뺀 PMI의 수(이어진 면이 없고 부품이 여럿일 때) */
  stray: number;
}

/** meshes는 제 좌표의 것(ownMeshes), read.holes의 body는 그 차례. alone이면 문서에 부품이 하나뿐이다 */
export function findItems(d: Pick<StepDoc, 'scene' | 'faces' | 'pmi'>, meshes: readonly Mesh[], read: PartRead | null, alone: boolean): Found {
  const units = d.scene.units;
  const unit = UNIT[units] ?? '';
  const fixed = (v: number, dp = PLACES[units] ?? 6): string => String(Number(v.toFixed(dp)) + 0);
  const near = 1e-4 * Math.max(1e-9, read ? long(read.size) : 1);
  const items: Item[] = [];
  const base = { unit, places: 0, tol: null, mods: '', datums: '' };

  // ── 파일의 치수와 기하 공차 ──
  const seats = (read?.holes ?? []).flatMap((h) => h.seats);
  const walls = new Set((read?.holes ?? []).flatMap((h) => h.faces.flatMap(([b, l]) => l.map((f) => `${b} ${f}`))));
  const where = new Map<number, [number, number][]>();
  meshes.forEach((m, i) => d.faces?.tables[d.faces.tableOf.get(m.id) ?? -1]?.stepIds.forEach((id, f) => void (where.get(id) ?? where.set(id, []).get(id)!).push([i, f])));
  const known = new Map<string, Spot | null>();
  const spotOf = (b: number, f: number): Spot | null => {
    const key = `${b} ${f}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    const m = meshes[b]!;
    const x = faceDetails(m, d.faces!.tables[d.faces!.tableOf.get(m.id)!]!, f, d.faces!.kinds);
    let got: Spot | null = null;
    if (x) {
      const on = onFace(m, x.triStart, x.triangles);
      if (x.axis && x.origin && x.radius && (x.kind === 'cylinder' || x.kind === 'cone')) {
        const { axis, origin, radius: r } = x;
        const foot = (p: V3): V3 => { const t = dot(minus(p, origin), axis); return [origin[0] + axis[0] * t, origin[1] + axis[1] * t, origin[2] + axis[2] * t]; };
        const hole = walls.has(key);
        const seat = hole ? seats.find((s) => Math.abs(Math.abs(dot(s.out, axis)) - 1) < 1e-6 && long(minus(s.at, foot(s.at))) < near) : undefined;
        const c = foot(x.center);
        got = seat
          ? { key: `h${seat.tag}`, at: seat.at, mark: { texts: [], at: seat.at, n: seat.out, r: seat.r }, round: true, hole }
          : { key: `c${foot([0, 0, 0]).map((v) => Math.round(v / near)).join()} ${r.toPrecision(6)}`, at: c, mark: { texts: [], at: c, n: axis, r, shaft: true }, round: true, hole };
      } else got = { key: `f${key}`, at: on, mark: { texts: [], at: on, ...(x.normal ? { n: x.normal } : {}) }, round: false, hole: false };
    }
    known.set(key, got);
    return got;
  };
  let stray = 0;
  const spots = new Map<string, Spot[]>();
  for (const x of d.pmi.semantic) {
    if (x.kind === 'datum') continue;
    const faces = (x.faces ?? []).flatMap((id) => where.get(id) ?? []);
    if (!faces.length && !(alone && !x.faces?.length)) {
      if (!x.faces?.length) stray++;
      continue;
    }
    const all = [...new Map(faces.flatMap(([b, f]) => { const s = spotOf(b, f); return s ? [[s.key, s] as const] : []; })).values()].sort((a, b) => Number(b.round) - Number(a.round));
    const many = all.length > 1 && all.every((s) => s.round) && !/LOCATION/.test(x.type);
    const code = `pmi.${x.type}@${x.stepId}${x.file ? ` ${x.file}` : ''}`;
    spots.set(code, all);
    const geo = x.kind === 'tolerance';
    items.push({
      group: geo ? 'geo' : 'dim', code, what: semanticLabel(x.type), name: x.name, sign: geo ? (x.spec?.sign ?? '') : signOf(x), nominal: x.spec?.nominal ?? null, unit: x.spec?.unit ?? unit, places: x.spec?.places ?? 0,
      tol: tolOf(x), mods: geo ? (x.spec?.mods ?? '') : '', datums: x.spec?.datums ?? '',
      count: many ? all.length : 1, at: all.map((s) => s.at), marks: all.map((s) => s.mark), ...(x.faces?.length ? { faces: x.faces } : {}),
    });
  }
  // 재료 조건: 같은 형체의 크기 치수를 찾아 잇는다
  for (const x of items) {
    if (x.group !== 'geo' || !/[ⓂⓁ]/.test(x.mods)) continue;
    const mine = new Set(spots.get(x.code)!.map((s) => s.key));
    const size = items.find((y) => y.group === 'dim' && /SIZE/.test(y.code) && !/ANGULAR/.test(y.code) && spots.get(y.code)!.length === mine.size && mine.size > 0 && spots.get(y.code)!.every((s) => mine.has(s.key)));
    if (size) x.size = { code: size.code, inner: spots.get(x.code)!.every((s) => s.hole) };
  }

  // ── 구멍 ──
  for (const { tag, hole: h, seats: list } of read?.holes ?? []) {
    const marks = list.map((s): Mark => ({ texts: [], at: s.at, n: s.out, r: s.r }));
    const spec = [h.d, h.depth, ...h.steps.map((s) => s.d)].map((v) => v.toPrecision(5)).join() + String(h.through);
    const add = (code: string, what: string, v: number | undefined, sign = '', angle = false): void => {
      if (v === undefined || !(v > 0)) return;
      items.push({ ...base, group: 'hole', code: `${code}@${tag}`, what, name: list.map((s) => s.tag).join(', '), sign, nominal: fixed(v, angle ? 4 : h.approx ? 3 : undefined), ...(angle ? { unit: '°' } : {}), count: list.length, at: list.map((s) => s.at), marks, spec });
    };
    add('hole.d', '구멍 지름', h.d, 'Ø');
    if (!h.through) add('hole.depth', '구멍 깊이', h.depth);
    h.steps.forEach((s, i) => {
      const at = h.steps.filter((q) => q.kind === s.kind).length > 1 ? `.${i}` : '';
      const put = (code: string, ...rest: [string, number | undefined, string?, boolean?]): void => add(code, ...rest);
      if (s.kind === 'bore') {
        put(`bore.d${at}`, '카운터보어 지름', s.d, 'Ø');
        put(`bore.depth${at}`, '카운터보어 깊이', s.depth);
      } else if (s.kind === 'sink') {
        put(`sink.d${at}`, '접시 자리 지름', s.d, 'Ø');
        put(`sink.a${at}`, '접시 자리 각', s.angle, '', true);
      } else if (s.kind === 'groove') {
        put(`groove.d${at}`, '안쪽 홈 지름', s.d, 'Ø');
        put(`groove.w${at}`, '안쪽 홈 너비', s.depth);
      } else put(`key.w${at}`, '키 홈 폭', s.d);
    });
    list.forEach((s, i) => {
      if (!s.xy) return;
      for (const k of [0, 1] as const) items.push({ ...base, group: 'hole', code: `hole.${'xy'[k]}@${s.tag}`, what: k ? '구멍 세로 자리' : '구멍 가로 자리', name: s.tag, sign: '', nominal: fixed(s.xy[k]), count: 1, at: [s.at], marks: [marks[i]!], spec });
    });
  }

  // ── 전체 치수 ──
  if (read) read.size.forEach((v, k) => v > near && items.push({ ...base, group: 'size', code: `size.${k}`, what: ['전체 가로', '전체 세로', '전체 높이'][k]!, name: '', sign: '', nominal: fixed(v), count: 1, at: [], span: read.spans[k]!, marks: [{ texts: [], axis: k as 0 | 1 | 2 }] }));
  return { items, stray };
}

/** 지금 잰 것(측정 탭의 두 개체)을 후보로. own은 장면의 점 → 제 좌표 */
export function measuredItems(d: Pick<StepDoc, 'scene' | 'ent'>, own: (p: V3) => V3): Item[] {
  const { picks, result } = d.ent;
  const [a, b] = picks;
  if (!result || !a || !b) return [];
  const at = own([0, 1, 2].map((k) => (a.point[k]! + b.point[k]!) / 2) as V3);
  const units = d.scene.units;
  return result.lines.map((l, i): Item => ({
    group: 'own', code: `own.${l.label}@${i} ${at.map((v) => v.toPrecision(6)).join()}`, what: l.label, name: '', sign: '', nominal: String(Number(l.value.toFixed(l.unit === 'angle' ? 4 : l.approx ? 3 : (PLACES[units] ?? 6)))),
    unit: l.unit === 'angle' ? '°' : (UNIT[units] ?? ''), places: 0, tol: null, mods: '', datums: '', count: 1, at: [at], marks: [{ texts: [], at }],
  }));
}

/** 치수의 기호: 이름이 지름 · 반지름이면 */
function signOf(x: StepPmiSemantic): string {
  const n = x.name.toLowerCase();
  const s = /diam|durchm|지름|直径|直徑/.test(n) && !/반지름/.test(n) ? 'Ø' : /radius|반지름|半径|半徑/.test(n) ? 'R' : '';
  return s && /spher/.test(n) ? `S${s}` : s;
}
/** 파일의 공차. 값의 종류로만 적힌 한쪽 한계(maximum · minimum)와 이론 · 참고 치수까지 */
export function tolOf({ kind, spec: s }: Pick<StepPmiSemantic, 'kind' | 'spec'>): Tol | null {
  if (!s) return null;
  if (kind === 'tolerance') return s.nominal ? { max: s.nominal } : null;
  const note = (s.note ?? '').toLowerCase();
  if (/theoretic|basic/.test(note)) return { ref: 'basic' };
  if (/auxiliary|reference/.test(note)) return { ref: 'ref' };
  const fit = s.fit ? { fit: s.fit } : {};
  if (s.minus !== undefined && s.plus !== undefined) return { ...fit, low: s.minus, high: s.plus };
  if (s.lower !== undefined || s.upper !== undefined) return { ...fit, ...(s.lower === undefined ? {} : { min: s.lower }), ...(s.upper === undefined ? {} : { max: s.upper }) };
  if (s.nominal && /maximum/.test(note)) return { max: s.nominal };
  if (s.nominal && /minimum/.test(note)) return { min: s.nominal };
  return s.fit ? fit : null;
}
/** 면 위에 꼭 놓인 점: 가장 넓은 삼각형의 가운데 */
function onFace(m: Mesh, from: number, n: number): V3 {
  const { positions: P, indices: I, origin: o = [0, 0, 0], matrix: M } = m;
  let [best, at] = [-1, [0, 0, 0] as V3];
  for (let t = from; t < from + n; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * (I ? I[t * 3 + k]! : t * 3 + k); return [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!] as V3; }) as [V3, V3, V3];
    const [u, v] = [minus(b, a), minus(c, a)];
    const area = long([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (area > best) [best, at] = [area, [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as V3];
  }
  return M ? ([0, 1, 2].map((k) => M[k]! * at[0] + M[k + 4]! * at[1] + M[k + 8]! * at[2] + M[k + 12]!) as V3) : at;
}
