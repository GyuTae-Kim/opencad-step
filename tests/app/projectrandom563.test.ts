/**
 * 563차: 투영도의 중심선 · 전체 치수와 켜 둔 단면의 단면도를 작은 무작위 모형에서 앱과 다른 셈(tests/centercheck.ts — 만들 때 적어 둔 축과 크기, tests/projectcheck.ts — 입체마다의 식)과 견준다.
 * 손으로 답을 아는 것은 projectnotes563. 견준 수까지 단언해 셈이 비지 않게 한다
 */
import { describe, expect, it } from 'vitest';
import { axles } from '../../src/app/centers';
import { findHoles } from '../../src/app/holes';
import { holeShape } from '../../src/app/holesview';
import { viewFrame } from '../../src/app/projectrun';
import { FRONT, RIGHT, TOP } from '../../src/app/projectdxf';
import { cutBodies } from '../../src/app/sectioncut';
import { camera, compareCenters, load, randomAxes, save } from '../centercheck';
import { compare, compareEdge, cross, dot, marker, randomBodies, rng, unit, type V } from '../projectcheck';

describe('563차 무작위 모형: 축 · 크기 · 입체의 식과 견준다', () => {
  it('해석 곡면 · 다른 꼴로 적힌 원기둥 · 그물 · 선, 얇은 판, 큰 · 작은 · 먼 모형의 중심선과 치수', () => {
    const sum = { models: 0, spots: 0, dims: 0, lines: 0, holes: 0 };
    const seen = new Set<string>();
    const bad: string[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const scale = [1, 1, 1, 0.02, 40][seed % 5]!;
      const far = [0, 0, 0, 5000][seed % 4]! * scale;
      const inch = seed % 7 === 0;
      const made = randomAxes(seed, { scale, far, free: seed % 3 === 0, unit: inch ? 'inch' : 'mm' });
      if (!made.rings.length) continue;
      const how = (['third', 'first', 'view'] as const)[seed % 3 === 0 ? 2 : seed % 2]!;
      const a = made.axes.find((x) => x.a)?.a ?? [0, 0, 1];
      const n = how === 'view' ? (seed % 2 ? a : unit(cross(a, [0.3, 0.5, 0.81]))) : [0, -1, 0];
      const d = load(made.w);
      const r = save(d, { how, notes: true }, n);
      const c = compareCenters(made, r.dxf, how === 'view' ? [viewFrame(camera(n)) as { X: V; Y: V; n: V }] : ([FRONT, TOP, RIGHT] as { X: V; Y: V; n: V }[]), how, inch, far * 1e-6);
      for (const k of made.what.split('+')) seen.add(k);
      bad.push(...c.bad.slice(0, 3).map((x) => `${seed} ${made.what}: ${x}`));
      sum.models++;
      sum.spots += c.spots;
      sum.dims += c.dims;
      sum.lines += c.lines;
      // 560 · 561차가 센 구멍마다 같은 축이 있다
      for (const m of d.scene.meshes) {
        const s = holeShape(m, d.faces, d.edges);
        const list = s ? findHoles(s).holes : [];
        if (!list.length) continue;
        const found = axles({ mesh: m, faces: d.faces!.tables[d.faces!.tableOf.get(m.id)!]!, edges: null }, { faces: d.faces!.kinds, edges: [] });
        for (const h of list) {
          sum.holes++;
          const p = h.mouths[0]!.at;
          if (!found.some((x) => x.a && Math.hypot(...cross(x.a, h.out)) < 1e-4 && Math.hypot(...cross([p[0] - x.o[0], p[1] - x.o[1], p[2] - x.o[2]], x.a)) < h.d * 1e-3)) bad.push(`${seed}: 축이 없는 구멍 ${p.join()}`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect([...seen].sort()).toEqual(['공', '귀', '그물', '단축', '돔', '선', '얇은판', '장원', '판']);
    expect(sum).toEqual({ models: 22, spots: 2691, dims: 104, lines: 153, holes: 14 });
  });

  it('무작위 상자 · 구멍 상자 · 구 · 원기둥 · 원뿔을 아무 평면으로 잘라 입체의 식과 견준다', () => {
    const sum = { shown: 0, back: 0, spots: 0, inside: 0 };
    const bad: string[] = [];
    for (let seed = 501; seed <= 514; seed++) {
      const grid = seed % 2 === 0;
      const { w, bodies, n } = randomBodies(seed, ['상자', '구멍 상자', '구', '원기둥', '원뿔', '원뿔대'], 3, grid);
      const R = rng(seed);
      const depth = bodies[Math.floor(R() * bodies.length)]!.lines(n).flatMap((l) => [0, 0.37, 0.71].map((t) => dot(l.at(t), n)));
      const [lo, hi] = [Math.min(...depth), Math.max(...depth)];
      const offset = Number((lo + (hi - lo) * (0.15 + 0.7 * R())).toFixed(4));
      const { X, Y } = cutBodies([], { normal: n, offset }, { faces: [], edges: [] });
      const mark = marker(w as Parameters<typeof marker>[0], X, Y, n, offset);
      const r = save(load(w), { how: 'section', plane: { normal: n, offset } });
      if (!r.text) continue;
      const list = [...bodies, mark.body];
      const c = compare(list, r.dxf.entities, mark.at, X, Y, n, 6e-3, offset);
      const e = compareEdge(list, r.dxf.entities, mark.at, X, Y, n, offset);
      bad.push(...[...c.bad, ...e.bad].slice(0, 3).map((x) => `${seed}: ${x}`));
      sum.shown += c.shown;
      sum.back += c.back;
      sum.spots += e.spots;
      sum.inside += e.inside;
    }
    expect(bad).toEqual([]);
    expect(sum).toEqual({ shown: 1129, back: 912, spots: 2697, inside: 1366 });
  });
});
