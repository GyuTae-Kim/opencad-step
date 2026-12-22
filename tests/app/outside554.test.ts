// @vitest-environment jsdom
/**
 * 554차: 형상이 다른 파일에 있는 부품(외부 참조 — src/extfiles.ts)을 화면이 말하는지, 한 조립에 섞인 단위 · 거울 자리의 값이 손셈과 같은지,
 * 앞뒤 색이 다른 곡면의 한쪽만 덮은 양식이 다른 쪽을 그대로 두는지. 외부 참조 꼴은 OCCT STEPConstruct_ExternRefs.cxx를 읽고 만든 합성 파일이다(실제 CAD 파일 아님).
 */
import { describe, expect, it } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { bomRows } from '../../src/app/bom';
import { Fmt } from '../../src/app/display';
import { createDoc, stepFaceIndex, stepProducts, type StepDoc } from '../../src/app/doc';
import { meshesToStl } from '../../src/app/export';
import { infoView } from '../../src/app/infoview';
import { leftOut } from '../../src/app/looks';
import { openNotice } from '../../src/app/opennotice';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PV from '../../src/app/panelview';
import { placementOf } from '../../src/app/partinfo';
import { physProps } from '../../src/app/physics';
import * as PHYS from '../../src/app/propsview';
import { emptyReason, sceneHasGeometry } from '../../src/app/protocol';
import * as TV from '../../src/app/treeview';
import { ADD_PARTS } from '../../src/messages';
import { StepFile } from '../../src/part21';
import { translate } from '../../site/i18n.mjs';
import { stepToScene, type StepMeta, type StepProductNode } from '../../src/scene';
import { cone, cube, StepText } from '../stepText';

type Part = { pd: number; rep: number; origin: number };
type V3 = [number, number, number];
const SR = 'SHAPE_REPRESENTATION';
/** 가둔 파일 글(FSI…PDI) */
const F = (s: string): string => `\u2068${s}\u2069`;
const LEAD = (n: number): string => `형상이 다른 파일에 있는 부품 ${n}종은 그리지 못했습니다 — 조립과 부품 파일을 함께 열면(또는 한 ZIP으로) 제자리에 놓습니다. 부품 → 파일: `;

/** 부품들을 20씩 띄워 놓은 조립 */
const assembly = (w: StepText, ctx: number, parts: readonly Part[], name = '조립'): Part => {
  const at = parts.map((_, i) => w.ax2([i * 20, 0, 0]));
  const root = w.product(name, at, ctx, SR);
  parts.forEach((p, i) => w.place(root, p, at[i]!, `${name}-${i + 1}`));
  return { ...root, origin: w.ax2([0, 0, 0]) };
};
/** AP214 외부 참조: 문서 파일 · 외부 식별(이름 · 위치) + 표현의 외부 정의(def) · 부품에 붙인 문서(adr) */
const ext = (w: StepText, part: Part, file: string, how: { def?: boolean; adr?: boolean; at?: string; id?: string; format?: string } = {}): number => {
  const { def = true, adr = true, at = file, id = file } = how;
  const doc = w.add('DOCUMENT_FILE', `'${id}','','',#${w.add('DOCUMENT_TYPE', `''`)},'',$`);
  w.add('APPLIED_EXTERNAL_IDENTIFICATION_ASSIGNMENT', `'${file}',#${w.add('IDENTIFICATION_ROLE', `'external document id and location',$`)},#${w.add('EXTERNAL_SOURCE', `IDENTIFIER('${at}')`)},(#${doc})`);
  if (def) w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${w.add('PROPERTY_DEFINITION', `'external definition','',#${doc}`)},#${part.rep}`);
  if (how.format) w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${w.add('PROPERTY_DEFINITION', `'document property','',#${doc}`)},#${w.add('REPRESENTATION', `'document format',(#${w.add('DESCRIPTIVE_REPRESENTATION_ITEM', `'data format','${how.format}'`)}),#${w.context()}`)}`);
  if (adr) w.add('APPLIED_DOCUMENT_REFERENCE', `#${doc},'',(#${part.pd})`);
  return doc;
};
/** 나무 → 「이름[→파일@위치](아래)」 */
const tree = (n: StepProductNode): string =>
  `${n.name}${n.files ? `→${n.files.map((x) => x.name + (x.at ? `@${x.at}` : '')).join('·')}` : ''}${n.children.length ? `(${n.children.map(tree).join(' ')})` : ''}`;
const read = (w: StepText | string) => {
  const s = stepToScene(typeof w === 'string' ? new TextEncoder().encode(w) : w.bytes());
  return { s, tree: (s.meta as unknown as StepMeta).products.map(tree).join(' | '), warnings: s.warnings ?? [] };
};
/** 판(형상 있음) 하나와 볼트(형상 없음) 둘. touch가 문서를 붙인다 */
const plateAndBolt = (touch: (w: StepText, bolt: Part, plate: Part, ctx: number) => void, bolt: 'none' | 'solid' = 'none') => {
  const w = new StepText();
  const ctx = w.context();
  const plate = w.product('판', [cube(w, 10).solid], ctx);
  const b = bolt === 'none' ? w.product('볼트', [], ctx, SR) : w.product('볼트', [cube(w, 5).solid], ctx);
  touch(w, b, plate, ctx);
  assembly(w, ctx, [plate, b, b]);
  return w;
};

describe('554차 해석기: 형상이 다른 파일에 있는 부품', () => {
  it('모든 부품이 밖이면 열지 못한 까닭이 그 파일 이름들이고, 일부만 · 하위 조립째 밖이면 그 마디에 파일이 적힌다', () => {
    const w = new StepText();
    const c = w.context();
    const bolt = w.product('Bolt', [], c, SR);
    const nut = w.product('Nut', [], c, SR);
    assembly(w, c, [bolt, nut, bolt]);
    ext(w, bolt, 'bolt.stp');
    ext(w, nut, 'nut.stp', { at: 'parts/nut.stp' });
    const all = read(w);
    expect([sceneHasGeometry(all.s), all.tree]).toEqual([false, '조립(Bolt→bolt.stp Nut→nut.stp@parts/nut.stp Bolt→bolt.stp)']);
    // 전에는 「제품 구조만 있고 형상이 없는 파일입니다 — CAD에서 형상(솔리드·면)을 함께 내보내 보십시오.」
    expect(emptyReason(all.s)).toBe(`${LEAD(2)}${F('Bolt')} → ${F('bolt.stp')}, ${F('Nut')} → ${F('nut.stp')}`);

    const some = read(plateAndBolt((x, b) => ext(x, b, 'bolt.stp')));
    expect([sceneHasGeometry(some.s), some.tree, some.warnings]).toEqual([true, '조립(판 볼트→bolt.stp 볼트→bolt.stp)', [`${LEAD(1)}${F('볼트')} → ${F('bolt.stp')}`]]);

    // 하위 조립이 통째로 밖(아래 구조는 이 파일에도 적힘): 파일은 그 조립에 한 번
    const v = new StepText();
    const k = v.context();
    const sub = assembly(v, k, [v.product('축', [], k, SR), v.product('기어', [], k, SR)], '기어 상자');
    assembly(v, k, [v.product('판', [cube(v, 10).solid], k), sub]);
    ext(v, sub, 'gearbox_asm.stp');
    expect(read(v).tree).toBe('조립(판 기어 상자→gearbox_asm.stp(축 기어))');
  });

  it('찾는 꼴: 외부 정의만 · 붙인 문서만 · AP203(cad_filename) · 문서를 나타내는 제품을 거친 것 · 적힌 형식 · 경로가 든 이름', () => {
    const got = (touch: Parameters<typeof plateAndBolt>[0]) => read(plateAndBolt(touch)).tree.replace(/ 볼트[^ ]*\)$/, ')');
    const want = (s: string) => `조립(판 볼트${s})`;
    expect(got((w, b) => ext(w, b, 'bolt', { adr: false }))).toBe(want('→bolt'));
    expect(got((w, b) => ext(w, b, 'bolt.prt.3', { def: false }))).toBe(want('→bolt.prt.3'));
    expect(got((w, b) => ext(w, b, 'DOC-7', { def: false, format: 'ISO 10303-214' }))).toBe(want('→DOC-7'));
    expect(got((w, b) => ext(w, b, 'C:\\\\cad\\\\bolt.stp', { at: '' }))).toBe(want('→bolt.stp@C:\\cad\\bolt.stp'));
    // assigned_id가 비었거나 「#」로 시작하면 EXTERNAL_SOURCE의 글
    expect(got((w, b) => ext(w, b, '#12', { at: 'bolt.stp' }))).toBe(want('→bolt.stp'));
    expect(got((w, b) => ext(w, b, '', { at: '', id: 'bolt.stp' }))).toBe(want('→bolt.stp'));
    // 한 부품에 파일 둘
    expect(got((w, b) => (ext(w, b, 'bolt.stp'), ext(w, b, 'bolt.jt')))).toBe(want('→bolt.stp·bolt.jt'));
    // AP203: 제품 정의가 스스로 문서를 든다
    const w203 = plateAndBolt((w, b) => {
      const doc = w.add('DOCUMENT', `'','bolt.stp','CAD Model associated to the part',#${w.add('DOCUMENT_TYPE', `'cad_filename'`)}`);
      w.add('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS', `'','',$,$,(#${doc},#${b.pd})`);
    }).toString();
    const pd = /#(\d+)=PRODUCT_DEFINITION\(([^;]*)\);(?=[^]*?PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS\('','',\$,\$,\(#(\d+),#\1\)\))/.exec(w203)!;
    const text = w203.replace(`#${pd[1]}=PRODUCT_DEFINITION(${pd[2]});`, `#${pd[1]}=PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS(${pd[2]},(#${pd[3]}));`).replace(/#\d+=PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS\('','',\$[^;]*;/, '');
    expect(read(text).tree).toBe('조립(판 볼트→bolt.stp 볼트→bolt.stp)');
    // 문서(DOCUMENT) → 문서를 나타내는 제품의 판 → 그 정의가 든 문서 파일
    expect(
      got((w, b) => {
        const file = ext(w, b, 'bolt.stp', { def: false, adr: false });
        const doc = w.add('DOCUMENT', `'D-1','볼트 모델','',#${w.add('DOCUMENT_TYPE', `'configuration controlled document version'`)}`);
        const form = w.add('PRODUCT_DEFINITION_FORMATION', `'1','',#${w.add('PRODUCT', `'D-1','볼트 모델','',()`)}`);
        w.add('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS', `'','',#${form},$,(#${file})`);
        w.add('DOCUMENT_PRODUCT_EQUIVALENCE', `'equivalence','',#${doc},#${form}`);
        w.add('APPLIED_DOCUMENT_REFERENCE', `#${doc},'',(#${b.pd})`);
      }),
    ).toBe(want('→bolt.stp'));
  });

  it('말하지 않는 것: 형상이 있는 부품이 가리키는 CAD 원본, 형상 없는 부품에 붙은 도면, 파일이 숨긴 부품', () => {
    for (const w of [plateAndBolt((x, b) => ext(x, b, 'bolt.prt'), 'solid'), plateAndBolt((x, b) => ext(x, b, 'bolt-drawing.pdf', { def: false }))]) {
      const { tree: t, warnings } = read(w);
      expect([t, warnings]).toEqual(['조립(판 볼트 볼트)', []]);
    }
    const hidden = read(plateAndBolt((x, b) => (ext(x, b, 'bolt.stp'), x.add('INVISIBILITY', `(#${b.rep})`)), 'solid'));
    expect([hidden.tree, hidden.warnings]).toEqual(['조립(판 볼트 볼트)', []]);
  });

  it('셋째 판의 ANCHOR · REFERENCE 절: 문법 오류로 세지 않고, 바깥 개체인 부품은 그 파일 이름으로', () => {
    const w = new StepText();
    const c = w.context();
    const plate = w.product('판', [cube(w, 10).solid], c);
    const root = assembly(w, c, [plate]);
    for (const [i, id] of [9001, 9002, 9003].entries()) w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'b${i}','볼트-${i}','',#${root.pd},#${id},$`);
    const sections = `ANCHOR;\n<it's;me>=#${plate.pd};\nENDSEC;\nREFERENCE;\n#9001 = <parts/bolt%20M6.stp#it's;part>;\n#9002=<nut.stp#p>;\n@7=<len.stp#v>;\n#9003=<#here>;\nENDSEC;\nDATA;`;
    const text = w.toString().replace(`'2;1'`, `'4;1'`).replace('DATA;', sections);
    const f = new StepFile(new TextEncoder().encode(text));
    expect([f.skipped, [...f.references]]).toEqual([0, [[9001, "parts/bolt%20M6.stp#it's;part"], [9002, 'nut.stp#p'], [9003, '#here']]]);
    const got = read(text);
    // 전에는 「문법 오류로 건너뛴 문장」 경고와, 세 부품 모두 이 조립 파일의 이름(test)
    expect(got.tree).toBe("조립(판 bolt M6.stp→bolt M6.stp@parts/bolt%20M6.stp#it's;part nut.stp→nut.stp #here)");
    expect(got.warnings).toEqual([`${LEAD(2)}${F('bolt M6.stp')} → ${F('bolt M6.stp')}, ${F('nut.stp')} → ${F('nut.stp')}`]);
    // 깨진 문장은 그대로 센다
    expect(new StepFile(new TextEncoder().encode(text.replace('<nut.stp#p>', 'nut'))).skipped).toBe(1);
  });
});

describe('554차 화면: 여는 알림 · ZIP · 나무 · 속성 탭 · 정보 탭 · 부품표', () => {
  it('여는 알림은 부품과 파일 이름을 바로 적고(긴 목록은 자르고 정보 탭에), 네 언어로 옮겨진다', () => {
    const w = `${LEAD(1)}${F('볼트')} → ${F('bolt.stp')}`;
    // 556차: 파일 목록이 글의 끝(전에는 뒤 문장이 끝 파일 이름에 붙어 읽혔다), 뒤에는 부품 파일을 더하는 단추
    expect(openNotice(['다른 경고', w])).toEqual({ text: w, ms: 10000, parts: true });
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) expect(translate(ADD_PARTS, lang)).not.toMatch(/부품/);
    expect(openNotice([LEAD(99) + 'x'.repeat(999)])!.text.length).toBeLessThan(310);
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) expect(translate(w, lang)).toMatch(/^(?!.*(형상이|부품 →)).*볼트.*bolt\.stp/);
  });

  const doc = (w: StepText): StepDoc => createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp' }), ms: 1 });
  const picked: string[] = [];
  const panelFor = (d: StepDoc): Panel => {
    const base: Record<string, unknown> = { pickParts: () => void picked.push('부품'), measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [] };
    const host = new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) as unknown as PanelHost;
    const p = Object.assign(new Panel(host), { phys: PHYS, kit: { ...TV, ...PV, infoView } });
    document.body.append(p.el);
    p.show(d);
    return p;
  };

  it('나무 줄: 흐린 이름 뒤에 파일 이름 · 「다른 파일」 칩(줄 이름에도) · 못 누르는 눈. 속성 탭: 파일과 위치 줄 · 안내. 정보 탭: 경고', () => {
    const d = doc(plateAndBolt((x, b) => ext(x, b, 'bolt.stp', { at: 'https://example.com/bolt.stp' })));
    const p = panelFor(d);
    const row = [...p.el.querySelectorAll<HTMLElement>('.tree-row')].find((r) => r.textContent!.includes('볼트'))!;
    const eye = row.querySelector<HTMLButtonElement>('.eye')!;
    expect([row.classList.contains('hidden-node'), eye.disabled, eye.title, row.querySelector('.dim-chip')!.textContent]).toEqual([true, true, '형상이 다른 파일에 있음', '다른 파일']);
    const name = row.getAttribute('aria-labelledby')!.split(' ').map((id) => row.querySelector(`[id="${id}"]`)!.textContent!.trim());
    expect(name).toEqual(['볼트 · 조립-2 → bolt.stp', '×2', '다른 파일']);
    const at = (key: string | null) => {
      d.selKey = key;
      p.setTab('tree');
      p.setTab('props');
      const rows = Object.fromEntries([...p.el.querySelectorAll('.prop-row')].map((r) => [r.querySelector('.k')!.textContent, r.querySelector('.v')!.textContent]));
      return [rows['형상이 있는 파일'], rows['파일 위치'], [...p.el.querySelectorAll('.hint')].map((x) => x.textContent!).filter((t) => /다른 파일|닫힌 입체가 없어/.test(t))];
    };
    const NOTE = '형상이 다른 파일에 있는 부품이 있습니다 — 3D에 없고 물리 속성 · 간섭 검사 · 내보내기에도 들지 않습니다.';
    expect(at('0/1')).toEqual(['bolt.stp', 'https://example.com/bolt.stp', [NOTE]]);
    expect(p.el.querySelector('a')).toBeNull();
    // 556차: 안내 뒤와 정보 탭에 부품 파일을 더하는 단추
    const add = () => [...p.el.querySelectorAll('button')].filter((x) => x.textContent === '부품 파일 더하기');
    expect(add()).toHaveLength(1);
    add()[0]!.click();
    p.setTab('info');
    expect([...p.el.querySelectorAll('.prop-row')].map((r) => r.textContent).filter((t) => t!.startsWith('모자란'))).toEqual(['모자란 부품 파일bolt.stp부품 파일 더하기']);
    add()[0]!.click();
    expect(picked).toEqual(['부품', '부품']);
    expect(at('0/0')).toEqual([undefined, undefined, []]);
    // 그린 형상이 없는 부품에 「겉넓이 0」 줄을 두지 않는다(전에는 0 mm²)
    const labels = (key: string) => (at(key), [...p.el.querySelectorAll('.prop-row .k')].map((x) => x.textContent));
    expect([labels('0/1').includes('겉넓이'), labels('0/0').includes('겉넓이')]).toEqual([false, true]);
    expect(at(null)[2]).toEqual([NOTE]);
    expect(leftOut(d)).toEqual([NOTE]);
    const info = document.createElement('div');
    info.append(...infoView(d, new Fmt('mm')));
    expect(info.querySelector('.warn-list')!.textContent).toContain('bolt.stp');
    p.el.remove();
    expect(leftOut(doc(plateAndBolt(() => {})))).toEqual([]);
  });

  it('부품표 비고: 「형상 없음」 대신 파일 이름, 하위 조립째 밖이면 그 아래 부품에도', () => {
    const notes = (w: StepText) => {
      const s = stepToScene(w.bytes());
      const { rows } = bomRows({ products: stepProducts(s), scene: s, faces: stepFaceIndex(s), density: null } as unknown as Parameters<typeof bomRows>[0], new Fmt(s.units));
      const k = rows[0]!.indexOf('비고');
      return rows.slice(1).map((r) => [r[0], r[4], r[k]]);
    };
    expect(notes(plateAndBolt((x, b) => ext(x, b, 'bolt.stp')))).toEqual([['판', 1, ''], ['볼트', 2, '형상이 다른 파일에 있음: bolt.stp']]);
    expect(notes(plateAndBolt((x, b) => ext(x, b, 'bolt.pdf', { def: false })))).toEqual([['판', 1, ''], ['볼트', 2, '형상 없음']]);
    const v = new StepText();
    const k = v.context();
    const sub = assembly(v, k, [v.product('축', [], k, SR)], '기어 상자');
    assembly(v, k, [sub, v.product('빈 것', [], k, SR)]);
    ext(v, sub, 'gearbox.stp');
    expect(notes(v)).toEqual([['축', 1, '형상이 다른 파일에 있음: gearbox.stp'], ['빈 것', 1, '형상 없음']]);
  });
});

describe('554차: 한 조립에 섞인 단위와 거울 · 배율 자리 — 손셈', () => {
  /** 마디마다 [이름, 부피, 상자] */
  const measured = (w: StepText) => {
    const s = stepToScene(w.bytes());
    const faces = stepFaceIndex(s);
    const out: Record<string, { volume: number; min: V3; max: V3; stl: number; matrix?: number[] }> = {};
    const walk = (n: StepProductNode): void => {
      const own = s.meshes.filter((m) => n.meshIds.includes(m.id));
      if (own.length) {
        const p = physProps(own, null, { faces, sceneMm: 1 });
        out[n.instance ?? n.name] = { volume: p.volume, min: p.bounds!.min as V3, max: p.bounds!.max as V3, stl: stlVolume(own), matrix: n.matrix };
      }
      n.children.forEach(walk);
    };
    stepProducts(s).forEach(walk);
    return { units: s.units, out };
  };
  /** STL 삼각형의 부호 있는 부피(감기까지) */
  const stlVolume = (ms: Mesh3d[]): number => {
    const d = new DataView(meshesToStl(ms));
    let v = 0;
    for (let i = 0, n = d.getUint32(80, true); i < n; i++) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((x) => d.getFloat32(84 + i * 50 + 12 + k * 12 + x * 4, true))) as [V3, V3, V3];
      v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    return v;
  };
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(1e-3));
  const IN3 = 25.4 ** 3;

  it('mm 조립 / 인치 하위 조립에 인치 · mm · 도 단위 부품: 부피 · 자리 · STL이 손셈과 같다', () => {
    const w = new StepText();
    const mm = w.context('mm');
    const inch = w.context('inch', 'deg');
    const parts = [w.product('인치', [cube(w, 1).solid], inch), w.product('mm 원뿔', [cone(w, 5, 10)], mm), w.product('도 원뿔', [cone(w, 5, 10, true)], w.context('mm', 'deg'))];
    const at = [0, 2, 4].map((x) => w.ax2([x, 0, 0]));
    const sub = w.product('묶음', at, inch, SR);
    parts.forEach((p, i) => w.place(sub, p, at[i]!, `s${i}`));
    const r = w.ax2([100, 0, 0]);
    const root = w.product('뿌리', [r], mm, SR);
    w.place(root, sub, r, 'r');
    const { units, out } = measured(w);
    expect(units).toBe('mm');
    expect(out.s0!.volume).toBeCloseTo(IN3, 3);
    near([...out.s0!.min, ...out.s0!.max], [100, 0, 0, 125.4, 25.4, 25.4]);
    const cv = (Math.PI * 250) / 3;
    expect([out.s1!.volume / cv, out.s2!.volume / cv].map((x) => Number(x.toFixed(6)))).toEqual([1, 1]);
    // 놓인 자리 100 + 2 in = 150.8, 100 + 4 in = 201.6
    expect([out.s1!, out.s2!].map((x) => Number(x.matrix![12]!.toFixed(6)))).toEqual([150.8, 201.6]);
  });

  it('조립 자리에 바로 쓴 변환 연산자: 원점은 부모의 단위로(전에는 인치 부품이 25.4배 먼 자리), 뒤집힌 관계는 거꾸로 풀고, 배율 · 거울도 손셈대로', () => {
    const w = new StepText();
    const mm = w.context('mm');
    const box = w.product('상자', [cube(w, 1).solid], w.context('inch'));
    const root = w.product('뿌리', [], mm, SR);
    const cto = (o: V3, x: V3, y: V3, scale: number): number => w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',#${w.dir(x)},#${w.dir(y)},#${w.pt(o)},${scale}.,#${w.dir([0, 0, 1])}`);
    const put = (name: string, op: number, flip = false) => {
      const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'${name}','${name}','',#${root.pd},#${box.pd},$`);
      const [a, b] = flip ? [root.rep, box.rep] : [box.rep, root.rep];
      const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a},#${b}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
      w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
    };
    put('두 배', cto([100, 0, 0], [1, 0, 0], [0, 1, 0], 2));
    put('거울', cto([0, 100, 0], [-1, 0, 0], [0, 1, 0], 1));
    // rep_1 = 부모: 부모 좌표를 자식 좌표(인치)로 — 자식은 부모의 (−2, 0, 0) in = −50.8 mm에
    put('뒤집힘', cto([2, 0, 0], [1, 0, 0], [0, 1, 0], 1), true);
    const { out } = measured(w);
    near([...out['두 배']!.min, ...out['두 배']!.max], [100, 0, 0, 150.8, 50.8, 50.8]);
    near([...out['거울']!.min, ...out['거울']!.max], [-25.4, 100, 0, 0, 125.4, 25.4]);
    near([...out['뒤집힘']!.min, ...out['뒤집힘']!.max], [-50.8, 0, 0, -25.4, 25.4, 25.4]);
    expect([out['두 배']!.volume, out['두 배']!.stl, out['거울']!.volume, out['거울']!.stl].map((v) => Math.round((v / IN3) * 1000) / 1000)).toEqual([8, 8, 1, 1]);
  });

  it('거울 자리의 속성 줄: 거울 면의 법선과 그 뒤에 돈 각(전에는 x 거울이 「회전 없음」뿐이거나 틀린 축)', () => {
    /** 열 셋 → 열 우선 4×4 */
    const m = (x: V3, y: V3, z: V3): number[] => [...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1];
    /** 자리 값(거울 → 회전)으로 다시 만든 행렬 */
    const back = (M: number[]): number[] => {
      const p = placementOf(M);
      const n = p.mirror!;
      const a = p.axis ?? [0, 0, 1];
      const [c, s] = [Math.cos((p.angleDeg * Math.PI) / 180), Math.sin((p.angleDeg * Math.PI) / 180)];
      const turn = (v: V3): V3 => {
        const d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
        const x: V3 = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
        return [0, 1, 2].map((k) => (v[k]! * c + x[k]! * s + a[k]! * d * (1 - c)) * p.scale) as V3;
      };
      return m(...([[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => turn(e.map((v, k) => v - 2 * n[k]! * (e[0]! * n[0] + e[1]! * n[1] + e[2]! * n[2])) as V3)) as [V3, V3, V3]));
    };
    const r = Math.SQRT1_2;
    const cases: [string, number[], V3, number][] = [
      ['x 거울', m([-1, 0, 0], [0, 1, 0], [0, 0, 1]), [1, 0, 0], 0],
      ['비스듬한 거울(x ↔ −y)', m([0, -1, 0], [-1, 0, 0], [0, 0, 1]), [r, r, 0], 0],
      ['z 거울 뒤 z 둘레 90°', m([0, 1, 0], [-1, 0, 0], [0, 0, -1]), [0, 0, 1], 90],
      ['점 대칭', m([-1, 0, 0], [0, -1, 0], [0, 0, -1]), [0, 0, 1], 180],
      ['두 배 거울 + 30°', m([-2 * Math.cos(Math.PI / 6), 0, 1], [0, 2, 0], [1, 0, 2 * Math.cos(Math.PI / 6)]), [Math.cos(Math.PI / 12), 0, -Math.sin(Math.PI / 12)], 0],
    ];
    for (const [what, M, n, deg] of cases) {
      const p = placementOf(M);
      p.mirror!.forEach((v, i) => expect(v, what).toBeCloseTo(n[i]!, 6));
      expect(p.angleDeg, what).toBeCloseTo(deg, 6);
      back(M).forEach((v, i) => expect(v, what).toBeCloseTo(M[i]!, 6));
    }
    expect(placementOf(m([0, 1, 0], [-1, 0, 0], [0, 0, 1])).mirror).toBeUndefined();
  });
});

describe('554차: 앞뒤 색이 다른 곡면의 한쪽만 덮은 양식', () => {
  const build = () => {
    const w = new StepText();
    const ctx = w.context();
    const q = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 0]] as V3[];
    const seg = w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${w.add('POLYLINE', `'',(${q.map((p) => `#${w.pt(p)}`).join()})`)}`);
    const surf = w.add('CURVE_BOUNDED_SURFACE', `'',#${w.plane([0, 0, 0])},(#${w.add('BOUNDARY_CURVE', `'',(#${seg}),.F.`)}),.F.`);
    const set = w.add('GEOMETRIC_SET', `'',(#${surf})`);
    const part = w.product('겉', [set], ctx, 'GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION');
    const usage = (side: string, rgb: V3 | null, clear = 0): number => {
      const c = rgb && w.add('COLOUR_RGB', `'',${rgb.map((x) => x.toFixed(2)).join()}`);
      const parts = [
        ...(c ? [w.add('SURFACE_STYLE_FILL_AREA', `#${w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${c}`)})`)}`)] : []),
        ...(clear ? [w.add('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', `.NORMAL_SHADING.,$,(#${w.add('SURFACE_STYLE_TRANSPARENT', clear.toFixed(2))})`)] : []),
      ];
      return w.add('SURFACE_STYLE_USAGE', `.${side}.,#${w.add('SURFACE_SIDE_STYLE', `'',(${parts.map((x) => `#${x}`).join()})`)}`);
    };
    const psa = (...u: number[]) => w.add('PRESENTATION_STYLE_ASSIGNMENT', `(${u.map((x) => `#${x}`).join()})`);
    const base = w.add('STYLED_ITEM', `'',(#${psa(usage('POSITIVE', [1, 0, 0]), usage('NEGATIVE', [0, 1, 0]))}),#${surf}`);
    return { w, ctx, surf, set, part, usage, psa, base };
  };
  const sides = (w: StepText) => stepToScene(w.bytes()).meshes.map((m) => [[...(m.colors ? m.colors.slice(0, 4) : m.color!)], m.backColor ? [...m.backColor] : null]);
  const [RED, GREEN, BLUE, YELLOW] = [[1, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 1], [1, 1, 0, 1]];

  it.each(['묶음', '묶음 안의 곡면(555차)'])('자리별 덮어쓰기 — %s: 앞면만 · 뒷면만이면 다른 쪽은 그대로, 두 쪽을 달리 적으면 저마다, 양쪽(.BOTH.)이면 한 색', (what) => {
    const { w, ctx, surf, set, part, usage, psa, base } = build();
    const to = what === '묶음' ? set : surf;
    const at = [0, 1, 2, 3, 4, 5].map((i) => w.ax2([i * 20, 0, 0]));
    const root = w.product('조립', at, ctx, SR);
    const u = at.map((a, i) => w.place(root, part, a, `u${i}`));
    const over = (i: number, ...st: number[]) => w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${psa(...st)}),#${to},#${base},(#${u[i]})`);
    over(1, usage('POSITIVE', [0, 0, 1]));
    over(2, usage('NEGATIVE', [0, 0, 1]));
    over(3, usage('POSITIVE', [0, 0, 1]), usage('NEGATIVE', [1, 1, 0]));
    over(4, usage('BOTH', [0, 0, 1]));
    over(5, usage('POSITIVE', null, 0.5));
    expect(sides(w)).toEqual([[RED, GREEN], [BLUE, GREEN], [RED, BLUE], [BLUE, YELLOW], [BLUE, null], [[1, 0, 0, 0.5], GREEN]]);
  });

  it('555차: 묶음의 곡면 둘 가운데 하나에 건 자리별 색은 그 곡면만, 앞뒤 색이 다른 묶음이면 앞면만(묶음에 건 색은 전처럼 모두)', () => {
    for (const two of [false, true]) {
      const w = new StepText();
      const ctx = w.context();
      const face = (z: number) => {
        const seg = w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${w.add('POLYLINE', `'',(${([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]] as [number, number][]).map(([x, y]) => `#${w.pt([x, y, z])}`).join()})`)}`);
        return w.add('CURVE_BOUNDED_SURFACE', `'',#${w.plane([0, 0, z])},(#${w.add('BOUNDARY_CURVE', `'',(#${seg}),.F.`)}),.F.`);
      };
      const [a, b] = [face(0), face(5)];
      const set = w.add('GEOMETRIC_SET', `'',(#${a},#${b})`);
      const part = w.product('겉', [set], ctx, 'GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION');
      const psa = (...sides: [string, V3][]) =>
        w.add('PRESENTATION_STYLE_ASSIGNMENT', `(${sides.map(([side, rgb]) => `#${w.add('SURFACE_STYLE_USAGE', `.${side}.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${w.add('SURFACE_STYLE_FILL_AREA', `#${w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${w.add('COLOUR_RGB', `'',${rgb.map((x) => x.toFixed(1)).join()}`)}`)})`)}`)})`)}`)}`).join()})`);
      const base = [a, b].map((x) => w.add('STYLED_ITEM', `'',(#${two ? psa(['POSITIVE', [1, 0, 0]], ['NEGATIVE', [0, 1, 0]]) : psa(['BOTH', [1, 0, 0]])}),#${x}`))[0]!;
      const at = [0, 1, 2, 3].map((i) => w.ax2([i * 20, 0, 0]));
      const root = w.product('조립', at, ctx, SR);
      const u = at.map((x, i) => w.place(root, part, x, `u${i}`));
      const over = (i: number, to: number, side: string) => w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${psa([side, [0, 0, 1]])}),#${to},#${base},(#${u[i]})`);
      over(1, b, 'POSITIVE');
      over(2, set, 'BOTH');
      over(3, b, 'NEGATIVE');
      const got = stepToScene(w.bytes()).meshes.map((m) => {
        const c = m.colors ? [...m.colors] : Array.from({ length: m.positions.length / 3 }, () => [...m.color!]).flat();
        const zs = [0, 5].map((z) => [...Array(c.length / 4).keys()].filter((v) => m.positions[v * 3 + 2]! + (m.origin?.[2] ?? 0) === z));
        return [...zs.map((vs) => [...new Set(vs.map((v) => c.slice(v * 4, v * 4 + 4).join()))].join(' / ')), m.backColor ? [...m.backColor].join() : '-'];
      });
      const [R, B, G] = ['1,0,0,1', '0,0,1,1', two ? '0,1,0,1' : '-'];
      expect(got).toEqual([[R, R, G], [R, B, G], [B, B, '-'], [R, two ? R : B, G]]);
    }
  });

  it('모든 자리에 거는 덮어쓰기(OVER_RIDING_STYLED_ITEM)도', () => {
    const one = (side: string) => {
      const { w, surf, usage, psa, base } = build();
      w.add('OVER_RIDING_STYLED_ITEM', `'',(#${psa(usage(side, [0, 0, 1]))}),#${surf},#${base}`);
      return sides(w);
    };
    expect([one('POSITIVE'), one('NEGATIVE'), one('BOTH')]).toEqual([[[BLUE, GREEN]], [[RED, BLUE]], [[BLUE, null]]]);
  });
});
