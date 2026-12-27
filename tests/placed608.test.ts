/**
 * 608차: 조립 자리의 한도(StepOptions.placements)에서 멈추면 모두 몇 자리 가운데 몇 자리를 놓았는지 센다(structure.ts seatsOf). 전에는 25만에서 멈추고 그 한도만 적었다.
 * 한도를 작게 넘겨 작은 조립으로 본다. 모두의 수는 손으로 센 값이다.
 */
import { describe, expect, it } from 'vitest';
import { readBoth } from '../src/app/comparejob';
import { parseStepFile } from '../src/app/job';
import { type StepMeta, stepToScene } from '../src/scene';
import { cube, StepText } from './stepText';

const cutOf = (b: Uint8Array, placements?: number) => {
  const s = stepToScene(b, { faceTable: false, props: false, ...(placements ? { placements } : {}) });
  return { s, cut: (s.meta as unknown as StepMeta).cut };
};
/** 층마다 아래 것을 둘씩 놓은 조립: 자리는 2^(층+1) − 1 */
function twice(layers: number, bare = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  let sub = w.product('부품', bare ? [] : [cube(w, 1).solid], ctx, bare ? 'SHAPE_REPRESENTATION' : undefined);
  for (let l = 0; l < layers; l++) {
    const p = w.product(`층${l}`, [], ctx, 'SHAPE_REPRESENTATION');
    for (const x of [0, 2 ** (l + 1)]) w.place(p, sub, w.ax2([x, 0, 0]), `자리${l}`);
    sub = p;
  }
  return w.bytes();
}

describe('조립 자리의 한도(608차)', () => {
  it('모두 몇 자리 가운데 몇 자리인지 말하고, 놓은 것은 한도 없이 연 것의 앞부분이다', () => {
    const [whole, part] = [cutOf(twice(4)), cutOf(twice(4), 40)];
    expect([whole.cut, whole.s.meshes.length, whole.s.warnings ?? []]).toEqual([undefined, 16, []]);
    // 뿌리 1 + 2 + 4 + 8 + 16
    expect(part.cut).toEqual({ placed: expect.any(Number), total: 31 });
    expect(part.s.warnings).toEqual([`조립 자리가 많아 31개 가운데 앞의 ${part.cut!.placed}개만 놓았다(같은 하위 조립을 층마다 거듭 쓴 파일일 수 있음)`]);
    const n = part.s.meshes.length;
    expect(n).toBeGreaterThan(3);
    expect(part.s.meshes.map((m) => [m.id, Array.from(m.matrix ?? [])])).toEqual(whole.s.meshes.slice(0, n).map((m) => [m.id, Array.from(m.matrix ?? [])]));
    // 부품이 놓인 것만 센 마디의 수와 같다(뿌리와 하위 조립도 자리다)
    const nodes = (l: StepMeta['products']): number => l.reduce((v, x) => v + 1 + nodes(x.children), 0);
    expect(nodes((part.s.meta as unknown as StepMeta).products)).toBe(part.cut!.placed);
  });

  it('자리가 수십억인 파일도 하나씩 따라가지 않고 센다', () => {
    expect(cutOf(twice(31), 200).cut!.total).toBe(2 ** 32 - 1);
  });

  it('사상 항목: 쓰임과 짝이면 그 쓰임으로 한 번, 제품 없이 놓은 표현은 저마다 한 자리', () => {
    const w = new StepText();
    const ctx = w.context();
    const at = w.ax2([0, 0, 0]);
    const map = (rep: number, x: number): number => w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${at},#${rep}`)},#${w.ax2([x, 0, 0])}`);
    const loose = w.add('SHAPE_REPRESENTATION', `'묶음',(#${at},#${cube(w, 1).solid}),#${ctx}`);
    const pair = w.add('SHAPE_REPRESENTATION', `'둘',(#${at},#${map(loose, 3)},#${map(loose, 6)}),#${ctx}`);
    const part = w.product('부품', [cube(w, 2).solid], ctx);
    const top = w.product('조립', [at, map(part.rep, 20), map(pair, 40), map(pair, 60)], ctx, 'SHAPE_REPRESENTATION');
    w.place(top, part, w.ax2([20, 0, 0]), '짝');
    w.place(top, part, w.ax2([30, 0, 0]), '홀로');
    // 뿌리 1 + 부품 둘 + (둘 + 그 안의 묶음 둘) × 2
    expect([cutOf(w.bytes()).s.meshes.length, cutOf(w.bytes(), 5).cut!.total]).toEqual([6, 9]);
  });

  it('자기를 담은 깨진 조립은 셀 수 없어 놓은 것보다 많다고만 한다', () => {
    const w = new StepText();
    const ctx = w.context();
    const [top, a, b] = ['위', '가', '나'].map((n) => w.product(n, [cube(w, 1).solid], ctx)) as [ReturnType<StepText['product']>, ReturnType<StepText['product']>, ReturnType<StepText['product']>];
    for (const [p, c] of [[top, a], [a, b], [b, a]] as const) w.place(p, c, w.ax2([5, 0, 0]), 'u');
    const { cut, s } = cutOf(w.bytes(), 5);
    expect(cut).toEqual({ placed: cut!.placed, total: cut!.placed, more: true });
    expect(s.warnings!.some((x) => x.startsWith(`조립 자리가 많아 ${cut!.placed}개가 넘는 가운데 앞의 ${cut!.placed}개만 놓았다`))).toBe(true);
  });

  it('한도까지 놓은 앞부분에 형상이 없으면 해석기의 한도까지 읽고, 두 판을 견줄 때는 같은 한도로 읽어 모자란다고 말한다', async () => {
    const w = new StepText();
    const ctx = w.context();
    const top = w.product('위', [], ctx, 'SHAPE_REPRESENTATION');
    const empty = w.product('빈 것', [], ctx, 'SHAPE_REPRESENTATION');
    for (let i = 0; i < 12; i++) w.place(top, empty, w.ax2([i, 0, 0]), `빈${i}`);
    w.place(top, w.product('끝', [cube(w, 1).solid], ctx), w.ax2([50, 0, 0]), '끝');
    const r = await parseStepFile('a.stp', w.bytes(), () => {}, { placements: 10 });
    expect([r.scene.meshes.length, r.whole, (r.scene.meta as unknown as StepMeta).cut]).toEqual([1, true, undefined]);
    const file = { name: 'a.stp', data: { arrayBuffer: () => Promise.resolve(twice(4).slice().buffer) } as unknown as Blob };
    const both = await readBoth({ old: file, now: file, hidden: false, placements: 40 }, () => {});
    expect([both.partial, both.old.scene.meshes.length === both.now.scene.meshes.length, both.now.scene.meshes.length < 16]).toEqual([true, true, true]);
  });
});
