/**
 * 이어 움직이기의 칸(620차 — 움직여 보기의 「이어 움직이기」를 누를 때 받는 조각): 끼움에서 찾은 이음의 후보를 보이고, 사람이 고른 이음으로 부품들을 함께 움직인다. 셈은 linkage.ts, 물음과 말은 linkask.ts, 저장은 그때 받는 조각(linkpaper.ts)이다.
 *
 * - 끄는 부품 · 축 · 범위는 움직여 보기(moveview.ts)의 것 그대로다. 막대 · 재생 · 3D의 자리도 그쪽이 맡고, 이 칸은 그 자세에서 나머지 부품이 놓이는 행렬을 준다
 * - 이음과 가만히 있는 부품은 사람이 고른다. 고른 것은 이 브라우저에 파일 이름으로 남는다
 * - 더 못 가는 자세와 갈라지는 자세에서 막대가 멈춘다. 그때까지 부품끼리 걸리는 데는 이음이 정해질 때마다 워커(move.worker.ts → linksweep.ts)가 찾는다(621차).
 *   걸리는 자세를 지나서도 막대는 간다: 그것을 빼면 다음은 무엇이 걸리는지 보아야 한다. 지난 데는 막대 밑의 줄과 글로 알린다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { StepDoc } from './doc';
import { h, once } from './dom';
import { hintLine, lasting } from './findgroup';
import type { Fit } from './fits';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { build, type Built, BUMP_LIST, bumpCares, bumpNotes, type Bumps, bumpSays, drawTrail, type Drawn, endWhy, firstBump, freeText, goneBy, keepLink, keptLink, LINK_LIMITS, type LinkMarks, matrixOf, type Motion, type Plot, plotOf, pointsOf, type PoseText, poseTextOf, reachText, roundAbout, SIDE, type Site, sitesOf, spread, type Sweeping, sweepOf, type Tie, TIE, type TieKind, type Trail, waysOf, type Way, type Went, wentOf, type Why } from './linkask';
import { follow, type Path, type Pose } from './linkage';
import type { LinkHit } from './linksweep';
import type { MoveHost } from './moveview';
import { type MoveRequest, type MoveResponse, posed } from './moveask';
import { growList, placeName } from './panelview';
import { COLORS, colorOf } from './pinchask';
import { errorText, failReason } from './protocol';
import { sceneMm } from './display';

type V3 = [number, number, number];
/** 움직여 보기가 건네는 것. 자세는 라디안이나 장면 단위 */
export interface LinkHost {
  motion(): (Motion & { lo: number; hi: number; axis: string }) | null;
  /** 끄는 부품들의 그물 · 선 */
  driver(): readonly string[];
  /** 그물 하나 → 그 부품의 모든 항목 */
  whole(id: string): string[];
  /** 끼움에서 찾은 짝들. 찾는 중이면 null */
  fits(): { list: readonly Fit[]; ids: readonly string[] } | null;
  /** 지금 고른 면이나 모서리의 축, 고른 점, 고른 부품의 항목들 */
  picked(slide: boolean): { o: V3; a: V3; name: string } | null;
  spot(): V3 | null;
  selected(): string[];
  now(): number;
  go(s: number): void;
  /** 갈 수 있는 데가 바뀌었다 */
  ranged(): void;
  /** 걸리는 자세나 지금 겹친 바디가 바뀌었다 */
  bumped(): void;
  /** 면의 이름(「면 #12」)과, 닿은 두 면을 강조하고 그 자리로 가기 */
  faceName(mesh: string, face: number): string;
  spotlight(at: V3, faces: readonly [mesh: string, face: number][]): void;
  /** 이음 없이 보기로 */
  leave(): void;
}
/** 다 셈한 것: 저장하는 조각도 이것을 읽는다 */
export interface LinkTable {
  motion: Motion & { lo: number; hi: number; axis: string };
  ties: readonly Tie[];
  built: Built;
  path: Path;
  at: number[];
  went: Went[];
  drawn: Drawn[];
  /** 걸리는 데(아직 답이 없으면 null) */
  bumps: Bumps | null;
}
export interface LinkSource {
  d: StepDoc;
  table: LinkTable;
  name: (part: string) => string;
  /** 바디의 이름(바디가 여럿인 부품이면 몇째인지까지) */
  body: (mesh: string) => string;
  pose: PoseText;
  /** 그림을 찍는 동안 그 자세로(null이면 보던 자세로) */
  dress?: (s: number | null) => void;
  /** 이 자세들에서 기구가 차지하는 상자 */
  bounds?: (poses: readonly number[]) => { min: V3; max: V3 };
}
const span = (s: string): HTMLElement => h('span', {}, s);
const LINES = 'link-lines';
const AXIS = [0.1, 0.35, 0.8, 1] as const;
/** 점이 그리는 길의 그물들 */
const PATHS = COLORS.map((_, i) => `link-path-${i}`);
/** 한꺼번에 보이는 후보의 줄 수 */
const ROWS = 30;
const NS = 'http://www.w3.org/2000/svg';
const draw = (tag: string, at: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
/** 꺾은선마다의 꼴: 색이 비슷하게 보여도 가를 수 있게 끊는 꼴도 다르다 */
const DASH = ['', '6 3', '2 2', '8 3 2 3', '10 4', '4 2'];

interface Row {
  site: Site;
  /** 고른 이음(고르지 않았으면 null) */
  tie: Tie | null;
}

export class LinkPane implements LinkMarks {
  readonly el = h('div', { class: 'links' });
  table: LinkTable | null = null;
  private why: Why | null = null;
  private rows: Row[] = [];
  /** 끼움에서 온 것이 아니라 사람이 더한 이음 */
  private own: Tie[] = [];
  private still = new Set<string>();
  /** 사람이 가만히 있는 부품을 고른 적이 있는지: 아니면 끄는 축에 함께 끼워진 부품 하나를 그것으로 둔다 */
  private settled = false;
  private trails: { part: string; p: V3 }[] = [];
  private lost = 0;
  private read = false;
  /** 직접 더할 이음에 고른 두 부품과 축 */
  private draft: { kind: TieKind; parts: (string | null)[]; axis: { o: V3; a: V3; name: string } | null } = { kind: 'pin', parts: [null, null], axis: null };
  private readonly round = new Map<string, boolean>();
  private readonly boxes = new Map<string, [V3, V3]>();
  private drawn = '';
  private readonly grown = new WeakMap<object, number>();
  private readonly pickBox = h('div', {});
  private readonly told = h('div', {});
  private live: (() => void)[] = [];
  /** 걸리는 데를 찾는 워커와, 셈에 보낸 것 · 시작한 때 · 그치고 만 까닭 */
  private worker: Worker | null = null;
  private sent: Sweeping | null = null;
  private began = 0;
  /** 찾는 중(멈추거나 다 보면 거짓) */
  private seeking = false;
  private broke = '';
  private seq = 0;
  /** 자세의 겹침을 묻고 기다리는 중(2면 그 사이에 자세가 또 바뀌었다) */
  private asking = 0;
  /** 지금 자세에서 겹친 바디 */
  readonly met = new Set<string>();
  private sel = '';
  /** 다시 찾게 한 단추: 찾는 동안은 「멈추기」로, 끝나면 「걸리는 데 다시 찾기」로 초점을 돌려준다 */
  private want = '';
  private readonly bumpBox = h('div', { class: 'link-bumps' });
  private readonly rate = h('span', { class: 'num' });

  constructor(private readonly d: StepDoc, private host: MoveHost, private readonly move: LinkHost) {
    this.el.append(
      h('h3', { class: 'fit-kind' }, '이어 움직이기'),
      hintLine('핀과 미끄럼으로 이어진 부품을 함께 움직입니다. 끄는 부품과 축, 범위는 움직여 보기에 넣은 것 그대로입니다. 이음은 후보에서 고르십시오. 핀의 축이 모두 나란한 기구만 됩니다.'),
      this.pickBox, this.told,
    );
    this.find();
  }
  follow(host: MoveHost): void {
    this.host = host;
  }
  drop(): void {
    this.halt();
    this.table = null;
    this.erase();
  }
  /** 워커를 끝낸다 */
  halt(): void {
    this.worker?.terminate();
    this.worker = null;
    this.asking = 0;
  }

  // ───────────── 앱이 읽는 것 ─────────────
  /** 갈 수 있는 두 끝. 셈하지 못했으면 null(끄는 부품만 움직인다) */
  get reach(): [number, number] | null {
    const p = this.table?.path;
    return p ? [p.down.end, p.up.end] : null;
  }
  /** 그 자세에서 옮길 것들의 행렬. 끄는 부품과 함께 도는 핀이나 거기에 붙은 부품도 든다 */
  poses(s: number): Map<string, number[]> {
    const out = new Map<string, number[]>();
    const t = this.table;
    if (!t) return out;
    t.path.at(s).forEach((q, i) => {
      if (!i) return;
      const m = matrixOf(t.built, q);
      for (const p of t.built.parts[i]!) for (const id of this.move.whole(p)) out.set(id, m);
    });
    return out;
  }
  /** 자세가 바뀌었다 */
  moved(): void {
    for (const f of this.live) f();
  }
  /** 걸리기 시작하는 두 자세(끄는 값). 걸리지 않는 쪽은 null */
  get bumps(): [number | null, number | null] {
    const b = this.table?.bumps ?? null;
    return [firstBump(b, 'down')?.s ?? null, firstBump(b, 'up')?.s ?? null];
  }
  /** 그 자세에서 멈췄다: 겹친 바디를 워커에 묻는다 */
  rested(): void {
    const b = this.table?.bumps;
    const s = this.move.now();
    const pairs = (b ? [...b.hits.up, ...b.hits.down] : []).filter((x) => x.s * s > 0 && Math.abs(x.s) <= Math.abs(s) * (1 + 1e-12)).map((x): [number, number] => [x.a, x.b]);
    if (!pairs.length || !this.worker || this.seeking) return this.overlap([]);
    if (this.asking) {
      this.asking = 2;
      return;
    }
    this.asking = 1;
    this.worker.postMessage({ id: ++this.seq, type: 'pose', s, pairs } satisfies MoveRequest);
  }
  private overlap(pairs: readonly [number, number][]): void {
    const again = this.asking === 2;
    this.asking = 0;
    const ids = new Set(pairs.flatMap((p) => p.map((k) => this.sent!.ids[k]!)));
    if (ids.size !== this.met.size || [...ids].some((id) => !this.met.has(id))) {
      this.met.clear();
      for (const id of ids) this.met.add(id);
      this.move.bumped();
    }
    if (again) this.rested();
  }
  /** 끼움 · 끄는 부품 · 축 · 범위가 바뀌었다 */
  changed(): void {
    this.find();
  }

  // ───────────── 후보 ─────────────
  private readonly partOf = (id: string): string => this.move.whole(id)[0] ?? id;
  /** 부품의 이름: 바디가 여럿이어도 한 부품으로 움직인다 */
  private readonly name = (p: string): string => placeName(this.d, p).replace(/ · 바디 \d+$/, '');
  private drivers(): Set<string> {
    return new Set(this.move.driver().map(this.partOf));
  }
  private find(): void {
    const got = this.move.fits();
    if (got) {
      const was = this.rows.filter((r) => r.tie);
      const mine = this.drivers();
      const near = (s: Site): number => (s.parts.some((p) => mine.has(p)) ? 0 : 1);
      this.rows = sitesOf(got.list, got.ids, this.partOf).filter((s) => s.parts.some((p) => !mine.has(p))).sort((a, b) => near(a) - near(b)).map((site) => ({ site, tie: was.find((r) => same(r.site, site))?.tie ?? null }));
      if (!this.read) this.load();
    }
    this.solve();
  }
  /** 이 브라우저에 남긴 이음을 한 번 읽는다 */
  private load(): void {
    this.read = true;
    const ids = new Set(this.d.scene.meshes.map((m) => m.id));
    const kept = keptLink(this.d.name, (p) => (ids.has(p) ? this.name(p) : null));
    if (!kept) return;
    this.lost = kept.lost;
    for (const t of kept.ties) {
      const row = this.rows.find((r) => same(r.site, { o: t.o, a: t.a, parts: t.parts, d: 0, gap: 0 }));
      if (row) row.tie = { ...this.tieOf(row.site, t.kind) };
      else this.own.push(t);
    }
    this.still = new Set(kept.still);
    this.settled = kept.still.length > 0;
  }
  private keep(): void {
    keepLink(this.d.name, this.ties(), this.settled ? this.still : new Set(), this.name);
  }
  private tieOf(s: Site, kind: TieKind): Tie {
    return { kind, o: s.o, a: s.a, parts: this.sorted(s), gap: s.gap };
  }
  /** 끄는 부품부터, 둥근 핀은 끝에 */
  private sorted(s: Site): string[] {
    const mine = this.drivers();
    const at = (p: string): number => (mine.has(p) ? 0 : this.isRound(p, s) ? 2 : 1);
    return [...s.parts].sort((p, q) => at(p) - at(q));
  }
  /** 번호의 차례: 후보에서 고른 것, 직접 더한 것 */
  private ties(): Tie[] {
    return [...this.rows.flatMap((r) => r.tie ?? []), ...this.own];
  }
  /** 이 축이 움직이는 평면에 나란한지(미끄럼) 수직인지(핀). 아직 모르면 null */
  private lie(a: V3): 'pin' | 'slide' | 'lean' | null {
    const m = this.move.motion();
    const n = m?.kind === 'turn' ? m.a : this.ties().find((t) => t.kind === 'pin')?.a;
    if (!n) return null;
    const c = Math.abs(a[0] * n[0] + a[1] * n[1] + a[2] * n[2]);
    return c > 1 - 2e-6 ? 'pin' : c < 2e-3 ? 'slide' : 'lean';
  }
  private readonly isRound = (part: string, t: Pick<Tie, 'o' | 'a'>): boolean => {
    const key = `${part}|${t.o.join()}|${t.a.join()}`;
    let r = this.round.get(key);
    if (r === undefined) this.round.set(key, (r = roundAbout(pointsOf(this.d, this.move.whole(part)), t.o, t.a)));
    return r;
  };

  // ───────────── 셈 ─────────────
  private solve(): void {
    const { move } = this;
    const motion = move.motion();
    this.halt();
    this.table = null;
    this.why = null;
    const ties = this.ties();
    if (!motion) this.why = { text: '움직일 축이나 방향을 먼저 고르십시오.' };
    else {
      const driver = this.drivers();
      if (!this.settled) this.still = this.guess(ties, driver, motion);
      const got = build({ ties, still: this.still, driver, motion, round: this.isRound });
      if ('why' in got) this.why = got.why;
      else {
        const path = follow(got.built.mech, motion.lo, motion.hi);
        if (path) {
          const at = spread(path);
          const { built } = got;
          const trails = this.trails.flatMap(({ part, p }): Trail[] => (built.linkOf.get(part) ? [{ link: built.linkOf.get(part)!, p, name: this.name(part) }] : []));
          this.table = { motion, ties, built, path, at, went: wentOf(built, path, (i) => this.middle(built.parts[i]!.filter((p) => !built.idle.some((x) => x.part === p))), at), drawn: trails.map((t) => drawTrail(built, path, t, at)), bumps: null };
        } else this.why = { text: '조립된 자리가 죽는 점이거나 갈라지는 데라, 끌어도 어느 쪽으로 갈지 정해지지 않습니다. 다른 부품을 끌거나, 조금 움직인 자세로 저장한 파일로 보십시오.' };
      }
    }
    this.look('links');
    this.show();
    this.move.ranged();
    this.host.drawMarks?.();
    this.host.applyLooks?.();
  }

  // ───────────── 걸리는 데 ─────────────
  /** 지금 보이는 바디들로 워커를 띄운다. linkhold면 찾지 않고 자세마다 겹친 것만 답한다(멈춘 뒤) */
  private look(type: 'links' | 'linkhold'): void {
    const { d, table: t } = this;
    this.halt();
    this.met.clear();
    this.seeking = !!t && type === 'links';
    if (!t) return;
    const unit = sceneMm(d.scene.units);
    if (type === 'links') {
      this.sent = sweepOf(d, t.built, t.motion, Number.isFinite(unit) ? unit : 1, this.partOf, (id) => d.vis.on(id));
      this.began = performance.now();
      this.broke = '';
      this.sel = '';
      t.bumps = null;
      this.rate.replaceChildren();
    }
    const lost = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    const fail = (why: string): void => {
      this.halt();
      this.seeking = false;
      this.broke = why;
      this.showBumps();
    };
    try {
      const w = new Worker(new URL('../worker/move.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-move' });
      this.worker = w;
      w.onmessage = (ev: MessageEvent<MoveResponse>) => {
        const m = ev.data;
        if (this.worker !== w || this.table !== t) return;
        if (m.type === 'pose') this.overlap(m.pairs);
        else if (m.type === 'linked') this.got(t, { sent: this.sent!, hits: m.answer, done: m.done });
        else if (m.type === 'error') fail(m.message ? failReason(m.message) : lost);
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if (this.worker === w) fail('message' in ev ? (ev.message ? failReason(ev.message) : lost) : '움직여 보기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
      };
      w.onmessageerror = () => fail(lost);
      w.postMessage({ id: ++this.seq, type, ...this.sent!.ask } satisfies MoveRequest);
    } catch (e) {
      fail(failReason(errorText(e)));
    }
  }
  private got(t: LinkTable, b: Bumps): void {
    const was = t.bumps;
    t.bumps = b;
    if (b.done) this.seeking = false;
    const part = b.hits.seen / Math.max(1, b.hits.pairs);
    const spent = performance.now() - this.began;
    this.rate.replaceChildren(`${Math.min(99, Math.floor(part * 100))}%`, ...(spent > 3000 && part > 0.05 ? [' · ', h('span', {}, '남은 시간'), ' ', h('span', {}, lasting((spent * (1 - part)) / part / 1000))] : []));
    const many = (x: Bumps | null): number => (x ? x.hits.up.length + x.hits.down.length : -1);
    // 새로 찾은 것이 없으면 나아간 만큼만 고친다: 누르려던 줄이 새로 그려지지 않게
    if (!b.done && many(was) === many(b)) return;
    this.showBumps();
    this.move.bumped();
    if (!b.done) return;
    this.rested();
    this.host.say?.(bumpSays(b, t.path, this.poseText(), [t.motion.lo, t.motion.hi]).map((x) => x.text).join(' · '));
  }
  private showBumps(): void {
    const { table: t } = this;
    if (!t) return this.bumpBox.replaceChildren();
    const { bumps: b } = t;
    const pose = this.poseText();
    const range = [t.motion.lo, t.motion.hi] as const;
    const again = this.button('걸리는 데 다시 찾기', once(() => {
      this.want = 'again';
      this.look('links');
      this.showBumps();
    }), '지금 보이는 부품으로 걸리는 데를 처음부터 다시 찾습니다', 'again');
    const was = document.activeElement as HTMLElement | null;
    const at = this.bumpBox.contains(was) ? (was!.dataset.link ?? '') : was === document.body || !was ? this.want : '';
    const says = b ? bumpSays(b, t.path, pose, range) : [];
    const free = b && freeText(b, t.path, pose);
    const care = (x: { text: string; bad?: true }): HTMLElement => (x.bad ? h('p', { class: 'hint link-care' }, h('b', {}, span(x.text))) : hintLine(x.text));
    const busy = this.seeking;
    const stop = this.button('멈추기', once(() => {
      // 걸린 줄을 눌러 그 자세로 가면 겹친 부품을 칠해야 한다
      this.look('linkhold');
      this.showBumps();
    }), undefined, 'stop');
    this.bumpBox.replaceChildren(
      ...says.map((x) => h('p', { class: `move-say${x.hit ? ' bad' : ''}`, role: 'status' }, h('b', {}, span(x.text)), ...(x.hit ? [' · ', ...this.pair(x.hit)] : []))),
      ...(free ? [h('p', { class: 'move-say' }, h('b', {}, span(free)))] : []),
      ...(busy ? [h('p', { class: 'hint', role: 'status' }, span('걸리는 데를 찾는 중…'), ' ', this.rate), h('div', { class: 'tree-tools' }, stop)] : []),
      ...(this.broke ? [h('p', { class: 'hint', role: 'alert' }, span('검사하지 못했습니다:'), ' ', span(this.broke))] : []),
      ...(!b && !busy ? [h('p', { class: 'hint link-care' }, h('b', {}, span(LINK_LIMITS[0])))] : []),
      ...(b ? waysOf(range).flatMap((way, _, all) => this.bumpList(b, way, all.length > 1, pose)) : []),
      ...(b && !busy ? bumpCares(b, this.host.fmt).map(care) : []),
      ...(busy ? [] : [h('div', { class: 'tree-tools' }, again)]),
    );
    if (at) [at, 'stop', 'again'].map((k) => this.bumpBox.querySelector<HTMLElement>(`[data-link="${k}"]`)).find((e) => e)?.focus({ preventScroll: true });
    if (!busy) this.want = '';
  }
  private pair(x: LinkHit): HTMLElement[] {
    return [x.a, x.b].flatMap((k, i) => [...(i ? [span(' ↔ ')] : []), fileSpan(placeName(this.d, this.sent!.ids[k]!))]);
  }
  private bumpList(b: Bumps, way: Way, both: boolean, pose: PoseText): HTMLElement[] {
    const list = b.hits[way];
    if (!list.length) return [];
    const title = both ? `${SIDE[way]}에서 걸리는 부품` : '걸리는 부품';
    const row = (x: LinkHit): HTMLElement => {
      const key = `${way}${list.indexOf(x)}`;
      const go = h('button', { type: 'button', class: `link-btn${this.sel === key ? ' sel' : ''}`, 'data-pair': key, 'data-link': key, title: '누르면 그 자세로 옮기고 그 자리로 갑니다.', ...(this.sel === key ? { 'aria-current': 'true' } : {}) }, h('b', { class: 'num' }, pose(x.s)), ' ', ...this.pair(x));
      go.addEventListener('click', () => {
        this.sel = key;
        this.move.go(x.s);
        this.move.spotlight(x.at, [[this.sent!.ids[x.a]!, x.fa], [this.sent!.ids[x.b]!, x.fb]]);
        for (const q of this.bumpBox.querySelectorAll<HTMLElement>('[data-pair]')) {
          q.classList.toggle('sel', q.dataset.pair === key);
          if (q.dataset.pair === key) q.setAttribute('aria-current', 'true');
          else q.removeAttribute('aria-current');
        }
      });
      const faces = span(([[x.a, x.fa], [x.b, x.fb]] as const).map(([k, f]) => this.move.faceName(this.sent!.ids[k]!, f)).join(' ↔ '));
      const notes = [faces, ...bumpNotes(b, x).map(span)];
      const loose = [x.a, x.b].find((k) => b.sent.loose.has(k));
      const other = loose === x.a ? x.b : x.a;
      const join = loose === undefined ? [] : [this.button('이 둘을 붙여 함께 움직이기', () => {
        this.own.push({ kind: 'weld', o: [0, 0, 0], a: [0, 0, 1], parts: [this.partOf(b.sent.ids[other]!), this.partOf(b.sent.ids[loose]!)], gap: 0 });
        this.want = 'again';
        this.turned();
      }, '두 부품이 붙어 함께 움직이는 이음을 더하고 다시 찾습니다', `w${key}`)];
      return h('div', { role: 'listitem', class: x.held ? 'link-went' : 'link-went fit-off' }, h('div', { class: 'prop-row' }, go), h('div', { class: 'vol-line' }, ...notes.flatMap((q, i) => (i ? [' · ', q] : [q]))), ...join);
    };
    return [h('h4', { class: 'link-head' }, title), ...growList(b.hits, this.grown, 40, list, h('div', { role: 'list', 'aria-label': title }), row, (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`), hintLine(BUMP_LIST)];
  }
  /** 사람이 고르기 전: 끄는 축의 이음에 끄는 부품 말고 하나만 더 있으면(둥근 핀은 빼고) 그것이 가만히 있는 부품이다 */
  private guess(ties: readonly Tie[], driver: ReadonlySet<string>, motion: Motion): Set<string> {
    if (motion.kind !== 'turn') return new Set();
    const at = this.rows.map((r) => r.site).find((s) => s.parts.some((p) => driver.has(p)) && Math.abs(s.a[0] * motion.a[0] + s.a[1] * motion.a[1] + s.a[2] * motion.a[2]) > 1 - 2e-6 && offLine(s.o, motion) <= s.gap + 1e-3 * s.d);
    const rest = at?.parts.filter((p) => !driver.has(p) && !this.isRound(p, at)) ?? [];
    return new Set(rest.length === 1 && ties.length ? rest : []);
  }
  private middle(parts: readonly string[]): V3 {
    const [lo, hi] = this.boxOf(parts);
    return lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  }
  /** 부품들을 두른 상자(조립된 자리) */
  private boxOf(parts: readonly string[]): [V3, V3] {
    const key = parts.join();
    const had = this.boxes.get(key);
    if (had) return had;
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const p of pointsOf(this.d, parts.flatMap((x) => this.move.whole(x)))) for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, p[k]!), Math.max(hi![k]!, p[k]!)];
    const box: [V3, V3] = lo![0] <= hi![0] ? [lo!, hi!] : [[0, 0, 0], [0, 0, 0]];
    this.boxes.set(key, box);
    return box;
  }
  /** 고른 것을 바꾼 뒤: 남기고, 다시 셈하고, 누르던 칸으로 초점을 돌려준다 */
  private turned(key?: string): void {
    this.keep();
    this.lost = 0;
    this.solve();
    if (key) this.el.querySelector<HTMLElement>(`[data-link="${key}"]`)?.focus({ preventScroll: true });
  }

  // ───────────── 고르기 ─────────────
  private button(label: string, run: (e: MouseEvent) => void, title?: string, key?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}), ...(key ? { 'data-link': key } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private check(key: string, on: boolean, run: (on: boolean) => void, off = false): HTMLInputElement {
    const c = h('input', { type: 'checkbox', 'data-link': key }) as HTMLInputElement;
    c.checked = on;
    c.disabled = off;
    c.addEventListener('change', () => run(c.checked));
    return c;
  }
  private select(key: string, now: string, list: readonly (readonly [string, string])[], label: string, run: (v: string) => void): HTMLSelectElement {
    const s = h('select', { class: 'dlg-select', 'data-link': key, 'aria-label': label }, ...list.map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;
    s.value = now;
    s.addEventListener('change', () => run(s.value));
    return s;
  }
  private names(parts: readonly string[]): HTMLElement[] {
    return parts.flatMap((p, i) => [...(i ? [span(' ↔ ')] : []), fileSpan(this.name(p))]);
  }
  private kinds(t: Tie): (readonly [string, string])[] {
    const lie = this.lie(t.a);
    return (Object.entries(TIE) as [TieKind, string][]).filter(([k]) => k === 'weld' || k === t.kind || lie === null || lie === k);
  }
  private showPick(): void {
    const f = this.host.fmt;
    const ties = this.ties();
    const no = (t: Tie): HTMLElement => h('b', { class: 'num' }, `${ties.indexOf(t) + 1}.`);
    const picker = (t: Tie, key: string, set: (k: TieKind) => void): HTMLElement => this.select(`${key}-kind`, t.kind, this.kinds(t), `이음 ${fmtCount(ties.indexOf(t) + 1)}의 종류`, (v) => {
      set(v as TieKind);
      this.turned(`${key}-kind`);
    });
    const row = (r: Row, i: number): HTMLElement => {
      const key = `s${i}`;
      const lie = this.lie(r.site.a);
      const bad = lie === 'lean' && !r.tie;
      const box = this.check(key, !!r.tie, (on) => {
        r.tie = on ? this.tieOf(r.site, lie === 'slide' ? 'slide' : 'pin') : null;
        this.turned(key);
      }, bad);
      return h('div', { role: 'listitem', class: 'link-tie' },
        h('label', { class: 'check' }, box, h('span', {}, ...(r.tie ? [no(r.tie), ' '] : []), h('b', { class: 'num' }, `Ø${f.lenNum(r.site.d)}`), ' · ', ...this.names(this.sorted(r.site)))),
        ...(r.tie ? [picker(r.tie, key, (k) => (r.tie = { ...r.tie!, kind: k }))] : []),
        ...(bad ? [h('p', { class: 'hint' }, '축이 기울어 있어 이 기구의 이음으로 쓸 수 없습니다.')] : []));
    };
    const mine = (t: Tie, i: number): HTMLElement => {
      const key = `o${i}`;
      return h('div', { role: 'listitem', class: 'link-tie' }, h('p', {}, no(t), ' ', ...this.names(t.parts)), picker(t, key, (k) => (this.own[i] = { ...t, kind: k })), this.button('이음 빼기', () => {
        this.own.splice(i, 1);
        this.turned('add');
      }, undefined, key));
    };
    const driver = this.drivers();
    // 둥근 핀은 끼워진 부품과 함께 움직이는 것으로 본다
    const inTies = [...new Set([...ties.flatMap((t) => t.parts), ...this.still])].filter((p) => !driver.has(p) && (this.still.has(p) || !ties.every((t) => !t.parts.includes(p) || (t.kind === 'pin' && this.isRound(p, t)))));
    const finding = !this.move.fits();
    this.pickBox.replaceChildren(
      ...(this.lost ? [hintLine(`남겨 둔 이음 가운데 ${fmtCount(this.lost)}개는 이 파일에서 부품을 찾지 못해 뺐습니다.`)] : []),
      h('h4', { class: 'link-head' }, '이음 후보'),
      ...(finding ? [h('p', { class: 'hint', role: 'status' }, '끼움에서 축을 찾는 중…')] : this.rows.length ? growList(this, this.grown, ROWS, this.rows, h('div', { role: 'list', 'aria-label': '이음 후보' }), (r) => row(r, this.rows.indexOf(r)), (n) => `그 밖 ${fmtCount(this.rows.length - n)}줄은 목록에 넣지 않았습니다.`) : [hintLine('끼워진 축과 구멍을 찾지 못했습니다. 「이음 직접 더하기」로 더하십시오.')]),
      ...(this.own.length ? [h('div', { role: 'list', 'aria-label': '직접 더한 이음' }, ...this.own.map(mine))] : []),
      this.adder(),
      ...(inTies.length ? [h('fieldset', { class: 'move-with' }, h('legend', {}, '가만히 있는 부품'), ...inTies.map((p, i) => h('label', { class: 'check' }, this.check(`g${i}`, this.still.has(p), (on) => {
        this.settled = true;
        if (on) this.still.add(p);
        else this.still.delete(p);
        this.turned(`g${i}`);
      }), fileSpan(this.name(p)))))] : []),
    );
  }
  /** 끼움에 없는 이음(네모난 가이드 · 떨어져 있는 축)을 고른 부품과 면으로 더한다 */
  private adder(): HTMLElement {
    const a = this.draft;
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const say = (s: string): void => {
      wrong.textContent = s;
      wrong.hidden = false;
    };
    const part = (i: number): HTMLElement => {
      const set = this.button(i ? '둘째 부품: 지금 고른 것으로' : '첫 부품: 지금 고른 것으로', () => {
        const got = this.move.selected()[0];
        if (!got) return say('3D나 모델 트리에서 부품을 고른 뒤 누르십시오.');
        a.parts[i] = this.partOf(got);
        this.showPick();
        this.el.querySelector<HTMLElement>(`[data-link="p${i}"]`)?.focus({ preventScroll: true });
      }, undefined, `p${i}`);
      return h('div', { class: 'link-slot' }, set, ' ', a.parts[i] ? fileSpan(this.name(a.parts[i]!)) : span('고르지 않음'));
    };
    const axis = this.button(a.kind === 'slide' ? '방향: 고른 면이나 모서리' : '축: 고른 면이나 모서리', () => {
      const got = this.move.picked(a.kind === 'slide');
      if (!got) return say(a.kind === 'slide' ? '평평한 면이나 곧은 모서리, 원기둥 면을 고른 뒤 누르십시오.' : '원기둥 면이나 원 · 곧은 모서리를 고른 뒤 누르십시오.');
      a.axis = got;
      this.showPick();
      this.el.querySelector<HTMLElement>('[data-link="axis"]')?.focus({ preventScroll: true });
    }, undefined, 'axis');
    const add = this.button('이음 더하기', () => {
      const [p, q] = a.parts;
      if (!p || !q) return say('이을 두 부품을 고르십시오.');
      if (p === q) return say('두 부품이 같습니다.');
      if (a.kind !== 'weld' && !a.axis) return say(a.kind === 'slide' ? '미끄러질 방향을 고르십시오.' : '도는 축을 고르십시오.');
      this.own.push({ kind: a.kind, o: a.axis?.o ?? [0, 0, 0], a: a.axis?.a ?? [0, 0, 1], parts: [p, q], gap: 0 });
      this.draft = { kind: a.kind, parts: [null, null], axis: null };
      this.turned('add');
    }, undefined, 'add');
    const kind = this.select('kind', a.kind, Object.entries(TIE), '더할 이음의 종류', (v) => {
      a.kind = v as TieKind;
      a.axis = null;
      this.showPick();
      this.el.querySelector<HTMLElement>('[data-link="kind"]')?.focus({ preventScroll: true });
    });
    const el = h('details', { class: 'link-more' }, h('summary', {}, '이음 직접 더하기'), h('label', { class: 'fit-field' }, span('이음의 종류'), kind), part(0), part(1), ...(a.kind === 'weld' ? [] : [h('div', { class: 'link-slot' }, axis, ' ', a.axis ? span(a.axis.name) : span('고르지 않음'))]), wrong, h('div', { class: 'tree-tools' }, add)) as HTMLDetailsElement;
    el.open = this.opened;
    el.addEventListener('toggle', () => (this.opened = el.open));
    return el;
  }
  private opened = false;

  // ───────────── 답 ─────────────
  show(): void {
    this.showPick();
    this.live = [];
    const { table: t, why } = this;
    const leave = this.button('이음 없이 보기', once(() => this.move.leave()), '이어 움직이기를 닫고 끄는 부품만 움직여 봅니다');
    const wipe = this.button('이음 모두 끄기', () => {
      for (const r of this.rows) r.tie = null;
      this.own = [];
      this.still = new Set();
      this.settled = false;
      this.trails = [];
      this.turned('s0');
    });
    if (!t) {
      this.told.replaceChildren(
        h('p', { class: 'move-say', role: 'status' }, h('b', {}, span(this.ties().length ? '셈하지 않았습니다' : '이음을 고르지 않았습니다'))),
        h('p', { class: 'hint' }, span(why!.text), ...(why!.ties ? [' ', span(`이음 ${why!.ties.map((i) => i + 1).join(' · ')}`)] : []), ...(why!.parts ? [' ', ...this.names(why!.parts)] : [])),
        ...(this.ties().length ? [hintLine('끄는 부품만 움직입니다. 나머지는 제자리에 있습니다.')] : []),
        h('div', { class: 'tree-tools' }, ...(this.ties().length ? [wipe] : []), leave),
      );
      return;
    }
    const pose = this.poseText();
    const said = reachText(t.path, pose, [t.motion.lo, t.motion.hi]);
    const why2 = [...(t.motion.hi > 0 ? [[t.path.up, endWhy(t.path.up, t.built.from)] as const] : []), ...(t.motion.lo < 0 ? [[t.path.down, endWhy(t.path.down, t.built.from)] as const] : [])];
    this.told.replaceChildren(
      ...why2.flatMap(([side, w], i) => [h('p', { class: `move-say${w ? ' bad' : ''}`, role: 'status' }, h('b', {}, span(said[i]!))), ...(w ? [h('div', { class: 'vol-line' }, span(w)), h('div', { class: 'tree-tools' }, this.button(`${pose(side.end)} 자세로 가기`, () => this.move.go(side.end), '막히는 자세로 옮깁니다'))] : [])]),
      this.bumpBox,
      ...(t.built.idle.length ? [hintLine(span('제 축으로만 도는 핀은 끼워진 부품과 함께 움직이는 것으로 봅니다:'), ' ', ...t.built.idle.slice(0, 6).flatMap((x, i) => [...(i ? [' · '] : []), fileSpan(this.name(x.part)), ' → ', fileSpan(this.name(x.by))]), ...(t.built.idle.length > 6 ? [' …'] : []))] : []),
      ...(t.built.spare.length ? [hintLine(`이미 함께 움직이는 부품끼리라 쓰지 않은 이음: ${t.built.spare.map((i) => i + 1).join(' · ')}`)] : []),
      h('h4', { class: 'link-head' }, '부품마다 가는 만큼'),
      h('div', { role: 'list', 'aria-label': '부품마다 가는 만큼' }, ...t.went.map((w) => this.wentRow(t, w, pose))),
      this.graph(t, '도는 각', '°', t.went.map((w) => t.at.map((s) => (t.path.at(s)[w.link]!.t * 180) / Math.PI)), t.went.map((_, i) => i)),
      h('h4', { class: 'link-head' }, '점이 그리는 길'),
      ...this.paths(t, pose),
      ...LINK_LIMITS.slice(1).map((s) => hintLine(s)),
      hintLine('손이 끼일 데와 보기 링크의 자세는 이음 없이 움직일 때만 됩니다.'),
      h('div', { class: 'tree-tools' }, ...(['pdf', 'csv', 'xlsx'] as const).map((k) => this.button({ pdf: '이어 움직이기 PDF로 저장', csv: '이어 움직이기 CSV로 저장', xlsx: '이어 움직이기 엑셀로 저장' }[k], once(() => this.save(k)))), wipe, leave),
    );
    this.showBumps();
    this.moved();
  }
  private poseText(): PoseText {
    return poseTextOf(this.host.fmt, this.move.motion()?.kind ?? 'turn');
  }
  private dot(i: number): HTMLElement {
    return h('span', { class: `pinch-dot pinch-${i % COLORS.length}`, 'aria-hidden': 'true' });
  }
  private linkNames(t: LinkTable, link: number): HTMLElement[] {
    const l = t.built.parts[link]!.filter((p) => !t.built.idle.some((x) => x.part === p));
    return [fileSpan(this.name(l[0]!)), ...(l.length > 1 ? [' ', span(`외 ${fmtCount(l.length - 1)}개`)] as never[] : [])];
  }
  private wentRow(t: LinkTable, w: Went, pose: PoseText): HTMLElement {
    const f = this.host.fmt;
    const deg = (v: number): string => `${f.num((v * 180) / Math.PI, 2)}°`;
    const now = h('b', { class: 'num' });
    this.live.push(() => now.replaceChildren(deg(t.path.at(this.move.now())[w.link]!.t)));
    const still = w.high.v - w.low.v < 1e-9;
    const line = (...q: (Node | string)[]): HTMLElement => h('div', { class: 'vol-line' }, ...q);
    return h('div', { role: 'listitem', class: 'link-went' },
      h('div', { class: 'prop-row' }, this.dot(w.link - 1), ' ', ...this.linkNames(t, w.link), ' ', now),
      line(span(still ? '돌지 않고 나란히 움직임' : `${deg(w.low.v)}(${pose(w.low.s)}에서) ~ ${deg(w.high.v)}(${pose(w.high.s)}에서)`)),
      line(span(`가운데가 가장 멀리 간 거리 ${f.len(w.far.v)}, ${pose(w.far.s)}에서`)));
  }
  private paths(t: LinkTable, pose: PoseText): HTMLElement[] {
    const f = this.host.fmt;
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const add = this.button('고른 점의 길 더하기', () => {
      const p = this.move.spot();
      const id = this.move.selected()[0];
      const part = id && this.partOf(id);
      const bad = !p || !part ? '3D에서 면이나 원, 모서리를 고른 뒤 누르십시오. 면과 원은 가운데, 곧은 모서리는 첫 끝의 길을 그립니다.' : !t.built.linkOf.get(part) ? '고른 부품은 움직이지 않습니다.' : '';
      if (bad) {
        wrong.textContent = bad;
        wrong.hidden = false;
        return;
      }
      // 움직인 자세에서 고른 점은 조립된 자리로 되돌려 적는다
      this.trails.push({ part: part!, p: this.back(t, t.built.linkOf.get(part!)!, p!) });
      this.solve();
      this.el.querySelector<HTMLElement>('[data-link="trail"]')?.focus({ preventScroll: true });
    }, '고른 자리의 점이 지나는 길을 3D에 그리고 길이를 잽니다', 'trail');
    return [
      ...(t.drawn.length ? [h('div', { role: 'list', 'aria-label': '점이 그리는 길' }, ...t.drawn.map((x, i) => {
        const now = h('b', { class: 'num' });
        this.live.push(() => now.replaceChildren(f.len(goneBy(t.built, t.path, x.trail, this.move.now()))));
        const drop = this.button('이 길 빼기', () => {
          this.trails.splice(i, 1);
          this.solve();
          this.el.querySelector<HTMLElement>('[data-link="trail"]')?.focus({ preventScroll: true });
        });
        return h('div', { role: 'listitem', class: 'link-went' }, h('div', { class: 'prop-row' }, this.dot(i), ' ', h('b', { class: 'num' }, `P${i + 1}`), ' ', fileSpan(x.trail.name), ' ', now), h('div', { class: 'vol-line' }, span(`지나온 길이 ${f.len(x.long)}`), ' · ', span(`가장 멀리 간 거리 ${f.len(x.far.v)}, ${pose(x.far.s)}에서`)), drop);
      })), this.graph(t, '처음에서 간 거리', f.unit, t.drawn.map((x) => x.line.map((p) => Math.hypot(...p.map((c, k) => c - x.trail.p[k]!)) * f.factor)), t.drawn.map((_, i) => i))] : [hintLine('점을 고르면 그 점이 지나는 길을 3D에 그립니다.')]),
      wrong, h('div', { class: 'tree-tools' }, add),
    ];
  }
  private back(t: LinkTable, link: number, p: V3): V3 {
    const m = matrixOf(t.built, t.path.at(this.move.now())[link]!);
    const w = p.map((c, k) => c - m[12 + k]!);
    return [0, 1, 2].map((c) => w[0]! * m[4 * c]! + w[1]! * m[4 * c + 1]! + w[2]! * m[4 * c + 2]!) as V3;
  }
  /** 끄는 값에 따른 값들의 꺾은선. 지금 자세에 세로줄이 선다 */
  private graph(t: LinkTable, title: string, unit: string, rows: number[][], colors: number[]): HTMLElement {
    const f = this.host.fmt;
    const k = t.motion.kind === 'turn' ? 180 / Math.PI : f.factor;
    const [W, H, L, B] = [248, 120, 40, 18];
    const p: Plot = plotOf(t.at.map((s) => s * k), rows, W, H, (v) => f.num(v, 4));
    const cur = draw('line', { y1: 0, y2: H, class: 'link-now' });
    this.live.push(() => {
      const x = p.on(this.move.now() * k);
      cur.setAttribute('x1', String(x));
      cur.setAttribute('x2', String(x));
    });
    const svg = draw('svg', { viewBox: `${-L} -8 ${W + L + 8} ${H + B + 8}`, role: 'img', 'aria-label': title, class: 'link-graph' },
      ...p.y.flatMap((q) => [draw('line', { x1: 0, x2: W, y1: q.at, y2: q.at, class: 'link-grid' }), draw('text', { x: -4, y: q.at + 3, 'text-anchor': 'end' }, q.text)]),
      ...p.x.flatMap((q) => [draw('line', { x1: q.at, x2: q.at, y1: 0, y2: H, class: 'link-grid' }), draw('text', { x: q.at, y: H + 13, 'text-anchor': 'middle' }, q.text)]),
      ...p.lines.map((l, i) => draw('polyline', { points: l.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), class: `link-line link-${colors[i]! % COLORS.length}`, 'stroke-dasharray': DASH[i % DASH.length]! })), cur);
    return h('figure', { class: 'link-fig' }, h('figcaption', { class: 'hint' }, span(title), ...(unit ? [` (${unit})`] : [])), svg as unknown as HTMLElement);
  }
  private save(what: 'pdf' | 'csv' | 'xlsx'): void {
    const { d, host, table } = this;
    if (!table) return;
    const was = this.move.now();
    const source: LinkSource = { d, table, name: this.name, body: (id) => placeName(d, id), pose: this.poseText(), dress: (s) => this.dress(table, s, was), bounds: (l) => this.bounds(table, l) };
    void import('./linkpaper').catch(host.fail?.('이어 움직이기의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (m && d.links === this) void host.saveDxf?.(await m.linkFile(what, source, host.fmt, host.viewer));
    });
  }

  /** 그림을 찍을 자세로. 걸리기 시작하는 자세면 그 두 부품만 붉게 하고, 보던 자세의 칠과 강조는 지운다 */
  private dress(t: LinkTable, s: number | null, was: number): void {
    this.move.go(s ?? was);
    if (s === null) return;
    this.met.clear();
    for (const x of [firstBump(t.bumps, 'down'), firstBump(t.bumps, 'up')]) if (x?.s === s) for (const k of [x.a, x.b]) this.met.add(this.sent!.ids[k]!);
    this.host.paint?.({});
    this.move.bumped();
  }
  private bounds(t: LinkTable, poses: readonly number[]): { min: V3; max: V3 } {
    const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const [i, parts] of t.built.parts.entries()) {
      const [lo, hi] = this.boxOf(parts);
      for (const s of i ? poses : [0]) {
        const m = matrixOf(t.built, t.path.at(s)[i]!);
        for (let c = 0; c < 8; c++) {
          const p = posed(m, [0, 1, 2].map((k) => (c & (1 << k) ? hi : lo)[k]!));
          for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]!), Math.max(max[k]!, p[k]!)];
        }
      }
    }
    return { min, max };
  }

  // ───────────── 3D ─────────────
  get tagged(): boolean {
    return this.ties().length > 0;
  }
  private erase(): void {
    for (const id of this.drawn ? [LINES, ...PATHS] : []) this.host.viewer?.removeMesh?.(id);
    this.drawn = '';
  }
  /** 이음의 축(짧은 막대와 번호)과 점이 그리는 길. 축은 지금 자세의 자리에 */
  marks(v: Viewer3d): Annotation3d[] {
    const ties = this.ties();
    if (!ties.length || this.d.explode > 0) {
      this.erase();
      return [];
    }
    const t = this.table;
    const pose = t?.path.at(this.move.now());
    const at = ties.map((x): V3 => (pose ? this.carried(t!, pose, x) : x.o));
    const size = this.size(ties);
    const key = `${at.map((p) => p.map((c) => c.toPrecision(7))).join()}|${t?.drawn.map((x) => x.long).join() ?? ''}|${ties.map((x) => x.kind).join()}`;
    if (key !== this.drawn) {
      this.erase();
      this.drawn = key;
      const lines = ties.flatMap((x, i) => (x.kind === 'weld' ? [] : [-1, 1].flatMap((s) => at[i]!.map((c, k) => c + s * 0.5 * size * this.leaned(t, pose, x)[k]!))));
      if (lines.length) this.line(v, LINES, lines, AXIS);
      t?.drawn.forEach((x, i) => this.line(v, PATHS[i % PATHS.length]!, x.line.flatMap((p, k) => (k ? [...x.line[k - 1]!, ...p] : [])), colorOf(i)));
    }
    return [
      ...at.flatMap((p, i): Annotation3d[] => (v.project(p)?.onScreen ? [{ kind: 'point', a: p, label: String(i + 1) }] : [])),
      ...(t?.drawn ?? []).flatMap((x, i): Annotation3d[] => {
        const p = posed(matrixOf(t!.built, pose![x.trail.link]!), x.trail.p);
        return v.project(p)?.onScreen ? [{ kind: 'point', a: p, label: `P${i + 1}` }] : [];
      }),
    ];
  }
  /** 미끄럼의 방향은 바탕이 되는 부품과 함께 돈다 */
  private leaned(t: LinkTable | null, pose: readonly Pose[] | undefined, x: Tie): V3 {
    const link = t && pose ? Math.min(...x.parts.map((p) => t.built.linkOf.get(p) ?? 0)) : 0;
    return link ? posed(matrixOf(t!.built, pose![link]!), x.a, true) : x.a;
  }
  private carried(t: LinkTable, pose: readonly Pose[], x: Tie): V3 {
    const link = Math.max(...x.parts.map((p) => t.built.linkOf.get(p) ?? 0));
    return link ? posed(matrixOf(t.built, pose[link]!), x.o) : x.o;
  }
  private line(v: Viewer3d, id: string, pts: readonly number[], color: readonly [number, number, number, number]): void {
    const o = pts.slice(0, 3) as V3;
    v.setMesh?.({ id, positions: new Float32Array(0), edges: Float32Array.from(pts, (c, i) => c - o[i % 3]!), origin: o, color: [...color], triangleEdges: false, fit: false });
    v.setItemLooks?.([[id, { opacity: 1, pickable: false, edgeColor: [...color] }]]);
  }
  /** 축을 보일 길이: 이음들이 놓인 크기의 몫 */
  private size(ties: readonly Tie[]): number {
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const m of this.move.driver()) for (const p of [this.middle([m])]) for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, p[k]!), Math.max(hi![k]!, p[k]!)];
    for (const t of ties) for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, t.o[k]!), Math.max(hi![k]!, t.o[k]!)];
    return 0.5 * Math.hypot(...hi!.map((v, k) => v - lo![k]!)) || 10;
  }
}
/** 같은 축의 같은 부품들인지 */
function same(a: Site, b: Site): boolean {
  return a.parts.length === b.parts.length && a.parts.every((p) => b.parts.includes(p)) && Math.abs(a.a[0] * b.a[0] + a.a[1] * b.a[1] + a.a[2] * b.a[2]) > 1 - 2e-6 && offLine(a.o, b) <= 1e-6 * (1 + Math.hypot(...a.o));
}
function offLine(p: V3, { o, a }: { o: V3; a: V3 }): number {
  const w = p.map((c, k) => c - o[k]!);
  const t = w[0]! * a[0] + w[1]! * a[1] + w[2]! * a[2];
  return Math.hypot(w[0]! - a[0] * t, w[1]! - a[1] * t, w[2]! - a[2] * t);
}
