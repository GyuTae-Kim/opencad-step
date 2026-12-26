/**
 * 564차: 투영도의 구멍 표와 꼬리표 — 손으로 답을 아는 판들. 속성 탭과 같은 꼬리표 · 값, 원점, 가려지거나 기운 구멍, 둥글거나 기운 면, 단면, 번호 차례, 많은 구멍의 단, 끄면 563차와 같은 파일.
 * 합성 STEP이다(실제 CAD 파일 아님). 저장한 DXF를 다시 읽어 견준다
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY, type DisplaySettings } from '../../src/app/display';
import type { Hole } from '../../src/app/holes';
import { holeSheet, plain, planTable, WORDS } from '../../src/app/holesheet';
import type { HoleRow } from '../../src/app/holetable';
import { projectNote } from '../../src/app/projectrun';
import en from '../../site/locales/en.json';
import { barrel, carved, type Cap, disc, slope } from '../cellText';
import { type Loaded, load, save } from '../centercheck';
import { checkSheet, plateModel, readTable, tagsOf } from '../holecheck';
import { drilled } from '../holeText';
import { rng } from '../projectcheck';
import { extrude, FreeText, pts, rect } from '../solids';
import type { P3, StepText } from '../stepText';

const holes = DEFAULT_DISPLAY;
type What = Exclude<Parameters<typeof save>[1], string>;
const draw = (d: Loaded, what: Partial<What> = {}, n: number[] = [0, 0, 1]) => save(d, { how: 'view', notes: true, holes, ...what }, n);
const lines = (r: ReturnType<typeof draw>): string[] => readTable(r.dxf).map((l) => `${l.view ? `${l.view} ` : ''}${l.tag} ${l.x},${l.y} ${l.size.join(' / ')}`);
/** 도면에서의 원점(작은 원의 가운데) */
const zeroOf = (r: ReturnType<typeof draw>): [number, number] => {
  const c = r.dxf.entities.find((e) => e.layer === 'HOLE_TABLE' && e.type === 'CIRCLE')!.c;
  return [c.get(10)![0]!, c.get(20)![0]!];
};
const thru = (r: number, h = 10) => pts([r, h], [r, 0]);
/** 부품들을 자리에 놓은 조립 */
function placed(w: StepText, list: [name: string, solids: number[], ax: [P3, P3?, P3?]][], u: 'mm' | 'inch' = 'mm'): Loaded {
  const c = w.context(u);
  const at = list.map(([, , ax]) => w.ax2(...ax));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  list.forEach(([name, solids], i) => w.place(root, w.product(name, solids, c), at[i]!, `자리-${i}`));
  return load(w);
}
const PLATE = [
  'A1 60,60 %%c5 Blind 8 / Conical bottom 118%%d', 'B1 10,70 %%c6.6 Through 12 / Hole grid 2 x 2 / Spacing 60 x 100', 'B2 110,70 %%c6.6 Through 12 / Hole grid 2 x 2 / Spacing 60 x 100', 'B3 10,10 %%c6.6 Through 12 / Hole grid 2 x 2 / Spacing 60 x 100', 'B4 110,10 %%c6.6 Through 12 / Hole grid 2 x 2 / Spacing 60 x 100',
  'C1 40,40 %%c8.5 Through 12 / Counterbore %%c14 depth 7', 'C2 80,40 %%c8.5 Through 12 / Counterbore %%c14 depth 7',
];

describe('564차 구멍 표와 꼬리표', () => {
  it('판의 구멍마다 꼬리표 · 원점에서의 자리 · 지름과 깊이를 적고, 원점은 그림의 왼쪽 아래 귀다', () => {
    const d = load(plateModel());
    const r = draw(d);
    expect(lines(r)).toEqual(PLATE);
    expect(r.holes).toEqual([7, 0, 0]);
    // 도면층은 하나 더. 글은 어느 CAD의 기본 글꼴에나 있는 글자뿐이다
    expect(r.dxf.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'HIDDEN', 'CENTER', 'DIMENSIONS', 'HOLE_TABLE']);
    expect(new Set(r.dxf.words.map((w) => w.layer))).toEqual(new Set(['HOLE_TABLE']));
    expect(r.dxf.words.filter((w) => !/^[ -~]+$/.test(w.text))).toEqual([]);
    expect(r.dxf.words.map((w) => w.text)).toEqual(expect.arrayContaining(['Hole table (mm)', 'X, Y from 0,0 at the lower left of the view', '0,0']));
    const [x, y] = zeroOf(r);
    const line = r.dxf.entities.filter((e) => e.layer === 'VISIBLE' && e.type === 'LINE').flatMap((e) => e.at);
    expect([x, y]).toEqual([Math.min(...line.map((p) => p[0])), Math.min(...line.map((p) => p[1]))]);
    // 꼬리표마다 제 구멍 곁이고 글 · 선 · 치수와 겹치지 않는다. 꼬리표는 속성 탭의 표 · 3D 번호와 같다
    const own = new Map([...tagsOf(d)].map(([t, at]) => [t, { at: [x + at[0]![0], y + at[0]![1]] as [number, number], r: { A: 2.5, B: 3.3, C: 7 }[t[0]!]! }]));
    expect(checkSheet(r.dxf, own)).toEqual({ bad: [], near: 7, led: 0 });
  });

  it('끄면 563차와 같은 파일이고, 켜도 정면으로 보이는 구멍이 없으면 같다', () => {
    const d = load(plateModel());
    // 중심선이 원에서 나오는 길이는 원의 꺾은선을 두른 상자에서 와, 원을 나눈 수가 바뀌면 1e-8 mm쯤 움직인다(602차). 중심선이 있는 넷은 0.00001 mm까지, 없는 넷은 바이트까지 본다
    const near = (t: string): string => t.replace(/-?\d+\.\d{5,}/g, (v) => (Number(v) + 1e-9).toFixed(5));
    const sha = (how: What['how'], notes: boolean): string => {
      const { text } = save(d, { how, notes, plane: { normal: [0, 0, 1], offset: 9 } }, [0, 0, 1]);
      return createHash('sha256').update(notes ? near(text!) : text!).digest('hex').slice(0, 16);
    };
    // 563차 소스로 저장한 파일의 값. 중심선을 넣은 넷은 572차에 바뀌었다: 네 귀의 구멍이 2 × 2 격자라 중심선 넷으로 잇는다
    expect((['third', 'first', 'view', 'section'] as const).flatMap((how) => [sha(how, true), sha(how, false)])).toEqual([
      'e6904e0bafa97293', 'de991ba5ce99218d', '49beb31ef0c8e8ec', '8678bd96a5a18947', 'fde144f224d37c4b', '6bbdb758ed4d91af', '623bd35a0482425f', '88a4ad8ff6b831c5',
    ]);
    const side = draw(d, {}, [1, 0, 0]);
    expect([side.holes, side.text === save(d, { how: 'view', notes: true }, [1, 0, 0]).text]).toEqual([[0, 7, 0], true]);
  });

  it('세 그림: 그림마다 제 원점에서 재고 그 이름 아래에 적는다. 같은 규격의 번호는 그림을 넘어 이어진다', () => {
    const w = new FreeText();
    // 위 · 앞 · 오른쪽을 보는 판 셋(30 × 20 × 10). 구멍은 판의 (8, 6)에 하나씩, 위의 것은 둘
    const plate = (more: boolean): number[] => [drilled(w, [30, 20, 10], (more ? [8, 22] : [8]).map((x) => [x, 6, thru(2)]))];
    const d = placed(w, [['위', plate(true), [[0, 40, 0]]], ['앞', plate(false), [[0, 0, 40], [0, -1, 0], [1, 0, 0]]], ['옆', plate(false), [[60, 0, 80], [1, 0, 0], [0, 1, 0]]]]);
    const r = draw(d, { how: 'third' });
    // 앞에서 본 그림의 왼쪽 아래는 (0, 0), 위에서 본 그림은 (0, -10), 오른쪽에서 본 그림은 (-10, 0)
    expect(lines(r)).toEqual(['Front B1 8,46 %%c4 Through 10', 'Top A1 8,56 %%c4 Through 10', 'Top A2 22,56 %%c4 Through 10', 'Right C1 18,86 %%c4 Through 10']);
    expect(r.holes).toEqual([4, 0, 0]);
    expect(r.dxf.words.filter((x) => x.text === '0,0')).toHaveLength(3);
    // 본 방향에서만 보면 나머지는 기운 것이다. 앞에서는 앞의 판만
    const front = draw(d, {}, [0, -1, 0]);
    expect([lines(front), front.holes]).toEqual([['B1 8,46 %%c4 Through 10'], [1, 3, 0]]);
  });

  it('가려진 구멍은 빼고 그 수를 말한다: 볼트 머리에 덮인 것, 지름이 같은 앞 판 너머의 것, 뒤에서 막힌 것, 1도 기운 것', () => {
    const w = new FreeText();
    const tilt = Math.PI / 180;
    const d = placed(w, [
      ['윗판', [drilled(w, [60, 20, 10], [[10, 10, thru(3)], [30, 10, thru(3)], [50, 10, thru(3)]])], [[0, 0, 0]]],
      // 가운데 것은 더 작아 앞 구멍 너머로 보인다
      ['아랫판', [drilled(w, [60, 20, 10], [[10, 10, thru(3)], [30, 10, thru(2)], [50, 10, thru(2)]])], [[0, 0, -10]]],
      ['볼트', [extrude(w, [rect(45, 5, 55, 15)], 10, 14)], [[0, 0, 0]]],
      ['막힘', [drilled(w, [20, 20, 10], [[10, 10, pts([4, 10], [4, 3], [0, 3])]])], [[80, 20, 0], [0, 0, -1], [1, 0, 0]]],
      ['기움', [drilled(w, [20, 20, 10], [[10, 10, thru(4)]])], [[120, 0, 0], [Math.sin(tilt), 0, Math.cos(tilt)], [Math.cos(tilt), 0, -Math.sin(tilt)]]],
    ]);
    const r = draw(d);
    expect([lines(r), r.holes]).toEqual([['A1 10,10 %%c6 Through 10 / Holes in a row 3 / Spacing 20', 'A2 30,10 %%c6 Through 10 / Holes in a row 3 / Spacing 20', 'B1 30,10 %%c4 Through 10'], [3, 5, 0]]);
    // 뒤에서 보면 가로가 뒤집힌다(폭은 0부터 기운 판의 끝까지). 막힌 구멍이 보이고 볼트에 막힌 관통은 아랫판의 작은 구멍 너머라 안 보인다
    const back = draw(d, {}, [0, 0, -1]);
    expect(lines(back).map((x) => x.replace(/ [\d.]+,/, ' x,'))).toEqual(['B1 x,10 %%c4 Through 10', 'B2 x,10 %%c4 Through 10', 'C1 x,10 %%c6 Through 10', 'D1 x,10 %%c8 Blind 7 / Flat bottom']);
    expect(back.holes).toEqual([4, 4, 0]);
  });

  it('둥근 면 · 가파른 면에 난 구멍도 정면으로 보면 붙인다', () => {
    const one = (caps: [Cap?, Cap?], cut = disc(0, 0, 5, [0, 10])): Loaded => {
      const w = new FreeText();
      w.product('p', [carved(w, [-30, -17, 30, 17], [cut], caps)], w.context());
      return load(w);
    };
    const tube = one([barrel(-15, 18), barrel(-15, 25)]);
    // 속성 탭의 근삿값 표시(≈)는 물결로
    for (const n of [[0, 0, 1], [0, 0, -1]]) expect(lines(draw(tube, {}, n))).toEqual(['A1 30,17 %%c10 Through ~ 7.708']);
    expect(lines(draw(one([undefined, slope(20, 1, 0)], disc(0, 0, 4, [4, 10]))))).toEqual(['A1 30,17 %%c8 Blind 20 / Flat bottom']);
  });

  it('단면도: 자르는 평면이 지나거나 그 아래에서 보이는 구멍만 적고, 꼬리표는 그 자리에 그려진 원 곁에 놓는다', () => {
    const d = load(plateModel());
    const cut = (offset: number, normal: [number, number, number] = [0, 0, 1]) => draw(d, { how: 'section', plane: { normal, offset } });
    expect([lines(cut(9)), cut(9).holes]).toEqual([PLATE, [7, 0, 0]]);
    // 막힌 구멍의 바닥(z = 4)보다 아래를 자르면 그 구멍은 없다
    expect([lines(cut(2)), cut(2).holes]).toEqual([PLATE.slice(1), [6, 1, 0]]);
    // 아래쪽을 남기지 않고 위쪽을 아래에서 보면 세로가 뒤집힌다
    expect(lines(cut(-9, [0, 0, -1]))[0]).toBe('A1 60,20 %%c5 Blind 8 / Conical bottom 118%%d');
    const check = (offset: number, r: number) => {
      const got = cut(offset);
      const [x, y] = zeroOf(got);
      return checkSheet(got.dxf, new Map(readTable(got.dxf).map((l) => [l.tag, { at: [x + l.x, y + l.y] as [number, number], r: { A: 2.5, B: 3.3, C: r }[l.tag[0]!]! }])));
    };
    // z = 9는 카운터보어(반지름 7)를, z = 2는 속 구멍(4.25)을 자른다
    expect([check(9, 7), check(2, 4.25)]).toEqual([{ bad: [], near: 7, led: 0 }, { bad: [], near: 6, led: 0 }]);
  });

  it('번호는 파일에 적힌 차례와 좌표의 반올림에 흔들리지 않는다', () => {
    const R = rng(564);
    const mix = (n: number): number[] => Array.from({ length: n }, (_, i) => [R(), i] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (let k = 0; k < 6; k++) {
      const d = load(plateModel(mix, () => (R() - 0.5) * 2e-12));
      expect(lines(draw(d))).toEqual(PLATE);
      expect([...tagsOf(d)].map(([t, at]) => `${t} ${at[0]!.map((v) => Math.round(v * 1e3) / 1e3).join()}`)).toEqual(['A1 60,60,12', 'B1 10,70,12', 'B2 110,70,12', 'B3 10,10,12', 'B4 110,10,12', 'C1 40,40,12', 'C2 80,40,12']);
    }
  });

  it('부품 좌표가 원점에서 먼 형상의 3D 번호 자리도 제자리다(전에는 바탕 점만큼 어긋났다)', () => {
    const w = new FreeText();
    w.product('p', [drilled(w, [30, 20, 10], [[8, 6, thru(2)]], [500_000, -300_000])], w.context());
    const d = load(w);
    expect(d.scene.meshes[0]!.origin).toBeTruthy();
    expect(tagsOf(d).get('A1')!.map((p) => p.map((v) => Math.round(v * 1e3) / 1e3))).toEqual([[500_008, -299_994, 10], [500_008, -299_994, 0]]);
    expect(lines(draw(d))).toEqual(['A1 8,6 %%c4 Through 10']);
  });

  it('소수 자리는 속성 탭의 설정을, 단위는 파일의 것을 따른다', () => {
    const w = new FreeText();
    w.product('p', [drilled(w, [3, 2, 0.5], [[0.8125, 0.6, thru(0.09375, 0.5)]])], w.context('inch'));
    const d = load(w);
    const at = (show: Partial<DisplaySettings>): string[] => {
      const r = draw(d, { holes: { ...holes, ...show } });
      return [r.dxf.words.find((x) => x.text.startsWith('Hole table'))!.text, ...lines(r)];
    };
    expect(at({ unit: 'mm' })).toEqual(['Hole table (in)', 'A1 0.813,0.6 %%c0.188 Through 0.5']);
    expect(at({ decimals: 4 })).toEqual(['Hole table (in)', 'A1 0.8125,0.6 %%c0.1875 Through 0.5']);
    expect([plain(-0.0001, 2), plain(1234.5, 0), plain(12.3456, 3)]).toEqual(['0', '1235', '12.346']);
  });

  it('구멍이 많으면 표를 단으로 나누고, 꼬리표를 하나도 빼지 않고 겹치지 않게 놓는다', () => {
    const w = new FreeText();
    const many = Array.from({ length: 112 }, (_, i): [number, number, ReturnType<typeof thru>] => [8 + (i % 14) * 8, 8 + Math.floor(i / 14) * 8, thru(i % 3 ? 2 : 2.75, 6)]);
    w.product('망', [drilled(w, [120, 72, 6], many)], w.context());
    const d = load(w);
    const r = draw(d);
    const table = readTable(r.dxf);
    expect([table.length, r.holes]).toEqual([112, [112, 0, 0]]);
    expect(r.dxf.words.filter((x) => x.text === 'TAG').length).toBeGreaterThan(1);
    const [x, y] = zeroOf(r);
    const got = checkSheet(r.dxf, new Map(table.map((l) => [l.tag, { at: [x + l.x, y + l.y] as [number, number], r: l.tag.startsWith('A') ? 2 : 2.75 }])));
    expect([got.bad, got.near + got.led]).toEqual([[], 112]);
  });

  it('구멍이 아주 촘촘하면 글자를 줄여서라도 제 구멍 곁에 놓는다(전에는 자리를 찾아 그림 밖까지 헤맸다)', () => {
    // 간격 8 · 지름 4인 구멍 600개를 용지 한 장에: 2.5 mm 글자로는 들어가지 않는다
    const row = { tag: 'A', seats: [], per: 1, faces: new Map(), rounds: [], arrays: [], hole: { through: true, meets: false, d: 4, depth: 6, steps: [], faces: [], mouths: [], out: [0, 0, 1] } } as unknown as HoleRow;
    const spots = Array.from({ length: 600 }, (_, i) => ({ tag: `A${i + 1}`, row, at: [8 + (i % 30) * 8, 8 + Math.floor(i / 30) * 8] as [number, number], r: 2 }));
    const box = [0, 0, 256, 176];
    const paper = 0.9;
    const plan = planTable([{ name: '', box, spots }], 'mm', { places: 3, decimals: 1 }, 297);
    const art = spots.map(({ at, r }) => ({ kind: 'conic' as const, c: at, u: [r, 0] as [number, number], v: [0, r] as [number, number], t0: 0, t1: 2 * Math.PI }));
    const { words, lines: leads } = holeSheet(plan, art, [], paper);
    const far = words.slice(1).filter((x, i) => Math.hypot(x.at[0] - spots[i]!.at[0], x.at[1] - spots[i]!.at[1]) > 8);
    expect([words.length, far, words[0]!.h < 2.5 * paper, leads.length < 60]).toEqual([601, [], true, true]);
    // 용지 높이(297 mm)에 드는 53줄씩 단을 나눈다
    expect(plan.columns.map((c) => c.reduce((n, b) => n + ('tags' in b ? b.tags.length : 1), 0))).toEqual([...Array(11).fill(53), 17]);
  });

  it('닫히지 않은 바디의 구멍은 세지 않고 그 수를 말한다. 숨긴 부품은 번호에도 넣지 않는다', () => {
    const w = new FreeText();
    const d = placed(w, [['가', [drilled(w, [20, 20, 10], [[10, 10, thru(3)]])], [[0, 0, 0]]], ['나', [drilled(w, [20, 20, 10], [[10, 10, thru(4)]])], [[40, 0, 0]]]]);
    expect(lines(draw(d))).toEqual(['A1 10,10 %%c6 Through 10', 'B1 50,10 %%c8 Through 10']);
    const only = save(d, { how: 'view', notes: true, holes }, [0, 0, 1], [d.scene.meshes[1]!]);
    expect([lines(only), only.holes]).toEqual([['A1 10,10 %%c8 Through 10'], [1, 0, 0]]);
    d.scene.meshes[0]!.closed = false;
    const r = draw(d);
    expect([lines(r), r.holes]).toEqual([['A1 50,10 %%c8 Through 10'], [1, 0, 1]]);
  });

  it('도면의 글은 영어 화면의 구멍 표와 같은 낱말이고, 단 · 홈 · 바닥 · 겹침을 모두 적는다', () => {
    for (const [ko, word] of Object.entries(WORDS)) expect.soft((en as Record<string, string>)[ko], ko).toBe(word);
    const hole: Hole = {
      through: false, meets: false, d: 10, depth: 20, approx: true, overlaps: true, bottom: 'ball', faces: [], mouths: [], out: [0, 0, 1],
      steps: [{ kind: 'bore', d: 16, depth: 5, angle: 100 }, { kind: 'sink', d: 18, angle: 90 }, { kind: 'groove', d: 12, depth: 2 }, { kind: 'key', d: 3, n: 2 }, { kind: 'key', d: 3, n: 1, depth: 12.5 }],
    };
    const row: HoleRow = { tag: 'A', seats: [], hole, per: 1, faces: new Map(), rounds: [], arrays: [] };
    const plan = planTable([{ name: '', box: [0, 0, 1, 1], spots: [{ tag: 'A1', row, at: [1, 2], r: 5 }] }], '', { places: 3, decimals: 1 }, 297);
    expect(plan.blocks).toEqual([{
      tags: [['A1', '1', '2']],
      size: ['%%c10 Blind ~ 20', 'Counterbore %%c16 depth 5 (100%%d)', 'Countersink/chamfer %%c18 x 90%%d', 'Internal groove %%c12 x 2', 'Keyway width 3 x2', 'Keyway width 3 length 12.5', 'Overlaps another hole', 'Round bottom'],
    }]);
    // 단위를 모르는 파일은 괄호 없이
    expect(plan.unit).toBe('');
  });

  it('알림: 붙인 수 · 뺀 수 · 세지 못한 바디를 저마다 한 문장으로, 하나도 없으면 까닭을', () => {
    const base = { text: 'x', size: [1, 1] as [number, number], lines: [1, 0, 0] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } };
    const cut = { parts: 1, outer: 1, holes: 0, open: 0, gap: 0 };
    const said = (n: [number, number, number], how: 'view' | 'third' | 'section' = 'view'): string[] => projectNote({ ...base, holes: n, ...(how === 'section' ? { cut } : {}) } as never, how, 1, 'mm').notes.slice(how === 'third' ? 2 : 1);
    expect(said([3, 0, 0])).toEqual(['구멍 3개에 꼬리표를 붙이고 구멍 표에 적었습니다. 꼬리표는 제품 탭의 구멍 표·3D 번호와 같습니다.']);
    expect(said([0, 2, 1])).toEqual(['이 방향에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.', '기울었거나 가려져 정면으로 보이지 않는 구멍 2개는 넣지 않았습니다.', '닫힌 입체가 아니거나 삼각형 면뿐인 바디 1개는 구멍을 세지 않았습니다.']);
    expect(said([0, 0, 0], 'third')).toEqual(['앞·위·오른쪽에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.']);
    expect(said([0, 0, 0], 'section')).toEqual(['단면에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.']);
  });
});
