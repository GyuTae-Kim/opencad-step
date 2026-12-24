/**
 * 574차: 방향이 다른 단면도를 한 장에 여럿 넣는다. 만들 때 적어 둔 표(상자 · 단이 진 구멍 · 원기둥)로 손셈한 넓이 · 윤곽 · 점마다의 부품을, 앱 코드를 쓰지 않는 읽개로 되읽은 DXF · PDF와 견준다(tests/cutcheck.ts)
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { type Mark, NAME, type Slot, spread } from '../src/app/cutsheet';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { CutAsk } from '../src/app/projectdxf';
import { type Loaded, load, save } from './centercheck';
import { areaOf, compareCuts, cutOf, fromDxf, fromPdf, randomPlane, randomScene, type Scene, tallyCuts } from './cutcheck';
import type { Dxf } from './dxfread';
import { savePdf, UNIT_MM } from './pdfcheck';
import { rng, type V } from './projectcheck';

const LETTERS = 'ABCDEFGHJKLMNPRTUVWY';
const bare = ({ name, normal, offset }: CutAsk): CutAsk => ({ name, normal, offset });

describe('단면도 여럿: 무작위 조립', () => {
  it('부품마다의 넓이 · 윤곽 · 자르는 선 · 화살표가 손셈과 같고 서로 겹치지 않는다', () => {
    const [dxf, pdf] = [tallyCuts(), tallyCuts()];
    const bad: string[] = [];
    const seen = new Set<string>();
    // 갈래가 고루 들게 고른 씨: 3은 숨긴 부품, 127은 같은 자리를 서로 반대쪽에서 보는 짝, 260은 비스듬한 선이 남의 이름을 지나던 것, 262는 자르지 않는 단면이 섞인 것
    for (const s of [3, 4, 7, 127, 194, 260, 262]) {
      const R = rng(s * 31 + 7);
      const unit = s % 5 === 4 ? 'inch' : 'mm';
      const sc = randomScene(s, s % 4 === 3, unit);
      const d = load(sc.w);
      const how = (['third', 'first', 'third', 'view'] as const)[s % 4 === 3 && s % 8 === 7 ? 3 : Math.floor(R() * 4)]!;
      const cuts = Array.from({ length: 1 + Math.floor(R() * 4) }, (_, i) => {
        const plane = randomPlane(R, sc);
        if (R() < 0.12) plane.d += 1000;
        return { ...cutOf(sc, LETTERS[i]!, plane), plane, kind: plane.kind };
      });
      const [notes, holes] = [R() < 0.7, R() < 0.5 ? DEFAULT_DISPLAY : undefined];
      const view = ([[0, -1, 0], [1, 0, 0], [0.6, -0.8, 0], [0.48, -0.6, 0.64]] as V[])[Math.floor(R() * 4)]!;
      const shown = sc.solids.map((_, i) => i).filter((i) => !(sc.solids.length > 2 && i === 1 && R() < 0.4));
      const meshes = d.scene.meshes.filter((_, i) => shown.includes(i));
      const what = { how, notes, holes, cuts: cuts.map(bare) };
      const a = save(d, what, view, meshes);
      const b = savePdf(d, what, {}, view, meshes);
      const found = [...compareCuts(sc, cuts, how, view, fromDxf(a.dxf), a.cuts!, dxf, shown), ...compareCuts(sc, cuts, how, view, fromPdf(b.pdf, b.sheet!.scale * UNIT_MM[unit]), b.cuts!, pdf, shown).map((x) => `PDF ${x}`)];
      bad.push(...found.map((x) => `${s}: ${x}`));
      for (const x of [how, unit, shown.length < sc.solids.length ? '숨김' : '모두 보임', a.cuts!.off.length ? '뺀 단면' : '모두 넣음', `단면 ${a.cuts!.on.length}`, a.cuts!.loose.length ? '놓을 그림 없음' : '모두 놓음']) seen.add(x);
    }
    expect(bad).toEqual([]);
    expect([...seen].sort()).toEqual(['first', 'inch', 'mm', 'third', 'view', '놓을 그림 없음', '단면 1', '단면 2', '단면 3', '단면 4', '뺀 단면', '모두 넣음', '모두 놓음', '모두 보임', '숨김'].sort());
    // 견준 것이 비지 않았는지
    expect([dxf.sections > 20, dxf.sections === pdf.sections, dxf.parts > 30, dxf.spots > 9000, pdf.spots > 500, dxf.marks > 25, dxf.hosted > 0, dxf.skipped < dxf.spots / 50]).toEqual([true, true, true, true, true, true, true, true]);
  });
});

describe('단면도 여럿: 하나만 다른 것', () => {
  let sc: Scene;
  let d: Loaded;
  /** 단면마다 부품들의 빗금 넓이(큰 것부터) */
  const areas = (x: Dxf): string => x.hatches.map((h) => h.area.toFixed(1)).join(' ');
  const third = (cuts: CutAsk[] | undefined, more: object = {}): ReturnType<typeof save> => save(d, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, ...(cuts ? { cuts } : {}), ...more });
  const X: V = [1, 0, 0];
  const Z: V = [0, 0, 1];
  const back = (n: V): V => n.map((v) => -v + 0) as V;
  const cut = (name: string, n: V, at: number): CutAsk => cutOf(sc, name, { n, d: at });
  beforeAll(() => {
    for (let s = 0; !sc; s++) {
      const x = randomScene(s, false);
      if (x.solids.length > 2 && x.solids[1]!.name === '덮개' && x.solids[0]!.bores.some((b) => b.steps.length > 1)) sc = x;
    }
    d = load(sc.w);
  });

  it('면에 꼭 닿는 자리는 남는 쪽 바로 안의 단면이고, 남는 것이 없으면 뺀 단면으로 알린다', () => {
    const [plate, cover] = sc.solids;
    const got: string[] = [];
    const want: string[] = [];
    for (const [n, at] of [[X, 0], [X, plate!.hi[0]], [X, cover!.lo[0]], [Z, plate!.hi[2]], [Z, cover!.hi[2]], [X, plate!.hi[0] + 5]] as [V, number][])
      for (const s of [1, -1] as const) {
        const m = s > 0 ? n : back(n);
        const r = third([cut('A', m, at * s)], { notes: false, holes: undefined });
        got.push(`${r.cuts!.on} ${r.cuts!.off} ${areas(r.dxf)}`.trim());
        const each = sc.solids.map((x) => areaOf({ n: m, d: at * s - 1e-7 }, x)).filter((v) => v > 1e-3);
        want.push(each.length ? `A  ${each.map((v) => v.toFixed(1)).join(' ')}` : 'A');
      }
    expect(got).toEqual(want);
    // 여섯 자리 가운데 아무것도 자르지 않는 것과 부품을 하나만 자르는 것이 모두 들었는지
    expect([want.includes('A'), want.some((x) => /^A {2}\S+$/.test(x)), want.some((x) => /^A {2}\S+ \S+/.test(x))]).toEqual([true, true, true]);
  });

  it('목록이 비었거나 모두 자르지 않으면 목록이 없는 도면과 바이트까지 같다', () => {
    const none = third(undefined);
    const pdf = savePdf(d, { how: 'third', notes: true, holes: DEFAULT_DISPLAY });
    expect(third([]).raw).toBe(none.raw);
    expect(third([cut('A', X, -50)]).raw).toBe(none.raw);
    expect(savePdf(d, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, cuts: [] }).text).toBe(pdf.text);
    expect(savePdf(d, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, cuts: [cut('A', X, -50)] }).text).toBe(pdf.text);
  });

  it('차례를 바꾸면 이름만 바뀌고, 뺐다 다시 넣으면 처음과 바이트까지 같다', () => {
    const planes: [V, number][] = [[X, sc.solids[0]!.bores[0]!.x], [Z, sc.solids[0]!.hi[2] / 2], [back(X), -sc.solids[0]!.bores[0]!.x]];
    const of = (order: number[]): CutAsk[] => order.map((k, i) => cut(LETTERS[i]!, ...planes[k]!));
    const first = third(of([0, 1, 2]));
    const turned = third(of([2, 0, 1]));
    const each = (x: Dxf): string[] => x.hatches.map((h) => `${h.area.toFixed(1)} ${h.angle.toFixed(1)} ${h.step.toFixed(4)}`);
    expect(each(turned.dxf).sort()).toEqual(each(first.dxf).sort());
    expect(turned.raw).not.toBe(first.raw);
    // 가운데 것을 껐다 켬
    expect(third(of([0, 2])).cuts!.on).toEqual(['A', 'B']);
    expect(third(of([0, 1, 2])).raw).toBe(first.raw);
  });

  it('하나만 넣은 단면도는 켜 둔 단면의 단면도와 같은 선 · 중심선이다', () => {
    const at = sc.solids[0]!.bores.find((b) => b.steps.length > 1)!.x;
    const one = cut('A', X, at);
    const alone = save(d, { how: 'section', notes: true, holes: DEFAULT_DISPLAY, plane: { normal: one.normal, offset: one.offset } });
    const many = third([one]);
    /** 단면도의 선들: SECTION의 상자 왼쪽 아래에서 잰 층 · 끝점. 중심선은 용지에 맞춰 나오는 길이가 도면 크기를 따르므로 가운데 점만 */
    const lines = (x: Dxf): string[] => {
      const own = x.entities.filter((e) => e.layer === 'SECTION').flatMap((e) => e.at);
      const [l, b, r, t] = [Math.min(...own.map((p) => p[0])), Math.min(...own.map((p) => p[1])), Math.max(...own.map((p) => p[0])), Math.max(...own.map((p) => p[1]))];
      const far = 14;
      return x.entities
        .filter((e) => ['SECTION', 'VISIBLE', 'TANGENT', 'HIDDEN', 'CENTER'].includes(e.layer) && e.at.every(([u, v]) => u > l - far && u < r + far && v > b - far && v < t + far))
        .map((e) => ({ layer: e.layer, at: e.layer === 'CENTER' ? [[0, 1].map((k) => e.at.reduce((n, p) => n + p[k]!, 0) / e.at.length)] : e.at }))
        .map((e) => `${e.layer} ${e.at.map((p) => `${(p[0]! - l + 1e-9).toFixed(2)},${(p[1]! - b + 1e-9).toFixed(2)}`).sort().slice(0, 2).join(' ')}`)
        .sort();
    };
    expect(lines(alone.dxf).length).toBeGreaterThan(8);
    expect(lines(many.dxf)).toEqual(lines(alone.dxf));
  });
});

describe('단면도 여럿: 나란한 단면이 촘촘할 때(574차 검토)', () => {
  const view = (X: V, Y: V, n: V, w: number, h: number): Slot => ({ frame: { X, Y, n }, box: [0, 0, w, h] });
  /** 폭 120에 고르게 늘어선 단면. paper 3이면 사이가 종이 2.5 mm라 이름(3.5 mm)이 선 사이에 들지 않는다 */
  const lay = (n: number, area: [number, number], kept?: Map<string, readonly Mark[]>) => {
    const cuts = Array.from({ length: n }, (_, i) => ({ name: LETTERS[i]!, n: [1, 0, 0], offset: (120 * (i + 0.5)) / n }));
    const side = view([0, 1, 0], [0, 0, 1], [1, 0, 0], 60, 30);
    return spread([view([1, 0, 0], [0, 0, 1], [0, -1, 0], 120, 30), view([1, 0, 0], [0, 1, 0], [0, 0, 1], 120, 60), side, ...cuts.map(() => side)], 3, cuts, 'third', 3, area, 2, kept);
  };

  // 전에는 다시 놓기를 단면 수만큼 되풀이해 열여섯에서 십여 초, 스물넷에서는 1분이 넘게 걸렸다. 시험의 시간 한도(5초)가 지킨다
  it('이름이 들 틈이 없어도 자르는 선을 곧 놓고, 이름끼리는 겹치지 않는다', () => {
    const { marks } = lay(16, [390, 277]);
    expect(marks.map((m) => m.name).sort()).toEqual([...LETTERS.slice(0, 16)].sort());
    const words = marks.flatMap((m) => m.words);
    expect(words).toHaveLength(32);
    const near = words.flatMap((a, i) => words.slice(i + 1).filter((b) => Math.max(Math.abs(a.at[0] - b.at[0]), Math.abs(a.at[1] - b.at[1])) < NAME * 3).map((b) => `${a.text} ${b.text}`));
    expect(near).toEqual([]);
  });

  it('용지만 바꿔 다시 놓을 때 앞서 놓은 자르는 선을 써도 처음부터 놓은 것과 같다', () => {
    const kept = new Map<string, readonly Mark[]>();
    const areas: [number, number][] = [[390, 277], [180, 267], [800, 554]];
    for (const area of areas) expect(lay(7, area, kept)).toEqual(lay(7, area));
    expect(kept.size).toBeGreaterThan(0);
  });
});
