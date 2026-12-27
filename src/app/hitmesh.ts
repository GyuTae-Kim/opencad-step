/** 막는 부품에 붉게 덮는 그물(609차 — 순수): 조일 공구(wrenchview.ts)와 용접 토치(torchview.ts)가 함께 쓴다 */
import type { Mesh3d, Rgba } from 'opencad-viewer3d/types';

type V3 = [number, number, number];
const HIT: Rgba = [0.86, 0.2, 0.18, 1];

/** 붉게 덮는 그물: 삼각형마다 제 법선 쪽으로 살짝 띄운다 */
export function tint(m: Mesh3d, id: string): Mesh3d {
  const n = m.indices ? m.indices.length : m.positions.length / 3;
  const P = new Float32Array(n * 3);
  let size = 0;
  for (let i = 0; i < m.positions.length; i++) size = Math.max(size, Math.abs(m.positions[i]! - m.positions[i % 3]!));
  for (let t = 0; t < n; t += 3) {
    const q = [0, 1, 2].map((c) => {
      const k = (m.indices ? m.indices[t + c]! : t + c) * 3;
      return [m.positions[k]!, m.positions[k + 1]!, m.positions[k + 2]!];
    }) as [V3, V3, V3];
    const [a, b] = [0, 1, 2].reduce<[V3, V3]>(([x, y], k) => ((x[k] = q[1][k]! - q[0][k]!), (y[k] = q[2][k]! - q[0][k]!), [x, y]), [[0, 0, 0], [0, 0, 0]]);
    const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...c) || 1;
    q.forEach((p, i) => p.forEach((v, k) => (P[(t + i) * 3 + k] = v + (c[k]! / l) * 6e-4 * size)));
  }
  return { id, positions: P, color: [...HIT], triangleEdges: false, fit: false, ...(m.matrix ? { matrix: m.matrix } : {}), ...(m.origin ? { origin: m.origin } : {}) };
}
