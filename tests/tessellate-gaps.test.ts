/**
 * 실제 파일 훑기(7차)에서 찾은 삼각화 빈틈과 느림의 시험(합성 자료).
 * - 가는 띠 평면: 곡선 모서리 둘이 현 높이 안에서 나란히 가 경계가 스스로 엇갈리면 earcut이 엇갈린 자리의 고리 점을 빼
 *   이웃 면과 틈이 생기던 것 → 고리 점을 하나도 빼지 않는 귀 자르기(clipAll)로 다시
 * - 아주 세밀한 품질에서 다듬기 되풀이가 모든 모서리·삼각형의 곡면 점을 다시 구하던 것 → 모서리 해시(EdgeHash)와 판정 기억
 * - 583차: 되풀이마다 모서리 표를 처음부터 만들고 나눌 모서리의 점을 두 번 구하던 것 → 앞 번의 짝과 답을 이어 쓰는 그물(Halves)
 */
import { refine } from 'earcut';
import { describe, expect, it, vi } from 'vitest';
import { BSplineCurve, PolylineCurve } from '../src/curves';
import { stepToScene, type StepMeta } from '../src/index';
import { makeFrame, type V3 } from '../src/math';
import { NurbsCurve, NurbsSurface, quasiUniformKnots } from '../src/nurbs';
import { BSplineSurface, ConeSurface, CylinderSurface, ExtrusionSurface, OffsetSurface, PlaneSurface, RevolutionSurface, SphereSurface, type Surface, TorusSurface } from '../src/surfaces';
import { CALM, clipAll, EdgeHash, Halves, legalize, type MeshOut, splitInto, tessellateFace, triangulateRobust } from '../src/tessellate';
import { StepText, type P3 } from './stepText';

describe('큰 조립 해석 빠르게 하기(49차) — 결과는 앞 판과 같게', () => {
  it('T자 이음 메우기: 큰 면의 모서리 한 줄 위에 이웃 두 면의 꼭짓점이 놓이면 그 점을 다각선에 넣어 틈이 없다(겹 Map 격자)', () => {
    const w = new StepText();
    const ctx = w.context();
    const V = (p: P3) => w.vertex(p);
    const E = (a: number, pa: P3, b: number, pb: P3) => w.edge(a, b, w.line(pa, pb));
    const p: Record<string, P3> = { a: [0, 0, 0], m: [5, 0, 0], b: [10, 0, 0], c: [10, 10, 0], d: [0, 10, 0], e: [0, -5, 0], f: [5, -5, 0], g: [10, -5, 0] };
    const v = Object.fromEntries(Object.entries(p).map(([k, x]) => [k, V(x)])) as Record<string, number>;
    const ab = E(v.a!, p.a!, v.b!, p.b!);
    const bc = E(v.b!, p.b!, v.c!, p.c!);
    const cd = E(v.c!, p.c!, v.d!, p.d!);
    const da = E(v.d!, p.d!, v.a!, p.a!);
    const ae = E(v.a!, p.a!, v.e!, p.e!);
    const ef = E(v.e!, p.e!, v.f!, p.f!);
    const fm = E(v.f!, p.f!, v.m!, p.m!);
    const ma = E(v.m!, p.m!, v.a!, p.a!);
    const fg = E(v.f!, p.f!, v.g!, p.g!);
    const gb = E(v.g!, p.g!, v.b!, p.b!);
    const bm = E(v.b!, p.b!, v.m!, p.m!);
    const pl = w.plane([0, 0, 0]);
    const face = (oes: [number, boolean][]) => w.face([w.bound(w.loop(oes.map(([e, f]) => w.oe(e, f))))], pl);
    // 위 큰 면(아래 모서리 a–b 한 줄) · 아래 두 면(위 모서리가 m에서 나뉨)
    const top = face([[ab, true], [bc, true], [cd, true], [da, true]]);
    const left = face([[ae, true], [ef, true], [fm, true], [ma, true]]);
    const right = face([[fg, true], [gb, true], [bm, true], [fm, false]]);
    const shell = w.add('OPEN_SHELL', `'',(#${top},#${left},#${right})`);
    w.product('tee', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes(), { chordTolerance: 0.05 });
    expect((s.meta as unknown as StepMeta).stats.failedFaces).toBe(0);
    const m = s.meshes[0]!;
    const P = m.positions;
    const I = m.indices!;
    const k3 = (i: number) => `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
    const cnt = new Map<string, number>();
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const [x, y] = [k3(I[t + e]!), k3(I[t + ((e + 1) % 3)]!)].sort();
        cnt.set(`${x}|${y}`, (cnt.get(`${x}|${y}`) ?? 0) + 1);
      }
    const boundary = [...cnt].filter(([, c]) => c === 1).map(([k]) => k);
    // 바깥 둘레 7토막만 한 번 쓰이고(a–m·m–b는 위·아래 면이 함께 씀), 틈(a–b 한 줄)은 없다
    expect(boundary).toHaveLength(7);
    expect(cnt.get(['0,0,0', '5,0,0'].sort().join('|'))).toBe(2);
    expect(cnt.get(['10,0,0', '5,0,0'].sort().join('|'))).toBe(2);
    expect(cnt.has(['0,0,0', '10,0,0'].sort().join('|'))).toBe(false);
  });
});

/** 고리(차례대로 이은 점 번호)의 선분 가운데 삼각형이 정확히 한 번 쓰지 않은 것 + 고리에 없는데 한 번만 쓰인 모서리 */
function boundaryMismatch(tris: number[], rings: number[][]): { missing: number; stray: number } {
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const cnt = new Map<string, number>();
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const k = key(tris[t + e]!, tris[t + ((e + 1) % 3)]!);
      cnt.set(k, (cnt.get(k) ?? 0) + 1);
    }
  const ring = new Set<string>();
  for (const rg of rings) for (let i = 0; i < rg.length; i++) ring.add(key(rg[i]!, rg[(i + 1) % rg.length]!));
  let missing = 0;
  for (const k of ring) if (cnt.get(k) !== 1) missing++;
  let stray = 0;
  for (const [k, c] of cnt) if (c === 1 && !ring.has(k)) stray++;
  return { missing, stray };
}

/** 가는 띠: 반지름 10 원호를 현 세 토막(성긴 쪽 — 현 높이 0.05)으로, 돌아오는 길은 반지름 9.99 원호를 촘촘히 — 성긴 현이 촘촘한 선을 넘는다 */
function sliver(): { xy: number[]; n: number } {
  const xy: number[] = [];
  const th = 0.3;
  for (let i = 0; i <= 3; i++) {
    const a = -th + (2 * th * i) / 3;
    xy.push(10 * Math.cos(a), 10 * Math.sin(a));
  }
  for (let i = 39; i >= 1; i--) {
    const a = -th + (2 * th * i) / 40;
    xy.push(9.99 * Math.cos(a), 9.99 * Math.sin(a));
  }
  return { xy, n: xy.length / 2 };
}

describe('경계가 스스로 엇갈리는 가는 띠 면', () => {
  it('clipAll은 고리 점을 하나도 빼지 않고 모든 경계 선분을 꼭 한 번 쓴다(삼각형 n − 2개)', () => {
    const { xy, n } = sliver();
    const t = clipAll(xy, [], n);
    expect(t.length / 3).toBe(n - 2);
    expect(new Set(t).size).toBe(n);
    expect(boundaryMismatch(t, [Array.from({ length: n }, (_, i) => i)])).toEqual({ missing: 0, stray: 0 });
  });

  it('triangulateRobust: earcut이 엇갈린 자리의 점을 빼면 귀 자르기로 다시 해 경계가 그대로 남는다', () => {
    const { xy, n } = sliver();
    const t = triangulateRobust(xy, [], n);
    expect(boundaryMismatch(t, [Array.from({ length: n }, (_, i) => i)])).toEqual({ missing: 0, stray: 0 });
  });

  it('clipAll: 구멍은 가장 가까운 바깥 점과 다리로 이어 단순한 다각형이면 넓이도 맞는다', () => {
    // 바깥 정사각형(반시계)과 구멍(시계)
    const xy = [0, 0, 10, 0, 10, 10, 0, 10, 3, 3, 3, 7, 7, 7, 7, 3];
    const t = clipAll(xy, [4], 8);
    expect(t.length / 3).toBe(8);
    let area = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!];
      area += ((xy[b * 2]! - xy[a * 2]!) * (xy[c * 2 + 1]! - xy[a * 2 + 1]!) - (xy[c * 2]! - xy[a * 2]!) * (xy[b * 2 + 1]! - xy[a * 2 + 1]!)) / 2;
    }
    expect(area).toBeCloseTo(100 - 16, 9);
    expect(boundaryMismatch(t, [[0, 1, 2, 3], [4, 5, 6, 7]])).toEqual({ missing: 0, stray: 0 });
  });

  it('STEP: 원호와 그 안쪽을 촘촘히 따라가는 다각선 사이 가는 평면 면도 경계 점을 모두 써서 모서리 선과 삼각형 경계가 같다', () => {
    const w = new StepText();
    const ctx = w.context();
    const th = 0.3;
    const at = (rad: number, a: number): P3 => [rad * Math.cos(a), rad * Math.sin(a), 0];
    const A = w.vertex(at(10, -th));
    const B = w.vertex(at(10, th));
    const arc = w.edge(A, B, w.circle([0, 0, 0], 10));
    const pts = [at(10, th)];
    for (let i = 39; i >= 1; i--) pts.push(at(9.99, -th + (2 * th * i) / 40));
    pts.push(at(10, -th));
    const poly = w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);
    const back = w.edge(B, A, poly);
    const face = w.face([w.bound(w.loop([w.oe(arc, true), w.oe(back, true)]))], w.plane([0, 0, 0]));
    const shell = w.add('OPEN_SHELL', `'',(#${face})`);
    w.product('sliver', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes(), { chordTolerance: 0.05 });
    expect((s.meta as unknown as StepMeta).stats.failedFaces).toBe(0);
    const m = s.meshes[0]!;
    // 모서리 선(B-rep 모서리 다각선)의 선분과 삼각형이 한 번만 쓰는 모서리(그물의 경계)가 같아야 이웃 면과 틈이 없다
    const P = m.positions;
    const I = m.indices!;
    const k3 = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const seg = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const cnt = new Map<string, number>();
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const i = I[t + e]! * 3;
        const j = I[t + ((e + 1) % 3)]! * 3;
        const k = seg(k3(P[i]!, P[i + 1]!, P[i + 2]!), k3(P[j]!, P[j + 1]!, P[j + 2]!));
        cnt.set(k, (cnt.get(k) ?? 0) + 1);
      }
    const boundary = new Set([...cnt].filter(([, c]) => c === 1).map(([k]) => k));
    const E = m.edges!;
    const edges = new Set<string>();
    for (let i = 0; i < E.length; i += 6) edges.add(seg(k3(E[i]!, E[i + 1]!, E[i + 2]!), k3(E[i + 3]!, E[i + 4]!, E[i + 5]!)));
    expect(edges.size).toBeGreaterThan(40);
    expect(boundary).toEqual(edges);
  });
});

describe('다듬기 모서리 해시(EdgeHash)', () => {
  it('무향 모서리마다 처음 넣은 차례대로 번호를 주고, 처음 자리보다 많이 넣어도 그대로 찾는다', () => {
    const h = new EdgeHash(4);
    const pairs: [number, number][] = [];
    for (let i = 0; i < 500; i++) pairs.push([(i * 7919) % 1013, (i * 104729) % 997 + 2000]);
    pairs.forEach(([a, b], i) => expect(h.add(a, b)).toBe(i));
    expect(h.size).toBe(500);
    pairs.forEach(([a, b], i) => {
      expect(h.find(b, a)).toBe(i);
      expect(h.add(b, a)).toBe(i);
      expect([h.lo[i], h.hi[i]]).toEqual([Math.min(a, b), Math.max(a, b)]);
    });
    expect(h.find(1, 1)).toBe(-1);
    expect(h.size).toBe(500);
  });
});

// ───────────────────────── 583차 ─────────────────────────

/**
 * 면을 나누는 셈이 같은 일을 되풀이하지 않는지. 전에는 되풀이마다 모든 변을 모서리 표에 다시 넣고(나눔 · 뒤집기 · 셈에서 저마다), 나누기로 한 모서리의 가운데 점을 두 번 구했다.
 * 삼각형은 전과 비트까지 같다: 여기서는 짝을 이어 쓰는 뒤집기 · 나누기를 처음부터 다시 잇는 것 · earcut의 refine과 견준다
 */
describe('583차 나누기를 되풀이할 때 앞 번의 짝과 답을 이어 쓴다', () => {
  const rng = (seed: number) => {
    let x = (seed * 2654435761 + 977) >>> 0 || 1;
    return () => {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      return x / 4294967296;
    };
  };
  const twins = (g: Halves): number[] => Array.from(g.twin.subarray(0, g.n));

  it('뒤집은 삼각형은 refine과, 짝은 처음부터 이은 것과 같고, 나누지 않기로 한 표시는 그 모서리에 남는다', () => {
    const wrong: string[] = [];
    let flips = 0;
    let splits = 0;
    const shapes = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const R = rng(seed);
      const star = (n: number, r: number): number[] => Array.from({ length: n }, (_, i) => [r * (0.5 + R() / 2) * Math.cos((i * 2 * Math.PI) / n), r * (0.5 + R() / 2) * Math.sin((i * 2 * Math.PI) / n)]).flat();
      const n = 5 + Math.floor(R() * 25);
      const hole = seed % 2 ? star(6, 0.3) : [];
      const xy = [...star(n, 1), ...hole];
      const fresh = (tris: readonly number[]): Halves => {
        const h = new Halves();
        h.load(tris);
        if (!h.link(xy.length / 2)) wrong.push(`${seed} 고르지 않음`);
        return h;
      };
      /** 정점 번호만으로 정한 답(나누지 않을 모서리) */
      const calm = (a: number, b: number): boolean => (Math.min(a, b) * 31 + Math.max(a, b) * 17) % 3 === 0;
      let g = fresh(triangulateRobust(xy, hole.length ? [n] : [], xy.length / 2));
      let to = new Halves();
      for (let round = 0; round < 4; round++) {
        const was = g.take();
        const lib = was.slice();
        refine(lib, xy, 2);
        if (!legalize(g, Float64Array.from(xy))) wrong.push(`${seed} 있는 모서리를 또 만듦`);
        const now = g.take();
        flips += now.filter((v, e) => v !== was[e]).length;
        if (now.join() !== lib.join()) wrong.push(`${seed}-${round} 뒤집기`);
        if (twins(g).join() !== twins(fresh(now)).join()) wrong.push(`${seed}-${round} 뒤집은 짝`);
        const ends = (h: Halves, e: number): [number, number] => [h.tri[e]!, h.tri[e % 3 === 2 ? e - 2 : e + 1]!];
        const stray = (h: Halves): boolean => Array.from({ length: h.n }, (_, e) => e).some((e) => (h.seen[e]! & CALM) !== 0 && !calm(...ends(h, e)));
        if (stray(g)) wrong.push(`${seed}-${round} 뒤집은 표시`);
        let count = 0;
        g.mid.fill(-1, 0, g.n);
        for (let e = 0; e < g.n; e++) {
          const f = g.twin[e]!;
          if (f < e) continue;
          const [a, b] = ends(g, e);
          if (calm(a, b)) for (const h of [e, f]) g.seen[h] = g.seen[h]! | CALM;
          if (R() < 0.6) continue;
          g.mid[e] = g.mid[f] = xy.length / 2;
          xy.push((xy[a * 2]! + xy[b * 2]!) / 2, (xy[a * 2 + 1]! + xy[b * 2 + 1]!) / 2);
          count++;
        }
        for (let e = 0; e < g.n; e += 3) shapes.add([0, 1, 2].reduce((s, k) => s + (g.mid[e + k]! < 0 ? 0 : 1 << k), 0));
        splits += count;
        splitInto(g, to, count);
        [g, to] = [to, g];
        if (g.n !== to.n + count * 6 || twins(g).join() !== twins(fresh(g.take())).join()) wrong.push(`${seed}-${round} 나눈 짝`);
        if (stray(g)) wrong.push(`${seed}-${round} 나눈 표시`);
      }
    }
    expect(wrong).toEqual([]);
    expect([flips > 500, splits > 500, shapes.size]).toEqual([true, true, 8]);
  });

  it('겹친 삼각형은 고른 그물로 보지 않는다', () => {
    const link = (tris: number[], nv: number): boolean => {
      const h = new Halves();
      h.load(tris);
      return h.link(nv);
    };
    expect({
      '둘이 나눠 쓰는 변': link([0, 1, 2, 1, 0, 3], 4),
      '한 변을 셋이 씀': link([0, 1, 2, 1, 0, 3, 0, 1, 4], 5),
      '둘이 같은 쪽으로 돎': link([0, 1, 2, 0, 1, 3], 4),
      '한 점에서만 만난 두 부채': link([0, 1, 2, 0, 3, 4], 5),
    }).toEqual({ '둘이 나눠 쓰는 변': true, '한 변을 셋이 씀': false, '둘이 같은 쪽으로 돎': false, '한 점에서만 만난 두 부채': false });
    // 사면체를 눌러 펴면 0–1을 뒤집은 모서리 2–3이 이미 있다
    const h = new Halves();
    h.load([0, 1, 2, 1, 0, 3, 0, 2, 3, 2, 1, 3]);
    expect(h.link(4)).toBe(true);
    expect(legalize(h, new Float64Array([0, 0, 10, 0, 5, 1, 5, -1]))).toBe(false);
  });

  it('나누기로 한 모서리의 가운데 점을 다시 묻지 않고, 모서리 표에는 처음 삼각형의 변만 넣는다', () => {
    const asked: string[] = [];
    const f = makeFrame([0, 0, 0], [0, 0, 1], [1, 0, 0]);
    /** 네 변을 저마다 n토막으로 나눈 조각 */
    const patch = (s: Surface, n: number, u0: number, v0: number, u1: number, v1: number): { triangles: number; edges: number; sides: number; again: number; inner: number } => {
      const side = (a: number, b: number, c: number, d: number): V3[] => Array.from({ length: n }, (_, i) => s.point(a + ((c - a) * i) / n, b + ((d - b) * i) / n));
      const ring = [...side(u0, v0, u1, v0), ...side(u1, v0, u1, v1), ...side(u1, v1, u0, v1), ...side(u0, v1, u0, v0)];
      const put = vi.spyOn(EdgeHash.prototype, 'add');
      const point = vi.spyOn(s, 'point').mockImplementation(function (this: Surface, u, v) {
        asked.push(`${u},${v}`);
        return Object.getPrototypeOf(this).point.call(this, u, v);
      });
      const at = vi.spyOn(s, 'pointAt').mockImplementation(function (this: Surface, u, v, to, k) {
        asked.push(`${u},${v}`);
        Object.getPrototypeOf(this).pointAt.call(this, u, v, to, k);
      });
      const out: MeshOut = { positions: [], normals: [], indices: [] };
      asked.length = 0;
      const { triangles } = tessellateFace(s, [ring], true, { chord: 0.001, angle: Math.PI / 9 }, 1e-6, out);
      const edges = put.mock.calls.length;
      for (const spy of [put, point, at]) spy.mockRestore();
      return { triangles, edges, sides: (ring.length - 2) * 3, again: asked.length - new Set(asked).size, inner: out.positions.length / 3 - ring.length };
    };
    // 처음 삼각형의 변 66개를 세 번(earcut의 답을 두 번 살피고 짝을 한 번 잇는다). 전에는 되풀이 열네 번마다 모든 변을 넣었다
    // 601차에 5,120개에서 늘었다: 경계가 허용보다 열 배 성긴 조각이라 끝나지 않는데, 열네 번에 그치지 않고 마흔 번까지 간다(앱의 경계는 허용 안으로 나뉘어 있어 이렇게 되지 않는다).
    // 602차에 6,896개에서 늘었다: 원기둥은 마흔 번 뒤에도 넣은 적이 없는 자리에만 이어서 넣고, 그런 자리가 없으면 끝난다
    // 606차에 7,360개에서 줄었다: 성긴 경계의 변에 납작하게 붙은 점으로 가는 변은 더 나누지 않는다(천에 하나보다 납작한 삼각형 4,418 → 1,610, 허용을 넘은 변 364 → 322)
    const rough = patch(new CylinderSurface(f, 5), 6, 0.1, 0, 2.5, 4);
    expect([rough.triangles, rough.edges]).toEqual([7302, rough.sides * 3]);
    // 경계가 허용 안인 조각에서 다시 묻는 것은 뒤집혀 없어졌다 다시 생긴 모서리와 미뤘다 나눈 모서리의 것뿐이다(점 3,145개에 1,557번). 583차 앞에는 넣은 점마다 한 번씩 더 물었다
    const close = patch(new TorusSurface(f, 8, 2), 64, 0.1, 0.2, 1.5, 2.2);
    expect([close.triangles, close.again < close.inner * 0.6]).toEqual([6544, true]);
  });

  it('배열을 만들지 않는 점 · 법선이 곡면마다 비트까지 같다', () => {
    const f = makeFrame([3, -2, 7], [1, 2, 3], [1, 0, 0]);
    const wave = new BSplineCurve(new NurbsCurve(2, quasiUniformKnots(2, 5), [[1, 0, 0], [2, 0, 1], [1.5, 0, 2], [3, 0, 3], [2, 0, 4]], null));
    const net = Array.from({ length: 5 }, (_, i) => Array.from({ length: 4 }, (_x, j): V3 => [i, j, Math.sin(i * 1.3 + j)]));
    const sheet = new BSplineSurface(new NurbsSurface(3, 2, quasiUniformKnots(3, 5), quasiUniformKnots(2, 4), net, net.map((l, i) => l.map((_, j) => 1 + ((i + j) % 3) * 0.4))), 1e-6);
    const O: V3 = [0, 0, 0];
    const Z: V3 = [0, 0, 1];
    const all: Record<string, Surface> = {
      평면: new PlaneSurface(f),
      원기둥: new CylinderSurface(f, -2),
      원뿔: new ConeSurface(f, 1, 0.4),
      구: new SphereSurface(f, 2),
      '뒤집힌 구': new SphereSurface(f, -2),
      원환: new TorusSurface(f, 3, -1),
      레몬: new TorusSurface(f, 1, 2, false),
      '돌린 스플라인': new RevolutionSurface(wave, O, Z, 1e-6),
      '축에 닿는 꺾은선을 돌림': new RevolutionSurface(new PolylineCurve([O, [1, 0, 1], [0.5, 0, 2]]), O, Z, 1e-6),
      '민 스플라인': new ExtrusionSurface(wave, [0, 2, 0.1]),
      'B-스플라인': sheet,
      '띄운 B-스플라인': new OffsetSurface(sheet, 0.3),
    };
    const odd: string[] = [];
    const A = new Float64Array(6);
    const near = (a: number, b: number, t: number): number => (Number.isFinite(b - a) ? a + (b - a) * t : t * 6 - 3);
    for (const [name, s] of Object.entries(all))
      for (let i = 0; i < 35; i++) {
        const u = near(s.u0, s.u1, (i % 7) / 6);
        const v = near(s.v0, s.v1, Math.floor(i / 7) / 4);
        for (const [what, w] of [['점', s.point(u, v)], ['법선', s.normal(u, v)]] as const) {
          if (what === '점') s.pointAt(u, v, A, 2);
          else s.normalAt(u, v, A, 2);
          if (w.some((x, k) => !Object.is(x, A[k + 2]))) odd.push(`${name} ${what} ${u} ${v}`);
        }
      }
    expect(odd).toEqual([]);
  });
});
