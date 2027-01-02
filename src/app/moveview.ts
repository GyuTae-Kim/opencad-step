/**
 * 움직여 보기(597차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 누른 때 고른 부품을 축으로 돌리거나 한 방향으로 밀어 보고, 처음 걸리는 각이나 거리와 그 자리를 줄로 보인다.
 *
 * - 셈은 워커(move.worker.ts)가 처음부터 끝까지 한 번에 한다. 막대를 움직이는 동안에는 3D의 부품만 옮기고, 멈춘 자세에서 겹친 부품을 워커에 물어 칠한다
 * - 축은 고른 면(원기둥 · 원뿔의 축, 평면은 수직)이나 모서리, 끼움에서 찾은 축과 구멍, X · Y · Z다. 함께 움직일 부품(볼트 · 핀)은 닿아 있거나 끼워진 것을 보이기만 하고 사람이 고른다
 * - 619차: 「손이 끼일 데 보기」를 누르면 같은 움직임으로 넣은 굵기가 물리는 데를 찾는 칸(pinchview.ts)을 받아 끼운다
 * - 623차: 이어 움직이는 동안에도 같은 칸을 연다. 물리는 동안은 막대 밑에 점줄로 긋는다
 * - 620차: 「이어 움직이기」를 누르면 사람이 고른 이음으로 나머지 부품도 함께 움직이는 칸(linkview.ts)을 받아 끼운다. 그동안 걸리는 데는 그 칸이 찾고(621차), 여기서는 막대 밑의 줄에 알린다
 * - 움직인 자세는 3D와 측정 · 면 고르기 · 단면이 함께 쓴다(doc.ts sceneNow). 파일과 저장하는 것은 제자리 그대로다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Scene3d } from 'opencad-viewer3d/types';
import { fieldNum, sceneMm } from './display';
import { meshById, type Poser, type ProductNode, selectionItemIds, type StepDoc } from './doc';
import { h, nextFrame, once } from './dom';
import { type FindHost, hintLine, lasting, limitField } from './findgroup';
import type { Fit, FitResponse } from './fits';
import { fitAsk } from './fittable';
import { fmtCount } from './format';
import type { Carrier } from './hosemoveask';
import type { Hi } from './hipaint';
import type { LookInput } from './looks';
import type { MotionAnswer, MotionHit, MotionShape } from './movesweep';
import { shapeOf } from './moldshape';
import { type MoveRequest, type MoveResponse, posed, poseMatrix, type V3 } from './moveask';
import type { PanelHost } from './panel';
import { growList, pairKeys, placeName } from './panelview';
import type { PinchPane } from './pinchview';
import type { LinkPane } from './linkview';
import { errorText, failReason } from './protocol';
import { seatsOf } from './seats';
import { cameraBack, cameraLooking } from './viewhelp';
import type { MoveLink } from './viewlink';
import { warningNodes } from './warnparts';

export type MoveHost = PanelHost &
  Partial<Pick<FindHost, 'fail' | 'saveDxf'>> & {
    drawMarks?(): void;
    readonly viewer: Viewer3d | null;
    applyLooks?(): void;
    paint?(h: Hi): void;
    /** 자세가 바뀌어 재던 것과 붙잡기를 새로 */
    reposed?(): void;
    collapseExplode?(): void;
  };
type Kind = 'turn' | 'slide';
interface Axis {
  o: V3;
  a: V3;
  name: string;
}
/** 끼움에서 찾은 축: 움직이는 부품과 짝인 부품 */
interface FitAxis extends Axis {
  id: string;
}
const XYZ = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
const RAD = Math.PI / 180;
/** 걸린 부품의 색(간섭과 같은 붉은 쪽) */
const HIT = [0.86, 0.2, 0.18, 1] as const;
/** 끝까지 한 번 움직이는 시간(ms) */
const PLAY = 4000;
/** 이어 움직일 때 돌려 볼 수 있는 각: 나사는 여러 바퀴를 돈다 */
const MANY_TURNS = 36000;

export class MoveView implements Poser {
  readonly el = h('section', { class: 'prop-group move' });
  /** 움직이는 것들(그물 · 선 · 점의 id) */
  private ids = new Set<string>();
  private kind: Kind = 'turn';
  /** 축을 어디서: 고른 면이나 모서리 · 끼움의 몇 째 · 좌표축 */
  private from = 'z';
  private axis: Axis | null = null;
  private fits: FitAxis[] = [];
  /** 끼움에서 짝인 부품들(함께 움직일 수 있는 것) */
  private mates = new Map<string, string>();
  private chosen = false;
  private lo = 0;
  private hi = 90;
  private now = 0;
  private worker: Worker | null = null;
  private finder: Worker | null = null;
  private seq = 0;
  private asking = 0;
  private answer: MotionAnswer | null = null;
  /** 걸리는 데를 보이는 동안 틈을 찾고 있는지와, 그 진행을 적는 칸 */
  private seeking = false;
  private readonly rate = h('span', { class: 'num' });
  /** 셈에 보낸 바디들(앞의 것이 움직이는 것)과, 닫힌 입체가 아니라 보내지 못한 수 */
  private sent: string[] = [];
  private moving = 0;
  private open0 = 0;
  /** 지금 자세에서 겹친 바디 */
  private met = new Set<string>();
  private sel = '';
  private posedScene: { s: number; scene: Scene3d } | null = null;
  private playing = 0;
  private slider: HTMLInputElement | null = null;
  private field: HTMLInputElement | null = null;
  private player: HTMLElement | null = null;
  private readonly track = h('div', { class: 'move-track', 'aria-hidden': 'true', hidden: true });
  private readonly past = h('p', { class: 'move-past', role: 'status', hidden: true }, h('b', {}, '부품이 걸리는 자세를 지났습니다'));
  /** 넣은 틈보다 좁은 데(622차): 막대 밑의 빗금과, 지금 자세가 거기인지 */
  private readonly tights = h('div', { class: 'move-tights', 'aria-hidden': 'true', hidden: true });
  private readonly tight = h('p', { class: 'move-past', role: 'status', hidden: true }, h('b', {}, '넣은 틈보다 좁은 자세입니다'));
  /** 손이 끼일 데가 넣은 굵기보다 좁은 동안(623차): 막대 밑의 점줄과, 지금 자세가 거기인지 */
  private readonly nips = h('div', { class: 'move-nips', 'aria-hidden': 'true', hidden: true });
  private readonly nip = h('p', { class: 'move-past', role: 'status', hidden: true }, h('b', {}, '손이 끼일 데가 넣은 굵기보다 좁은 자세입니다'));
  private readonly form = h('div', {});
  private readonly bar = h('div', { class: 'move-bar', role: 'group', 'aria-label': '움직임 조절' });
  private readonly out = h('div', {});
  /** 손이 끼일 데의 칸(619차) */
  private readonly more = h('div', {});
  private pinch: PinchPane | null = null;
  /** 이어 움직이기의 칸(620차)과, 끼움에서 찾은 짝들 모두 */
  private readonly chain = h('div', {});
  private links: LinkPane | null = null;
  private pairs: { list: readonly Fit[]; ids: readonly string[] } | null = null;
  private readonly seats: Map<string, ProductNode>;

  constructor(private readonly d: StepDoc, private readonly host: MoveHost, private readonly gone: () => void) {
    this.seats = seatsOf(d.products);
    this.el.append(h('h2', {}, '움직여 보기'), this.form, this.bar, this.out, this.chain, this.more);
    this.el.addEventListener('keydown', pairKeys);
  }

  // ───────────────────────── 앱이 읽는 것 ─────────────────────────

  /** 제자리가 아닌지 */
  get posed(): boolean {
    return this.now !== 0 && !!this.axis && this.ids.size > 0;
  }
  /** 지금 자세의 장면(제자리면 undefined): 움직인 것에 옮긴 행렬을 단다 */
  get scene(): Scene3d | undefined {
    if (!this.posed) return undefined;
    if (this.posedScene?.s === this.now) return this.posedScene.scene;
    const poses = this.poses();
    const put = <X extends { id: string; matrix?: ArrayLike<number> }>(x: X): X => (poses.has(x.id) ? { ...x, matrix: times(poses.get(x.id)!, x.matrix) } : x);
    const s = this.d.scene;
    this.posedScene = { s: this.now, scene: { ...s, meshes: s.meshes.map(put) } };
    return this.posedScene.scene;
  }
  /** 겉모습(app.ts applyLooks): 움직인 자리와 걸린 부품의 색 */
  looks(was: LookInput): LookInput {
    const inp = this.pinch?.looks(was) ?? was;
    if (!this.posed) return inp;
    return { ...inp, poses: this.poses(), tint: new Map([...this.met, ...(this.links?.met ?? [])].map((id) => [id, HIT])) };
  }
  /** 지금 자세에서 옮길 것들의 행렬: 끄는 부품과, 이음으로 따라가는 부품 */
  private poses(): Map<string, number[]> {
    const T = this.matrix();
    // 나사를 끌면 돌면서 나아가기도 한다: 이음이 정한 자세가 앞선다
    return new Map([...[...this.ids].map((id) => [id, T] as const), ...(this.links?.poses(this.angle(this.now)) ?? [])]);
  }
  /** 화면의 자세(도 · 장면 단위) → 셈의 자세(라디안 · 장면 단위) */
  private angle(s: number): number {
    return this.kind === 'turn' ? s * RAD : s;
  }
  /** 막대의 두 끝: 이어 움직일 때는 갈 수 있는 데까지 */
  private ends(): [number, number] {
    const r = this.links?.reach;
    const k = this.kind === 'turn' ? RAD : 1;
    return r ? [Math.max(this.lo, r[0] / k), Math.min(this.hi, r[1] / k)] : [this.lo, this.hi];
  }
  /** 제자리로(분해를 켤 때) */
  rest(): void {
    this.halt();
    this.go(0);
  }
  /** 보기 링크에 담을 것(부품은 id로 — 앱이 낱말로 바꾼다) */
  link(): MoveLink | null {
    // 이어 움직인 자세는 이음까지 있어야 같다: 끄는 부품만 옮긴 링크를 만들지 않는다
    if (!this.posed || this.links) return null;
    const { o, a } = this.axis!;
    return { kind: this.kind, o, a, from: this.lo, to: this.hi, s: this.now, ids: [...this.ids] };
  }

  /** 움직일 때의 호스가 볼 움직임(627차 — hosemoveview.ts) */
  carrier(): Carrier | string | null {
    const { axis, kind, ids } = this;
    if (!axis || !ids.size) return null;
    const own = this.links?.carrying();
    if (typeof own === 'string') return own;
    const [lo, hi] = this.ends();
    const first = this.d.scene.meshes.find((m) => ids.has(m.id));
    if (!(hi > lo) || !first) return null;
    const many = new Set(this.d.scene.meshes.flatMap((m) => (ids.has(m.id) ? [this.whole(m.id)[0]!] : []))).size;
    const one = { kind, o: axis.o, a: axis.a };
    return {
      kind, axis: axis.name, from: this.angle(lo), to: this.angle(hi), cut: lo > this.lo || hi < this.hi, now: () => this.angle(this.now),
      go: (s) => {
        this.halt();
        this.go(kind === 'turn' ? s / RAD : s);
      },
      ...(own ?? { move: one, links: [{ mesh: first.id, more: many - 1 }], linkOf: (id: string) => (ids.has(id) ? 1 : 0), at: (link: number, s: number) => poseMatrix(one, link ? s : 0) }),
    };
  }

  // ───────────────────────── 열고 닫기 ─────────────────────────

  /** 지금 고른 부품으로 다시 시작한다 */
  start(): void {
    const { d } = this;
    const sel = this.selected();
    this.reset();
    if (!sel.length) return this.tell('움직일 부품을 고른 뒤 다시 누르십시오.', false);
    // 고른 면이나 모서리가 있으면 그것이 축이다
    const pick = this.picked('turn') ?? this.picked('slide');
    this.kind = pick && !this.picked('turn') ? 'slide' : 'turn';
    this.ids = new Set(sel);
    this.from = pick ? 'pick' : 'z';
    this.chosen = !!pick;
    if (d.explode > 0) this.host.collapseExplode?.();
    this.range();
    this.aim();
    this.host.paint?.({});
    this.draw();
    this.find();
    this.run();
  }
  /** 보기 링크대로(부품은 이미 id로 풀렸다) */
  open(link: MoveLink): void {
    this.reset();
    const l = Math.hypot(...link.a);
    this.ids = new Set(link.ids);
    this.kind = link.kind;
    this.axis = { o: [...link.o], a: link.a.map((c) => c / l) as V3, name: '링크의 축' };
    this.from = 'pick';
    this.chosen = true;
    [this.lo, this.hi] = [link.from, link.to];
    this.draw();
    this.go(link.s);
    this.find();
    this.run();
  }
  private reset(): void {
    this.stop();
    this.unpinch();
    this.unlink();
    this.go(0);
    this.pairs = null;
    this.ids = new Set();
    this.axis = null;
    this.fits = [];
    this.mates = new Map();
    this.answer = null;
    this.sel = '';
    this.bar.replaceChildren();
    this.form.replaceChildren();
  }
  /** 워커를 끝낸다(문서를 바꾸거나 묶음을 닫을 때) */
  stop(): void {
    this.halt();
    this.pinch?.halt();
    this.links?.halt();
    this.worker?.terminate();
    this.finder?.terminate();
    this.worker = this.finder = null;
  }
  /** 묶음을 닫는다(빼는 차례를 열 때도 — pulltool.ts) */
  close(): void {
    this.stop();
    this.unpinch();
    this.unlink();
    this.go(0);
    this.host.paint?.({});
    this.gone();
    this.d.hose?.reposed();
  }
  /** 고른 것이 든 부품들의 모든 항목 */
  private selected(): string[] {
    const { d } = this;
    const all = new Set([...d.scene.meshes, ...d.scene.lines, ...(d.scene.points ?? [])].map((x) => x.id));
    return [...new Set(selectionItemIds(d).flatMap((id) => this.whole(id)))].filter((id) => all.has(id));
  }
  /** 바디 하나 → 그 부품의 모든 항목 */
  private whole(id: string): string[] {
    const n = this.seats.get(id);
    return n ? [...n.meshIds, ...(n.lineIds ?? [])] : [id];
  }

  // ───────────────────────── 축 ─────────────────────────

  /** 고른 면이나 모서리의 축: 돌리기는 원기둥 · 원뿔 · 원 · 곧은 모서리, 밀기는 평면의 수직도 */
  private picked(kind: Kind): Axis | null {
    const { face, edge } = this.d;
    const line = edge?.kind === 'line' ? (edge.ends[1].map((c, k) => c - edge.ends[0][k]!) as V3) : null;
    const make = (a: readonly number[] | undefined | null, o: readonly number[] | undefined, name: string): Axis | null => {
      const l = a ? Math.hypot(...a) : 0;
      return a && o && l > 0 ? { o: [...o] as V3, a: a.map((c) => c / l) as V3, name } : null;
    };
    if (face) return make(face.axis, face.origin ?? face.center, '고른 면의 축') ?? (kind === 'slide' ? make(face.normal, face.center, '고른 면에 수직') : null);
    if (edge) return make(edge.axis, edge.center, '고른 원의 축') ?? make(line, edge.ends[0], '고른 모서리를 따라');
    return null;
  }
  /** 고른 대로 축을 정한다 */
  private aim(): void {
    const fit = this.fits.find((x) => x.id === this.from);
    if (fit) this.axis = fit;
    else if (this.from === 'pick') this.axis = this.picked(this.kind) ?? (this.axis?.name === '링크의 축' ? this.axis : null);
    else {
      const [lo, hi] = this.box();
      this.axis = { o: lo.map((v, k) => (v + hi[k]!) / 2) as V3, a: [...XYZ[this.from as 'x']] as V3, name: this.from.toUpperCase() };
    }
    this.posedScene = null;
  }
  /** 움직이는 부품들을 둘러싼 상자 */
  private box(): [V3, V3] {
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const m of this.d.scene.meshes) {
      if (!this.ids.has(m.id)) continue;
      const o = m.origin ?? [0, 0, 0];
      const step = Math.max(1, Math.floor(m.positions.length / 3 / 5000)) * 3;
      for (let i = 0; i < m.positions.length; i += step) {
        const p = [m.positions[i]! + o[0]!, m.positions[i + 1]! + o[1]!, m.positions[i + 2]! + o[2]!];
        const q = m.matrix ? posed(Array.from(m.matrix), p) : p;
        for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, q[k]!), Math.max(hi![k]!, q[k]!)];
      }
    }
    return lo![0] <= hi![0] ? [lo!, hi!] : [[0, 0, 0], [0, 0, 0]];
  }
  /** 처음 범위: 돌리기는 90°, 밀기는 부품의 크기만큼 */
  private range(): void {
    const [lo, hi] = this.box();
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    this.lo = 0;
    const step = 10 ** (Math.floor(Math.log10(size || 1)) - 1);
    this.hi = this.kind === 'turn' ? 90 : Math.ceil((size || 1) / step) * step;
  }
  private matrix(): number[] {
    return poseMatrix({ kind: this.kind, o: this.axis!.o, a: this.axis!.a }, this.kind === 'turn' ? this.now * RAD : this.now);
  }

  /** 끼움에서 축을 찾는다(검사 워커 — 끼움 표와 같은 셈) */
  private find(): void {
    this.finder?.terminate();
    const { ask, ids } = fitAsk(this.d, (id) => this.d.vis.on(id));
    /** 끼움을 하나도 얻지 못했다: 이어 움직이기가 끝없이 기다리지 않게 */
    const none = (): void => {
      this.pairs ??= { list: [], ids: [] };
      this.links?.changed();
    };
    if (ids.length < 2) return none();
    try {
      const w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-fits' });
      this.finder = w;
      const end = (): void => {
        w.terminate();
        if (this.finder === w) this.finder = null;
      };
      w.onmessage = (ev: MessageEvent<FitResponse | { type: 'progress' | 'error' }>) => {
        if (this.finder !== w || ev.data.type === 'progress') return;
        end();
        if (ev.data.type === 'fits') this.found((ev.data as FitResponse).result.list, ids);
        else none();
      };
      // 찾지 못해도 축은 면이나 모서리로 고를 수 있다: 목록에 끼움이 없을 뿐이다
      w.onerror = (ev) => {
        ev.preventDefault();
        end();
        none();
      };
      w.onmessageerror = () => {
        end();
        none();
      };
      w.postMessage({ id: ++this.seq, ...ask });
    } catch {
      this.finder = null;
      none();
    }
  }
  private found(list: readonly Fit[], ids: readonly string[]): void {
    const f = this.host.fmt;
    const seen: Axis[] = [];
    this.pairs = { list, ids };
    this.fits = [];
    for (const x of list) {
      const [a, b] = [ids[x.a]!, ids[x.b]!];
      if (this.ids.has(a) === this.ids.has(b)) continue;
      const other = this.ids.has(a) ? b : a;
      if (x.kind === 'pin' && !this.mates.has(other)) this.mates.set(other, other === a ? '구멍에 끼운 축' : '축이 끼워진 구멍');
      if (seen.some((y) => Math.abs(x.dir[0] * y.a[0] + x.dir[1] * y.a[1] + x.dir[2] * y.a[2]) > 1 - 1e-9 && off(x.at, y) < 1e-6 * Math.max(x.da, 1e-9))) continue;
      const axis = { o: x.at, a: x.dir, name: `Ø${f.lenNum(x.da)} · ${placeName(this.d, other)}` };
      seen.push(axis);
      this.fits.push({ ...axis, id: String(this.fits.length) });
      if (this.fits.length === 50) break;
    }
    // 아직 사람이 고르지 않았으면 첫 끼움의 축으로 돌려 본다
    if (!this.chosen && this.fits.length && this.now === 0) {
      this.from = this.fits[0]!.id;
      this.aim();
      this.run();
    }
    this.draw();
    if (this.answer) this.result(false);
    this.links?.changed();
  }

  // ───────────────────────── 셈 ─────────────────────────

  private run(): void {
    this.halt();
    this.pinch?.stale();
    this.worker?.terminate();
    this.worker = null;
    this.answer = null;
    this.asking = 0;
    this.met = new Set();
    const { d, axis } = this;
    if (this.links) {
      this.out.replaceChildren();
      return this.links.changed();
    }
    d.hose?.reposed();
    if (!axis) return this.tell(this.kind === 'turn' ? '축이 있는 면(원기둥 · 원뿔)이나 원 · 곧은 모서리를 고른 뒤 축을 다시 고르십시오.' : '평평한 면이나 곧은 모서리를 고른 뒤 방향을 다시 고르십시오.', false);
    const shown = d.scene.meshes.filter((m) => this.ids.has(m.id) || d.vis.on(m.id));
    const own = shown.filter((m) => this.ids.has(m.id)).map((m) => m.id);
    const rest = shown.filter((m) => !this.ids.has(m.id)).map((m) => m.id);
    const solid = (l: readonly string[]): string[] => l.filter((id) => shapeOf(d, id));
    const [a, b] = [solid(own), solid(rest)];
    this.open0 = own.length + rest.length - a.length - b.length;
    if (!a.length) return this.tell('닫힌 입체가 아니라서 걸리는지 볼 수 없습니다. 움직여 볼 수는 있습니다.', false);
    if (!b.length) return this.tell('가만히 있을 부품이 보이지 않습니다. 다른 부품을 보이게 한 뒤 다시 찾으십시오.', false);
    this.sent = [...a, ...b];
    this.moving = a.length;
    this.seeking = false;
    this.rate.replaceChildren();
    this.out.replaceChildren(h('p', { class: 'hint', role: 'status' }, h('span', {}, '걸리는 데를 찾는 중…'), ' ', this.rate), h('div', { class: 'tree-tools' }, this.stopper()));
    this.boot('run', axis);
  }
  /** 워커를 띄워 보낸 바디들을 맡긴다. hold면 셈하지 않고 자세마다 겹친 짝만 답한다(틈을 찾다 멈춘 뒤) */
  private boot(type: 'run' | 'hold', axis: Axis): void {
    const { d } = this;
    const unit = sceneMm(d.scene.units);
    const k = this.kind === 'turn' ? RAD : 1;
    const id = ++this.seq;
    const t0 = performance.now();
    const lost = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = new Worker(new URL('../worker/move.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-move' });
      this.worker = w;
      const fail = (why: string): void => {
        if (this.worker !== w) return;
        w.terminate();
        this.worker = null;
        this.tell(why);
      };
      w.onmessage = (ev: MessageEvent<MoveResponse>) => {
        const m = ev.data;
        if (this.worker !== w) return;
        if (m.type === 'progress') {
          const part = m.done / Math.max(1, m.total);
          const spent = performance.now() - t0;
          // 처음 몇 초로는 어림할 수 없다
          this.rate.replaceChildren(`${Math.min(99, Math.floor(part * 100))}%`, ...(spent > 3000 && part > 0.05 ? [' · ', h('span', {}, '남은 시간'), ' ', h('span', {}, lasting((spent * (1 - part)) / part / 1000))] : []));
        } else if (m.type === 'moved') this.done(m.answer, !!m.seeking);
        else if (m.type === 'pose') this.overlap(m.pairs);
        else if (m.type === 'error') fail(m.message ? failReason(m.message) : lost);
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        fail('message' in ev ? (ev.message ? failReason(ev.message) : lost) : '움직여 보기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
      };
      w.onmessageerror = () => fail(lost);
      const shapes = this.sent.map((x): MotionShape => ({ ...shapeOf(d, x)!, closed: true }));
      w.postMessage({ id, type, shapes, moving: this.moving, mm: Number.isFinite(unit) ? unit : 1, motion: { kind: this.kind, o: axis.o, a: axis.a }, from: this.lo * k, to: this.hi * k } satisfies MoveRequest);
    } catch (e) {
      this.tell(failReason(errorText(e)));
    }
  }
  /** 셈을 멈추는 단추. 걸리는 데를 이미 보였으면 그것은 남긴다 */
  private stopper(): HTMLElement {
    const stop = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    stop.addEventListener('click', once(() => {
      this.worker?.terminate();
      this.worker = null;
      if (!this.seeking) return this.tell('찾기를 멈췄습니다. 부품은 그대로 움직여 볼 수 있습니다.', false);
      this.seeking = false;
      this.asking = 0;
      this.result(false);
      // 줄을 눌러 그 자세로 가면 겹친 부품을 칠해야 한다
      this.boot('hold', this.axis!);
      this.settle();
    }));
    return stop;
  }
  private done(answer: MotionAnswer, seeking = false): void {
    // 걸리는 데를 이미 읽어 주었으면 틈이 온 것은 다시 읽지 않는다
    const told = this.seeking;
    this.seeking = seeking;
    const k = this.kind === 'turn' ? RAD : 1;
    const each = (s: MotionAnswer['up'], sign: number): MotionAnswer['up'] => s && { hits: s.hits.map((x) => ({ ...x, s: (sign * x.s) / k })), near: s.near && { ...s.near, s: (sign * s.near.s) / k } };
    this.answer = { ...answer, up: each(answer.up, 1), down: each(answer.down, -1) };
    this.result(!told);
    this.settle();
  }

  // ───────────────────────── 자세 ─────────────────────────

  /** 그 자세로 옮긴다. still이 거짓이면(막대를 끄는 동안) 측정 · 붙잡기는 멈춘 뒤에 새로 */
  private go(s: number, still = true): void {
    const was = this.now;
    const [lo, hi] = this.ends();
    this.now = Math.min(hi, Math.max(lo, s)) || 0;
    // 이음을 바꾸면 같은 자세라도 나머지 부품의 자리가 다르다
    if (this.links) this.posedScene = null;
    if (this.now !== was) {
      // 고른 면과 모서리의 강조는 앞 자리에 그린 것이다
      if (was === 0 || this.d.face || this.d.edge) this.host.paint?.({});
      this.host.applyLooks?.();
      if (this.links) this.host.drawMarks?.();
    }
    this.show();
    this.links?.moved();
    this.d.hose?.reposed();
    if (still) this.settle();
  }
  private settle(): void {
    if (this.answer && this.worker && this.now !== 0) this.ask();
    else if (this.met.size) this.overlap([]);
    this.links?.rested();
    this.host.reposed?.();
  }
  /** 지금 자세에서 겹친 짝을 묻는다. 답이 오기 전에 자세가 또 바뀌면 답을 받은 뒤 다시 */
  private ask(): void {
    if (this.asking) {
      this.asking = 2;
      return;
    }
    const pairs = this.near().map((x): [number, number] => [x.a, x.b]);
    if (!pairs.length) return this.overlap([]);
    this.asking = 1;
    this.worker!.postMessage({ id: ++this.seq, type: 'pose', s: this.kind === 'turn' ? this.now * RAD : this.now, pairs } satisfies MoveRequest);
  }
  /** 지금까지 걸린 적 있는 짝들 */
  private near(): MotionHit[] {
    const s = this.now;
    return (s >= 0 ? this.answer?.up : this.answer?.down)?.hits.filter((x) => Math.abs(x.s) <= Math.abs(s) + 1e-9) ?? [];
  }
  private overlap(pairs: readonly [number, number][]): void {
    const again = this.asking === 2;
    this.asking = 0;
    const met = new Set(this.now === 0 ? [] : pairs.map(([, b]) => this.sent[b]!));
    if (met.size !== this.met.size || [...met].some((id) => !this.met.has(id))) {
      this.met = met;
      this.host.applyLooks?.();
    }
    if (again && this.worker && this.answer) this.ask();
  }
  /** 막대와 칸을 지금 자세로 */
  private show(): void {
    if (this.slider) {
      this.slider.value = String(this.now);
      this.slider.setAttribute('aria-valuetext', this.text(this.now));
    }
    if (this.field && document.activeElement !== this.field) this.field.value = this.entry(this.now);
    this.trace();
  }
  /** 막대 밑의 줄: 걸리는 자세를 지난 데를 붉게, 지금 자세가 거기면 글로도 */
  private trace(): void {
    const k = this.kind === 'turn' ? RAD : 1;
    const [a, b] = (this.links?.bumps ?? [null, null]).map((s) => (s === null ? null : s / k));
    const [lo, hi] = this.ends();
    const at = (s: number | null | undefined, none: number): string => `${Math.min(100, Math.max(0, s === null || s === undefined || !(hi > lo) ? none : ((s - lo) / (hi - lo)) * 100))}%`;
    this.track.style.setProperty('--from', at(a, 0));
    this.track.style.setProperty('--to', at(b, 100));
    this.track.hidden = typeof a !== 'number' && typeof b !== 'number';
    const edge = (s: number): number => (hi > lo ? Math.min(100, Math.max(0, ((s - lo) / (hi - lo)) * 100)) : 0);
    /** 줄은 통째로 그리고, 그 범위의 네모들만 남기고 오려 낸다. 아주 짧은 범위도 막대의 1/150은 되게 */
    const mark = (band: HTMLElement, told: HTMLElement, list: readonly (readonly [number, number])[]): void => {
      const own = list.map(([p, q]): [number, number] => [p / k, q / k]);
      band.hidden = !own.length;
      const holes = own.flatMap(([p, q]) => {
        const l = Math.min(edge(p), 99.3);
        const r = Math.max(edge(q), l + 0.7);
        return [`${l}% 0`, `${l}% 100%`, `${r}% 100%`, `${r}% 0`];
      });
      band.style.setProperty('clip-path', `polygon(${['0 0', ...holes].join(', ')})`);
      told.hidden = !own.some(([p, q]) => this.now >= p - 1e-9 * Math.abs(p) && this.now <= q + 1e-9 * Math.abs(q));
    };
    mark(this.tights, this.tight, this.links?.tights ?? []);
    mark(this.nips, this.nip, this.pinch?.pinched ?? []);
    this.past.hidden = !((typeof a === 'number' && this.now < a - 1e-9 * Math.abs(a)) || (typeof b === 'number' && this.now > b + 1e-9 * Math.abs(b)));
  }
  private halt(): void {
    this.playing = 0;
    this.player?.replaceChildren(h('span', {}, '재생'));
  }
  /** 처음에서 끝까지. 다시 누르면 그 자세에서 멈춘다. 움직임 줄이기를 켰으면 끝 자세로 바로 간다 */
  private play(): void {
    if (this.playing) {
      this.halt();
      return this.settle();
    }
    const [lo, hi] = this.ends();
    if (!this.host.viewer?.animate) return this.go(hi);
    const from = this.now >= hi ? lo : this.now;
    let t0 = 0;
    const step = (t: number): void => {
      if (!this.playing) return;
      t0 ||= t;
      const s = from + ((hi - lo) * (t - t0)) / PLAY;
      if (s >= hi) {
        this.halt();
        return this.go(hi);
      }
      this.go(s, false);
      this.playing = nextFrame(0, step);
    };
    this.player?.replaceChildren(h('span', {}, '멈춤'));
    this.playing = nextFrame(0, step);
  }

  // ───────────────────────── 그리기 ─────────────────────────

  /** 값의 글: 각은 도, 길이는 표시 단위 */
  private text(s: number): string {
    return this.kind === 'turn' ? `${this.host.fmt.num(s, 2)}°` : this.host.fmt.len(s);
  }
  private entry(s: number): string {
    const f = this.host.fmt;
    return this.kind === 'turn' ? fieldNum(s, 4) : fieldNum(s * f.factor, Math.max(4, f.places));
  }
  private name(k: number): string {
    return placeName(this.d, this.sent[k]!);
  }
  /** 제품 탭을 다시 그릴 때(수 꼴이 바뀌었을 수 있다) */
  redraw(): void {
    if (!this.ids.size) return;
    if (!this.el.contains(document.activeElement)) this.draw();
    if (this.answer) this.result(false);
    if (!this.more.contains(document.activeElement)) this.pinch?.show();
    if (!this.chain.contains(document.activeElement)) this.links?.show();
  }
  private closer(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small', title: '부품을 제자리로 되돌리고 묶음을 닫습니다' }, '제자리로 하고 닫기');
    b.addEventListener('click', once(() => this.close()));
    return b;
  }
  private tell(why: string, bad = true): void {
    const again = h('button', { type: 'button', class: 'btn small' }, '다시 찾기');
    again.addEventListener('click', once(() => (this.ids.size ? this.run() : this.start())));
    this.out.replaceChildren(h('p', { class: 'hint', role: bad ? 'alert' : 'status' }, ...(bad ? [h('span', {}, '검사하지 못했습니다:'), ' '] : []), ...warningNodes(why, true)), h('div', { class: 'tree-tools' }, again, this.closer()));
  }

  private select(label: string, list: readonly (readonly [string, string])[], now: string, set: (v: string) => void): HTMLElement {
    const s = h('select', { class: 'dlg-select' }, ...list.map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;
    s.value = now;
    s.addEventListener('change', () => {
      const at = [...this.form.querySelectorAll('select')].indexOf(s);
      set(s.value);
      // 칸을 새로 그렸으면 같은 차례의 고르기 칸으로
      if (!s.isConnected) this.form.querySelectorAll('select')[at]?.focus({ preventScroll: true });
    });
    return h('label', { class: 'fit-field' }, h('span', {}, label), s);
  }
  private draw(): void {
    const { d } = this;
    const f = this.host.fmt;
    const names = [...new Set([...this.ids].filter((id) => meshById(d.scene, id)).map((id) => placeName(d, id)))];
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const turn = this.kind === 'turn';
    const change = (act: () => void): void => {
      this.halt();
      this.go(0);
      act();
      this.draw();
      this.run();
    };
    const kind = this.select('움직임', [['turn', '돌리기'], ['slide', '밀기']], this.kind, (v) => change(() => {
      this.kind = v as Kind;
      this.chosen = true;
      this.range();
      this.aim();
    }));
    const axis = this.select(turn ? '도는 축' : '미는 방향', [...this.fits.map((x) => [x.id, x.name] as const), ['pick', this.from === 'pick' && this.axis ? this.axis.name : '고른 면이나 모서리'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']], this.from, (v) => change(() => {
      this.from = v;
      this.chosen = true;
      this.aim();
    }));
    const unit = turn ? ' (°)' : f.unit ? ` (${f.unit})` : '';
    const k = turn ? 1 : f.factor;
    const limit = (label: string, key: 'lo' | 'hi'): HTMLElement =>
      limitField(label, unit, this.entry(this[key]), wrong, (v) => {
        if (v === null || !Number.isFinite(v) || (key === 'lo' ? v > 0 : v < 0)) return key === 'lo' ? '처음은 0이거나 그보다 작은 수입니다. 0이 지금 조립된 자리입니다.' : '끝은 0이거나 그보다 큰 수입니다. 0이 지금 조립된 자리입니다.';
        if (turn && Math.abs(v) > (this.links ? MANY_TURNS : 360)) return this.links ? '100바퀴(36000°)까지 돌려 볼 수 있습니다.' : '한 바퀴(360°)까지 돌려 볼 수 있습니다.';
        const [lo, hi] = key === 'lo' ? [v / k, this.hi] : [this.lo, v / k];
        if (hi === lo) return '처음과 끝이 같습니다.';
        if (v / k === this[key]) return null;
        [this.lo, this.hi] = [lo, hi];
        this.go(this.now);
        this.controls();
        this.run();
        return null;
      });
    const more = (label: string, title: string, act: () => boolean): HTMLElement => {
      const b = h('button', { type: 'button', class: 'btn small', title }, label);
      b.addEventListener('click', () => {
        if (act()) return change(() => this.aim());
        wrong.textContent = '3D나 모델 트리에서 다른 부품을 고른 뒤 누르십시오.';
        wrong.hidden = false;
      });
      return b;
    };
    const add = more('고른 부품도 함께', '지금 고른 부품을 함께 움직입니다', () => {
      const l = this.selected().filter((id) => !this.ids.has(id));
      for (const id of l) this.ids.add(id);
      return l.length > 0;
    });
    const drop = more('고른 부품은 빼기', '지금 고른 부품은 움직이지 않고 제자리에 둡니다', () => {
      const l = this.selected().filter((id) => this.ids.has(id));
      if (!l.length || l.length === this.ids.size) return false;
      for (const id of l) this.ids.delete(id);
      return true;
    });
    this.form.replaceChildren(
      hintLine(h('span', {}, `움직이는 부품 ${names.slice(0, 3).join(' · ')}`), ...(names.length > 3 ? [' ', h('span', {}, `외 ${fmtCount(names.length - 3)}개`)] : [])),
      h('div', { class: 'tree-tools' }, add, drop),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '움직임과 범위' }, kind, axis, limit('처음', 'lo'), limit('끝', 'hi')),
      wrong,
    );
    this.controls();
  }
  /** 막대 · 칸 · 재생 */
  private controls(): void {
    const turn = this.kind === 'turn';
    const f = this.host.fmt;
    if (!this.axis) {
      this.bar.replaceChildren();
      return;
    }
    const [lo, hi] = this.ends();
    const range = h('input', { type: 'range', class: 'move-slider', min: String(lo), max: String(hi), step: 'any', 'aria-label': turn ? '돌린 각' : '민 길이' }) as HTMLInputElement;
    range.addEventListener('input', () => {
      this.halt();
      this.go(Number(range.value), false);
    });
    range.addEventListener('change', () => this.settle());
    // step=any인 막대의 화살표는 브라우저마다 걸음이 달라 범위의 1/100로 정한다
    range.addEventListener('keydown', (e) => {
      const way = { ArrowRight: 1, ArrowUp: 1, PageUp: 10, ArrowLeft: -1, ArrowDown: -1, PageDown: -10 }[e.key];
      if (!way || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.halt();
      this.go(this.now + (way * (hi - lo)) / 100);
    });
    const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', autocomplete: 'off' }) as HTMLInputElement;
    num.addEventListener('change', () => {
      const v = Number(num.value.replace(',', '.'));
      this.halt();
      if (num.value !== '' && Number.isFinite(v)) this.go(turn ? v : v / f.factor);
      num.value = this.entry(this.now);
    });
    this.player = h('button', { type: 'button', class: 'btn small', title: '처음에서 끝까지 움직여 보입니다' }, h('span', {}, '재생'));
    this.player.addEventListener('click', () => this.play());
    const home = h('button', { type: 'button', class: 'btn small', title: '조립된 자리로 되돌립니다' }, '제자리로');
    home.addEventListener('click', () => {
      this.halt();
      this.go(0);
    });
    [this.slider, this.field] = [range, num];
    const label = `${turn ? '돌린 각 (°)' : `민 길이${f.unit ? ` (${f.unit})` : ''}`}`;
    this.bar.replaceChildren(h('label', { class: 'move-num' }, h('span', {}, label), num), range, this.track, this.tights, this.nips, this.past, this.tight, this.nip, this.player, home);
    this.show();
  }

  /** 누르면 그 자세로 가는 줄 */
  private row(key: string, head: (Node | string)[], under: (Node | string)[], bad: boolean, act: () => void): HTMLElement {
    const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': key, title: '누르면 그 자세로 옮기고 그 자리로 갑니다.' }, ...head);
    const mark = (): void =>
      this.out.querySelectorAll<HTMLElement>('[data-pair]').forEach((x) => {
        const on = x.dataset.pair === this.sel;
        x.classList.toggle('sel', on);
        if (on) x.setAttribute('aria-current', 'true');
        else x.removeAttribute('aria-current');
      });
    if (key === this.sel) {
      b.classList.add('sel');
      b.setAttribute('aria-current', 'true');
    }
    b.addEventListener('click', () => {
      this.sel = key;
      this.halt();
      act();
      mark();
    });
    return h('div', { role: 'listitem', class: bad && 'fit-off' }, h('div', { class: 'prop-row' }, b), h('div', { class: 'vol-line' }, ...under.flatMap((q, i) => (i ? [' · ', q] : [q]))));
  }
  private faceName(k: number, f: number): string {
    return this.faceOf(this.sent[k]!, f);
  }
  private faceOf(id: string, f: number): string {
    return `면 #${this.d.faces!.tables[this.d.faces!.tableOf.get(id)!]!.stepIds[f] ?? 0}`;
  }

  private result(fresh: boolean): void {
    const { up, down, tol, held, touch } = this.answer!;
    const f = this.host.fmt;
    const turn = this.kind === 'turn';
    const kids: HTMLElement[] = [];
    const many = this.moving > 1;
    const pair = (a: number, b: number): string => (many ? `${this.name(a)} ↔ ${this.name(b)}` : this.name(b));
    const said: string[] = [];
    for (const [side, end, label] of [[up, this.hi, '앞쪽'], [down, this.lo, '뒤쪽']] as const) {
      if (!side) continue;
      const both = !!up && !!down;
      const free = side.hits.filter((x) => !x.held);
      const first = free[0];
      const line = `${both ? `${label} ` : ''}${first ? `${this.text(first.s)}에서 걸립니다` : `${this.text(end)}까지 걸리지 않습니다`}`;
      said.push(line);
      kids.push(h('p', { class: `move-say${first ? ' bad' : ''}` }, h('b', {}, h('span', {}, line)), ...(first ? [' · ', h('span', {}, pair(first.a, first.b))] : [])));
      if (first && Math.abs(first.s) < (turn ? 0.005 : 1e-3 / sceneMm(this.d.scene.units))) kids.push(hintLine('처음부터 맞닿아 있어 이쪽으로는 움직이지 않습니다.'));
      const title = both ? `${label}에서 걸리는 부품` : '걸리는 부품';
      if (side.hits.length)
        kids.push(
          h('h3', { class: 'fit-kind' }, title),
          ...growList(side, this.shown, 100, side.hits, h('div', { role: 'list', 'aria-label': title }), (x) =>
            this.row(`${label}${side.hits.indexOf(x)}`, [h('b', { class: 'num' }, this.text(x.s)), ' ', h('span', {}, pair(x.a, x.b))], [
              h('span', {}, `${this.faceName(x.a, x.fa)} ↔ ${this.faceName(x.b, x.fb)}`),
              ...(x.approx ? [h('span', {}, '식이 없는 굽은 면이라 어림값')] : []),
              ...(x.held ? [h('span', {}, '처음부터 겹쳐 있던 짝')] : []),
            ], !x.held, () => this.goHit(x)), (n) => `그 밖 ${fmtCount(side.hits.length - n)}줄은 목록에 넣지 않았습니다.`),
        );
      if (side.near) {
        const g = side.near;
        kids.push(h('div', { role: 'list', 'aria-label': '가장 가까워지는 틈' }, this.row(`${label}틈`, [h('span', {}, both ? `${label}에서 가장 가까워지는 틈` : '가장 가까워지는 틈'), ' ', h('b', { class: 'num' }, f.len(g.d))], [
          h('span', {}, `${this.text(g.s)}에서`), h('span', {}, pair(g.a, g.b)), ...(g.approx ? [h('span', {}, g.approx === 'rim' ? '곡선으로 끝나는 평면의 가장자리라 어림값' : '식이 없는 굽은 면이라 어림값')] : []),
        ], false, () => this.goGap(g))));
      }
    }
    if (this.seeking) kids.push(h('p', { class: 'hint' }, h('span', {}, '가장 가까워지는 틈을 찾는 중…'), ' ', this.rate), h('div', { class: 'tree-tools' }, this.stopper()));
    if (fresh) this.host.say?.(said.join(' · '));
    if (held.length) kids.push(hintLine(h('span', {}, `처음부터 겹쳐 있던 짝 ${fmtCount(held.length)}개는 새로 닿는 데만 봅니다.`), ' ', h('span', {}, held.slice(0, 5).map(([a, b]) => pair(a, b)).join(' · ')), ...(held.length > 5 ? [' …'] : [])));
    kids.push(...this.together([...held, ...touch]));
    if (this.open0) kids.push(hintLine(`닫힌 입체가 아닌 바디 ${fmtCount(this.open0)}개는 걸리는지 보지 않습니다.`));
    kids.push(hintLine(h('span', {}, `맞닿아 미끄러지는 면은 걸린 것이 아닙니다. ${f.num(tol * f.factor, 4)}${f.unit ? ` ${f.unit}` : ''}보다 얕게 스치는 것도 치지 않습니다.`), ' ', h('span', {}, '목록은 막는 부품이 없다고 치고 끝까지 움직였을 때 저마다 처음 걸리는 데입니다.')));
    const again = h('button', { type: 'button', class: 'btn small', title: '지금 고른 부품으로 다시 시작합니다' }, '고른 부품으로 다시');
    again.addEventListener('click', once(() => this.start()));
    // 틈을 찾는 동안의 표는 다 된 것이 아니다
    const rows = (up?.hits.length ?? 0) + (down?.hits.length ?? 0) + (up?.near ? 1 : 0) + (down?.near ? 1 : 0);
    const csv = h('button', { type: 'button', class: 'btn small', title: '걸리는 자세와 두 부품, 닿는 자리를 한 줄씩 저장합니다' }, 'CSV로 저장');
    csv.addEventListener('click', once(() => this.save()));
    this.out.replaceChildren(...kids, h('div', { class: 'tree-tools' }, ...(rows && !this.seeking ? [csv] : []), ...(this.pinch ? [] : [this.pincher()]), this.linker(), again, this.closer()));
  }
  /** 이어 움직이기(620차): 사람이 고른 이음으로 나머지 부품도 함께 */
  private linker(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small', title: '핀과 미끄럼으로 이어진 부품을 함께 움직이고, 더 못 가는 데를 찾습니다' }, '이어 움직이기');
    b.addEventListener('click', once(() => this.openLinks()));
    return b;
  }
  private openLinks(): void {
    const { d, host } = this;
    void import('./linkview')
      .catch(host.fail?.('이어 움직이기 기능을 받지 못했습니다.', () => this.openLinks()))
      .then((m) => {
        if (!m || d.move !== this || this.links) return;
        // 걸리는 데와 손이 끼일 데는 끄는 부품만 움직일 때의 답이다
        this.unpinch();
        this.halt();
        this.go(0);
        this.worker?.terminate();
        this.worker = this.answer = null;
        this.met = new Set();
        this.out.replaceChildren();
        this.links = d.links = new m.LinkPane(d, host, {
          motion: () => this.axis && { kind: this.kind, o: this.axis.o, a: this.axis.a, axis: this.axis.name, lo: this.angle(this.lo), hi: this.angle(this.hi) },
          driver: () => [...this.ids],
          whole: (id) => this.whole(id),
          fits: () => this.pairs,
          picked: (slide) => this.picked(slide ? 'slide' : 'turn'),
          spot: () => this.spot(),
          selected: () => this.selected(),
          now: () => this.angle(this.now),
          go: (s) => {
            this.halt();
            this.go(this.kind === 'turn' ? s / RAD : s);
          },
          ranged: () => {
            this.pinch?.stale();
            if (!this.links) return;
            const was = this.now;
            this.go(was);
            this.controls();
            this.d.hose?.reposed();
          },
          bumped: () => {
            this.trace();
            this.host.applyLooks?.();
          },
          faceName: (id, f) => this.faceOf(id, f),
          spotlight: (at, faces) => this.spotlight(at, faces),
          measure: (p, q, faces) => this.measure(p, q, faces),
          pinch: () => this.openPinch(),
          leave: () => {
            this.unpinch();
            this.go(0);
            this.unlink();
            // 나사를 여러 바퀴 돌리던 범위: 부품 하나는 한 바퀴까지다
            if (this.kind === 'turn') [this.lo, this.hi] = [Math.max(-360, this.lo), Math.min(360, this.hi)];
            this.draw();
            this.run();
          },
        });
        this.chain.replaceChildren(this.links.el);
        this.controls();
        const body = this.el.closest('.panel-body');
        if (body) body.scrollTop += this.links.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
        this.links.el.querySelector<HTMLElement>('input, select, summary')?.focus({ preventScroll: true });
      });
  }
  private unlink(): void {
    if (!this.links) return;
    this.links.drop();
    this.links = null;
    this.d.links = undefined;
    this.chain.replaceChildren();
    this.posedScene = null;
  }
  /** 고른 면이나 원의 가운데, 곧은 모서리의 첫 끝 */
  private spot(): V3 | null {
    const { face, edge } = this.d;
    const p = face ? face.center : edge ? (edge.center ?? edge.ends[0]) : undefined;
    return p ? ([...p] as V3) : null;
  }
  /** 손이 끼일 데(619차): 같은 부품을 같은 길로 움직이며 넣은 굵기가 물리는 데 */
  private pincher(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small', title: '움직이는 동안 손가락이나 손이 들어갔다가 물리는 데를 찾습니다' }, '손이 끼일 데 보기');
    b.addEventListener('click', once(() => this.openPinch()));
    return b;
  }
  private openPinch(): void {
    const { d, host } = this;
    const show = (): void => {
      const body = this.el.closest('.panel-body');
      if (body) body.scrollTop += this.pinch!.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
      this.pinch!.el.querySelectorAll<HTMLElement>('input[type=number]')[0]?.focus({ preventScroll: true });
    };
    if (this.pinch) return show();
    void import('./pinchview')
      .catch(host.fail?.('손이 끼일 데를 보는 기능을 받지 못했습니다.', () => this.openPinch()))
      .then((m) => {
        if (!m || d.move !== this || this.pinch) return;
        this.pinch = d.pinch = new m.PinchPane(d, host, {
          moving: () => {
            const link = this.links?.linking();
            if (typeof link === 'string' || !this.axis) return link && typeof link === 'string' ? link : null;
            const [lo, hi] = this.ends();
            return { kind: this.kind, o: this.axis.o, a: this.axis.a, axis: this.axis.name, lo, hi, ids: [...this.ids], ...(link ? { link } : {}) };
          },
          go: (s) => {
            this.halt();
            this.go(s);
          },
          now: () => this.now,
          found: () => this.trace(),
        });
        this.more.replaceChildren(this.pinch.el);
        if (this.answer) this.result(false);
        show();
      });
  }
  private unpinch(): void {
    if (!this.pinch) return;
    this.pinch.drop();
    this.pinch = null;
    this.d.pinch = undefined;
    this.more.replaceChildren();
    this.trace();
  }
  private save(): void {
    const { d, host, answer, sent } = this;
    const again = host.fail?.('CSV 저장 기능을 받지 못했습니다.', () => this.save());
    void import('./hitcsv').catch(again).then((m) => {
      if (m && answer && d.move === this) void host.saveDxf?.(m.moveCsv(d, answer, this.kind === 'turn', sent, (k, f) => this.faceName(k, f).replace(/^\S+ /, ''), host.fmt));
    });
  }
  private readonly shown = new WeakMap<object, number>();

  /** 함께 움직일 수 있는 부품: 끼워졌거나 맞닿은 것을 보이기만 한다. 고르는 것은 사람이다 */
  private together(touched: readonly (readonly [number, number])[]): HTMLElement[] {
    const why = new Map<string, string>();
    for (const [id, text] of this.mates) if (!this.ids.has(id)) why.set(id, text);
    for (const [, b] of touched) if (!why.has(this.sent[b]!)) why.set(this.sent[b]!, '맞닿아 있음');
    const seen = new Set<string>();
    const rows = [...why].flatMap(([id, text]) => {
      const own = this.whole(id);
      if (seen.has(own[0]!)) return [];
      seen.add(own[0]!);
      const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
      box.addEventListener('change', () => {
        for (const x of own) this.ids.add(x);
        this.go(0);
        this.aim();
        this.draw();
        this.run();
      });
      return [h('label', { class: 'check' }, box, h('span', {}, placeName(this.d, id)), ' ', h('span', { class: 'hint' }, text))];
    });
    if (!rows.length) return [];
    return [h('fieldset', { class: 'move-with' }, h('legend', {}, '함께 움직일 부품이 있습니까?'), ...rows.slice(0, 20), ...(rows.length > 20 ? [hintLine(`그 밖 ${fmtCount(rows.length - 20)}개는 3D에서 골라 「고른 부품도 함께」를 누르십시오.`)] : []))];
  }

  // ───────────────────────── 자리로 가기 ─────────────────────────

  private fly(at: V3, half: number): void {
    const v = this.host.viewer;
    if (!v) return;
    const cam = v.getCamera();
    const box = { min: at.map((c) => c - half) as V3, max: at.map((c) => c + half) as V3 };
    void v.flyTo(cameraLooking(cam, cameraBack(cam), box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
  private size(): number {
    const [lo, hi] = this.box();
    return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  }
  private goHit(x: MotionHit): void {
    this.go(x.s);
    this.spotlight(x.at, [[this.sent[x.a]!, x.fa], [this.sent[x.b]!, x.fb]]);
  }
  /** 닿은 두 면을 강조하고 그 자리로 간다 */
  private spotlight(at: V3, faces: readonly (readonly [string, number])[]): void {
    this.host.paint?.({ ranges: this.rangesOf(faces) });
    this.fly(at, 0.25 * this.size());
  }
  private rangesOf(faces: readonly (readonly [string, number])[]): Map<string, { start: number; count: number }[]> {
    const of = ([id, f]: readonly [string, number]): [string, { start: number; count: number }[]] => {
      const t = this.d.faces!.tables[this.d.faces!.tableOf.get(id)!]!;
      return [id, [{ start: t.triStart[f]!, count: t.triStart[f + 1]! - t.triStart[f]! }]];
    };
    return new Map(faces.map(of));
  }
  private goGap(g: NonNullable<NonNullable<MotionAnswer['up']>['near']>): void {
    this.go(g.s);
    this.measure(g.p, g.q);
  }
  /** 두 자리를 잇는 선을 긋고(면이 있으면 강조하고) 그리로 간다 */
  private measure(p: V3, q: V3, faces: readonly (readonly [string, number])[] = []): void {
    const segs = Float32Array.from([0, 0, 0, ...p.map((c, k) => c - q[k]!)]);
    this.host.paint?.({ ...(faces.length ? { ranges: this.rangesOf(faces) } : {}), old: { segs, origin: q, color: [0, 0.54, 0.66, 1], width: 4, hidden: 0.6 } });
    this.fly(q, Math.max(2 * Math.hypot(...p.map((c, k) => c - q[k]!)), 0.2 * this.size()));
  }
}

/** 점에서 축까지 */
function off(p: readonly number[], { o, a }: Axis): number {
  const w = p.map((c, k) => c - o[k]!);
  const t = w[0]! * a[0] + w[1]! * a[1] + w[2]! * a[2];
  return Math.hypot(w[0]! - a[0] * t, w[1]! - a[1] * t, w[2]! - a[2] * t);
}
/** T · M(열 우선 4×4) */
function times(T: readonly number[], m: ArrayLike<number> | undefined): Float64Array {
  if (!m) return Float64Array.from(T);
  return Float64Array.from({ length: 16 }, (_, i) => T[i % 4]! * m[i - (i % 4)]! + T[(i % 4) + 4]! * m[i - (i % 4) + 1]! + T[(i % 4) + 8]! * m[i - (i % 4) + 2]! + T[(i % 4) + 12]! * m[i - (i % 4) + 3]!);
}
