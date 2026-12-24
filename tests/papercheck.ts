/** 570차: 견준 결과 PDF 시험의 도우미 — 갈래가 모두 든 조립 두 판과 그 답 */
import { type Node, NONE, plate, plateMirror, shift, write } from './comparecheck';
import { panel, shaft } from './facecheck';
import { box, hexa } from './holeText';
import { mulMM, rot } from './sameForms';
import { board, inked, soupOf } from './skincheck';
import { part, type Spec } from './speccheck';
import { cube } from './stepText';

const bracket = (at2: number, r2: number) =>
  panel({ size: [80, 50, 10], corner: [6, 6, -5, 0], bores: [{ id: 'A', at: [15, 12], r: 4 }, { id: 'B', at: [at2, 30], r: 5, bore: [8, 4] }, { id: 'C', at: [65, 12], r: r2 }] });
const block = (s: number): NonNullable<Node['solid']> => (w) => cube(w, s).solid;
const sheet = (x: number) => inked(() => soupOf(board({ size: [70, 40, 6], holes: [[12, 10, 4], [x, 25, 5], [58, 30, 3]] })));
const open: NonNullable<Node['solid']> = (w) => w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${w.add('OPEN_SHELL', `'',(${hexa(w, box(0, 0, 0, 24, 16, 5)).slice(0, 5).map((f) => `#${f}`).join(',')})`)})`);

/** 갈래가 모두 든 조립. 자리는 부품마다 100 mm 넘게 떨어져 있다 */
export function bothParts(): [Node[], Node[]] {
  const spec = (over: Spec = {}): Spec => ({ colors: { '': [0.2, 0.4, 0.8] }, material: 'S45C', items: [['도번', 'A-100']], ...over });
  const size = (value: number, tol: [number, number]): Spec => ({ marks: [{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 A'], value, tol }] });
  const [old, now] = [bracket(40, 3), bracket(46, 4)];
  const axis = shaft({ steps: [[8, 12], [5, 40], [3, 50]] });
  const pin = shaft({ steps: [[6, 4], [3, 24]] });
  const knob = panel({ size: [40, 40, 12], corner: [8, 8, 8, 8], bores: [{ id: 'A', at: [20, 20], r: 6 }] });
  const lid = panel({ size: [60, 30, 5], corner: [0, 0, 0, 0], bores: [{ id: 'A', at: [15, 15], r: 3 }] });
  const at = (x: number, y = 0, z = 0) => shift(x, y, z);
  const still: Node[] = [...[0, 1, 2, 3, 4].map((i) => ({ name: '받침', solid: block(20), at: at(100 * i, 400) })), { name: '밑판', solid: plate(), at: at(0, 600) }];
  return [
    [
      ...[0, 1, 2].map((i) => part('브래킷 (앞)', old, size(8, [-0.1, 0.1]), at(0, 100 * i))),
      { name: 'Side plate', solid: plate(3), at: at(150) },
      { name: 'Welded sheet', solid: sheet(30), at: at(300) },
      { ...part('축', axis, {}, at(450)) },
      { ...part('핀 M6', pin, {}, at(550)) },
      { ...part('손잡이', knob, {}, at(650)) },
      { ...part('덮개', lid, spec(), at(750)) },
      { name: '옛 이름', solid: block(25), at: at(900) },
      { name: '얇은 판', solid: open, at: at(1000) },
      ...still,
    ],
    [
      ...[0, 1, 2].map((i) => part('브래킷 (앞)', now, size(8, [-0.05, 0.2]), at(0, 100 * i))),
      { name: 'Side plate', solid: plateMirror, at: at(150) },
      { name: 'Welded sheet', solid: sheet(38), at: at(300) },
      { ...part('축', axis, {}, at(450, 12, 5)) },
      { ...part('핀 M6', pin, {}, mulMM({ ...NONE, t: [550, 0, 0] }, rot(1, 30))) },
      { name: '새 손잡이', solid: shaft({ steps: [[14, 6], [9, 20]], round: 2 }).solid, at: at(650, 200) },
      { ...part('덮개', lid, spec({ colors: { '': [0.9, 0.3, 0.1] }, material: 'SUS304', items: [['도번', 'A-101'], ['비고', '도장']] }), at(750)) },
      { name: '새 이름', solid: block(25), at: at(900) },
      { name: '얇은 판', solid: open, at: at(1000) },
      ...still,
    ],
  ];
}
export const bothTexts = (): [string, string] => bothParts().map((kids) => write({ name: '조립', kids })) as [string, string];
