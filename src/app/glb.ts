/**
 * 내보내기 GLB(glTF 2.0 이진 — 순수, DOM 없음). 556차. STL·OBJ(export.ts)와 같은 삼각형에 색 · 불투명도 · 제품 나무(조립 · 부품 이름)를 더 담는다.
 * 앱은 내보내기 조각(export.ts)과 함께, 변환 쪽은 해석 워커 안에서 쓴다. Khronos glTF 2.0 명세를 읽고 그대로 적는다:
 * - 길이는 m, +Y가 위(3.4). 정점과 자리는 m로 바꿔 적고 뿌리 노드가 Z위를 Y위로 돌린다(STEP의 앞(−Y)이 glTF의 앞(+Z)). 단위를 모르는 파일은 1을 1 mm로 본다(glbNotes가 알린다)
 * - 노드 행렬은 이동 · 회전 · 배율로 풀려야 한다(3.5.3). 비스듬히 늘어난 자리는 정점에 곱해 적는다. 거울 자리(행렬식 < 0)는 읽는 쪽이 감기를 뒤집어 보므로(3.7.4) 색인은 그대로
 * - POSITION은 min · max가 있어야 하고, 색인은 그 꼴의 가장 큰 수를 쓰지 못한다(3.7.2.1)
 * - baseColorFactor는 선형 값(화면 색은 sRGB라 푼다). 앞뒤가 다른 면은 한쪽만 보이는 재질 둘(뒤는 감기 · 법선을 뒤집어)로
 * - 머리 12바이트 · JSON 덩이(빈칸으로 채움) · BIN 덩이(0으로 채움) 모두 4바이트에 맞춘다
 * 같은 부품을 여러 자리에 놓은 것은 그물 하나를 노드 여럿이 가리키고, 색만 다르면 정점 배열을 함께 쓴다. 모서리 선 · PMI · 점은 넣지 않는다.
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { identity, invert, type M4, mul } from '../math';
import type { StepProductNode } from '../scene';

type Rgba = readonly [number, number, number, number];

/** 만든 파일: 차례로 이으면 GLB(큰 모형에서 한 번에 이은 사본을 또 만들지 않게 조각으로) */
export interface Glb {
  parts: Uint8Array<ArrayBuffer>[];
  size: number;
}

const METERS: Readonly<Record<string, number>> = { mm: 0.001, inch: 0.0254, m: 1 };

/** GLB 덧글: 단위를 모르는 파일은 1을 1 mm로 보았다고 */
export const glbNotes = (units: string): string[] => (METERS[units] ? [] : ['파일에 길이 단위가 없어 1을 1 mm로 보고 m로 바꿨습니다.']);

/** 이동 · 회전 · 배율로 풀리는 행렬인지(축이 서로 수직이고 길이가 있다) */
function separable(m: M4): boolean {
  const len = [0, 4, 8].map((c) => Math.hypot(m[c]!, m[c + 1]!, m[c + 2]!));
  const dot = (a: number, b: number) => Math.abs(m[a]! * m[b]! + m[a + 1]! * m[b + 1]! + m[a + 2]! * m[b + 2]!);
  return len.every((l) => l > 0 && Number.isFinite(l)) && dot(0, 4) <= 1e-6 * len[0]! * len[1]! && dot(4, 8) <= 1e-6 * len[1]! * len[2]! && dot(0, 8) <= 1e-6 * len[0]! * len[2]!;
}

/** sRGB(0~1) → 선형 */
const linear = (c: number): number => Number((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(7));
const unit = (v: number | undefined): number => Math.min(1, Math.max(0, v ?? 1));

const triangles = (m: Mesh3d): number => Math.floor((m.indices ? m.indices.length : m.positions.length / 3) / 3);

/** 그물들 → GLB. products는 제품 나무(담을 그물이 없는 마디는 빠진다), name은 뿌리 노드 이름, units는 장면 단위 */
export function meshesToGlb(meshes: readonly Mesh3d[], products: readonly StepProductNode[], name: string, units: string = 'mm'): Glb {
  const k = METERS[units] ?? 0.001;
  const bin: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const materials: object[] = [];
  const outMeshes: object[] = [];
  const nodes: object[] = [];

  // 같은 배열 객체 → 같은 번호(자리끼리 함께 쓰는 정점 · 색인 · 색 배열)
  const ids = new Map<object, number>();
  const id = (o: object | undefined): number => {
    if (!o) return -1;
    let n = ids.get(o);
    if (n === undefined) ids.set(o, (n = ids.size));
    return n;
  };
  const once = <T>(memo: Map<string, T>, key: string, make: () => T): T => {
    let v = memo.get(key);
    if (v === undefined) memo.set(key, (v = make()));
    return v;
  };

  const accessor = (a: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, extra: object = {}): number => {
    const index = !(a instanceof Float32Array);
    bin.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: a.byteLength, target: index ? 34963 : 34962 });
    size += a.byteLength;
    if (size % 4) {
      bin.push(new Uint8Array(4 - (size % 4)));
      size += 4 - (size % 4);
    }
    accessors.push({ bufferView: bufferViews.length - 1, componentType: !index ? 5126 : a instanceof Uint16Array ? 5123 : 5125, count: index ? a.length : a.length / 3, type: index ? 'SCALAR' : 'VEC3', ...extra });
    return accessors.length - 1;
  };

  interface Geometry {
    position: number;
    /** 수가 아닌 좌표가 있는 정점(그 정점을 쓰는 삼각형은 뺀다) */
    bad: Uint8Array | null;
  }
  const geometries = new Map<string, Geometry>();
  /** 정점 좌표(m). bake면 그 행렬의 축 몫을 곱해 적는다 */
  const geometry = (m: Mesh3d, bake: M4 | null, key: string): Geometry =>
    once(geometries, key, () => {
      const P = m.positions;
      const out = new Float32Array(P.length);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      let bad: Uint8Array | null = null;
      for (let i = 0; i < P.length; i += 3) {
        const [x, y, z] = [P[i]!, P[i + 1]!, P[i + 2]!];
        for (let a = 0; a < 3; a++) {
          out[i + a] = (bake ? bake[a]! * x + bake[4 + a]! * y + bake[8 + a]! * z : P[i + a]!) * k;
          if (!Number.isFinite(out[i + a])) {
            out[i + a] = 0;
            (bad ??= new Uint8Array(P.length / 3))[i / 3] = 1;
          }
          min[a] = Math.min(min[a]!, out[i + a]!);
          max[a] = Math.max(max[a]!, out[i + a]!);
        }
      }
      return { position: accessor(out, { min, max }), bad };
    });

  const normalSets = new Map<string, number>();
  /** 단위 법선(Int8로 줄인 정점 4값이나 실수 3값). sign −1은 뒷면 것 */
  const normals = (m: Mesh3d, bake: M4 | null, key: string, sign: number): number | null => {
    const N = m.normals;
    const count = m.positions.length / 3;
    const step = N ? N.length / count : 0;
    if (!N || (step !== 3 && step !== 4)) return null;
    // 법선은 역전치 행렬로(여인수 × 행렬식 부호)
    const b = bake;
    const c = b && [b[5]! * b[10]! - b[6]! * b[9]!, b[6]! * b[8]! - b[4]! * b[10]!, b[4]! * b[9]! - b[5]! * b[8]!, b[2]! * b[9]! - b[1]! * b[10]!, b[0]! * b[10]! - b[2]! * b[8]!, b[1]! * b[8]! - b[0]! * b[9]!, b[1]! * b[6]! - b[2]! * b[5]!, b[2]! * b[4]! - b[0]! * b[6]!, b[0]! * b[5]! - b[1]! * b[4]!];
    const s = c && b[0]! * c[0]! + b[1]! * c[1]! + b[2]! * c[2]! < 0 ? -sign : sign;
    return once(normalSets, `${key}|${id(N)}|${sign}`, () => {
      const out = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        let [x, y, z] = [N[i * step]!, N[i * step + 1]!, N[i * step + 2]!];
        if (c) [x, y, z] = [c[0]! * x + c[3]! * y + c[6]! * z, c[1]! * x + c[4]! * y + c[7]! * z, c[2]! * x + c[5]! * y + c[8]! * z];
        const l = Math.hypot(x, y, z) * s;
        // 길이 없는 법선은 적을 수 없다 — 위쪽으로
        out.set(l && Number.isFinite(l) ? [x / l, y / l, z / l] : [0, 0, 1], i * 3);
      }
      return accessor(out);
    });
  };

  interface Piece {
    color: Rgba;
    indices: number;
  }
  const pieceSets = new Map<string, Piece[]>();
  /** 색마다 나눈 색인. back이면 뒷면 색(불투명도는 앞면 것 — 화면과 같게) */
  const pieces = (m: Mesh3d, g: Geometry, key: string, flip: boolean, back: ArrayLike<number> | null): Piece[] => {
    const tint = m.colors ? id(m.colors) : m.color.join();
    return once(pieceSets, `${key}|${id(m.indices)}|${tint}|${flip}|${back ? Array.from(back).join() : ''}`, () => {
      const I = m.indices;
      const at = (i: number): number => (I ? I[i]! : i);
      const n = triangles(m);
      const list: { color: Rgba; tris: number }[] = [];
      const byKey = new Map<string, number>();
      const of = new Int32Array(n).fill(-1);
      let last = -1;
      let lastKey = '';
      for (let t = 0; t < n; t++) {
        const [a, b, c] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)];
        if (g.bad && (g.bad[a] || g.bad[b] || g.bad[c])) continue;
        const paint = m.colors ? m.colors.subarray(a * 4, a * 4 + 4) : m.color;
        const color: Rgba = [unit((back ?? paint)[0]), unit((back ?? paint)[1]), unit((back ?? paint)[2]), unit(paint[3])];
        const ck = color.join();
        if (ck !== lastKey) {
          last = byKey.get(ck) ?? -1;
          if (last < 0) {
            byKey.set(ck, (last = list.length));
            list.push({ color, tris: 0 });
          }
          lastKey = ck;
        }
        of[t] = last;
        list[last]!.tris++;
      }
      // 색인은 그 꼴의 가장 큰 수(65535 등)를 쓰지 못한다
      const small = m.positions.length / 3 <= 65535;
      const arrays = list.map((x) => (small ? new Uint16Array(x.tris * 3) : new Uint32Array(x.tris * 3)));
      const fill = list.map(() => 0);
      for (let t = 0; t < n; t++) {
        const p = of[t]!;
        if (p < 0) continue;
        const a = arrays[p]!;
        const f = fill[p]!;
        a[f] = at(t * 3);
        a[f + 1] = at(t * 3 + (flip ? 2 : 1));
        a[f + 2] = at(t * 3 + (flip ? 1 : 2));
        fill[p] = f + 3;
      }
      return list.map((x, i) => ({ color: x.color, indices: accessor(arrays[i]!) }));
    });
  };

  const materialSet = new Map<string, number>();
  const material = (c: Rgba, doubleSided: boolean): number =>
    once(materialSet, `${c.join()}|${doubleSided}`, () => {
      const hex = c.slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0'));
      materials.push({
        name: `#${hex.join('')}${c[3] < 1 ? ` ${Math.round(c[3] * 100)}%` : ''}`,
        pbrMetallicRoughness: { baseColorFactor: [linear(c[0]), linear(c[1]), linear(c[2]), c[3]], metallicFactor: 0 },
        ...(c[3] < 1 ? { alphaMode: 'BLEND' } : {}),
        ...(doubleSided ? { doubleSided } : {}),
      });
      return materials.length - 1;
    });

  const meshSet = new Map<string, number>();
  const mesh = (m: Mesh3d, bake: M4 | null, label: string): number => {
    const key = `${id(m.positions)}${bake ? `*${Array.from(bake.subarray(0, 11)).join()}` : ''}`;
    // 닫힌 입체의 안쪽은 보이지 않는다(뷰어가 거울 자리만 양면으로 두는 것은 그리기 사정이라 닫힘으로 가린다)
    const open = !m.closed;
    const same = m.backColor && !m.colors && [0, 1, 2].every((a) => m.backColor![a] === m.color[a]);
    const back = open && m.backColor && !same ? m.backColor : null;
    return once(meshSet, `${key}|${id(m.indices)}|${id(m.normals)}|${m.colors ? id(m.colors) : m.color.join()}|${back?.join()}|${open}`, () => {
      const g = geometry(m, bake, key);
      const flip = !!bake && bake[0]! * (bake[5]! * bake[10]! - bake[6]! * bake[9]!) + bake[1]! * (bake[6]! * bake[8]! - bake[4]! * bake[10]!) + bake[2]! * (bake[4]! * bake[9]! - bake[5]! * bake[8]!) < 0;
      const side = (sign: number): object[] => {
        const n = normals(m, bake, key, sign);
        return pieces(m, g, key, sign < 0 !== flip, sign < 0 ? back : null).map((p) => ({ attributes: { POSITION: g.position, ...(n === null ? {} : { NORMAL: n }) }, indices: p.indices, material: material(p.color, open && !back) }));
      };
      const primitives = [...side(1), ...(back ? side(-1) : [])];
      if (!primitives.length) return -1;
      outMeshes.push({ ...(label ? { name: label } : {}), primitives });
      return outMeshes.length - 1;
    });
  };

  /** 자리 행렬(장면 단위) → 노드 칸(m). 단위 행렬이면 없음, 옮기기만 하면 translation */
  const place = (l: M4): object => {
    const t = [l[12]! * k, l[13]! * k, l[14]! * k].map((v) => Number(v.toPrecision(15)) + 0);
    const axes = Array.from(l, (v) => Number(v.toFixed(12)) + 0);
    const plain = [0, 1, 2, 4, 5, 6, 8, 9, 10].every((i) => axes[i] === (i % 5 ? 0 : 1));
    if (plain) return t.some((v) => v) ? { translation: t } : {};
    return { matrix: [axes[0], axes[1], axes[2], 0, axes[4], axes[5], axes[6], 0, axes[8], axes[9], axes[10], 0, ...t, 1] };
  };

  const left = new Map(meshes.filter(triangles).map((m) => [m.id, m]));
  /** 그물 하나의 노드(back = 부모 노드의 세계 행렬의 역) */
  const body = (m: Mesh3d, back: M4, label: string): { name?: string; mesh: number; translation?: number[]; matrix?: number[] } | null => {
    const l = mul(back, m.matrix ? Float64Array.from(m.matrix) : identity());
    const o = m.origin;
    if (o) for (let a = 0; a < 3; a++) l[12 + a]! += l[a]! * o[0] + l[4 + a]! * o[1] + l[8 + a]! * o[2];
    const bake = separable(l) ? null : l;
    const index = mesh(m, bake, label);
    if (index < 0) return null;
    const at = bake ? identity() : l;
    if (bake) at.set(l.subarray(12), 12);
    return { ...(label ? { name: label } : {}), mesh: index, ...place(at) };
  };
  /** 제품 마디 → 노드 번호(그 아래 담을 것이 없으면 null). frame = 부모 노드의 세계 행렬 */
  const visit = (p: StepProductNode, frame: M4, inverse: M4): number | null => {
    const world = p.matrix ? Float64Array.from(p.matrix) : identity();
    const local = mul(inverse, world);
    const own = separable(local) ? invert(world) : null;
    const [at, back] = own ? [world, own] : [frame, inverse];
    const label = p.name || p.productId;
    const bodies = p.meshIds.flatMap((x) => {
      const m = left.get(x);
      left.delete(x);
      const head = `${p.name} / `;
      return m ? (body(m, back, m.name?.startsWith(head) ? m.name.slice(head.length) : m.name || label) ?? []) : [];
    });
    const kids = p.children.flatMap((c) => visit(c, at, back) ?? []);
    if (!bodies.length && !kids.length) return null;
    const node = { ...(label ? { name: label } : {}), ...(own ? place(local) : {}) };
    // 그물 하나뿐인 부품은 그 노드에 바로 단다
    const [one] = bodies;
    if (bodies.length === 1 && !kids.length && !one!.translation && !one!.matrix) return nodes.push({ ...node, mesh: one!.mesh }) - 1;
    return nodes.push({ ...node, children: [...bodies.map((b) => nodes.push(b) - 1), ...kids] }) - 1;
  };
  const top = products.flatMap((p) => visit(p, identity(), identity()) ?? []);
  // 제품 나무에 없는 그물
  for (const m of left.values()) {
    const b = body(m, identity(), m.name ?? '');
    if (b) top.push(nodes.push(b) - 1);
  }
  nodes.push({ ...(name ? { name } : {}), rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], ...(top.length ? { children: top } : {}) });

  const has = (o: Record<string, object[]>): object => Object.fromEntries(Object.entries(o).filter(([, v]) => v.length));
  const doc = {
    asset: { version: '2.0', generator: 'OpenCAD STEP viewer' },
    scene: 0,
    scenes: [{ nodes: [nodes.length - 1] }],
    nodes,
    ...has({ meshes: outMeshes, materials, accessors, bufferViews }),
    ...(size ? { buffers: [{ byteLength: size }] } : {}),
  };
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const pad = (4 - (json.length % 4)) % 4;
  const total = 12 + 8 + json.length + pad + (size ? 8 + size : 0);
  // 길이 칸이 32비트다
  if (total > 0xffffffff) throw new Error('GLB는 4 GB까지만 만들 수 있습니다. 부품을 나눠 고른 것만 내보내십시오.');
  const words = (...v: number[]): Uint8Array<ArrayBuffer> => {
    const d = new DataView(new ArrayBuffer(v.length * 4));
    v.forEach((x, i) => d.setUint32(i * 4, x, true));
    return new Uint8Array(d.buffer);
  };
  return {
    parts: [words(0x46546c67, 2, total, json.length + pad, 0x4e4f534a), json, new Uint8Array(pad).fill(0x20), ...(size ? [words(size, 0x004e4942), ...bin] : [])],
    size: total,
  };
}
