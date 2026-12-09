/**
 * 규격 부품의 B-rep 입체(닫힌 MANIFOLD_SOLID_BREP 하나)를 고리(ring)와 벽(wall)·뚜껑(cap)으로 쌓아 만든다.
 * 부품 축은 z. 고리는 높이 z의 닫힌 윤곽(원·다각형·양끝 둥근 홈 꼴)으로, 모서리는 +Z에서 볼 때 반시계 차례다.
 * - 벽: 같은 꼴의 두 고리(아래 A·위 B)를 잇는 옆면 — 원끼리는 원기둥(반지름이 같을 때)·원뿔(다를 때), 다각형은 평면, 홈 꼴은 평면과 반원기둥.
 *   바깥 벽(outer — 재료가 축 쪽)은 면 법선이 축 밖, 구멍 벽은 축 쪽이다.
 * - 뚜껑: 높이 z의 평면 — 바깥 고리 하나와 구멍 고리들. 위(+Z)나 아래(−Z)를 본다.
 * 고리의 모서리는 벽 하나와 뚜껑 하나(또는 벽 둘)가 함께 써서 모서리마다 면 둘 — 닫힌 겉면이 된다.
 * 꼴은 앱의 STEP 글쓴이(src/app/stepText.ts — 예제 모형과 같은 도우미)를 그대로 쓴다.
 */
import { type P3, r, StepText } from '../app/stepText';

type XY = readonly [number, number];

/** 고리 꼴: 원(가운데 cx·cy), 반시계 다각형, 양끝 둥근 홈 꼴(가운데 원점·길이 l은 x 방향·폭 b) */
export type Shape = { kind: 'circle'; r: number } | { kind: 'polygon'; pts: readonly XY[] } | { kind: 'slot'; l: number; b: number };

export interface Ring {
  shape: Shape;
  z: number;
  /** 토막마다 시작 꼭짓점(VERTEX_POINT 번호)과 그 자리 */
  verts: number[];
  pts: P3[];
  /** 토막 i의 모서리(EDGE_CURVE — verts[i] → verts[i+1], +Z에서 반시계) */
  edges: number[];
}

/** 홈 꼴 토막: 직선·호(가운데·시작 방향) */
interface SlotPiece {
  arc?: { c: XY; x: XY };
}

function slotGeometry(l: number, b: number): { pts: XY[]; pieces: SlotPiece[] } {
  const a = l / 2 - b / 2;
  const h = b / 2;
  return {
    pts: [
      [-a, -h],
      [a, -h],
      [a, h],
      [-a, h],
    ],
    // 호의 시작 방향(x)이 시작 꼭짓점을 가리키게 둔다 — 매개변수가 0에서 π로(이음선을 지나지 않음)
    pieces: [{}, { arc: { c: [a, 0], x: [0, -1] } }, {}, { arc: { c: [-a, 0], x: [0, 1] } }],
  };
}

/** 정다각형 꼭짓점(외접원 반지름 R, 첫 꼭짓점 각 a0 라디안, 반시계) */
export function regularPolygon(n: number, R: number, a0 = 0): XY[] {
  return Array.from({ length: n }, (_, i) => [R * Math.cos(a0 + (2 * Math.PI * i) / n), R * Math.sin(a0 + (2 * Math.PI * i) / n)] as const);
}

/** 맞변 s 육각(꼭짓점 하나가 +X 축 위) */
export function hexagon(s: number): XY[] {
  return regularPolygon(6, s / Math.sqrt(3));
}

/** 높이 z의 고리 하나 */
export function ring(w: StepText, shape: Shape, z: number): Ring {
  if (shape.kind === 'circle') {
    const p: P3 = [shape.r, 0, z];
    const v = w.vertex(p);
    return { shape, z, verts: [v], pts: [p], edges: [w.edge(v, v, w.circle([0, 0, z], shape.r))] };
  }
  const xy = shape.kind === 'polygon' ? shape.pts : slotGeometry(shape.l, shape.b).pts;
  const pts = xy.map(([x, y]): P3 => [x, y, z]);
  const verts = pts.map((p) => w.vertex(p));
  const pieces = shape.kind === 'slot' ? slotGeometry(shape.l, shape.b).pieces : null;
  const edges = pts.map((p, i) => {
    const j = (i + 1) % pts.length;
    const arc = pieces?.[i]?.arc;
    const curve = arc ? w.circle([arc.c[0], arc.c[1], z], shape.kind === 'slot' ? shape.b / 2 : 0, [0, 0, 1], [arc.x[0], arc.x[1], 0]) : w.line(p, pts[j]!);
    return w.edge(verts[i]!, verts[j]!, curve);
  });
  return { shape, z, verts, pts, edges };
}

/** 고리 모서리를 차례대로(앞으로) 또는 거꾸로(뒤로) 묶은 고리 */
function loopOf(w: StepText, g: Ring, forward: boolean): number {
  const oes = forward ? g.edges.map((e) => w.oe(e, true)) : [...g.edges].reverse().map((e) => w.oe(e, false));
  return w.loop(oes);
}

/**
 * 높이 z의 평면 뚜껑(바깥 고리와 구멍 고리들). up이면 면 법선 +Z(재료가 아래) — 바깥 고리는 +Z에서 반시계, 구멍은 시계.
 * 아래를 보면 거꾸로
 */
export function cap(w: StepText, outer: Ring, holes: readonly Ring[], up: boolean): number {
  const z = outer.z;
  const bounds = [w.bound(loopOf(w, outer, up)), ...holes.map((g) => w.bound(loopOf(w, g, !up), false))];
  return w.face(bounds, w.plane([0, 0, z], [0, 0, up ? 1 : -1], [1, 0, 0]));
}

/**
 * 아래 고리 A와 위 고리 B를 잇는 옆면들(토막마다 면 하나). outer: 바깥 벽(법선이 축 밖) — 아니면 구멍 벽.
 * 두 고리는 같은 꼴이어야 한다(다각형·홈 꼴은 같은 크기 — 곧은 기둥, 원은 반지름이 다르면 원뿔)
 */
export function wall(w: StepText, A: Ring, B: Ring, outer: boolean): number[] {
  const n = A.edges.length;
  if (B.edges.length !== n || A.shape.kind !== B.shape.kind || B.z <= A.z) throw new Error('standard-parts: wall rings do not match');
  // 꼭짓점마다 아래 → 위 이음 모서리
  const seams = A.pts.map((p, i) => w.edge(A.verts[i]!, B.verts[i]!, w.line(p, B.pts[i]!)));
  const faces: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const loop = outer
      ? w.loop([w.oe(A.edges[i]!, true), w.oe(seams[j]!, true), w.oe(B.edges[i]!, false), w.oe(seams[i]!, false)])
      : w.loop([w.oe(seams[i]!, true), w.oe(B.edges[i]!, true), w.oe(seams[j]!, false), w.oe(A.edges[i]!, false)]);
    const s = wallSurface(w, A, B, i, outer);
    faces.push(w.face([w.bound(loop)], s.surface, s.same));
  }
  return faces;
}

/**
 * 벽 토막 i의 곡면과 면 방향(same_sense). 면 법선은 바깥 벽이면 축 밖, 구멍 벽이면 축 쪽이다 — 평면은 그 쪽으로 곡면을 두고(늘 참),
 * 원기둥·원뿔은 곡면 법선이 늘 축 밖이라 구멍 벽에서 거짓
 */
function wallSurface(w: StepText, A: Ring, B: Ring, i: number, outer: boolean): { surface: number; same: boolean } {
  const sa = A.shape;
  const sb = B.shape;
  if (sa.kind === 'circle' && sb.kind === 'circle') return { surface: circleSurface(w, sa.r, A.z, sb.r, B.z), same: outer };
  const arc = sa.kind === 'slot' ? slotGeometry(sa.l, sa.b).pieces[i]?.arc : undefined;
  if (arc && sa.kind === 'slot') return { surface: w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc.c[0], arc.c[1], A.z], [0, 0, 1], [arc.x[0], arc.x[1], 0])},${r(sa.b / 2)}`), same: outer };
  // 곧은 토막: 바깥 법선은 +Z에서 반시계 토막의 오른쪽
  const a = A.pts[i]!;
  const b = A.pts[(i + 1) % A.pts.length]!;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const n: P3 = outer ? [dy / len, -dx / len, 0] : [-dy / len, dx / len, 0];
  return { surface: w.plane(a, n, [dx / len, dy / len, 0]), same: true };
}

/**
 * 원기둥·원뿔 옆면(곡면 법선이 축 밖). 원뿔은 반지름이 자라는 쪽을 곡면의 +z로(반각은 양수 — 라디안):
 * 위로 넓어지면 아래 고리 자리에서 +Z, 위로 좁아지면 위 고리 자리에서 −Z
 */
function circleSurface(w: StepText, ra: number, za: number, rb: number, zb: number): number {
  if (Math.abs(ra - rb) < 1e-12) return w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, za])},${r(ra)}`);
  const angle = Math.atan2(Math.abs(rb - ra), zb - za);
  const pos = rb > ra ? w.ax2([0, 0, za], [0, 0, 1], [1, 0, 0]) : w.ax2([0, 0, zb], [0, 0, -1], [1, 0, 0]);
  return w.add('CONICAL_SURFACE', `'',#${pos},${r(Math.min(ra, rb))},${r(angle)}`);
}
