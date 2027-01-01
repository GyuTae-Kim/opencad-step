/**
 * 567차: 모양이 바뀐 부품의 어느 면이 어떻게 달라졌는지(src/facediff.ts · src/facepose.ts · src/app/comparejob.ts rowDetail). 화면은 tests/app/compareview566.test.ts.
 * 아는 손질마다 적힐 말, 허용 거리의 안팎, 배치 행렬(배율 · 거울 · 단위) · 여러 바디 · 여러 번 놓인 부품, 무작위 손질(면마다 이름표를 달아 칠한 면까지 답과 견준다).
 * 무작위 3,000개를 견준 것은 저장소 밖에서 한 번(README 567차)
 */
import { describe, expect, it } from 'vitest';
import { translate } from '../site/i18n.mjs';
import { compareFiles, type DetailLine, type RowDetail } from '../src/app/comparejob';
import { compareRows, faceBits, faceNotes } from '../src/app/compareview';
import { Fmt } from '../src/app/display';
import type { FaceWhat, Note, SizeName } from '../src/facediff';
import { BakedText, blind, bolt, cover, type Form, type Node, NONE, plate, plateMirror, ring4, shift, through, write } from './comparecheck';
import { diffs, judge, told, trial } from './facecheck';
import { type Bore, box, drilled, hexa } from './holeText';
import { rng } from './projectcheck';
import { type M, mulMM, rot } from './sameForms';
import { arched, bottle, extrude, pts, type Seg, slot, turned } from './solids';

type S = NonNullable<Node['solid']>;
const brick = (...a: Parameters<typeof box>): S => (w) => w.solid(hexa(w, box(...a)), '');
const HOLES: Bore[] = [[10, 10, through(3, 8)], [30, 25, blind(4, 8, 5)], [70, 40, through(3, 8)]];
const P = (holes = HOLES, size: [number, number, number] = [80, 50, 8]): S => (w) => drilled(w, size, holes);
/** 네 모서리를 둥글린 판(반지름 0이면 모난 모서리) */
const rounded = (W: number, D: number, H: number, [a, b, c, d]: [number, number, number, number]): S => (w) => {
  const corner = (r: number, from: [number, number], at: [number, number], to: [number, number]): Seg[] => (r ? [{ p: from, arc: [...at, true] }, { p: to }] : [{ p: from }]);
  return extrude(w, [[...corner(a, [0, a], [a, a], [a, 0]), ...corner(b, [W - b, 0], [W - b, b], [W, b]), ...corner(c, [W, D - c], [W - c, D - c], [W - c, D]), ...corner(d, [d, D], [d, D - d], [0, D - d])]], 0, H);
};
const kit = (s: S, at = NONE): Node => ({ name: '조립', kids: [{ name: '부품', solid: s, at }, { name: '곁', solid: brick(0, 0, 0, 7, 11, 13), at: shift(-100, 0, 0) }] });
const one = (a: string, b: string): string[] => diffs(a, b).flatMap(({ d }) => told(d));

describe('567차: 달라진 면을 사람이 읽는 말로', () => {
  const step = (r: number, h: number, R: number, d: number): Seg[] => pts([R, h], [R, h - d], [r, h - d], [r, 0]);
  const sink = (r: number, h: number, R: number): Seg[] => pts([R, h], [r, h - (R - r)], [r, 0]);
  const at = (i: number, b: Bore): Bore[] => HOLES.map((x, k) => (k === i ? b : x));
  const five: [number, number, number, number] = [5, 5, 5, 5];
  const bot = (r: number): S => (w) => bottle(w, [[10, 0], [14, 10], [r, 30], [6, 40], [6, 60], [8, 70], [8, 80]]);
  const slotted = (n: number): S => (w) => extrude(w, [slot(n, 4)], 0, 5);
  /** ㄱ자로 굽힌 판(안쪽 반지름 3) */
  const bent = (t: number): S => (w) => extrude(w, [[...pts([0, 0], [40, 0], [40, t]), { p: [t + 3, t], arc: [t + 3, t + 3, false] }, ...pts([t, t + 3], [t, 30], [0, 30])]], 0, 25);
  /** P를 가로축으로 뒤집어 같은 자리에 놓은 것: 막힌 구멍만 밑에서 열린다 */
  const under: S = (w) => {
    const outer = w.bake;
    const turn = { R: [[1, 0, 0], [0, -1, 0], [0, 0, -1]], t: [0, 50, 8] } as M;
    w.bake = outer ? mulMM(outer, turn) : turn;
    const id = drilled(w, [80, 50, 8], HOLES.map(([x, y, prof]): Bore => [x, 50 - y, prof]));
    w.bake = outer;
    return id;
  };
  // 손질 → 적는 말. 옮기고 돌려 좌표에 바로 적은 파일에서 달리 읽히는 것은 넷째에
  const cases: Record<string, [S, S, string[], string[]?]> = {
    '구멍 지름': [P(), P(at(1, [30, 25, blind(4.5, 8, 5)])), ['hole d9 d 8>9']],
    '구멍 자리': [P(), P(at(1, [32, 25, blind(4, 8, 5)])), ['hole d8 move 2']],
    '구멍 깊이': [P(), P(at(1, [30, 25, blind(4, 8, 6)])), ['hole d8 depth 5>6']],
    '막힌 구멍을 뚫음': [P(), P(at(1, [30, 25, through(4, 8)])), ['hole d8 opened']],
    // 617차: 관통 구멍은 여는 쪽이 없다 — 밑에서 판 막힌 구멍(판을 뒤집어 놓음)을 뚫은 것과, 관통 구멍을 밑에서 막은 것
    '밑에서 막힌 구멍을 뚫음': [under, P(at(1, [30, 25, through(4, 8)])), ['hole d8 opened']],
    '밑에서 막음': [P(at(1, [30, 25, through(4, 8)])), under, ['hole d8 closed']],
    '구멍 더함': [P(), P([...HOLES, [50, 10, through(2, 8)]]), ['hole d4 new']],
    '구멍 뺌': [P(), P(HOLES.slice(0, 2)), ['hole d6 gone']],
    카운터보어: [P(), P(at(2, [70, 40, step(3, 8, 6, 3)])), ['hole d6 bore+']],
    '접시 자리': [P(), P(at(2, [70, 40, sink(3, 8, 5)])), ['hole d6 sink+']],
    '구멍 둘 지름': [P(), P([[10, 10, through(3.2, 8)], HOLES[1]!, [70, 40, through(3.2, 8)]]), ['hole ×2 d6.4 d 6>6.4']],
    '두께(막힌 구멍은 바닥 그대로)': [P(), P([[10, 10, through(3, 10)], [30, 25, blind(4, 10, 7)], [70, 40, through(3, 10)]], [80, 50, 10]), ['hole d8 depth 5>7', 'plane thick 8>10 move 2']],
    // 위로 두꺼워진 것과 아래로 두꺼워진 것은 같은 모양이다: 자리를 모르면 적게 말하는 쪽
    '두께(막힌 깊이 그대로)': [P(), P([[10, 10, through(3, 10)], [30, 25, blind(4, 10, 5)], [70, 40, through(3, 10)]], [80, 50, 10]), ['hole d8 move 2', 'plane thick 8>10 move 2'], ['plane thick 8>10 move 2']],
    '폭과 구멍 지름': [P(), P(at(0, [10, 10, through(3.2, 8)]), [90, 50, 8]), ['hole d6.4 d 6>6.4', 'plane thick 80>90 move 10']],
    '필렛 하나': [rounded(80, 50, 8, five), rounded(80, 50, 8, [5, 7, 5, 5]), ['fillet r7 r 5>7']],
    '필렛 모두': [rounded(80, 50, 8, five), rounded(80, 50, 8, [7, 7, 7, 7]), ['fillet ×4 r7 r 5>7']],
    '필렛 더함': [rounded(80, 50, 8, [0, 0, 5, 5]), rounded(80, 50, 8, [5, 0, 5, 5]), ['fillet r5 new']],
    '필렛 뺌': [rounded(80, 50, 8, five), rounded(80, 50, 8, [5, 5, 5, 0]), ['fillet r5 gone']],
    '둥근 판의 폭': [rounded(80, 50, 8, five), rounded(90, 50, 8, five), ['faces thick 80>90 move 10']],
    '볼트 길이': [bolt(20), bolt(23), ['plane thick 25>28 move 3']],
    '볼트 원을 돌림': [ring4(0), ring4(20), ['hole ×4 d6 move 6.94593']],
    '덮개의 한 곳': [cover(), cover([[7, 6, 0.5]]), ['free gap']],
    '덮개의 두 곳': [cover(), cover([[4, 4, 0.5], [11, 11, -0.2]]), ['free gap']],
    병: [bot(12), bot(12.5), ['free gap']],
    // 617차: 안쪽 면들이 비스듬히 함께 옮겨져 거리로만 적던 것
    '굽힌 판의 두께': [bent(2), bent(2.5), ['faces thick 2>2.5 move 0.70711']],
    '지붕 높이': [(w) => arched(w, 12), (w) => arched(w, 13), ['plane thick 12>13 move 1']],
    '장원 길이': [slotted(20), slotted(21), ['cylinder ×2 r4 move 0.5'], ['cylinder r4 move 1']],
  };
  it('손질마다 한 말로 적고, 옮기고 돌려도 · 단위가 달라도 같다', () => {
    const forms: Record<string, (a: S, b: S) => [string, string]> = {
      '멀리 · mm → inch': (a, b) => [write(kit(a, shift(3000, -2000, 500))), write(kit(b, shift(3000, -2000, 500)), { unit: 'inch' })],
      '옮기고 돌려 좌표에 바로': (a, b) => [write(kit(a), { flat: true }), write(kit(b, mulMM(shift(100, -70, 40), rot(1, 35))), { flat: true })],
    };
    const [got, want]: [Record<string, string[]>, Record<string, string[]>] = [{}, {}];
    for (const [name, [a, b, say, far]] of Object.entries(cases))
      for (const [form, text] of Object.entries(forms)) {
        const found = form.startsWith('옮기고');
        got[`${name} / ${form}`] = one(...text(a, b)).filter((l) => !l.startsWith('찾은 자리'));
        want[`${name} / ${form}`] = found && far ? far : say;
      }
    expect(got).toEqual(want);
  });

  it('0.003 mm 안의 차이는 달라진 면으로 세지 않는다', () => {
    // 폭이 5 mm 달라진 판에서 구멍 하나를 조금씩 고친다
    const hole = (dx: number, dr: number): string[] => one(write(kit(P())), write(kit(P(at(0, [10 + dx, 10, through(3 + dr, 8)]), [85, 50, 8])))).filter((l) => l.startsWith('hole'));
    expect({
      '자리 0.002': hole(0.002, 0), '반지름 0.002': hole(0, 0.002), '자리 0.02': hole(0.02, 0), '반지름 0.01': hole(0, 0.01),
    }).toEqual({ '자리 0.002': [], '반지름 0.002': [], '자리 0.02': ['hole d6 move 0.02'], '반지름 0.01': ['hole d6.02 d 6>6.02'] });
  });
});

/** 덩어리의 한 면(위 · 아래 · 앞 · 뒤 · 왼쪽)에서 파거나 세운 것: 옆모습의 높이는 면 밖이 + */
type Dug = [face: 'top' | 'bottom' | 'front' | 'back' | 'left', at: [number, number], prof: [number, number][]];
const block = (dug: Dug[], [W, D, H]: [number, number, number] = [100, 72, 40]): S => (w) => {
  const outer = w.bake;
  // 면마다 [안에 뚫을 면의 번호, 그 면의 자리(z가 바깥)]
  const seats: Record<Dug[0], [number, M]> = {
    bottom: [0, { R: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], t: [0, 0, 0] }], top: [1, { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, H] }],
    front: [2, { R: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], t: [0, 0, 0] }], back: [3, { R: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], t: [0, D, 0] }],
    left: [4, { R: [[0, 0, -1], [0, 1, 0], [1, 0, 0]], t: [0, 0, 0] }],
  };
  const loops: Record<number, number[][]> = {};
  const walls = dug.flatMap(([face, at, prof]) => {
    const [i, m] = seats[face];
    w.bake = outer ? mulMM(outer, m) : m;
    const t = turned(w, pts(...prof), at, true);
    (loops[i] ??= []).push([w.oe(t.ring[0]!, false)]);
    return t.faces;
  });
  w.bake = outer;
  return w.solid([...hexa(w, box(0, 0, 0, W, D, H), loops), ...walls], '');
};

describe('567차 검토: 짝을 잘못 짓지 않는다', () => {
  const boss = (r: number, h: number): [number, number][] => [[r, 0], [r, h], [0, h]];
  it('하나를 빼고 다른 자리에 다른 것을 더한 것은 옮긴 것이 아니다', () => {
    const say = (a: Dug[], b: Dug[]): string[] => one(write(kit(block(a))), write(kit(block(b))));
    const [here, there]: [Dug, Dug] = [['top', [30, 24], boss(3, 5)], ['top', [80, 36], boss(4, 7)]];
    expect({
      '다른 자리에 굵은 보스': say([here], [there]).sort(),
      '굵어지며 2 mm 옮긴 보스': say([here], [['top', [32, 24], boss(4, 5)]]),
    }).toEqual({
      '다른 자리에 굵은 보스': ['faces gone', 'faces new'],
      '굵어지며 2 mm 옮긴 보스': ['cylinder d8 d 6>8 move 2'],
    });
  });

  it('반지름이 같은 구멍 가운데 하나를 뺀 부품을 돌려 좌표에 바로 적어도 자리를 찾는다', () => {
    const cone = (r: number, d: number): [number, number][] => [[r, 0], [r, -d], [0, -d - r * 0.6]];
    const all: Dug[] = [
      ['top', [30, 24], cone(4, 5)], ['top', [80, 36], cone(3, 5)], ['bottom', [36, 42], boss(2.5, 7)],
      ['front', [25, 20], [[6, 0], [6, -2], [3, -2], [3, -7], [0, -7]]], ['back', [20, 40], cone(4, 7)], ['left', [20, 35], [[3, 0], [3, -5], [0, -5]]],
    ];
    const say = one(write(kit(block(all), mulMM(shift(30, -30, 12), rot(0, 90))), { flat: true }), write(kit(block(all.slice(1)), mulMM(shift(7, 90, -20), rot(1, 25))), { flat: true }));
    expect(say.filter((l) => !l.startsWith('찾은 자리'))).toEqual(['hole d8 gone']);
  });
});

/** 부품 하나를 사상 항목(배율 · 거울)으로 놓은 파일 */
function mapped(solid: S, o: { scale?: number; mirror?: true; metre?: true } = {}): string {
  const w = new BakedText(o.metre ? 1000 : 1);
  const ctx = w.context();
  const origin = w.ax2([0, 0, 0]);
  const inner = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'판',(#${solid(w) as number},#${origin}),#${ctx}`);
  const to = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',#${w.dir([o.mirror ? -1 : 1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([o.mirror ? 80 : 0, 0, 0])},${o.scale ?? 1}.,#${w.dir([0, 0, 1])}`);
  const p = w.product('판', [w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${origin},#${inner}`)},#${to}`)], ctx, 'SHAPE_REPRESENTATION');
  w.place(w.product('조립', [], ctx, 'SHAPE_REPRESENTATION'), p, w.ax2([0, 0, 0]), '판-0');
  return o.metre ? w.toString().replace(/SI_UNIT\(\.MILLI\.,\.METRE\.\)/, 'SI_UNIT($,.METRE.)') : w.toString();
}
interface Shown {
  text: string[];
  detail: RowDetail;
  csv: (string | number)[][];
}
/** 화면이 받는 답과 그 글 */
async function shown(a: string, b: string): Promise<Shown> {
  let ask: ((k: number) => RowDetail) | undefined;
  const r = await compareFiles({ old: { name: 'a.stp', data: new Blob([a]) }, now: { name: 'b.stp', data: new Blob([b]) }, hidden: false }, undefined, (fn) => (ask = fn));
  const f = new Fmt(r.units[1] as 'mm' | 'inch' | 'm');
  const mm = r.units[1] === 'm' ? 1000 : r.units[1] === 'inch' ? 25.4 : 1;
  const k = r.rows.findIndex((x) => x.kind === 'changed');
  const detail = ask!(k);
  return { detail, text: detail.lines.map((l) => faceBits(l, f, mm).map((x) => x.filter(Boolean).join(' ')).join(' / ')).concat(detail.why ?? []), csv: compareRows(r, f, mm, (ko) => ko, new Map([[k, detail]])) };
}

describe('567차: 놓인 꼴마다의 답', () => {
  const seat = (solid: S): string => write({ name: '조립', kids: [{ name: '판', solid }] });
  it('배율 · 거울 · 단위 · 여러 바디', async () => {
    const two = (a: S, b: S): S => (w) => [a(w), b(w)].flat();
    const side = (x: number): S => brick(100, 0, 0, x, 20, 8);
    const files: Record<string, [string, string]> = {
      '같은 배율 2': [mapped(plate(), { scale: 2 }), mapped(plate(0, 0.5), { scale: 2 })],
      '배율 1 → 2': [mapped(plate()), mapped(plate(), { scale: 2 })],
      '거울로 놓은 둘': [mapped(plate(), { mirror: true }), mapped(plate(4), { mirror: true })],
      '거울로 놓은 것과 거울상을 바로 적은 것': [mapped(plate(4), { mirror: true }), seat(plateMirror)],
      거울상: [seat(plate()), mapped(plate(), { mirror: true })],
      'mm → m': [seat(plate()), mapped(plate(0, 0.5), { metre: true })],
      '바디 하나의 길이': [seat(two(P(), side(120))), seat(two(P(), side(125)))],
      '바디 더함': [seat(P()), seat(two(P(), side(120)))],
      '바디 뺌': [seat(two(P(), side(120))), seat(P())],
    };
    const got: Record<string, string[]> = {};
    for (const [name, [a, b]] of Object.entries(files)) got[name] = (await shown(a, b)).text;
    expect(got).toEqual({
      '같은 배율 2': ['구멍 / 지름 16 → 18 mm'],
      '배율 1 → 2': ['pose'],
      '거울로 놓은 둘': ['구멍 Ø8 mm / 4 mm 옮겨졌습니다.'],
      '거울로 놓은 것과 거울상을 바로 적은 것': ['구멍 Ø8 mm / 4 mm 옮겨졌습니다.'],
      거울상: ['mirror'],
      'mm → m': ['구멍 / 지름 0.008 → 0.009 m'],
      '바디 하나의 길이': ['평면 / 마주 보는 면까지 20 → 25 mm / 5 mm 옮겨졌습니다.'],
      '바디 더함': ['면 6개 / 더해짐'],
      '바디 뺌': ['면 6개 / 빠짐'],
    });
  });

  it('여러 번 놓인 부품은 말을 한 번만 하고, 놓인 것마다의 면을 칠한다', async () => {
    const B = P([[10, 10, through(3.5, 8)], [30, 25, blind(4, 8, 6)], [70, 40, through(3, 8)]]);
    const many = (s: S, o: Form = {}): string => write({ name: '조립', kids: [0, 1, 2].map((i) => ({ name: '부품', solid: s, at: mulMM(shift(100 * i, 0, 10 * i), rot(2, 90 * i)) })) }, o);
    const got: Record<string, unknown> = {};
    for (const [name, a, b] of [['배치로', {}, {}], ['좌표에 바로', { flat: true }, { flat: true }], ['배치 → 좌표에', {}, { flat: true }]] as [string, Form, Form][]) {
      const { text, detail, csv } = await shown(many(P(), a), many(B, b));
      got[name] = { text, faces: detail.lines.map((l) => l.now.map((x) => x.join(':')).sort()), dashes: detail.lines.map((l) => l.segs[1] > 0 && l.segs[0] * 6 < detail.edges.length), csv: csv.slice(2) };
    }
    const face = ['달라진 면', '부품', '부품', 1, '', '', '', '', '', ''];
    const want = {
      text: ['구멍 Ø8 mm / 구멍 깊이 5 → 6 mm', '구멍 / 지름 6 → 7 mm'],
      faces: [['step-1:7', 'step-1:8', 'step-2:7', 'step-2:8', 'step-3:7', 'step-3:8'], ['step-1:6', 'step-2:6', 'step-3:6']],
      dashes: [true, true],
      csv: [[...face, '구멍 Ø8 mm · 구멍 깊이 5 → 6 mm'], [...face, '구멍 · 지름 6 → 7 mm']],
    };
    expect(got).toEqual({ 배치로: want, '좌표에 바로': want, '배치 → 좌표에': want });
  });

  it('적을 수 있는 말을 네 언어로 모두 옮긴다', () => {
    const line: DetailLine = { what: 'hole', n: 1, was: [], notes: [], now: [], faces: 3, segs: [0, 0], box: [[0, 0, 0], [0, 0, 0]] };
    const f = new Fmt('mm');
    const whats: FaceWhat[] = ['hole', 'fillet', 'plane', 'cylinder', 'cone', 'sphere', 'torus', 'free', 'faces'];
    const sizes: SizeName[] = ['d', 'r', 'depth', 'thick', 'boreD', 'boreDepth', 'sinkD', 'sinkAngle', 'tip', 'angle'];
    const notes: Note[] = ['opened', 'closed', 'bottom', 'groove', 'bore+', 'bore-', 'sink+', 'sink-'];
    const lines: DetailLine[] = [
      ...whats.map((what) => ({ ...line, what, size: ['d', 8] as ['d', number], n: 4 })),
      ...(['new', 'gone', 'rim', 'odd', 'seats'] as const).map((op) => ({ ...line, op })),
      { ...line, was: sizes.map((name) => ({ name, a: 1, b: 2 })), notes, move: 1.5, turn: 3, gap: 0.2 },
    ];
    const all = new Set(lines.flatMap((l) => faceBits(l, f, 1).map(([ko]) => ko)));
    for (const why of ['pose', 'none', 'mirror', 'lost', undefined] as const) for (const t of faceNotes({ lines, trims: 2, found: true, many: true, why, edges: new Float32Array() })) all.add(t);
    expect(all.size).toBe(43);
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...all].filter((t) => /[가-힣]/.test(translate(t, l) as string)).map((t) => `${l}: ${t}`))).toEqual([]);
    // 화면의 자릿수로는 같은 두 값은 갈릴 때까지 자릿수를 늘린다. 바뀐 치수는 이름 옆에 또 적지 않는다
    expect(faceBits({ ...line, size: ['d', 8.0041], was: [{ name: 'd', a: 8, b: 8.0004 }] }, f, 1)).toEqual([['구멍', ''], ['지름', '8 → 8.0004 mm']]);
  });
});

describe('567차: 면마다 이름표를 달고 손질한 무작위 부품', () => {
  it('적은 줄과 칠한 면이 답과 같다', () => {
    const skip: Record<string, number> = {};
    const seen = new Set<string>();
    const bad: string[] = [];
    let n = 0;
    for (let s = 1; s <= 55; s++) {
      const x = trial(rng(s));
      const v = judge(x);
      if (v.skip) skip[v.skip] = (skip[v.skip] ?? 0) + 1;
      else {
        n++;
        x.tags.forEach((t) => seen.add(t));
        bad.push(...v.wrong.map((w) => `${s} [${x.tags.join(' · ')}] ${w}`));
      }
    }
    expect(bad).toEqual([]);
    expect({ n, skip, 꼴: ['판', '축', '덮개', '쐐기', '제자리', '옮김', '좌표에 바로'].filter((t) => !seen.has(t)) }).toEqual({ n: 51, skip: { '바뀐 것 없음': 4 }, 꼴: [] });
  });
});
