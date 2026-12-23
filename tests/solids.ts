/**
 * 547차: 답을 아는 회전체 · 돌출체 STEP(간섭 검사의 끼움 짝에 쓴다). 단면은 재료를 왼쪽에 둔 닫힌 길이고, 조각마다 원호를 줄 수 있다.
 */
import { StepText, type P3 } from './stepText';

/** 단면 조각: 시작점과, 다음 점까지 원호면 [중심 가로, 중심 세로, 반시계] */
export type Seg = { p: [number, number]; arc?: [number, number, boolean] };

/** 곧은 조각만으로 된 단면 */
export const pts = (...a: [number, number][]): Seg[] => a.map((p) => ({ p }));
export const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => pts([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
/** 가운데가 원점이고 곧은 길이 l, 반지름 r인 장원(반시계) */
export const slot = (l: number, r: number): Seg[] => [{ p: [-l / 2, -r] }, { p: [l / 2, -r], arc: [l / 2, 0, true] }, { p: [l / 2, r] }, { p: [-l / 2, r], arc: [-l / 2, 0, true] }];
/** 도는 쪽을 뒤집은 단면(구멍) */
export const rev = (s: Seg[]): Seg[] =>
  s.map((_, k) => {
    const i = (s.length - k) % s.length;
    const arc = s[(i - 1 + s.length) % s.length]!.arc;
    return { p: s[i]!.p, ...(arc ? { arc: [arc[0], arc[1], !arc[2]] as [number, number, boolean] } : {}) };
  });

/**
 * (r, z) 단면 길을 (x, y)를 지나는 z축 둘레로 돌린 면들과 길의 점마다 원 모서리(축 위의 점은 0). 재료가 길의 왼쪽이라 위에서 아래로 가는 길은 구멍 벽이다(557차).
 * open이면 끝점에서 첫 점으로 돌아오지 않는다
 */
export function turned(w: StepText, prof: Seg[], [x, y]: [number, number] = [0, 0], open = false): { faces: number[]; ring: number[] } {
  const at = prof.map((s) => s.p);
  const V = at.map(([r, z]) => w.vertex([x + r, y, z]));
  const ring = at.map(([r, z], i) => (r > 0 ? w.edge(V[i]!, V[i]!, w.circle([x, y, z], r)) : 0));
  const faces: number[] = [];
  prof.forEach(({ arc }, i) => {
    if (open && i === prof.length - 1) return;
    const j = (i + 1) % prof.length;
    const [r0, z0] = at[i]!;
    const [r1, z1] = at[j]!;
    if (!arc && r0 === 0 && r1 === 0) return;
    if (!arc && z0 === z1) {
      const up = r1 < r0;
      const [o, h] = up ? [i, j] : [j, i];
      const holes = at[h]![0] > 0 ? [w.bound(w.loop([w.oe(ring[h]!, !up)]), false)] : [];
      faces.push(w.face([w.bound(w.loop([w.oe(ring[o]!, up)])), ...holes], w.plane([x, y, z0], [0, 0, up ? 1 : -1])));
      return;
    }
    let surf: number;
    let same = z1 > z0;
    if (arc) {
      const [cr, cz, ccw] = arc;
      const rad = Math.hypot(r0 - cr, z0 - cz);
      same = ccw;
      surf = cr === 0 ? w.add('SPHERICAL_SURFACE', `'',#${w.ax2([x, y, cz])},${rad}`) : w.add('TOROIDAL_SURFACE', `'',#${w.ax2([x, y, cz])},${cr},${rad}`);
    } else if (r0 === r1) surf = w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([x, y, 0])},${r0}`);
    else {
      const slope = (r1 - r0) / (z1 - z0);
      const [rk, zk] = at[r0 > 0 ? i : j]!;
      surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([x, y, zk], [0, 0, slope > 0 ? 1 : -1])},${rk},${Math.atan(Math.abs(slope))}`);
    }
    if (!arc && (r0 === 0 || r1 === 0)) {
      const tip = w.add('VERTEX_LOOP', `'',#${V[r0 > 0 ? j : i]!}`);
      faces.push(w.face([w.bound(w.loop([w.oe(ring[r0 > 0 ? i : j]!, r0 > 0)])), w.bound(tip, false)], surf, same));
      return;
    }
    // 솔기: 시계 방향 원호는 끝에서 시작으로 가는 원으로
    const fwd = !arc || arc[2];
    const seam = arc
      ? w.edge(V[fwd ? i : j]!, V[fwd ? j : i]!, w.circle([x + arc[0], y, arc[1]], Math.hypot(r0 - arc[0], z0 - arc[1]), [0, -1, 0], [1, 0, 0]))
      : w.edge(V[i]!, V[j]!, w.line([x + r0, y, z0], [x + r1, y, z1]));
    faces.push(w.face([w.bound(w.loop([...(r0 > 0 ? [w.oe(ring[i]!, true)] : []), w.oe(seam, fwd), ...(r1 > 0 ? [w.oe(ring[j]!, false)] : []), w.oe(seam, !fwd)]))], surf, same));
  });
  return { faces, ring };
}

/** (r, z) 단면을 z축 둘레로 돌린 닫힌 입체. 축 위의 점은 r = 0. 원호의 중심이 축 위면 구면, 아니면 원환면 */
export const revolve = (w: StepText, prof: Seg[]): number => w.solid(turned(w, prof).faces, '');

/**
 * 고리들(바깥은 반시계, 구멍은 시계)을 z0에서 z1까지 돌출한 닫힌 입체. floor를 주면 구멍은 그 높이까지만 막힌 홈.
 * bore(557차)는 그 홈 바닥 (x, y)에서 밑면까지 뚫은 구멍의 단면 길
 */
export function extrude(w: StepText, loops: Seg[][], z0: number, z1: number, floor = z0, bore?: { at: [number, number]; prof: Seg[] }): number {
  const faces: number[] = [];
  const bot: number[] = [];
  const top: number[] = [];
  const hole = bore && turned(w, bore.prof, bore.at, true);
  if (hole) faces.push(...hole.faces);
  loops.forEach((L, k) => {
    const at = (i: number, z: number): P3 => [...L[i % L.length]!.p, z];
    const lo = k ? floor : z0;
    const [B, T] = [lo, z1].map((z) => L.map((_, i) => w.vertex(at(i, z)))) as [number[], number[]];
    const curve = (i: number, z: number, V: number[]): [number, boolean] => {
      const { arc, p } = L[i]!;
      const j = (i + 1) % L.length;
      if (!arc) return [w.edge(V[i]!, V[j]!, w.line(at(i, z), at(j, z))), true];
      return [w.edge(V[arc[2] ? i : j]!, V[arc[2] ? j : i]!, w.circle([arc[0], arc[1], z], Math.hypot(p[0] - arc[0], p[1] - arc[1]))), arc[2]];
    };
    const eb = L.map((_, i) => curve(i, lo, B));
    const et = L.map((_, i) => curve(i, z1, T));
    const up = L.map((_, i) => w.edge(B[i]!, T[i]!, w.line(at(i, lo), at(i, z1))));
    const under = w.bound(w.loop([...eb].reverse().map(([e, s]) => w.oe(e, !s))), k === 0 || lo !== z0);
    if (lo === z0) bot.push(under);
    else faces.push(w.face([under, ...(hole ? [w.bound(w.loop([w.oe(hole.ring[0]!, false)]), false)] : [])], w.plane([0, 0, lo])));
    top.push(w.bound(w.loop(et.map(([e, s]) => w.oe(e, s))), k === 0));
    L.forEach(({ arc, p }, i) => {
      const j = (i + 1) % L.length;
      const q = L[j]!.p;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const surf = arc
        ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], 0])},${Math.hypot(p[0] - arc[0], p[1] - arc[1])}`)
        : w.plane(at(i, lo), [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      faces.push(w.face([w.bound(w.loop([w.oe(...eb[i]!), w.oe(up[j]!, true), w.oe(et[i]![0], !et[i]![1]), w.oe(up[i]!, false)]))], surf, arc ? arc[2] : true));
    });
  });
  if (hole) bot.push(w.bound(w.loop([w.oe(hole.ring[hole.ring.length - 1]!, true)]), false));
  faces.push(w.face(bot, w.plane([0, 0, z0], [0, 0, -1])), w.face(top, w.plane([0, 0, z1])));
  return w.solid(faces, '');
}

/** 559차: 밑변 20 · 옆변 10 위에 포물선(가운데 높이 20) 지붕을 얹은 단면을 z로 h만큼 돌출한 입체. 지붕은 SURFACE_OF_LINEAR_EXTRUSION(2차 B-스플라인), 단면 넓이 200 + 400/3.
 *  roof로 다른 지붕 곡선(20, 10) → (0, 10)을 준다(561차): 조절점과 매듭 — 이어진 매듭이 차수만큼 겹치면 그 자리에서 꺾인다.
 *  patch(562차): 같은 지붕을 B_SPLINE_SURFACE_WITH_KNOTS로 — 지붕 곡선이 u 방향인지 v 방향인지 */
export function arched(w: StepText, h: number, { degree, poles, knots }: { degree: number; poles: readonly (readonly [number, number])[]; knots: readonly (readonly [at: number, times: number])[] } = { degree: 2, poles: [[20, 10], [10, 30], [0, 10]], knots: [[0, 3], [1, 3]] }, patch?: 'u' | 'v'): number {
  const at: [number, number][] = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const roof = (z: number): number => w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${degree},(${poles.map(([x, y]) => `#${w.pt([x, y, z])}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${knots.map((k) => k[1]).join(',')}),(${knots.map((k) => k[0].toFixed(6)).join(',')}),.UNSPECIFIED.`);
  const ring = (z: number): [number[], number[]] => {
    const V = at.map(([x, y]) => w.vertex([x, y, z]));
    return [V, at.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 2 ? roof(z) : w.line([...p, z], [...at[(i + 1) % 4]!, z])))];
  };
  const [B, eb] = ring(0);
  const [T, et] = ring(h);
  const up = at.map((p, i) => w.edge(B[i]!, T[i]!, w.line([...p, 0], [...p, h])));
  const net = (): number => {
    const p = poles.map(([x, y]) => [0, h].map((z) => `#${w.pt([x, y, z])}`));
    const [m, k] = [0, 1].map((i) => knots.map((q) => (i ? q[0].toFixed(6) : q[1 - i])).join(','));
    const rows = (patch === 'u' ? p : [0, 1].map((j) => p.map((q) => q[j]!))).map((q) => `(${q.join(',')})`).join(',');
    return w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',${patch === 'u' ? `${degree},1` : `1,${degree}`},(${rows}),.UNSPECIFIED.,.F.,.F.,.F.,${patch === 'u' ? `(${m}),(2,2),(${k}),(0.,1.)` : `(2,2),(${m}),(0.,1.),(${k})`},.UNSPECIFIED.`);
  };
  const wall = [w.plane([0, 0, 0], [0, -1, 0]), w.plane([20, 0, 0], [1, 0, 0]), patch ? net() : w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${roof(0)},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},1.`)}`), w.plane([0, 0, 0], [-1, 0, 0])];
  const side = at.map((_, i) => w.face([w.bound(w.loop([w.oe(eb[i]!, true), w.oe(up[(i + 1) % 4]!, true), w.oe(et[i]!, false), w.oe(up[i]!, false)]))], wall[i]!, !(i === 2 && patch === 'v')));
  return w.solid([...side, w.face([w.bound(w.loop([...eb].reverse().map((e) => w.oe(e, false))))], w.plane([0, 0, 0], [0, 0, -1])), w.face([w.bound(w.loop(et.map((e) => w.oe(e, true))))], w.plane([0, 0, h]))], '');
}

/** 562차: 2차 세 토막(이중 매듭 둘 — 거기서 꺾인다)의 B-스플라인 */
export const kinkCurve = (w: StepText, pts: readonly (readonly [number, number, number])[]): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',2,(${pts.map((q) => `#${w.pt([...q])}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${pts.filter((_, i) => i % 2 === 0).map((_, i, l) => (i && i < l.length - 1 ? 2 : 3)).join(',')}),(${pts.filter((_, i) => i % 2 === 0).map((_, i) => `${i}.`).join(',')}),.UNSPECIFIED.`);
/** 562차: 옆면이 닫힌 면 하나(이음선 하나)인 z 방향 기둥: 아래 고리 · 위 고리 · 이음선 */
export const capped = (w: StepText, surf: number, [ca, cb, seam]: [number, number, number], h: number): number =>
  w.solid([w.face([w.bound(w.loop([w.oe(ca, true), w.oe(seam, true), w.oe(cb, false), w.oe(seam, false)]))], surf), w.face([w.bound(w.loop([w.oe(ca, false)]))], w.plane([0, 0, 0], [0, 0, -1])), w.face([w.bound(w.loop([w.oe(cb, true)]))], w.plane([0, 0, h]))], '');
/** 562차: 꺾인 모선 (r, z) 점들을 z축 둘레로 돌린 병 */
export function bottle(w: StepText, side: readonly (readonly [r: number, z: number])[]): number {
  const [[r0], [r1, h]] = [side[0]!, side[side.length - 1]!];
  const [a, b] = [w.vertex([r0, 0, 0]), w.vertex([r1, 0, h])];
  const c = kinkCurve(w, side.map(([r, z]) => [r, 0, z] as const));
  const surf = w.add('SURFACE_OF_REVOLUTION', `'',#${c},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([0, 0, 1])}`)}`);
  return capped(w, surf, [w.edge(a, a, w.circle([0, 0, 0], r0)), w.edge(b, b, w.circle([0, 0, h], r1)), w.edge(a, b, c)], h);
}

/** 549차: 원기둥 면을 식을 모르는 자유 곡면으로 적는 글쓴이 — 꼭 같은 모양이라 답도 같다. form을 바꾸면 그 뒤 만드는 면부터(축은 z와 나란해야 한다) */
export class FreeText extends StepText {
  form: '' | '돌출' | '회전' | 'B-스플라인' = '';
  private at = new Map<number, P3>();
  override ax2(o: P3, z: P3 = [0, 0, 1], x: P3 = [1, 0, 0]): number {
    const id = super.ax2(o, z, x);
    this.at.set(id, o);
    return id;
  }
  override add(type: string, args: string): number {
    const m = this.form && type === 'CYLINDRICAL_SURFACE' ? /#(\d+),([\d.]+)$/.exec(args) : null;
    if (!m) return super.add(type, args);
    const [x, y] = this.at.get(Number(m[1]))!;
    const rad = Number(m[2]);
    if (this.form === '돌출') return super.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${this.circle([x, y, 0], rad)},#${super.add('VECTOR', `'',#${this.dir([0, 0, 1])},1.`)}`);
    if (this.form === '회전')
      return super.add('SURFACE_OF_REVOLUTION', `'',#${this.line([x + rad, y, -99], [x + rad, y, 99])},#${super.add('AXIS1_PLACEMENT', `'',#${this.pt([x, y, 0])},#${this.dir([0, 0, 1])}`)}`);
    // 유리 2차 B-스플라인 원(조절점 아홉)을 z로 곧게
    const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]];
    const poles = ring.map(([u, v]) => `(${[-99, 99].map((z) => `#${this.pt([x + rad * u!, y + rad * v!, z])}`).join(',')})`);
    const weights = ring.map((_, i) => `(${i % 2 ? `${Math.SQRT1_2},${Math.SQRT1_2}` : '1.,1.'})`);
    return this.raw(
      `(BOUNDED_SURFACE() B_SPLINE_SURFACE(2,1,(${poles.join(',')}),.UNSPECIFIED.,.T.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS((3,2,2,2,3),(2,2),(0.,0.25,0.5,0.75,1.),(0.,1.),.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE((${weights.join(',')})) REPRESENTATION_ITEM('') SURFACE())`,
    );
  }
}
