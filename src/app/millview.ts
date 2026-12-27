/**
 * 깎기 표(604차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품을 곧은 날로 깎을 때 몇 방향에서 물려야 하는지와, 안쪽 모서리 · 홈 · 얇은 벽 · 구멍의 치수를 워커(mill.worker.ts)로 재어
 * 부품의 형상마다 한 줄로 보인다. 줄을 펴면 방향마다의 색과 화살을 3D에 칠하고, 치수의 줄을 누르면 그 면으로 간다. PDF · 엑셀 · CSV는 저장할 때 받는 조각(millpaper.ts)
 *
 * - 잰 값만 말한다. 깊이의 비 · 가장 가는 날 · 벽 두께의 한계는 사람이 넣은 것과만 견주고, 만들 수 있다거나 없다고 하지 않는다
 * - 날이 들어갈 수 있는 깊이를 넣으면 그보다 깊은 데는 닿지 않는 것으로 쳐 다시 잰다
 * - 앞 판의 파일을 고르면 부품마다 달라진 방향과 치수를 적고, 달라진 것만 볼 수 있다(605차 — millwas.ts)
 * - 칠은 바디의 겉에서 아주 조금 띄운 그물이다(누르기는 바디가 받는다). 부품을 숨기거나 분해하면 함께 거둔다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { type Fmt, fieldNum, sceneMm } from './display';
import { meshById, spread, type StepDoc } from './doc';
import { h } from './dom';
import { findGroup, goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import { sidesOf } from './fittable';
import { fmtCount } from './format';
import { HIDDEN, type MillAnswer, type MillDir, type MillWhy } from './mill';
import { type MillRequest, shapeOfMesh } from './millask';
import { FAULT, faultsOf, type MillGroup, type MillLimits, type MillRow, millRows, ORDER, ratioOf, sameWay, spotAt, sumUp, wayAt, wayText, WHAT } from './milltable';
import { growList } from './panelview';
import { cameraLooking } from './viewhelp';
import type { Paint } from './wallbody';
import type { WasBit } from './weldview';

type V3 = [number, number, number];
export interface MillTable {
  rows: MillRow[];
  shown: number;
  /** 닫힌 입체가 아니거나 삼각형 면뿐인 바디 */
  unread: number;
  /** 굽힌 판금과 굽힌 관 · 봉 */
  rest: [MillWhy, number][];
  /** 이 표를 잴 때 넣은 깊이(장면 단위) */
  reach: number | null;
}
export interface MillMore {
  limits: MillLimits;
  open: MillRow | null;
  tint: boolean;
  /** 치수의 줄로 간 면들: 바디의 강조가 보이게 그 면은 칠하지 않는다 */
  lit: readonly number[];
  /** 줄마다 보는 자리와, 치수 줄마다 보는 자리 */
  at: Map<MillRow, number>;
  spot: Map<MillGroup, number>;
  /** 앞 판과 견준 것과, 달라진 것만 보는지, 앞 판의 칸을 열었는지 */
  was: MillWas | null;
  only: boolean;
  asked?: boolean;
}
/** 자리 n곳의 짝이던 앞 판의 치수(없던 것은 null) */
export interface MillTurn {
  old: MillGroup | null;
  n: number;
}
/** 앞 판과 견준 것(605차 — millwas.ts): 부품마다 짝인 앞 판의 부품(new 새 부품, other 앞 판에서는 깎는 부품으로 보지 않음). gone은 앞 판에만 있는 부품, k는 앞 판의 길이를 지금 문서의 단위로 */
export interface MillWas {
  name: string;
  k: number;
  of: Map<MillRow, MillRowWas | 'new' | 'other'>;
  gone: MillRow[];
}
/** 짝인 두 부품: turn은 앞 판의 방향을 지금 부품의 좌표로, more는 늘어난 방향의 번호, less는 없어진 방향(지금 부품의 좌표), of는 치수 묶음마다의 짝, gone은 앞 판에만 있는 치수 */
export interface MillRowWas {
  old: MillRow;
  turn(v: V3): V3;
  more: number[];
  less: V3[];
  of: Map<MillGroup, MillTurn[]>;
  gone: { old: MillGroup; n: number }[];
}
/** 3D의 칠과 화살(doc.ts StepDoc.mill) */
export interface MillMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
  /** 그 그물의 깎는 방향의 수와 돌려 깎는 부품인지(가공 견적이 읽는다). 재지 않았으면 null */
  ways(id: string): { dirs: number; turn: boolean } | null;
}

export const mmOf = (d: Pick<StepDoc, 'scene'>): number => sceneMm(d.scene.units) || 1;
/** 날이 들어갈 수 있는 깊이(mm). 문서를 바꿔도 이 창에서 기억한다 */
let reach: number | null = null;
const shown = { rows: new WeakMap<StepDoc, number>(), items: new WeakMap<object, number>() };
/** 방향마다의 색(차례대로 — styles.css .mill-way와 같은 값)과 닿지 않는 데 */
export const WAYS: readonly (readonly [number, number, number])[] = [[0.16, 0.45, 0.82], [0.2, 0.62, 0.36], [0.93, 0.6, 0.1], [0.55, 0.36, 0.76], [0.08, 0.62, 0.66], [0.6, 0.42, 0.24], [0.88, 0.45, 0.66], [0.45, 0.5, 0.56]];
export const LOST = [0.86, 0.12, 0.12] as const;
const COVER = 'mill-cover';
const WHY: Record<Exclude<MillWhy, 'mesh'>, string> = { sheet: '굽힌 판금(판금 전개도로 폅니다)', tube: '굽힌 관과 봉(벤딩 표에서 봅니다)' };

/** 색 견본의 이름 */
function toneOf(i: number): string {
  const k = i % WAYS.length;
  return `way${k}`;
}
/** 줄의 제목(3D 강조의 이름) */
export const millTitle = (x: MillRow): string => `깎기 ${sideText(x.sides[0]!)}${x.sides[0]!.body ? `-${x.sides[0]!.body}` : ''}`;
/** 깎는 방향의 수를 말하는 글 */
export const wayCount = ({ r }: Pick<MillRow, 'r'>): string => (r.dirs.length ? `깎는 방향 ${fmtCount(r.dirs.length)}개` : '돌려 깎는 면뿐');
/** 비의 글: 두 자리까지 */
const times = (v: number, f: Fmt): string => f.num(v, v < 10 ? 2 : 1);
/** 치수 하나의 글 조각: 「R5 · 깊이 20 · 비 2」 */
export function groupBits(g: MillGroup, f: Fmt): string[] {
  const ratio = ratioOf(g);
  const by = ratio === null ? [] : [`비 ${times(ratio, f)}`];
  const skew = g.skew ? ['바닥의 귀에서 비스듬히'] : [];
  switch (g.what) {
    case 'corner':
      return [`R${f.lenNum(g.size)}`, `깊이 ${f.len(g.deep)}`, ...by];
    case 'sharp':
      return ['돌리는 날로는 만들 수 없음', `깊이 ${f.len(g.deep)}`];
    case 'slot':
      return [`폭 ${f.lenNum(g.size)}`, `깊이 ${f.len(g.deep)}`, ...by, ...(g.near === undefined ? [] : [`바닥에 남은 살 ${f.len(g.near)}`]), ...skew];
    case 'base':
      return [`두께 ${f.lenNum(g.size)}`, ...skew, `꼭대기에서 ${f.len(g.deep)}`];
    case 'wall':
      return [`두께 ${f.lenNum(g.size)}`, `높이 ${f.len(g.deep)}`, ...by];
    case 'floor':
      return [`R${f.lenNum(g.size)}`, `꼭대기에서 ${f.len(g.deep)}`];
    default:
      return [
        `Ø${f.lenNum(g.size)}`, `깊이 ${f.len(g.deep)}`, ...by, ...(g.through ? ['관통'] : []), ...(g.flat ? ['평평한 바닥'] : []),
        ...(g.slant === undefined ? [] : [Number.isNaN(g.slant) ? '굽은 면에서 시작' : `기운 면에서 시작(${f.num(g.slant, 1)}°)`]), ...(g.near === undefined ? [] : [`남는 살 ${f.len(g.near)}`]),
      ];
  }
}
/** 방향 하나의 글 조각 */
export const dirBits = (d: MillDir, f: Fmt): string[] => [`닿는 면 ${fmtCount(d.faces.length)}개`, ...(d.only.length ? [`이 방향에서만 ${fmtCount(d.only.length)}개`] : []), ...(d.edges ? [`이 방향에서만 만드는 날카로운 모서리 ${fmtCount(d.edges)}개`] : []), `가장 깊은 데 ${f.len(d.deep)}`];
/** 살펴볼 것: 기운 평면 · 기울여 물릴 모서리 · 끝까지 해 보지 못한 것 */
export const rowNotes = ({ r }: Pick<MillRow, 'r'>): string[] => [
  ...(r.slopes ? [`어느 방향에도 나란하지도 수직이지도 않은 기운 평면 ${fmtCount(r.slopes)}개: 볼 엔드밀로 깎거나 기울여 물립니다.`] : []),
  ...(r.tilted ? [`기울여 물리거나 각진 날이 드는 안쪽 모서리 ${fmtCount(r.tilted)}개`] : []),
  ...(r.least ? [] : ['방향이 많아 가장 적은 수인지는 끝까지 확인하지 못했습니다.']),
];

const SIZE: Record<MillGroup['what'], string> = { corner: '반지름', sharp: '', slot: '폭', wall: '두께', base: '두께', hole: '지름', floor: '반지름' };
const DEEP: Record<MillGroup['what'], string> = { corner: '깊이', sharp: '깊이', slot: '깊이', wall: '높이', base: '꼭대기에서', hole: '깊이', floor: '꼭대기에서' };
const turnBit = (ko: string, was: string, now: string): WasBit[] => (was === now ? [] : [[{ ko }, ` ${was || '—'} → ${now || '—'}`]]);
/** 짝 하나에서 달라진 것 */
function pairWas(x: MillRow, g: MillGroup, own: MillRowWas, q: MillGroup | null, k: number, f: Fmt, way: (v: V3) => string): WasBit[] {
  if (!q) return [[{ ko: '새 치수' }]];
  const len = (v: number | undefined, by = 1): string => (v === undefined ? '' : f.lenNum(v * by));
  const start = (v: number | undefined): string => (v === undefined ? '' : Number.isNaN(v) ? '~' : `${f.num(v, 1)}°`);
  const flag = (ko: string, was = false, now = false): WasBit[] => (was === now ? [] : [now ? ['— → ', { ko }] : [{ ko }, ' → —']]);
  const [was, now] = [q.dir < 0 ? undefined : own.turn(own.old.r.dirs[q.dir]!.d), x.r.dirs[g.dir]?.d];
  return [
    ...(SIZE[g.what] ? turnBit(SIZE[g.what], len(q.size, k), len(g.size)) : []), ...turnBit(DEEP[g.what], len(q.deep, k), len(g.deep)), ...turnBit(g.what === 'hole' ? '남는 살' : '바닥에 남은 살', len(q.near, k), len(g.near)),
    ...flag('관통', q.through, g.through), ...flag('평평한 바닥', q.flat, g.flat), ...flag('바닥의 귀에서 비스듬히', q.skew, g.skew), ...turnBit('시작하는 면의 기울기', start(q.slant), start(g.slant)),
    ...(sameWay(g, q, now, was) ? [] : turnBit('깎는 방향', was ? way(was) : '', now ? way(now) : '')),
  ];
}
/** 치수 한 줄이 앞 판에서 달라진 것(605차). 견주지 않았으면 null, 그대로면 빈 것. 자리마다 짝이 다르면 그 수를 함께. way는 부품의 방향을 글로 */
export function groupWas(x: MillRow, g: MillGroup, st: Pick<MillMore, 'was'>, f: Fmt, way: (v: V3) => string): WasBit[] | null {
  const own = st.was?.of.get(x);
  if (!own) return null;
  if (typeof own === 'string') return [];
  const all = (own.of.get(g) ?? []).map(({ old, n }) => ({ bits: pairWas(x, g, own, old, st.was!.k, f, way), n }));
  if (all.every((q) => !q.bits.length)) return [];
  return all.length === 1 ? all[0]!.bits : all.map(({ bits, n }): WasBit => [...(bits.length ? bits.flatMap((b, i) => (i ? [' · ', ...b] : b)) : [{ ko: '그대로' }]), ` ×${fmtCount(n)}`]);
}
/** 부품 한 줄이 앞 판에서 달라진 것: 방향 · 돌려 깎는 크기 · 닿지 않는 넓이 · 달라진 치수의 수. 견주지 않았으면 null, 그대로면 빈 것 */
export function rowWas(x: MillRow, st: Pick<MillMore, 'was'>, f: Fmt, way: (v: V3) => string): WasBit[] | null {
  const own = st.was?.of.get(x);
  if (!own) return null;
  if (own === 'new') return [[{ ko: '새 부품' }]];
  if (own === 'other') return [[{ ko: '앞 판에서는 깎는 부품으로 보지 않음' }]];
  const { k } = st.was!;
  const { old, more, less } = own;
  const turn = (r: MillRow['r'], by = 1): string => (r.turn ? `Ø${f.lenNum(r.turn.d * by)} × ${f.lenNum(r.turn.long * by)}` : '');
  const lost = (r: MillRow, by = 1): string => (r.r.hidden.length ? f.area(sumUp(r).hidden * by * by) : '');
  const sizes = [...own.of].reduce((n, [g, l]) => n + l.reduce((s, q) => s + (pairWas(x, g, own, q.old, k, f, way).length ? q.n : 0), 0), 0);
  const gone = own.gone.reduce((n, q) => n + q.n, 0);
  return [
    ...turnBit('방향의 수', fmtCount(old.r.dirs.length), fmtCount(x.r.dirs.length)), ...(more.length ? [[{ ko: '늘어난 방향' }, ` ${more.map((i) => way(x.r.dirs[i]!.d)).join(' ')}`] as WasBit] : []), ...(less.length ? [[{ ko: '없어진 방향' }, ` ${less.map(way).join(' ')}`] as WasBit] : []),
    ...turnBit('돌려 깎는 부품', turn(old.r, k), turn(x.r)), ...turnBit('닿지 않는 넓이', lost(old, k), lost(x)),
    ...(sizes ? [[{ ko: `달라졌거나 새로 생긴 치수 ${fmtCount(sizes)}곳` }] as WasBit] : []), ...(gone ? [[{ ko: `없어진 치수 ${fmtCount(gone)}곳` }] as WasBit] : []),
  ];
}
/** 없어진 치수들의 글: 「홈 · 포켓 폭 12 · 깊이 6 ×2」 */
export const goneBits = (x: MillRow, { was }: Pick<MillMore, 'was'>, f: Fmt): WasBit[] => {
  const own = was?.of.get(x);
  return !own || typeof own === 'string' ? [] : own.gone.map(({ old: q, n }): WasBit => [{ ko: WHAT[q.what] }, ...(q.what === 'sharp' ? [] : [` ${{ corner: 'R', floor: 'R', hole: 'Ø', slot: '', wall: '', base: '' }[q.what]}${f.lenNum(q.size * was!.k)}`]), ' · ', { ko: DEEP[q.what] }, ` ${f.lenNum(q.deep * was!.k)} ×${fmtCount(n)}`]);
};
/** 견준 것의 셈 */
export const wasTally = (rows: readonly MillRow[], st: Pick<MillMore, 'was'>, was: MillWas, f: Fmt): string => `앞 판에서 달라졌거나 새로 생긴 부품 ${fmtCount(rows.filter((x) => rowWas(x, st, f, String)?.length).length)}종 · 앞 판에만 있는 부품 ${fmtCount(was.gone.length)}종`;

/** 칠: 방향마다 색을 준 그물. 꼭짓점의 법선으로 lift만큼 띄운다(삼각형마다 제 법선으로 띄우면 굽은 면이 삼각형 사이로 갈라진다). 도는 면(0)과 bare가 참인 삼각형은 칠하지 않는다 */
function cover(m: Mesh3d, p: Paint, lift: number, bare: (t: number) => boolean): Mesh3d | null {
  const vertex = (t: number, i: number): number => (m.indices ? m.indices[t * 3 + i]! : t * 3 + i) * 3;
  const own = m.normals instanceof Float32Array && m.normals.length === m.positions.length ? m.normals : null;
  const on = (t: number): boolean => !!p.kind[t] && p.kind[t] !== 255 && !bare(t);
  const some = Array.from(p.tri.keys()).filter((j) => !bare(p.tri[j]!));
  let whole = 0;
  for (let t = 0; t < p.kind.length; t++) if (on(t)) whole++;
  const total = whole + some.length;
  if (!total) return null;
  const [positions, normals, colors] = [new Float32Array(total * 9), new Float32Array(total * 9), new Float32Array(total * 12)];
  let n = 0;
  /** 삼각형 t를 색 k로. weigh는 그 칸의 i째 귀에서 꼭짓점 q의 몫 */
  const put = (t: number, k: number, weigh: (i: number, q: number) => number): void => {
    const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((v) => m.positions[vertex(t, i) + v]!)) as [V3, V3, V3];
    const [u, w] = [b.map((v, i) => v - a[i]!), c.map((v, i) => v - a[i]!)] as [V3, V3];
    const N: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(N[0], N[1], N[2]) || 1;
    const color = k === HIDDEN ? LOST : WAYS[(k - 1) % WAYS.length]!;
    for (let i = 0; i < 3; i++) {
      for (let v = 0; v < 3; v++) {
        const [at, way] = [m.positions, own].map((a) => (a ? [0, 1, 2].reduce((s, q) => s + a[vertex(t, q) + v]! * weigh(i, q), 0) : N[v]! / l)) as [number, number];
        normals[n * 9 + i * 3 + v] = way;
        positions[n * 9 + i * 3 + v] = at + way * lift;
      }
      colors.set([color[0], color[1], color[2], 1], n * 12 + i * 4);
    }
    n++;
  };
  for (let t = 0; t < p.kind.length; t++) if (on(t)) put(t, p.kind[t]!, (i, q) => (i === q ? 1 : 0));
  for (const j of some) put(p.tri[j]!, p.part[j]!, (i, q) => p.corner[j * 9 + i * 3 + q]!);
  return { id: COVER, positions, normals, color: m.color, colors, triangleEdges: false, fit: false, ...(m.matrix ? { matrix: m.matrix } : {}), ...(m.origin ? { origin: m.origin } : {}), ...(m.doubleSided === undefined ? {} : { doubleSided: m.doubleSided }) };
}
/** 바디를 둘러싼 상자(장면 좌표) */
function boxOf(m: Mesh3d): [V3, V3] {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < m.positions.length; i += 3) spotAt(m, [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]).forEach((v, k) => {
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  });
  return [lo, hi];
}

class Marks implements MillMarks {
  private key = '';
  private box: { id: string; at: [V3, V3] } | null = null;
  constructor(private readonly d: StepDoc, private readonly host: Host, private readonly t: MillTable, private readonly st: MillMore) {}
  get tagged(): boolean {
    return this.st.tint && !!this.st.open;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { st, d } = this;
    const x = st.tint && !spread(d) ? st.open : null;
    const id = x?.ids[st.at.get(x) ?? 0];
    const m = id === undefined || !this.host.isVisible(id) ? null : meshById(d.scene, id);
    this.paint(v, m ? `${id} ${st.lit.join()}` : '', x, m ?? null);
    if (!x || !m) return [];
    if (this.box?.id !== id) this.box = { id: id!, at: boxOf(m) };
    const [lo, hi] = this.box!.at;
    const mid = lo.map((c, k) => (c + hi[k]!) / 2) as V3;
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    return x.r.dirs.flatMap(({ d: way }, i): Annotation3d[] => {
      const w = wayAt(m, way);
      const out = w.reduce((n, c, k) => n + (Math.abs(c) * (hi[k]! - lo[k]!)) / 2, 0);
      const [near, far] = [0.03, 0.2].map((by) => mid.map((c, k) => c + w[k]! * (out + by * size)) as V3) as [V3, V3];
      if (!v.project(far)?.onScreen) return [];
      return [{ kind: 'distance', a: far, b: near, label: '' }, { kind: 'point', a: far, label: `${i + 1} ${wayText(w, (n, p) => this.host.fmt.num(n, p))}` }];
    });
  }
  /** 편 줄의 바디를 덮는 칠: 보는 것이 달라졌을 때만 새로 */
  private paint(v: Viewer3d, key: string, x: MillRow | null, m: Mesh3d | null): void {
    if (key === this.key) return;
    this.key = key;
    const [lo, hi] = m ? boxOf(m) : [[0, 0, 0], [0, 0, 0]];
    const table = m && this.d.faces!.tables[this.d.faces!.tableOf.get(m.id) ?? -1];
    const spans = table ? this.st.lit.map((f) => [table.triStart[f]!, table.triStart[f + 1]!] as const) : [];
    const mesh = x && m && cover(m, x.r.paint, 5e-4 * Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!), (t) => spans.some(([a, b]) => t >= a && t < b));
    if (mesh) {
      v.setMesh?.(mesh);
      v.setItemLooks?.([[COVER, { opacity: 1, pickable: false }]]);
    } else v.removeMesh?.(COVER);
  }
  drop(): void {
    if (this.key) this.host.viewer?.removeMesh?.(COVER);
    this.key = '';
  }
  ways(id: string): ReturnType<MillMarks['ways']> {
    const x = this.t.rows.find((r) => r.ids.includes(id));
    return x ? { dirs: x.r.dirs.length, turn: !!x.r.turn } : null;
  }
}

/** 앞 판의 칸이 하던 일(604차 용접 표와 같은 꼴)을 그만두는 것 */
let quit: (() => void) | null = null;

/** 보이는 그물들을 워커에 묻는 꼴 */
export function millAsk(d: StepDoc, visible: (id: string) => boolean): { ask: Omit<MillRequest, 'id'>; ids: string[]; skipped: number; seatOf: number[] } {
  const mm = mmOf(d);
  const ask: Omit<MillRequest, 'id'> = { type: 'mills', shapes: [], mm, reach: reach === null ? null : reach / mm };
  const ids: string[] = [];
  const seatOf: number[] = [];
  const known = new Map<object, number>();
  let skipped = 0;
  for (const m of d.scene.meshes) {
    if (!visible(m.id)) continue;
    let k = known.get(m.positions);
    if (k === undefined) {
      const s = shapeOfMesh(m, d.faces, d.edges);
      known.set(m.positions, (k = s ? ask.shapes.push(s) - 1 : -1));
    }
    if (k < 0) skipped++;
    else {
      ids.push(m.id);
      seatOf.push(k);
    }
  }
  return { ask, ids, skipped, seatOf };
}

export const millView = findGroup<MillTable, MillMore, MillAnswer[]>({
  title: '깎기 표',
  alone: true,
  about: '보이는 부품을 깎을 때 몇 방향에서 물려야 하는지와, 안쪽 모서리의 반지름과 깊이 · 좁은 홈 · 얇은 벽 · 깊은 구멍을 표로 보입니다',
  finding: '깎는 방향을 재는 중…',
  failed: '깎는 방향을 재지 못했습니다:',
  missing: '깎기 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 깎기 표를 보입니다.',
  worker: 'opencad-step-mills',
  spawn: (name) => new Worker(new URL('../worker/mill.worker.ts', import.meta.url), { type: 'module', name }),
  answer: 'mills',
  ask: millAsk,
  table: (d, result, { ids, skipped, seatOf }, parts) => {
    const mm = mmOf(d);
    const { rows, rest } = millRows(result, ids, seatOf!, sidesOf(parts), (id) => meshById(d.scene, id)?.name ?? id, 2e-3 / mm);
    const mesh = rest.find(([why]) => why === 'mesh')?.[1] ?? 0;
    return { rows, shown: ids.length + skipped, unread: skipped + mesh, rest: rest.filter(([why]) => why !== 'mesh'), reach: reach === null ? null : reach / mm };
  },
  more: (was) => ({ limits: was?.limits ?? { ratio: null, tool: null, wall: null }, open: null, tint: was?.tint ?? true, lit: [], at: new Map(), spot: new Map(), was: null, only: was?.only ?? false }),
  reset: (d) => shown.rows.delete(d),
  gone: (d, host) => {
    quit?.();
    quit = null;
    if (!d.mill) return;
    (d.mill as Marks).drop();
    d.mill = undefined;
    host?.drawMarks();
  },
  body: (d, host, { more }, t, fresh, open, again) => {
    const f = host.fmt;
    const kids: HTMLElement[] = [];
    const tools: [string, () => void][] = [];
    // 하나뿐인 부품은 처음부터 편다
    if (!d.mill) {
      if (t.rows.length === 1) more.open = t.rows[0]!;
      d.mill = new Marks(d, host, t, more);
      host.drawMarks();
    }
    const say = t.rows.length ? `깎는 방향을 잰 부품 ${fmtCount(t.rows.length)}종` : '깎는 방향을 잴 부품이 없습니다.';
    kids.push(hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    const { nodes, redraw } = body(d, host, more, t, again);
    if (t.rows.length) {
      const at = h('div', {});
      kids.push(at);
      /** 앞 판의 칸을 편다. 조각은 처음 누를 때 받는다 */
      const past = (): void => {
        const retry = host.fail?.('견주기 기능을 받지 못했습니다.', past);
        void import('./millwas').catch(retry).then((m) => {
          if (!m || !open()) return;
          more.asked = true;
          quit?.();
          const x = m.millWas(host, d, t, more, redraw);
          quit = x.stop;
          at.replaceChildren(x.el);
        });
      };
      // 제품 탭을 다시 그려도 열어 둔 칸은 그대로 연다
      if (more.asked) past();
      tools.push(['앞 판과 견주기…', past]);
    }
    kids.push(...nodes);
    if (t.rest.length) kids.push(hintLine('깎는 부품으로 보지 않은 바디:', ...t.rest.flatMap(([why, n], i) => [i ? ' · ' : ' ', h('span', {}, WHY[why as keyof typeof WHY]), ` ${fmtCount(n)}`])));
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    if (t.rows.length) {
      kids.push(hintLine('곧은 날이 그 방향에서 곧장 들어가 닿는지만 봅니다. 날의 굵기 · 물리는 법 · 차례를 바꿔 덜 들일 수 있는지는 말하지 않습니다. 바닥에 남은 살은 바닥에서 깎는 방향으로 곧장 더 들어가 처음 나오는 데까지의 가장 얇은 데이고, 바닥의 귀에서 비스듬히 잰 것이 더 얇으면 그것을 적습니다. 깊이의 비는 깊이를 들어갈 날의 지름으로 나눈 것입니다.'));
      const save = (what: 'csv' | 'xlsx' | 'pdf') => (): void => {
        const retry = host.fail?.('깎기 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./millpaper')
          .catch(retry)
          .then(async (m) => {
            if (m && open()) await host.saveDxf?.(await m.millFile(what, d, t, more, f, host.viewer));
          });
      };
      tools.push(['깎기 표 PDF로 저장', save('pdf')], ['깎기 표 엑셀로 저장', save('xlsx')], ['깎기 표 CSV로 저장', save('csv')]);
    }
    return { kids, tools };
  },
});

function body(d: StepDoc, host: Host, st: MillMore, t: MillTable, again: () => void): { nodes: HTMLElement[]; redraw: () => void } {
  const f = host.fmt;
  const mm = mmOf(d);
  const span = (s: string): HTMLElement => h('span', {}, s);
  const unit = f.unit ? ` (${f.unit})` : '';
  const list = h('div', { role: 'list', 'aria-label': '깎는 부품' });
  const more = h('div', {});
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const join = (l: HTMLElement[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));
  const seatOf = (x: MillRow): { id: string; m: Mesh3d } => {
    const id = x.ids[st.at.get(x) ?? 0]!;
    return { id, m: meshById(d.scene, id)! };
  };
  const face = (x: MillRow, faces: readonly number[]): Map<string, readonly number[]> => new Map([[seatOf(x).id, faces]]);
  /** 부품을 그 방향에서 본다. 닿는 면(또는 닿지 않는 면)을 강조한다 */
  const look = (x: MillRow, faces: readonly number[], label: string, way: V3 | null): void => {
    st.lit = [];
    host.showFaces(face(x, faces), label);
    if (host.isolated) host.unisolate?.();
    host.isolateSelection?.('hide');
    const v = host.viewer;
    if (v && way && !spread(d)) {
      const { m } = seatOf(x);
      const [lo, hi] = boxOf(m);
      const by = 0.12 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
      void v.flyTo(cameraLooking(v.getCamera(), wayAt(m, way), { min: lo.map((c) => c - by) as V3, max: hi.map((c) => c + by) as V3 }, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
    }
    host.drawMarks();
  };
  const past = h('div', {});
  const wayOf = (x: MillRow) => (v: V3): string => wayText(wayAt(seatOf(x).m, v), (n, p) => f.num(n, p));
  const spell = (bit: WasBit): HTMLElement => h('span', {}, ...bit.map((q) => (typeof q === 'string' ? q : span(q.ko))));
  const wasLine = (was: WasBit[]): HTMLElement => h('div', { class: 'vol-line bend-was' }, ...(was.length ? [span('앞 판에서:'), ' ', ...was.flatMap((bit, i) => [i ? ' · ' : '', spell(bit)])] : [span('앞 판과 같습니다.')]));
  const item = (x: MillRow) => (g: MillGroup): HTMLElement => {
    const bad = faultsOf(g, st.limits);
    const { m } = seatOf(x);
    const way = g.dir < 0 ? null : wayText(wayAt(m, x.r.dirs[g.dir]!.d), (n, p) => f.num(n, p));
    const label = `${WHAT[g.what]} ${g.what === 'sharp' ? '' : `${g.what === 'hole' ? 'Ø' : g.what === 'slot' || g.what === 'wall' || g.what === 'base' ? '' : 'R'}${f.lenNum(g.size)} `}· ${sideText(x.sides[0]!)} · ${f.lenNum(g.deep)}`;
    const was = groupWas(x, g, st, f, wayOf(x));
    const el = placeRow(d, {
      at: st.spot, key: g, many: g.places.length, label, off: bad.length > 0,
      title: g.places.length > 1 ? '누르면 그 자리로 갑니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 자리로 갑니다.',
      nodes: join(groupBits(g, f).map(span)),
      under: [...(way ? [span(`방향 ${fmtCount(g.dir + 1)} ${way}`)] : g.what === 'hole' ? [span('축이 어느 깎는 방향에도 없음')] : []), ...bad.map((b) => h('b', {}, FAULT[b]))],
      go: (i) => {
        const p = g.places[i]!;
        const half = 1.2 * Math.max(g.deep, g.size, 2 / mm);
        st.lit = p.faces;
        goTo(d, host, face(x, p.faces), label, { at: spotAt(m, p.at), dir: wayAt(m, g.dir < 0 ? [0, 0, 1] : x.r.dirs[g.dir]!.d), half });
        host.drawMarks();
      },
    });
    if (was?.length) el.append(wasLine(was));
    return el;
  };
  const detail = (x: MillRow): HTMLElement => {
    const { r } = x;
    const { m } = seatOf(x);
    const num = (n: number, p: number): string => f.num(n, p);
    const press = (text: (Node | string)[], cls: string, run: () => void): HTMLElement => {
      const b = h('button', { type: 'button', class: 'link-btn' }, ...text);
      b.addEventListener('click', run);
      return h('div', { role: 'listitem', class: `mill-way ${cls}` }, b);
    };
    const lost = r.hidden.reduce((n, q) => n + q.area, 0);
    const ways = h(
      'div', { role: 'list', 'aria-label': '깎는 방향' },
      ...r.dirs.map((q, i) => press([h('b', { class: 'num' }, `${i + 1} ${wayText(wayAt(m, q.d), num)}`), ' ', ...join(dirBits(q, f).map(span))], toneOf(i), () => look(x, q.faces, `${millTitle(x)} · ${i + 1} ${wayText(wayAt(m, q.d), num)}`, q.d))),
      ...(r.hidden.length ? [press([...join([h('b', {}, span('어느 방향에서도 닿지 않는 면'), ` ${fmtCount(r.hidden.length)}`), span(`넓이 ${f.area(lost)}`)])], 'lost', () => look(x, r.hidden.map((q) => q.f), `닿지 않는 면 ${fmtCount(r.hidden.length)}개`, null))] : []),
    );
    const parts = ORDER.flatMap((what) => {
      const some = x.groups.filter((g) => g.what === what && (!st.was || !st.only || !!groupWas(x, g, st, f, wayOf(x))?.length));
      if (!some.length) return [];
      const key = some[0]!;
      return [h('h4', { class: 'mill-kind' }, span(WHAT[what]), ` ${fmtCount(some.reduce((n, g) => n + g.places.length, 0))}`), ...growList(key, shown.items, 12, some, h('div', { role: 'list', 'aria-label': WHAT[what] }), item(x), (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
    });
    return h('div', { class: 'mill-more' }, ways, ...rowNotes(x).map((s) => hintLine(span(s))), ...parts);
  };
  const row = (x: MillRow): HTMLElement => {
    const s = sumUp(x);
    const bad = x.groups.reduce((n, g) => n + (faultsOf(g, st.limits).length ? g.places.length : 0), 0);
    const el = placeRow(d, {
      at: st.at, key: x, many: x.ids.length, label: millTitle(x), off: false,
      title: x.ids.length > 1 ? '누르면 그 부품만 보이고 방향마다 색을 칠합니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 부품만 보이고 방향마다 색을 칠합니다.',
      nodes: x.sides.flatMap((q, i) => [...(i ? [' · '] : []), ...sideNodes(q)]),
      under: [
        ...(x.r.turn ? [span(`돌려 깎는 부품 Ø${f.lenNum(x.r.turn.d)} × ${f.len(x.r.turn.long)}`)] : []),
        h('b', {}, wayCount(x)),
        ...(x.r.hidden.length ? [h('b', {}, `닿지 않는 면 ${fmtCount(x.r.hidden.length)}개`)] : []),
        ...(s.round === null ? [] : [span(`가장 작은 안쪽 반지름 ${f.len(s.round)}`)]),
        ...(s.ratio === null ? [] : [span(`가장 큰 깊이의 비 ${times(s.ratio, f)}`)]),
        ...(s.wall === null ? [] : [span(`가장 얇은 벽 ${f.len(s.wall)}`)]),
        ...(s.base === null ? [] : [span(`가장 얇은 바닥 ${f.len(s.base)}`)]),
        ...(bad ? [h('b', {}, `한계를 벗어난 데 ${fmtCount(bad)}곳`)] : []),
      ],
      go: () => {
        st.open = x;
        look(x, [], millTitle(x), null);
        if (list.isConnected) fill();
      },
    });
    el.classList.add('weld-line');
    const was = rowWas(x, st, f, wayOf(x));
    if (was) el.append(wasLine(was));
    const gone = goneBits(x, st, f);
    if (gone.length) el.append(h('div', { class: 'vol-line bend-was' }, span('앞 판에만 있는 치수:'), ' ', ...gone.flatMap((bit, i) => [i ? ' / ' : '', spell(bit)])));
    if (st.open === x) el.append(detail(x));
    return el;
  };
  function fill(): void {
    const held = list.contains(document.activeElement) ? [...list.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
    list.replaceChildren();
    const { was } = st;
    const only = h('input', { type: 'checkbox' });
    only.checked = st.only;
    only.addEventListener('change', () => {
      st.only = only.checked;
      fill();
      past.querySelector('input')?.focus({ preventScroll: true });
    });
    past.replaceChildren(
      ...(was
        ? [
            h('label', { class: 'check mill-only' }, only, span('달라진 것만 보기')), hintLine(wasTally(t.rows, st, was, f)),
            ...(was.gone.length ? [hintLine(span('앞 판에만 있는 부품:'), ' ', ...was.gone.flatMap((x, i) => [i ? ' · ' : '', ...sideNodes(x.sides[0]!)]))] : []),
          ]
        : []),
    );
    const some = was && st.only ? t.rows.filter((x) => rowWas(x, st, f, wayOf(x))?.length) : t.rows;
    more.replaceChildren(...growList(d, shown.rows, 100, some, list, row, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`));
    if (held >= 0) [...list.querySelectorAll<HTMLElement>('button')][held]?.focus({ preventScroll: true });
  }
  const field = (label: string, key: keyof MillLimits): HTMLElement => {
    const k = key === 'ratio' ? 1 : f.factor;
    const v = st.limits[key];
    return limitField(label, key === 'ratio' ? '' : unit, v === null ? '' : fieldNum(v * k, 6), wrong, (n) => {
      if (n !== null && !(n > 0)) return '한계는 0보다 큰 수입니다. 비우면 가리지 않습니다.';
      st.limits = { ...st.limits, [key]: n === null ? null : n / k };
      fill();
      return null;
    });
  };
  const depth = limitField('날이 들어가는 깊이', unit, reach === null ? '' : fieldNum((reach / mm) * f.factor, 6), wrong, (n) => {
    if (n !== null && !(n > 0)) return '깊이는 0보다 큰 수입니다. 비우면 깊이를 보지 않습니다.';
    reach = n === null ? null : (n / f.factor) * mm;
    again();
    return null;
  });
  if (!t.rows.length) return { nodes: [], redraw: () => {} };
  fill();
  const tint = h('input', { type: 'checkbox' });
  tint.checked = st.tint;
  tint.addEventListener('change', () => {
    st.tint = tint.checked;
    host.drawMarks();
  });
  const nodes = [
    h('div', { class: 'fit-limits weld-four', role: 'group', 'aria-label': '견줄 한계' }, field('깊이의 비', 'ratio'), field('가장 가는 날의 지름', 'tool'), field('가장 얇은 벽', 'wall'), depth),
    wrong,
    hintLine('한계는 넣은 것만 견줍니다. 날이 들어가는 깊이를 넣으면 그보다 깊은 데는 닿지 않는 것으로 쳐 다시 잽니다.'),
    h('label', { class: 'check mill-tint' }, tint, span('3D에 깎는 방향의 색과 화살 보이기')),
    past,
    more,
  ];
  return { nodes, redraw: fill };
}
