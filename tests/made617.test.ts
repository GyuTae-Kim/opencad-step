/**
 * 617차: 전에 만든 부품 찾기(made.ts · madejob.ts) — 답을 손으로 아는 부품들에서 같은 것 · 거울 짝 · 배율만 다른 것 · 조금 다른 것과 무엇이 다른지, 남긴 요약으로 건너뛰는 것이 읽은 것과 같은지. 무작위 견줌은 .runtime/r617/maderand.ts
 */
import { describe, expect, it } from 'vitest';
import { printOf, worth } from '../src/app/made';
import { Finder, type MadeFind, type MadeResponse, type MadeRow } from '../src/app/madejob';
import { partKinds } from '../src/compareparts';
import { blind, type Form, type Node, shift, side, through, write } from './comparecheck';
import { drilled } from './holeText';
import { panel, type Panel, shaft } from './facecheck';
import { mulMM, rot } from './sameForms';
import { inked, soupOf } from './skincheck';
import { extrude, rev, type Seg } from './solids';
import { part } from './speccheck';

type Solid = NonNullable<Node['solid']>;
const base = (): Panel => ({ size: [80, 50, 8], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [10, 10], r: 3 }, { id: 'b', at: [30, 25], r: 4, deep: 5 }, { id: 'c', at: [70, 40], r: 3 }] });
const changed = (go: (p: Panel) => void): Panel => { const p = base(); go(p); return p; };
const mirrored = changed((p) => p.bores.forEach((b) => (b.at = [80 - b.at[0], b.at[1]])));
const away = mulMM(shift(300, -40, 12), mulMM(rot(0, 37), rot(2, 71)));
const doc = (solid: Solid, o: Form = {}, name = '판'): string => write({ name: '조립', kids: [{ name, solid, at: away }] }, o);
const file = (name: string, text: string): { name: string; data: Blob } => ({ name, data: new Blob([text]) });
const now = { ...file('지금.stp', doc(panel(base()).solid)), hidden: false };
type File = Extract<MadeResponse, { type: 'file' }>;

async function find(files: MadeFind['files'], more: Partial<MadeFind> = {}, finder = new Finder()): Promise<{ got: File[]; rows: MadeRow[]; targets: string[] }> {
  const got: File[] = [];
  let targets: string[] = [];
  await finder.find({ now, picks: null, gap: 0.01, share: 0.8, files, ...more }, (m) => {
    if (m.type === 'file') got.push({ id: 0, ...m });
    if (m.type === 'targets') targets = m.targets.map((t) => `${t.name}×${t.count}${t.body ? '(바디)' : ''}`);
  });
  return { got, rows: got.flatMap((x) => x.rows), targets };
}
const say = (r: MadeRow): string => [r.kind, ...(r.mirror ? ['거울'] : []), ...(r.scale ? [`×${Number(r.scale.toFixed(4))}`] : []), ...(r.mesh ? ['그물'] : []), ...r.lines.map((l) => `${l.what}${l.op ? `/${l.op}` : ''}${l.was.map((w) => ` ${w.name} ${Number(w.a.toFixed(3))}→${Number(w.b.toFixed(3))}`).join('')}${l.move ? ` 옮김 ${Number(l.move.toFixed(3))}` : ''}`)].join(' ');

describe('617차 전에 만든 부품 찾기', () => {
  it('돌려 놓았거나 면을 나눠 적었거나 인치로 적은 같은 것은 같다고, 좌우가 바뀐 것은 거울 짝이라고, 구멍 하나 · 두께만 다른 것은 무엇이 몇 mm인지 말한다', async () => {
    const holes = base().bores.filter((b) => !b.deep);
    const flat = { ...base(), bores: holes };
    const cut: Solid = (w) => extrude(w, [([[0, 0], [30, 0], [80, 0], [80, 50], [0, 50], [0, 20]] as [number, number][]).map((p): Seg => ({ p })), ...holes.map((b) => rev([0, 1, 2, 3].map((i): Seg => ({ p: [b.at[0] + 3 * Math.cos((i * Math.PI) / 2), b.at[1] + 3 * Math.sin((i * Math.PI) / 2)], arc: [...b.at, true] }))))], 0, 8);
    const list: [string, string, Partial<MadeFind>?][] = [
      ['same', doc(panel(base()).solid, { unit: 'inch', flat: true })],
      ['mirror', doc(panel(mirrored).solid)],
      ['near hole 옮김 0.5', doc(panel(changed((p) => (p.bores[0]!.at = [10.5, 10]))).solid)],
      ['near hole d 6.05→6', doc(panel(changed((p) => (p.bores[2]!.r = 3.025))).solid)],
      ['near hole depth 5.5→5', doc(panel(changed((p) => (p.bores[1]!.deep = 5.5))).solid)],
      // 온 면이 바뀐 것도 바뀐 만큼만 다르다(앱의 처음 값 80%에서 나온다)
      ['near plane thick 8.1→8 옮김 0.1', doc(panel(changed((p) => (p.size = [80, 50, 8.1]))).solid)],
      ['near hole/new', doc(panel(changed((p) => p.bores.pop())).solid)],
      ['near 거울 hole 옮김 0.5', doc(panel({ ...mirrored, bores: mirrored.bores.map((b, i) => (i ? b : { ...b, at: [b.at[0], b.at[1] + 0.5] })) }).solid)],
      ['scaled ×25.4', doc(panel(base()).solid, { scale: 1 / 25.4 })],
      // 자릿수를 줄여 적어 부피의 비가 25.397인 것
      ['scaled ×25.4', doc(panel(base()).solid, { scale: 1 / 25.4, flat: true, digits: [5, 9] })],
      ['scaled 거울 ×2', doc(panel(mirrored).solid, { scale: 0.5 })],
    ];
    const { rows, targets } = await find(list.map(([, text], i) => file(`${i}.stp`, text)));
    expect([targets, rows.map((r) => [r.file, say(r)])]).toEqual([['판×1'], list.map(([want], i) => [i, want])]);
    expect(rows.every((r) => r.kind === 'near' || r.off! < 0.001)).toBe(true);
    // 축: 지름만, 길이만
    const axle = (d: number, l: number): string => doc(shaft({ steps: [[d / 2, l]] }).solid);
    const rods = await find([file('굵음.stp', axle(20.05, 100)), file('긺.stp', axle(20, 100.5)), file('둘 다.stp', axle(20.1, 100.4)), file('딴것.stp', axle(26, 100))], { now: { ...file('축.stp', axle(20, 100)), hidden: false } });
    expect(rods.rows.map(say)).toEqual(['near cylinder d 20.05→20', 'near plane thick 100.5→100 옮김 0.5', 'near plane thick 100.4→100 옮김 0.4 cylinder d 20.1→20']);
    // 면만 달리 나눠 적은 것
    const split = await find([file('나눔.stp', doc(cut))], { now: { ...file('곧음.stp', doc(panel(flat).solid)), hidden: false } });
    expect(split.rows.map(say)).toEqual(['same']);
    // 관통 구멍뿐인 판은 뒤집으면 곧 거울이라 좌우가 없다: 어느 쪽에서 막았든 거울이라고 하지 않고 구멍 하나가 막혔다고 한다. 거꾸로 찾아도 같다
    const thru = { ...file('관통뿐.stp', doc(panel(flat).solid)), hidden: false };
    const one = (p: Panel, i: number): Panel => ({ ...p, bores: p.bores.map((b, k) => (k === i ? { ...b, deep: 5 } : b)) });
    const [plain, other] = [doc(panel(one(flat, 0)).solid), doc(panel(one({ ...mirrored, bores: mirrored.bores.filter((b) => !b.deep) }, 0)).solid)];
    const notes = (r: MadeRow): string => `${say(r)} ${r.lines.map((l) => l.notes).join()}`;
    expect((await find([file('위.stp', plain), file('밑.stp', other)], { now: thru })).rows.map(notes)).toEqual(['near hole opened', 'near hole opened']);
    expect((await find([file('관통뿐.stp', doc(panel(flat).solid))], { now: { ...file('밑.stp', other), hidden: false } })).rows.map(notes)).toEqual(['near hole closed']);
    // 같다고 볼 거리를 넓히면 그만큼까지는 같은 것이고, 조금 다른 것을 보지 않기로 하면 나오지 않는다
    const wide = file('넓은 것.stp', list[3]![1]);
    expect([(await find([wide], { gap: 0.05 })).rows.map(say), (await find([wide], { share: 1 })).rows]).toEqual([['same'], []]);
  });

  it('스스로 대칭인 것의 거울은 같은 것이고, 0.3 mm 어긋나 거의 대칭인 것의 거울은 거울 짝이다. 정사각 판의 구멍 넷을 45° 돌린 것은 부피와 관성이 같아도 같다고 하지 않는다', async () => {
    // 뚫린 구멍뿐인 판은 뒤집으면 거울이 곧 자기다: 막힌 구멍으로
    const four = (at: [number, number][], hole = blind(3, 8, 5)): Solid => (w) => drilled(w, [80, 50, 8], at.map(([x, y]) => [x, y, hole]));
    const spots = (x: number): [number, number][] => [[x, 10], [60, 10], [60, 40], [20, 40]];
    const turned = (x: number): [number, number][] => spots(x).map(([a, b]) => [80 - a, b]);
    const ring = (deg: number): Solid => (w) => drilled(w, [60, 60, 8], [0, 1, 2, 3].map((i) => ((i * 90 + deg) * Math.PI) / 180).map((a) => [30 + 20 * Math.cos(a), 30 + 20 * Math.sin(a), through(3, 8)]));
    const pair = async (a: Solid, b: Solid): Promise<string[]> => (await find([file('b.stp', doc(b))], { now: { ...file('a.stp', doc(a)), hidden: false } })).rows.map((r) => r.kind);
    expect([await pair(four(spots(20)), four(turned(20))), await pair(four(spots(20.3)), four(turned(20.3))), await pair(four(spots(20.3), through(3, 8)), four(turned(20.3), through(3, 8))), await pair(ring(0), ring(45))]).toEqual([['same'], ['mirror'], ['same'], ['near']]);
  });

  it('조립 속의 부품과 바디도 찾고, 재질과 공차는 적힌 것만 견주며, 그물로 적은 것은 그렇다고 하고, 읽지 못한 파일 · 지금 연 파일은 건너뛰고 계속한다', async () => {
    const t = panel(base());
    const mine = (material?: string, wide = 0): string => {
      const one = part('판', t, { ...(material ? { material } : {}), ...(wide ? { marks: [{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 a'], value: 6, tol: [-wide, wide] as [number, number] }] } : {}) });
      return write({ name: '조립', kids: [one, { ...one, at: away }] });
    };
    const block: Solid = (w) => drilled(w, [30, 20, 10], []);
    const two: Node = { name: '용접한 것', solid: (w) => [t.solid(w) as number, block(w) as number] };
    const files = [
      file('강철.stp', mine('SS400', 0.1)), file('모름.stp', mine()), file('두 바디.stp', write(two)), file('그물.stp', doc(inked(() => soupOf(panel({ ...base(), bores: [] }).solid)), {}, '그물')), file('깨진 것.stp', 'ISO-10303-21;'), file('지금.stp', mine('AL6061', 0.05)),
    ];
    const at = { ...file('지금.stp', mine('AL6061', 0.05)), hidden: false };
    const { got, rows, targets } = await find(files, { now: at, share: 0.6 });
    expect([targets, got.map((g) => (g.fail ? '못 읽음' : g.self ? '지금 파일' : `${g.parts}개`))]).toEqual([['판×2'], ['1개', '1개', '1개', '1개', '못 읽음', '지금 파일']]);
    expect(rows.map((r) => [r.file, r.name, r.count, !!r.body, r.kind, r.spec.map((l) => l.was.map((w) => `${w.a}→${w.b}`).join()).join(), r.unknown.join()])).toEqual([
      [0, '판', 2, false, 'same', '±0.1 mm→±0.05 mm,SS400→AL6061', ''],
      [1, '판', 2, false, 'same', '', 'material,pmi'],
      [2, '용접한 것', 1, true, 'same', '', 'material,pmi'],
      [3, '그물', 1, false, 'near', '', 'material,pmi'],
    ]);
    expect(rows[3]!.mesh).toBe(true);
    // 바디 하나나 놓인 것 하나만 골라도 그 부품이다
    const ids = partKinds(side(await at.data.text())).find((k) => k.name === '판')!.places[1]!.ids;
    expect((await find([files[1]!], { now: at, picks: ids })).targets).toEqual(['판×2']);
  });

  it('남긴 요약으로 볼 것이 없는 파일은 읽지 않고, 볼 것이 있으면 읽어 같은 답을 낸다. 겹쳐 그릴 재료는 놓인 자리에서 다른 면만 담는다', async () => {
    const files = [file('가.stp', doc(panel(changed((p) => (p.bores[0]!.at = [10.5, 10]))).solid)), file('나.stp', doc((w) => drilled(w, [200, 9, 3], [])))];
    const finder = new Finder();
    const first = await find(files, {}, finder);
    const known = files.map((f, i) => ({ ...f, known: JSON.parse(JSON.stringify(first.got[i]!.sum)) as NonNullable<File['sum']> }));
    const again = await find(known, {}, finder);
    expect([again.got.map((g) => !!g.skipped), again.rows]).toEqual([[false, true], first.rows]);
    const [p, q] = [first.got[1]!.sum!.parts[0]!.print!, printOf(partKinds(side(await now.data.text()))[0]!.part!.shape)];
    expect([worth(p, q, 0.01, 0.7), worth(q, q, 0.01, 1)]).toEqual([false, true]);
    const o = (await finder.show({ now, picks: null, gap: 0.01, share: 0.7, file: files[0]!, part: 0, target: 0 }))!;
    // 구멍의 벽 하나씩(지름 6, 높이 8)이 다르고, 판은 놓인 자리(300, −40, 12)에 있다
    const area = (l: Float32Array): number => { let n = 0; for (let i = 0; i < l.length; i += 9) { const [u, v] = [3, 6].map((k) => [0, 1, 2].map((c) => l[i + k + c]! - l[i + c]!)) as [number[], number[]]; n += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; } return n; };
    for (const l of [o.now, o.old]) expect(Math.abs(area(l) / (Math.PI * 6 * 8) - 1)).toBeLessThan(0.03);
    expect(o.edges.length).toBeGreaterThan(12 * 6);
    expect(Math.hypot(...o.origin.map((v, i) => v - [300, -40, 12][i]!))).toBeLessThan(60);
  });
});
