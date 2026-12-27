// @vitest-environment jsdom
/**
 * 556차: GLB(glTF 2.0) 내보내기 — 앱 내보내기와 STL 변환 쪽. 되읽어(tests/glbRead.ts — 명세의 MUST도 본다) 같은 그물의 STL과 삼각형을 하나씩, 색 · 자리 · 나무는 손셈과 견준다.
 */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { createDoc } from '../../src/app/docmake';
import * as X from '../../src/app/export';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { stepToMeshFile } from '../../src/convert/meshjob';
import type { StepMeta, StepProductNode } from '../../src/scene';
import { readGlb, readStl, type Tri, unmatched } from '../glbRead';
import { cube, cylinder, type P3, StepText } from '../stepText';
import { makeZip } from '../zipText';

vi.stubGlobal('Blob', NodeBlob);
vi.stubGlobal('File', NodeFile);
afterAll(() => vi.unstubAllGlobals());

type Part = { pd: number; rep: number; origin: number };
const SR = 'SHAPE_REPRESENTATION';
const bytesOf = (g: ReturnType<typeof X.meshesToGlb>): Uint8Array => new Uint8Array(Buffer.concat(g.parts));
const glb = (meshes: readonly Mesh3d[], products: readonly StepProductNode[] = [], units = 'mm') => readGlb(bytesOf(X.meshesToGlb(meshes, products, '문서', units)), units === 'inch' ? 0.0254 : units === 'm' ? 1 : 0.001);
const parse = async (w: StepText) => {
  const { scene } = await parseStepFile('a.stp', w.bytes());
  return { scene, products: (scene.meta as unknown as StepMeta).products };
};
/** 면 법선이 점 차례(앞에서 반시계)와 같은 쪽인지 — 같지 않은 꼭짓점 수 */
const wrongSide = (tris: readonly Tri[]): number => {
  let bad = 0;
  for (const { at: p, normal: n } of tris) {
    const u = [p[3]! - p[0]!, p[4]! - p[1]!, p[5]! - p[2]!];
    const v = [p[6]! - p[0]!, p[7]! - p[1]!, p[8]! - p[2]!];
    const c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (let k = 0; k < 9; k += 3) if (!(c[0]! * n[k]! + c[1]! * n[k + 1]! + c[2]! * n[k + 2]! > 0)) bad++;
  }
  return bad;
};
const colorsOf = (tris: readonly Tri[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const t of tris) out[`${t.color.join(' ')}${t.two ? ' 양면' : ''}`] = (out[`${t.color.join(' ')}${t.two ? ' 양면' : ''}`] ?? 0) + 1;
  return out;
};
const box = (tris: readonly Tri[]): number[] => {
  const at = (k: number) => tris.flatMap((t) => [t.at[k]!, t.at[k + 3]!, t.at[k + 6]!]);
  return [...[0, 1, 2].map((k) => Math.min(...at(k))), ...[0, 1, 2].map((k) => Math.max(...at(k)))].map((v) => Math.round(v * 1e3) / 1e3 + 0);
};

/** 기계(판 1, 묶음 ×2(볼트 ×2)) — 볼트 색 (1, .6, 0), 한 자리만 덮은 색, 판은 반투명이고 면 하나만 다른 색(불투명) */
function machine(): StepText {
  const w = new StepText();
  const c = w.context();
  const boltBody = cube(w, 2).solid;
  const bolt = w.product('볼트', [boltBody], c);
  w.color(boltBody, [1, 0.6, 0]);
  const plateBody = cube(w, 10);
  const plate = w.product('판', [plateBody.solid], c);
  w.color(plateBody.solid, [0, 0, 1], 0.25);
  w.color(plateBody.faces[1]!, [0, 1, 0]);
  const at = (o: P3, z?: P3, x?: P3) => w.ax2(o, z, x);
  const p1 = at([1, 0, 0]);
  const p2 = at([0, 0, 5], [1, 0, 0], [0, 1, 0]);
  const sub = w.product('묶음', [p1, p2], c, SR);
  w.place(sub, bolt, p1, 'b1');
  const second = w.place(sub, bolt, p2, 'b2');
  const q = [at([0, 0, 0]), at([100, 0, 0]), at([0, 50, 0], [0, 0, 1], [0, 1, 0])];
  const root = w.product('기계', q, c, SR);
  w.place(root, plate, q[0]!, 'p');
  w.place(root, sub, q[1]!, 's1');
  w.place(root, sub, q[2]!, 's2');
  // 묶음 안 둘째 볼트 자리만 빨강(place의 관계는 자리 번호 + 2)
  const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${w.add('SURFACE_STYLE_FILL_AREA', `#${w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${w.add('COLOUR_RGB', `'',1.,0.,0.`)}`)})`)}`)})`)}`)})`);
  w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${psa}),#${bolt.rep},$,(#${second + 2})`);
  return w;
}

describe('556차 GLB: 자리 · 색 · 나무(손셈과 STL)', () => {
  it('여러 겹 조립: 삼각형은 STL과 하나씩 같고, 나무 · 색 · 나눠 쓴 그물은 손셈과 같다', async () => {
    const { scene, products } = await parse(machine());
    const got = glb(scene.meshes, products);
    expect(got.tris).toHaveLength(12 * 5);
    expect(unmatched(readStl(X.meshesToStl(scene.meshes)), got.tris.map((t) => t.at))).toBe(0);
    expect(wrongSide(got.tris)).toBe(0);
    // 볼트 그물은 둘(주황 · 빨강) — 넷이 나눠 쓰고 정점은 하나를 함께 쓴다
    expect(got.tree).toBe('문서(기계(판=0 묶음(볼트=1 볼트=2) 묶음(볼트=1 볼트=2)))');
    expect(got.doc.meshes[1]!.primitives[0]!.attributes).toEqual(got.doc.meshes[2]!.primitives[0]!.attributes);
    expect(got.doc.accessors.filter((a) => a.min)).toHaveLength(2);
    expect(colorsOf(got.tris)).toEqual({ '0 0 255 0.75': 10, '0 255 0 1': 2, '255 153 0 1': 24, '255 0 0 1': 24 });
    // 선형 색: 0.6 → ((0.6 + 0.055) / 1.055)^2.4
    expect(got.doc.materials.find((m) => m.name === '#ff9900')!.pbrMetallicRoughness.baseColorFactor[1]).toBeCloseTo(0.3185468, 6);
    // 둘째 묶음(0, 50, 0 · 90° 돌림)의 첫 볼트: x −2~0, y 51~53
    const orange = got.tris.filter((t) => t.color[1] === 153);
    expect([box(orange.slice(0, 12)), box(orange.slice(12))]).toEqual([[101, 0, 0, 103, 2, 2], [-2, 51, 0, 0, 53, 2]]);
    // 자리는 부모 기준 m: 묶음 (0.1, 0, 0) → 볼트 (0.001, 0, 0)
    expect(got.doc.nodes.filter((n) => n.translation).map((n) => [n.name, n.translation])).toEqual([['볼트', [0.001, 0, 0]], ['묶음', [0.1, 0, 0]], ['볼트', [0.001, 0, 0]]]);
  });

  it('단위: 인치 · m 파일은 그 길이의 m, 모르는 단위는 mm로 보고 알린다', () => {
    const tri: Mesh3d = { id: 'a', name: 'a', positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), color: [1, 1, 1, 1] };
    const x = (u: string) => glb([tri], [], u).doc.accessors[0]!.max![0]!;
    expect([x('inch'), x('m'), x('mm'), x('unknown')].map((v) => Number(v.toPrecision(6)))).toEqual([0.0254, 1, 0.001, 0.001]);
    expect(X.glbNotes('inch')).toEqual([]);
    const [note] = X.glbNotes('unknown');
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) expect(translate(note!, lang)).not.toMatch(/[가-힣]/);
  });

  it('거울 자리 · 비스듬히 늘어난 자리 · 원점에서 먼 묶음: 앞뒤와 자리가 STL과 같고, 거울은 그물을 나눠 쓴다', async () => {
    const w = new StepText();
    w.product('p', [cube(w, 3, [1, 2, 3]).solid], w.context());
    const { scene } = await parse(w);
    const [{ ...m }] = scene.meshes as [Mesh3d];
    m.name = 'p';
    const put = (id: string, matrix: number[], more: Partial<Mesh3d> = {}): Mesh3d => ({ ...m, id, matrix: Float64Array.from(matrix), ...more });
    const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 20, 0, 0, 1];
    const list = [
      { ...m },
      put('거울', mirror, { doubleSided: true }),
      // 45° 돈 뒤 x만 두 배로 — 축이 수직이 아니다
      put('비스듬', [Math.SQRT2, Math.SQRT1_2, 0, 0, -Math.SQRT2, Math.SQRT1_2, 0, 0, 0, 0, 1, 0, 40, 0, 0, 1]),
      put('거울 비스듬', [Math.SQRT2, Math.SQRT1_2, 0, 0, -Math.SQRT2, Math.SQRT1_2, 0, 0, 0, 0, -1, 0, 60, 0, 0, 1]),
      put('먼 묶음', [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], { origin: [200, 300, 400] }),
    ];
    const got = glb(list);
    expect(unmatched(readStl(X.meshesToStl(list)), got.tris.map((t) => t.at))).toBe(0);
    expect(wrongSide(got.tris)).toBe(0);
    expect(colorsOf(got.tris)).toEqual({ [Object.keys(colorsOf(got.tris))[0]!]: 60 });
    expect(got.tree).toBe('문서(p=0 p=0 p=1 p=2 p=0)');
    // 제품 마디가 거울 · 비스듬해도(그 아래 자리는 마디 기준) 같다
    const products = list.map((x) => ({ name: x.id, productId: '', meshIds: [x.id], children: [], ...(x.matrix ? { matrix: Array.from(x.matrix) } : {}) }));
    const nested = [{ name: '위', productId: '', meshIds: [], children: products, matrix: list[2]!.matrix ? Array.from(list[2]!.matrix) : [] }, { name: '빈 마디', productId: '', meshIds: ['없음'], children: [] }];
    const tree = glb(list, nested);
    expect(unmatched(readStl(X.meshesToStl(list)), tree.tris.map((t) => t.at))).toBe(0);
    expect(wrongSide(tree.tris)).toBe(0);
    expect(tree.tree).not.toContain('빈 마디');
  });

  it('앞뒤 색이 다른 열린 면은 한쪽 재질 둘(뒤는 법선까지 반대), 닫힌 입체는 한쪽, 열린 면은 양면', () => {
    const base: Mesh3d = { id: 'a', name: 'a', positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), normals: new Int8Array([0, 0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0]), indices: new Uint32Array([0, 1, 2]), color: [1, 0, 0, 0.5] };
    const got = glb([{ ...base, backColor: [0, 0, 1, 1] }, { ...base, id: 'b', color: [1, 0, 0, 1] }, { ...base, id: 'c', closed: true, color: [0, 1, 0, 1], backColor: [0, 0, 1, 1] }]);
    expect(colorsOf(got.tris)).toEqual({ '255 0 0 0.5': 1, '0 0 255 0.5': 1, '255 0 0 1 양면': 1, '0 255 0 1': 1 });
    expect(got.tris.slice(0, 2).map((t) => t.normal.slice(0, 3).map((v) => Math.round(v * 1e6) / 1e6 + 0))).toEqual([[0, 0, 1], [0, 0, -1]]);
    expect(wrongSide(got.tris)).toBe(0);
  });

  it('수가 아닌 좌표를 쓰는 삼각형은 빼고, 정점 65,536개부터 32비트 색인', () => {
    const bad = glb([{ id: 'a', name: 'a', positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, NaN, 1, 1]), indices: new Uint32Array([0, 1, 2, 1, 2, 3]), color: [1, 1, 1, 1] }]);
    expect(bad.tris).toHaveLength(1);
    const kind = (n: number) => {
      const g = X.meshesToGlb([{ id: 'a', name: 'a', positions: new Float32Array(n * 3).fill(1), indices: new Uint32Array([0, 1, n - 1]), color: [1, 1, 1, 1] }], [], '');
      return (JSON.parse(Buffer.from(g.parts[1]!).toString()) as { accessors: { componentType: number }[] }).accessors[1]!.componentType;
    };
    expect([kind(65535), kind(65536)]).toEqual([5123, 5125]);
  });
});

describe('556차 GLB: 변환 쪽과 앱', () => {
  it('변환 쪽: 앱 삼각형(STL)과 같고 결과 단위는 m, 숨긴 형상은 빼고 알린다. 조립과 부품 파일을 묶은 ZIP도 이은 나무로', async () => {
    const w = machine();
    const [stl, out] = [await stepToMeshFile('기계.stp', w.bytes(), 'stl'), await stepToMeshFile('기계.stp', w.bytes(), 'glb')];
    const got = readGlb(out.data);
    expect([out.units, out.triangles, out.warnings, unmatched(readStl(stl.data), got.tris.map((t) => t.at))]).toEqual(['m', 60, undefined, 0]);
    expect(got.tree).toMatch(/^기계\(기계\(판=0 /);

    const h = new StepText();
    const c = h.context();
    const gone = cube(h, 5).solid;
    h.product('보임', [cube(h, 4).solid, gone], c);
    h.add('INVISIBILITY', `(#${h.add('STYLED_ITEM', `'',(#${h.add('PRESENTATION_STYLE_ASSIGNMENT', '($)')}),#${gone}`)})`);
    const part = await stepToMeshFile('h.stp', h.bytes(), 'glb');
    expect([box(readGlb(part.data).tris), part.warnings]).toEqual([[0, 0, 0, 4, 4, 4], ['파일이 숨긴 형상 · 레이어(INVISIBILITY)는 넣지 않았습니다']]);

    const p = new StepText();
    p.product('볼트', [cube(p, 1).solid], p.context('inch'));
    const a = new StepText();
    const ac = a.context();
    const away = a.product('볼트', [], ac, SR);
    const file = a.add('DOCUMENT_FILE', `'bolt.stp','','',#${a.add('DOCUMENT_TYPE', `''`)},'',$`);
    a.add('APPLIED_EXTERNAL_IDENTIFICATION_ASSIGNMENT', `'bolt.stp',#${a.add('IDENTIFICATION_ROLE', `'external document id and location',$`)},#${a.add('EXTERNAL_SOURCE', `IDENTIFIER('bolt.stp')`)},(#${file})`);
    a.add('PROPERTY_DEFINITION_REPRESENTATION', `#${a.add('PROPERTY_DEFINITION', `'external definition','',#${file}`)},#${away.rep}`);
    a.add('APPLIED_DOCUMENT_REFERENCE', `#${file},'',(#${away.pd})`);
    const at = [a.ax2([20, 0, 0]), a.ax2([60, 0, 0])];
    const root: Part = a.product('조립', at, ac, SR);
    at.forEach((x, i) => a.place(root, away, x, `b${i}`));
    const joined = readGlb((await stepToMeshFile('묶음.zip', makeZip([{ name: 'a.stp', data: a.bytes() }, { name: 'bolt.stp', data: p.bytes() }]), 'glb')).data);
    expect([joined.tree, box(joined.tris)]).toEqual(['묶음(조립(볼트=0 볼트=0))', [20, 0, 0, 85.4, 25.4, 25.4]]);
  });

  it('앱: 보이는 것 · 고른 것만, 분해 · 단면 · 화면 색은 담지 않는다고 말한다. 방문 통계에는 남기지 않는다', async () => {
    const res = await parseStepFile('기계.stp', machine().bytes());
    packSceneNormals(res.scene);
    const d = createDoc('기계.stp', 1, res);
    const off = new Set<string>();
    const out: { tris: Tri[]; tree: string; name: string; note: string[] }[] = [];
    let file: { blob: Blob; name: string } | null = null;
    const app = {
      doc: d,
      viewer: { isVisible: (id: string) => !off.has(id), section: null as object | null },
      partColors: false,
      ent: { safeFileName: (s: string, t: string) => s + t, leftOut: () => [], partialNote: () => null, partialTail: () => '' },
      exporter: () => Promise.resolve(X),
      deliver: (blob: Blob, name: string) => ((file = { blob, name }), Promise.resolve('saved')),
      toast: (m: string | string[]) => void note.push(...[m].flat()),
    };
    let note: string[] = [];
    const run = async (which: 'visible' | 'selected') => {
      note = [];
      await (StepApp.prototype as unknown as { exportMesh(this: unknown, f: string, w: string): Promise<void> }).exportMesh.call(app, 'glb', which);
      const { tris, tree } = readGlb(await file!.blob.arrayBuffer());
      expect(file!.blob.type).toBe('model/gltf-binary');
      out.push({ tris, tree, name: file!.name, note });
      return out.at(-1)!;
    };
    const all = await run('visible');
    expect([all.name, all.note, unmatched(readStl(X.meshesToStl(d.scene.meshes)), all.tris.map((t) => t.at)), wrongSide(all.tris)]).toEqual(['기계.glb', ['GLB로 내보냈습니다: 메시 5개 · 삼각형 60개 · 단위 m.'], 0, 0]);
    // 판을 끄고 분해 · 단면 · 불투명도를 켜면
    const plate = d.products[0]!.children[0]!.meshIds[0]!;
    off.add(plate);
    d.explode = 0.5;
    d.opacity.set('볼트', 0.3);
    app.viewer.section = {};
    const some = await run('visible');
    expect([some.tree, box(some.tris), some.note.length]).toEqual(['기계(기계(묶음(볼트=0 볼트=1) 묶음(볼트=0 볼트=1)))', [-2, 0, 0, 103, 53, 7], 4]);
    expect(some.tris.every((t) => t.color[3] === 1)).toBe(true);
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) for (const t of some.note) expect(translate(t, lang)).not.toMatch(/[가-힣]/);
    // 둘째 묶음만 고르면 그 위 나무와 자리는 그대로
    d.selKey = '0/2';
    const one = await run('selected');
    expect([one.name, one.tree, box(one.tris)]).toEqual(['기계-selection.glb', '기계(기계(묶음(볼트=0 볼트=1)))', [-2, 50, 0, 0, 53, 7]]);
  });

  it('둥근 면: 줄인 법선(앱)으로도 법선은 축에서 바깥, 삼각형은 STL과 같다', async () => {
    const w = new StepText();
    w.product('축', [cylinder(w, 5, 20)], w.context());
    const { scene, products } = await parse(w);
    packSceneNormals(scene);
    const got = glb(scene.meshes, products);
    expect(unmatched(readStl(X.meshesToStl(scene.meshes)), got.tris.map((t) => t.at))).toBe(0);
    for (const t of got.tris)
      for (let k = 0; k < 9; k += 3) {
        const r = Math.hypot(t.normal[k]!, t.normal[k + 1]!);
        if (r > 0.5) expect((t.normal[k]! * t.at[k]! + t.normal[k + 1]! * t.at[k + 1]!) / (r * Math.hypot(t.at[k]!, t.at[k + 1]!))).toBeGreaterThan(0.9999);
      }
  });
});
