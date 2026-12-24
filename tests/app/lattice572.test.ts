/**
 * 572차: 고른 간격으로 늘어선 구멍 줄과 격자. README에 정해 적은 규칙(몇 개부터 · 빠지거나 벗어난 자리 · 다른 구멍이 놓인 자리 · 구석이 빠진 격자 · 엇갈린 줄 · 겹치는 줄)을 하나씩,
 * 답을 손으로 아는 자리에서 본다. 투영도의 이은 중심선 · 표 · 알림도 손셈과 견준다. 무작위 견줌은 latticerandom572, 화면과 CSV는 holesview557이 한다
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { latticesOf, type P2 } from '../../src/app/lattice';
import { projectNote } from '../../src/app/projectrun';
import { load, save } from '../centercheck';
import { readTable } from '../holecheck';
import { type Bore, drilled } from '../holeText';
import { rng } from '../projectcheck';
import { pts, type Seg } from '../solids';
import { StepText } from '../stepText';

const D = 6;
/** 가로 n · 세로 m칸의 자리(간격 a · b, 왼쪽 아래 x0 · y0). 번호는 아래 줄부터 */
const grid = (m: number, n: number, a: number, b: number, x0 = 0, y0 = 0): P2[] => Array.from({ length: m * n }, (_, k): P2 => [x0 + (k % n) * a, y0 + Math.floor(k / n) * b]);
const row = (n: number, a: number, x0 = 0, y0 = 0): P2[] => grid(1, n, a, 1, x0, y0);
const drop = (l: P2[], ...k: number[]): P2[] => l.filter((_, i) => !k.includes(i));
/** 한 줄 걸러 반 칸 비켜난 줄들 */
const stag = (m: number, n: number, a: number, b: number): P2[] => Array.from({ length: m }, (_, r) => row(r % 2 ? n - 1 : n, a, r % 2 ? a / 2 : 0, r * b)).flat();
type Other = { p: P2; d: number };
const say = (P: readonly P2[], others: Other[] = [], said: number[] = []): string[] =>
  latticesOf(P, D, D / 200, new Set(said), others)
    .map((x) => `${x.shape} ${x.rows}×${x.cols} ${Number(x.b.toFixed(3))}×${Number(x.a.toFixed(3))} ${x.on.length}개${x.gaps ? ` 빈 ${x.gaps}` : ''}${x.other ? ` 다른 ${x.other}` : ''}${x.off ? ' 벗어남' : ''}`)
    .sort();
const nudge = (l: P2[], k: number, dx: number, dy = 0): P2[] => l.map((p, i): P2 => (i === k ? [p[0] + dx, p[1] + dy] : p));
const hex: P2[] = Array.from({ length: 49 }, (_, k): P2 => [((k % 7) - 3) * 20 + (Math.floor(k / 7) - 3) * 10, (Math.floor(k / 7) - 3) * 10 * Math.sqrt(3)]).filter((p) => Math.hypot(...p) < 62);
const round: P2[] = grid(9, 9, 10, 10, -40, -40).filter((p) => Math.hypot(...p) < 42);
const FIVE = 'row 1×5 0×25 5개';

/** 규칙마다: 이름 · 자리 · 답 · (다른 규격의 구멍) */
const RULES: [string, P2[], string[], Other[]?][] = [
  // 한 줄
  ['셋은 같은 구멍이 그 셋뿐일 때', row(3, 25), ['row 1×3 0×25 3개']],
  ['셋 곁에 같은 구멍이 더 있으면 아니다', [...row(3, 25), [10, 40]], []],
  ['넷부터', row(4, 25), ['row 1×4 0×25 4개']],
  ['넷이고 하나 빠지면 아니다', drop(row(5, 25), 2), []],
  ['다섯이고 하나 빠지면 빈 자리 하나', drop(row(6, 25), 2), ['row 1×6 0×25 5개 빈 1']],
  ['둘이 이어 비면 끊는다(셋씩 남아 아니다)', drop(row(8, 25), 3, 4), []],
  ['2/3가 안 되면 아니다', drop(row(10, 25), 2, 5, 7, 8), []],
  ['가운데 하나가 벗어나면 그 수를 말한다', nudge(row(6, 25), 3, 4), ['row 1×6 0×25 6개 벗어남']],
  ['반 칸을 넘게 벗어나면 빈 자리와 사이의 하나라 아니다', nudge(row(6, 25), 3, 13), []],
  ['끝의 하나가 벗어나면 뺀다', nudge(row(6, 25), 5, 4), [FIVE]],
  ['사이에 하나 더 있는 것도 벗어난 것', [...row(6, 25), [62.5, 0]], ['row 1×6 0×25 7개 벗어남']],
  ['간격이 다른 두 줄이 이어지면 따로', [...row(4, 25), ...row(4, 40, 115)], ['row 1×4 0×25 4개', 'row 1×5 0×40 5개']],
  ['다른 규격의 구멍이 그 자리에 있으면 넷부터', drop(row(5, 25), 2), ['row 1×5 0×25 4개 다른 1'], [{ p: [50, 0], d: 10 }]],
  ['다른 구멍이 자리에 꼭 맞지 않으면 빈 자리', drop(row(6, 25), 2), ['row 1×6 0×25 5개 빈 1'], [{ p: [53, 0], d: 4 }]],
  ['직각으로 만난 두 줄은 귀를 나눠 가진다', [...row(5, 25), ...drop(grid(5, 1, 1, 25), 0)], [FIVE, FIVE]],
  // 격자
  ['넷은 그 넷뿐인 직사각형일 때', grid(2, 2, 40, 30), ['grid 2×2 30×40 4개']],
  ['넷 곁에 하나 더 있으면 아니다', [...grid(2, 2, 40, 30), [90, 90]], []],
  ['마름모는 아니다', [[0, 0], [30, 10], [0, 40], [30, 50]], []],
  ['두 줄부터', grid(2, 3, 25, 30), ['grid 2×3 30×25 6개']],
  ['줄 사이가 멀어도 격자', grid(2, 5, 25, 300), ['grid 2×5 300×25 10개']],
  ['줄 수는 적은 쪽', grid(4, 3, 25, 30), ['grid 3×4 25×30 12개']],
  ['구석 하나가 빠지면 빈 자리', drop(grid(3, 4, 25, 30), 0), ['grid 3×4 30×25 11개 빈 1']],
  ['네 구석이 빠져도 격자', drop(grid(5, 5, 20, 20), 0, 4, 20, 24), ['grid 5×5 20×20 21개 빈 4']],
  ['줄의 절반이 비면 나란한 줄들', drop(grid(3, 4, 25, 30), 0, 3, 8, 11), ['rows 3×0 30×25 8개']],
  ['둥근 판', round, ['rows 9×0 10×10 57개']],
  ['테두리에만 놓인 것은 네 줄', drop(grid(4, 5, 25, 25), 6, 7, 8, 11, 12, 13), ['row 1×4 0×25 4개', 'row 1×4 0×25 4개', FIVE, FIVE]],
  ['가장자리에 붙은 하나는 뺀다', [...grid(3, 3, 25, 25), [75, 25]], ['grid 3×3 25×25 9개']],
  ['사이의 하나는 벗어난 것', [...grid(3, 3, 25, 25), [12.5, 12.5]], ['grid 3×3 25×25 10개 벗어남']],
  ['귀의 하나가 바깥으로 벗어나도 벗어난 것', nudge(grid(3, 4, 25, 30), 0, -4, -3), ['grid 3×4 30×25 12개 벗어남']],
  ['다른 간격의 두 줄은 따로', [...row(5, 25), ...row(4, 30, 0, 60)], ['row 1×4 0×30 4개', FIVE]],
  ['직각으로 맞지 않는 두 줄은 따로', [...row(5, 25), ...row(5, 25, 7, 60)], [FIVE, FIVE]],
  ['한 줄이 짧은 두 줄', [...row(5, 25), ...row(4, 25, 0, 60)], ['grid 2×5 60×25 9개 빈 1']],
  ['한 줄이 절반인 두 줄', [...row(6, 25), ...row(3, 25, 0, 60)], ['rows 2×0 60×25 9개']],
  ['격자 두 곳', [...grid(3, 4, 25, 30), ...grid(3, 4, 25, 30, 300, 11)], ['grid 3×4 30×25 12개', 'grid 3×4 30×25 12개']],
  // 엇갈린 줄
  ['엇갈린 두 줄', stag(2, 3, 20, 12), ['stagger 2×0 12×20 5개']],
  ['엇갈린 세 줄', stag(3, 5, 20, 17.32), ['stagger 3×0 17.32×20 14개']],
  ['둘 · 하나 · 둘은 셋이 든 줄이 없어 아니다', [[0, 0], [20, 0], [10, 10], [0, 20], [20, 20]], []],
  ['육각으로 놓인 판', hex, ['stagger 7×0 17.321×20 37개']],
  ['육각의 가운데가 빠지면', hex.filter((p) => Math.hypot(...p) > 1), ['stagger 7×0 17.321×20 36개 빈 1']],
  ['육각의 가운데가 다른 구멍이면', hex.filter((p) => Math.hypot(...p) > 1), ['stagger 7×0 17.321×20 36개 다른 1'], [{ p: [0, 0], d: 9 }]],
];

describe('572차 줄과 격자 찾기', () => {
  it('규칙마다: 답을 아는 자리에서', () => {
    expect(RULES.map(([name, P, , others]) => [name, say(P, others)])).toEqual(RULES.map(([name, , want]) => [name, [...want].sort()]));
  });

  it('차례를 섞고, 돌리고, 뒤집어도 답이 같다', () => {
    const R = rng(572);
    const turn = (p: P2, t: number, flip: number): P2 => [p[0] * Math.cos(t) - flip * p[1] * Math.sin(t) + 3e3, p[0] * Math.sin(t) + flip * p[1] * Math.cos(t) - 7e3];
    const moved = RULES.map(([name, P, , others]) => {
      const [t, flip] = [R() * 7, R() < 0.5 ? 1 : -1];
      const order = P.map((p) => [R(), p] as const).sort((a, b) => a[0] - b[0]);
      return [name, say(order.map((x) => turn(x[1], t, flip)), others?.map((o) => ({ ...o, p: turn(o.p, t, flip) })))];
    });
    expect(moved).toEqual(RULES.map(([name, , want]) => [name, [...want].sort()]));
  });

  it('똑같이 맞는 답이 둘이어도 돌리고 뒤집고 차례를 바꾸면 같은 구멍들을 고른다', () => {
    // 45도로 세운 정사각 격자는 어느 빗금으로 보아도 엇갈린 다섯 줄이다. 두 변의 가운데에 하나씩 더 있어, 보는 쪽에 따라 다른 하나가 벗어난 것이 된다.
    // 멀리 있는 하나가 한가운데를 오른쪽으로 당기므로 (30, 10)이 든 쪽이다
    const tilted = grid(5, 5, 20, 20, -40, -40).filter(([x, y]) => Math.abs(x) + Math.abs(y) <= 40);
    const P: P2[] = [...tilted, [30, 10], [-10, 30], [90, 31]];
    const poses: ((p: P2) => P2)[] = [([x, y]) => [x, y], ([x, y]) => [-x, y], ([x, y]) => [x, -y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [0.6 * x - 0.8 * y + 500, 0.8 * x + 0.6 * y]];
    const found = poses.flatMap((at) => [P, [...P].reverse()].map((l) => latticesOf(l.map(at), D, D / 200, new Set(), []).map((x) => `${x.shape} ${x.off} ${x.on.map((i) => l[i]!.join()).sort().join(' ')}`)));
    expect(found).toEqual(found.map(() => [`stagger true ${[...tilted, [30, 10]].map((p) => p.join()).sort().join(' ')}`]));
  });

  it('허용 값은 구멍 지름의 100분의 1이고, 절반 넘게 이미 말한 구멍(피치원)이면 말하지 않는다', () => {
    // Ø6이면 0.06 mm. 최소 제곱으로 맞춘 자리에서 잰다: 다섯 가운데 가운데 것을 옮기면 제 자리에서 4/5만큼 벗어난다
    expect([0.07, 0.08].map((off) => say(nudge(row(5, 25), 2, 0, off)))).toEqual([[FIVE], []]);
    expect([[0, 1], [0, 1, 2]].map((said) => say(row(5, 25), [], said))).toEqual([[FIVE], []]);
    expect(say(row(4, 25), [], [0, 1, 2, 3])).toEqual([]);
  });
});

describe('572차 투영도의 줄과 격자', () => {
  const T = 10;
  const UP = [0, 0, 1];
  const thru = (r: number): Seg[] => pts([r, T], [r, 0]);
  const plate = (bores: Bore[], size: P2): ReturnType<typeof load> => {
    const w = new StepText();
    w.product('판', [drilled(w, [...size, T], bores)], w.context());
    return load(w);
  };
  const holes = (P: P2[], r = 3): Bore[] => P.map(([x, y]) => [x, y, thru(r)]);
  const center = (d: ReturnType<typeof load>, n = UP) => save(d, { how: 'view', notes: true }, n).dxf.entities.filter((e) => e.layer === 'CENTER');
  /** 중심선의 길이(가로로 놓인 것 · 세로로 놓인 것) */
  const spans = (l: ReturnType<typeof center>): [number[], number[]] => {
    const out: [number[], number[]] = [[], []];
    for (const e of l) {
      const [p, q] = [e.at[0]!, e.at[1]!];
      const flat = Math.abs(p[1]! - q[1]!) < 1e-6;
      out[flat ? 0 : 1].push(Number(Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!).toFixed(3)));
    }
    return out.map((l) => l.sort((a, b) => a - b)) as [number[], number[]];
  };

  it('격자는 줄마다 한 선으로 잇고(십자 24개 대신 7개), 표에 줄 수 · 자리 수와 두 간격을 적는다', () => {
    const d = plate(holes(grid(3, 4, 25, 30, 20, 20)), [120, 100]);
    // 끝의 구멍에서 도면의 3 mm만큼 나온다(A3에서 0.34배라 1.02): 75 + 6 + 2.04, 60 + 6 + 2.04
    expect(spans(center(d))).toEqual([[83.04, 83.04, 83.04], [68.04, 68.04, 68.04, 68.04]]);
    const rows = readTable(save(d, { how: 'view', notes: true, holes: DEFAULT_DISPLAY }, UP).dxf);
    expect([rows.length, ...new Set(rows.map((l) => l.size.join(' / ')))]).toEqual([12, '%%c6 Through 10 / Hole grid 3 x 4 / Spacing 30 x 25']);
  });

  it('한 줄은 선 하나와 자리마다 짧은 선. 빈 자리는 건너 잇고, 벗어난 구멍은 제 십자를 지닌다', () => {
    // A3에서 0.29배라 0.87씩 나온다: 80 + 6 + 1.74, 6 + 1.74
    const [long, cross] = [87.74, 7.74];
    expect(spans(center(plate(holes(row(5, 20, 20, 30)), [120, 60])))).toEqual([[long], [cross, cross, cross, cross, cross]]);
    expect(spans(center(plate(holes(drop(row(6, 16, 20, 30), 2)), [120, 60])))).toEqual([[long], [cross, cross, cross, cross, cross]]);
    const off = plate(holes(nudge(row(6, 16, 20, 30), 2, 0, 5)), [120, 60]);
    expect(spans(center(off))).toEqual([[cross, long], [cross, cross, cross, cross, cross, cross]]);
    const [line] = readTable(save(off, { how: 'view', notes: true, holes: DEFAULT_DISPLAY }, UP).dxf);
    expect(line!.size.join(' / ')).toBe('%%c6 Through 10 / Holes in a row 6 / Spacing 16 / Holes off the spacing 1');
  });

  it('규격이 다른 구멍이 그 자리에 있으면 「빈 자리」가 아니라 그렇게 적는다', () => {
    const d = plate([...holes(drop(row(5, 20, 20, 30), 2)), [60, 30, thru(4)]], [120, 60]);
    const rows = readTable(save(d, { how: 'view', notes: true, holes: DEFAULT_DISPLAY }, UP).dxf);
    expect(rows.map((l) => `${l.tag}: ${l.size.slice(1).join(' / ')}`)).toEqual([...[1, 2, 3, 4].map((i) => `A${i}: Holes in a row 4 / Spacing 20 / Positions with other holes 1`), 'B1: ']);
  });

  it('비스듬히 보면 잇지 않고, 옆에서 보면 네 자리의 축뿐이다', () => {
    const d = plate(holes(grid(3, 4, 25, 30, 20, 20)), [120, 100]);
    expect([center(d, [0.2, 0.3, 0.93]).length, center(d, [0, -1, 0]).length]).toEqual([0, 4]);
  });

  it('알림은 이은 중심선의 수를 말하고, 없으면 말하지 않는다', () => {
    const base = { text: 'x', size: [1, 1] as P2, lines: [1, 0, 0] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 }, notes: [5, 2] };
    const said = (joins: number): string[] => projectNote({ ...base, joins } as never, 'view', 1, 'mm').notes;
    expect(said(7)).toContain('고른 간격으로 놓인 구멍·핀을 중심선 7개로 이었습니다.');
    expect(said(0).some((s) => s.includes('고른 간격'))).toBe(false);
  });
});
