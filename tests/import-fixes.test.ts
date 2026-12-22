import { emptyReason } from '../src/app/protocol';
import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../src/index';
import { cube, r, StepText, type P3 } from './stepText';

/** 면·입체 색 양식(PRESENTATION_STYLE_ASSIGNMENT) */
function fillStyle(w: StepText, rgb: P3): number {
  const c = w.add('COLOUR_RGB', `'',${rgb.map(r).join(',')}`);
  const fc = w.add('FILL_AREA_STYLE_COLOUR', `'',#${c}`);
  const fs = w.add('FILL_AREA_STYLE', `'',(#${fc})`);
  const sfa = w.add('SURFACE_STYLE_FILL_AREA', `#${fs}`);
  const sss = w.add('SURFACE_SIDE_STYLE', `'',(#${sfa})`);
  const ssu = w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${sss}`);
  return w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${ssu})`);
}

describe('활꼴 면(짧은 호 + 현)', () => {
  it('처진 높이가 허용 오차보다 작은 호도 두 토막 이상으로 나눠 면이 삼각화된다(실패 면 없음)', () => {
    // 반지름 12.975 원의 활꼴: 현 반 길이 0.805, 처진 높이 ≈ 0.025 — 현 허용 오차 0.13(큰 조립의 실제 값)보다 작다
    const w = new StepText();
    const ctx = w.context();
    const R = 12.975;
    const hx = 0.805062111016913;
    const y = Math.sqrt(R * R - hx * hx);
    const A = w.vertex([hx, y, 0]);
    const B = w.vertex([-hx, y, 0]);
    const arc = w.edge(A, B, w.circle([0, 0, 0], R, [0, 0, 1], [-1, 0, 0]));
    const chord = w.edge(B, A, w.line([-hx, y, 0], [hx, y, 0]));
    const face = w.face([w.bound(w.loop([w.oe(arc, true), w.oe(chord, true)]))], w.plane([0, 0, 0]));
    const shell = w.add('OPEN_SHELL', `'',(#${face})`);
    w.product('sliver', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes(), { chordTolerance: 0.13 });
    const st = (s.meta as unknown as StepMeta).stats;
    expect(st.failedFaces).toBe(0);
    expect(st.triangles).toBeGreaterThan(0);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('자리별 색 덮어쓰기(CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM)', () => {
  it('표현을 가리키고 자리 변환 관계를 context로 둔 덮어쓰기는 그 자리에만 칠한다', () => {
    const w = new StepText();
    const ctx = w.context();
    const solid = cube(w, 2).solid;
    const base = w.color(solid, [0, 0, 1]);
    const part = w.product('part', [solid], ctx);
    const g1 = w.ax2([0, 0, 0]);
    const g2 = w.ax2([5, 0, 0]);
    const root = w.product('asm', [g1, g2], ctx, 'SHAPE_REPRESENTATION');
    w.place(root, part, g1, 'part-1');
    const n2 = w.place(root, part, g2, 'part-2');
    // place: NAUO, ITEM_DEFINED_TRANSFORMATION, 표현 관계(복합) 차례
    const rel2 = n2 + 2;
    w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${fillStyle(w, [1, 0, 0])}),#${part.rep},#${base},(#${rel2})`);
    const s = stepToScene(w.bytes());
    expect(s.meshes).toHaveLength(2);
    expect(s.meshes[0]!.color.slice(0, 3)).toEqual([0, 0, 1]);
    expect(s.meshes[1]!.color.slice(0, 3)).toEqual([1, 0, 0]);
  });

  it('형상 항목을 가리키고 사상 항목을 context로 둔 덮어쓰기도 그 자리에만, 다른 자리는 파일 색 그대로', () => {
    const w = new StepText();
    const ctx = w.context();
    const solid = cube(w, 5).solid;
    w.color(solid, [0, 1, 0]);
    const src = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'src',(#${solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
    const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${src}`);
    const m1 = w.add('MAPPED_ITEM', `'m1',#${map},#${w.ax2([0, 0, 0])}`);
    const m2 = w.add('MAPPED_ITEM', `'m2',#${map},#${w.ax2([10, 0, 0])}`);
    w.product('asm', [m1, m2], ctx, 'SHAPE_REPRESENTATION');
    w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${fillStyle(w, [1, 1, 0])}),#${solid},$,(#${m1})`);
    const s = stepToScene(w.bytes());
    expect(s.meshes).toHaveLength(2);
    expect(s.meshes[0]!.color.slice(0, 3)).toEqual([1, 1, 0]);
    expect(s.meshes[1]!.color.slice(0, 3)).toEqual([0, 1, 0]);
  });

  it('552차 면 하나를 가리킨 덮어쓰기는 그 자리의 그 면만 — 몸 전체 덮어쓰기 · 파일의 면 색보다 앞서고, 투명도만 바꾸면 색은 그대로', () => {
    const w = new StepText();
    const ctx = w.context();
    const c = cube(w, 10);
    const base = w.color(c.solid, [0, 0, 1]);
    w.color(c.faces[3]!, [0, 1, 0]);
    const part = w.product('part', [c.solid], ctx);
    const at = [0, 20, 40, 60, 80].map((x) => w.ax2([x, 0, 0]));
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    const use = at.map((a, i) => w.place(root, part, a, `p-${i}`));
    const over = (style: number, item: number, i: number): number => w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${style}),#${item},#${base},(#${use[i]})`);
    const red = fillStyle(w, [1, 0, 0]);
    over(red, c.faces[1]!, 1);
    over(red, c.faces[1]!, 2);
    // 자리 3: 몸 전체는 노랑, 면 하나만 빨강
    over(fillStyle(w, [1, 1, 0]), c.solid, 3);
    over(red, c.faces[1]!, 3);
    // 자리 4: 초록 면을 반투명하게만
    const clear = w.add('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', `.NORMAL_SHADING.,$,(#${w.add('SURFACE_STYLE_TRANSPARENT', '0.75')})`);
    over(w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${clear})`)}`)})`), c.faces[3]!, 4);
    const s = stepToScene(w.bytes());
    const meta = s.meta as unknown as { faceTables: { stepIds: Uint32Array; triStart: Uint32Array }[]; meshFaceTable: number[] };
    /** 그물마다 면 1(덮어쓴 면) · 면 3(파일의 초록 면) · 면 0의 색 — 면의 정점 모두가 같은 색인지도 */
    const colors = s.meshes.map((m, k) => {
      const t = meta.faceTables[meta.meshFaceTable[k]!]!;
      return [1, 3, 0].map((f) => {
        const i = [...t.stepIds].indexOf(c.faces[f]!);
        const all = new Set([...m.indices!.slice(t.triStart[i]! * 3, t.triStart[i + 1]! * 3)].map((v) => (m.colors ? [...m.colors.slice(v * 4, v * 4 + 4)] : m.color).join()));
        return [...all].join('|');
      });
    });
    const [B, G, R, Y] = ['0,0,1,1', '0,1,0,1', '1,0,0,1', '1,1,0,1'];
    expect(colors).toEqual([[B, G, B], [R, G, B], [R, G, B], [R, Y, Y], [B, '0,1,0,0.25', B]]);
    // 같은 덮어쓰기를 한 자리끼리는 정점 색 하나를 나눠 쓴다
    expect(s.meshes[2]!.colors).toBe(s.meshes[1]!.colors);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('552차 몸의 투명도만 덮어쓴 자리는 파일의 면 색도 함께 비친다 — 다른 자리는 그대로', () => {
    const w = new StepText();
    const ctx = w.context();
    const c = cube(w, 10);
    const base = w.color(c.solid, [0, 0, 1]);
    w.color(c.faces[3]!, [0, 1, 0]);
    const part = w.product('part', [c.solid], ctx);
    const at = [0, 20].map((x) => w.ax2([x, 0, 0]));
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    const use = at.map((a, i) => w.place(root, part, a, `p-${i}`));
    const clear = w.add('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', `.NORMAL_SHADING.,$,(#${w.add('SURFACE_STYLE_TRANSPARENT', '0.75')})`);
    const style = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${clear})`)}`)})`);
    w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${style}),#${c.solid},#${base},(#${use[1]})`);
    const s = stepToScene(w.bytes());
    const kinds = s.meshes.map((m) => [...new Set(Array.from({ length: m.colors!.length / 4 }, (_, i) => [...m.colors!.slice(i * 4, i * 4 + 4)].join()))].sort());
    expect(kinds).toEqual([['0,0,1,1', '0,1,0,1'], ['0,0,1,0.25', '0,1,0,0.25']]);
  });

  it('553차 한 자리에 덮어쓰기가 겹치면 더 좁게 가리킨 것이 앞선다(파일 차례와 상관없이) — 투명도만 덮어쓴 것은 바깥 덮어쓰기의 색 위에', () => {
    for (const flip of [false, true]) {
      const w = new StepText();
      const ctx = w.context();
      const solid = cube(w, 10).solid;
      const base = w.color(solid, [0, 0, 1]);
      const part = w.product('part', [solid], ctx);
      const a = [0, 20, 40].map((x) => w.ax2([x, 0, 0]));
      const sub = w.product('sub', a, ctx, 'SHAPE_REPRESENTATION');
      const inner = a.map((x, i) => w.place(sub, part, x, `u${i}`));
      const b = [0, 50].map((y) => w.ax2([0, y, 0]));
      const root = w.product('asm', b, ctx, 'SHAPE_REPRESENTATION');
      const outer = b.map((x, i) => w.place(root, sub, x, `v${i}`));
      const clear = w.add('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', `.NORMAL_SHADING.,$,(#${w.add('SURFACE_STYLE_TRANSPARENT', '0.75')})`);
      const glass = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${clear})`)}`)})`);
      const over = (style: number, uses: number[]) => (): number => w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${style}),#${solid},#${base},(${uses.map((x) => `#${x}`).join()})`);
      // 둘째 묶음 전체는 빨강, 그 가운데 둘째 부품은 노랑, 셋째는 반투명하게만. 바깥 쓰임은 자리 변환 관계까지 적어도 자리 하나로 센다
      const list = [over(fillStyle(w, [1, 0, 0]), [outer[1]!, outer[1]! + 2]), over(fillStyle(w, [1, 1, 0]), [outer[1]!, inner[1]!]), over(glass, [outer[1]!, inner[2]!])];
      for (const f of flip ? list.reverse() : list) f();
      expect(stepToScene(w.bytes()).meshes.map((m) => [...m.color].join())).toEqual(['0,0,1,1', '0,0,1,1', '0,0,1,1', '1,0,0,1', '1,1,0,1', '1,0,0,0.25']);
    }
  });

  it('context가 어느 자리 길에도 없는 것(표현·묶음 등)이면 예전처럼 항목 전체에, 섞여 있으면 길에 있는 것만 맞춘다', () => {
    const build = (ctxOf: (w: StepText, m1: number, src: number) => string) => {
      const w = new StepText();
      const ctx = w.context();
      const solid = cube(w, 5).solid;
      w.color(solid, [0, 1, 0]);
      const src = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'src',(#${solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
      const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${src}`);
      const m1 = w.add('MAPPED_ITEM', `'m1',#${map},#${w.ax2([0, 0, 0])}`);
      const m2 = w.add('MAPPED_ITEM', `'m2',#${map},#${w.ax2([10, 0, 0])}`);
      w.product('asm', [m1, m2], ctx, 'SHAPE_REPRESENTATION');
      w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${fillStyle(w, [1, 1, 0])}),#${solid},$,(${ctxOf(w, m1, src)})`);
      return stepToScene(w.bytes()).meshes.map((m) => m.color.slice(0, 3));
    };
    // 표현(REPRESENTATION)과 묶음(GROUP)을 context로: 두 자리 모두
    expect(build((_, __, src) => `#${src}`)).toEqual([
      [1, 1, 0],
      [1, 1, 0],
    ]);
    expect(build((w) => `#${w.add('GROUP', `'g',$`)}`)).toEqual([
      [1, 1, 0],
      [1, 1, 0],
    ]);
    // 사상 항목 + 표현: 사상 항목 자리에만
    expect(build((_, m1, src) => `#${m1},#${src}`)).toEqual([
      [1, 1, 0],
      [0, 1, 0],
    ]);
  });
});

describe('549차: 파일이 숨긴 표현 · 자리(INVISIBILITY — ISO 10303-46 invisible_item: 주석 묶음 · 레이어 · 표현 · 양식 항목)', () => {
  /** 뿌리 조립에 판(0) · 조립품(50 — 못을 두 번) · 판(100)을 놓은 파일에서 hide가 돌려준 것을 숨기고 보이는 그물 이름 · 자리를 */
  const shown = (hide: (x: { w: StepText; plate: number; nail: number; nailSolid: number; sub: number; root: number; at: number[]; base: number }) => number | null) => {
    const w = new StepText();
    const ctx = w.context();
    const solid = cube(w, 5, [0, 0, 0], '').solid;
    const nailSolid = cube(w, 2, [0, 0, 0], '').solid;
    const base = w.color(solid, [0, 0, 1]);
    const plate = w.product('판', [solid, w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([9, 0, 0])})`)})`)], ctx);
    const nail = w.product('못', [nailSolid], ctx);
    const g = [0, 10].map((x) => w.ax2([x, 0, 0]));
    const sub = w.product('조립품', g, ctx, 'SHAPE_REPRESENTATION');
    const at = g.map((q, i) => w.place(sub, nail, q, `못-${i + 1}`));
    const G = [0, 50, 100].map((x) => w.ax2([x, 0, 0]));
    const root = w.product('뿌리', G, ctx, 'SHAPE_REPRESENTATION');
    [plate, sub, plate].forEach((p, i) => at.push(w.place(root, p, G[i]!, `자리-${i + 1}`)));
    const id = hide({ w, plate: plate.rep, nail: nail.rep, nailSolid, sub: sub.rep, root: root.rep, at, base });
    if (id) w.add('INVISIBILITY', `(#${id})`);
    const s = stepToScene(w.bytes());
    const names = (nodes: StepMeta['products']): number => nodes.reduce((n, x) => n + 1 + names(x.children), 0);
    // 숨겨도 모델 트리의 마디 여섯(뿌리 · 판 둘 · 조립품 · 못 둘)은 그대로
    expect(names((s.meta as unknown as StepMeta).products)).toBe(6);
    return [...s.meshes.map((m) => `${m.name}@${m.matrix?.[12] ?? 0}`), ...(s.lines.length ? [`선 ${s.lines.length}`] : [])];
  };

  it('표현을 숨기면 그 부품이 놓인 자리 모두(선 형상도), 조립의 표현이면 그 아래 부품까지, 자리별 덮어쓰기를 숨기면 그 자리만', () => {
    const over = (w: StepText, item: number, base: number, nauo: number) => w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${fillStyle(w, [1, 0, 0])}),#${item},#${base},(#${nauo})`);
    const all = ['판@0', '못@50', '못@60', '판@100', '선 2'];
    expect(shown(() => null)).toEqual(all);
    expect(shown(({ plate }) => plate)).toEqual(['못@50', '못@60']);
    expect(shown(({ nail }) => nail)).toEqual(['판@0', '판@100', '선 2']);
    expect(shown(({ sub }) => sub)).toEqual(['판@0', '판@100', '선 2']);
    expect(shown(({ w, plate, base, at }) => over(w, plate, base, at[4]!))).toEqual(['판@0', '못@50', '못@60', '선 1']);
    expect(shown(({ w, nailSolid, base, at }) => over(w, nailSolid, base, at[0]!))).toEqual(['판@0', '못@60', '판@100', '선 2']);
    expect(shown(({ w, sub, base, at }) => over(w, sub, base, at[3]!))).toEqual(['판@0', '판@100', '선 2']);
    // 맥락이 이 파일의 자리로 풀리지 않으면(제도 보기) 숨기지 않는다
    expect(shown(({ w, plate, base }) => over(w, plate, base, w.add('DRAUGHTING_MODEL', `'',(),$`)))).toEqual(all);
    // 양식 항목(입체)은 전처럼 그 입체만 — 선은 남는다
    expect(shown(({ base }) => base)).toEqual(['못@50', '못@60', '선 2']);
    // 뿌리째 숨기면 아무것도 — 숨긴 입체를 제품 구조 밖 형상으로 원점에 그리지 않는다
    expect(shown(({ root }) => root)).toEqual([]);
  });

  it('형상을 모두 숨긴 파일은 「형상이 없는 파일」이 아니라 숨겼다고 알린다', () => {
    const HIDDEN = '파일이 형상을 모두 숨겨 두어 그릴 것이 없다(INVISIBILITY)';
    /** 부품 둘 가운데 앞의 hide개를 숨긴 파일 */
    const open = (hide: number) => {
      const w = new StepText();
      const ctx = w.context();
      const parts = ['판', '못'].map((n) => w.product(n, [cube(w, 5).solid], ctx));
      for (const p of parts.slice(0, hide)) w.add('INVISIBILITY', `(#${p.rep})`);
      return stepToScene(w.bytes());
    };
    expect(emptyReason(open(2))).toBe(HIDDEN);
    // 하나라도 보이면 알리지 않는다
    expect([0, 1].map((n) => [open(n).meshes.length, (open(n).warnings ?? []).includes(HIDDEN)])).toEqual([[2, false], [1, false]]);
  });

  it('사상 항목의 양식을 숨기면 그 자리만, 원천 표현을 숨기면 사상한 자리 모두', () => {
    const build = (pick: (m: number[], src: number) => number) => {
      const w = new StepText();
      const ctx = w.context();
      const src = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'src',(#${cube(w, 5).solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
      const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${src}`);
      const m = [0, 10].map((x) => w.add('MAPPED_ITEM', `'',#${map},#${w.ax2([x, 0, 0])}`));
      w.product('asm', m, ctx, 'SHAPE_REPRESENTATION');
      const id = pick(m, src);
      w.add('INVISIBILITY', `(#${id === src ? id : w.color(id, [1, 0, 0])})`);
      return stepToScene(w.bytes()).meshes.map((x) => x.matrix?.[12] ?? 0);
    };
    expect(build((m) => m[1]!)).toEqual([0]);
    expect(build((m) => m[0]!)).toEqual([10]);
    expect(build((_, src) => src)).toEqual([]);
  });
});

describe('551차: 파일이 숨긴 형상도 그리는 선택(StepOptions.hidden)', () => {
  /** 뿌리 아래 판(선 형상도) · 못 둘 · 축 — pick이 고른 표현을 숨긴다. 못은 저만 든 레이어 「못」, 축은 레이어 「축」에 */
  const file = (pick: (p: { pd: number; rep: number }[]) => number[], lone = false) => {
    const w = new StepText();
    const ctx = w.context();
    const line = w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([9, 0, 0])})`)})`);
    const nail = cube(w, 2).solid;
    const shaft = cube(w, 3).solid;
    const parts = [w.product('판', [cube(w, 5).solid, line], ctx), w.product('못', [nail], ctx), w.product('축', [shaft], ctx)];
    const G = [0, 20, 40, 60].map((x) => w.ax2([x, 0, 0]));
    const root = w.product('뿌리', G, ctx, 'SHAPE_REPRESENTATION');
    [parts[0]!, parts[1]!, parts[1]!, parts[2]!].forEach((p, i) => w.place(root, p, G[i]!, `자리-${i + 1}`));
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'못','',(#${nail})`);
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'축','',(#${shaft})`);
    if (lone) cube(w, 7, [0, 100, 0]);
    const ids = pick(parts);
    if (ids.length) w.add('INVISIBILITY', `(${ids.map((x) => `#${x}`).join(',')})`);
    return w.bytes();
  };
  const open = (b: Uint8Array, hidden = false) => {
    const s = stepToScene(b, { hidden });
    const meta = s.meta as unknown as StepMeta;
    const mesh = (m: (typeof s.meshes)[number]) => ({ name: m.name, at: m.matrix?.[12] ?? 0, color: m.color, positions: [...m.positions], indices: [...(m.indices ?? [])], closed: m.closed });
    return { s, meta, meshes: s.meshes.map(mesh), ids: [...s.meshes, ...s.lines].map((x) => x.id), gone: meta.products[0]!.children.map((c) => c.hidden) };
  };

  it('숨기지 않은 파일과 같은 그물 · 자리 · 선이 나오고, 그리지 않은 판에 있던 것의 id는 그대로, 숨긴 수도 그대로', () => {
    const none = open(file(() => []));
    const b = file((p) => [p[0]!.rep, p[1]!.rep]);
    const off = open(b);
    const on = open(b, true);
    expect(none.ids).toEqual(['step-1', 'step-2', 'step-3', 'step-4', 'step-line-1']);
    expect(off.ids).toEqual(['step-1']);
    expect(off.meshes.map((m) => m.at)).toEqual([60]);
    // 판 → h1(그물) · h2(그 표현의 선 묶음), 못 둘 → h3 · h4, 축은 그리지 않은 판과 같은 step-1
    expect(on.ids).toEqual(['step-h1', 'step-h3', 'step-h4', 'step-1', 'step-line-h2']);
    expect(on.meshes).toEqual(none.meshes);
    expect([...on.s.lines[0]!.positions]).toEqual([...none.s.lines[0]!.positions]);
    expect(on.s.bounds).toEqual(none.s.bounds);
    expect([off.gone, on.gone]).toEqual([[1, 1, 1, undefined], [1, 1, 1, undefined]]);
    expect([none, off, on].map((x) => x.meta.hiddenShown)).toEqual([undefined, undefined, 'some']);
    // 숨긴 것만 든 레이어는 그렸을 때만 목록에
    expect([off, on].map((x) => x.meta.layers!.map((l) => [l.name, l.meshIds]))).toEqual([[['축', ['step-1']]], [['못', ['step-h3', 'step-h4']], ['축', ['step-1']]]]);
    // 숨긴 것이 없는 파일에 켜도 같다
    const same = open(file(() => []), true);
    expect([same.ids, same.meshes, same.gone, same.meta.hiddenShown]).toEqual([none.ids, none.meshes, none.gone, undefined]);
  });

  it('모두 숨긴 파일이면 all, 숨긴 것 밖의 홀로 있는 입체는 켜도 그대로 보인다', () => {
    const all = open(file((p) => p.map((x) => x.rep)), true);
    expect([all.meta.hiddenShown, all.meshes.length, all.s.lines.length]).toEqual(['all', 4, 1]);
    const b = file((p) => p.map((x) => x.rep), true);
    expect(open(b).ids).toEqual(['step-1']);
    const on = open(b, true);
    expect([on.meta.hiddenShown, on.meshes.length, on.ids.includes('step-1')]).toEqual(['some', 5, true]);
  });
});
