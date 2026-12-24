/**
 * 578차: 반단면 — 대칭인 부품의 가운데 선 한쪽은 자르지 않은 겉모습, 다른 쪽은 단면도. 넓이는 손셈과, 선은 따로 셈한 온 그림 둘(보는 방향의 투영도 · 온단면도)의 반쪽과 견주고, 표시와 치수는 되읽은 DXF에서 본다
 */
import { describe, expect, it } from 'vitest';
import { cutBodies, type CutPart, sectionFrame } from '../src/app/sectioncut';
import { halfFault } from '../src/app/cuthalf';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { Seg as Piece } from '../src/app/outline';
import { type CutAsk, gather } from '../src/app/projectdxf';
import { projectRequest } from '../src/app/projectrun';
import { packFaceSurfaces } from '../src/facesurf';
import { camera, load, type Loaded, Moved, save } from './centercheck';
import { spline } from './dxfread';
import { savePdf } from './pdfcheck';
import { isText } from './pdfread';
import type { V } from './projectcheck';
import { extrude, pts, rect, rev, revolve, type Seg } from './solids';

type P2 = [number, number];
type Half = NonNullable<CutAsk['half']>;
const [F, B, T]: V[] = [[0, -1, 0], [0, 1, 0], [0, 0, 1]];
const [RIGHT, LEFT, TOP, BOTTOM]: Half[] = [{ k: 0, side: 1 }, { k: 0, side: -1 }, { k: 1, side: 1 }, { k: 1, side: -1 }];
const disc = (x: number, y: number, r: number): Seg[] => [{ p: [x - r, y], arc: [x, y, true] }, { p: [x + r, y], arc: [x, y, true] }];
type Make = (w: Moved) => number;
/** z축을 세계의 X로 눕힌다 */
const LAID: V[] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
const laid = (f: Make): Make => (w) => {
  const was = w.m;
  w.m = LAID as never;
  const id = f(w);
  w.m = was;
  return id;
};
const block = (a: number, b: number, h: number, ...holes: [x: number, y: number, r: number][]): Make => (w) => extrude(w, [rect(0, 0, a, b), ...holes.map(([x, y, r]) => rev(disc(x, y, r)))], 0, h);
/** 지름 100 · 두께 10의 원판에 가운데 구멍 30과 피치원 76의 볼트 구멍 n개(지름 8). turn은 첫 구멍의 각 */
const flange = (n: number, turn = 0): Make => (w) => extrude(w, [disc(0, 0, 50), rev(disc(0, 0, 15)), ...Array.from({ length: n }, (_, i) => rev(disc(38 * Math.cos(turn + (2 * Math.PI * i) / n), 38 * Math.sin(turn + (2 * Math.PI * i) / n), 4)))], 0, 10);
const cup: Make = (w) => revolve(w, pts([12, 0], [40, 0], [40, 8], [25, 8], [25, 45], [18, 45], [18, 6], [12, 6]));
const shaft = laid((w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [16, 30], [16, 50], [8, 50], [8, 80], [0, 80])));
/** 앞(y가 작은 쪽)이 더 넓은 받침: 폭 100, 뒤는 60 */
const wide: Make = (w) => extrude(w, [pts([0, 0], [100, 0], [100, 20], [80, 20], [80, 60], [20, 60], [20, 20], [0, 20])], 0, 12);
const known = new Map<Make | Make[], Loaded>();
function made(solids: Make | Make[]): Loaded {
  let d = known.get(solids);
  if (!d) {
    const w = new Moved();
    const c = w.context('mm');
    for (const [i, f] of [solids].flat().entries()) w.product(`부품${i}`, [f(w)], c);
    known.set(solids, (d = load(w)));
  }
  return d;
}
const ask = (normal: V, offset: number, half?: Half): CutAsk => ({ name: 'A', normal, offset, ...(half ? { half } : {}) });
const third = (s: Make | Make[], cuts: CutAsk[], more = {}): ReturnType<typeof save> => save(made(s), { how: 'third', cuts, ...more });

// ── 온 그림 둘의 반쪽 ──
const job = (d: Loaded, what: object): Parameters<typeof gather>[0] => structuredClone({ ...projectRequest(d, d.scene.meshes, camera(F), { how: 'view', ...what } as never), surfaces: packFaceSurfaces(d.surfaces) });
interface Line {
  kind: number;
  at: P2[];
}
const flat = (s: Piece): P2[] => {
  if (s.kind === 'line') return [s.a, s.b];
  if (s.kind === 'poly') return s.pts;
  if (s.kind === 'conic') return Array.from({ length: 301 }, (_, i): P2 => [0, 1].map((k) => s.c[k]! + s.u[k]! * Math.cos(s.t0 + ((s.t1 - s.t0) * i) / 300) + s.v[k]! * Math.sin(s.t0 + ((s.t1 - s.t0) * i) / 300)) as P2);
  const [a, b] = [s.knots[s.degree]!, s.knots[s.ctrl.length]!];
  return Array.from({ length: 1201 }, (_, i) => spline(s.degree, s.knots, s.ctrl.map(([x, y, w]) => [x * w, y * w, w]), a + ((b - a) * i) / 1200));
};
const away = ([x, y]: P2, l: readonly P2[]): number => {
  let best = Infinity;
  for (let i = 1; i < l.length; i++) {
    const [p, q] = [l[i - 1]!, l[i]!];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
  }
  return best;
};
const spots = (l: readonly P2[]): P2[] => (l.length > 2 ? l.filter((_, i) => i % 23 === 11) : [0.11, 0.37, 0.63, 0.89].map((t): P2 => [l[0]![0] + (l[1]![0] - l[0]![0]) * t, l[0]![1] + (l[1]![1] - l[0]![1]) * t]));
/** 반단면의 선이 온 그림 둘의 반쪽과 자리마다 같은지(가운데 선에서 0.02 안은 뺀다). 견준 점의 수와 어긋난 것 */
function halves(d: Loaded, cut: CutAsk & { half: Half }): { spots: number; bad: string[] } {
  const { half, ...plain } = cut;
  const g = gather(job(d, { cuts: [cut] }))!;
  const whole = gather({ ...job(d, {}), frame: sectionFrame(cut.normal) })!;
  const full = gather(job(d, { cuts: [plain] }))!;
  const lines = (x: typeof g, i: number): Line[] => [...x.views[i]!.list.map((v) => ({ kind: v.kind as number, at: flat(v.seg) })), ...x.edges[i]!.flatMap((l) => l.segs.map((s) => ({ kind: 3, at: flat(s) })))];
  const mine = lines(g, 1);
  const parts = [lines(whole, 0).filter((x) => x.kind < 2), lines(full, 1)] as const;
  const [x0, y0, x1, y1] = whole.views[0]!.box;
  const mid = half.k ? (y0 + y1) / 2 : (x0 + x1) / 2;
  const out = { spots: 0, bad: [] as string[] };
  const look = (from: readonly Line[], to: (cutSide: boolean) => readonly Line[], only?: boolean): void => {
    for (const { kind, at } of from)
      for (const p of spots(at)) {
        const off = (p[half.k] - mid) * half.side;
        if (Math.abs(off) < 0.02 || (only !== undefined && off > 0 !== only)) continue;
        out.spots++;
        if (!to(off > 0).some((x) => x.kind === kind && away(p, x.at) < 5e-3)) out.bad.push(`${kind} ${p.map((v) => v.toFixed(3))} ${only}`);
      }
  };
  look(mine, (on) => parts[on ? 1 : 0]);
  look(parts[0], () => mine, false);
  look(parts[1], () => mine, true);
  return out;
}

describe('반단면: 손으로 적은 꼴', () => {
  const roof: Make = (w) => {
    w.m = [[1, 0, 0], [0, 0, -1], [0, 1, 0]] as never;
    return extrude(w, [pts([0, 0], [100, 0], [50, 40])], 0, 60);
  };
  const bolts4 = flange(4);
  const bolts5 = flange(5, Math.PI / 2);
  const two = block(100, 60, 12, [20, 30, 6], [80, 30, 6]);
  /** 대칭인 것: 이름, 부품, 평면, 자르는 쪽, 자른 쪽의 넓이(손셈) */
  const good: [string, Make | Make[], V, number, Half, number[]][] = [
    ['컵 오른쪽', cup, F, 0, RIGHT, [28 * 6 + 22 * 2 + 7 * 37]],
    ['컵 왼쪽', cup, F, 0, LEFT, [471]],
    ['컵을 뒤에서', cup, B, 0, RIGHT, [471]],
    ['누운 축 위쪽', shaft, F, 0, TOP, [10 * 30 + 16 * 20 + 8 * 30]],
    ['누운 축 아래쪽', shaft, F, 0, BOTTOM, [860]],
    ['볼트 구멍 넷을 지나는 플랜지', bolts4, F, 0, RIGHT, [(35 - 8) * 10]],
    ['플랜지를 위에서(가운데 선이 구멍을 지남)', bolts4, T, 5, TOP, [(Math.PI * (2500 - 225 - 64)) / 2]],
    ['볼트 구멍 다섯을 위에서', bolts5, T, 5, RIGHT, [(Math.PI * (2500 - 225 - 80)) / 2]],
    ['앞이 더 넓은 받침', wide, F, -40, RIGHT, [30 * 12]],
    ['떨어진 두 기둥', [block(30, 40, 10), (w) => extrude(w, [rect(70, 0, 100, 40)], 0, 10)], F, -20, LEFT, [300]],
    ['두 구멍에 꽂은 핀', [two, (w) => extrude(w, [disc(20, 30, 6)], 0, 12), (w) => extrude(w, [disc(80, 30, 6)], 0, 12)], F, -30, RIGHT, [38 * 12, 12 * 12]],
    // 어느 그림에도 보이지 않는 것은 가르지 않는다(온단면도도 숨은 선이 없다)
    ['뒤에 가린 구멍 하나만 다름', block(100, 60, 12, [20, 20, 6], [80, 20, 6], [20, 50, 3]), F, -20, RIGHT, [456]],
  ];
  it('한쪽은 겉모습, 다른 쪽은 단면이고 가운데 선에는 윤곽선이 없다. 넓이는 손셈과, 선은 온 그림 둘의 반쪽과 같다', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [name, solids, normal, offset, half, want] of good) {
      const { dxf, cuts } = third(solids, [ask(normal, offset, half)]);
      const area = dxf.hatches.map((h) => h.area).sort((a, b) => b - a);
      if (area.length !== want.length || area.some((v, i) => Math.abs(v - want[i]!) > 0.02 + want[i]! * 1e-3)) bad.push(`${name}: 넓이 ${area} ≠ ${want}`);
      if (cuts!.half?.join() !== 'A' || cuts!.open || cuts!.plain) bad.push(`${name}: ${JSON.stringify(cuts)}`);
      const got = halves(made(solids), { ...ask(normal, offset), half });
      seen += got.spots;
      bad.push(...got.bad.map((x) => `${name}: ${x}`));
    }
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThan(1200);
  });

  /** 대칭이 아닌 것과 가운데 선에 모서리가 놓인 것. 화면에서 고를 때 이미 걸리는지(자른 윤곽만으로)도 */
  const poor: [string, Make | Make[], V, number, Half, 'odd' | 'ridge', early: boolean][] = [
    ['컵 위아래', cup, F, 0, TOP, 'odd', true],
    ['누운 축 좌우', shaft, F, 0, RIGHT, 'odd', true],
    ['볼트 구멍 셋 가운데 하나만 지나는 플랜지', flange(3), F, 0, RIGHT, 'odd', true],
    ['볼트 구멍 다섯의 위아래', bolts5, T, 5, TOP, 'odd', true],
    ['구멍 하나가 1 mm 어긋남', block(100, 60, 12, [20, 30, 6], [79, 30, 6]), F, -30, RIGHT, 'odd', true],
    ['구멍 하나가 0.05 mm 큼', block(100, 60, 12, [20, 30, 6], [80, 30, 6.05]), F, -30, RIGHT, 'odd', true],
    ['한쪽 구멍에만 핀(윤곽은 같다)', [two, (w) => extrude(w, [disc(80, 30, 6)], 0, 12)], F, -30, RIGHT, 'odd', true],
    ['앞의 귀 하나를 깎음(겉모습만 다르다)', (w) => extrude(w, [pts([0, 0], [90, 0], [100, 10], [100, 60], [0, 60])], 0, 12), F, -30, RIGHT, 'odd', false],
    ['1° 돌려 놓은 판을 위에서', (w) => extrude(w, [pts([0, 0], [100, 1.7455], [98.9529, 61.7364], [-1.0471, 59.9909])], 0, 12), T, 6, RIGHT, 'odd', true],
    ['마루가 가운데 선에 놓인 지붕', roof, T, 5, RIGHT, 'ridge', false],
    ['맞댄 두 판의 경계', [block(50, 40, 10), (w) => extrude(w, [rect(50, 0, 100, 40)], 0, 10)], F, -20, RIGHT, 'ridge', true],
  ];
  it('대칭이 아니거나 가운데 선에 모서리가 놓였으면 온단면과 바이트까지 같게 넣고 까닭을 돌려준다. 자른 윤곽이 이미 다르면 고를 때 안다', () => {
    const got = poor.map(([name, solids, normal, offset, half]) => {
      const { raw, cuts } = third(solids, [ask(normal, offset, half)], { notes: true });
      const d = made(solids);
      const r = projectRequest(d, d.scene.meshes, camera(F), 'third');
      const parts: CutPart[] = r.parts.map(({ mesh, face, edge }) => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null }));
      expect(cutBodies(parts, { normal, offset }, r.names).bodies.length).toBeGreaterThan(0);
      return [name, cuts!.odd ? 'odd' : cuts!.ridge ? 'ridge' : 'half', !!halfFault(parts, r.names, 1, { normal, offset }, half), raw === third(solids, [ask(normal, offset)], { notes: true }).raw];
    });
    expect(got).toEqual(poor.map(([name, , , , , why, early]) => [name, why, early, true]));
  });
});

describe('반단면: 도면의 표시', () => {
  type Dxf = ReturnType<typeof save>['dxf'];
  /** 단면도의 그림(제목 바로 아래): 상자의 왼쪽 아래와 크기 */
  const seat = (d: Dxf, w: number): { x: number; mid: number } => {
    const head = d.words.find((t) => t.text === 'SECTION A-A')!;
    return { x: head.at[0] - w / 2, mid: head.at[0] };
  };
  const upright = (d: Dxf, layer: string, x: number): P2[] => d.entities.filter((e) => e.layer === layer && e.ends && Math.abs(e.ends[0][0] - x) < 1e-3 && Math.abs(e.ends[1][0] - x) < 1e-3).map((e) => [Math.min(e.ends![0][1], e.ends![1][1]), Math.max(e.ends![0][1], e.ends![1][1])]);

  it('두 쪽 사이에는 중심선 하나만 있고(중심선을 넣지 않는 도면에도), 제목은 거기서 비킨다. 숨은 선은 어느 쪽에도 없다', () => {
    for (const notes of [true, false]) {
      const { dxf } = third(cup, [ask(F, 0, RIGHT)], { notes });
      const { x, mid } = seat(dxf, 80);
      const own = dxf.entities.filter((e) => e.at.every((p) => p[0] > x - 20 && p[0] < x + 100));
      const bottom = Math.min(...own.filter((e) => e.layer === 'SECTION').flatMap((e) => e.at.map((p) => p[1])));
      const lines = upright(dxf, 'CENTER', mid);
      const head = dxf.words.find((t) => t.text === 'SECTION A-A')!;
      expect([lines.length, lines[0]![0] < bottom - 1, lines[0]![1] > bottom + 46, head.at[1] - head.h / 2 > lines[0]![1]]).toEqual([1, true, true, true]);
      expect(['SECTION', 'VISIBLE', 'HIDDEN'].flatMap((l) => upright(dxf, l, mid))).toEqual([]);
      const sided = own.filter((e) => e.at.every((p) => p[1] > bottom - 1 && p[1] < bottom + 46));
      expect(sided.filter((e) => e.layer === 'HIDDEN')).toEqual([]);
      expect(sided.filter((e) => e.layer === 'SECTION').every((e) => e.at.every((p) => p[0] > mid))).toBe(true);
    }
  });

  it('자르는 선은 자른 쪽 끝에서 가운데까지만 가고 직각으로 꺾여 보는 쪽으로 나온다: 화살표 하나 · 이름 둘 · 굵은 귀', () => {
    const at = (half: Half) => {
      const { dxf } = third(cup, [ask(F, 0, half)]);
      const names = dxf.words.filter((t) => t.text === 'A');
      // 위에서 본 그림의 가운데
      const round = dxf.entities.filter((e) => e.layer === 'VISIBLE' && e.at.length > 8).map((e) => [Math.min(...e.at.map((p) => p[0])), Math.max(...e.at.map((p) => p[0])), Math.min(...e.at.map((p) => p[1])), Math.max(...e.at.map((p) => p[1]))]).sort((a, b) => b[1]! - b[0]! - a[1]! + a[0]!)[0]!;
      const c: P2 = [(round[0]! + round[1]!) / 2, (round[2]! + round[3]!) / 2];
      const bold = dxf.entities.filter((e) => e.layer === 'CUTTING_PLANE' && e.own?.weight === 70).map((e) => e.ends!);
      const corner = bold.filter((l) => l.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-3)).map((l) => l.find((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) >= 1e-3)!).map((p) => [Math.sign(Math.round(p[0] - c[0])), Math.sign(Math.round(p[1] - c[1]))]);
      return { tips: dxf.solids.length, names: names.map((t) => [Math.sign(Math.round(t.at[0] - c[0])), Math.sign(Math.round(t.at[1] - c[1]))]).sort(), corner: corner.sort(), up: dxf.solids[0]!.at[0]![1] > c[1], bold: bold.length };
    };
    // 앞(-Y)에서 보므로 나온 끝은 아래, 화살표는 위를 본다. 굵은 토막: 두 끝 · 화살대 · 귀 둘
    expect(at(RIGHT)).toEqual({ tips: 1, names: [[0, -1], [1, 0]], corner: [[0, -1], [1, 0]], up: true, bold: 5 });
    expect(at(LEFT)).toEqual({ tips: 1, names: [[-1, 0], [0, -1]], corner: [[-1, 0], [0, -1]], up: true, bold: 5 });
  });

  it('전체 치수는 반쪽이 아니라 온 크기이고(앞이 더 넓어 자른 쪽이 좁게 보여도), 가운데 선 위의 구멍은 한 번만 적는다', () => {
    const sizes = (d: Dxf): string[] => d.dims.map((x) => d.blocks.get(x.block)!.find((e) => e.type === 'MTEXT')!.text).slice(-2);
    expect(sizes(third(wide, [ask(F, -40, RIGHT)], { notes: true }).dxf)).toEqual(['100', '12']);
    expect(sizes(third(wide, [ask(F, -40)], { notes: true }).dxf)).toEqual(['60', '12']);
    const r = save(made(flange(4)), { how: 'view', holes: DEFAULT_DISPLAY, cuts: [ask(T, 5, TOP)] });
    expect(r.dxf.words.filter((t) => /^[A-Z]\d$/.test(t.text)).map((t) => t.text).sort()).toEqual(['A1', 'A1', 'A2', 'A2', 'A3', 'A3', 'A4', 'A4', 'B1', 'B1']);
  });

  it('PDF에도 같은 반단면이 들고, 자르는 선을 놓을 그림이 없으면 어느 쪽을 잘랐는지 적는다', () => {
    const pdf = savePdf(made(cup), { how: 'view', notes: true, cuts: [ask(F, 0, LEFT)] });
    const words = pdf.pdf.pages[0]!.marks.flatMap((m) => (isText(m) ? [m.text] : []));
    expect(pdf.cuts).toMatchObject({ half: ['A'], loose: ['A'] });
    expect(words).toEqual(expect.arrayContaining(['SECTION A-A', 'PLANE NORMAL 0, -1, 0 AT 0', 'HALF CUT TOWARD -1, 0, 0 FROM 0']));
    // 굵은 윤곽(자른 쪽)은 모두 가운데 선의 왼쪽
    const thick = pdf.pdf.pages[0]!.marks.flatMap((m) => (!isText(m) && !m.fill && m.width > 0.6 ? m.at.flat() : []));
    const axis = pdf.pdf.pages[0]!.marks.flatMap((m) => (!isText(m) && m.dash.length > 2 && Math.abs(m.at[0]![0]![0] - m.at[0]![1]![0]) < 1e-6 ? [m.at[0]![0]![0]] : []));
    expect([thick.length > 4, thick.every((p) => p[0] < Math.max(...axis))]).toEqual([true, true]);
  });
});
