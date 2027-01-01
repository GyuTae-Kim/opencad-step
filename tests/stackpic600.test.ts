/** 600차: 공차 쌓기의 그림과 표(src/app/stackpic.ts · stackpaper.ts), 기억한 사슬에서 면 다시 찾기(stackkeep.ts), 검사표의 줄과 치수의 짝(stackgot.ts). 답은 손셈이다 */
import { expect, it } from 'vitest';
import { dec, readTol, type Row } from '../src/app/inspect';
import { chainOf, type Set1, stackOf, tellLink } from '../src/app/stack';
import { type Body1, nextFaces, readFace, type Seen } from '../src/app/stackface';
import { laps } from '../src/app/stackpath';
import { type End, seatOf, valueAt } from '../src/app/stackgot';
import { findFaces, keptFace } from '../src/app/stackkeep';
import { stackCsv, stackPdf, type StackSource } from '../src/app/stackpaper';
import { pickPlanes, rowsFor, spreadOut } from '../src/app/stackpic';
import { reportOf } from '../src/app/stacksay';
import type { V3 } from '../src/math';
import { type M, mulMM, rot } from './sameForms';
import { NONE, shift, write } from './comparecheck';
import { box, hexa } from './holeText';
import { extrude, pts, revolve } from './solids';
import { readText, type Solid } from './wallcheck';

const block = (...a: [number, number, number, number, number, number]): Solid => (w) => w.solid(hexa(w, box(...a)));
/** 안쪽 너비가 wide인 집에 20과 29.5를 넣은 조립을 at에 놓는다 */
function house(wide: number, at: M = NONE) {
  const d = readText(write({ name: 'Asm', kids: [
    { name: 'Housing', solid: (w) => extrude(w, [pts([-5, -5], [wide + 5, -5], [wide + 5, 20], [wide, 20], [wide, 0], [0, 0], [0, 20], [-5, 20])], 0, 20), at },
    { name: 'Spacer', solid: block(0, 0, 0, 20, 20, 20), at }, { name: 'Block', solid: block(20, 0, 0, 49.5, 20, 20), at },
  ] }));
  const names = ['Housing', 'Spacer', 'Block'];
  const bodies = d.scene.meshes.map((mesh, i): Body1 => ({ mesh, table: d.faces!.tables[d.faces!.tableOf.get(mesh.id)!]!, part: String(i) }));
  const way = at.R.map((r) => r[0]!) as V3;
  const dot = (a: V3, b: readonly number[]): number => a[0] * b[0]! + a[1] * b[1]! + a[2] * b[2]!;
  const face = (part: string, n: 1 | -1, x: number): Seen => {
    const b = bodies[names.indexOf(part)]!;
    return Array.from({ length: b.table.stepIds.length }, (_, f) => readFace(b, f, d.faces!.kinds)!).find((q) => dot(way, q.use.dir!) * n > 0.999 && Math.abs(dot(way, q.use.at) - dot(way, at.t) - x) < 1e-6)!;
  };
  const picks = [face('Block', 1, 49.5), face('Block', -1, 20), face('Spacer', 1, 20), face('Spacer', -1, 0), face('Housing', 1, 0), face('Housing', -1, wide)];
  return { d, bodies, picks, way, parts: ['Block', 'Block', 'Spacer', 'Spacer', 'Housing', 'Housing'], nameOf: (id: string) => names[d.scene.meshes.findIndex((m) => m.id === id)]! };
}

it('600차: 자르는 평면은 비스듬히 놓은 조립에서도 틈의 방향을 담고 사슬의 면을 모두 지난다. 이름표는 차례를 지키며 벌어지고 화살표는 겹치지 않는 줄에 놓인다', () => {
  const x = house(50, mulMM(shift(100, 30, 7), mulMM(rot(2, 33), rot(1, 21))));
  const planes = pickPlanes(x.bodies, x.picks, x.way, x.d.faces!.kinds);
  expect(planes.map((p) => [Number(Math.abs(p.normal.reduce((n, v, i) => n + v * x.way[i]!, 0)).toFixed(9)), p.cuts.filter((c) => c.length).length])).toEqual(planes.map(() => [0, 6]));
  expect([planes.length > 1, spreadOut([10, 10, 10, 50], 6, 0, 100), spreadOut([1, 2], 6, 0, 100), spreadOut([97, 99], 6, 0, 100), rowsFor([[0, 10], [12, 20], [5, 15], [30, 40]], 1)]).toEqual([true, [4, 10, 16, 50], [0, 6], [94, 100], [0, 0, 1, 0]]);
});

it('600차: 저장한 표와 도면은 화면과 같은 수를 적고, 화살표의 길이는 그 축척의 실제 길이다', () => {
  const x = house(50);
  const chain = chainOf(x.picks.map((p) => p.use), 'auto', 4);
  if ('fault' in chain) throw new Error(chain.fault);
  const sets: Set1[] = [{ own: readTol('±0.1', 'size')!, got: dec('29.52')! }, { own: readTol('+0.1/0', 'size')! }, { own: readTol('0', 'size')! }];
  const told = chain.links.map((l, i) => tellLink(l, sets[i], 'mm'));
  const stack = stackOf(chain, told);
  const need = { min: dec('0.45'), max: null };
  const report = reportOf(chain, told, sets, stack, { unit: 'mm', places: 4, way: 'auto', soft: false, need });
  const s: StackSource = { d: x.d, name: 'A, 1', picks: x.picks, parts: x.parts, bodies: x.bodies, chain, told, sets, stack, report, unit: 'mm', places: 4, need: '≥ 0.45 mm', extras: [] };
  const rows = (stackCsv(s).text as string).replace('\ufeff', '').trim().split(/\r?\n/);
  expect([rows[0], ...rows.filter((r) => /^[1-6] → \d,|^가장|^잰/.test(r))]).toEqual([
    '공차 쌓기,"A, 1"',
    '1 → 2,Block,길이,29.5,±0.1,29.4,29.6,mm,-1,0.2,66.7,29.52,넣은 공차',
    // 더하기로 시작하는 글은 엑셀이 식으로 읽지 않게 작은따옴표를 단다
    "3 → 4,Spacer,길이,20,'+0.1/0,20,20.1,mm,-1,0.1,33.3,,넣은 공차",
    '5 → 6,Housing,길이,50,±0,50,50,mm,1,0,,,넣은 공차',
    '가장 나쁠 때,0.3,0.6,mm,가장 작을 때 요구보다 0.15 mm 작습니다',
    '잰 값으로,0.38,0.48,mm,가장 작을 때 요구보다 0.07 mm 작습니다; 재지 않은 치수 2개는 공차의 범위로 셈했습니다.',
  ]);
  // 하나만 조여서는 모자란 것(624차). 공차를 모르는 치수가 있으면 답과 몫을 비운다
  expect(rows.filter((r) => r.includes('조여서는'))).toEqual(['1 → 2 Block 길이,0.2,66.7,이것만 조여서는 모자랍니다', '3 → 4 Spacer 길이,0.1,33.3,이것만 조여서는 모자랍니다']);
  const half = [told[0]!, told[1]!, tellLink(chain.links[2]!, {}, 'mm')];
  const open = (stackCsv({ ...s, told: half, sets: [sets[0]!, sets[1]!, {}], report: reportOf(chain, half, [sets[0]!, sets[1]!, {}], stackOf(chain, half), { unit: 'mm', places: 4, way: 'auto', soft: true, need }) }).text as string).split(/\r?\n/);
  expect(open.filter((r) => /^[15] → \d,|^가장|^잰|^제곱/.test(r))).toEqual(['1 → 2,Block,길이,29.5,±0.1,29.4,29.6,mm,-1,0.2,,29.52,넣은 공차', '5 → 6,Housing,길이,50,,,,mm,1,0,,,공차를 모름', '가장 나쁠 때,모름,모름,mm,', '5 → 6,공차를 모르는 치수가 있어 틈의 범위를 내지 않습니다. 공차를 넣으십시오. 흔들리지 않는 치수면 0을 넣으십시오.']);
  const file = stackPdf(s, null);
  const text = file.text as string;
  // 2:1이라 29.5 mm인 치수의 선은 59 mm에서 화살촉에 든 몫(2.4 × 0.8)을 뺀 것이다
  const lines = [...text.matchAll(/^([\d.-]+) ([\d.-]+) m\n([\d.-]+) ([\d.-]+) l\nS$/gm)].map((m) => Number(Math.abs(Number(m[3]) - Number(m[1])).toFixed(3)));
  expect([file.notes, [57.08, 38.08, 98.08].map((v) => lines.includes(v)), ['29.5 \\2610.1', '20 +0.1/0', '1/2', '2:1'].map((t) => text.includes(`(${t})`))]).toEqual([['공차 쌓기의 그림과 표를 PDF로 저장했습니다: 모두 2쪽.'], [true, true, true], [true, true, true, true]]);
});

it('600차: 기억한 면은 고친 파일에서도 같은 이름의 부품에서 찾고, 옮겨진 면과 없어진 면을 가른다', () => {
  const [old, now] = [house(50), house(51)];
  const kept = old.picks.map((p, i) => keptFace(p, old.parts[i]!));
  const near = 2e-3;
  const same = findFaces(kept, old.bodies, old.d.faces!.kinds, old.nameOf, near);
  const moved = findFaces(kept, now.bodies, now.d.faces!.kinds, now.nameOf, near);
  const gone = findFaces(kept, now.bodies.slice(0, 2), now.d.faces!.kinds, now.nameOf, near);
  expect([same.faces.map((f) => f!.use.id), same.moved, moved.moved, moved.faces[5]!.use.at[0], gone.lost]).toEqual([old.picks.map((p) => p.use.id), [], [5], 51, [0, 1]]);
});

it('600차: 검사표의 줄은 같은 면 · 같은 축 · 같은 두 끝을 잰 것만 잇는다. 공칭만 같은 것은 잇지 않는다', () => {
  const row = (x: Partial<Row>): Row => ({ group: 'dim', code: 'pmi.D@9', what: '', name: '', sign: '', nominal: '20', unit: 'mm', places: 0, tol: null, mods: '', datums: '', count: 1, at: [], marks: [], no: '1', cells: ['20.03'], ...x });
  const [left, hole]: End[] = [{ step: 7, kind: 'plane', at: [0, 5, 5], dir: [-1, 0, 0] }, { step: 8, kind: 'round', at: [20, 10, 3], dir: [0, 0, 1], r: 4, inner: true }];
  const right: End = { step: 9, kind: 'plane', at: [20, 5, 5], dir: [1, 0, 0] };
  const long = { what: 'length' as const, nominal: dec('20')! };
  const size = { what: 'diameter' as const, nominal: dec('8')! };
  const span = (): [number, number] => [0, 60];
  const at = (x: Row, l: typeof long | typeof size, ends: End[]): number => seatOf(x, l, ends, span, 2e-3);
  const seats: V3[] = [[50, 10, 6], [20, 10, 6]];
  const holes = row({ group: 'hole', code: 'hole.d@A', nominal: '8', count: 2, at: seats, cells: ['8.02 8.05'] });
  const place = (k: 'x' | 'y', p: V3): Row => row({ group: 'hole', code: `hole.${k}@A2`, at: [p], marks: [{ texts: [], at: p, n: [0, 0, 1], r: 4 }] });
  expect({
    '두 면을 가리키는 PMI': at(row({ faces: [7, 9] }), long, [left!, right]),
    '다른 면의 PMI': at(row({ faces: [7, 3] }), long, [left!, right]),
    '전체 치수의 두 끝': at(row({ group: 'size', code: 'size.0', span: [[0, 0, 0], [20, 0, 0]] }), long, [right, left!]),
    '길이가 같은 다른 전체 치수': at(row({ group: 'size', code: 'size.1', span: [[0, 0, 0], [0, 20, 0]] }), long, [right, left!]),
    '둘째 구멍의 지름': at(holes, size, [hole!]),
    '축은 구멍의 줄이 아니다': at(holes, size, [{ ...hole!, inner: false }]),
    '왼쪽 끝에서 잰 자리': at(place('x', seats[1]!), long, [left!, hole!]),
    '아래에서 잰 자리': at(place('y', seats[1]!), long, [left!, hole!]),
    '다른 구멍의 자리': at(place('x', seats[0]!), long, [left!, hole!]),
    '지금 잰 것': at(row({ group: 'own', code: 'own.거리@0' }), long, [left!, right]),
  }).toEqual({ '두 면을 가리키는 PMI': 0, '다른 면의 PMI': -1, '전체 치수의 두 끝': 0, '길이가 같은 다른 전체 치수': -1, '둘째 구멍의 지름': 1, '축은 구멍의 줄이 아니다': -1, '왼쪽 끝에서 잰 자리': 0, '아래에서 잰 자리': -1, '다른 구멍의 자리': -1, '지금 잰 것': -1 });
  // 여럿인 줄은 모두 적었을 때만
  expect([valueAt(holes, 1, 0), valueAt({ ...holes, cells: ['8.02'] }, 0, 0), valueAt(holes, 0, 1)]).toEqual([dec('8.05'), null, null]);
});

it('624차: 평면에 얹힌 둥근 면은 삼각형의 꼭짓점이 꼭 맨 밑에 오지 않아도 닿은 것이고, 같은 높이의 어깨와 그보다 구멍이 큰 고리는 닿은 것이 아니다', () => {
  const d = readText(write({ name: 'Asm', kids: [
    { name: 'Base', solid: block(-30, -30, -5, 30, 30, 0) },
    // y축의 굴림대를 제 축으로 7° 돌려 얹었다
    { name: 'Roller', solid: (w) => revolve(w, pts([0, -10], [10, -10], [10, 10], [0, 10])), at: mulMM(shift(0, 0, 10), mulMM(rot(0, 90), rot(2, 7))) },
  ] }));
  const bodies = d.scene.meshes.map((mesh, i): Body1 => ({ mesh, table: d.faces!.tables[d.faces!.tableOf.get(mesh.id)!]!, part: String(i) }));
  const wall = Array.from({ length: bodies[1]!.table.stepIds.length }, (_, f) => readFace(bodies[1]!, f, d.faces!.kinds)!).find((q) => q.use.kind === 'round')!;
  expect(nextFaces(bodies, [wall], [0, 0, 1], d.faces!.kinds, 0.002).map((x) => x.faces.map((f) => f.mesh === bodies[0]!.mesh.id).join())).toEqual(['true']);
  // 반지름 6 ~ 10의 어깨(서른여섯 모)와 10 ~ 15의 고리(스물네 모를 2° 돌린 것), 9 ~ 15의 고리
  const ring = (a: number, b: number, n: number, turn: number): V3[] => Array.from({ length: n }, (_, i): V3[] => { const p = (r: number, k: number): V3 => [r * Math.cos((k * 2 * Math.PI) / n + turn), r * Math.sin((k * 2 * Math.PI) / n + turn), 0]; return [p(a, i), p(b, i), p(b, i + 1), p(a, i), p(b, i + 1), p(a, i + 1)]; }).flat();
  const E: [V3, V3, V3] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
  expect([laps(ring(6, 10, 36, 0), ring(10, 15, 24, 0.035), E), laps(ring(6, 10, 36, 0), ring(9, 15, 24, 0.035), E), laps(ring(6, 10, 36, 0), ring(6, 10, 24, 0.035), E)]).toEqual([false, true, true]);
});
