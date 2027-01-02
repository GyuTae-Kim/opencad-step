/**
 * 625차: 부품을 빼고 정보를 지운 STEP(scrub.ts · scrubjob.ts · scrubask.ts). 표에서 지은 작은 조립의 빈 글 칸마다 비밀을 넣고, 새 파일에 하나도 없는지 · 남긴 부품의 자리와 모양이 같은지 본다.
 * 627차: 바디가 여럿인 부품에서 바디만 빼는 것도.
 * 무작위 조립과, 앱의 코드를 쓰지 않는 견줌은 저장소 밖의 자(r625/scrubrand · leakcheck.py)가 한다
 */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../src/app/docmake';
import { parseStepFile } from '../src/app/job';
import { isStandard, textsOf } from '../src/app/scrub';
import { bodyMarks, partsOf, placesOf, seenOf, type Which } from '../src/app/scrubask';
import { type ScrubAsk, type ScrubDone, scrubParts } from '../src/app/scrubjob';
import { StepFile } from '../src/part21';
import { asm, away, part } from './asmText';
import { cube, StepText } from './stepText';
import { makeZip } from './zipText';

const HEADER = `HEADER;\n/* C:\\acme */\nFILE_DESCRIPTION(('ACME gearbox'),'2;1');\nFILE_NAME('C:\\\\acme\\\\감속기.stp','2026-03-04T05:06:07',('Kim Gyu'),('ACME Corp'),'pre','SolidWorks','Lee');`;
/** 상자(인치) 하나에 든 축 둘과, 제 형상도 가진 하위 조립. 모든 것에 이름 · 사람 · 속성 · 레이어가 붙는다 */
function gearbox(more: (w: StepText, p: { box: Made; shaft: Made; ctx: number; asm: Made }) => void = () => {}): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const box = w.product("Hous''ing", [cube(w, 2, [0, 0, 0], 'Housing body').solid], w.context('inch'));
  const bar = cube(w, 7, [0, 0, 0], 'Secret shaft').solid;
  const veil = cube(w, 3, [20, 0, 0], 'Old design').solid;
  const shaft = w.product('비밀 축', [bar, veil, w.add('GEOMETRIC_CURVE_SET', `'Sketch',(#${w.add('POLYLINE', `'Sketch',(#${w.pt([0, 0, 0])},#${w.pt([1, 0, 0])})`)})`)], mm);
  const plate = w.product('Plate', [cube(w, 4, [0, 0, 0], 'Plate body').solid], mm);
  const asm = w.product('ACME asm', [], mm, 'SHAPE_REPRESENTATION');
  w.place(asm, box, w.ax2([100, 0, 0]), 'H-1');
  w.place(asm, shaft, w.ax2([0, 50, 0], [1, 0, 0], [0, 1, 0]), 'S-1');
  w.place(asm, shaft, w.ax2([0, 90, 0]), 'S-2');
  w.place(asm, plate, w.ax2([0, 0, 30]), 'P-1');
  w.place(plate, shaft, w.ax2([5, 0, 0]), 'S-3');
  w.add('MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', `'',(#${w.color(bar, [0.2, 0.4, 0.6])}),#${mm}`);
  w.add('INVISIBILITY', `(#${w.color(veil, [1, 0, 0])})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'Secret layer','',(#${bar})`);
  w.textProperty(shaft.pd, 'material property', 'material name', 'SCM440', mm);
  w.add('CC_DESIGN_PERSON_AND_ORGANIZATION_ASSIGNMENT', `#${w.add('PERSON_AND_ORGANIZATION', `#${w.add('PERSON', `'kim01','Kim','Gyu',$,$,$`)},#${w.add('ORGANIZATION', `'','ACME Corp',''`)}`)},#${w.add('PERSON_AND_ORGANIZATION_ROLE', `'creator'`)},(#${shaft.pd})`);
  more(w, { box, shaft, ctx: mm, asm });
  let n = 0;
  // 빈 글 칸마다 저마다 다른 비밀을
  const [head, data] = w.toString().split('DATA;') as [string, string];
  return new TextEncoder().encode(`${head.replace(/HEADER;[^]*?FILE_NAME[^;]*;/, () => HEADER)}DATA;${data.replace(/'(?:[^']|'')*'/g, (m) => (m === "''" ? `'비밀 ${++n}'` : m)).replace(/,#/g, ',/* kim */#')}`);
}
type Made = ReturnType<StepText['product']>;

interface Got {
  r: ScrubDone;
  f: StepFile;
  text: string;
  rows: ReturnType<typeof partsOf>['rows'];
}
async function run(data: Uint8Array, which: Which, { hide = [], pick = [], from = '감속기.stp', ...how }: { hide?: string[]; pick?: string[]; from?: string } & Partial<ScrubAsk> = {}): Promise<Got> {
  const d = createDoc(from, 1, { scene: (await parseStepFile(from, data)).scene, ms: 1 } as never);
  const all = placesOf({ products: d.products, vis: { on: () => true } } as never, []).list;
  // 자리는 놓인 x · y · z로 가리킨다
  const at = (x: (typeof all)[number]): string => [12, 13, 14].map((k) => Math.round(x.node.matrix?.[k] ?? 0)).join();
  const off = new Set(all.filter((x) => hide.includes(at(x))).flatMap((x) => x.ids));
  const { list } = placesOf({ products: d.products, vis: { on: (id: string) => !off.has(id) } } as never, all.filter((x) => pick.includes(at(x))).map((x) => x.node));
  const { parts, rows } = partsOf(list, which, how.named ?? false);
  const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const r = await scrubParts({ file: { name: from, data: new Blob([data as BlobPart]) }, parts: parts.map((p) => ({ def: p.def, id: p.id, name: p.name, at: p.places.map((x) => x.node.matrix), seen: p.places.map((x) => seenOf(x.ids.map((id) => mesh.get(id)!))) })), title: 'assembly', name: 'assembly.step', named: false, colors: true, mm: 1, quality: {}, ...how }, undefined, new Date('2027-01-02T03:04:05Z'));
  const bytes = new Uint8Array(await r.blob.arrayBuffer());
  return { r, f: new StepFile(bytes), text: new TextDecoder().decode(bytes), rows };
}
const mine = (r: ScrubDone): string[] => r.texts.filter((t) => t.what !== 'word').map((t) => `${t.what} ${t.text}${t.also ? '!' : ''}`);

describe('625차 정보를 지운 STEP', () => {
  const data = gearbox();

  it('숨긴 자리만 빼고, 새 파일에는 새로 적은 이름과 정해진 낱말뿐이다. 파일이 숨긴 형상 · 선 · 사람 · 속성 · 레이어는 없고 색은 남는다', async () => {
    const { r, f, text, rows } = await run(data, 'shown', { hide: ['0,50,0'] });
    // 상자 하나, 축 셋 가운데 둘, 판 하나
    expect([r.parts, r.seats, r.bodies, r.hidden, r.wires, r.styles]).toEqual([3, 4, 4, 1, 1, 0]);
    expect(mine(r)).toEqual(['new assembly.step', 'new 2027-01-02T03:04:05+00:00', 'new OpenCAD STEP', 'new Part 001', 'new Part 002', 'new Part 003', 'new assembly', 'seat 1.1']);
    expect(rows).toEqual([{ to: 'Part 001', from: "Hous'ing", id: "Hous'ing", kept: 1, cut: 0 }, { to: 'Part 002', from: '비밀 축', id: '비밀 축', kept: 2, cut: 1 }, { to: 'Part 003', from: 'Plate', id: 'Plate', kept: 1, cut: 0 }]);
    expect([/비밀|Kim|ACME|Secret|SCM440|Sketch|\/\*/i.test(text), ...['PERSON', 'PROPERTY_DEFINITION', 'PRESENTATION_LAYER_ASSIGNMENT', 'GEOMETRIC_CURVE_SET', 'INVISIBILITY', 'MANIFOLD_SOLID_BREP', 'COLOUR_RGB', 'NEXT_ASSEMBLY_USAGE_OCCURRENCE'].map((t) => f.idsOfType(t).length)]).toEqual([false, 0, 0, 0, 0, 0, 3, 1, 4]);
    // 번호에 빈 데가 없고, 머리는 새것이다
    expect([Array.from(f.allIds()).sort((a, b) => a - b).every((id, i) => id === i + 1), f.header.author, f.header.organization, f.header.name, f.header.originatingSystem, f.header.schemas[0]!.slice(0, 17)]).toEqual([true, [''], [''], 'assembly.step', 'OpenCAD STEP', 'AUTOMOTIVE_DESIGN']);
  });

  it('고른 것만 · 고른 것을 뺀 나머지, 이름 그대로와 색 지우기. 사람이 적은 이름에 원본의 글이 들면 그렇다고 한다', async () => {
    const one = await run(data, 'picked', { pick: ['100,0,0'], colors: false });
    const rest = await run(data, 'rest', { pick: ['100,0,0'], colors: false, named: true, title: 'for acme corp', name: 'for acme corp.step' });
    expect([one.r.parts, one.r.seats, one.f.idsOfType('COLOUR_RGB').length, rest.r.parts, rest.r.seats, rest.f.idsOfType('COLOUR_RGB').length]).toEqual([1, 1, 0, 2, 4, 0]);
    expect(mine(rest.r)).toEqual(['kept 비밀 축!', 'kept Plate!', 'new for acme corp.step!', 'new 2027-01-02T03:04:05+00:00', 'new OpenCAD STEP', 'new for acme corp!', 'seat 1.1']);
  });

  it('조립과 부품 파일을 이은 문서는 파일마다 겹치는 번호와 다른 단위를 풀어 한 파일로 모은다', async () => {
    const top = asm('ACME top', (w, c) => [[away(w, c, 'Bolt', 'bolt.stp'), [10, 0, 0]], [away(w, c, 'Nut', 'nut.stp'), [0, 20, 0]], [away(w, c, 'Bolt', 'bolt.stp'), [30, 0, 0], [0, 1, 0]]]);
    const zip = makeZip([{ name: 'top.stp', data: top.bytes() }, { name: 'bolt.stp', data: part('Bolt ACME', 3).bytes() }, { name: 'nut.stp', data: part('Nut ACME', 2, 'inch').bytes() }] as never);
    const { r, f, text } = await run(zip, 'rest', { from: 'acme.zip', pick: ['10,0,0'] });
    expect([r.parts, r.seats, r.bodies, /acme|bolt|nut|top/i.test(text), f.idsOfType('MANIFOLD_SOLID_BREP').length, f.skipped]).toEqual([2, 2, 2, false, 2, 0]);
  });

  it('부품의 표현이 다른 제품의 형상을 비추면 그 형상을 몰래 담지 않고, 형상이 달라지므로 만들지 않는다', async () => {
    const odd = gearbox((w, { box, ctx, asm }) => {
      const o = w.ax2([0, 0, 0]);
      const map = w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${o},#${box.rep}`)},#${w.ax2([0, 0, 5])}`);
      w.place(asm, w.product('Copy', [cube(w, 1).solid, map], ctx), w.ax2([0, 0, 200]), 'C-1');
    });
    await expect(run(odd, 'rest', { pick: ['100,0,0'] })).rejects.toThrow('새 파일을 다시 열어 보니 원본과 달라 만들지 않았습니다');
  });

  it('원본과 견줄 것이 하나라도 다르면 만들지 않는다: 부피 · 자리 · 바디의 수', async () => {
    const spoil = async (touch: (x: ReturnType<typeof seenOf>) => void): Promise<string> => {
      const d = createDoc('a.stp', 1, { scene: (await parseStepFile('a.stp', data)).scene, ms: 1 } as never);
      const { parts } = partsOf(placesOf({ products: d.products, vis: { on: () => true } } as never, []).list, 'all', false);
      const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
      const sent = parts.map((p) => ({ def: p.def, id: p.id, name: p.name, at: p.places.map((x) => x.node.matrix), seen: p.places.map((x) => seenOf(x.ids.map((id) => mesh.get(id)!))) }));
      touch(sent[1]!.seen[1]!);
      return scrubParts({ file: { name: 'a.stp', data: new Blob([data as BlobPart]) }, parts: sent, title: 't', name: 't.step', named: false, colors: true, mm: 1, quality: {} }).then(() => '만듦', (e: Error) => e.message.split(': ')[1]!);
    };
    expect([await spoil(() => {}), await spoil((x) => (x.volume *= 1.001)), await spoil((x) => (x.box[3] += 0.01)), await spoil((x) => x.bodies++)]).toEqual(['만듦', 'Part 002', 'Part 002', 'Part 002']);
  });

  /** 세 자리에 놓인 부품 하나: 바디마다 다른 데 없는 한 변. 자리마다 off의 바디(차례)를 숨긴다 */
  const bodies = async (make: (w: StepText, ctx: number) => number[], off: number[][], more: (w: StepText) => void = () => {}): Promise<{ text: string; rows: Got['rows']; bodies: number }> => {
    const w = new StepText();
    const mm = w.context('mm');
    const asm1 = w.product('A', [], mm, 'SHAPE_REPRESENTATION');
    const p = w.product('P', make(w, mm), mm);
    off.forEach((_, i) => w.place(asm1, p, w.ax2([0, 90 * i, 0]), `u${i}`));
    more(w);
    const data1 = w.bytes();
    const d = createDoc('a.stp', 1, { scene: (await parseStepFile('a.stp', data1)).scene, ms: 1 } as never);
    const all = placesOf({ products: d.products, vis: { on: () => true } } as never, []).list;
    const hid = new Set(all.flatMap((x, i) => off[i]!.map((k) => x.ids[k]!)));
    const { parts, rows } = partsOf(placesOf({ products: d.products, vis: { on: (id: string) => !hid.has(id) } } as never, []).list, 'shown', false);
    const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
    const r = await scrubParts({ file: { name: 'a.stp', data: new Blob([data1 as BlobPart]) }, parts: parts.map((x) => ({ def: x.def, id: x.id, name: x.name, ...(x.whole ? { keep: bodyMarks(d, x)! } : {}), at: x.places.map((q) => q.node.matrix), seen: x.places.map((q) => seenOf(q.ids.map((id) => mesh.get(id)!))) })), title: 't', name: 't.step', named: false, colors: true, mm: 1, quality: {} });
    return { text: await r.blob.text(), rows, bodies: r.bodies };
  };
  const mapped = (w: StepText, ctx: number, solids: number[], at: [number, number, number][]): number[] => {
    const o = w.ax2([0, 0, 0]);
    const m = w.add('REPRESENTATION_MAP', `#${o},#${w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'',(${solids.map((s) => `#${s}`).join()},#${o}),#${ctx}`)}`);
    return at.map((p) => w.add('MAPPED_ITEM', `'',#${m},#${w.ax2(p)}`));
  };
  const twin = (w: StepText, of: number, s: number): number => w.add('TESSELLATED_SOLID', `'',(#${w.add('TRIANGULATED_FACE', `'',#${w.add('COORDINATES_LIST', `'',4,((0.,0.,${s}),(${s},0.,0.),(0.,${s},0.),(0.,0.,0.))`)},4,(),$,(),((1,3,2),(1,2,4),(2,3,4),(3,1,4))`)}),#${of}`);

  it('627차: 숨긴 바디만 빼고, 자리마다 뺀 바디가 다르면 다른 부품으로 적는다. 같은 입체를 두 번 놓은 것도 하나만, 함께 적힌 삼각형도 남기지 않는다', async () => {
    const got = await bodies((w, ctx) => {
      const a = cube(w, 4.44441).solid;
      return [a, twin(w, a, 4.44441), cube(w, 3.33331, [10, 0, 0]).solid, ...mapped(w, ctx, [cube(w, 2.22221).solid], [[20, 0, 0], [30, 0, 0]])];
    }, [[0], [0, 3], []]);
    const only = await bodies((w) => { const a = cube(w, 4.44441).solid; return [a, twin(w, a, 4.44441), cube(w, 3.33331).solid]; }, [[0]]);
    const has = (t: string): boolean[] => ['4.44441', '3.33331', '2.22221', 'TESSELLATED_SOLID'].map((s) => t.includes(s));
    expect([got.bodies, got.rows.map((r) => [r.to, r.kept, r.cut, r.less ?? 0]), has(got.text), only.bodies, has(only.text)]).toEqual([3 + 2 + 4, [['Part 001', 1, 0, 1], ['Part 002', 1, 0, 2], ['Part 003', 1, 0, 0]], [true, true, true, true], 1, [false, true, false, false]]);
  });

  it('627차: 한 묶음으로 놓인 바디 둘 가운데 하나만은 빼지 않고 그렇게 말한다. 삼각형이 가리키는 숨긴 입체는 딸려 가지 않는다', async () => {
    await expect(bodies((w, ctx) => mapped(w, ctx, [cube(w, 5).solid, cube(w, 6, [20, 0, 0]).solid], [[0, 0, 0]]), [[1]])).rejects.toThrow('한 묶음으로 놓인 바디라 하나만 뺄 수 없습니다. 부품째 빼거나 모두 담으십시오: Part 001');
    let veil = 0;
    const got = await bodies((w) => [twin(w, (veil = cube(w, 7.77771).solid), 5), cube(w, 3, [20, 0, 0]).solid], [[]], (w) => void w.add('INVISIBILITY', `(#${w.color(veil, [1, 0, 0])})`));
    // 숨긴 입체와 함께 적힌 삼각형은 화면에도 없다: 담지 않는다
    const lone = await bodies((w) => [twin(w, (veil = cube(w, 7.77771).solid), 5)], [[]], (w) => void w.add('INVISIBILITY', `(#${w.color(veil, [1, 0, 0])})`));
    expect([got.bodies, got.text.includes('7.77771'), lone.bodies, lone.text.includes('7.77771')]).toEqual([1, false, 1, false]);
  });

  it('남은 글은 문장을 해석하지 않고 센다: 겹친 따옴표 · 주석 · 이진 글 · 구역', () => {
    const t = textsOf(new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nFILE_NAME('O''Ring','\\X2\\BE44\\X0\\');\nENDSEC;\nANCHOR;\n<a>=#1;\nENDSEC;\nDATA;\n#1=X('O''Ring','',"0AF",/* 'no' */!MINE('inch'));\nENDSEC;\n`));
    expect([[...t.list], t.comments, t.dark, t.sections, isStandard('INCH'), isStandard('비')]).toEqual([[["O'Ring", 2], ['비', 1], ['inch', 1]], 1, 3, ['HEADER', 'ANCHOR', 'DATA'], true, false]);
  });
});
