/**
 * 깎기 표를 앞 판과 견주기(605차 — 「앞 판과 견주기…」를 누를 때 받는 조각): 앞 판의 파일을 골라(revisefield.ts — 용접 표 · 벤딩 표와 같은 칸이고 읽어 둔 것을 함께 쓴다) 그 부품들을 깎기 표 워커에 물어,
 * 지금의 부품마다 짝인 앞 판의 부품(revise.ts의 종류끼리의 짝)과 깎는 방향과 치수를 견준다. 달라진 것의 글은 millview.ts groupWas · rowWas
 *
 * - 방향과 자리는 부품의 좌표로 본다: 조립에서 옮기거나 돌려 놓은 것은 달라진 것이 아니다. 부품을 다른 축으로 다시 그렸으면(90°씩 스물네 자세) 달라진 것이 가장 적은 자세로 맞춘다(615차)
 * - 관통 구멍은 어느 쪽에서 뚫어도 같다: 표의 방향은 고른 방향 가운데 축이 맞는 첫째일 뿐이라, 축을 다시 잡거나 다른 치수가 늘면 앞뒤가 바뀐다. 거꾸로인 것도 같은 방향으로 보고, 입구의 자리는 두 끝 가운데 어느 것이든 같은 자리로 친다(608차)
 * - 치수는 제자리의 것끼리 먼저 잇고, 다음은 다른 자리의 같은 치수끼리(옮긴 것), 남은 것은 같은 종류의 가까운 자리끼리 하나씩 잇는다. 제 크기나 깊이보다 멀리 떨어진 것은 새로 생긴 것과 없어진 것이다. 자리만 옮긴 것은 말하지 않는다
 * 일의 양: 부품마다 치수 묶음의 수의 곱 × 스물넷, 자리의 수의 곱 × 이어 보는 자세의 수(달라진 것이 있을 때만, 많아야 스물넷 — 더 적게 달라질 수 없는 자세는 이어 보지 않는다)
 */
import { kindRows } from './bom';
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import type { Host } from './findgroup';
import type { FitSide } from './fittable';
import type { MillAnswer } from './mill';
import type { MillResponse } from './millask';
import { millRows, type MillGroup, type MillRow, sameWay } from './milltable';
import { millAsk, type MillMore, type MillRowWas, type MillTable, type MillTurn, type MillWas, mmOf } from './millview';
import { errorText, failReason } from './protocol';
import { type Revision, revisionFor } from './revise';
import { type ReviseHost, reviseField } from './revisefield';
import { warningNodes } from './warnparts';

type V3 = [number, number, number];
type Turn = readonly [V3, V3, V3];
/** 다른 자리에서 이은 같은 치수 하나를 달라진 것 몇 개로 칠지. 반이면 모든 것이 옮겨 간 뒤집은 자세가, 제자리에서 깊어진 포켓과 새로 생긴 같은 포켓이 있는 바른 자세를 이긴다(626차) */
const MOVED = 0.75;
/** 치수의 자리 하나(지금 부품의 좌표) */
interface Place {
  g: MillGroup;
  at: V3;
  used: boolean;
}
const seatKey = (no: number, body: number): string => `${no}/${body}`;
const turned = (m: Turn, v: V3): V3 => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V3;
/** 축을 축으로 보내는 돌림 스물넷(거울은 뺀다). 그대로가 맨 앞 */
const TURNS: readonly Turn[] = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]].flatMap((p, i) =>
  [1, -1].flatMap((a) => [1, -1].map((b): Turn => {
    const s = [a, b, a * b * (i < 3 ? 1 : -1)];
    return p.map((k, r) => [0, 1, 2].map((c) => (c === k ? s[r]! : 0)) as V3) as unknown as Turn;
  })),
);
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const off = (p: V3, q: V3): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** 한 부품의 치수와 방향을 앞 판의 것과. k는 앞 판의 길이를 지금의 단위로, near는 같다고 볼 차이, far는 같은 자리로 볼 거리(지금의 단위), mids는 지금과 앞 판의 부품을 둘러싼 상자의 가운데(저마다 제 단위) */
export function rowTurn(x: MillRow, old: MillRow, { k, near, far, mids }: { k: number; near: number; far: number; mids: [V3, V3] }): MillRowWas {
  const eq = (a = 0, b = 0): boolean => Math.abs(a - b * k) <= near + 1e-6 * Math.abs(a);
  const same = (g: MillGroup, q: MillGroup): boolean => g.what === q.what && eq(g.size, q.size) && eq(g.deep, q.deep) && !g.through === !q.through && !g.flat === !q.flat && (g.near === undefined) === (q.near === undefined) && eq(g.near, q.near) && !g.skew === !q.skew && (g.slant === undefined) === (q.slant === undefined) && (Number.isNaN(g.slant) ? Number.isNaN(q.slant) : Math.abs((g.slant ?? 0) - (q.slant ?? 0)) < 0.05);
  /** 자세마다 돌린 앞 판의 방향들 */
  const spunBy = new Map<Turn, V3[]>();
  const spin = (m: Turn): V3[] => {
    const had = spunBy.get(m) ?? old.r.dirs.map((q) => turned(m, q.d));
    spunBy.set(m, had);
    return had;
  };
  /** 앞 판의 방향이 지금의 어느 방향인지(없으면 −1) */
  const waysOf = (m: Turn): number[] => spin(m).map((d) => x.r.dirs.findIndex((p) => dot(p.d, d) > 1 - 1e-6));
  /** 앞 판의 것을 m으로 돌렸을 때 깎는 방향이 같은지 */
  const along = (g: MillGroup, q: MillGroup, m: Turn): boolean => sameWay(g, q, x.r.dirs[g.dir]?.d, spin(m)[q.dir]);
  const like = (g: MillGroup, q: MillGroup, m: Turn): boolean => same(g, q) && along(g, q, m);
  /** 두 자리의 거리. 관통끼리는 축을 따라 구멍의 깊이 안에서 어긋난 것을 뺀다 */
  const apart = (g: MillGroup, p: V3, q: MillGroup, r: V3): number => {
    const all = off(p, r);
    const a = x.r.dirs[g.dir]?.d;
    if (!g.through || !q.through || !a) return all;
    const down = Math.abs(dot(a, [p[0] - r[0], p[1] - r[1], p[2] - r[2]]));
    return Math.hypot(Math.sqrt(Math.max(0, all * all - down * down)), Math.max(0, down - Math.max(g.deep, q.deep * k) * (1 + 1e-6)));
  };
  const move = (m: Turn, by: V3) => (p: V3): V3 => turned(m, p.map((v) => v * k) as V3).map((v, c) => v + by[c]!) as V3;
  /** 그 자세에서 꼭 같은 방향과 치수의 수와, 치수마다 같은 종류의 앞 판의 것 가운데 자리와 크기가 가장 가까운 것까지(far까지) */
  const odd = (now: number, was: number): number => (eq(now, was) ? 0 : Math.abs(now - was * k) + far / 8);
  const fit = (m: Turn, by: V3): { m: Turn; by: V3; n: number; far: number } => {
    const [ways, to] = [waysOf(m), move(m, by)];
    let [n, sum] = [ways.reduce((v, i) => v + (i < 0 ? 0 : 1), 0), 0];
    for (const g of x.groups) for (const q of old.groups) {
      if (like(g, q, m)) n += Math.min(g.places.length, q.places.length);
    }
    const spots = old.groups.map((q) => ({ q, at: q.places.map((p) => to(p.at)) }));
    for (const g of x.groups) {
      // 크기와 방향의 차만으로 이미 먼 것은 자리를 보지 않는다
      const some = spots.flatMap(({ q, at }) => (q.what === g.what ? [{ q, at, d: odd(g.size, q.size) + odd(g.deep, q.deep) + (along(g, q, m) ? 0 : far) }] : [])).sort((v, w) => v.d - w.d);
      for (const p of g.places) {
        let v = far;
        for (const w of some) {
          if (w.d >= v) break;
          for (const r of w.at) v = Math.min(v, apart(g, p.at, w.q, r) + w.d);
        }
        sum += v;
      }
    }
    return { m, by, n, far: sum };
  };
  // 같은 좌표 그대로 이어 보고, 달라진 것이 있으면 원점만 옮긴 것과 축을 다시 잡은 것(상자의 가운데를 맞춘 스물네 자세)으로도 이어 본다. 달라진 것이 가장 적은(다른 자리에서 이은 것은 MOVED로 쳐) 것이 답이다
  const still = pairUp(fit(TURNS[0]!, [0, 0, 0]));
  if (!still.odds) return still;
  const spots = (l: readonly MillGroup[]): number => l.reduce((v, g) => v + g.places.length, 0);
  // 같은 방향과 치수가 n이면 달라진 것은 적어도 이만큼이다(모든 방향과 자리에서 n을 뺀 것)
  const most = Math.max(x.r.dirs.length + spots(x.groups), old.r.dirs.length + spots(old.groups));
  const all = TURNS.map((m) => {
    const to = turned(m, mids[1].map((v) => v * k) as V3);
    return fit(m, mids[0].map((v, c) => v - to[c]!) as V3);
  });
  // 많이 맞는 자세부터 모두 이어 본다: 관통 구멍만 더 겹치는 뒤집은 자세가 깊어진 구멍을 없어짐과 새로 생김으로 적지 않게(615차). 이미 이은 것보다 적게 달라질 수 없는 자세는 건너뛴다
  let best = pairUp(all[0]!);
  for (const f of all.slice(1).sort((p, q) => q.n - p.n || p.far - q.far)) {
    if (most - f.n >= best.cost) break;
    const p = pairUp(f);
    if (p.cost < best.cost) best = p;
  }
  // 상자의 가운데가 그대로면 축도 그대로일 때가 많다: 돌려 본 것이 반보다 적게 달라졌을 때만
  const least = off(mids[0], mids[1].map((v) => v * k) as V3) <= near ? still.cost / 2 : still.cost;
  return best.cost < least ? best : still;

  function pairUp({ m: turn, by }: { m: Turn; by: V3 }): MillRowWas & { odds: number; cost: number } {
    const ways = waysOf(turn);
    const spot = move(turn, by);
    const mine = x.groups.flatMap((g) => g.places.map((p): Place => ({ g, at: p.at, used: false })));
    const theirs = old.groups.flatMap((g) => g.places.map((p): Place => ({ g, at: spot(p.at), used: false })));
    const of = new Map<MillGroup, Map<MillGroup | null, number>>();
    let changed = 0;
    /** 같은 치수를 다른 자리에서 이은 수: 달라진 것은 아니지만, 자세를 잘못 맞추면 많아진다 */
    let moved = 0;
    const put = (g: MillGroup, q: MillGroup | null): void => {
      const m = of.get(g) ?? new Map<MillGroup | null, number>();
      of.set(g, m.set(q, (m.get(q) ?? 0) + 1));
      // 크기와 깊이가 둘 다 다른 짝은 하나를 빼고 하나를 더한 것과 같은 무게로
      if (!q || !like(g, q, turn)) changed += q && !eq(g.size, q.size) && !eq(g.deep, q.deep) ? 2 : 1;
    };
    const left = (l: readonly Place[]): Place[] => l.filter((p) => !p.used);
    /** 가까운 짝부터 하나씩. cost가 null이면 짝이 아니다 */
    const tie = (cost: (p: Place, r: Place, d: number) => number | null): void => {
      const some = left(theirs);
      const pairs = left(mine).flatMap((p) => some.flatMap((r) => {
        const v = p.g.what === r.g.what ? cost(p, r, apart(p.g, p.at, r.g, r.at)) : null;
        return v === null ? [] : [{ p, r, v }];
      }));
      for (const { p, r } of pairs.sort((u, v) => u.v - v.v)) {
        if (p.used || r.used) continue;
        p.used = r.used = true;
        put(p.g, r.g);
      }
    };
    const change = (p: Place, r: Place): number => Math.abs(p.g.size - r.g.size * k) + Math.abs(p.g.deep - r.g.deep * k) + (along(p.g, r.g, turn) ? 0 : far);
    /** 제자리로 볼 거리: 모서리는 둥글림과 깊이의 반(점은 벽의 가운데다), 나머지는 크기의 반 */
    const here = (g: MillGroup, q: MillGroup): number => (g.what === 'corner' ? Math.max(g.size, q.size * k) + Math.max(g.deep, q.deep * k) / 2 : Math.max(g.size, q.size * k) / 2);
    /** 옮긴 것으로 볼 거리: 제 크기의 3/4이나 깊이까지. 모서리는 이웃한 포켓의 것과 잇지 않게 제자리의 것만 */
    const reach = (g: MillGroup, q: MillGroup): number => (g.what === 'corner' ? 0 : Math.min(far, Math.max(0.75 * g.size, 0.75 * q.size * k, g.deep, q.deep * k)));
    // 제자리에 그대로 있는 것, 제자리에서 달라진 것, 다른 자리의 같은 치수(옮긴 것), 가까운 자리의 달라진 것의 차례로
    tie((p, r, d) => (d <= near && like(p.g, r.g, turn) ? d : null));
    tie((p, r, d) => (d <= here(p.g, r.g) ? d + change(p, r) : null));
    moved = left(mine).length;
    tie((p, r, d) => (like(p.g, r.g, turn) ? d : null));
    moved -= left(mine).length;
    tie((p, r, d) => (d <= reach(p.g, r.g) ? d + change(p, r) : null));
    for (const p of left(mine)) put(p.g, null);
    const gone = new Map<MillGroup, number>();
    for (const p of left(theirs)) gone.set(p.g, (gone.get(p.g) ?? 0) + 1);
    const more = x.r.dirs.flatMap((_, i) => (ways.includes(i) ? [] : [i]));
    const less = old.r.dirs.flatMap((q, i) => (ways[i]! < 0 ? [turned(turn, q.d)] : []));
    const odds = changed + left(theirs).length + more.length + less.length;
    return {
      old, turn: (v) => turned(turn, v), more, less, odds, cost: odds + MOVED * moved,
      of: new Map([...of].map(([g, m]) => [g, [...m].map(([q, n]): MillTurn => ({ old: q, n }))])), gone: [...gone].map(([g, n]) => ({ old: g, n })),
    };
  }
}

/** 부품의 좌표로 본 상자의 가운데와 대각선 */
function boxAt(d: StepDoc, id: string): { mid: V3; size: number } {
  const m = meshById(d.scene, id);
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; m && i < m.positions.length; i++) {
    const [v, c] = [m.positions[i]! + (m.origin?.[i % 3] ?? 0), i % 3];
    if (v < lo[c]!) lo[c] = v;
    if (v > hi[c]!) hi[c] = v;
  }
  return { mid: lo.map((v, c) => (v + hi[c]!) / 2) as V3, size: off(lo, hi) };
}

/** 앞 판과 견준 것. result는 앞 판의 형상마다의 답 */
export function millCompare(t: Pick<MillTable, 'rows'>, d: StepDoc, r: Pick<Revision, 'name' | 'doc' | 'kinds'>, result: readonly MillAnswer[], q: { ids: readonly string[]; seatOf: readonly number[] }): MillWas {
  const side = new Map<string, FitSide>();
  for (const row of kindRows(r.doc)) for (const { ids } of row.places) ids.forEach((id, i) => side.set(id, { no: row.no, name: row.name || row.id, body: ids.length > 1 ? i + 1 : 0 }));
  const olds = millRows(result, q.ids, q.seatOf, side, (id) => meshById(r.doc.scene, id)?.name ?? id, 2e-3 / mmOf(r.doc)).rows;
  const at = new Map<string, MillRow>();
  for (const x of olds) for (const s of x.sides) if (s.no !== null) at.set(seatKey(s.no, s.body), x);
  const k = mmOf(r.doc) / mmOf(d);
  const used = new Set<MillRow>();
  const of: MillWas['of'] = new Map();
  for (const x of t.rows) {
    const was = x.sides.flatMap((s) => {
      const kind = s.no === null ? null : r.kinds.get(s.no)?.was;
      return kind ? [at.get(seatKey(kind.no, s.body)) ?? null] : [];
    });
    for (const y of was) if (y) used.add(y);
    const old = was.find((y) => y);
    if (!old) {
      of.set(x, was.length ? 'other' : 'new');
      continue;
    }
    const [now, past] = [boxAt(d, x.ids[0]!), boxAt(r.doc, old.ids[0]!)];
    of.set(x, rowTurn(x, old, { k, near: 5e-3 / mmOf(d), far: now.size / 4, mids: [now.mid, past.mid] }));
  }
  // 표를 찾을 때 숨겨 둔 부품은 없어진 것이 아니다
  const seen = new Set(t.rows.flatMap((x) => x.sides.map((s) => s.no)));
  const hidden = new Set([...r.kinds].flatMap(([no, { was }]) => (was && !seen.has(no) ? [was.no] : [])));
  return { name: r.name, k, of, gone: olds.filter((x) => !used.has(x) && !x.sides.every((s) => s.no !== null && hidden.has(s.no))) };
}

let seq = 0;
/** 앞 판을 고르는 칸과, 그것을 읽어 견준 뒤(또는 뺀 뒤) 부르는 done. stop은 읽던 것과 재던 것을 그만둔다 */
export function millWas(host: Host, d: StepDoc, t: MillTable, st: MillMore, done: () => void): { el: HTMLElement; stop: () => void } {
  let worker: Worker | null = null;
  const note = h('div', {});
  const halt = (): void => {
    worker?.terminate();
    worker = null;
  };
  /** 재지 못한 까닭 */
  const wrong = (why: string): void => {
    halt();
    note.replaceChildren(h('p', { class: 'hint', role: 'alert' }, h('span', {}, '앞 판의 깎는 방향을 재지 못했습니다:'), ' ', ...warningNodes(why, true)));
  };
  const find = (r: Revision | null): void => {
    halt();
    note.replaceChildren();
    if (!r) {
      st.was = null;
      return done();
    }
    const { ask, ids, seatOf } = millAsk(r.doc, () => true);
    note.append(h('p', { class: 'hint', role: 'status' }, '앞 판의 깎는 방향을 재는 중…'));
    const id = ++seq;
    const lost = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = (worker = new Worker(new URL('../worker/mill.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-mills' }));
      w.onmessage = ({ data: m }: MessageEvent<MillResponse>) => {
        if (worker !== w || (m.id && m.id !== id) || m.type === 'progress') return;
        halt();
        if (m.type === 'error') return wrong(m.message ? failReason(m.message) : lost);
        note.replaceChildren();
        st.was = millCompare(t, d, r, m.result, { ids, seatOf });
        done();
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        wrong('message' in ev && ev.message ? failReason(ev.message) : lost);
      };
      w.onmessageerror = () => wrong(lost);
      w.postMessage({ id, ...ask });
    } catch (e) {
      wrong(failReason(errorText(e)));
    }
  };
  const field = reviseField(host as unknown as ReviseHost, d, '앞 판의 STEP 파일을 고르면 부품마다 달라진 깎는 방향과 치수를 함께 적습니다.', find);
  const r = revisionFor(d);
  // 다른 창에서 읽어 둔 앞 판이 있으면 바로
  if (r && st.was?.name !== r.name) find(r);
  return {
    el: h('div', {}, field.el, note),
    stop: () => {
      field.stop();
      halt();
    },
  };
}
