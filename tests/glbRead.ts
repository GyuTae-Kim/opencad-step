/**
 * 시험용 작은 GLB(glTF 2.0) 읽개 — 556차 내보내기를 되읽어 STL·손셈과 견준다.
 * 읽으며 명세의 MUST를 함께 본다: 머리 · 덩이 길이와 채움, 버퍼 보기 정렬 · 겹침, POSITION min/max, 색인 범위, 길이 1인 법선, 노드 나무(부모 하나 · 고리 없음), TRS로 풀리는 행렬, 빈 배열 없음.
 * 앱 코드(src/)를 쓰지 않는다 — 같은 잘못을 함께 하지 않게.
 */
import { expect } from 'vitest';

type M4 = number[];
const ONE: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a: M4, b: M4): M4 => ONE.map((_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)]! * b[(i - (i % 4)) + k]!, 0));

interface Node { name?: string; mesh?: number; children?: number[]; matrix?: M4; translation?: number[]; rotation?: number[] }
interface Accessor { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }
interface Material { name?: string; pbrMetallicRoughness: { baseColorFactor: number[]; metallicFactor: number }; alphaMode?: string; doubleSided?: boolean }
export interface Gltf {
  asset: { version: string };
  scene: number;
  scenes: { nodes: number[] }[];
  nodes: Node[];
  meshes: { name?: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  materials: Material[];
  accessors: Accessor[];
  bufferViews: { buffer: number; byteOffset: number; byteLength: number; target: number }[];
  buffers: { byteLength: number }[];
}
/** 삼각형 하나: STEP 좌표(Z위, 받은 단위)의 세 점(앞에서 반시계), 세 법선, sRGB 0~255 색과 불투명도, 양면인지, 노드 이름 길 */
export interface Tri { at: number[]; normal: number[]; color: number[]; two: boolean; path: string }

const srgb = (l: number): number => Math.round((l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255);

export function readGlb(data: ArrayBuffer | Uint8Array, unitMeters = 0.001): { doc: Gltf; tris: Tri[]; tree: string; json: string } {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => dv.getUint32(o, true);
  expect([u32(0), u32(4), u32(8), u32(16)], '머리').toEqual([0x46546c67, 2, b.length, 0x4e4f534a]);
  const jl = u32(12);
  expect(jl % 4).toBe(0);
  const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b.subarray(20, 20 + jl));
  expect(json).toMatch(/^\{.*\} {0,3}$/s);
  const doc = JSON.parse(json) as Gltf;
  const bo = 20 + jl;
  expect([u32(bo) % 4, u32(bo + 4), bo + 8 + u32(bo)], 'BIN 덩이').toEqual([0, 0x004e4942, b.length]);
  const bin = b.subarray(bo + 8);
  expect(doc.asset.version).toBe('2.0');
  expect(json).not.toMatch(/\[\]|null/);
  expect(doc.buffers).toEqual([{ byteLength: bin.length }]);

  let end = 0;
  for (const v of doc.bufferViews) {
    expect([v.byteOffset >= end, v.byteOffset % 4, v.byteOffset + v.byteLength <= bin.length]).toEqual([true, 0, true]);
    end = v.byteOffset + v.byteLength;
  }
  const values = (i: number): number[] => {
    const a = doc.accessors[i]!;
    const v = doc.bufferViews[a.bufferView]!;
    const size = a.componentType === 5123 ? 2 : 4;
    const n = a.count * (a.type === 'VEC3' ? 3 : 1);
    expect([a.count > 0, v.byteLength]).toEqual([true, n * size]);
    const d = new DataView(bin.buffer, bin.byteOffset + v.byteOffset, v.byteLength);
    return Array.from({ length: n }, (_, k) => (a.componentType === 5126 ? d.getFloat32(k * 4, true) : a.componentType === 5123 ? d.getUint16(k * 2, true) : d.getUint32(k * 4, true)));
  };
  const cache = new Map<number, number[]>();
  const read = (i: number) => cache.get(i) ?? cache.set(i, values(i)).get(i)!;

  const seen = new Set<number>();
  const tris: Tri[] = [];
  const local = (n: Node): M4 => {
    if (n.matrix) {
      const m = n.matrix;
      const c = [0, 4, 8].map((k) => m.slice(k, k + 3));
      const len = c.map((v) => Math.hypot(...v));
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]] as const) expect(Math.abs(c[i]!.reduce((s, v, k) => s + v * c[j]![k]!, 0))).toBeLessThan(1e-5 * len[i]! * len[j]!);
      expect([m.length, m[3], m[7], m[11], m[15], !!(n.translation || n.rotation)]).toEqual([16, 0, 0, 0, 1, false]);
      return m;
    }
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    expect(Math.hypot(x!, y!, z!, w!)).toBeCloseTo(1, 12);
    const t = n.translation ?? [0, 0, 0];
    return [1 - 2 * (y! * y! + z! * z!), 2 * (x! * y! + z! * w!), 2 * (x! * z! - y! * w!), 0, 2 * (x! * y! - z! * w!), 1 - 2 * (x! * x! + z! * z!), 2 * (y! * z! + x! * w!), 0, 2 * (x! * z! + y! * w!), 2 * (y! * z! - x! * w!), 1 - 2 * (x! * x! + y! * y!), 0, ...t, 1];
  };
  // Y위 m → Z위 STEP 단위
  const back = (p: readonly number[], s = unitMeters): number[] => [p[0]! / s, -p[2]! / s, p[1]! / s];
  const visit = (i: number, parent: M4, path: string): string => {
    expect(seen.has(i), `노드 ${i}의 부모는 하나`).toBe(false);
    seen.add(i);
    const n = doc.nodes[i]!;
    const M = mul(parent, local(n));
    const here = path ? `${path}/${n.name ?? ''}` : (n.name ?? '');
    const det = M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[4]! * (M[1]! * M[10]! - M[2]! * M[9]!) + M[8]! * (M[1]! * M[6]! - M[2]! * M[5]!);
    const xf = (v: number[], k: number) => [0, 1, 2].map((a) => M[a]! * v[k * 3]! + M[4 + a]! * v[k * 3 + 1]! + M[8 + a]! * v[k * 3 + 2]! + M[12 + a]!);
    const C = [M[5]! * M[10]! - M[6]! * M[9]!, M[6]! * M[8]! - M[4]! * M[10]!, M[4]! * M[9]! - M[5]! * M[8]!, M[2]! * M[9]! - M[1]! * M[10]!, M[0]! * M[10]! - M[2]! * M[8]!, M[1]! * M[8]! - M[0]! * M[9]!, M[1]! * M[6]! - M[2]! * M[5]!, M[2]! * M[4]! - M[0]! * M[6]!, M[0]! * M[5]! - M[1]! * M[4]!];
    if (n.mesh !== undefined)
      for (const p of doc.meshes[n.mesh]!.primitives) {
        const pos = read(p.attributes.POSITION!);
        const a = doc.accessors[p.attributes.POSITION!]!;
        for (const [f, want] of [[Math.min, a.min], [Math.max, a.max]] as const) expect([0, 1, 2].map((k) => pos.reduce((m, v, q) => (q % 3 === k ? f(m, v) : m), pos[k]!))).toEqual(want);
        const nrm = p.attributes.NORMAL === undefined ? null : read(p.attributes.NORMAL);
        if (nrm) for (let k = 0; k < nrm.length; k += 3) expect(Math.abs(Math.hypot(nrm[k]!, nrm[k + 1]!, nrm[k + 2]!) - 1)).toBeLessThan(1e-5);
        const idx = read(p.indices);
        expect([idx.length % 3, Math.max(...idx) < a.count, doc.accessors[p.indices]!.componentType === 5125 || Math.max(...idx) < 65535]).toEqual([0, true, true]);
        const mat = doc.materials[p.material]!;
        const [r, g, bl, alpha] = mat.pbrMetallicRoughness.baseColorFactor as [number, number, number, number];
        expect([mat.pbrMetallicRoughness.metallicFactor, mat.alphaMode ?? 'OPAQUE']).toEqual([0, alpha < 1 ? 'BLEND' : 'OPAQUE']);
        for (let t = 0; t < idx.length; t += 3) {
          // 세계 행렬식이 음수면 시계 방향이 앞이다
          const v = det < 0 ? [idx[t]!, idx[t + 2]!, idx[t + 1]!] : [idx[t]!, idx[t + 1]!, idx[t + 2]!];
          const normal = nrm ? v.flatMap((q) => {
            const m = [0, 1, 2].map((k) => (C[k]! * nrm[q * 3]! + C[3 + k]! * nrm[q * 3 + 1]! + C[6 + k]! * nrm[q * 3 + 2]!) * Math.sign(det));
            const l = Math.hypot(...m);
            return back(m.map((x) => x / l), 1);
          }) : [];
          tris.push({ at: v.flatMap((q) => back(xf(pos, q))), normal, color: [srgb(r), srgb(g), srgb(bl), alpha], two: !!mat.doubleSided, path: here });
        }
      }
    const kids = (n.children ?? []).map((c) => visit(c, M, here));
    return `${n.name ?? ''}${n.mesh === undefined ? '' : `=${n.mesh}`}${kids.length ? `(${kids.join(' ')})` : ''}`;
  };
  const tree = doc.scenes[doc.scene]!.nodes.map((i) => visit(i, ONE, '')).join(' | ');
  expect(seen.size, '장면에 달리지 않은 노드').toBe(doc.nodes.length);
  return { doc, tris, tree, json };
}

/** 이진 STL의 삼각형 세 점들 */
export function readStl(data: ArrayBuffer): number[][] {
  const dv = new DataView(data);
  return Array.from({ length: dv.getUint32(80, true) }, (_, t) => Array.from({ length: 9 }, (_, k) => dv.getFloat32(84 + t * 50 + 12 + k * 4, true)));
}

/** 두 삼각형 묶음이 같은지(차례 무관, 세 점의 차례와 감기는 같게): 짝을 찾지 못한 수 */
export function unmatched(a: readonly number[][], b: readonly number[][], eps = 1e-3): number {
  const left = [...b];
  let miss = Math.max(0, b.length - a.length);
  for (const t of a) {
    const i = left.findIndex((u) => u.every((v, k) => Math.abs(v - t[k]!) <= eps));
    if (i < 0) miss++;
    else left.splice(i, 1);
  }
  return miss;
}
