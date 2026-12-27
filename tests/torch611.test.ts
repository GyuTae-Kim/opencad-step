/**
 * 611차: 용접 토치를 댈 수 있는 구간(src/app/torch.ts). 답은 지은 치수의 손셈이다. 무작위 견줌(조립 수백 개를 삼각형을 보지 않는 자로)은 저장소 밖에서 했다
 */
import { describe, expect, it } from 'vitest';
import type { WeldRow } from '../src/app/weldtable';
import { chosen, torchOrder, type TorchRow, type TorchTable } from '../src/app/torchask';
import { Kit, plate, tube } from './fitcheck';
import { tryTorch } from './torchcheck';

const slab = (x: number, y: number, z: number) => plate([x, y, z]);
/** 두 각을 넣지 않은 곧은 토치: 자세가 하나뿐이라 답을 손으로 안다 */
const STIFF = { side: 0, run: 0, bend: 0 };
/** x = 0에서 맞댄 두 판. 윗면이 z = 0 */
const butt = (l = 40): Kit => new Kit().add('왼판', slab(60, l, 6), [-30, 0, -6]).add('오른판', slab(60, l, 6), [30, 0, -6]);

describe('611차 용접 토치', () => {
  it('셋째 벽이 선 구석의 끝은 노즐의 끝이 세 면에 닿는 데까지다. 인치 파일과 거울에 비친 자리에서도 같다', () => {
    // 노즐 끝의 원판(반지름 11)이 15 떨어져 세 면을 비켜 선다: 판과 리브에서 b = 11 / √(15² + 11²)로 기울고, 벽에서 11√(1 − c²) − 15c (c² = 1 − 2b²)
    const b = 11 / Math.hypot(15, 11);
    const c = Math.sqrt(1 - 2 * b * b);
    const want = 11 * Math.sqrt(1 - c * c) - 15 * c;
    const made = (k: number): Kit => new Kit(k === 1 ? 'mm' : 'inch').add('판', slab(120 * k, 100 * k, 6 * k)).add('리브', slab(40 * k, 6 * k, 30 * k), [0, 0, 6 * k]).add('벽', slab(6 * k, 100 * k, 60 * k), [23 * k, 0, 6 * k]);
    const flip = (a: Parameters<NonNullable<Parameters<typeof tryTorch>[4]>>[0]): void => {
      // x를 뒤집는다: 자리의 행렬과, 이음의 점과 쪽
      for (const s of a.seats) s.matrix = Array.from(s.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], (v, i) => (i % 4 ? v : -v));
      for (const j of a.seams) {
        j.at = [-j.at[0], j.at[1], j.at[2]];
        j.sides = j.sides.map((l) => l.map((p) => p.map((v, i) => (i % 3 ? v : -v))));
      }
    };
    // 인치와 거울은 한 쪽만 본다
    const one = (a: Parameters<typeof flip>[0]): void => a.seams.forEach((j) => j.sides.splice(1));
    const all = [tryTorch(made(1), ['리브', '판']), tryTorch(made(1 / 25.4), ['리브', '판'], {}, 25.4, one), tryTorch(made(1), ['리브', '판'], {}, 1, (a) => (one(a), flip(a)))].map(({ result }) => result.seams[0]!.sides.slice(0, 2).flatMap((s) => {
      const lost = s.runs.filter((r) => r.state !== 'ok');
      const ok = s.runs.find((r) => r.state === 'ok')!;
      return [lost.length, lost[0]!.to - lost[0]!.from, (ok.lean * 180) / Math.PI, lost[0]!.before && lost[0]!.hits.length];
    }));
    const side = [1, expect.closeTo(want, 1), expect.closeTo((Math.asin(c) * 180) / Math.PI, 0), 1];
    expect(all).toEqual([[...side, ...side], side, side]);
  });

  it('노즐이 들어가도 목과 손잡이가 걸리면 안 된다: 덮개의 높이에서 되고 안 되고가 갈린다', () => {
    const under = (h: number, want: object): string[] => tryTorch(butt().add('덮개', slab(700, 700, 6), [0, 0, h]), ['왼판', '오른판'], { ...STIFF, ...want }).said.map((s) => s.replace(/^.*?\d: /, '')).sort();
    // 곧은 토치의 온 길이는 15 + 57 + 100 + 150 = 322, 직각으로 굽은 것은 15 + 57에 손잡이의 반지름 20과 여유 1
    expect([under(321.9, {}), under(322.1, {}), under(92.9, { bend: 90 }), under(93.1, { bend: 90 })]).toEqual([['no 0~40 먼저 덮개', 'ok 0~40', 'ok 0~6 · ok 0~6'], ['ok 0~40', 'ok 0~40', 'ok 0~6 · ok 0~6'], ['no 0~40 먼저 덮개', 'ok 0~40', 'ok 0~6 · ok 0~6'], ['ok 0~40', 'ok 0~40', 'ok 0~6 · ok 0~6']]);
  });

  it('노즐 끝과 이음 사이를 가린 얇은 턱도 막는 것이고, 뒤쪽에서는 된다', () => {
    // 폭 1 mm의 턱이 이음 위 5 mm에: 와이어의 굵기(반지름 0.25)만큼 더 막힌다
    const { said, result } = tryTorch(butt().add('턱', slab(20, 1, 1), [0, 0, 5]), ['왼판', '오른판'], STIFF);
    const lost = result.seams[0]!.sides.flatMap((s) => s.runs.filter((r) => r.state === 'no'));
    const [front, back] = said.slice(0, 2).map((s) => s.replace(/^.*?\d: /, '').replace(/[\d.]+~[\d.]+/g, '…')).sort((p, q) => q.length - p.length);
    expect([front, back, lost.length, lost[0]!.to - lost[0]!.from]).toEqual(['ok … · no … 먼저 턱 · ok …', 'ok …', 1, expect.closeTo(1.5, 1)]);
  });

  it('막힌 상자 속에는 토치가 들어앉아도 넣는 길이 없다고 하고, 뚜껑을 놓기 전이면 된다고 한다', () => {
    const walls = (): Kit => new Kit().add('바닥', slab(520, 520, 6)).add('리브', slab(30, 6, 40), [0, 0, 6]).add('왼', slab(6, 520, 390), [-257, 0, 6]).add('오른', slab(6, 520, 390), [257, 0, 6]).add('앞', slab(508, 6, 390), [0, -257, 6]).add('뒤', slab(508, 6, 390), [0, 257, 6]);
    expect(tryTorch(walls(), ['리브', '바닥']).said.slice(0, 2)).toEqual(['리브→바닥 1: ok 0~30', '리브→바닥 2: ok 0~30']);
    const shut = tryTorch(walls().add('뚜껑', slab(520, 520, 6), [0, 0, 396]), ['리브', '바닥']);
    expect(shut.said.slice(0, 2)).toEqual(['리브→바닥 1: way 0~30 먼저 뚜껑', '리브→바닥 2: way 0~30 먼저 뚜껑']);
  });

  it('둥근 이음은 자리마다 두 면 사이의 쪽이 돌고, 곁의 벽이 막는 데만 안 된다', () => {
    const pipe = (gap: number): string[] => tryTorch(new Kit().add('판', slab(200, 200, 6)).add('관', tube(12, 15, 60), [0, 0, 6]).add('벽', slab(6, 200, 150), [18 + gap, 0, 6]), ['관', '판']).said;
    expect(pipe(80)).toEqual(['관→판 1: ok 0~94.2']);
    // 벽이 관에서 8 mm: 노즐(지름 22)이 들어갈 틈이 없는 데가 벽 쪽(처음과 끝)에 남는다
    expect(pipe(8)[0]).toMatch(/^관→판 1: no 0~\d+(\.\d)? 먼저 벽 · ok [\d.]+~[\d.]+ · no [\d.]+~94\.2 먼저 벽$/);
  });

  it('두 부품의 모양이 막으면 그렇게 말한다: 이음에 너무 가까이 댄 노즐은 밑판에 닿는다', () => {
    const thin = tryTorch(new Kit().add('밑', slab(200, 200, 6)).add('윗', slab(60, 60, 6), [0, 0, 6]), ['밑', '윗'], { ...STIFF, reach: 5 });
    // 45°로 5 mm 떨어진 반지름 11의 노즐은 밑판을 파고든다. 윗판이 없어도 그렇다
    expect(thin.result.seams[0]!.sides[0]!.runs.map((r) => [r.state, r.before, r.hits.length])).toEqual(Array.from({ length: 4 }, () => ['no', false, 1]));
  });

  it('쪽을 하나만 용접하면 댈 수 있는 쪽을 고르고, 뒤에 놓을 부품으로 이음의 차례를 세우며, 서로 먼저인 것은 가린다', () => {
    const side = (long: number, ok: number): { long: number; runs: { state: string; from: number; to: number }[] } => ({ long, runs: [{ state: 'ok', from: 0, to: ok }, { state: 'no', from: ok, to: long }] });
    const row = (where: string): WeldRow => ({ joint: { sides: [{}, {}] }, pick: { where } }) as never;
    const sides = [side(100, 10), side(90, 90), side(12, 12)] as never;
    expect(['one', 'all', 'round'].map((w) => chosen(row(w), sides))).toEqual([[1], [0, 1], [0, 1, 2]]);
    // 이음 0 = 부품 0-1, 1 = 1-2, 2 = 2-3. 0은 부품 2를, 1은 부품 3을 놓기 전에
    const t = { ask: { seams: [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 }], torch: { wide: 20 } } } as unknown as TorchTable;
    const rows = (later: number[][]): TorchRow[] => later.map((l, i) => ({ seams: [i], say: l.length ? 'before' : 'yes', later: l })) as never;
    expect([torchOrder(t, rows([[2], [3], []])), torchOrder(t, rows([[2], [], [1]])), torchOrder(t, rows([[], [], []]))]).toEqual([{ order: [0, 1, 2], knots: [] }, { order: [], knots: [0, 2] }, { order: [], knots: [] }]);
  });
});
