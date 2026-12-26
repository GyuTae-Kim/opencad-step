/**
 * 두께와 구배의 칠(596차 — moldview.ts의 조각에 든다. 순수): 잰 바디를 똑같이 덮는 그물을 만든다. 삼각형마다 종류의 색을 주고, 나눈 칸은 그 자리의 꼭짓점을 새로 둔다.
 * 바디의 자리 행렬 · 원점 · 윤곽선을 그대로 가져가므로 바디를 보이지 않게만 두면 색만 달라 보이고, 닫힌 입체라 단면도 채워진다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { LookInput } from './looks';
import type { Paint } from './wallbody';

type Rgba = [number, number, number, number];
/** 얇음 · 두꺼움 · 빼는 쪽 · 반대쪽 · 모자람 · 걸림(패널의 견본은 styles.css .mold-key가 같은 값으로. 598차: PDF의 견본도) */
export const COLORS = {
  thin: [0.86, 0.12, 0.12, 1], thick: [0.12, 0.36, 0.86, 1], up: [0.3, 0.66, 0.42, 1], down: [0.36, 0.56, 0.86, 1], lack: [0.95, 0.68, 0.12, 1], hook: [0.82, 0.12, 0.16, 1],
} satisfies Record<string, Rgba>;
/** 종류의 번호 → 색(0은 바디의 색). 번호는 wall.ts · draft.ts · print.ts(닿음 · 받침 · 다리 — 605차)의 것 */
const LOOK: Record<'wall' | 'draft' | 'print', (Rgba | null)[]> = { wall: [null, COLORS.thin, COLORS.thick], draft: [null, COLORS.up, COLORS.down, COLORS.lack, COLORS.hook], print: [null, COLORS.down, COLORS.hook, COLORS.lack] };

export function cover(m: Mesh3d, p: Paint, id: string, what: 'wall' | 'draft' | 'print'): Mesh3d {
  const colors = LOOK[what];
  const nv = m.positions.length / 3;
  const vertex = (t: number, i: number): number => (m.indices ? m.indices[t * 3 + i]! : t * 3 + i);
  const N = m.normals instanceof Float32Array && m.normals.length === m.positions.length ? m.normals : null;
  // 꼭짓점과 종류마다 하나
  const seat = new Int32Array(nv * colors.length).fill(-1);
  const whole = p.kind.reduce((n, k) => n + (k === 255 ? 0 : 1), 0);
  const indices = new Uint32Array((whole + p.tri.length) * 3);
  let [n, at] = [0, 0];
  for (let t = 0; t < p.kind.length; t++) {
    const k = p.kind[t]!;
    if (k === 255) continue;
    for (let i = 0; i < 3; i++) {
      const s = vertex(t, i) * colors.length + k;
      if (seat[s]! < 0) seat[s] = n++;
      indices[at++] = seat[s]!;
    }
  }
  const total = n + p.tri.length * 3;
  const out = { positions: new Float32Array(total * 3), normals: N ? new Float32Array(total * 3) : null, colors: new Float32Array(total * 4) };
  const tint = (v: number, from: readonly (readonly [vertex: number, weight: number])[], k: number): void => {
    for (let c = 0; c < 3; c++) {
      out.positions[v * 3 + c] = from.reduce((s, [q, w]) => s + m.positions[q * 3 + c]! * w, 0);
      if (N) out.normals![v * 3 + c] = from.reduce((s, [q, w]) => s + N[q * 3 + c]! * w, 0);
    }
    const color = colors[k];
    for (let c = 0; c < 4; c++) out.colors[v * 4 + c] = color ? color[c]! : m.colors ? from.reduce((s, [q, w]) => s + m.colors![q * 4 + c]! * w, 0) : m.color[c]!;
  };
  for (let v = 0; v < nv; v++) for (let k = 0; k < colors.length; k++) if (seat[v * colors.length + k]! >= 0) tint(seat[v * colors.length + k]!, [[v, 1]], k);
  for (let j = 0; j < p.tri.length; j++)
    for (let i = 0; i < 3; i++) {
      tint(n, [0, 1, 2].map((c) => [vertex(p.tri[j]!, c), p.corner[j * 9 + i * 3 + c]!] as const), p.part[j]!);
      indices[at++] = n++;
    }
  return {
    id, positions: out.positions, ...(out.normals ? { normals: out.normals } : {}), indices, color: m.color, colors: out.colors, triangleEdges: false, fit: false,
    ...(m.edges ? { edges: m.edges } : {}), ...(m.matrix ? { matrix: m.matrix } : {}), ...(m.origin ? { origin: m.origin } : {}), ...(m.closed ? { closed: true } : {}), ...(m.doubleSided === undefined ? {} : { doubleSided: m.doubleSided }),
  };
}

/** 칠이 덮은 바디는 불투명도 0(누르기는 그대로 받는다) */
export function bared(inp: LookInput, ids: readonly string[]): LookInput {
  return ids.length ? { ...inp, opacity: new Map([...inp.opacity, ...ids.map((id) => [id, 0] as const)]) } : inp;
}
