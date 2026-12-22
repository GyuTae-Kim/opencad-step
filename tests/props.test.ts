import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../src/index';
import { createDoc, productAt, stepProducts } from '../src/app/doc';
import { Fmt } from '../src/app/display';
import { nodePath, partRows, pathText, placementOf } from '../src/app/partinfo';
import { physProps } from '../src/app/physics';
import { sampleStepBytes } from '../src/app/sample';
import { StepFile } from '../src/part21';
import { densityKgM3, readProductProps } from '../src/props';
import { cube, StepText } from './stepText';

describe('제품 속성(설명·재질·밀도·사용자 속성)', () => {
  it('PROPERTY_DEFINITION → 표현 항목, 밀도는 단위를 따라 kg/m³', () => {
    const w = new StepText();
    const ctx = w.context();
    const p = w.product('part', [cube(w, 1).solid], ctx, undefined, 'a test part');
    w.textProperty(p.pd, 'material property', 'material name', 'Steel', ctx);
    w.density(p.pd, 7850, ctx);
    w.textProperty(p.pd, 'user defined attribute', 'Supplier', 'ACME', ctx);
    const props = readProductProps(new StepFile(w.bytes()));
    expect(props.get(p.pd)).toEqual({ description: 'a test part', material: 'Steel', density: 7850, densityText: '7850 kg·m^-3', items: [['Supplier', 'ACME']] });
  });

  it('552차 사용자 속성: 갈래 이름 「user defined attribute」 대신 정의 · 값의 이름, 정수 · 실수 · 참거짓 값, 한 정의의 여러 값은 이름마다 한 줄', () => {
    const w = new StepText();
    const ctx = w.context();
    const p = w.product('part', [cube(w, 1).solid], ctx);
    const prop = (name: string, desc: string, items: number[], of = p.pd): void => {
      const def = w.add('PROPERTY_DEFINITION', `'${name}',${desc},#${of}`);
      w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${def},#${w.add('REPRESENTATION', `'',(${items.map((x) => `#${x}`).join(',')}),#${ctx}`)}`);
    };
    const say = (n: string, v: string): number => w.add('DESCRIPTIVE_REPRESENTATION_ITEM', `'${n}','${v}'`);
    const UDA = 'user defined attribute';
    prop(UDA, "''", [say('Vendor', 'ACME, "A"')]);
    prop(UDA, '$', [w.add('INTEGER_REPRESENTATION_ITEM', `'Quantity',12`)]);
    prop(UDA, '$', [w.add('REAL_REPRESENTATION_ITEM', `'Ratio',0.25`)]);
    prop(UDA, '$', [w.add('BOOLEAN_REPRESENTATION_ITEM', `'Painted',.F.`)]);
    // 여러 갈래로 적은 정수
    prop(UDA, '$', [w.raw(`(EXPRESSION() GENERIC_EXPRESSION() GENERIC_LITERAL() INT_LITERAL() INTEGER_REPRESENTATION_ITEM() LITERAL_NUMBER(7) NUMERIC_EXPRESSION() REPRESENTATION_ITEM('Holes') SIMPLE_GENERIC_EXPRESSION() SIMPLE_NUMERIC_EXPRESSION())`)]);
    // 이름은 정의에, 갈래 이름은 설명 칸에(거꾸로 적는 꼴도)
    prop('Finish', `'${UDA}'`, [say('Finish', 'Zinc')]);
    prop(UDA, "'Supplier'", [say('x', 'Globex')]);
    // 한 정의에 값 여럿: 이름이 다르면 값마다, 이름이 없거나 같으면 전처럼 한 줄
    prop('Heat', '$', [say('Method', 'Quench'), say('Hardness', 'HRC 58')]);
    prop('Notes', '$', [say('', 'one'), say('', 'two')]);
    // 어디에도 이름이 없으면 갈래 이름이라도
    prop(UDA, '$', [say('', '=1+2')]);
    expect(readProductProps(new StepFile(w.bytes())).get(p.pd)?.items).toEqual([
      ['Vendor', 'ACME, "A"'],
      ['Quantity', '12'],
      ['Ratio', '0.25'],
      ['Painted', 'FALSE'],
      ['Holes', '7'],
      ['Finish', 'Zinc'],
      ['Supplier', 'Globex'],
      ['Heat · Method', 'Quench'],
      ['Heat · Hardness', 'HRC 58'],
      ['Notes', 'one, two'],
      [UDA, '=1+2'],
    ]);
  });

  it('552차 조립 자리에 붙은 사용자 속성은 그 자리의 마디에만, 부품 속성 뒤에', () => {
    const w = new StepText();
    const ctx = w.context();
    const part = w.product('part', [cube(w, 1).solid], ctx);
    const at = [w.ax2([0, 0, 0]), w.ax2([5, 0, 0]), w.ax2([9, 0, 0])];
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    const use = at.map((a, i) => w.place(root, part, a, `p-${i}`));
    w.textProperty(part.pd, 'user defined attribute', 'Supplier', 'ACME', ctx);
    w.textProperty(use[1]!, 'user defined attribute', 'Position', 'left', ctx);
    // 자리의 PRODUCT_DEFINITION_SHAPE에 붙인 것도. 553차: 재질은 그 자리의 재질로(전에는 사용자 속성 줄)
    const pds = use[2]! + 3;
    w.textProperty(pds, 'material property', 'material name', 'Brass', ctx);
    const tree = (stepToScene(w.bytes()).meta as unknown as { products: { children: { props?: unknown }[] }[] }).products[0]!;
    expect(tree.children.map((c) => c.props)).toEqual([
      { items: [['Supplier', 'ACME']] },
      { items: [['Supplier', 'ACME'], ['Position', 'left']] },
      { items: [['Supplier', 'ACME']], material: 'Brass' },
    ]);
  });

  it('553차 조립 자리에 붙은 재질 · 밀도는 그 자리에서 부품 것보다 앞선다 — 재질만 다르면 부품 밀도를 쓰지 않고, 사상 항목으로 놓인 자리도, 밀도로 읽지 못한 값은 줄로 남긴다', () => {
    const w = new StepText();
    const ctx = w.context();
    const steel = w.product('steel', [cube(w, 10).solid], ctx);
    const bare = w.product('bare', [cube(w, 10).solid], ctx);
    w.density(steel.pd, 7850, ctx);
    w.textProperty(steel.pd, 'material property', 'material name', 'Steel', ctx);
    const list = [steel, steel, steel, steel, bare, bare];
    const at = list.map((_, i) => w.ax2([i * 20, 0, 0]));
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    const use = list.map((p, i) => w.place(root, p, at[i]!, `p-${i}`));
    w.density(use[1]!, 2700, ctx);
    w.textProperty(use[1]!, 'material property', 'material name', 'Aluminium', ctx);
    w.textProperty(use[2]!, 'material property', 'material name', 'Titanium', ctx);
    w.textProperty(use[3]!, 'material property', 'material name', 'Steel', ctx);
    w.density(use[5]!, 8500, ctx);
    w.textProperty(use[4]!, 'material property', 'density', 'heavy', ctx);
    const s = stepToScene(w.bytes());
    const kids = stepProducts(s)[0]!.children;
    expect(kids.map((c) => [c.props?.material, c.props?.density, c.props?.items])).toEqual([
      ['Steel', 7850, undefined],
      ['Aluminium', 2700, undefined],
      ['Titanium', undefined, undefined],
      ['Steel', 7850, undefined],
      [undefined, undefined, [['density', 'heavy']]],
      [undefined, 8500, undefined],
    ]);
    // 질량: 1 cm³마다 7.85 g · 2.7 g, 티타늄 자리와 밀도를 모르는 자리는 모름
    const mass = kids.map((c) => physProps(s.meshes, new Set(c.meshIds), { sceneMm: 1, densityOf: () => c.props?.density }).mass);
    expect(mass.map((m) => m && +(m * 1000).toFixed(6))).toEqual([7.85, 2.7, null, 7.85, null, 8.5]);

    const v = new StepText();
    const c2 = v.context();
    const part = v.product('part', [cube(v, 10).solid], c2);
    const map = v.add('REPRESENTATION_MAP', `#${part.origin},#${part.rep}`);
    const items = [0, 20].map((x) => v.add('MAPPED_ITEM', `'',#${map},#${v.ax2([x, 0, 0])}`));
    const asm = v.product('asm', items, c2, 'SHAPE_REPRESENTATION');
    const uses = [0, 1].map((i) => v.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'u${i}','u${i}','',#${asm.pd},#${part.pd},$`));
    v.density(uses[1]!, 2700, c2);
    expect(stepProducts(stepToScene(v.bytes()))[0]!.children.map((c) => c.props?.density)).toEqual([undefined, 2700]);
  });

  it('밀도 단위: g/cm³(밀리·센티), 단위 없는 값은 크기로 짐작', () => {
    const w = new StepText();
    const g = w.raw(`(MASS_UNIT() NAMED_UNIT(*) SI_UNIT($,.GRAM.))`);
    const cm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.))`);
    const du = w.add('DERIVED_UNIT', `(#${w.add('DERIVED_UNIT_ELEMENT', `#${g},1.`)},#${w.add('DERIVED_UNIT_ELEMENT', `#${cm},-3.`)})`);
    const f = new StepFile(w.bytes());
    expect(densityKgM3(f, 7.85, du)).toBeCloseTo(7850, 6);
    expect(densityKgM3(f, 2.7, 0)).toBeCloseTo(2700, 9);
    expect(densityKgM3(f, 7850, 0)).toBe(7850);
    expect(densityKgM3(f, -1, 0)).toBeNull();
    // 552차: 이름 있는 단위(파운드 · 인치 — CONVERSION_BASED_UNIT) 0.2836 lb/in³ = 강 7,850 kg/m³
    const w2 = new StepText();
    const kg = w2.raw(`(MASS_UNIT() NAMED_UNIT(*) SI_UNIT(.KILO.,.GRAM.))`);
    const mm = w2.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
    const dim = w2.add('DIMENSIONAL_EXPONENTS', '0.,0.,0.,0.,0.,0.,0.');
    const lb = w2.raw(`(CONVERSION_BASED_UNIT('POUND',#${w2.add('MASS_MEASURE_WITH_UNIT', `MASS_MEASURE(0.45359237),#${kg}`)}) MASS_UNIT() NAMED_UNIT(#${dim}))`);
    const inch = w2.raw(`(CONVERSION_BASED_UNIT('INCH',#${w2.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(#${dim}))`);
    const per = w2.add('DERIVED_UNIT', `(#${w2.add('DERIVED_UNIT_ELEMENT', `#${lb},1.`)},#${w2.add('DERIVED_UNIT_ELEMENT', `#${inch},-3.`)})`);
    expect(densityKgM3(new StepFile(w2.bytes()), 0.2836, per)).toBeCloseTo((0.2836 * 0.45359237) / 0.0254 ** 3, 6);
  });

  it('예제: 나무 마디에 속성과 자리 변환, 속성 줄(경로·재질·밀도·놓인 위치·회전)', () => {
    const s = stepToScene(sampleStepBytes());
    const doc = createDoc('s.stp', 1, { scene: s, ms: 0 });
    const root = doc.products[0]!;
    const plate = root.children[0]!;
    expect(plate.props).toMatchObject({ material: 'Aluminium 6061', density: 2700, items: [['Finish', 'Anodized']] });
    expect(plate.props!.description).toContain('20 × 10 × 2');
    // 블록-2는 45° 돌려 놓았다
    const block2 = root.children[2]!;
    const pl = placementOf(block2.matrix);
    expect(pl.angleDeg).toBeCloseTo(45, 6);
    expect(pl.axis).toEqual([0, 0, 1]);
    expect(pl.origin).toEqual([15.5, 3, 2]);
    const path = nodePath(doc.products, '0/2');
    expect(path.map((n) => n.name)).toEqual(['OpenCAD 예제 조립', '블록']);
    expect(pathText(path)).toBe('OpenCAD 예제 조립 › 블록 · 블록-2');
    // 화면은 이름 조각마다 씌운다(59차 — 방향 가둠): 구분 글(›·)은 조각 밖
    expect(pathText(path, (s) => `[${s}]`)).toBe('[OpenCAD 예제 조립] › [블록] · [블록-2]');
    expect(partRows(path, new Fmt('mm'), 1, (s) => `[${s}]`).find((r) => r.k === '경로')?.v).toBe('[OpenCAD 예제 조립] › [블록] · [블록-2]');
    const rows = partRows(path, new Fmt('mm'), 2);
    const get = (k: string) => rows.find((r) => r.k === k)?.v;
    expect(get('재질')).toBe('Steel S45C');
    expect(get('밀도')).toBe('7.85 g/cm³ (7850 kg·m^-3)');
    expect(get('놓인 수')).toBe('×2');
    expect(get('놓인 위치')).toBe('15.5, 3, 2 mm');
    expect(get('회전')).toBe('45° · 축 0, 0, 1');
    expect(productAt(doc.products, '0/2')).toBe(block2);
    // 단위 행렬 자리는 위치·회전 줄이 없다
    expect(partRows(nodePath(doc.products, '0'), new Fmt('mm')).some((r) => r.k === '놓인 위치')).toBe(false);
    expect((s.meta as unknown as StepMeta).products[0]!.children[0]!.props?.material).toBe('Aluminium 6061');
  });

  it('placementOf: 180° 회전과 배율', () => {
    const m = [-2, 0, 0, 0, 0, -2, 0, 0, 0, 0, 2, 0, 1, 2, 3, 1];
    const p = placementOf(m);
    expect(p.angleDeg).toBeCloseTo(180, 6);
    expect(p.axis![2]).toBeCloseTo(1, 6);
    expect(p.scale).toBeCloseTo(2, 9);
    expect(placementOf(undefined)).toEqual({ origin: [0, 0, 0], axis: null, angleDeg: 0, scale: 1 });
  });

  it('placementOf: 축의 x가 0인 180° 회전도 축 부호가 맞고, 180° 가까운 각·여러 축에서 축·각을 되살린다', () => {
    // 로드리게스: R = cosθ·I + sinθ·[n]× + (1 − cosθ)·n nᵀ (열 우선 4×4)
    const rot = (n: [number, number, number], deg: number, s = 1): number[] => {
      const l = Math.hypot(...n);
      const [x, y, z] = n.map((q) => q / l) as [number, number, number];
      const t = (deg * Math.PI) / 180;
      const c = Math.cos(t);
      const si = Math.sin(t);
      const C = 1 - c;
      const R = [
        [c + x * x * C, x * y * C - z * si, x * z * C + y * si],
        [y * x * C + z * si, c + y * y * C, y * z * C - x * si],
        [z * x * C - y * si, z * y * C + x * si, c + z * z * C],
      ];
      const m = new Array<number>(16).fill(0);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[j * 4 + i] = R[i]![j]! * s;
      m[15] = 1;
      return m;
    };
    // 리뷰에서 본 경우: (0, 1, −1)/√2 둘레 180°가 "0, 0.707, 0.707"로 나왔다
    const p = placementOf(rot([0, 1, -1], 180));
    expect(p.angleDeg).toBeCloseTo(180, 9);
    const k = Math.SQRT1_2;
    // 180°는 축 n과 −n이 같은 회전: 두 성분의 부호가 서로 달라야 한다
    expect(Math.abs(p.axis![0])).toBeLessThan(1e-12);
    expect(Math.abs(p.axis![1])).toBeCloseTo(k, 12);
    expect(p.axis![1] * p.axis![2]).toBeCloseTo(-0.5, 12);
    for (const n of [
      [0, 1, -1],
      [1, -2, 3],
      [-3, 1, 0.5],
      [0, 0, 1],
      [1, 0, 0],
    ] as [number, number, number][])
      for (const deg of [30, 135, 170, 179.9, 179.9999]) {
        const q = placementOf(rot(n, deg, 2));
        const l = Math.hypot(...n);
        expect(q.angleDeg).toBeCloseTo(deg, 6);
        expect(q.scale).toBeCloseTo(2, 9);
        for (let i = 0; i < 3; i++) expect(q.axis![i]).toBeCloseTo(n[i]! / l, 6);
      }
  });
});
