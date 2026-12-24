/**
 * 578차: 구멍이 수천 개인 판의 구멍 표와 투영도 저장이 구멍 수의 제곱이나 1.5제곱으로 늘던 두 셈. 시간이 아니라 걸음의 수로 지킨다: 고른 간격인지 하나하나 재는 데까지 간 묶음의 수와, 점 하나가 본 상자 나무의 가지 수
 * 답이 그대로인지는 차수에서 고치기 전 코드와 따로 견주었다(README)
 */
import { describe, expect, it, vi } from 'vitest';
import { holeShape } from '../src/app/holetable';
import { readHoles } from '../src/app/pitch';
import { Boxes } from '../src/app/project';
import { load } from './centercheck';
import { type Bore, drilled } from './holeText';
import { pts } from './solids';
import { StepText } from './stepText';

/** 간격 10인 n × n 구멍. 반지름은 칸마다 */
const plate = (n: number, r: (i: number, j: number) => number): ReturnType<typeof load> => {
  const w = new StepText();
  w.product('판', [drilled(w, [10 * n + 10, 10 * n + 10, 6], Array.from({ length: n * n }, (_, k): Bore => { const [i, j] = [k % n, Math.floor(k / n)]; return [10 + 10 * i, 10 + 10 * j, pts([r(i, j), 6], [r(i, j), 0])]; }))], w.context());
  return load(w);
};

describe('578차 구멍이 많은 판', () => {
  it('규격 둘이 번갈아 놓인 격자: 둥근 면마다 거리가 같은 묶음이 고르지 않으면 먼저 거르고, 줄의 답은 그대로다', () => {
    const d = plate(14, (i, j) => ((i + j) % 2 ? 2 : 2.5));
    const shape = holeShape(d.scene.meshes[0]!, d.faces, d.edges)!;
    // 하나하나 재는 셈(pitch.ts spread)은 자리마다 flatMap을 세 번 부른다
    const steps = vi.spyOn(Array.prototype, 'flatMap');
    const got = readHoles(shape);
    const asked = steps.mock.calls.length;
    steps.mockRestore();
    expect(got.rounds ?? []).toEqual([]);
    expect(got.arrays!.map((q) => `${q.shape} ${q.rows}`)).toEqual(['rows 13', 'rows 13']);
    // 거르지 않으면 6만 번이다
    expect(asked).toBeLessThan(15_000);
  });

  it('긴 삼각형이 섞인 상자 나무: 점 하나가 보는 가지가 적고, 닿는 상자는 하나하나 본 것과 같다', () => {
    const n = 18;
    const { positions: P, indices } = plate(n, () => 3).scene.meshes[0]!;
    const count = indices!.length / 3;
    const box = new Float32Array(count * 5);
    for (let t = 0; t < count; t++) {
      const v = [0, 1, 2].map((k) => indices![t * 3 + k]! * 3);
      const [x, y, z] = [0, 1, 2].map((d) => v.map((o) => P[o + d]!)) as [number[], number[], number[]];
      box.set([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y), Math.max(...z)], t * 5);
    }
    const [x0, y0] = [box.reduce((m, v, i) => (i % 5 === 0 ? Math.min(m, v) : m), Infinity), box.reduce((m, v, i) => (i % 5 === 1 ? Math.min(m, v) : m), Infinity)];
    const tree = new Boxes(box);
    // 가지의 상자를 읽을 때마다 센다
    const own = tree as unknown as { at: Float32Array };
    let nodes = 0;
    own.at = new Proxy(own.at, { get: (t, k) => (Number(k) % 5 === 0 && nodes++, Reflect.get(t, k) as number) });
    const bad: number[] = [];
    let touched = 0;
    for (let s = 0; s < 60; s++) {
      // 구멍의 테두리 곁
      const [x, y] = [x0 + 10 + 10 * ((s * 7) % n) + 3.06 * Math.cos(s), y0 + 10 + 10 * ((s * 11) % n) + 3.06 * Math.sin(s)];
      const got = new Set<number>();
      tree.query(x, y, x, y, -Infinity, (i) => void got.add(i));
      touched += got.size;
      for (let i = 0; i < count; i++) if ((box[i * 5]! <= x && box[i * 5 + 2]! >= x && box[i * 5 + 1]! <= y && box[i * 5 + 3]! >= y) !== got.has(i)) bad.push(s);
    }
    expect([bad, touched > 600]).toEqual([[], true]);
    // 한 나무에 섞으면 구멍 324개에서 점마다 700 남짓이고 구멍 수의 제곱근으로 는다
    expect(nodes / 60).toBeLessThan(300);
  });
});
