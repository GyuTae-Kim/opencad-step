/**
 * 두 STEP 장면의 부품을 짝지어 달라진 것을 줄로 낸다(566차 — 순수, 워커에서 돈다).
 *
 * 부품 하나는 제품 나무에서 형상이 바로 달린 자리 하나다. 모양이 같은 것(shapesame.ts)끼리 묶음 번호를 매기고, 자리는 그 묶음의 본을 세계에 놓는 행렬로 둔다.
 * 짝은 확실한 것부터: 자리와 모양이 같은 것(이름이 같은 것 먼저) → 이름과 자리가 같은 것(모양이 바뀜) → 모양이 같은 것(옮김) → 이름이 같은 것(모양이 바뀌고 옮김).
 * 짝마다 치수 · 공차 · 색 · 재질 · 속성이 다른지도 본다(568차 — attrdiff.ts). 모양 · 자리 · 이름이 같아도 그것이 다르면 「spec」 줄이다.
 * 확실하지 않은 것은 짝짓지 않고 빠짐과 더해짐으로 둔다. 찾기는 모두 모양 번호 · 이름 · 자리 칸으로 해 부품 수에 비례하고, 남은 것끼리 다 견주는 곳은 수를 제한한다.
 *
 * 길이는 모두 mm. A는 앞 판, B는 지금 문서.
 */
import type { Mesh3d, Scene3d } from 'opencad-viewer3d/types';
import { diffProps, type Half, type HalfPair, type Link, type SpecLine, Specs, specKey } from './attrdiff';
import { FACE_KINDS } from './brep';
import { diffFaces, type DiffSide, type FaceDiff, type Solid } from './facediff';
import { addScaled, cross, dist, dot, identity, invert, isIdentity, len, type M4, mul, scale, scaleTranslation, sub, transformDir, transformPoint, type V3 } from './math';
import type { FaceFluxJob, ItemPropsJob } from './propsjob';
import type { StepProductProps } from './props';
import type { StepMeta, StepProductNode } from './scene';
import { skinPoses } from './facepose';
import { diffSkins, type SkinDiff } from './meshskin';
import { bodyShape, type Doubt, findPose, fits, isMirror, joinShapes, movedShape, Near, type Pose, SAME, SAME_MM, type Shape, skinOf, skinShape, UNSURE, volumeOf } from './shapesame';

/** spec은 모양 · 자리 · 이름은 같고 치수 · 공차 · 색 · 재질 · 속성이 다른 것 */
export type RowKind = 'changed' | 'spec' | 'moved' | 'added' | 'removed' | 'renamed' | 'unknown';
/** 견주지 못한 까닭: 닫히지 않은 면 · 둥근 면을 나눈 꼴이 다른 삼각형(gap) · 한쪽만 정확한 면(gap) · 선과 점뿐 · 값을 셈하지 못함 */
export type Why = 'open' | 'facets' | 'mixed' | 'lines' | 'calc';

export interface CompareRow {
  kind: RowKind;
  name: string;
  /** 앞 판의 이름(다를 때만) */
  was?: string;
  /** 이 줄에 든 자리 수. 하위 조립째 묶은 줄이면 parts에 그 안의 부품 수 */
  count: number;
  parts?: number;
  /** 부품 하나에 입체가 여럿이라 그 입체를 말하는 줄 */
  body?: true;
  /** 지금 문서의 그물 · 선 id */
  ids: string[];
  /** 앞 판의 자리(units 번호) — 화면이 옅게 겹쳐 그린다 */
  old: number[];
  move?: { dist: number; angle: number };
  /** 앞 판 · 지금의 부피(mm³) */
  volume?: [number, number];
  /** 앞 판의 거울상 */
  mirror?: true;
  why?: Why;
  /** 569차: 삼각형으로 적은 두 겉이 가장 멀리 벌어진 거리(mm). 둥근 면을 다르게 나눈 탓일 수 있는 만큼이다 */
  gap?: number;
  /** 568차: 치수 · 공차 · 색 · 재질 · 속성이 다른 것. 모양이 바뀌거나 옮긴 부품에도 붙는다 */
  spec?: SpecLine[];
  /** 부품이 아니라 조립에 붙은 것의 차이(ids가 비어 있다) */
  tree?: true;
  /** 빠지거나 더해진 것이 아니라 다른 쪽 파일이 숨겨 둔 이름 */
  hidden?: true;
  /** 지금 문서 좌표의 상자(mm) — 앞 판 자리까지 */
  box: [V3, V3];
}

export interface CompareResult {
  rows: CompareRow[];
  /** 그대로인 자리 수와 두 파일의 자리 수 */
  same: number;
  total: [number, number];
  /** 파일 전체가 함께 옮겨졌으면 그 거리(mm) · 각(도). 줄의 옮김은 이것을 뺀 값이다 */
  shift?: { dist: number; angle: number };
  /** 앞 판의 자리 → 그물 id들. 앞 판 좌표(mm) → 지금 문서 좌표 */
  old: string[][];
  toNow: M4;
  /** 570차: 줄마다 처음 놓인 것 하나의 그물 · 선 id(하위 조립째 묶은 줄이면 그 조립 하나) */
  first: Map<CompareRow, { old: string[]; now: string[] }>;
}

/** 줄에 든 부품 하나(567차 — 면마다의 차이를 볼 재료): 모양과, 그 바디 차례대로의 그물 id, 모양 좌표 → 지금 문서(mm), 같은 모양끼리 묶은 본 → 모양 좌표 */
export interface PartAt extends DiffSide {
  ids: string[];
  pose: M4;
  rep: M4;
}
/** 모양이 바뀐 줄의 짝 하나. moves는 앞 판이 거쳤을 옮김들(지금 문서 좌표, 줄에 적은 것부터) */
export interface ChangedPair {
  a: PartAt;
  b: PartAt;
  moves: M4[];
  /** 이미 셈한 달라진 면(PMI를 견주며) */
  diff?: FaceDiff;
  /** 569차: 삼각형으로만 적은 형상이 든 짝의 달라진 자리 */
  skin?: SkinDiff;
}
/** 595차: 부품 짝 하나(같은 것도) — 부품 도면과 견적이 종류마다 앞 판의 어느 종류였는지를 아는 재료. 길이는 mm */
export interface PartLink {
  old: string[];
  now: string[];
  /** 모양이 같음 · 바뀜 · 견줄 수 없음 */
  kind: 'same' | 'changed' | 'unknown';
  moved: boolean;
  mirror?: true;
  spec: SpecLine[];
  /** 앞 판의 세계 → 지금 세계(달라진 면을 견준 자리에서 겹친다). 모양이 같거나 겹칠 자리를 모르면 놓은 행렬에서 */
  over: M4;
  /** 모양이 바뀐 것들: 부품째 견줬으면 하나, 바디로 나눠 견줬으면 바뀐 바디마다 */
  pairs: ChangedPair[];
  /** 바디로 나눠 견준 부품에서 옮기거나(거리) 더하거나 뺀 바디 */
  bodies: { old: string[]; now: string[]; dist?: number }[];
}
/** 짝의 달라진 자리(한 번만 셈한다). 면의 식으로 견주는 짝이면 null */
export function skinDiff(pair: ChangedPair): SkinDiff | null {
  const { a, b, moves, skin } = pair;
  if (skin) return skin;
  if (!a.shape.skin && !b.shape.skin) return null;
  const [p, q] = [skinOf(a.shape), skinOf(b.shape)];
  if (!p || !q) return null;
  const at = moves.map((D) => mul(mul(invert(b.pose)!, D), a.pose));
  const d = diffSkins(p, q, at);
  // 자리를 좌표에 바로 적은 채 옮겨진 부품: 평면들이 가장 많이 겹치는 자리에서
  const more = d.why ? skinPoses(a.shape, b.shape, at[0]!) : [];
  return (pair.skin = more.length ? diffSkins(p, q, more) : d);
}

/** 견줄 장면 하나 */
export interface Side {
  scene: Scene3d;
  jobs: Map<number, { job: ItemPropsJob; k: number }>;
}

interface Body {
  mesh: Mesh3d;
  /** 형상 번호(meta.faceTables의 칸) */
  table: number;
  shape: number;
  pose: M4;
  box: [V3, V3];
  why?: Why;
}
interface Unit {
  name: string;
  pid: string;
  /** 제품 정의 번호와 속성, 파일이 적은 제품 번호(이름처럼 거르지 않은 것) */
  def: number;
  props?: StepProductProps;
  /** 제품 나무의 길 */
  path: string[];
  ids: string[];
  bodies: Body[];
  /** 모양 번호(두 파일이 함께 쓴다). 견줄 수 없으면 −1 */
  shape: number;
  /** 모양 좌표 → 세계 */
  pose: M4;
  /** 부품을 놓은 행렬(모양이 바뀌었을 때 자리가 그대로인지) */
  frame: M4;
  /** 놓은 행렬이 따로 없다(원점이거나, 자리를 좌표에 바로 적은 파일) */
  bare: boolean;
  box: [V3, V3];
  why?: Why;
  /** 모양 묶음과, 그 본 → 세계 */
  cls: number;
  W: M4;
  C: V3;
  /** 앞 판에서의 번호 */
  at: number;
}
interface Pair {
  a: Unit;
  b: Unit;
  kind: 'same' | 'changed' | 'moved' | 'unknown';
  motion?: Motion;
  /** 바디로 나눠 견줬으면 그 바디 짝들 */
  subs?: Pair[];
  spec?: SpecLine[];
  /** 부품의 달라진 것이 이 바디에 붙었다 */
  touched?: true;
  diff?: FaceDiff;
  skin?: SkinDiff;
  /** 모양을 가리지 못한 삼각형 짝: 까닭 · 벌어진 거리 · 겹쳐 본 자리(앞 모양 → 지금 모양) */
  doubt?: Vague;
}
interface Vague {
  why: Why;
  gap?: number;
  /** 없으면 겹쳐 볼 자리를 찾지 못했다 */
  T?: M4;
}
interface Motion {
  D: M4;
  dist: number;
  angle: number;
}

/** 장면 단위 1이 몇 mm인지(모르면 1) */
export const unitMm = (units: string): number => (units === 'inch' ? 25.4 : units === 'm' ? 1000 : 1);
const center = ([a, b]: readonly [V3, V3]): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const grow = (box: [V3, V3], p: V3): void => {
  for (let k = 0; k < 3; k++) {
    box[0][k] = Math.min(box[0][k]!, p[k]!);
    box[1][k] = Math.max(box[1][k]!, p[k]!);
  }
};
const emptyBox = (): [V3, V3] => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
const angleOf = (D: M4): number => {
  // 작은 각은 비스듬한 성분으로(대각합의 아크코사인은 1 가까이에서 자릿수를 잃는다)
  const s = Math.hypot(D[6]! - D[9]!, D[8]! - D[2]!, D[1]! - D[4]!) / 2;
  return (Math.atan2(s, (D[0]! + D[5]! + D[10]! - 1) / 2) * 180) / Math.PI;
};
const push = <K, T>(m: Map<K, T[]>, k: K, v: T): void => {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
};

/** 두 장면을 견준다. onStep은 진행률(0~1), keep은 모양이 바뀐 줄마다의 짝을, link는 부품 짝을 모두(595차) 받는다 */
export function compareParts(oldSide: Side, nowSide: Side, onStep: (f: number) => void = () => {}, keep: (pairs: Map<CompareRow, ChangedPair[]>) => void = () => {}, link?: (links: PartLink[]) => void): CompareResult {
  const shapes: Shape[] = [];
  const total = oldSide.jobs.size + nowSide.jobs.size;
  let done = 0;
  const step = (): void => onStep((0.9 * ++done) / Math.max(1, total));
  const trees = [0, 1].map((): Tree => ({ names: new Map(), hidden: new Set(), nodes: [] })) as [Tree, Tree];
  let A = readUnits(oldSide, shapes, step, trees[0]);
  let B = readUnits(nowSide, shapes, step, trees[1]);
  const old: string[][] = [];
  const number = (l: readonly Unit[]): void => l.forEach((u) => (u.at = old.push(u.ids) - 1));
  // 부품 하나에 입체를 모두 담은 파일끼리는 입체마다 견준다
  const [wholeA, wholeB] = [A, B];
  const flat = A.length === 1 && B.length === 1 && A[0]!.bodies.length > 1 && B[0]!.bodies.length > 1;
  if (flat) [A, B] = [split(A[0]!, shapes), split(B[0]!, shapes)];
  number(A);
  const cmp = new Matcher(shapes, A, B, trees);
  cmp.classify(onStep);
  const G = cmp.wholeShift(A, B);
  const toNow = G?.D ?? identity();
  if (G) for (const u of A) cmp.carry(u, G.D);
  let pairs = cmp.match(A, B);
  /** 부품 짝(바디로 나눠 견준 부품도 하나로) */
  const parts: Pair[] = flat ? [{ a: wholeA[0]!, b: wholeB[0]!, kind: 'same', subs: pairs }] : [...pairs];
  // 바디가 여럿인 부품의 모양이 제자리에서 바뀌었으면 어느 바디인지. opened는 나눠 견준 부품, lone은 그 안에서 짝을 못 찾은 바디
  const [opened, lone] = [new Set<Unit>(), new Set<Unit>()];
  if (!flat) {
    const more: Pair[] = [];
    pairs = pairs.filter((p) => {
      if (p.kind !== 'changed' || p.motion || p.a.bodies.length < 2 || p.b.bodies.length < 2) return true;
      const [sa, sb] = [split(p.a, shapes), split(p.b, shapes)];
      number(sa);
      for (const u of [...sa, ...sb]) cmp.place(u);
      if (G) for (const u of sa) cmp.carry(u, G.D);
      const sub = (p.subs = cmp.match(sa, sb));
      const used = new Set(sub.flatMap((q) => [q.a, q.b]));
      for (const u of [...sa, ...sb]) if (!used.has(u)) lone.add(u);
      const off = sub.filter((q) => q.kind !== 'same');
      if (!off.length && used.size === sa.length + sb.length) return (p.kind = 'same');
      for (const u of [p.a, p.b]) opened.add(u);
      for (const q of off) more.push(q);
      return false;
    });
    for (const p of more) pairs.push(p);
  }
  const partAt = (u: Unit, { scene, jobs }: Side): PartAt => {
    const meta = scene.meta as unknown as StepMeta;
    const known = u.bodies.filter((b) => b.shape >= 0);
    const solids = known.map((b): Solid => ({ mesh: b.mesh, faces: meta.faceTables![b.table]!, edges: meta.edgeTables?.[b.table], k: jobs.get(b.table)?.k ?? 1 }));
    return { shape: shapes[u.shape]!, solids, mm: unitMm(scene.units), ids: known.map((b) => b.mesh.id), pose: u.pose, rep: mul(invert(u.pose)!, u.W) };
  };
  const movesOf = ({ a, b, motion }: Pair): M4[] => [...(motion ? [motion.D] : []), identity(), mul(b.frame, invert(a.frame) ?? identity())];

  // 짝마다 치수 · 공차 · 색 · 재질 · 속성(568차)
  const halves = new Map<Unit, Half>();
  const half = (u: Unit): Half => halves.get(u) ?? halves.set(u, { def: u.def, name: u.name, pid: u.pid, props: u.props, bodies: u.bodies }).get(u)!;
  const specs = new Specs([oldSide.scene, nowSide.scene], [wholeA.map(half), wholeB.map(half)], unitMm(nowSide.scene.units));
  /** 겹쳐 놓은 모양들. 견줄 수 없거나 겹칠 자리를 모르면 비운다 */
  const linksOf = (p: Pair, a = p.a, b = p.b): Link[] => {
    if (p.subs) return p.subs.flatMap((q) => linksOf(q, a, b));
    if (p.a.cls < 0 || p.b.cls < 0) return [];
    const same = p.a.cls === p.b.cls;
    if (p.doubt && !p.doubt.T) return [];
    if (!same && !p.doubt && (p.kind !== 'changed' || cmp.odd(p.a, p.b))) return [];
    const back = invert(p.b.pose)!;
    const at = (M: M4): M4 => mul(mul(back, M), p.a.pose);
    if (!same && !p.doubt) {
      const q: ChangedPair = { a: partAt(p.a, oldSide), b: partAt(p.b, nowSide), moves: movesOf(p) };
      if (q.a.shape.skin || q.b.shape.skin) p.skin ??= skinDiff(q) ?? undefined;
      else p.diff ??= diffFaces(q.a, q.b, q.moves.map(at));
    }
    if (p.diff?.why === 'pose' || p.skin?.why) return [];
    const side = (u: Unit, all: Unit): Link['a'] => ({ shape: shapes[u.shape]!, at: u.bodies.flatMap((x) => (x.shape >= 0 ? [all.bodies.indexOf(x)] : [])) });
    return [{ a: side(p.a, a), b: side(p.b, b), T: p.doubt?.T ?? p.skin?.T ?? p.diff?.T ?? at(p.motion?.D ?? identity()), ...(p.diff?.links ? { links: p.diff.links } : {}) }];
  };
  const halfPair = (p: Pair): HalfPair => ({
    a: half(p.a),
    b: half(p.b),
    links: () => linksOf(p),
    ...(p.kind === 'moved' && !p.subs ? { turns: () => cmp.turned(p.a, p.b).map((T) => linksOf(p).map((l) => ({ ...l, T }))) } : {}),
  });
  const alone = wholeA.length === 1 && wholeB.length === 1;
  for (const p of parts) p.spec = specs.part(halfPair(p), alone);
  const extra = alone ? [] : treeRows(trees, wholeB, specs.top(parts.map(halfPair)));
  for (const p of parts) if (p.spec!.length && (flat || opened.has(p.b))) extra.push({ row: { kind: 'spec', name: p.b.name, ...(p.a.name !== p.b.name ? { was: p.a.name } : {}), count: 1, ids: p.b.ids, old: [], box: p.b.box, spec: p.spec! }, at: wholeB.indexOf(p.b) });

  // 부품 하나를 바디로 나눠 셀 때: 그 부품에서 달라진 것이 붙은 바디는(재질처럼 부품의 것이면 모두) 그대로가 아니다
  for (const { spec = [], subs = [] } of flat ? parts : [])
    for (const q of subs) if (spec.some((l) => !l.now.length || l.now.some(([id]) => q.b.ids.includes(id)))) q.touched = true;

  const { rows, same, changed, first } = cmp.rows(pairs, A, B, opened, lone, extra);
  const changedPair = (p: Pair): ChangedPair => ({ a: partAt(p.a, oldSide), b: partAt(p.b, nowSide), moves: movesOf(p), ...(p.diff ? { diff: p.diff } : {}), ...(p.skin ? { skin: p.skin } : {}) });
  keep(new Map([...changed].map(([row, l]) => [row, l.map(changedPair)])));
  if (link) {
    const G4 = G ? G.D : identity();
    link(
      parts.map((p): PartLink => {
        const { a, b } = p;
        const off = (p.subs ?? []).filter((q) => q.kind !== 'same' || q.motion);
        const own = p.subs ? off.filter((q) => q.kind === 'changed') : p.kind === 'changed' && !cmp.odd(a, b) ? [p] : [];
        const twins = new Set((p.subs ?? []).flatMap((q) => [q.a, q.b]));
        // 짝을 못 찾은 바디(부품 하나뿐인 파일이면 나눈 것 모두에서, 아니면 lone에 모아 두었다)
        const rest = p.subs ? [...(flat ? [...A, ...B].filter((u) => !twins.has(u)) : [...lone].filter((u) => [a, b].some((w) => u.ids.every((id) => w.ids.includes(id)) && (u.at >= 0) === (w === a))))] : [];
        const mirror = p.kind === 'changed' && !p.subs && a.cls >= 0 && b.cls >= 0 && cmp.odd(a, b) && !p.a.why && !p.b.why;
        if (own[0] === p) {
          const q = changedPair(p);
          if (q.a.shape.skin || q.b.shape.skin) p.skin ??= skinDiff(q) ?? undefined;
          else p.diff ??= diffFaces(q.a, q.b, q.moves.map((D) => mul(mul(invert(b.pose)!, D), a.pose)));
        }
        const T = p.diff?.why === 'pose' || p.skin?.why ? null : (p.doubt?.T ?? p.skin?.T ?? p.diff?.T);
        const back = invert(a.pose);
        const over = p.subs || !back ? identity() : T ? mul(mul(b.pose, T), back) : a.cls >= 0 && a.cls === b.cls ? mul(b.W, invert(a.W)!) : p.motion ? p.motion.D : identity();
        return {
          old: a.ids,
          now: b.ids,
          kind: p.kind === 'unknown' || off.some((q) => q.kind === 'unknown') ? 'unknown' : p.kind === 'changed' || off.length || rest.length ? 'changed' : 'same',
          moved: !!p.motion,
          ...(mirror ? { mirror } : {}),
          spec: p.spec ?? [],
          over: mul(over, G4),
          pairs: own.map(changedPair),
          bodies: [...off.filter((q) => q.kind === 'moved').map((q) => ({ old: q.a.ids, now: q.b.ids, dist: q.motion?.dist ?? 0 })), ...rest.map((u) => (u.at >= 0 ? { old: u.ids, now: [] } : { old: [], now: u.ids }))],
        };
      }),
    );
  }
  onStep(1);
  return { rows, same, total: [A.length, B.length], ...(G ? { shift: { dist: G.dist, angle: G.angle } } : {}), old, toNow, first };
}

/** 행렬이 강체(와 배율 · 거울)면 그 몫으로 나눈다: M = pose · diag(±s, s, s). 아니면 null */
function rigid(M: M4): { pose: M4; s: number; flip: boolean } | null {
  const col = (i: number): V3 => [M[i * 4]!, M[i * 4 + 1]!, M[i * 4 + 2]!];
  const s = len(col(0));
  if (!(s > 0) || [1, 2].some((i) => Math.abs(len(col(i)) - s) > 1e-6 * s) || [[0, 1], [1, 2], [2, 0]].some(([i, j]) => Math.abs(dot(col(i!), col(j!))) > 1e-6 * s * s)) return null;
  const flip = dot(cross(col(0), col(1)), col(2)) < 0;
  const pose = M.slice();
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) pose[i * 4 + k] = pose[i * 4 + k]! / (i === 0 && flip ? -s : s);
  return { pose, s: Math.abs(s - 1) < 1e-9 ? 1 : s, flip };
}

/** 한 파일의 나무 마디 길 → 이름, 그리지 않고 숨겨 둔 부품 이름, 형상이 바로 달리지 않은 마디(조립) */
interface Tree {
  names: Map<string, string>;
  hidden: Set<string>;
  /** key는 뿌리 아래의 이름들(뿌리는 빈 글) */
  nodes: { key: string; path: string; name: string; def: number; pid: string; props?: StepProductProps }[];
}

/** 조립 마디의 줄: 이름의 길이 같고 두 판에서 저마다 한 제품인 마디끼리 속성을, 뿌리에는 조립에 붙은 것(top)도 */
function treeRows([a, b]: readonly [Tree, Tree], units: readonly Unit[], top: SpecLine[]): { row: CompareRow; at: number }[] {
  const by = (t: Tree): Map<string, Tree['nodes']> => {
    const m = new Map<string, Tree['nodes']>();
    for (const n of t.nodes) push(m, n.key, n);
    return m;
  };
  const [ma, mb] = [by(a), by(b)];
  const lines = new Map<Tree['nodes'][number], SpecLine[]>();
  for (const [key, l] of mb) {
    const m = ma.get(key);
    if (m && [l, m].every((x) => x.every((n) => n.def === x[0]!.def))) lines.set(l[0]!, diffProps({ props: undefined, ...m[0]! }, { props: undefined, ...l[0]! }));
  }
  const root = b.nodes.find((n) => !n.key);
  const out: { row: CompareRow; at: number }[] = [];
  const say = (name: string, path: string, spec: SpecLine[]): void => {
    if (!spec.length) return;
    const box = emptyBox();
    let at = Infinity;
    units.forEach((u, i) => {
      if ((path && !`${u.path.join('/')}/`.startsWith(`${path}/`)) || !Number.isFinite(u.box[0][0])) return;
      at = Math.min(at, i);
      grow(box, u.box[0]);
      grow(box, u.box[1]);
    });
    out.push({ row: { kind: 'spec', name, tree: true, count: 1, ids: [], old: [], box, spec }, at: at - 0.5 });
  };
  if (!root) say(b.names.get('0') ?? '', '', top);
  for (const [n, l] of lines) say(n.name, n.path, n === root ? [...top, ...l] : l);
  if (root && !lines.has(root)) say(root.name, root.path, top);
  return out;
}

/** 삼각형으로만 적은 그물을 견줄 재료로(면은 파일이 적은 삼각형 면마다) */
function meshShape(m: Mesh3d, triStart: Uint32Array, mm: number): Shape | null {
  if (!m.indices?.length) return null;
  const [lo, hi] = emptyBox();
  let far = 0;
  m.positions.forEach((v, i) => {
    [lo[i % 3], hi[i % 3]] = [Math.min(lo[i % 3]!, v), Math.max(hi[i % 3]!, v)];
    far = Math.max(far, Math.abs(v));
  });
  const plain: FaceFluxJob = { surf: null, loopEdges: [], loopOrient: [], inFace: new Map(), reversed: false, sameSense: true, edgeParams: new Map() };
  const n = triStart.length - 1;
  const job: ItemPropsJob = { P: m.positions, I: m.indices, faceTri: triStart, vStart: new Uint32Array(n), faces: new Array<FaceFluxJob>(n).fill(plain), flips: null, c: center([lo, hi]), diag: dist(lo, hi), chord: 0 };
  const xf = identity();
  xf[0] = xf[5] = xf[10] = mm;
  [xf[12], xf[13], xf[14]] = scale((m.origin as V3 | undefined) ?? [0, 0, 0], mm);
  return skinShape(job, xf, mm, far * mm, !!m.closed);
}

/** 장면의 부품 자리들. 같은 형상은 한 번만 셈한다 */
function readUnits({ scene, jobs }: Side, shapes: Shape[], step: () => void, tree: Tree): Unit[] {
  const meta = scene.meta as unknown as StepMeta;
  const mm = unitMm(scene.units);
  const meshes = new Map(scene.meshes.map((m, i) => [m.id, { m, table: meta.meshFaceTable?.[i] ?? -1 }]));
  const origins = new Map([...meshes.values()].map((x) => [x.table, x.m.origin]));
  const lines = new Map([...(scene.lines ?? []), ...(scene.points ?? [])].map((l) => [l.id, l]));
  const boxes = new Map<object, [V3, V3]>();
  const boxAt = (p: ArrayLike<number>, o: readonly number[] | undefined, M: M4, out: [V3, V3]): void => {
    let b = boxes.get(p);
    if (!b) {
      b = emptyBox();
      for (let i = 0; i + 2 < p.length; i += 3) grow(b, [p[i]!, p[i + 1]!, p[i + 2]!]);
      boxes.set(p, b);
    }
    for (let c = 0; c < 8; c++) grow(out, transformPoint(M, [0, 1, 2].map((k) => (b![(c >> k) & 1]![k]! + (o?.[k] ?? 0)) * mm) as V3));
  };
  const base = new Map<number, Shape | null>();
  const kinds = new Map<string, number>();
  /** 삼각형으로만 적은 형상인지 */
  const meshed = (table: number): boolean => {
    const t = jobs.has(table) ? undefined : meta.faceTables?.[table];
    return !!t && t.kinds.every((k) => FACE_KINDS[k] === 'triangulated');
  };
  const shapeOf = (table: number, s: number, flip: boolean, m: Mesh3d): number => {
    const key = `${table}/${s.toPrecision(10)}/${flip}`;
    let n = kinds.get(key);
    if (n === undefined) {
      const src = jobs.get(table);
      let b = base.get(table);
      if (b === undefined) {
        base.set(table, (b = src ? bodyShape(src.job, meta.faceTables![table]!, origins.get(table) ?? [0, 0, 0], src.k * mm, mm) : meshShape(m, meta.faceTables![table]!.triStart, mm)));
        if (src) step();
      }
      n = -1;
      if (b) {
        const M = identity();
        [M[0], M[5], M[10]] = [flip ? -s : s, s, s];
        n = shapes.push(s === 1 && !flip ? b : movedShape(b, M, s)) - 1;
      }
      kinds.set(key, n);
    }
    return n;
  };
  const joined = new Map<string, number>();
  const units: Unit[] = [];
  // 파일이 이름을 적지 않은 제품은 장면이 개체 번호나 파일 머리 이름을, Open CASCADE로 쓴 파일은 번역기 이름과 차례 번호를 대신 붙인다 — 판마다 달라지는 값이라 이름으로 치지 않는다
  const auto = /^Open CASCADE STEP translator [\d.]+ [\d.]+$/;
  const head = (meta.header?.name.split(/[\\/]/).pop() ?? '').replace(/\.(stp|step|p21)$/i, '');
  const nameOf = (n: StepProductNode): string => (n.name === `#${n.def}` || auto.test(n.name) || (!n.productId && n.name === head) ? '' : n.name);
  const lone = meta.products?.length === 1;
  const visit = (node: StepProductNode, path: string[], names: string[]): void => {
    tree.names.set(path.join('/'), node.name);
    if (!node.meshIds.length && !node.lineIds?.length) tree.nodes.push({ key: names.slice(+lone).join('\n'), path: path.join('/'), name: node.name, def: node.def ?? 0, pid: auto.test(node.productId) ? '' : node.productId, ...(node.props ? { props: node.props } : {}) });
    if (node.hidden && !meta.hiddenShown) tree.hidden.add(node.name);
    if (node.meshIds.length || node.lineIds?.length) {
      const all = emptyBox();
      const bodies = node.meshIds.flatMap((id): Body[] => {
        const x = meshes.get(id);
        if (!x) return [];
        const M = scaleTranslation(x.m.matrix ? Float64Array.from(x.m.matrix) : identity(), mm);
        const box = emptyBox();
        boxAt(x.m.positions, x.m.origin, M, box);
        grow(all, box[0]);
        grow(all, box[1]);
        const r = rigid(M);
        const known = x.table >= 0 && (jobs.has(x.table) || meshed(x.table));
        const shape = r && known ? shapeOf(x.table, r.s, r.flip, x.m) : -1;
        const why: Why = known ? 'calc' : 'open';
        return [{ mesh: x.m, table: x.table, shape, pose: r?.pose ?? M, box, ...(shape < 0 ? { why } : {}) }];
      });
      for (const id of node.lineIds ?? []) {
        const l = lines.get(id);
        if (l) boxAt(l.positions as ArrayLike<number>, l.origin, identity(), all);
      }
      const frame = scaleTranslation(node.matrix ? Float64Array.from(node.matrix) : identity(), mm);
      const u = unitOf(nameOf(node), auto.test(node.productId) ? '' : node.productId, path, bodies, frame, all, shapes, joined);
      u.def = node.def ?? 0;
      if (node.props) u.props = node.props;
      if (!bodies.length) u.why = 'lines';
      u.ids = [...node.meshIds, ...(node.lineIds ?? [])];
      units.push(u);
    }
    node.children.forEach((c, i) => visit(c, [...path, `${i}`], [...names, c.name]));
  };
  (meta.products ?? []).forEach((p, i) => visit(p, [`${i}`], [p.name]));
  return units;
}

/** 바디들을 부품 하나로: 하나면 그 입체, 여럿이면 부품 좌표에 모은 모양 */
function unitOf(name: string, pid: string, path: string[], bodies: Body[], frame: M4, box: [V3, V3], shapes: Shape[], joined: Map<string, number>): Unit {
  const known = bodies.filter((b) => b.shape >= 0);
  const lost = bodies.length - known.length;
  let shape = -1;
  let pose = frame;
  if (bodies.length === 1 && known.length) [shape, pose] = [known[0]!.shape, known[0]!.pose];
  else if (known.length) {
    pose = rigid(frame)?.s === 1 && !rigid(frame)!.flip ? frame : identity();
    const inv = invert(pose)!;
    const rel = known.map((b) => mul(inv, b.pose));
    const key = `${lost}|${known.map((b, i) => `${b.shape}:${Array.from(rel[i]!, (v) => v.toFixed(7)).join()}`).join('|')}`;
    let n = joined.get(key);
    if (n === undefined) joined.set(key, (n = shapes.push(joinShapes(known.map((b, i) => movedShape(shapes[b.shape]!, rel[i]!)), lost)) - 1));
    shape = n;
  }
  const why = bodies.find((b) => b.why)?.why;
  return { name, pid, def: 0, path, ids: bodies.map((b) => b.mesh.id), bodies, shape, pose, frame, bare: isIdentity(frame, 1e-9), box, ...(why ? { why } : {}), cls: -1, W: pose, C: center(box), at: -1 };
}

/** 한 파일에 든 부품 종류 하나(617차 — 전에 만든 부품 찾기). 바디가 여럿인 부품은 바디마다도 하나씩(body) */
export interface PartKind {
  name: string;
  pid: string;
  /** 놓인 자리마다의 그물 · 선 id와 놓은 행렬(모양 좌표 → 세계 mm) */
  places: { ids: string[]; pose: M4 }[];
  body?: true;
  /** 처음 놓인 것. 닫힌 입체가 아니어서 모양을 셈할 수 없으면 null이고 why가 까닭 */
  part: PartAt | null;
  why?: Why;
  half: Half;
}
export function partKinds(at: Side, onStep: () => void = () => {}): PartKind[] {
  const { scene, jobs } = at;
  const meta = scene.meta as unknown as StepMeta;
  const mm = unitMm(scene.units);
  const shapes: Shape[] = [];
  const units = readUnits(at, shapes, onStep, { names: new Map(), hidden: new Set(), nodes: [] });
  const out = new Map<string, PartKind>();
  const put = (u: Unit, body: boolean): void => {
    const key = `${u.shape < 0 ? `${u.def}/${u.bodies.map((b) => b.table).join()}` : u.shape}|${u.name}|${body}`;
    const had = out.get(key);
    if (had) {
      had.places.push({ ids: u.ids, pose: u.pose });
      return;
    }
    const known = u.bodies.filter((b) => b.shape >= 0);
    const part = u.shape < 0 ? null : { shape: shapes[u.shape]!, solids: known.map((b): Solid => ({ mesh: b.mesh, faces: meta.faceTables![b.table]!, edges: meta.edgeTables?.[b.table], k: jobs.get(b.table)?.k ?? 1 })), mm, ids: known.map((b) => b.mesh.id), pose: u.pose, rep: identity() };
    out.set(key, { name: u.name, pid: u.pid, places: [{ ids: u.ids, pose: u.pose }], ...(body ? { body: true as const } : {}), part, ...(u.why ? { why: u.why } : {}), half: { def: u.def, name: u.name, pid: u.pid, props: u.props, bodies: u.bodies } });
  };
  for (const u of units) {
    put(u, false);
    if (u.bodies.length < 2) continue;
    for (const x of split(u, shapes)) put(Object.assign(x, { def: u.def, pid: u.pid, ...(u.props ? { props: u.props } : {}) }), true);
  }
  return [...out.values()];
}

/** 부품을 바디마다 나눈다 */
const split = (u: Unit, shapes: Shape[]): Unit[] =>
  u.bodies.map((b, i) => unitOf(b.mesh.name?.startsWith(`${u.name} / `) ? b.mesh.name : u.name, '', [...u.path, `#${i}`], [b], identity(), b.box, shapes, new Map()));

/** 모두 견주어도 되는 짝 수 */
const FULL = 4096;

class Matcher {
  /** 모양 번호 → 묶음 번호와 모양 → 묶음 본 */
  private readonly of: { cls: number; inv: M4 }[] = [];
  private readonly reps: Shape[] = [];
  /** 다른지 같은지 모르는 묶음 짝(앞 번호/뒤 번호) → 뒤의 본을 앞의 본에 겹쳐 본 자리와, 삼각형 겉이면 벌어진 거리 */
  private readonly unsure = new Map<string, Pose>();
  private readonly seen = new Map<string, Vague | null>();
  private readonly turns = new Map<number, Pose[]>();
  private readonly mirrors = new Map<string, boolean>();
  /** 같은 자리로 치는 거리 */
  private readonly eps: number;
  private readonly cell: number;

  constructor(private readonly shapes: Shape[], A: readonly Unit[], B: readonly Unit[], private readonly trees: [Tree, Tree]) {
    const box = emptyBox();
    for (const u of [...A, ...B]) if (Number.isFinite(u.box[0][0])) (grow(box, u.box[0]), grow(box, u.box[1]));
    const size = Number.isFinite(box[0][0]) ? Math.max(dist(...box), ...box[0].map(Math.abs), ...box[1].map(Math.abs)) : 1;
    this.eps = Math.max(SAME_MM, size * 1e-7) * 2;
    this.cell = this.eps * 40;
    this.units = [A, B];
  }
  private readonly units: [readonly Unit[], readonly Unit[]];

  /** 모양마다 같은 것끼리 묶음 번호를 준다: 부피가 가까운 본하고만 견준다(삼각형으로만 적은 것이 든 짝은 겉넓이가 가까운 본) */
  classify(onStep: (f: number) => void): void {
    const [near, faces, bare] = [new Near<number>([1e-3], 64), new Near<number>([1e-3], 64), new Near<number>([1e-3], 64)];
    const mixed = this.shapes.some((s) => s.skin);
    this.shapes.forEach((s, i) => {
      const v = Math.log(s.V);
      const e = (8 * (s.tol * s.area + s.bound)) / s.V + 1e-9;
      const pure = (x: Shape): boolean => x.skin?.length === x.bodies.length;
      // 겉넓이: 삼각형뿐이면 V가 그것이다. 둥근 면은 삼각형으로 나누면 줄어든다
      const w = Math.log(pure(s) ? s.V : s.area);
      let cls = -1;
      let inv = identity();
      const vague: [number, Pose][] = [];
      const like = [...(pure(s) ? [] : near.find([v], [e])), ...(mixed ? (pure(s) ? faces : bare).find([w], [pure(s) ? e + 0.02 : 0.03]) : [])];
      for (const c of new Set(like)) {
        const rep = this.reps[c]!;
        const p = findPose(s, rep);
        if (p.fit === SAME) {
          [cls, inv] = [c, invert(p.T)!];
          // 껍질로만 적은 본이면 부피와 그 중심은 닫힌 입체로 적은 쪽의 것
          if (rep.skin && s.mid && !rep.mid) Object.assign(rep, { vol: s.vol, mid: transformPoint(p.T, s.mid) });
          break;
        }
        if (p.fit === UNSURE) vague.push([c, p]);
      }
      if (cls < 0) {
        cls = this.reps.push(s) - 1;
        if (!pure(s)) near.add([v], cls);
        faces.add([w], cls);
        if (pure(s)) bare.add([w], cls);
        for (const [c, p] of vague) this.unsure.set(`${c}/${cls}`, p);
      }
      this.of.push({ cls, inv });
      onStep(0.9 + (0.08 * i) / this.shapes.length);
    });
    for (const u of [...this.units[0], ...this.units[1]]) this.place(u);
  }
  place(u: Unit): void {
    if (u.shape < 0) return;
    const { cls, inv } = this.of[u.shape]!;
    u.cls = cls;
    u.W = mul(u.pose, inv);
    u.C = transformPoint(u.W, this.reps[cls]!.mid ?? this.reps[cls]!.C);
  }
  /** 삼각형으로 적은 것이 든 짝을 놓인 자리에서 겹쳐 보아, 둥근 면을 다르게 나눴을 뿐일 수 있으면 그 까닭 */
  private vague(a: Unit, b: Unit): Vague | undefined {
    const [x, y] = [this.shapes[a.shape], this.shapes[b.shape]];
    if (!x || !y || (!x.skin && !y.skin)) return undefined;
    const back = invert(b.pose)!;
    const places = [mul(back, a.pose), mul(mul(back, mul(b.frame, invert(a.frame) ?? identity())), a.pose)];
    const why = !x.skin === !y.skin ? 'facets' : 'mixed';
    const p = this.unsure.get(`${Math.min(a.cls, b.cls)}/${Math.max(a.cls, b.cls)}`);
    // 모양을 나누며 본끼리 겹쳐 본 자리(자리를 좌표에 바로 적은 파일은 놓은 행렬로는 겹치지 않는다)
    const apart: Vague | null = p?.gap ? { why, gap: p.gap, T: mul(this.of[b.shape]!.inv, mul(a.cls > b.cls ? p.T : invert(p.T)!, invert(this.of[a.shape]!.inv)!)) } : null;
    const keyOf = (T: M4): string => `${a.shape}/${b.shape}/${Array.from(T, (v) => Math.round(v * 1e6) + 0).join()}`;
    if (apart) this.seen.set(keyOf(apart.T!), apart);
    for (const T of places) {
      const key = keyOf(T);
      let r = this.seen.get(key);
      if (r === undefined) {
        const doubt: Doubt = { gap: 0 };
        r = fits(x, y, T, 1, doubt) === UNSURE ? { why, gap: doubt.gap, T } : null;
        this.seen.set(key, r);
      }
      if (r) return r;
    }
    if (apart || !p) return apart ?? undefined;
    const poses = skinPoses(x, y, places[0]!);
    for (const T of poses) {
      const doubt: Doubt = { gap: 0 };
      if (fits(x, y, T, 2, doubt) === UNSURE) return { why, gap: doubt.gap, T };
    }
    // 겹쳐서 달라진 자리가 보이는 짝은 모양이 바뀐 것이다
    return diffSkins(skinOf(x)!, skinOf(y)!, [...places, ...poses]).why ? { why } : undefined;
  }
  /** 겹쳐 본 자리(앞 모양 → 지금 모양)가 말하는 옮김 */
  private trip(a: Unit, b: Unit, T: M4): Motion {
    const D = mul(mul(b.pose, T), invert(a.pose)!);
    const [d, angle] = [dist(transformPoint(D, a.C), a.C), angleOf(D)];
    return { D, dist: d > this.eps ? d : 0, angle: angle * (Math.PI / 180) * this.reps[a.cls]!.R > this.eps ? angle : 0 };
  }
  /** 앞 판의 부품을 전체 옮김만큼 옮긴다 */
  carry(u: Unit, G: M4): void {
    u.pose = mul(G, u.pose);
    u.frame = mul(G, u.frame);
    u.W = mul(G, u.W);
    u.C = transformPoint(G, u.C);
    const box = emptyBox();
    for (let k = 0; k < 8; k++) grow(box, transformPoint(G, [0, 1, 2].map((j) => u.box[(k >> j) & 1]![j]!) as V3));
    u.box = box;
  }

  private near(l: readonly Unit[]): Near<Unit> {
    const n = new Near<Unit>([1, this.cell, this.cell, this.cell]);
    for (const u of l) if (u.cls >= 0) n.add([u.cls, ...u.C], u);
    return n;
  }
  private around(n: Near<Unit>, cls: number, p: V3): Unit[] {
    return n.find([cls, ...p], [0, this.eps, this.eps, this.eps]).filter((u) => dist(u.C, p) <= this.eps);
  }
  /** 묶음의 본이 D로 옮겨도 제자리인지 */
  private still(cls: number, D: M4): boolean {
    const s = this.reps[cls]!;
    if (dist(transformPoint(D, s.C), s.C) > this.eps) return false;
    const turn = Math.hypot(D[0]! - 1, D[1]!, D[2]!, D[4]!, D[5]! - 1, D[6]!, D[8]!, D[9]!, D[10]! - 1);
    return turn * s.R <= this.eps || fits(s, s, D, 2) === SAME;
  }
  /** a를 D로 옮기면 b 자리인지(같은 묶음) */
  private lands(a: Unit, b: Unit, D: M4 | null): boolean {
    return this.still(a.cls, mul(invert(b.W)!, D ? mul(D, a.W) : a.W));
  }

  /** 묶음의 본을 제 모양에 겹치는 돌림들(대칭) */
  private turnsOf(cls: number): Pose[] {
    let l = this.turns.get(cls);
    if (!l) {
      l = [];
      findPose(this.reps[cls]!, this.reps[cls]!, (p) => l!.push(p));
      if (!l.length) l.push({ fit: SAME, T: identity() });
      this.turns.set(cls, l);
    }
    return l;
  }
  /** a를 b에 겹치는 다른 자리들(대칭인 부품) — 모양 좌표끼리 */
  turned(a: Unit, b: Unit): M4[] {
    const back = mul(invert(a.W)!, a.pose);
    const to = mul(invert(b.pose)!, b.W);
    return this.turnsOf(a.cls).flatMap((t) => (t.round || t.axis ? [] : [mul(mul(to, t.T), back)]));
  }
  /** 면마다 견줄 수 없는 짝: 셈하지 못한 바디가 있거나 거울상 */
  odd(a: Unit, b: Unit): boolean {
    return !!this.reps[a.cls]!.lost || !!this.reps[b.cls]!.lost || this.mirrored(a, b);
  }
  /** a에서 b로 간 옮김: 대칭인 부품은 돌린 각이 가장 작은 것 */
  private motion(a: Unit, b: Unit): Motion {
    const far = dist(a.C, b.C);
    const about = (R: M4): Motion => {
      const D = R.slice();
      [D[12], D[13], D[14]] = [0, 0, 0];
      [D[12], D[13], D[14]] = sub(b.C, transformPoint(D, a.C));
      const angle = angleOf(D);
      return { D, dist: far <= this.eps ? 0 : far, angle: angle * (Math.PI / 180) * this.reps[a.cls]!.R <= this.eps ? 0 : angle };
    };
    const back = invert(a.W)!;
    let best = about(mul(b.W, back));
    if (!best.angle) return best;
    for (const t of this.turnsOf(a.cls)) {
      let m: Motion;
      if (t.round) m = about(identity());
      else if (t.axis) {
        // 축만 옮기는 가장 작은 돌림(축이 거꾸로 맞는 대칭이면 그쪽도 후보로 온다)
        const [p, q] = [transformDir(a.W, transformDir(invert(t.T)!, t.axis)), transformDir(b.W, t.axis)];
        m = about(arc(p, q));
      } else m = about(mul(mul(b.W, t.T), back));
      if (m.angle < best.angle - 1e-6) best = m;
    }
    return best;
  }

  /**
   * As가 통째로 옮겨진 가장 흔한 옮김과 그대로 받치는 수. 드문 모양의 짝에서 후보를 얻고 고르게 뽑은 부품으로 센다
   * (후보 48 · 뽑은 것 300까지라 부품 수에 비례)
   */
  private vote(As: readonly Unit[], Bs: readonly Unit[]): { D: M4; n: number; of: number } | null {
    const [ma, mb] = [new Map<number, Unit[]>(), new Map<number, Unit[]>()];
    for (const u of As) if (u.cls >= 0) push(ma, u.cls, u);
    for (const u of Bs) if (u.cls >= 0) push(mb, u.cls, u);
    const both = [...ma].flatMap(([c, l]) => (mb.has(c) ? [{ a: l, b: mb.get(c)! }] : [])).sort((x, y) => x.a.length * x.b.length - y.a.length * y.b.length);
    if (!both.length) return null;
    const pool = both.flatMap((x) => x.a);
    const probe = pool.filter((_, i) => i % Math.ceil(pool.length / 300) === 0);
    // 뺀 부품은 어떤 옮김으로도 짝이 없다
    const most = (probe.length / pool.length) * both.reduce((s, x) => s + Math.min(x.a.length, x.b.length), 0);
    const at = this.near(Bs);
    const tried: M4[] = [identity()];
    const same = (D: M4): boolean => tried.some((t) => D.every((v, i) => Math.abs(v - t[i]!) <= (i > 11 ? this.eps : 1e-7)));
    const mean = (l: readonly Unit[]): V3 => scale(l.reduce((s, u) => addScaled(s, u.C, 1), [0, 0, 0] as V3), 1 / l.length);
    let best: { D: M4; n: number; of: number; rest: number } | null = null;
    // 받치는 수가 같으면(줄지어 놓인 부품은 한 칸 밀어도 모두 겹친다) 드문 부품이 제 짝에서 덜 떨어지는 옮김
    const rare = both.slice(0, 16).filter((x) => x.b.length <= 8);
    const restOf = (D: M4): number => rare.reduce((s, x) => s + x.a.slice(0, 4).reduce((q, a) => q + x.b.reduce((m, b) => Math.min(m, dist(transformPoint(D, a.C), b.C)), Infinity), 0), 0);
    const test = (D: M4): void => {
      if (tried.length > 48 || same(D)) return;
      tried.push(D);
      let n = 0;
      for (const a of probe) if (this.around(at, a.cls, transformPoint(D, a.C)).some((b) => this.lands(a, b, D))) n++;
      if (!n || n < (best?.n ?? 0)) return;
      const rest = restOf(D);
      if (n > (best?.n ?? 0) || rest < best!.rest - this.eps) best = { D, n, of: most, rest };
    };
    for (const { a, b } of both.slice(0, 16)) {
      if (a.length === b.length && a.length > 1) {
        const D = identity();
        [D[12], D[13], D[14]] = sub(mean(b), mean(a));
        test(D);
      }
      for (const u of a.slice(0, 4))
        for (const v of b.slice(0, 8)) {
          test(mul(v.W, invert(u.W)!));
          test(this.motion(u, v).D);
        }
    }
    return best;
  }

  /** 파일 전체가 함께 옮겨졌는지: 제자리에 남은 부품이 하나도 없고 절반 넘게 같은 옮김이거나, 모두가 같은 옮김이고 그 옮김으로 우연히 제자리인 것이 절반이 안 될 때만 */
  wholeShift(A: readonly Unit[], B: readonly Unit[]): Motion | null {
    const at = this.near(B);
    if (A.filter((a) => a.cls >= 0).length < 2) return null;
    const stay = (a: Unit): boolean => a.cls >= 0 && this.around(at, a.cls, a.C).some((b) => this.lands(a, b, null));
    const cls = new Set(B.map((b) => b.cls));
    const pool = A.filter((a) => a.cls >= 0 && cls.has(a.cls));
    const inPool = new Set(pool);
    // 모양이 바뀌었거나 견줄 수 없는 부품도, 이름과 놓은 자리(없으면 상자)가 그대로면 제자리에 남은 것이다
    const named = new Map<string, Unit[]>();
    for (const b of B) push(named, b.name, b);
    const rest = A.filter((a) => !inPool.has(a) && (named.get(a.name) ?? []).slice(0, 4).some((b) => (a.bare || b.bare ? [0, 1].every((k) => dist(a.box[k]!, b.box[k]!) <= this.eps) : this.placed(a, b))));
    const still = pool.filter(stay).length + rest.length;
    const v = this.vote(A, B);
    if (!v || v.n < 2 || v.n * 2 <= v.of || (still && (v.n < v.of || still * 2 >= pool.length))) return null;
    const c = A.reduce((s, u) => (u.cls < 0 ? s : addScaled(s, u.C, 1)), [0, 0, 0] as V3);
    const mid = scale(c, 1 / A.filter((u) => u.cls >= 0).length);
    return { D: v.D, dist: dist(transformPoint(v.D, mid), mid), angle: angleOf(v.D) < 1e-6 ? 0 : angleOf(v.D) };
  }

  /**
   * 두 자리가 겹친 정도 [비슷한 것끼리의 몫, 닿은 몫](0~1). 모양을 아는 것은 무게중심 사이 거리와 크기로 — 상자는 놓은 각에 따라 부푼다.
   * 그 밖은 상자로: 겹친 몫 / 합친 것, 겹친 몫 / 작은 것
   */
  private overlap(a: Unit, b: Unit): [number, number] {
    if (a.cls >= 0 && b.cls >= 0) {
      const [x, y] = [this.reps[a.cls]!, this.reps[b.cls]!];
      const d = dist(a.C, b.C);
      const [v, w] = !x.skin === !y.skin ? [x.V, y.V] : [1, 1];
      return [Math.max(0, 1 - d / Math.max(x.R, y.R)) * (Math.min(x.R, y.R) / Math.max(x.R, y.R)) * Math.cbrt(Math.min(v, w) / Math.max(v, w)), Math.max(0, 1 - d / (x.R + y.R))];
    }
    let [i, va, vb] = [1, 1, 1];
    const thick = 1e-3 * Math.max(dist(...a.box), dist(...b.box)) + SAME_MM;
    for (let k = 0; k < 3; k++) {
      const [wa, wb] = [a.box[1][k]! - a.box[0][k]! + thick, b.box[1][k]! - b.box[0][k]! + thick];
      i *= Math.max(0, Math.min(a.box[1][k]!, b.box[1][k]!) - Math.max(a.box[0][k]!, b.box[0][k]!) + thick);
      va *= wa;
      vb *= wb;
    }
    return [i / (va + vb - i), i / Math.min(va, vb)];
  }

  /** 두 부품을 놓은 행렬이 같다 */
  private placed(a: Unit, b: Unit): boolean {
    return !a.bare && a.frame.every((v, i) => Math.abs(v - b.frame[i]!) <= (i > 11 ? this.eps : 1e-7));
  }

  /** 짝짓기 */
  match(A: readonly Unit[], B: readonly Unit[]): Pair[] {
    const pairs: Pair[] = [];
    const used = new Set<Unit>();
    const pair = (a: Unit, b: Unit, kind: Pair['kind'], motion?: Motion, doubt?: Vague): void => {
      used.add(a);
      used.add(b);
      // 바디 몇 개를 셈하지 못한 부품은 셈한 것이 같아도 같다고 하지 않는다
      const lost = kind !== 'changed' && a.cls >= 0 && this.reps[a.cls]!.lost > 0;
      pairs.push({ a, b, kind: lost ? 'unknown' : kind, ...(motion && (motion.dist || motion.angle) && !lost ? { motion } : {}), ...(doubt ? { doubt } : {}) });
    };
    const free = <T extends Unit>(l: readonly T[]): T[] => l.filter((u) => !used.has(u));

    // 1 · 2. 모양과 자리가 같은 것 — 이름이 같은 것 먼저
    const at = this.near(A);
    for (const named of [true, false])
      for (const b of B) {
        if (b.cls < 0 || used.has(b)) continue;
        const a = this.around(at, b.cls, b.C).find((x) => !used.has(x) && (!named || x.name === b.name) && this.lands(x, b, null));
        if (a) pair(a, b, 'same');
      }

    // 이름이 부품 하나를 가리키는지: 두 파일 모두에서 여러 모양에 붙은 이름은 짝의 근거가 되지 않는다
    const kinds = [A, B].map((l) => {
      const m = new Map<string, Set<number>>();
      for (const u of l) for (const k of [`n${u.name}`, `p${u.pid}`]) (m.get(k) ?? m.set(k, new Set()).get(k)!).add(u.cls);
      return m;
    });
    const clear = (k: string): boolean => k.length > 1 && kinds.some((m) => (m.get(k)?.size ?? 0) <= 1);
    const byName = (key: (u: Unit) => string, only: (k: string) => boolean, make: (As: Unit[], Bs: Unit[]) => void): void => {
      const [ma, mb] = [new Map<string, Unit[]>(), new Map<string, Unit[]>()];
      for (const u of free(A)) push(ma, key(u), u);
      for (const u of free(B)) push(mb, key(u), u);
      for (const [k, l] of ma) if (mb.has(k) && only(k)) make(l, mb.get(k)!);
    };
    const changed = (a: Unit, b: Unit): void => {
      const doubt = this.vague(a, b);
      const skins = [a, b].some((u) => this.shapes[u.shape]?.skin);
      const unsure = !!doubt || a.cls < 0 || b.cls < 0 || (!skins && this.unsure.has(`${Math.min(a.cls, b.cls)}/${Math.max(a.cls, b.cls)}`));
      // 놓은 행렬이 다르고 그만큼 옮기면 상자가 더 잘 맞으면 옮긴 것이다. 한쪽만 자리를 좌표에 바로 적은 파일은 행렬이 달라도 제자리라, 상자가 떨어졌을 때만
      const D = mul(b.frame, invert(a.frame) ?? identity());
      const known = a.cls >= 0 && b.cls >= 0;
      const [p, q] = known ? [a.C, b.C] : [center(a.box), center(b.box)];
      const [to, turn] = [transformPoint(D, p), angleOf(D)];
      const d = dist(to, p);
      const stirs = d > this.eps || turn * (Math.PI / 180) * dist(...a.box) > this.eps;
      const sure = a.bare || b.bare ? !(a.bare && b.bare) && dist(to, q) < dist(p, q) / 2 : dist(to, q) <= dist(p, q) + this.eps;
      const there = stirs && sure ? { D, dist: d > this.eps ? d : 0, angle: turn < 1e-4 ? 0 : turn } : this.overlap(a, b)[1] > 0 ? undefined : { D: identity(), dist: dist(p, q), angle: 0 };
      pair(a, b, unsure ? 'unknown' : 'changed', doubt?.T ? this.trip(a, b, doubt.T) : unsure ? undefined : there, doubt);
    };
    /** 남은 것끼리 점수가 큰 짝부터. 다 견주기에 많으면 가운데가 가까운 것만 */
    const best = (As: Unit[], Bs: Unit[], score: (a: Unit, b: Unit) => number, make: (a: Unit, b: Unit) => void): void => {
      const list: [number, Unit, Unit][] = [];
      const add = (a: Unit, b: Unit): void => {
        const s = score(a, b);
        if (s > 0) list.push([s, a, b]);
      };
      if (As.length * Bs.length <= FULL) for (const a of As) for (const b of Bs) add(a, b);
      else {
        const size = As.map((u) => dist(...u.box)).sort((x, y) => x - y)[As.length >> 1]! / 2 + this.cell;
        const n = new Near<Unit>([size, size, size]);
        for (const a of As) n.add(center(a.box), a);
        for (const b of Bs) for (const a of n.find(center(b.box), [size / 4, size / 4, size / 4]).slice(0, 64)) add(a, b);
      }
      list.sort((x, y) => y[0] - x[0]);
      for (const [, a, b] of list) if (!used.has(a) && !used.has(b)) make(a, b);
    };
    const inPlace = (a: Unit, b: Unit): number => {
      const [io, small] = this.overlap(a, b);
      return a.cls === b.cls && a.cls >= 0 ? 0 : this.placed(a, b) ? 2 + io : small >= 0.5 ? io : 0;
    };

    // 3. 이름과 자리가 같은데 모양이 다른 것
    byName((u) => `n${u.name}`, clear, (l, m) => best(l, m, inPlace, changed));
    // 4. 모양이 같은 것: 함께 옮겨진 무리부터(그 옮김으로 되풀이된 부품의 짝까지 정한다), 그다음 가까운 것부터
    const moved = (a: Unit, b: Unit, D?: M4): void => {
      const angle = D ? angleOf(D) : 0;
      pair(a, b, 'moved', D ? { D, dist: dist(a.C, b.C), angle: angle < 1e-6 ? 0 : angle } : this.motion(a, b));
    };
    for (let round = 0; round < 16; round++) {
      const [l, m] = [free(A), free(B)];
      const v = this.vote(l, m);
      if (!v || v.n < 2) break;
      const n = this.near(m);
      let any = false;
      for (const a of l) {
        if (a.cls < 0) continue;
        const there = this.around(n, a.cls, transformPoint(v.D, a.C)).filter((b) => !used.has(b) && this.lands(a, b, v.D));
        const b = there.find((x) => x.name === a.name) ?? there[0];
        if (!b) continue;
        moved(a, b, v.D);
        any = true;
      }
      if (!any) break;
    }
    const byShape = (key: (u: Unit) => string, one: boolean): void =>
      byName(key, () => true, (l, m) => {
        if (l[0]!.cls < 0 || (one && (l.length > 1 || m.length > 1))) return;
        if (l.length * m.length <= FULL) best(l, m, (a, b) => 1 / (1 + dist(a.C, b.C)), (a, b) => moved(a, b));
        else {
          // 너무 많으면 자리 차례로
          const sort = (x: Unit, y: Unit): number => x.C[0] - y.C[0] || x.C[1] - y.C[1] || x.C[2] - y.C[2];
          l.sort(sort);
          m.sort(sort);
          for (let i = 0; i < Math.min(l.length, m.length); i++) moved(l[i]!, m[i]!);
        }
      });
    byShape((u) => `${u.cls}n${u.name}`, false);
    byShape((u) => `${u.cls}p${u.pid}`, true);
    byShape((u) => `${u.cls}`, true);
    // 5. 이름(다음은 제품 번호)이 같고 모양 · 자리가 다른 것. 여러 모양에 쓰인 이름은 자리가 많이 겹칠 때만
    const inOrder = (l: Unit[], m: Unit[]): void => best(l, m, (a, b) => 1 / (1 + dist(center(a.box), center(b.box))), changed);
    byName((u) => `n${u.name}`, clear, inOrder);
    byName((u) => `p${u.pid}`, clear, inOrder);
    byName((u) => `n${u.name}`, () => true, (l, m) => best(l, m, (a, b) => (this.overlap(a, b)[0] >= 0.5 ? this.overlap(a, b)[0] : 0), changed));
    // 견줄 수 없는 것끼리는 이름만 같아도 「견주지 못함」 — 빠지고 더해졌다고 할 근거가 없다
    byName((u) => `n${u.name}/${u.why}/${u.cls < 0}`, (k) => k.endsWith('true'), inOrder);
    // 6. 이름까지 바뀌었어도, 같은 자리에서 겹쳐 본 삼각형 겉이 둥근 면을 다르게 나눈 만큼만 벌어진 것(다른 프로그램으로 다시 내보낸 파일)
    best(free(A), free(B), (a, b) => {
      const [near] = this.overlap(a, b);
      return near >= 0.9 && this.vague(a, b)?.T ? near : 0;
    }, changed);
    return pairs;
  }

  private mirrored(a: Unit, b: Unit): boolean {
    const key = `${a.cls}/${b.cls}`;
    let m = this.mirrors.get(key);
    if (m === undefined) this.mirrors.set(key, (m = isMirror(this.reps[a.cls]!, this.reps[b.cls]!)));
    return m;
  }

  /** 짝과 남은 것 → 줄. 같은 것끼리 한 줄로, 하위 조립째 옮기거나 더하거나 뺀 것은 그 조립 한 줄로 */
  rows(pairs: readonly Pair[], A: readonly Unit[], B: readonly Unit[], opened: ReadonlySet<Unit>, lone: ReadonlySet<Unit>, extra: readonly { row: CompareRow; at: number }[]): { rows: CompareRow[]; same: number; changed: Map<CompareRow, Pair[]>; first: CompareResult['first'] } {
    const rows = new Map<string, CompareRow>();
    // 줄 차례: 그 줄에 든 자리 가운데 제품 나무에서 처음 것(빠진 것은 앞 판의 나무)
    const turn = new Map<Unit, number>();
    for (const l of [A, B]) l.forEach((u, i) => turn.set(u, i));
    const rank = new Map<CompareRow, number>();
    const changed = new Map<CompareRow, Pair[]>();
    const first: CompareResult['first'] = new Map();
    /** 줄 → 처음 담은 하위 조립의 길 */
    const trunk = new Map<CompareRow, string>();
    let same = 0;
    const put = (key: string, row: Omit<CompareRow, 'count' | 'box' | 'ids' | 'old'>, a: Unit | null, b: Unit | null, n = 1, up?: string): CompareRow => {
      let r = rows.get(key);
      const u0 = (b ?? a)!;
      if (r) r.spec?.forEach((l, i) => l.now.push(...row.spec![i]!.now));
      else {
        rows.set(key, (r = { ...row, count: 0, ids: [], old: [], box: emptyBox() }));
        if (row.spec) r.spec = row.spec.map((l) => ({ ...l, now: [...l.now] }));
        if (u0.path[u0.path.length - 1]!.startsWith('#') && !row.parts) r.body = true;
        if ((!a || !b) && this.trees[b ? 0 : 1].hidden.has(u0.name)) r.hidden = true;
      }
      r.count += n;
      rank.set(r, Math.min(rank.get(r) ?? Infinity, turn.get(u0) ?? A.length + B.length));
      for (const id of b?.ids ?? []) r.ids.push(id);
      if (a) r.old.push(a.at);
      if (!first.has(r)) {
        first.set(r, { old: [...(a?.ids ?? [])], now: [...(b?.ids ?? [])] });
        if (up !== undefined) trunk.set(r, up);
      } else if (up !== undefined && trunk.get(r) === up) {
        const l = first.get(r)!;
        for (const id of a?.ids ?? []) l.old.push(id);
        for (const id of b?.ids ?? []) l.now.push(id);
      }
      for (const u of [a, b]) if (u && Number.isFinite(u.box[0][0])) (grow(r.box, u.box[0]), grow(r.box, u.box[1]));
      return r;
    };
    // 옮김 번호: 같은 돌림과, 부품 자리에서 같은 이동
    const motions: { D: M4; angle: number }[] = [];
    const turns = new Near<number>([1e-3, 1e-3, 1e-3, 1e-3, 1e-3, 1e-3]);
    const motionId = (m: Motion, c: V3): number => {
      const q = [m.D[0]!, m.D[1]!, m.D[4]!, m.D[5]!, m.D[9]!, m.D[10]!];
      const e = q.map(() => 1e-5);
      const hit = turns.find(q, e).find((i) => dist(transformPoint(motions[i]!.D, c), transformPoint(m.D, c)) <= this.eps * 2);
      if (hit !== undefined) return hit;
      turns.add(q, motions.length);
      return motions.push(m) - 1;
    };
    /** 줄 묶음 번호 → 나무 마디 아래가 모두 그 묶음인 가장 위 마디 */
    const roll = (all: readonly Unit[], tagged: ReadonlyMap<Unit, string>): Map<Unit, { path: string; n: number }> => {
      const count = new Map<string, number>();
      const hit = new Map<string, number>();
      const paths = (u: Unit): string[] => u.path.map((_, i) => u.path.slice(0, i + 1).join('/'));
      for (const u of all) {
        const tag = tagged.get(u);
        for (const p of paths(u)) {
          count.set(p, (count.get(p) ?? 0) + 1);
          if (tag !== undefined) hit.set(`${tag}@${p}`, (hit.get(`${tag}@${p}`) ?? 0) + 1);
        }
      }
      const out = new Map<Unit, { path: string; n: number }>();
      for (const [u, tag] of tagged) {
        const p = paths(u).find((x) => count.get(x)! > 1 && hit.get(`${tag}@${x}`) === count.get(x));
        if (p) out.set(u, { path: p, n: count.get(p)! });
      }
      return out;
    };
    const whole = new Map<Unit, string>();
    const idOf = new Map<Pair, number>();
    const matched = new Set<Unit>();
    for (const p of pairs) {
      matched.add(p.a);
      matched.add(p.b);
      if (p.motion) idOf.set(p, motionId(p.motion, p.a.C));
      if (p.kind === 'moved' && p.motion && p.a.name === p.b.name) whole.set(p.b, `m${idOf.get(p)}`);
    }
    const [goneA, newB] = [new Map<Unit, string>(), new Map<Unit, string>()];
    for (const u of A) if (!matched.has(u) && !opened.has(u)) goneA.set(u, 'x');
    for (const u of B) if (!matched.has(u) && !opened.has(u)) newB.set(u, 'x');
    const [upB, upA] = [roll(B, new Map([...whole, ...newB])), roll(A, goneA)];
    const seen = new Set<string>();
    const trips = new Map<CompareRow, V3>();
    // 같은 말을 할 짝끼리만 한 줄이다
    const specOf = (p: Pair): { sig: string; spec: { spec?: SpecLine[] } } =>
      p.spec?.length && !opened.has(p.b) ? { sig: p.spec.map(specKey).join('\n'), spec: { spec: p.spec } } : { sig: '', spec: {} };
    const group = (kind: RowKind, u: Unit, tag: string, up: { path: string; n: number } | undefined, move: Motion | undefined, a: Unit | null, b: Unit | null, key: string, spec: { spec?: SpecLine[] } = {}): void => {
      const move1 = move ? { move: { dist: move.dist, angle: move.angle } } : {};
      // 함께 돌아간 것은 자리마다 옮긴 거리가 다르다
      if (!up) return void put(`${kind}|${tag}|${key}|${move?.angle ? Math.round(move.dist / this.eps) : ''}`, { kind, name: u.name, ...move1, ...spec }, a, b);
      const name = this.trees[b ? 1 : 0].names.get(up.path) ?? u.name;
      const fresh = !seen.has(`${kind}|${tag}|${up.path}`);
      seen.add(`${kind}|${tag}|${up.path}`);
      const r = put(`${kind}|${tag}|^${name}|${up.n}`, { kind, name, parts: up.n, ...move1 }, a, b, fresh ? 1 : 0, up.path);
      // 조립의 옮긴 거리는 부품 가운데들의 평균이 옮겨진 거리
      if (a && b && r.move) {
        const t = trips.get(r) ?? trips.set(r, [0, 0, 0]).get(r)!;
        trips.set(r, addScaled(t, sub(b.C, a.C), 1));
        r.move.dist = len(trips.get(r)!) / r.old.length;
        if (r.move.dist <= this.eps) r.move.dist = 0;
      }
    };
    for (const p of pairs) {
      const { a, b } = p;
      const was = a.name !== b.name ? { was: a.name } : {};
      const id = idOf.get(p) ?? -1;
      const { sig, spec } = specOf(p);
      const names = `${b.name}|${a.name}|${a.cls}|${b.cls}|${id}|${sig}`;
      const move = p.motion ? { move: { dist: p.motion.dist, angle: p.motion.angle } } : {};
      if (p.kind === 'unknown') {
        const why = p.doubt?.why ?? b.why ?? a.why ?? 'calc';
        put(`u|${names}|${why}`, { kind: 'unknown', name: b.name, ...was, ...move, why, ...(p.doubt?.gap ? { gap: p.doubt.gap } : {}), ...spec }, a, b);
      }
      else if (p.kind === 'changed') {
        const [x, y] = [this.reps[a.cls]!, this.reps[b.cls]!];
        const full = !x.lost && !y.lost;
        const sizes = [volumeOf(x), volumeOf(y)] as [number, number];
        const row = put(`c|${names}`, { kind: 'changed', name: b.name, ...was, ...move, ...spec, ...(full && sizes.every(Number.isFinite) ? { volume: sizes } : {}), ...(full && this.mirrored(a, b) ? { mirror: true as const } : {}) }, a, b);
        push(changed, row, p);
      } else if (p.motion) {
        const up = upB.get(b);
        if (was.was !== undefined) put(`m|${names}`, { kind: 'moved', name: b.name, ...was, ...move, ...spec }, a, b);
        else group('moved', b, `m${id}`, up, p.motion, a, b, `${b.name}|${b.cls}|${sig}`, spec);
        // 하위 조립째 한 줄로 말한 부품이면 그 부품의 차이는 따로 적는다
        if (was.was === undefined && up && sig) put(`s|${names}`, { kind: 'spec', name: b.name, ...spec }, a, b);
      } else if (was.was !== undefined) put(`n|${names}`, { kind: 'renamed', name: b.name, ...was, ...spec }, a, b);
      else if (sig) put(`s|${names}`, { kind: 'spec', name: b.name, ...spec }, a, b);
      else if (!p.touched) same++;
    }
    for (const u of goneA.keys()) group('removed', u, 'x', upA.get(u), undefined, u, null, `${u.name}|${u.cls}|${u.why}`);
    for (const u of newB.keys()) group('added', u, 'x', upB.get(u), undefined, null, u, `${u.name}|${u.cls}|${u.why}`);
    for (const u of lone) {
      const old = u.at >= 0;
      put(`${old ? 'r' : 'a'}#|${u.name}|${u.cls}`, { kind: old ? 'removed' : 'added', name: u.name }, old ? u : null, old ? null : u);
    }
    extra.forEach(({ row, at }, i) => {
      rows.set(`t|${i}`, row);
      rank.set(row, at);
      first.set(row, { old: [], now: row.ids });
    });
    const order: RowKind[] = ['changed', 'spec', 'moved', 'added', 'removed', 'renamed', 'unknown'];
    const list = [...rows.values()].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || rank.get(x)! - rank.get(y)!);
    return { rows: list, same, changed, first };
  }
}

/** 단위 벡터 p를 q로 옮기는 가장 작은 돌림 */
function arc(p: V3, q: V3): M4 {
  const D = identity();
  const n = cross(p, q);
  const [s, c] = [len(n), dot(p, q)];
  if (s < 1e-12) {
    if (c > 0) return D;
    // 정반대: 수직인 아무 축으로 반 바퀴
    const x = cross(p, Math.abs(p[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
    const e = scale(x, 1 / len(x));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[j * 4 + i] = 2 * e[i]! * e[j]! - (i === j ? 1 : 0);
    return D;
  }
  const e = scale(n, 1 / s);
  const K = [[0, -e[2], e[1]], [e[2], 0, -e[0]], [-e[1], e[0], 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[j * 4 + i] = (i === j ? c : 0) + s * K[i]![j]! + (1 - c) * e[i]! * e[j]!;
  return D;
}
