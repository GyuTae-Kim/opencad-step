/**
 * 547차: 답을 아는 회전체 · 돌출체 STEP(간섭 검사의 끼움 짝에 쓴다). 단면은 재료를 왼쪽에 둔 닫힌 길이고, 조각마다 원호를 줄 수 있다.
 */
import type { P3, StepText } from './stepText';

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

/** (r, z) 단면을 z축 둘레로 돌린 닫힌 입체. 축 위의 점은 r = 0. 원호의 중심이 축 위면 구면, 아니면 원환면 */
export function revolve(w: StepText, prof: Seg[]): number {
  const at = prof.map((s) => s.p);
  const V = at.map(([r, z]) => w.vertex([r, 0, z]));
  const ring = at.map(([r, z], i) => (r > 0 ? w.edge(V[i]!, V[i]!, w.circle([0, 0, z], r)) : 0));
  const faces: number[] = [];
  prof.forEach(({ arc }, i) => {
    const j = (i + 1) % prof.length;
    const [r0, z0] = at[i]!;
    const [r1, z1] = at[j]!;
    if (!arc && r0 === 0 && r1 === 0) return;
    if (!arc && z0 === z1) {
      const up = r1 < r0;
      const [o, h] = up ? [i, j] : [j, i];
      const holes = at[h]![0] > 0 ? [w.bound(w.loop([w.oe(ring[h]!, !up)]), false)] : [];
      faces.push(w.face([w.bound(w.loop([w.oe(ring[o]!, up)])), ...holes], w.plane([0, 0, z0], [0, 0, up ? 1 : -1])));
      return;
    }
    let surf: number;
    let same = z1 > z0;
    if (arc) {
      const [cr, cz, ccw] = arc;
      const rad = Math.hypot(r0 - cr, z0 - cz);
      same = ccw;
      surf = cr === 0 ? w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, cz])},${rad}`) : w.add('TOROIDAL_SURFACE', `'',#${w.ax2([0, 0, cz])},${cr},${rad}`);
    } else if (r0 === r1) surf = w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r0}`);
    else {
      const slope = (r1 - r0) / (z1 - z0);
      const [rk, zk] = at[r0 > 0 ? i : j]!;
      surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, zk], [0, 0, slope > 0 ? 1 : -1])},${rk},${Math.atan(Math.abs(slope))}`);
    }
    if (!arc && (r0 === 0 || r1 === 0)) {
      const tip = w.add('VERTEX_LOOP', `'',#${V[r0 > 0 ? j : i]!}`);
      faces.push(w.face([w.bound(w.loop([w.oe(ring[r0 > 0 ? i : j]!, r0 > 0)])), w.bound(tip, false)], surf, same));
      return;
    }
    // 솔기: 시계 방향 원호는 끝에서 시작으로 가는 원으로
    const fwd = !arc || arc[2];
    const seam = arc
      ? w.edge(V[fwd ? i : j]!, V[fwd ? j : i]!, w.circle([arc[0], 0, arc[1]], Math.hypot(r0 - arc[0], z0 - arc[1]), [0, -1, 0], [1, 0, 0]))
      : w.edge(V[i]!, V[j]!, w.line([r0, 0, z0], [r1, 0, z1]));
    faces.push(w.face([w.bound(w.loop([...(r0 > 0 ? [w.oe(ring[i]!, true)] : []), w.oe(seam, fwd), ...(r1 > 0 ? [w.oe(ring[j]!, false)] : []), w.oe(seam, !fwd)]))], surf, same));
  });
  return w.solid(faces, '');
}

/** 고리들(바깥은 반시계, 구멍은 시계)을 z0에서 z1까지 돌출한 닫힌 입체. floor를 주면 구멍은 그 높이까지만 막힌 홈 */
export function extrude(w: StepText, loops: Seg[][], z0: number, z1: number, floor = z0): number {
  const faces: number[] = [];
  const bot: number[] = [];
  const top: number[] = [];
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
    else faces.push(w.face([under], w.plane([0, 0, lo])));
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
  faces.push(w.face(bot, w.plane([0, 0, z0], [0, 0, -1])), w.face(top, w.plane([0, 0, z1])));
  return w.solid(faces, '');
}
