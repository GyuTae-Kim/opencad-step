/**
 * 조립 차례 PDF(584차 — 순수, DOM 없음. 투영도 워커 조각): 조립 차례(assembly.ts)를 한 쪽에 한 단계씩 그린다. 580차의 분해도는 모든 부품을 한 장에 벌려, 부품이 스물을 넘으면 무엇을 먼저 끼우는지 읽을 수 없다.
 *
 * - 쪽 하나: 앞 단계까지 놓은 것은 가는 선으로 제자리에, 이번에 끼울 것은 굵은 선으로 떨어뜨려, 제자리까지 따라간 선(trails.ts)으로 잇는다. 위에는 몇째 단계인지와 이번에 끼울 것의 번호 · 이름 · 개수를 적는다.
 *   번호는 부품표(579차)의 번호 그대로이고, 앞에서 따로 지은 하위 조립은 글자(A, B …)다
 * - 마지막 쪽은 다 끼운 그림과 온 부품표다(projectpdf.ts의 투영도 그대로)
 * - 한 묶음을 짓는 쪽들은 축척과 자리가 같다: 쪽을 넘기면 놓인 부품은 그대로 있고 끼울 것만 바뀐다. 묶음마다 축척은 따로 정한다(작은 하위 조립도 읽히게). 용지는 모두 같다
 * - 따라간 선은 부품의 가운데를 지나므로 판은 제 몸이 그 선을 가린다. 그런 것은 옮긴 방향의 양옆으로 가장 바깥인 두 귀에서 긋는다
 * - 끼울 것이 앞의 것에 반 넘게 가리거나(밑에서 끼우는 와셔), 보는 방향으로 떨어뜨려 떨어진 것이 보이지 않는 쪽은 여덟 등각 방향 가운데 하나로 돌려 본다: 끼우는 쪽에서 보는 것부터, 그 가운데서는 지금
 *   보는 방향에 가까운 것부터. 그렇다고 그 쪽에 적는다. 어느 쪽에서도 보이지 않으면 표에 *를 붙인다
 * - 아는 체하지 않는다: 파일에는 조립 차례가 없고 형상에서 셈한 한 가지 차례라고 첫 쪽에 적는다. 서로 물려 곧게 뺄 수 없던 것과 아무것에도 닿지 않은 것은 차례를 모른다고 그 쪽에 적는다
 * - 사람이 고친 차례(587차)면 그 차례대로 그리고, 단계마다 사람이 적은 말을 먼저 적는다. 곧게 끼우는 길이 이미 놓인 것에 닿으면 무엇에 닿는지 그 쪽에 적는다
 * - 말은 화면 언어다(585차 — stepwords.ts). 옮긴 말이 없으면 영어다
 *
 * 일의 양: 쪽마다 새로 놓이거나 옮긴 부품의 투영과 그것에 닿는 선의 가림(585차 — project.ts projector가 앞 쪽의 답을 이어 쓴다. 보는 쪽마다 앞 쪽의 것 하나만 든다). 그때까지 놓은 부품을 한 번씩 훑는 가벼운 일은
 * 남아 (쪽 × 놓은 부품)으로 는다. 다 끼운 마지막 그림은 부품의 차례가 달라 처음부터 셈한다. 보는 쪽은 투영하기 전에, 끼울 것의 상자에 걸친 부품의 삼각형만 거친 칸에 비춰 고른다
 */
import { reviveFaceSurfaces } from '../facesurf';
import { type Entry, orderOf, type Order, type Put } from './assembly';
import type { P2 } from './outline';
import { areaOf, choosePaper, type Paper, type SheetAsk } from './paper';
import { addParts, callOf, type PartItem, type PartsPlan, planParts } from './partsheet';
import { type Page, pdfFile, textWide } from './pdf';
import { type Front, type Project, projector, type Shapes, type ViewFrame } from './project';
import { arrange, finish, gather, type Gathered, type Job, NOTHING, type ProjectDone } from './projectdxf';
import { between, blank, drawing, lettering, numbered, PLAIN, projectionPages, tablePages, THIN, words, write } from './projectpdf';
import type { Line } from './pdftext';
import { fill, labelOf, letterOf, PLAIN_TEXT } from './stepwords';
import { nothing, trailsOf } from './trails';

type V3 = [number, number, number];
/** 용지 mm: 「Step 3 of 12」의 글자 높이와 줄, 그 밑의 줄, 머리와 그림 사이, 표와 말 사이 */
const BIG = 5;
const TITLE = 9;
const LINE = 5;
const UNDER = 4;
const ASIDE = 8;
/** 말을 표의 오른쪽에 둘 때 있어야 할 너비. 모자라면 표의 밑에 */
const ROOM = 60;
/** 표가 쪽 높이의 이 몫보다 높으면 다음 쪽에 */
const TALL = 0.45;
/** 떨어뜨린 방향과 보는 방향의 각의 코사인이 이보다 크면 그림에서 떨어진 것이 보이지 않는다(14° 안) */
const FLAT = 0.97;
/** 끼울 것이 제 넓이의 이만큼은 드러나야 그 쪽에서 본다. 넓이는 자리마다 이만큼의 칸으로, 같은 부품이 많으면 이만큼의 자리만 잰다 */
const ENOUGH = 0.5;
const CELLS = 24;
const PLACES = 4;
/** 부품 번호를 놓는 두 쪽(투영도 한 그림과 같다 — 위, 오른쪽) */
const SIDES = [3, 2] as const;

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** 여덟 등각 방향의 틀(위는 +Z) */
const TURNED: readonly ViewFrame[] = /* @__PURE__ */ [0, 1, 2, 3, 4, 5, 6, 7].map((i): ViewFrame => {
  const [x, y, z] = [1, 2, 4].map((b) => (i & b ? -1 : 1) / Math.sqrt(3)) as V3;
  const l = Math.hypot(x, y);
  const X: V3 = [-y / l, x / l, 0];
  return { X, Y: [-z * X[1], z * X[0], x * X[1] - y * X[0]], n: [x, y, z] };
});

/** 쪽 하나에 그릴 것 */
interface Sheet {
  /** 몇째 단계인지(1부터)와, 짓는 묶음 */
  no: number;
  group: number;
  /** 앞 단계까지 놓은 부품들과 새로 놓는 것들(요청의 부품 번호). 새것은 떨어뜨릴 거리째 */
  home: number[];
  fresh: { ids: number[]; by: V3 }[];
  rows: PartItem[];
  notes: string[];
}
/** 한 묶음의 쪽들이 함께 쓰는 자리: 용지, 종이 mm ÷ 장면 단위, 그림의 가운데와 그것이 놓일 종이의 자리 */
interface Place {
  paper: Paper;
  k: number;
  mid: P2;
  at: P2;
}
export interface Assembling {
  steps: number;
  /** 다 그리면 적어도 몇 쪽인지 */
  pages: number;
  draw: (progress?: (done: number, total: number) => void) => ProjectDone;
}

/** 조립 차례를 정하고, 그리는 일을 돌려준다(쪽이 많으면 그리기 전에 묻는다) */
export function assembling(r: Job, ask: SheetAsk, progress?: (done: number, total: number) => void): Assembling {
  const list = r.items?.list ?? [];
  const itemOf = new Int32Array(r.parts.length).fill(-1);
  list.forEach((x, i) => x.places.forEach((l) => l.forEach((id) => (itemOf[id] = i))));
  const pieces = r.parts.map(({ mesh: { positions, indices, matrix, origin, closed }, face }) => ({ positions, indices, matrix, origin, closed, ...(r.faces[face] ? { faces: { ...r.faces[face], names: r.names.faces } } : {}) }));
  const order = orderOf(pieces as Parameters<typeof orderOf>[0], r.order!.tree, (own) => itemOf[own[0]!]!, progress, r.order!.edit);
  const { steps } = order;
  return { steps: steps.length, pages: steps.length + 1, draw: (tell) => (steps.length ? drawOrder(r, ask, order, itemOf, tell) : { ...NOTHING, order: { steps: 0, groups: 0, hung: 0, alone: 0, turned: 0, unseen: 0 } }) };
}

function drawOrder(r: Job, ask: SheetAsk, { atoms, steps, groups, added }: Order, itemOf: Int32Array, progress: (done: number, total: number) => void = () => undefined): ProjectDone {
  const list = r.items!.list;
  const last = steps.length;
  const pen = lettering(r, ask);
  const { type, say } = pen;
  const partsOf = (own: readonly number[]): number[] => own.flatMap((a) => atoms[a]!);
  /** 부품들의 번호(작은 것부터) */
  const numbers = (own: readonly number[]): string => [...new Set(own.map((a) => itemOf[atoms[a]![0]!]!))].sort((a, b) => a - b).map((i) => (i < 0 ? '-' : String(list[i]!.no))).join(', ');
  /** 부품의 번호와 묶음의 글자 */
  const marked = (list: readonly Entry[]): string => [...new Set([numbers(list.flatMap((e) => (e.group === undefined ? e.own : []))), ...list.flatMap((e) => e.group ?? []).sort((a, b) => a - b).map(letterOf)])].filter(Boolean).join(', ');
  const nameOf = (g: number): PartItem['name'] => {
    const { name } = groups[g]!;
    return (name !== undefined && r.order!.names[name]) || [labelOf(say.group)];
  };

  // ── 단계마다 적을 것 ──
  /** 부품은 번호 차례, 그 뒤에 묶음 */
  const rowsOf = (puts: readonly Put[]): PartItem[] => {
    const by = new Map<number, PartItem>();
    for (const { own, group } of puts.flatMap((p): Entry[] => p.list)) {
      const i = group === undefined ? itemOf[atoms[own[0]!]![0]!]! : list.length + group;
      const had = by.get(i);
      if (had) had.places.push(partsOf(own));
      else by.set(i, { ...(group !== undefined ? { no: letterOf(group), name: nameOf(group) } : i < 0 ? { no: '-', name: [labelOf(say.outside)] } : { no: list[i]!.no, name: list[i]!.name }), places: [partsOf(own)] });
    }
    return [...by].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  };
  const sheets = steps.map((step, i): Sheet => {
    const { group, home, base, add, hung, alone, hits, note } = step;
    const start = rowsOf(base).map((x) => x.no);
    return {
      no: i + 1,
      group,
      home: partsOf(home),
      fresh: [...base, ...add].map(({ list: l, by }) => ({ ids: l.flatMap((e) => partsOf(e.own)), by })),
      rows: rowsOf([...base, ...add]),
      notes: [
        ...(note ? [note] : []),
        ...(i ? [] : [r.order!.edit ? say.own : say.order]),
        ...(start.length && add.length ? [fill(say.start, start.join(', '))] : []),
        ...hung.map((l) => fill(say.hung, numbers(l))),
        ...(alone.length ? [fill(say.alone, numbers(alone))] : []),
        ...new Set(hits.map(({ who, by }) => fill(say.hit, marked([who]), marked(by)))),
      ],
    };
  });

  // ── 자리 ──
  /** 부품이 그 틀에서 차지하는 상자 */
  const flat = new Map<ViewFrame, (number[] | undefined)[]>();
  const boxOf = (id: number, f: ViewFrame): number[] => {
    let all = flat.get(f);
    if (!all) flat.set(f, (all = []));
    let b = all[id];
    if (b) return b;
    all[id] = b = [Infinity, Infinity, -Infinity, -Infinity];
    const { positions: P } = r.parts[id]!.mesh;
    const go = placed(id);
    for (let i = 0; i < P.length; i += 3) {
      const p = go(P, i);
      const [x, y] = [dot(p, f.X), dot(p, f.Y)];
      b[0] = Math.min(b[0]!, x);
      b[1] = Math.min(b[1]!, y);
      b[2] = Math.max(b[2]!, x);
      b[3] = Math.max(b[3]!, y);
    }
    return b;
  };
  const boxes = (all: readonly Sheet[], f: ViewFrame): number[] =>
    all.reduce(
      (m, { home, fresh }) =>
        [{ ids: home, by: [0, 0, 0] as V3 }, ...fresh].reduce((n, { ids, by }) => {
          const [dx, dy] = [dot(by, f.X), dot(by, f.Y)];
          return ids.reduce((q, id) => {
            const b = boxOf(id, f);
            return [Math.min(q[0]!, b[0]! + dx), Math.min(q[1]!, b[1]! + dy), Math.max(q[2]!, b[2]! + dx), Math.max(q[3]!, b[3]! + dy)];
          }, n);
        }, m),
      [Infinity, Infinity, -Infinity, -Infinity],
    );
  /** 쪽들을 한 축척으로 같은 데에 놓는 자리 */
  const seat = (all: readonly Sheet[], f: ViewFrame, own: Pick<SheetAsk, 'paper' | 'scale'>): Place => {
    const b = boxes(all, f);
    const size = [(b[2]! - b[0]!) / r.mm, (b[3]! - b[1]!) / r.mm] as P2;
    const pads = (s: number): number[] => all.reduce((m, { rows }) => callOf([{ n: rows.length, size: [size[0] * s, size[1] * s], sides: SIDES }], widest(rows))!.pads[0]!.map((v, i) => Math.max(v, m[i]!)), [0, 0, 0, 0]);
    const heads = new Map<string, number>();
    const head = (p: Paper): number => {
      let h = heads.get(p.key);
      if (h === undefined) heads.set(p.key, (h = all.reduce((m, x) => Math.max(m, headOf(x, p, () => false).high), 0)));
      return h;
    };
    const { paper, scale, shrink } = choosePaper(own, size, (s, p) => {
      const d = pads(s);
      return [size[0] * s + d[0]! + d[2]!, size[1] * s + d[1]! + d[3]! + head(p)];
    });
    const a = areaOf(paper);
    const d = pads(scale);
    return { paper, k: (scale * shrink) / r.mm, mid: [(b[0]! + b[2]!) / 2, (b[1]! + b[3]!) / 2], at: [a.x + (a.w + d[0]! - d[2]!) / 2, a.y + (a.h - head(paper) + d[1]! - d[3]!) / 2] };
  };

  // ── 머리: 몇째 단계, 묶음, 끼울 것의 표, 말 ──
  interface Head {
    high: number;
    /** 이 쪽에 들지 않아 다음 쪽에 적을 표 */
    over: PartsPlan | null;
    draw: (page: Page) => void;
  }
  function headOf({ no, group, rows, notes }: Sheet, p: Paper, seen: (i: number) => boolean, turned = false): Head {
    const a = areaOf(p);
    const plan = planParts(rows, seen, a.h * TALL, say, 'parts');
    const over = plan.size[0] > a.w || plan.size[1] > a.h * TALL + LINE;
    const [w, h] = over ? [0, 0] : plan.size;
    const top = TITLE + (groups.length ? LINE : 0);
    const said = [...notes, ...(turned ? [say.turned] : []), ...(over ? [say.later] : [])];
    const beside = a.w - w - ASIDE >= ROOM;
    const text = said.flatMap((s) => rowsIn(s, beside ? a.w - (w && w + ASIDE) : a.w));
    const tall = text.length * LINE;
    return {
      high: top + (beside ? Math.max(h, tall) : h + tall) + UNDER,
      over: over ? plan : null,
      draw: (page) => {
        const y = a.y + a.h;
        write(page, type, fill(say.page, no, last), [a.x, y - BIG], BIG);
        if (groups.length) {
          const base = y - TITLE - PLAIN;
          const g = groups[group];
          const lead = g ? fill(say.sub, letterOf(group)) : say.main;
          write(page, type, lead, [a.x, base], PLAIN);
          let x = a.x + (PLAIN_TEXT.test(lead) ? textWide(lead) * PLAIN : type.wide(lead, PLAIN));
          for (const { text: t, face } of g?.name === undefined ? [] : nameOf(group)) {
            if (face) {
              type.draw(page, type.fold(t, PLAIN)[0]!, [x + 2, base], PLAIN);
              page.pen(THIN);
              x += 2 + type.wide(t, PLAIN);
            } else {
              page.text(t, [x + 2, base], PLAIN);
              x += 2 + textWide(t) * PLAIN;
            }
          }
          if (g && g.many > 1) write(page, type, fill(say.many, g.many), [x + 2, base], PLAIN);
        }
        page.pen(THIN);
        const from = y - top;
        if (!over) table(page, parts(plan), a.x, from, 1);
        const [x, z] = beside ? [a.x + (w && w + ASIDE), from] : [a.x, from - h];
        text.forEach((s, i) => {
          const at: P2 = [x, z - i * LINE - (LINE + PLAIN) / 2];
          if (typeof s === 'string') return page.text(s, at, PLAIN);
          type.draw(page, s, at, PLAIN);
          page.pen(THIN);
        });
      },
    };
  }
  /** 말을 너비(mm)에 맞춰 줄로. 기본 글꼴의 글자뿐이면 글 그대로 */
  function rowsIn(text: string, room: number): (string | Line)[] {
    return PLAIN_TEXT.test(text) ? folded(text, room) : type.fold(text, PLAIN, room);
  }
  function table(page: Page, t: Parameters<typeof words>[1], x: number, y: number, k: number): void {
    const go = (q: P2): P2 => [x + q[0] * k, y + q[1] * k];
    page.pen(THIN);
    for (const [a, b] of t.lines) page.line(go(a), go(b));
    words(page, t, go, k, type);
  }

  // ── 그리기 ──
  const { notes: _n, holes: _h, cuts: _c, order: _o, sheet: _s, ...bare } = r;
  const shapes: Shapes = new Map();
  const known = nothing();
  const surf = reviveFaceSurfaces(r.surfaces);
  /** 짓고 있는 묶음과, 보는 쪽마다 앞 쪽의 답을 이어 쓰는 셈(585차). 부품마다의 답은 자리가 그대로인 동안만 맞으므로 묶음이 바뀌면 놓아준다 */
  let [track, eyes] = [NaN, new Map<ViewFrame, Project>()];
  const look = ({ group, home, fresh, rows }: Sheet, frame: ViewFrame, tell: (done: number, total: number) => void): Gathered => {
    if (group !== track) [track, eyes] = [group, new Map()];
    let view = eyes.get(frame);
    if (!view) eyes.set(frame, (view = projector(frame, r.names, r.mm, shapes, true)));
    const all = [...home.map((id) => ({ id, by: [0, 0, 0] as V3 })), ...fresh.flatMap(({ ids, by }) => ids.map((id) => ({ id, by })))];
    const by = all.map((x) => x.by);
    const nth = new Map(all.map(({ id }, i) => [id, i]));
    const still = [...all.keys()].filter((i) => !by[i]!.some((v) => v));
    const seats = [still, ...fresh.flatMap((x) => (x.by.some((v) => v) ? [x.ids.map((id) => nth.get(id)!)] : []))];
    const job: Job = {
      ...bare,
      how: 'view',
      frame,
      parts: all.map(({ id, by: d }) => {
        const p = r.parts[id]!;
        return d.some((v) => v) ? { ...p, mesh: { ...p.mesh, matrix: lifted(p.mesh.matrix, d) } } : p;
      }),
      items: { list: rows.map((x) => ({ ...x, places: x.places.map((l) => l.map((id) => nth.get(id)!)) })) },
      apart: { by, seats },
    };
    /** 따라간 선에서 보이는 토막들. 하나도 보이지 않는 것은 두 귀에서 */
    const lines = (list: Parameters<typeof trailsOf>[0], open: Front['open']): [P2, P2][] => {
      if (seats.length < 2) return [];
      const got = seats.map((): [P2, P2][] => []);
      for (const t of trailsOf(list, { by, seats }, r.names, known)) got[t.seat]!.push(...open(t.from, t.to));
      return got.flatMap((l, i) => {
        // 이미 놓인 것 쪽에서 그은 선(그것이 끼울 것보다 작을 때)도 이은 것이다
        if (!i || l.length || (seats.length === 2 && got[0]!.length)) return l;
        const d = by[seats[i]![0]!]!;
        const [x, y] = [dot(d, frame.X), dot(d, frame.Y)];
        const side = frame.X.map((v, k) => v * -y + frame.Y[k]! * x) as V3;
        return [1, -1].flatMap((way) => {
          const p = corner(seats[i]!.map((k) => all[k]!.id), side.map((v) => v * way) as V3, d);
          return open(p, p.map((v, k) => v + d[k]!));
        });
      });
    };
    return gather(job, tell, { view, surf, still: (i) => i < home.length, trails: (list, open) => lines(list, open) })!;
  };
  /** 부품의 꼭짓점을 제자리의 세계 좌표로 */
  function placed(id: number): (P: ArrayLike<number>, i: number) => V3 {
    const { matrix, origin } = r.parts[id]!.mesh;
    const M = matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const o = origin ?? [0, 0, 0];
    const at = (k: number, a: number, b: number, c: number): number => M[k]! * a + M[k + 4]! * b + M[k + 8]! * c + M[k + 12]!;
    return (P, i) => {
      const [a, b, c] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
      return [at(0, a, b, c), at(1, a, b, c), at(2, a, b, c)];
    };
  }
  /** 부품들에서 side 쪽으로 가장 바깥의 꼭짓점(같으면 way의 반대쪽 끝 — 제자리에 먼저 닿는 데) */
  function corner(ids: readonly number[], side: V3, way: V3): V3 {
    let [best, far, back]: [V3, number, number] = [[0, 0, 0], -Infinity, Infinity];
    const near = 1e-6 * Math.hypot(...side) * Math.hypot(...way);
    for (const id of ids) {
      const { positions: P } = r.parts[id]!.mesh;
      const go = placed(id);
      for (let i = 0; i < P.length; i += 3) {
        const p = go(P, i);
        const [s, w] = [dot(p, side), dot(p, way)];
        if (s < far - near || (s < far + near && w >= back)) continue;
        [best, far, back] = [p, Math.max(s, far), w];
      }
    }
    return best;
  }
  /** 떨어뜨린 것이 그림에서도 떨어져 보이는 틀인지 */
  const plain = ({ fresh }: Sheet, f: ViewFrame): boolean => fresh.every(({ by }) => Math.abs(dot(by, f.n)) <= FLAT * Math.hypot(...by));
  /** 끼울 것이 그 틀에서 드러나 보이는 몫: 저마다 제 몸이 차지하는 칸 가운데 맨 앞에 보이는 칸. 같은 부품이 여럿이면 가장 잘 보이는 것으로, 가지 가운데서는 가장 안 보이는 것으로 */
  const bared = ({ home, fresh, rows }: Sheet, f: ViewFrame): number => {
    const all = [{ ids: home, by: [0, 0, 0] as V3 }, ...fresh];
    const byOf = new Map(all.flatMap(({ ids, by }) => ids.map((id) => [id, by])));
    const marks = rows.flatMap(({ places }, row) => {
      const list = places.filter((l) => l.some((id) => byOf.get(id)!.some((v) => v)));
      return list.filter((_, i) => i % Math.ceil(list.length / PLACES) === 0).map((l) => {
        const by = byOf.get(l[0]!)!;
        const [dx, dy] = [dot(by, f.X), dot(by, f.Y)];
        const b = l.map((id) => boxOf(id, f)).reduce((m, q) => [Math.min(m[0]!, q[0]!), Math.min(m[1]!, q[1]!), Math.max(m[2]!, q[2]!), Math.max(m[3]!, q[3]!)]);
        return { row, ids: new Set(l), box: [b[0]! + dx, b[1]! + dy, b[2]! + dx, b[3]! + dy], own: new Float64Array(CELLS * CELLS).fill(-Infinity), front: new Float64Array(CELLS * CELLS).fill(-Infinity) };
      });
    });
    for (const [id, by] of byOf) {
      const [dx, dy] = [dot(by, f.X), dot(by, f.Y)];
      const b = boxOf(id, f);
      const near = marks.filter(({ box }) => b[0]! + dx < box[2]! && b[2]! + dx > box[0]! && b[1]! + dy < box[3]! && b[3]! + dy > box[1]!);
      if (!near.length) continue;
      const { positions: P, indices: I } = r.parts[id]!.mesh;
      const go = placed(id);
      const V = new Float64Array(P.length);
      for (let i = 0; i < P.length; i += 3) {
        const p = go(P, i);
        V[i] = dot(p, f.X) + dx;
        V[i + 1] = dot(p, f.Y) + dy;
        V[i + 2] = dot(p, f.n) + dot(by, f.n);
      }
      const n = I ? I.length : P.length / 3;
      for (let t = 0; t + 2 < n; t += 3) {
        const [a, c, d] = [0, 1, 2].map((k) => (I ? I[t + k]! : t + k) * 3) as V3;
        const [x0, y0, x1, y1, x2, y2] = [V[a]!, V[a + 1]!, V[c]!, V[c + 1]!, V[d]!, V[d + 1]!];
        const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
        if (!area) continue;
        for (const { ids, box, own, front } of near) {
          const [w, h] = [(box[2]! - box[0]!) / CELLS, (box[3]! - box[1]!) / CELLS];
          const to = ids.has(id) ? own : front;
          const span = (lo: number, hi: number, from: number, step: number): [number, number] => [Math.max(0, Math.ceil((lo - from) / step - 0.5)), Math.min(CELLS - 1, Math.floor((hi - from) / step - 0.5))];
          const [i0, i1] = span(Math.min(x0, x1, x2), Math.max(x0, x1, x2), box[0]!, w);
          const [j0, j1] = span(Math.min(y0, y1, y2), Math.max(y0, y1, y2), box[1]!, h);
          for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
              const [x, y] = [box[0]! + (i + 0.5) * w, box[1]! + (j + 0.5) * h];
              const [p, q] = [((x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)) / area, ((x2 - x) * (y0 - y) - (y2 - y) * (x0 - x)) / area];
              if (p < 0 || q < 0 || p + q > 1) continue;
              const z = V[a + 2]! * p + V[c + 2]! * q + V[d + 2]! * (1 - p - q);
              if (z > to[j * CELLS + i]!) to[j * CELLS + i] = z;
            }
        }
      }
    }
    const best = new Map<number, number>();
    for (const { row, own, front } of marks) {
      const mine = own.reduce((k, z) => k + +(z > -Infinity), 0);
      best.set(row, Math.max(best.get(row) ?? 0, mine ? own.reduce((k, z, i) => k + +(z > -Infinity && z >= front[i]!), 0) / mine : 0));
    }
    return [...best.values()].reduce((m, v) => Math.min(m, v), 1);
  };
  /** 그 단계를 볼 틀 */
  const facing = (x: Sheet): ViewFrame => {
    const from = (f: ViewFrame): number => +x.fresh.every(({ by }) => dot(by, f.n) > -1e-9);
    const others = TURNED.filter((f) => dot(f.n, r.frame.n) < 0.99).sort((a, b) => from(b) - from(a) || dot(b.n, r.frame.n) - dot(a.n, r.frame.n));
    let [best, most] = [r.frame, -1];
    for (const f of [r.frame, ...others]) {
      if (!plain(x, f)) continue;
      const v = bared(x, f);
      if (v > most + 1e-9) [best, most] = [f, v];
      if (v >= ENOUGH) break;
    }
    return best;
  };

  const tracks = new Map<number, Sheet[]>();
  for (const x of sheets) tracks.set(x.group, [...(tracks.get(x.group) ?? []), x]);
  const main = seat(tracks.get(-1) ?? sheets, r.frame, ask);
  const { paper } = main;
  const same = { paper: paper.key, scale: ask.scale };
  const places = new Map([...tracks].map(([g, l]) => [g, g < 0 ? main : seat(l, r.frame, same)]));
  const area = areaOf(paper);
  const pages: Page[] = [];
  const weigh = sheets.map((x) => x.home.length + x.fresh.reduce((n, { ids }) => n + ids.length, 0) + 1);
  const total = weigh.reduce((n, v) => n + v, r.parts.length + 1);
  let past = 0;
  const step = (w: number) => (done: number, of: number): void => progress(past + (w * done) / of, total);
  let [turns, unseen] = [0, 0];
  sheets.forEach((x, i) => {
    const f = facing(x);
    const g = look(x, f, step(weigh[i]!));
    const turned = f !== r.frame;
    turns += +turned;
    unseen += +g.spots!.some((s) => !s);
    const { k, mid, at } = turned ? seat([x], f, same) : places.get(x.group)!;
    const d = arrange(g, 1 / k);
    const { loops, whole } = finish(d);
    const head = headOf(x, paper, (n) => !!g.spots![n], turned);
    // 묶음의 자리 그대로. 번호가 비워 둔 둘레를 넘으면 그만큼만 밀고, 그래도 넘치면 이 쪽만 줄인다
    const room: P2 = [area.w, area.h - head.high];
    const less = Math.min(1, room[0] / (whole[0] * k), room[1] / (whole[1] * k));
    const from = ([0, 1] as const).map((c) => {
      const [start, size] = [[area.x, area.y][c]!, whole[c] * k * less];
      return Math.min(Math.max(at[c] + (d.lo[c] - mid[c]) * k, start), start + room[c] - size);
    }) as P2;
    const page = blank(paper, { how: 'view', units: r.units, ...(x.fresh.some(({ by }) => by.some((v) => v)) ? { apart: g.r.apart! } : { order: r.order! }) }, ask, k * less * r.mm, null, pen);
    drawing(page, d, loops, (p) => [from[0] + p[0] * k * less, from[1] + p[1] * k * less], k * less, type);
    head.draw(page);
    pages.push(page);
    for (const t of head.over ? tablePages(head.over, area.w, (p, s, q, unit) => addParts(p as PartsPlan, s, q, unit)) : []) {
      const more = blank(paper, { how: 'view', units: r.units }, ask, k * less * r.mm, null, pen);
      write(more, type, fill(say.page, x.no, last), [area.x, area.y + area.h - BIG], BIG);
      table(more, t.sheet, area.x, area.y + area.h - TITLE, t.k);
      pages.push(more);
    }
    past += weigh[i]!;
  });
  const { pages: whole, ...done } = projectionPages({ ...bare, how: 'view', order: r.order! }, { ...ask, ...same }, pen, step(r.parts.length + 1), true);
  pages.push(...(whole ?? []));
  const { length } = pages;
  pages.forEach((p, i) => numbered(p, paper, `${i + 1}/${length}`));
  const many = (group: number): number => groups[group]?.many ?? 1;
  return {
    ...done,
    text: pdfFile(pages, ask.name, pen.fonts),
    sheet: { ...done.sheet!, pages: length },
    order: { steps: last, groups: groups.length, hung: steps.reduce((n, s) => n + many(s.group) * s.hung.reduce((m, l) => m + l.length, 0), 0), alone: steps.reduce((n, s) => n + many(s.group) * s.alone.length, 0), turned: turns, unseen, ...(r.order!.edit ? { hand: { hits: steps.reduce((n, s) => n + s.hits.length, 0), added: added.length } } : {}) },
  };
}

/** 부품표를 왼쪽 위가 원점인 글과 줄로(용지 mm) */
function parts(plan: PartsPlan): Parameters<typeof words>[1] {
  const out = { words: [], lines: [], dots: [] };
  addParts(plan, out, [-between(plan), 0], 1);
  return out;
}
/** 번호의 가장 긴 글자 수 */
const widest = (rows: readonly PartItem[]): number => rows.reduce((m, x) => Math.max(m, String(x.no).length), 1);
/** 옮긴 배치 */
function lifted(matrix: Job['parts'][number]['mesh']['matrix'], d: V3): NonNullable<typeof matrix> {
  const m = Array.from(matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  for (const k of [0, 1, 2]) m[12 + k]! += d[k]!;
  return m as unknown as NonNullable<typeof matrix>;
}
/** 말을 너비(mm)에 맞춰 줄로 */
function folded(text: string, room: number): string[] {
  const out: string[] = [];
  let row = '';
  for (const w of text.split(' ')) {
    const more = row ? `${row} ${w}` : w;
    if (row && textWide(more) * PLAIN > room) {
      out.push(row);
      row = w;
    } else row = more;
  }
  return [...out, row];
}
