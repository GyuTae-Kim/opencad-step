/**
 * 호스와 케이블의 「움직일 때」 칸(627차 — 호스와 케이블의 조각에 들어 있다): 움직여 보기에서 고른 움직임을 읽어, 구간마다 모자라는 길이와 가장 급한 때, 모자라지 않게 자를 길이를 보인다. 물음과 말은 hosemoveask.ts, 셈은 워커(hose.worker.ts → hosemove.ts)다.
 *
 * - 움직임은 지금 열린 움직여 보기(이어 움직이기까지)의 것을 그대로 읽는다. 그것이 바뀌면 다시 셈하고, 닫으면 비운다
 * - 막대를 끄는 동안 3D의 줄은 둔 길이로 가장 덜 급하게 놓일 때의 꼴로 따라가고, 모자라면 붉다. 늘어진 꼴이 아니라고 적는다
 */
import { selectRow } from './dialog';
import { type Carrier, type Holder, judgeRide, markOf, ownBend, rangeText, rideHead, RIDE_CUT_NOTE, RIDE_LIMITS, type RideVerdict, type Riding, ridingOf, type SpanSaid, spareOf, TWIST_HIDDEN, TWIST_LOST, twistText } from './hosemoveask';
import type { StepDoc } from './doc';
import { h } from './dom';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { radiusText, type Rides, type Run, type Talk, type Verdict } from './hoseask';
import { bestBend, heldAt, type ManyMove, type RideAnswer, type RideAsk, type RideDone, shownLine } from './hosemove';
import type { Twist } from './hosetwist';
import type { HoseDone } from './hosenear';
import { plotOf, poseTextOf } from './linkask';
import type { V3 } from '../math';
import { placeName } from './panelview';
import { errorText, failReason } from './protocol';
import type { Fmt } from './display';

/** 호스의 묶음이 건네는 것 */
export interface RideHost {
  readonly fmt: Fmt;
  readonly mm: number;
  runs(): readonly Run[];
  /** 고른 줄의 차례 */
  now(): number;
  /** 멈춰 있을 때의 답을 셈하는 중인지 */
  waiting(): boolean;
  verdict(i: number): Verdict | null;
  done(i: number): HoseDone | null;
  talk(): Talk;
  /** 길이 칸 하나 */
  field(label: string, get: () => number | null, put: (v: number | null) => void): HTMLElement;
  /** 부품의 열쇠 → 그 부품의 그물 하나 */
  meshOf(part: string): string | undefined;
  /** 넣은 것이 바뀌었다: 남기고 다시 셈한다 */
  changed(): void;
  /** 3D를 다시 그린다 */
  drawn(): void;
  /** 움직일 때를 보지 않는 줄이면 그 까닭(628차: 다른 줄에 붙었거나 여러 가닥이 지남) */
  barred(i: number): string | null;
}
/** 자세마다 그릴 줄 하나 */
export interface RideLine {
  at: V3[];
  state: 'ok' | 'tight' | 'hit';
}
/** 파일에 적을 것 */
export interface RideSource {
  axis: string;
  kind: Carrier['kind'];
  from: number;
  to: number;
  cut: boolean;
  /** 줄마다의 답(셈하지 못했으면 null)과 그 까닭 */
  list: (RideVerdict | null)[];
  why: (string | null)[];
  /** 옮겨 두었으면 그 자세와 줄마다의 첫 끝(mm): 그림이 그 자세의 것이다 */
  now: { s: number; starts: (V3 | null)[] } | null;
}
const span = (s: string): HTMLElement => h('span', {}, s);
const GONE = '셈하던 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
const NS = 'http://www.w3.org/2000/svg';
const draw = (tag: string, at: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
const DASH = ['', '6 3', '2 2', '8 3 2 3', '10 4', '4 2'];
let seq = 0;

export class RidePane {
  readonly el = h('div', { class: 'hose-ride' });
  private carrier: Carrier | null = null;
  private why: string | null = null;
  private key = '';
  /** 줄마다: 무엇을 물었는지와 답 */
  private asked: (Riding | null)[] = [];
  private got: (RideDone[] | null)[] = [];
  /** 구간마다 마지막으로 물은 자세의 답 */
  private held = new WeakMap<object, { s: number; short: number; r: number | null; best: number }>();
  private said: (RideVerdict | null)[] = [];
  private worker: Worker | null = null;
  /** 멈춰 있을 때의 답을 기다리는 중: 그것이 온 뒤에 본다 */
  private waiting = false;
  private broke = '';
  private live: (() => void)[] = [];
  private posed = false;

  constructor(private readonly d: StepDoc, private readonly host: RideHost) {}
  drop(): void {
    this.worker?.terminate();
    this.worker = null;
  }
  /** 기구와 범위의 지문 */
  private sign(c: Carrier): string {
    const m = c.move;
    return JSON.stringify([c.from, c.to, c.kind, 'mech' in m ? [m.plane, [...m.odd], m.mech] : m, c.links]);
  }
  private moveKey = '';
  /** 움직여 보기의 자세나 기구가 바뀌었다 */
  reposed(): void {
    const c = this.d.move?.carrier?.() ?? null;
    const key = c && typeof c === 'object' ? this.sign(c) : (c ?? '');
    const moved = this.d.explode === 0 && !!this.d.move?.posed;
    if (key !== this.moveKey) this.update();
    else if (c && typeof c === 'object') this.carrier = c;
    for (const f of this.live) f();
    if (moved || this.posed) this.host.drawn();
    this.posed = moved;
  }
  /** 줄이나 멈춰 있을 때의 답이 바뀌었다 */
  update(): void {
    const { d, host } = this;
    const c = d.move?.carrier?.() ?? null;
    this.carrier = c && typeof c === 'object' ? c : null;
    this.why = typeof c === 'string' ? c : null;
    this.moveKey = this.carrier ? this.sign(this.carrier) : (this.why ?? '');
    this.waiting = host.waiting();
    if (this.waiting) return this.show();
    const on = this.carrier;
    this.asked = host.runs().map((r, i) => {
      const [v, done] = [host.verdict(i), host.done(i)];
      return on && v && done && !host.barred(i) ? ridingOf(r, v, done, on, (p) => host.meshOf(p)) : null;
    });
    const spans = this.asked.flatMap((x) => (x && !x.why && !x.lost.length ? x.spans.map((q) => q.ask) : []));
    const key = on && spans.length ? `${this.moveKey}|${JSON.stringify(spans)}` : '';
    if (key !== this.key || (key && this.broke)) {
      this.drop();
      this.key = key;
      this.got = [];
      this.broke = '';
      if (key) this.seek(on!, spans);
    }
    this.judge();
    this.show();
  }
  private seek(c: Carrier, spans: RideAsk['spans']): void {
    const id = ++seq;
    const lose = (why: string): void => {
      this.drop();
      this.broke = why;
      this.show();
    };
    try {
      const w = (this.worker = new Worker(new URL('../worker/hose.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-hose-move' }));
      w.onmessage = ({ data: m }: MessageEvent<RideAnswer>) => {
        if (this.worker !== w || (m.id && m.id !== id)) return;
        if (m.type === 'error') return lose(m.message ? failReason(m.message) : GONE);
        this.drop();
        let at = 0;
        this.got = this.asked.map((x) => (x && !x.why && !x.lost.length ? m.spans.slice(at, (at += x.spans.length)) : null));
        this.held = new WeakMap();
        this.judge();
        this.show();
        this.host.drawn();
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if (this.worker === w) lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE) : '호스와 케이블 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
      };
      w.onmessageerror = () => this.worker === w && lose(GONE);
      w.postMessage({ id, type: 'ride', mm: this.host.mm, move: c.move as ManyMove, from: c.from, to: c.to, spans } satisfies RideAsk);
    } catch (e) {
      lose(failReason(errorText(e)));
    }
  }
  private pose = (s: number): string => poseTextOf(this.host.fmt, this.carrier?.kind ?? 'turn')(s);
  private judge(): void {
    const t = this.host.talk();
    this.said = this.host.runs().map((r, i) => { const [x, g] = [this.asked[i], this.got[i]]; return x && g ? judgeRide(r, x, g, t, this.pose) : null; });
  }
  /** 파일에 적을 것. 움직임을 고르지 않았으면 null */
  source(): RideSource | null {
    const c = this.carrier;
    if (!c || this.waiting || !this.said.some((x) => x)) return null;
    return { axis: c.axis, kind: c.kind, from: c.from, to: c.to, cut: c.cut, list: [...this.said], why: this.asked.map((x, i) => (x ? this.stuck(x) : this.host.barred(i))), now: this.d.move?.posed ? { s: c.now(), starts: this.asked.map((x) => (x?.spans[0] ? heldAt(c, x.spans[0].ends[0], c.now(), this.host.mm).p : null)) } : null };
  }
  private stuck(x: Riding): string | null {
    return x.why ?? (x.lost.length ? '함께 움직이는 것을 고르지 않은 데가 있어 셈하지 않았습니다.' : null);
  }

  // ───────────────────────── 3D ─────────────────────────

  /** 지금 자세의 줄들. 움직여 두지 않았거나 볼 수 없으면 null. 못 보는 줄은 빈 목록 */
  lines(): RideLine[][] | null {
    const c = this.carrier;
    if (!c || !this.d.move?.posed) return null;
    const s = c.now();
    const { mm } = this.host;
    if (this.waiting) return [];
    return this.asked.map((x): RideLine[] => {
      if (!x || x.why || x.lost.length) return [];
      return x.spans.map((q): RideLine => {
        const { a, b, R, long } = q.ask;
        const over = this.at(q, s);
        const at = shownLine(heldAt(c, a, s, mm), heldAt(c, b, s, mm), R, long, over.best);
        // 곧게 나간 만큼을 앞뒤에 잇는다
        if (q.lead) { at.unshift(heldAt(c, q.ends[0], s, mm).p); at.push(heldAt(c, q.ends[1], s, mm).p); }
        return { at, state: over.short > 0 ? 'hit' : over.r !== null && R !== null && over.r < R * (1 - 2e-4) ? 'tight' : 'ok' };
      });
    });
  }
  /** 그 자세에서 모자라는지와, 둔 길이로 지킬 수 있는 반지름(best는 그릴 때의 어림). 3D와 글이 같은 자세를 잇달아 묻는다 */
  private at(q: Riding['spans'][number], s: number): { short: number; r: number | null; best: number } {
    const had = this.held.get(q.ask);
    if (had?.s === s) return had;
    const c = this.carrier!;
    const { mm } = this.host;
    const { a, b, R, long } = q.ask;
    if (long === null) return { short: 0, r: null, best: 0 };
    const [p, w] = [heldAt(c, a, s, mm), heldAt(c, b, s, mm)];
    const best = bestBend(p, w, long, {}, true, 1e-4);
    // 어림은 실제보다 작을 수 있다: 가장 급한 때의 것보다 작다고 하지 않는다
    const r = Math.max(best, this.gotOf(q)?.tight?.v ?? 0);
    const chord = Math.hypot(...w.p.map((v, k) => v - p.p[k]!));
    // 모자라면 둔 길이로 지킬 수 있는 반지름이 넣은 것보다 작다. 늘어져서 작은 것은 모자란 것이 아니다
    const lack = chord > long ? chord - long : 0;
    const now = { s, short: lack || (R !== null && this.lacks(q, s) ? 1 : 0), r, best };
    this.held.set(q.ask, now);
    return now;
  }
  private gotOf(q: Riding['spans'][number]): RideDone | undefined {
    return this.got[this.asked.findIndex((x) => x?.spans.some((y) => y.ask === q.ask))]?.[q.no - 1];
  }
  private lacks(q: Riding['spans'][number], s: number): boolean {
    const got = this.gotOf(q);
    return !!got && got.short.some(([a, b]) => s >= a - 1e-9 && s <= b + 1e-9);
  }

  // ───────────────────────── 화면 ─────────────────────────

  /** 위는 움직임 · 붙잡은 데 · 둔 길이의 칸, 아래는 답. 위의 것은 달라졌을 때만 새로 그린다: 셈이 끝날 때 적고 있던 칸이 사라지지 않게 */
  private readonly top = h('div', {});
  private readonly out = h('div', {});
  private topKey = '';
  show(): void {
    const { host, carrier: c } = this;
    this.live = [];
    if (!this.el.childElementCount) this.el.append(h('h3', { class: 'fit-kind' }, '움직일 때'), this.top, this.out);
    const held = this.top.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const i = host.now();
    const r = host.runs()[i]!;
    const x = this.asked[i];
    const key = JSON.stringify([this.why, this.moveKey, i, host.barred(i), host.fmt.unit, host.fmt.places, this.waiting ? null : (x?.holders ?? 0), r.cutNow ?? null, r.via.map((v) => v.mark ?? null)]);
    // 멈춰 있을 때의 답을 기다리는 동안은 적던 칸을 그대로 둔다
    if (!(this.waiting && this.topKey && c) && key !== this.topKey) {
      this.topKey = key;
      this.top.replaceChildren(...this.head(r, x, c));
      if (held) this.top.querySelector<HTMLElement>(`[data-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    }
    this.out.replaceChildren(...this.body(r, x, c, i));
    for (const f of this.live) f();
  }
  private head(r: Run, x: Riding | null | undefined, c: Carrier | null): HTMLElement[] {
    const { host } = this;
    if (this.why) return [h('p', { class: 'hint', role: 'status' }, span('움직여 보기의 움직임을 읽지 못했습니다:'), ' ', span(this.why))];
    if (!c) return [hintLine('부품이 움직일 때 줄이 모자라거나 급하게 굽는지 보려면, 부품을 고르고 「움직여 보기」에서 축과 범위를 정하십시오. 다른 부품도 따라 움직이면 거기서 「이어 움직이기」까지 고르십시오.')];
    const head = h('p', { class: 'hint' }, span('움직임'), ' ', ...this.linkName(c, 1), ' · ', span(c.axis), ' · ', h('span', { class: 'num' }, `${this.pose(c.from)} ~ ${this.pose(c.to)}`), ...(c.cut ? [' · ', span('이음이 가는 데까지')] : []));
    const barred = this.host.barred(this.host.now());
    if (!x && barred && !this.waiting) return [head, h('p', { class: 'hint', role: 'status' }, span(barred))];
    if (!x) return [head, ...(this.waiting ? [] : [hintLine('줄의 두 끝을 고르면 움직일 때도 봅니다.')])];
    const field = (key: string, label: string, get: () => number | null, put: (v: number | null) => void): HTMLElement => {
      const el = host.field(label, get, put);
      el.querySelector('input')!.dataset.key = key;
      return el;
    };
    return [head, h('div', { role: 'list', 'aria-label': '줄을 붙잡은 데' }, ...x.holders.map((q) => this.holder(r, q, c))),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '둔 길이' },
        field('cutNow', '자른 길이', () => r.cutNow ?? null, (v) => void (r.cutNow = v)),
        ...x.holders.flatMap((q) => { const k = q.key; return typeof k === 'number' ? [field(`mark${k}`, `첫 끝에서 ${q.name}까지`, () => r.via[k]!.mark ?? null, (v) => void (r.via[k]!.mark = v))] : []; }))];
  }
  private body(r: Run, x: Riding | null | undefined, c: Carrier | null, i: number): HTMLElement[] {
    const { host } = this;
    if (!c) return [];
    if (this.waiting) return [h('p', { class: 'hint', role: 'status' }, '계산 중…')];
    if (!x) return [];
    const t = host.talk();
    const clamps = x.holders.flatMap((q) => (typeof q.key === 'number' && (r.via[q.key]!.mark ?? null) === null ? [{ q, at: markOf(r, host.done(i)!, q.key) }] : []));
    const said = [...((r.cutNow ?? null) === null ? [[span('자를 길이'), ' ', x.cut === null ? span('넣지 않음') : h('span', { class: 'num' }, t.down(x.cut))]] : []), ...clamps.map(({ q, at }) => [span(q.name), ' ', h('span', { class: 'num' }, t.near(at))])];
    const own = said.length ? [h('p', { class: 'hint' }, span('비워 두면 「이 줄의 답」에 적힌 값으로 봅니다:'), ' ', ...said.flatMap((l, k) => (k ? [' · ', ...l] : l)))] : [];
    const stuck = this.stuck(x);
    if (stuck) return [...own, h('p', { class: 'dlg-error', role: 'status' }, span(stuck))];
    const v = this.said[i];
    if (!v) return [...own, h('p', { class: this.broke ? 'dlg-error' : 'hint', role: 'status' }, this.broke ? `움직일 때를 셈하지 못했습니다: ${this.broke}` : '계산 중…')];
    return [...own, ...this.answer(r, v, t)];
  }
  private linkName(c: Carrier, link: number): HTMLElement[] {
    const l = c.links[link - 1];
    return l ? [fileSpan(placeName(this.d, l.mesh)), ...(l.more > 0 ? [' ', span(`외 ${fmtCount(l.more)}개`)] as never[] : [])] : [];
  }
  /** 붙잡은 데 하나: 무엇과 함께 가는지. 모르면 고르게 한다 */
  private holder(r: Run, q: Holder, c: Carrier): HTMLElement {
    const mesh = this.host.meshOf(q.part);
    const own = q.unsure || mesh === undefined ? null : c.linkOf(mesh);
    const told = (link: number): (Node | string)[] => (link ? [...this.linkName(c, link), ' ', span('함께 움직임')] : [span('가만히 있음')]);
    const line = (...kids: (Node | string)[]): HTMLElement => h('div', { role: 'listitem' }, h('p', { class: 'hint' }, h('b', {}, span(q.name)), ' · ', fileSpan(q.who), ...kids));
    if (own !== null) return line(' · ', ...told(own));
    const pick = q.rides === 'still' ? 'still' : q.rides && c.linkOf(q.rides[0]) !== null ? String(c.linkOf(q.rides[0])) : '';
    const box = selectRow('함께 움직이는 것', [['', '고르십시오'], ['still', '가만히 있음'], ...c.links.map((l, i): [string, string] => [String(i + 1), placeName(this.d, l.mesh)])], pick, (v) => {
      const to: Rides | undefined = v === 'still' ? 'still' : v ? [c.links[Number(v) - 1]!.mesh, placeName(this.d, c.links[Number(v) - 1]!.mesh)] : undefined;
      const own1 = typeof q.key === 'number' ? r.via[q.key]! : r[q.key]!;
      if (to) own1.rides = to;
      else delete own1.rides;
      this.host.changed();
    });
    const el = box.querySelector('select')!;
    el.dataset.key = `rides${q.key}`;
    el.setAttribute('aria-label', `${q.name}: 함께 움직이는 것`);
    return h('div', { role: 'listitem' }, h('p', { class: 'hint' }, h('b', {}, span(q.name)), ' · ', fileSpan(q.who), ' · ', span(q.unsure ? '이름이 같은 부품이 여럿이거나 없어 어느 것에 붙었는지 모릅니다.' : '붙은 부품이 이음에 들지 않아 함께 움직이는지 모릅니다.')), box);
  }
  private answer(r: Run, v: RideVerdict, t: Talk): HTMLElement[] {
    const c = this.carrier!;
    const go = (s: number, ...kids: (Node | string)[]): HTMLElement => {
      const b = h('button', { type: 'button', class: 'link-btn', title: '누르면 그 자세로 옮깁니다' }, ...kids);
      b.addEventListener('click', () => c.go(s));
      return b;
    };
    const row = (name: (Node | string)[], value: Node, ...under: (Node | string)[][]): HTMLElement => h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, h('span', {}, ...name), value), ...under.map((l) => h('div', { class: 'vol-line' }, ...l)));
    const num = (s: string): HTMLElement => h('b', { class: 'num' }, s);
    const one = (q: SpanSaid): HTMLElement => {
      const { got: g } = q;
      const spare = spareOf(q);
      // 굽힘 반지름을 모르면 곧은 거리뿐이다: 드는 길이라고 하지 않는다
      const blind = q.least === null;
      const lack = q.long !== null && g.need.v > q.long + 1e-6 + 1e-9 * q.long ? g.need.v - q.long : 0;
      // 두 자리가 함께 움직이면 어느 자세나 같다
      const on = (s: number): (Node | string)[] => (q.fixed ? [] : [' · ', go(s, this.pose(s))]);
      const now = h('span', { class: 'num' });
      this.live.push(() => now.replaceChildren(this.nowText(q, r, t)));
      return row([span(`구간 ${fmtCount(q.no)}`), ' · ', span(q.a.name), ' → ', span(q.b.name)], num(lack ? `-${t.up(lack)}` : blind ? '—' : t.up(g.need.v)),
        ...(q.fixed ? [[span('두 자리가 함께 움직여 달라지지 않음')]] : []),
        ...(q.fixed ? [] : [[span(blind ? '곧은 거리가 가장 먼 때' : '드는 길이가 가장 긴 때'), ' ', h('span', { class: 'num' }, t.up(g.need.v)), ...on(g.need.s)]]),
        ...(q.long === null ? [] : [[span('둔 길이'), ' ', h('span', { class: 'num' }, t.down(q.long)), ...(spare === null ? [] : [' · ', span('가장 많이 남는 길이'), ' ', h('span', { class: 'num' }, t.down(spare)), ...on(g.least.s)])]]),
        ...(g.tight ? [[span(r.by === 'mid' || r.od === null ? '가장 급한 때의 반지름(가운데 줄)' : '가장 급한 때의 반지름(굽은 안쪽)'), ' ', span('많아야'), ' ', h('span', { class: 'num' }, span(radiusText(ownBend(r, g.tight.v), t))), ...on(g.tight.s)]] : []),
        ...this.twist(q, go),
        [span('지금 자세'), ' ', now]);
    };
    const cut = v.cut;
    return [
      h('p', { class: `move-say${v.bad.length ? ' bad' : ''}`, role: 'status' }, h('b', {}, rideHead(v))),
      ...v.blank.map((s) => hintLine(s)),
      ...(v.bad.length ? [h('div', { role: 'list', 'aria-label': '움직일 때 고칠 데' }, ...v.bad.map((q) => h('div', { role: 'listitem', class: 'fit-off' }, h('div', { class: 'prop-row' }, go(q.s, span(q.text), ' · ', this.pose(q.s))), ...(q.range?.length ? [h('div', { class: 'vol-line' }, span('모자라는 자세'), ' ', h('span', { class: 'num' }, rangeText(q.range, this.pose)))] : []))))] : []),
      h('div', { role: 'list', 'aria-label': '구간마다' }, ...v.spans.map(one)),
      ...(cut ? [h('div', { role: 'list', 'aria-label': '움직일 때 자를 길이' },
        row([span('모자라지 않게 자를 길이')], num(t.up(cut.bare)), ...(cut.spare === null ? [] : [[span('여유까지'), ' ', h('span', { class: 'num' }, t.up(cut.spare))]])),
        ...cut.marks.map((m) => row([span(m.name)], num(t.up(m.at)), [span('첫 끝에서 줄을 따라')]))), hintLine(RIDE_CUT_NOTE)] : []),
      ...v.care.map((s) => hintLine(s)),
      ...this.graphs(r, v),
      ...RIDE_LIMITS.map((s) => hintLine(s)),
    ];
  }
  /** 꼬이는 각(628차): 가장 많이 꼬인 때와 길이 1 m에 몇 도인지 */
  private twist(q: SpanSaid, go: (s: number, ...kids: (Node | string)[]) => HTMLElement): (Node | string)[][] {
    const t: Twist | null = q.got.twist;
    if (q.fixed) return [];
    if (!t) return [[span(TWIST_LOST)]];
    const w = twistText(q, this.host.fmt);
    return [[span('가장 많이 꼬이는 각'), ' ', h('span', { class: 'num' }, w.most), ...(t.v > 1e-6 ? [' · ', go(t.s, this.pose(t.s))] : []), ...(w.perM ? [' · ', span('길이 1 m에'), ' ', h('span', { class: 'num' }, w.perM)] : [])], ...(t.hidden ? [[span(TWIST_HIDDEN)]] : [])];
  }
  private nowText(q: SpanSaid, r: Run, t: Talk): string {
    const s = Math.min(this.carrier!.to, Math.max(this.carrier!.from, this.carrier!.now()));
    const { s: at, need } = q.got.line;
    let i = at.findIndex((v) => v >= s);
    if (i < 0) i = at.length - 1;
    const [a, b] = [Math.max(0, i - 1), i];
    const k = at[b]! > at[a]! ? (s - at[a]!) / (at[b]! - at[a]!) : 0;
    const v = need[a]! + (need[b]! - need[a]!) * k;
    const bend = q.long === null ? null : this.at(q, s).r;
    return `${this.pose(s)}${q.least === null ? '' : ` · ${t.near(v)}`}${bend === null ? '' : ` · R ${Number.isFinite(bend) ? t.down(ownBend(r, bend)) : '∞'}`}`;
  }
  /** 길이와 반지름의 그래프. 둔 길이와 넣은 굽힘 반지름은 끊은 줄로 */
  private graphs(r: Run, v: RideVerdict): HTMLElement[] {
    const spans = v.spans.filter((q) => !q.fixed);
    if (!spans.length) return [];
    const t = this.host.talk();
    const name = (q: SpanSaid): string => `구간 ${fmtCount(q.no)}`;
    const out = [this.graph(spans[0]!.least === null ? '두 자리의 곧은 거리(끊은 줄은 둔 길이)' : '드는 길이(끊은 줄은 둔 길이)', spans.map((q) => ({ name: name(q), at: q.got.line.s, v: q.got.line.need.map((x) => t.n(x)), mark: q.long === null ? null : t.n(q.long), no: q.no })))];
    const bends = spans.filter((q) => q.got.bend.s.length);
    if (bends.length) {
      // 곧은 자세의 반지름은 끝이 없다: 넣은 값이나 가장 작은 것의 몇 배에서 자른다
      const least = bends.reduce((m, q) => Math.min(m, Math.max(1e-9, ownBend(r, q.got.tight!.v))), r.bend ?? Infinity);
      const top = 4 * Math.max(Number.isFinite(least) ? least : 0, r.bend ?? 0) || 1;
      out.push(this.graph('많아야 이만한 반지름(끊은 줄은 넣은 굽힘 반지름)', bends.map((q, i) => ({ name: name(q), at: q.got.bend.s, v: q.got.bend.r.map((x) => t.n(Math.min(top, ownBend(r, x)))), mark: i || r.bend === null ? null : t.n(r.bend), no: q.no }))));
    }
    return out;
  }
  private graph(title: string, rows: { name: string; at: readonly number[]; v: number[]; mark: number | null; no: number }[]): HTMLElement {
    const { fmt: f } = this.host;
    const c = this.carrier!;
    const k = c.kind === 'turn' ? 180 / Math.PI : f.factor;
    const [W, H, L, B] = [248, 120, 40, 18];
    // 줄마다 걸음이 다르다: 눈금은 모든 값으로 한 번, 줄은 저마다
    const all = rows.flatMap((x) => [...x.v, ...(x.mark === null ? [] : [x.mark])]);
    const ends = [c.from * k, c.to * k];
    const top = all.reduce((m, v) => Math.max(m, v), 0);
    const p = plotOf(ends, [[0, top]], W, H, (v) => f.num(v, 4));
    const up = (v: number): number => H - (v / (top || 1)) * H;
    const now = draw('line', { y1: 0, y2: H, class: 'link-now' });
    this.live.push(() => {
      const x = String(Math.min(W, Math.max(0, p.on(c.now() * k))));
      now.setAttribute('x1', x);
      now.setAttribute('x2', x);
    });
    const svg = draw('svg', { viewBox: `${-L} -8 ${W + L + 8} ${H + B + 8}`, role: 'img', 'aria-label': title, class: 'link-graph' },
      ...p.y.flatMap((q) => [draw('line', { x1: 0, x2: W, y1: q.at, y2: q.at, class: 'link-grid' }), draw('text', { x: -4, y: q.at + 3, 'text-anchor': 'end' }, q.text)]),
      ...p.x.flatMap((q) => [draw('line', { x1: q.at, x2: q.at, y1: 0, y2: H, class: 'link-grid' }), draw('text', { x: q.at, y: H + 13, 'text-anchor': 'middle' }, q.text)]),
      ...rows.flatMap((x) => [
        ...(x.mark === null ? [] : [draw('line', { x1: 0, x2: W, y1: up(x.mark).toFixed(1), y2: up(x.mark).toFixed(1), class: `link-line link-${(x.no - 1) % 6}`, 'stroke-dasharray': '3 4' })]),
        draw('polyline', { points: x.at.map((s, i) => `${p.on(s * k).toFixed(1)},${up(x.v[i]!).toFixed(1)}`).join(' '), class: `link-line link-${(x.no - 1) % 6}`, 'stroke-dasharray': rows.length > 1 ? DASH[(x.no - 1) % DASH.length]! : '' }),
      ]), now);
    return h('figure', { class: 'link-fig' }, h('figcaption', { class: 'hint' }, span(title), ...(f.unit ? [` (${f.unit})`] : []), ...(rows.length > 1 ? rows.flatMap((x) => [' · ', h('span', { class: `pinch-dot pinch-${(x.no - 1) % 6}`, 'aria-hidden': 'true' }), ' ', span(x.name)]) : [])), svg as unknown as HTMLElement);
  }
}
