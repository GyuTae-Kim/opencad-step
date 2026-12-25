/**
 * 투영도의 부품 번호와 부품표(579차 — 순수, DOM 없음. 투영도 워커 조각): 부품 종류마다 동그라미 번호 하나를 그림의 바깥에 줄지어 놓고, 그 부품이 보이는 점(partspot.ts)까지 지시선을 긋는다.
 * 표에는 번호 · 이름 · 개수를 적는다. 번호와 줄은 부품표 CSV(bom.ts)의 것이다.
 *
 * - 번호는 종류마다 하나, 그림 하나에만. 지시선은 부품의 면 안에서 끝나고 그 끝은 채운 점이다. 번호를 가로나 세로로 줄지어 놓고 글자 높이를 도면 하나에서 같게 하는 것은 ISO 6433:2012를 풀어 쓴 글의 검색 요지에서 본 것이고
 *   (본문은 읽지 못했다), 줄의 자리 · 동그라미와 점의 크기는 스스로 정한 것이다
 * - 줄은 전체 치수가 없는 두 쪽 가운데 하나에, 다 들지 않으면 둘에 놓는다. 자리가 모자라면 한 쪽에 두 줄까지 어긋나게, 그래도 모자라면 도면의 번호를 모두 작게 한다
 * - 어느 번호를 어느 자리에 둘지는 먼저 지시선의 길이만 보고, 둘의 자리를 바꿔 짧아지지 않을 때까지 바꾼다. 엇갈린 둘은 자리를 바꾸면 늘 짧아지므로 여기서 엇갈림이 없어진다. 그다음 값(길이 · 기울기)을 모두 더한 것이 줄게 옮긴다.
 *   지시선끼리 엇갈리거나, 다른 동그라미 · 다른 점을 스치거나, 치수선 · 자르는 선의 표시 · 글을 지나는 것은 아주 비싸서 다른 자리가 하나라도 있으면 쓰이지 않는다
 * - 이름은 파일의 글이라 우리말일 수 있다. 화면 쪽(partnames.ts)이 줄을 나누고 너비를 재어 준다
 * - 그래도 헷갈리는 것이 남으면 글자를 한 단씩 두 번까지 줄여 다시 놓고, 가장 덜 헷갈리는 것을 쓴다(동그라미가 작으면 자리가 많아진다)
 *
 * 일의 양: 그림마다 번호 × 자리 × 점을 한 번 재고, 번호 × (번호 + 자리)를 많아야 60번, 번호 × 볼 자리(많아야 40) × 번호를 많아야 12번 돈다
 */
import { crosses, enters, type Grid, type Sheet, toward, type Words } from './holesheet';
import type { P2 } from './outline';
import type { Spot } from './partspot';
import { ENGLISH, type Label, labelOf, type StepWords } from './stepwords';

/** 표의 한 줄에 적을 부품: 이름은 나눈 줄들(wide는 글자 높이의 배수, face면 도면의 기본 글꼴에 없는 글자가 들었다)과, 놓인 자리마다의 부품(요청의 차례) */
export interface PartItem {
  /** 부품표의 번호. 조립 차례의 쪽에서는 묶음의 글자일 수 있다(584차 — steppdf.ts) */
  no: number | string;
  name: { text: string; wide: number; face?: true }[];
  places: number[][];
}
export const PARTS = 'PARTS_LIST';

/** 용지 mm: 글자 높이, 줄 높이, 칸의 여백, 그림과 표 사이(holesheet.ts와 같다) */
const TEXT = 2.5;
const ROW = 5;
const PAD = 1.5;
const AWAY = 12;
/** 표의 제목 · 안 보인다는 말 · 칸의 이름(조립 차례 PDF에서는 화면 언어로 — 585차) */
const labelsOf = (say: StepWords, title: keyof StepWords): Record<'title' | 'unseen', Label> & { heads: Label[] } => ({ title: labelOf(say[title]), unseen: labelOf(say.unseen), heads: [say.no, say.name, say.qty].map(labelOf) });

type Row = { no: string; name: PartItem['name']; many: string };
export interface PartsPlan extends Grid {
  columns: Row[][];
  /** 머리의 줄 수(그림에 보이지 않는 부품이 있으면 그 말이 한 줄 더 있다) */
  head: number;
  labels: ReturnType<typeof labelsOf>;
}
/** 표에 적을 글과 단. seen은 번호를 놓았는지, tall은 용지의 높이(mm), title은 제목으로 쓸 말 */
export function planParts(items: readonly PartItem[], seen: (i: number) => boolean, tall: number, say = ENGLISH, title: 'list' | 'parts' = 'list'): PartsPlan {
  const labels = labelsOf(say, title);
  const rows = items.map((x, i): Row => ({ no: `${x.no}${seen(i) ? '' : '*'}`, name: x.name, many: String(x.places.length) }));
  const head = rows.some((r) => r.no.endsWith('*')) ? 3 : 2;
  const long = rows.reduce((n, r) => Math.max(n, r.name.length), 1);
  const most = Math.max(long, Math.floor((tall * 0.95) / ROW) - head);
  const columns: Row[][] = [[]];
  let left = most;
  for (const r of rows) {
    if (left < r.name.length) {
      columns.push([]);
      left = most;
    }
    columns[columns.length - 1]!.push(r);
    left -= r.name.length;
  }
  const wide = [(r: Row) => r.no.length, (r: Row) => r.name.reduce((n, l) => Math.max(n, l.wide), 0), (r: Row) => r.many.length].map((of, k) => rows.reduce((n, r) => Math.max(n, of(r)), labels.heads[k]!.wide) * TEXT + 2 * PAD);
  const one = wide.reduce((n, v) => n + v, 0);
  const deep = columns.reduce((n, l) => Math.max(n, l.reduce((m, r) => m + r.name.length, 0)), 0);
  return { wide, columns, head, labels, size: [Math.max((head > 2 ? labels.unseen : labels.title).wide * TEXT, columns.length * one + (columns.length - 1) * ROW), (head + deep) * ROW], least: ((head + long + 1e-9) * ROW) / 0.95 };
}
/** 이미 놓은 것들의 오른쪽 위(hi)에 표를 더한다 */
export function addParts({ wide, columns, head, labels }: PartsPlan, out: Sheet, hi: P2, paper: number): void {
  const [x, y] = [hi[0] + AWAY * paper, hi[1]];
  const at = (u: number, v: number): P2 => [x + u * paper, y - v * paper];
  const write = (u: number, v: number, text: string, more: Partial<Words> = {}): void => {
    out.words.push({ at: at(u, v * ROW + (ROW + TEXT) / 2), h: TEXT * paper, text, ...more });
  };
  const line = (u0: number, v0: number, u1: number, v1: number): void => {
    out.lines.push([at(u0, v0 * ROW), at(u1, v1 * ROW)]);
  };
  const put = (u: number, v: number, { text, wide: w, face }: Label): void => write(u, v, text, face ? { wide: w, face } : {});
  put(0, 0, labels.title);
  if (head > 2) put(0, 1, labels.unseen);
  const one = wide.reduce((n, v) => n + v, 0);
  const edge = [0, wide[0]!, wide[0]! + wide[1]!, one];
  columns.forEach((list, i) => {
    const u = i * (one + ROW);
    labels.heads.forEach((h, k) => put(u + edge[k]! + PAD, head - 1, h));
    line(u, head - 1, u + one, head - 1);
    line(u, head, u + one, head);
    let v = head;
    for (const r of list) {
      write(u + PAD, v, r.no);
      r.name.forEach(({ text, wide: w, face }, k) => write(u + edge[1]! + PAD, v + k, text, face ? { wide: w, face } : {}));
      write(u + edge[2]! + PAD, v, r.many);
      v += r.name.length;
      line(u, v, u + one, v);
    }
    for (const e of edge) line(u + e, head - 1, u + e, v);
  });
}

// ── 번호 ──
/** 번호의 글자 높이(용지 mm — 앞의 것부터. 뒤의 것은 종이에서는 잘지만 CAD에서 확대하면 읽힌다) */
const HEIGHTS = [3.5, 2.5, 1.8, 1.25, 0.9, 0.6, 0.4, 0.25];
/** 용지 mm: 그림과 그 둘레의 것에서 동그라미까지, 지시선 끝의 점의 반지름 */
const OFF = 5;
const DOT = 0.5;
/** 동그라미 가운데끼리의 거리: 작은 번호는 틈도 작게. 두 줄이면 바깥 줄의 지시선이 안쪽 줄의 동그라미 사이로 지나갈 만큼 */
const pitchOf = (h: number, d: number, rows: number): number => (rows > 1 ? 1.6 * d : d + Math.min(1.5, 0.6 * h));
/** 지시선과 남의 동그라미 사이 */
const clearOf = (h: number): number => Math.min(0.6, 0.3 * h);
/** 한 쪽에만 놓는 것은 그림이 그쪽으로 이보다(용지 mm) 깊지 않을 때만: 깊으면 지시선이 그림을 길게 가로지른다 */
const DEEP = 100;
/** 한 쪽에 놓을 줄의 수와, 자리가 막혔을 때 더 놓아 볼 줄의 수 */
const ROWS = 2;
const MORE = 4;
/** 값: 길이 10 mm가 1. 둘째 줄, 치수가 있는 쪽, 가로나 세로로 꼭 나란한 지시선(그림의 선과 겹치기 쉽다), 보조선이나 자르는 선의 가는 토막을 지나면, 아래는 다른 자리가 하나라도 있으면 쓰이지 않게 큰 것 */
const [BACK, BEHIND, FLAT, THIN, BAR, CROSS, TOUCH] = [0.7, 3, 0.6, 1.5, 30, 40, 60];
/** 번호마다 볼 자리의 수(번호가 많을수록 적게)와 되풀이 */
const LOOK = (n: number): number => (n <= 60 ? 40 : n <= 200 ? 24 : 14);
const TURNS = 12;
/** 자리를 내준 번호가 갈 빈 자리를 몇 개까지 볼지 */
const NEXT = 12;
const SWAPS = 60;

/** 0 왼쪽 · 1 아래 · 2 오른쪽 · 3 위(상자의 칸과 같은 차례) */
type Side = 0 | 1 | 2 | 3;
/** 그림 하나에 놓을 번호의 수와 그림의 크기(용지 mm), 번호를 놓을 두 쪽(앞의 것부터) */
export interface Need {
  n: number;
  size: P2;
  sides: readonly [Side, Side];
}
/** 도면 하나의 번호 크기와, 그림마다 줄을 놓을 쪽 · 그 줄의 수 · 비워 둘 둘레(왼쪽 · 아래 · 오른쪽 · 위, 용지 mm) */
export interface Call {
  h: number;
  /** 동그라미의 지름 */
  d: number;
  sides: (readonly Side[])[];
  rows: number[];
  pads: number[][];
}
/** below를 주면 그보다 작은 글자로 */
export function callOf(needs: readonly Need[], digits: number, below = Infinity): Call | null {
  let got: Call | null = null;
  for (const h of HEIGHTS) {
    if (h >= below) continue;
    const d = Math.hypot(Math.max(2, digits) * h, h) + 0.8 * h;
    /** 한 줄에 드는 수: 그림의 양쪽 귀에서 하나씩 더 나간다 */
    const held = (size: P2, s: Side, n: number): number => Math.floor(size[s & 1 ? 0 : 1] / pitchOf(h, d, n)) + 2;
    // 막힌 자리가 있을 수 있어 넉넉히
    const want = needs.map((x) => (x.n ? x.n * 1.25 + 1 : 0));
    const sides = needs.map(({ size, sides: l }, i): readonly Side[] => (want[i]! <= held(size, l[0], 1) && size[l[0] & 1 ? 1 : 0] <= DEEP ? l.slice(0, 1) : l));
    const rows = needs.map(({ size }, i) => {
      const all = (n: number): number => sides[i]!.reduce<number>((m, s) => m + held(size, s, n), 0);
      return want[i]! <= all(1) ? Math.sign(want[i]!) : Math.max(2, Math.ceil(want[i]! / all(2)));
    });
    got = { h, d, sides, rows, pads: sides.map((l, i) => [0, 1, 2, 3].map((s) => (rows[i] && l.includes(s as Side) ? OFF + rows[i]! * (d + 1.5) : 0))) };
    if (rows.every((r) => r <= ROWS)) break;
  }
  return got;
}

/** 번호를 놓을 그림 하나(도면 좌표): 그림의 상자, 치수 · 표시까지 두른 상자, 가리킬 점들 */
export interface Deck {
  box: readonly number[];
  ring: readonly number[];
  sides: readonly Side[];
  rows: number;
  list: { no: PartItem['no']; at: Spot['at'] }[];
}
/** 피할 것(도면 좌표): 가로지르지 않을 선(치수선 · 자르는 선의 표시), 되도록 가로지르지 않을 선(치수 보조선 — 가장 먼 점에서 나와 그림 위를 지나기도 한다 · 자르는 선), 글의 상자 */
export interface Around {
  bars: readonly (readonly [P2, P2])[];
  thin: readonly (readonly [P2, P2])[];
  words: readonly (readonly number[])[];
}
/** 놓은 번호들: 동그라미(dots) · 지시선 · 번호의 글과, 지시선 끝의 채운 점(pins) */
export interface Balloons extends Sheet {
  pins: { c: P2; r: number }[];
  /** 끝내 다른 지시선 · 동그라미 · 점 · 치수선 · 글을 지나는 번호의 수 */
  tangled: number;
}
interface Seat {
  c: P2;
  out: P2;
  fee: number;
}
/** 놓은 자리 하나: 몇째 자리, 가리키는 점, 동그라미에 닿는 끝 */
interface Put {
  s: number;
  p: P2;
  e: P2;
  clear: number;
  cost: number;
  /** 그 가운데 치수선 · 글 · 다른 그림을 지나는 값 */
  block: number;
}

export function placeParts(decks: readonly (Deck | null)[], { bars, thin, words }: Around, { h, d }: Pick<Call, 'h' | 'd'>, paper: number): Balloons {
  const [ox, oy] = decks.find((x) => x)!.box as [number, number];
  const go = (q: readonly number[]): P2 => [(q[0]! - ox) / paper, (q[1]! - oy) / paper];
  const back = (q: P2): P2 => [q[0] * paper + ox, q[1] * paper + oy];
  const shrink = (b: readonly number[]): number[] => [...go(b), ...go(b.slice(2))];
  const [walls, lanes] = [bars, thin].map((l) => l.map(([a, b]): [P2, P2] => [go(a), go(b)])) as [[P2, P2][], [P2, P2][]];
  const texts = words.map(shrink);
  const rings = decks.map((x) => x && shrink(x.ring));
  const cores = decks.map((x) => x && shrink(x.box));
  const out: Balloons = { words: [], lines: [], dots: [], pins: [], tangled: 0 };
  const r = d / 2;
  const spare = clearOf(h);
  const apart = (a: readonly number[], b: readonly number[], gap: number): boolean => a[0]! > b[2]! + gap || a[2]! < b[0]! - gap || a[1]! > b[3]! + gap || a[3]! < b[1]! - gap;

  decks.forEach((deck, view) => {
    if (!deck?.list.length) return;
    const [core, ring] = [cores[view]!, rings[view]!];
    const others = (l: readonly (number[] | null)[]): number[][] => l.flatMap((b, i) => (b && i !== view ? [b] : []));
    const [near, inner] = [others(rings), others(cores)];
    // ── 자리 ──
    const seats: Seat[] = [];
    const pitch = pitchOf(h, d, deck.rows);
    const row = (side: Side, level: number, fee: number): void => {
      const k = side & 1 ? 0 : 1;
      const way = side < 2 ? -1 : 1;
      const [lo, hi] = [core[k]!, core[k + 2]!];
      const base = ring[side]! + way * (OFF + r + level * (d + 1.5));
      const from = (lo + hi) / 2 + (level % 2 ? pitch / 2 : 0);
      const most = Math.ceil((hi - lo) / 2 / pitch) + 1 + (level % 2);
      for (let i = -most; i <= most; i++) {
        const t = from + i * pitch;
        if (t < lo - pitch || t > hi + pitch) continue;
        const c: P2 = k ? [base, t] : [t, base];
        const box = [c[0] - r, c[1] - r, c[0] + r, c[1] + r];
        if (![...texts, ...near].every((b) => apart(box, b, spare)) || [...walls, ...lanes].some(([a, b]) => enters(a, b, box)) || seats.some((s) => Math.hypot(s.c[0] - c[0], s.c[1] - c[1]) < d + spare)) continue;
        seats.push({ c, out: k ? [way, 0] : [0, way], fee: fee + BACK * level });
      }
    };
    const all = deck.list.length;
    const most = all + Math.max(3, Math.ceil(all * 0.3));
    for (let level = 0; level < deck.rows + MORE && (level < deck.rows || seats.length < most); level++) for (const s of deck.sides) row(s, level, 0);
    const rest = ([0, 1, 2, 3] as const).filter((s) => !deck.sides.includes(s));
    // 막힌 자리가 많으면 치수가 있는 쪽에도, 그래도 모자라면 끝없이 바깥으로
    for (let level = 0; seats.length < (level < ROWS ? most : all); level++) for (const s of level < ROWS ? rest : ([0, 1, 2, 3] as const)) row(s, level < ROWS ? level : level + MORE + deck.rows, BEHIND);

    // ── 번호와 자리의 값 ──
    const spots = deck.list.map((x) => x.at.map(({ p, clear }) => ({ p: go(p), clear: clear / paper })));
    const plainCost = (p: P2, clear: number, { c, out: o, fee }: Seat): number => {
      const [x, y] = [c[0] - p[0], c[1] - p[1]];
      const l = Math.hypot(x, y) || 1;
      return l / 10 + fee + 1.2 * (1 - (x * o[0] + y * o[1]) / l) + (Math.min(Math.abs(x), Math.abs(y)) < 0.03 * l ? FLAT : 0) + 0.5 * Math.max(0, 1 - clear / 2);
    };
    /** 번호 i를 자리 s에 두는 가장 싼 길: 점들 가운데 값이 싼 셋을 막는 것까지 재어 */
    const put = (i: number, s: number): Put => {
      const seat = seats[s]!;
      const tries = spots[i]!.map(({ p, clear }) => ({ p, clear, cost: plainCost(p, clear, seat) })).sort((a, b) => a.cost - b.cost);
      let best: Put | null = null;
      for (const [k, t] of tries.entries()) {
        if (best && (t.cost >= best.cost || (k >= 3 && best.cost < BAR))) break;
        const l = Math.hypot(seat.c[0] - t.p[0], seat.c[1] - t.p[1]) || 1;
        const e: P2 = [seat.c[0] - ((seat.c[0] - t.p[0]) * r) / l, seat.c[1] - ((seat.c[1] - t.p[1]) * r) / l];
        const block =
          BAR * (walls.reduce((n, [a, b]) => n + (crosses(t.p, e, a, b) ? 1 : 0), 0) + texts.reduce((n, b) => n + (enters(t.p, e, [b[0]! - 0.5, b[1]! - 0.5, b[2]! + 0.5, b[3]! + 0.5]) ? 1 : 0), 0)) +
          TOUCH * inner.reduce((n, b) => n + (enters(t.p, e, b) ? 1 : 0), 0);
        const cost =
          t.cost +
          block +
          THIN * lanes.reduce((n, [a, b]) => n + (crosses(t.p, e, a, b) ? 1 : 0), 0);
        if (!best || cost < best.cost) best = { s, p: t.p, e, clear: t.clear, cost, block };
      }
      return best!;
    };
    const known = new Map<number, Put>();
    const cached = (i: number, s: number): Put => {
      const key = i * seats.length + s;
      let x = known.get(key);
      if (!x) known.set(key, (x = put(i, s)));
      return x;
    };
    // ── 길이만 본 짝짓기 ──
    const far = spots.map((list) => Float64Array.from(seats, ({ c, fee }) => 10 * fee + list.reduce((m, { p }) => Math.min(m, Math.hypot(c[0] - p[0], c[1] - p[1])), Infinity)));
    const at = new Int32Array(all).fill(-1);
    const held = new Int32Array(seats.length).fill(-1);
    const order = far.map((l, i) => ({ i, d: l.reduce((m, v) => Math.min(m, v), Infinity) })).sort((a, b) => a.d - b.d || a.i - b.i).map((x) => x.i);
    for (const i of order) {
      let s = -1;
      far[i]!.forEach((v, k) => {
        if (held[k]! < 0 && (s < 0 || v < far[i]![s]!)) s = k;
      });
      [at[i], held[s]] = [s, i];
    }
    for (let turn = 0, better = true; better && turn < SWAPS; turn++) {
      better = false;
      for (const i of order)
        for (let s = 0; s < seats.length; s++) {
          const [was, j] = [at[i]!, held[s]!];
          if (j === i) continue;
          if (far[i]![s]! + (j < 0 ? 0 : far[j]![was]!) >= far[i]![was]! + (j < 0 ? 0 : far[j]![s]!) - 1e-9) continue;
          [at[i], held[s], held[was]] = [s, i, j];
          if (j >= 0) at[j] = was;
          better = true;
        }
    }
    /** 번호마다 옮겨 볼 자리들 */
    const options = spots.map((list, i) =>
      seats
        .map((s, k) => ({ k, cost: list.reduce((m, { p, clear }) => Math.min(m, plainCost(p, clear, s)), Infinity) }))
        .sort((a, b) => a.cost - b.cost)
        .slice(0, LOOK(all))
        .map(({ k }) => cached(i, k))
        .sort((a, b) => a.cost - b.cost),
    );
    /** 둘이 서로 헷갈리는 값: 엇갈림, 상대의 동그라미나 점을 스침 */
    const clash = (a: Put, b: Put): number => {
      if (Math.max(a.p[0], a.e[0]) + d < Math.min(b.p[0], b.e[0]) || Math.max(b.p[0], b.e[0]) + d < Math.min(a.p[0], a.e[0]) || Math.max(a.p[1], a.e[1]) + d < Math.min(b.p[1], b.e[1]) || Math.max(b.p[1], b.e[1]) + d < Math.min(a.p[1], a.e[1])) return 0;
      const [ca, cb] = [seats[a.s]!.c, seats[b.s]!.c];
      return (crosses(a.p, a.e, b.p, b.e) ? CROSS : 0) + (toward(cb, a.p, a.e) < r + spare ? TOUCH : 0) + (toward(ca, b.p, b.e) < r + spare ? TOUCH : 0) + (toward(b.p, a.p, a.e) < 2.4 * DOT ? TOUCH : 0) + (toward(a.p, b.p, b.e) < 2.4 * DOT ? TOUCH : 0);
    };
    // ── 모두 더한 값이 줄 때까지 옮기거나 둘을 바꾼다 ──
    const now = Array.from(at, (s, i) => cached(i, s));
    /** x를 놓았을 때 i · j가 아닌 것들과의 값(정수). most를 넘으면 거기서 그친다: 값은 늘기만 하므로 더 세어도 쓰이지 않는다(585차) */
    const among = (x: Put, i: number, j: number, most = Infinity): number => {
      let n = 0;
      for (let k = 0; k < all && n <= most; k++) if (k !== i && k !== j) n += clash(x, now[k]!);
      return n;
    };
    /** 지금 자리에서 번호마다 다른 모두와의 값(하나라도 옮기면 다시 센다) */
    const sums = new Float64Array(all).fill(NaN);
    const sumOf = (i: number): number => (Number.isNaN(sums[i]!) ? (sums[i] = among(now[i]!, i, -1)) : sums[i]!);
    /** i를 옮겨 모두 더한 값을 줄인다. 자리의 임자와 맞바꾸거나, deep이면 임자를 다른 빈 자리로 보낸다 */
    const improve = (i: number, deep: boolean): boolean => {
      const was = now[i]!;
      let [least, move] = [-1e-9, null as null | [Put, number, Put | null]];
      const alone = was.cost + sumOf(i);
      for (const x of options[i]!) {
        const j = held[x.s]!;
        if (x === was || j === i || x.cost - alone >= least) continue;
        if (j < 0) {
          const gain = x.cost + among(x, i, -1, least + alone - x.cost + 1) - alone;
          if (gain < least) [least, move] = [gain, [x, -1, null]];
          continue;
        }
        const old = now[j]!;
        const own = clash(was, old);
        const before = was.cost + old.cost + (sumOf(i) - own) + (sumOf(j) - own) + own;
        for (const y of [cached(j, was.s), ...(deep ? options[j]!.filter((q) => held[q.s]! < 0).slice(0, NEXT) : [])]) {
          if (x.cost + y.cost - before >= least) continue;
          const most = least + before - x.cost - y.cost + 1;
          const n = among(x, i, j, most);
          if (n > most) continue;
          const gain = x.cost + y.cost + n + among(y, i, j, most - n) + clash(x, y) - before;
          if (gain < least) [least, move] = [gain, [x, j, y]];
        }
      }
      if (!move) return false;
      const [x, j, y] = move;
      held[was.s] = -1;
      [now[i], held[x.s]] = [x, i];
      if (y) [now[j], held[y.s]] = [y, j];
      sums.fill(NaN);
      return true;
    };
    /** 다른 지시선 · 동그라미 · 점이나 치수선 · 글을 지나는 것 */
    const tangled = (): number[] => order.filter((i) => now[i]!.block + sumOf(i) > 0);
    for (let turn = 0; turn < TURNS; turn++) {
      if (order.filter((i) => improve(i, false)).length) continue;
      // 더 나아지지 않는데 아직 헷갈리는 것이 있으면 그것만 더 깊이
      if (!tangled().filter((i) => improve(i, true)).length) break;
    }
    out.tangled += tangled().length;
    now.forEach(({ s, p, e, clear }, i) => {
      out.words.push({ at: back(seats[s]!.c), h: h * paper, text: String(deck.list[i]!.no), mid: true });
      out.dots.push({ c: back(seats[s]!.c), r: r * paper });
      out.lines.push([back(p), back(e)]);
      // 얇은 데를 가리키는 점은 옆 부품에 덜 걸치게 작게
      out.pins.push({ c: back(p), r: Math.min(DOT, Math.max(0.3, clear)) * paper });
      // 다음 그림의 번호는 이것들도 피한다
      const { c } = seats[s]!;
      texts.push([c[0] - r, c[1] - r, c[0] + r, c[1] + r]);
      walls.push([p, e]);
    });
  });
  return out;
}
