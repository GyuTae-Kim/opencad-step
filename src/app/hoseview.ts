/**
 * 호스와 케이블(626차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 두 끝과 지나갈 데를 고르고 지름 · 굽힘 반지름 · 물리는 길이 · 둘 틈 · 여유를 넣으면, 몇 mm로 끊을지와 급하게 굽거나 닿는 데를 보인다.
 * 셈은 워커(hose.worker.ts)가 부품을 한 번 받아 쥐고 하고, 말과 저장은 hoseask.ts, 파일은 그때 받는 조각(hosepaper.ts)이다.
 *
 * - 넣지 않은 값은 지어내지 않는다: 그것이 드는 답은 내지 않고 무엇이 비었는지 적는다
 * - 막는 것으로 보는 부품은 셈할 때 보이던 것이다. 숨긴 것이 있으면 몇 개를 보지 않았는지 적는다
 * - 627차: 움직여 보기에서 고른 움직임으로 구간마다 모자라는지와 급하게 굽는지는 「움직일 때」 칸(hosemoveview.ts)이 본다. 움직여 둔 동안 3D의 줄은 그 자세의 것이다
 * - 628차: 줄의 끝을 다른 줄의 한 점에 붙일 수 있고, 여러 가닥의 표를 넣으면 「여러 가닥의 배선」 칸(wiresview.ts)이 가닥마다의 길이와 묶음의 지름을 낸다. 그런 줄은 묶음의 지름으로 그리고 잰다
 * - 넣은 것은 이 브라우저에 파일 이름으로 남고, 다시 열면 같은 면을 찾아 잇는다. 끝을 찾지 못하면 그렇게 말하고 그 줄의 답을 내지 않는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { selectRow } from './dialog';
import { fieldNum, screenLanguage } from './display';
import { spread, type StepDoc } from './doc';
import { h } from './dom';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import { uiTranslate } from './i18n';
import { alongLine, curveAt, len, type Line, splitLine, sub } from './hose';
import { BENT_NOTE, BY, CUT_NOTE, type End, endOf, flipEnd, headText, HOSE_LIMITS, type HoseMarks, judge, keepRuns, keptRuns, LEAD_NOTE, lineOf, mmOf, NAME, newRun, placeOf, radiusText, type Run, sameSpot, STILL_NOTE, type Talk, talkOf, type Tie, type Told, totals, type Verdict, type Via, viaOf } from './hoseask';
import { type RideLine, RidePane } from './hosemoveview';
import type { HoseAnswer, HoseAsk, HoseBody, HoseDone, HoseWhole, Stuck } from './hosenear';
import { bundleOf, type Harness, nameEnds, netAsk, STUCK } from './wiresask';
import type { NetDone } from './wires';
import { WirePane } from './wiresview';
import type { V3 } from '../math';
import { PARTIAL, partial } from './placed';
import { pairKeys, placeName } from './panelview';
import { errorText, failReason } from './protocol';
import { seatsOf } from './seats';
import type { Body1 } from './stackface';
import { cameraBack, cameraLooking } from './viewhelp';
import { warningNodes } from './warnparts';

export type HoseHost = Host & Partial<Pick<FindHost, 'saveDxf' | 'fail'>>;
const IDS = { ok: 'hose-ok', tight: 'hose-tight', hit: 'hose-hit', lit: 'hose-lit' } as const;
/** 줄의 색: 걸리는 데가 없는 데, 급하게 굽은 데, 닿거나 둘 틈보다 가까운 데, 누른 가닥이 지나는 데(628차) */
const COLORS: Record<keyof typeof IDS, Rgba> = { ok: [0.12, 0.42, 0.75, 1], tight: [0.93, 0.55, 0.05, 1], hit: [0.86, 0.2, 0.18, 1], lit: [0.58, 0.22, 0.78, 1] };
const GONE = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
const span = (s: string): HTMLElement => h('span', {}, s);
/** 클램프의 쪽을 고르는 말 */
const AXES: Record<'x' | 'y' | 'z', V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
let seq = 0;

export class HoseView implements HoseMarks {
  readonly el = h('section', { class: 'prop-group lift', 'data-hose': '' });
  private runs: Run[] = [{ ...newRun(), id: '1' }];
  /** 여러 가닥의 배선(628차)과 그 답, 줄을 놓지 못한 까닭 */
  private readonly harness: Harness = { wires: [], spare: null };
  private net: NetDone | null = null;
  private stuck: (Stuck | null)[] = [];
  private readonly wires: WirePane;
  private now = 0;
  /** 줄마다의 답(끝이 비었거나 셈하지 못했으면 null)과, 그것을 셈할 때 본 부품들 */
  private done: (HoseDone | null)[] = [];
  private got: (Verdict | null)[] = [];
  private sent: string[] = [];
  private left = 0;
  private news: HTMLElement[] = [];
  private worker: Worker | null = null;
  private id = 0;
  private busy = false;
  /** 답을 기다리는 물음이 있는지, 그 뒤에 다시 물어야 하는지 */
  private flying = false;
  private again = false;
  private drawn = '';
  private readonly mm: number;
  private readonly seats: Map<string, object>;
  private readonly partKeys = new Map<object | string, string>();
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly told = h('div', {});
  private readonly list = h('div', {});
  private readonly form = h('div', {});
  private opened = false;
  /** 움직일 때(627차) */
  private readonly ride: RidePane;

  constructor(private readonly d: StepDoc, private host: HoseHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.seats = seatsOf(d.products);
    this.el.addEventListener('keydown', pairKeys);
    const view = this;
    this.ride = new RidePane(d, {
      get fmt() { return view.host.fmt; },
      mm: this.mm,
      runs: () => this.runs, now: () => this.now, waiting: () => this.busy, verdict: (i) => this.got[i] ?? null, done: (i) => this.done[i] ?? null, talk: () => this.talk,
      field: (label, get, put) => this.field(label, 'len', get, put),
      meshOf: (part) => d.scene.meshes.find((m) => this.part(m.id) === part)?.id,
      changed: () => this.changed(), drawn: () => this.host.drawMarks?.(),
      barred: (i) => (this.runs[i]!.ties?.some((t) => t) ? '다른 줄에 붙은 줄은 움직일 때를 아직 보지 않습니다.' : bundleOf(this.net, i) ? '여러 가닥이 지나는 줄은 움직일 때를 아직 보지 않습니다.' : null),
    });
    this.wires = new WirePane({
      harness: this.harness,
      get k() { return view.host.fmt.factor / view.mm; },
      get unit() { return view.host.fmt.unit; },
      get touch() { return !!view.host.touch; },
      runs: () => this.runs, title: (i) => this.title(i), net: () => this.net, waiting: () => this.busy, talk: () => this.talk,
      field: (label, kind, get, put) => this.field(label, kind, get, put),
      changed: () => this.changed(),
      drawn: (parts) => {
        this.host.drawMarks();
        if (parts?.length) this.lookAt(parts);
      },
      button: (label, run, title) => this.button(label, run, title),
      save: () => this.save('wires'),
    });
  }
  reposed(): void {
    this.ride.reposed();
  }
  follow(host: HoseHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다. 처음이면 남긴 것을 다시 잇는다 */
  start(): void {
    if (!this.opened) {
      this.opened = true;
      const { d } = this;
      const near = (20 * 10 ** -3) / this.mm;
      const kept = keptRuns(d.name, this.bodies(), d.faces!.kinds, (id) => placeName(d, id), this.mm, near);
      if (kept) {
        this.runs = kept.runs;
        for (const r of this.runs) r.id ??= this.freshId();
        this.harness.wires = kept.harness.wires;
        this.harness.spare = kept.harness.spare;
        const say = (l: [number, 0 | 1][], text: string): HTMLElement[] => (l.length ? [h('p', { class: text === LOST ? 'dlg-error' : 'hint', role: 'status' }, ...l.flatMap(([i, k], n) => [n ? ' · ' : '', h('b', {}, this.title(i)), ' ', span(k ? '뒤 끝' : '첫 끝')]), ' ', span(text))] : []);
        this.news = [hintLine('지난번에 넣은 줄입니다. 값이 이번 것과 맞는지 보십시오.'), ...say(kept.lost, LOST), ...say(kept.moved, '고른 면의 자리가 달라져 지금 자리로 옮겼습니다.')];
      }
    }
    this.draw();
    this.ask();
  }
  drop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ride.drop();
    this.erase();
  }

  // ───────────────────────── 부품과 끝 ─────────────────────────

  /** 바디 하나와 그 부품. 면 표가 없으면 null */
  private body(id: string): Body1 | null {
    const { d } = this;
    const mesh = d.scene.meshes.find((m) => m.id === id);
    const table = d.faces!.tables[d.faces!.tableOf.get(id) ?? -1];
    return mesh && table ? { mesh, table, part: this.part(id) } : null;
  }
  private bodies(): Body1[] {
    const { d } = this;
    return d.scene.meshes.flatMap((mesh) => {
      const table = d.faces!.tables[d.faces!.tableOf.get(mesh.id) ?? -1];
      return table ? [{ mesh, table, part: this.part(mesh.id) }] : [];
    });
  }
  private part(id: string): string {
    const node = this.seats.get(id) ?? id;
    if (!this.partKeys.has(node)) this.partKeys.set(node, String(this.partKeys.size));
    return this.partKeys.get(node)!;
  }
  private complain(why: string): void {
    this.wrong.hidden = !why;
    this.wrong.replaceChildren(...(why ? warningNodes(why, true) : []));
  }
  /** 고른 면들을 끝의 꼴로 */
  private picked(): End[] | null {
    const { d } = this;
    this.complain('');
    if (spread(d)) return this.complain('벌리거나 움직여 둔 부품을 제자리로 돌린 뒤 고르십시오. 자리는 파일의 것으로 잽니다.'), null;
    const list = d.faceSel.length ? d.faceSel.map(({ face, pick }) => ({ face, at: [...pick.point] as V3 })) : d.face ? [{ face: d.face, at: [...d.face.center] as V3 }] : [];
    if (!list.length) return this.complain('3D에서 구멍이나 원통의 벽, 또는 평평한 면을 고른 뒤 누르십시오.'), null;
    const out = list.map(({ face, at }) => {
      const b = this.body(face.meshId);
      return b && endOf(b, face.face, d.faces!.kinds, this.mm, at, placeName(d, face.meshId));
    });
    if (out.some((e) => !e)) return this.complain('구멍이나 원통의 벽, 평평한 면만 쓸 수 있습니다. 원뿔 · 구 · 자유 곡면은 쪽을 알 수 없습니다.'), null;
    return out as End[];
  }
  private setEnd(key: 'from' | 'to'): void {
    const list = this.picked();
    if (!list) return;
    const r = this.run;
    // 둘을 골랐으면 차례대로 두 끝이다
    if (list.length === 2 && !r.from && !r.to && !r.ties?.some((t) => t)) [r.from, r.to] = [list[0]!, list[1]!];
    else if (list.length > 1) return this.complain('면 하나만 고른 뒤 누르십시오. 두 끝이 모두 비었으면 둘을 차례로 골라 한꺼번에 넣을 수 있습니다.');
    else {
      const was = r[key]?.tag;
      r[key] = { ...list[0]!, ...(was && this.runs.every((x) => [x.from, x.to].every((e) => e === r[key] || e?.tag !== was)) ? { tag: was } : {}) };
      this.tie(key === 'from' ? 0 : 1, null);
    }
    this.changed(true);
  }
  private addVia(): void {
    const list = this.picked();
    if (!list) return;
    this.run.via.push(...list.map(viaOf));
    this.changed(true);
  }
  private get run(): Run {
    return this.runs[this.now]!;
  }
  private freshId(): string {
    return String(this.runs.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1);
  }
  /** 고른 줄의 끝을 다른 줄에 붙이거나 뗀다 */
  private tie(k: 0 | 1, t: Tie | null): void {
    const r = this.run;
    const l: [Tie | null, Tie | null] = [r.ties?.[0] ?? null, r.ties?.[1] ?? null];
    l[k] = t;
    if (l[0] || l[1]) r.ties = l;
    else delete r.ties;
    if (t) r[k ? 'to' : 'from'] = null;
  }
  /** 줄의 k쪽 끝 바로 다음 자리에서, 줄 i 위의 가장 가까운 데까지 줄을 따라간 길이(mm). 모르면 null */
  private nearOn(i: number, k: 0 | 1, r = this.run): number | null {
    const next = r.via.length ? placeOf(r.via[k ? r.via.length - 1 : 0]!, r) : (k ? r.from : r.to)?.p;
    const on = this.done[i];
    if (!next || !on) return null;
    const line = splitLine(on.route, 0.01);
    let best = { d: Infinity, s: 0 };
    line.at.forEach((b, n) => {
      if (!n) return;
      const a = line.at[n - 1]!;
      const w = sub(b, a);
      const l2 = w[0] ** 2 + w[1] ** 2 + w[2] ** 2;
      const p = sub(next, a);
      const t = l2 > 0 ? Math.min(1, Math.max(0, (p[0] * w[0] + p[1] * w[1] + p[2] * w[2]) / l2)) : 0;
      const d = len(sub(p, w.map((c) => c * t) as V3));
      if (d < best.d) best = { d, s: line.s[n - 1]! + (line.s[n]! - line.s[n - 1]!) * t };
    });
    return Math.round(best.s * 1e3) / 1e3;
  }
  /** 줄의 이름(사람이 적은 글이면 방향을 가둔다) */
  private title(i: number): string {
    return this.runs[i]!.name ? isolateText(this.runs[i]!.name) : `줄 ${fmtCount(i + 1)}`;
  }
  private get talk(): Talk {
    return talkOf(this.d, this.host.fmt);
  }

  // ───────────────────────── 셈 ─────────────────────────

  private changed(redraw = false): void {
    // 낡은 답은 줄의 차례가 달라졌을 수 있다: 그것으로 그리지 않는다
    this.done = this.got = [];
    this.net = null;
    this.stuck = [];
    nameEnds(this.runs);
    keepRuns(this.d.name, this.runs, this.harness);
    if (redraw) this.draw();
    this.ask();
  }
  /** 지금 넣은 줄들을 묻는다. 앞의 물음이 끝나지 않았으면 그 답이 온 뒤에 마지막 것만 묻는다(칸을 잇달아 고치면 낡은 물음이 쌓인다) */
  private ask(): void {
    const { d, host } = this;
    nameEnds(this.runs);
    const lines = this.runs.map((r) => lineOf(r, this.runs));
    const known = lines.map((l) => (l && sameSpot(l) < 0 ? l : null));
    this.done = this.got = [];
    this.net = null;
    this.stuck = [];
    // 움직여 둔 동안에도 셈은 파일의 자리로 한다. 벌려 둔 것이나 빼는 차례를 보는 동안은 그린 줄이 부품과 어긋나 보인다
    if (this.apart()) return this.say();
    const shown = d.scene.meshes.map((m, i) => (host.isVisible(m.id) ? i : -1)).filter((i) => i >= 0);
    this.left = d.scene.meshes.length - shown.length;
    this.sent = d.scene.meshes.map((m) => m.id);
    this.busy = known.some((l) => l);
    this.say();
    this.again = false;
    if (!this.busy) return;
    if (this.flying) return void (this.again = true);
    this.flying = true;
    const id = (this.id = ++seq);
    const fresh = !this.worker;
    try {
      if (!this.worker) {
        const w = (this.worker = new Worker(new URL('../worker/hose.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-hose' }));
        w.onmessage = ({ data: m }: MessageEvent<HoseAnswer>) => {
          if (this.worker !== w || (m.id && m.id !== this.id)) return;
          if (m.type === 'error') return this.lose(m.message ? failReason(m.message) : GONE);
          this.flying = false;
          if (this.again || !this.busy) return void (this.again && this.ask());
          this.take(m);
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          if (this.worker === w) this.lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE) : '호스와 케이블 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
        };
        w.onmessageerror = () => this.lose(GONE);
      }
      const { harness } = this;
      this.worker.postMessage({ id, type: 'hose', ...(fresh ? { first: { bodies: this.sendable(), names: d.faces!.kinds, mm: this.mm } } : {}), on: shown, lines: known, ...(harness.wires.length ? { net: netAsk(this.runs, harness) } : {}) } satisfies HoseAsk);
    } catch (e) {
      this.lose(failReason(errorText(e)));
    }
  }
  /** 벌렸거나, 움직임을 읽을 수 없게 옮겨 두었는지 */
  private apart(): boolean {
    return !!spread(this.d) && !(this.d.explode === 0 && this.d.move?.carrier);
  }
  private sendable(): HoseBody[] {
    const { d } = this;
    return d.scene.meshes.map((m): HoseBody => {
      const t = d.faces!.tables[d.faces!.tableOf.get(m.id) ?? -1];
      return {
        part: this.part(m.id), positions: m.positions, closed: !!m.closed, ...(m.indices ? { indices: m.indices } : {}), ...(m.normals ? { normals: m.normals } : {}), ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}),
        ...(t ? { table: { triStart: t.triStart, kinds: t.kinds, params: t.params, ...(t.like ? { like: t.like } : {}) } } : {}),
      };
    });
  }
  private lose(why: string): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = this.flying = false;
    this.complain(`줄을 셈하지 못했습니다: ${why}`);
    this.say();
  }
  private take({ lines, stuck, net }: HoseWhole): void {
    this.busy = false;
    [this.done, this.stuck, this.net] = [lines, stuck, net];
    // 가장 가까운 데에 붙이라고 한 끝: 그 줄이 놓였으니 이제 안다
    let found = false;
    for (const r of this.runs) r.ties?.forEach((t, k) => {
      if (!t || t.at !== null) return;
      t.at = this.nearOn(this.runs.findIndex((x) => x.id === t.run), k as 0 | 1, r);
      found ||= t.at !== null;
    });
    if (found) return this.changed(true);
    const titles = this.runs.map((_, i) => this.title(i));
    this.got = this.runs.map((r, i) => (this.done[i] ? judge(r, this.done[i]!, this.talk, (b) => placeName(this.d, this.sent[b]!), titles, bundleOf(net, i)) : null));
    this.say();
  }

  // ───────────────────────── 화면 ─────────────────────────

  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', 'data-key': label, ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  /** 수 하나를 넣는 칸: 길이는 화면 단위로 */
  private field(label: string, kind: 'len' | 'zero' | 'any' | 'share' | 'many', get: () => number | null, put: (v: number | null) => void, empty = true): HTMLElement {
    const f = this.host.fmt;
    const k = kind === 'share' || kind === 'many' ? 1 : f.factor / this.mm;
    const v = get();
    return limitField(label, kind === 'share' ? ' (%)' : kind === 'many' ? '' : f.unit ? ` (${f.unit})` : '', v === null ? '' : fieldNum(Number((v * k).toPrecision(10)), 6), this.wrong, (x) => {
      if (x === null && !empty) return '수를 넣으십시오.';
      if (x !== null && !Number.isFinite(x)) return '수를 넣으십시오.';
      if (x !== null && kind === 'len' && !(x > 0)) return '0보다 큰 수를 넣으십시오.';
      if (x !== null && (kind === 'zero' || kind === 'share') && !(x >= 0)) return '0이거나 그보다 큰 수를 넣으십시오.';
      if (x !== null && kind === 'many' && !(x >= 1 && Number.isInteger(x))) return '1이거나 그보다 큰 정수를 넣으십시오.';
      put(x === null ? null : x / k);
      this.changed();
      return null;
    });
  }
  private draw(): void {
    const held = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    this.el.replaceChildren(
      h('h2', {}, '호스와 케이블'),
      hintLine('두 끝과 지나갈 데를 고르고 지름을 넣으면, 몇으로 끊을지와 급하게 굽거나 닿는 데를 봅니다.'),
      ...(partial(this.d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      ...this.news,
      this.list,
      this.form,
      this.wrong,
      this.told,
      this.wires.el,
      this.ride.el,
      hintLine(STILL_NOTE),
      ...HOSE_LIMITS.map((s) => hintLine(s)),
      hintLine('넣은 줄은 이 브라우저에 파일 이름으로 남습니다.'),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '호스와 케이블을 닫습니다. 넣은 줄은 남습니다.')),
    );
    this.fill();
    this.say();
    if (held) this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }
  /** 끝 하나의 줄 */
  private end(key: 'from' | 'to'): HTMLElement {
    const e = this.run[key];
    const name = key === 'from' ? '첫 끝' : '뒤 끝';
    const { talk: t } = this;
    const KIND = { hole: '구멍', shaft: '원통', flat: '평면' } as const;
    const put = this.button(key === 'from' ? '고른 면을 첫 끝으로' : '고른 면을 뒤 끝으로', () => this.setEnd(key), '3D에서 고른 구멍이나 원통의 벽, 평평한 면을 끝으로 씁니다. 구멍과 원통은 누른 데에 가까운 쪽의 입입니다');
    const flip = e && this.button('반대쪽으로', () => {
      this.run[key] = flipEnd(e);
      this.changed(true);
    }, '구멍이나 원통의 맞은편 입으로 옮기고, 평평한 면은 나가는 쪽을 뒤집습니다');
    flip?.setAttribute('aria-label', key === 'from' ? '첫 끝 반대쪽으로' : '뒤 끝 반대쪽으로');
    const tied = this.run.ties?.[key === 'from' ? 0 : 1] ?? null;
    if (tied) return h('div', { role: 'group', 'aria-label': name }, h('p', { class: 'hint' }, h('b', {}, name), ' ', span('다른 줄에 붙임')), ...this.tieRow(key === 'from' ? 0 : 1, tied), h('div', { class: 'tree-tools' }, put));
    return h('div', { role: 'group', 'aria-label': name },
      h('p', { class: 'hint' }, h('b', {}, name), ' ', ...(e ? [span(KIND[e.kind]), ' · ', fileSpan(e.name), ' · ', h('span', { class: 'num' }, e.p.map((v) => t.n(v)).map((v) => this.host.fmt.num(v, this.host.fmt.places)).join(', ')), ' · ', span('나가는 쪽'), ' ', h('span', { class: 'num' }, this.host.fmt.dir(e.dir))] : [span('고르지 않음')])),
      h('div', { class: 'tree-tools' }, put, ...(flip ? [flip] : [])), ...this.tieRow(key === 'from' ? 0 : 1, null));
  }
  /** 이 끝을 다른 줄의 한 점에 붙이는 칸(628차): 어느 줄의, 첫 끝에서 얼마나 간 데인지 */
  private tieRow(k: 0 | 1, t: Tie | null): HTMLElement[] {
    const others = this.runs.flatMap((r, i) => (i === this.now ? [] : [{ r, i }]));
    if (!others.length) return [];
    const name = k ? '뒤 끝' : '첫 끝';
    const box = selectRow('다른 줄에 붙이기', [['', '붙이지 않음'], ...others.map(({ r, i }): [string, string] => [r.id!, this.title(i)])], t?.run ?? '', (v) => {
      const i = this.runs.findIndex((r) => r.id === v);
      // 처음에는 다음 자리에서 가장 가까운 데에(칸에 보이고, 고칠 수 있다). 아직 모르면 그 줄의 답이 온 뒤에 정한다
      this.tie(k, v ? { run: v, at: this.nearOn(i, k) } : null);
      this.changed(true);
    });
    const el = box.querySelector('select')!;
    el.dataset.key = `tie${k}`;
    el.setAttribute('aria-label', `${name}: 다른 줄에 붙이기`);
    if (!t) return [box];
    const i = this.runs.findIndex((r) => r.id === t.run);
    const at = this.field('그 줄의 첫 끝에서', 'zero', () => (typeof t.at === 'number' ? t.at : t.at === 'from' ? 0 : null), (v) => {
      this.tie(k, { run: t.run, at: v ?? 0 });
    });
    at.querySelector('input')!.dataset.key = `tieAt${k}`;
    const go = (label: string, to: () => Tie['at'] | null, title: string): HTMLButtonElement => {
      const b = this.button(label, () => {
        const v = to();
        if (v === null) return this.complain('이 줄의 다른 쪽 끝이나 지나갈 데를 먼저 정하십시오.');
        this.tie(k, { run: t.run, at: v });
        this.changed(true);
      }, title);
      b.setAttribute('aria-label', `${name}: ${label}`);
      b.dataset.key = `${label}${k}`;
      return b;
    };
    if (t.at === null) return [box, hintLine(this.busy ? '계산 중…' : '가장 가까운 데에 붙입니다. 이 줄의 다른 쪽 끝이나 지나갈 데를 정하면 자리가 나옵니다.')];
    return [box, h('div', { class: 'fit-limits' }, at), ...(t.at === 'to' ? [hintLine('그 줄의 뒤 끝에 붙어 있습니다. 그 줄의 길이가 바뀌어도 뒤 끝을 따라갑니다.')] : []),
      h('div', { class: 'tree-tools' }, go('가장 가까운 데에', () => this.nearOn(i, k), '이 줄의 다음 자리에서 그 줄까지 가장 가까운 데에 붙입니다'), go('그 줄의 첫 끝에', () => 'from', '그 줄이 시작하는 데에 붙입니다'), go('그 줄의 뒤 끝에', () => 'to', '그 줄이 끝나는 데에 붙입니다'))];
  }
  private via(v: Via, i: number): HTMLElement {
    const r = this.run;
    const no = fmtCount(i + 1);
    const at = (k: 0 | 1 | 2): HTMLElement => {
      const x = this.field('XYZ'[k]!, 'any', () => v.p[k], (n) => {
        v.p = v.p.map((c, q) => (q === k ? n! : c)) as V3;
      }, false);
      x.querySelector('input')!.setAttribute('aria-label', `지나갈 데 ${no} ${'XYZ'[k]!}`);
      return x;
    };
    const axis = v.dir && Object.entries(AXES).find(([, a]) => Math.abs(a[0] * v.dir![0] + a[1] * v.dir![1] + a[2] * v.dir![2]) > 1 - 1e-9)?.[0];
    const way = selectRow('지나는 쪽', [['', '정하지 않음(지나갈 점)'], ...(v.dir && !axis ? [['own', '고른 축(클램프)'] as [string, string]] : []), ['x', 'X축(클램프)'], ['y', 'Y축(클램프)'], ['z', 'Z축(클램프)']], v.dir ? (axis ?? 'own') : '', (x) => {
      v.dir = x === 'own' ? v.dir : x ? AXES[x as 'x'] : null;
      this.changed(true);
    });
    way.querySelector('select')!.setAttribute('aria-label', `지나갈 데 ${no}의 쪽`);
    const move = (to: number, label: string, key: string): HTMLButtonElement => {
      const b = this.button(key, () => {
        r.via.splice(i, 1);
        r.via.splice(to, 0, v);
        this.changed(true);
      });
      b.setAttribute('aria-label', label);
      b.disabled = to < 0 || to >= r.via.length;
      return b;
    };
    const cut = this.button('빼기', () => {
      r.via.splice(i, 1);
      this.changed(true);
    });
    cut.setAttribute('aria-label', `지나갈 데 ${no} 빼기`);
    const lift = v.off ? this.field('면에서 띄울 만큼', 'zero', () => v.lift ?? null, (n) => void (v.lift = n)) : null;
    return h('div', { role: 'listitem' },
      h('div', { class: 'prop-row' }, h('span', {}, h('b', { class: 'num' }, no), ' ', span(v.dir ? '클램프' : '지나갈 점'), ' · ', fileSpan(v.name)), h('span', { class: 'tree-tools' }, move(i - 1, `지나갈 데 ${no} 앞으로`, '앞으로'), move(i + 1, `지나갈 데 ${no} 뒤로`, '뒤로'), cut)),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': `지나갈 데 ${no}의 자리` }, at(0), at(1), at(2), ...(lift ? [lift] : [])),
      ...(v.off && (v.lift ?? null) === null ? [hintLine('띄울 만큼을 비워 두면 바깥 지름의 반과 둘 틈을 더한 만큼 띄웁니다.')] : []),
      way);
  }
  /** 고른 줄에 넣은 것 */
  private fill(): void {
    const r = this.run;
    const name = h('input', { type: 'text', class: 'dlg-input', value: r.name, autocomplete: 'off', spellcheck: 'false', maxlength: '60' }) as HTMLInputElement;
    name.addEventListener('change', () => {
      r.name = name.value.trim();
      this.changed();
    });
    const size = (key: 'od' | 'bend' | 'room' | 'spare'): HTMLElement => this.field(NAME[key], key === 'room' ? 'zero' : key === 'spare' ? 'share' : 'len', () => r[key], (v) => void (r[key] = v));
    const grip = (k: 0 | 1): HTMLElement => this.field(k ? NAME.gripB : NAME.gripA, 'zero', () => r.grips[k], (v) => void (r.grips[k] = v));
    const lead = (k: 0 | 1): HTMLElement => this.field(k ? NAME.leadB : NAME.leadA, 'zero', () => r.leads?.[k] ?? null, (v) => {
      const l: [number | null, number | null] = [r.leads?.[0] ?? null, r.leads?.[1] ?? null];
      l[k] = v;
      r.leads = l;
    });
    this.form.replaceChildren(
      h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, span('줄의 이름'), name), this.field(NAME.many, 'many', () => r.many, (v) => void (r.many = v!), false)),
      h('h3', { class: 'fit-kind' }, '두 끝'),
      this.end('from'), this.end('to'),
      h('h3', { class: 'fit-kind' }, '지나갈 데'),
      ...(r.via.length ? [h('div', { role: 'list', 'aria-label': '지나갈 데' }, ...r.via.map((v, i) => this.via(v, i)))] : []),
      h('div', { class: 'tree-tools' }, this.button('고른 면을 지나갈 데로', () => this.addVia(), '구멍이나 원통의 벽을 고르면 그 축을 지나는 클램프로, 평평한 면을 고르면 거기서 띄운 점으로 더합니다')),
      h('h3', { class: 'fit-kind' }, '줄의 값'),
      // 다른 줄에 붙인 끝에는 물리는 데가 없다
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '줄의 값' }, size('od'), size('bend'), size('room'), ...([0, 1] as const).filter((k) => !r.ties?.[k]).map(grip), ...([0, 1] as const).filter((k) => !r.ties?.[k]).map(lead), size('spare')),
      selectRow('굽힘 반지름을 재는 데', Object.entries(BY), r.by, (v) => {
        r.by = v as Run['by'];
        this.changed();
      }, '만든 곳의 표가 어디서 잰 값인지 보십시오. 같은 수라도 안쪽에서 잰 값이 더 넉넉하게 굽으라는 뜻입니다.'),
      hintLine('비워 둔 값이 드는 답은 내지 않습니다. 지름과 굽힘 반지름은 만든 곳의 표에 있습니다.'),
      hintLine(LEAD_NOTE),
    );
  }
  /** 걸리는 것 하나: 누르면 그 자리로 */
  private issue(r: Run, x: Told): HTMLElement {
    const { talk: t } = this;
    const nodes: (Node | string)[] = [span(x.text), ...(x.who ? [' · ', h('b', {}, x.who)] : []), ...(x.s === undefined ? [] : [' · ', span(`첫 끝에서 ${t.near(x.s)}`)])];
    if (!x.at) return h('div', { role: 'listitem', class: 'fit-off' }, ...nodes);
    const b = h('button', { type: 'button', class: 'link-btn', title: '누르면 그 자리를 봅니다' }, ...nodes);
    b.addEventListener('click', () => this.look(r, x));
    return h('div', { role: 'listitem', class: 'fit-off' }, h('div', { class: 'prop-row' }, b));
  }
  /** 답: 줄의 목록과, 고른 줄의 답과, 합 */
  private say(): void {
    const { talk: t } = this;
    const held = this.list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const rows = this.runs.map((r, i) => {
      const v = this.got[i];
      const b = h('button', { type: 'button', class: `link-btn${i === this.now ? ' sel' : ''}`, 'data-key': `run${i}`, 'aria-pressed': String(i === this.now) }, this.title(i));
      b.addEventListener('click', () => {
        this.now = i;
        this.complain('');
        this.draw();
        this.host.drawMarks();
      });
      const cut = this.button('줄 빼기', () => {
        this.runs.splice(i, 1);
        // 뺀 줄에 붙어 있던 끝은 고르지 않은 것이 된다
        for (const x of this.runs) if (x.ties) { x.ties = x.ties.map((q) => (q?.run === r.id ? null : q)) as [Tie | null, Tie | null]; if (!x.ties[0] && !x.ties[1]) delete x.ties; }
        if (!this.runs.length) this.runs = [{ ...newRun(), id: '1' }];
        this.now = Math.min(this.now - (i < this.now ? 1 : 0), this.runs.length - 1);
        this.changed(true);
      });
      cut.setAttribute('aria-label', `줄 ${fmtCount(i + 1)} 빼기`);
      cut.dataset.key = `cut${i}`;
      const bundle = bundleOf(this.net, i);
      const what = (!r.from && !r.ties?.[0]) || (!r.to && !r.ties?.[1]) ? '두 끝을 고르지 않음' : r.ties?.some((q) => q && q.at === null) ? '붙일 자리를 모름' : v?.shared ? (bundle ? (bundle.od === null ? `여러 가닥의 묶음 · 길이 ${t.up(v.long)}` : `여러 가닥의 묶음 Ø${t.up(bundle.od)} · 길이 ${t.up(v.long)}`) : `가지 · 길이 ${t.up(v.long)}`) : v ? (v.cut === null ? `가운데 줄 ${t.up(v.long)}` : `자를 길이 ${t.up(v.cut)}`) : this.busy ? '계산 중…' : '셈하지 못함';
      return h('div', { role: 'listitem', class: v?.bad.length ? 'fit-off' : '' }, h('div', { class: 'prop-row has-vol' }, b, cut), h('div', { class: 'vol-line' }, span(what), ...(r.many > 1 ? [` ×${fmtCount(r.many)}`] : []), ...(v?.bad.length ? [' · ', h('span', { class: 'fit-why' }, `고칠 데 ${fmtCount(v.bad.length)}곳`)] : [])));
    });
    const more = this.button('줄 더하기', () => {
      this.runs.push({ ...newRun(this.run), id: this.freshId() });
      this.now = this.runs.length - 1;
      this.changed(true);
    }, '지름 · 굽힘 반지름 · 둘 틈 · 여유는 지금 줄의 것을 이어받습니다');
    this.list.replaceChildren(h('div', { role: 'list', 'aria-label': '줄' }, ...rows), h('div', { class: 'tree-tools' }, more));
    if (held) this.list.querySelector<HTMLElement>(`[data-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    this.told.replaceChildren(...this.answer());
    this.wires.update();
    this.ride.update();
    this.host.drawMarks();
  }
  private answer(): HTMLElement[] {
    const { talk: t, d } = this;
    const r = this.run;
    const v = this.got[this.now];
    const kids: HTMLElement[] = [h('h3', { class: 'fit-kind' }, '이 줄의 답')];
    const line = lineOf(r, this.runs);
    const same = line ? sameSpot(line) : -1;
    if (this.apart()) kids.push(h('p', { class: 'dlg-error' }, '벌리거나 움직여 둔 부품이 있어 셈하지 않았습니다. 제자리로 돌린 뒤 「다시 셈하기」를 누르십시오.'));
    else if (!line) kids.push(h('p', { class: 'hint', role: 'status' }, '두 끝을 고르면 셈합니다.'));
    else if (same > 0) kids.push(h('p', { class: 'dlg-error', role: 'status' }, same === line.stops.length - 1 ? '뒤 끝이 바로 앞의 자리와 겹칩니다. 지나갈 데를 빼거나 옮기십시오.' : `지나갈 데 ${fmtCount(same)}의 자리가 바로 앞과 겹칩니다. 빼거나 옮기십시오.`));
    else if (!v && this.stuck[this.now]) kids.push(h('p', { class: 'dlg-error', role: 'status' }, STUCK[this.stuck[this.now]!]));
    else if (!v) kids.push(h('p', { class: 'hint', role: 'status' }, this.busy ? '계산 중…' : '셈하지 못했습니다.'));
    else {
      const row = (name: string, value: string | Node, under?: (Node | string)[]): HTMLElement => h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, span(name), typeof value === 'string' ? h('b', { class: 'num' }, value) : value), ...(under ? [h('div', { class: 'vol-line' }, ...under)] : []));
      const near = v.near;
      kids.push(
        h('p', { class: `move-say${v.bad.length ? ' bad' : ''}`, role: 'status' }, h('b', {}, headText(v))),
        ...(v.shared ? [hintLine(bundleOf(this.net, this.now) ? '이 줄은 여러 가닥의 묶음입니다. 자를 길이는 「여러 가닥의 배선」에서 가닥마다 봅니다. 부품까지의 틈은 묶음의 지름으로 재고, 넣은 바깥 지름이 그보다 굵으면(튜브로 감쌌을 때) 그것으로 잽니다.' : '이 줄은 다른 줄에서 갈라져 나온 가지입니다. 자를 길이는 「여러 가닥의 배선」에 가닥을 적으면 가닥마다 나옵니다.')] : []),
        ...v.blank.map((s) => hintLine(s)),
        ...(v.bad.length ? [h('div', { role: 'list', 'aria-label': '고칠 데' }, ...v.bad.map((x) => this.issue(r, x)))] : []),
        h('div', { role: 'list', 'aria-label': '줄의 답' },
          ...(v.cut === null ? [] : [row('자를 길이', t.up(v.cut))]),
          row('가운데 줄의 길이', t.up(v.long), r.via.length ? [span('구간마다'), ' ', h('span', { class: 'num' }, this.done[this.now]!.long.map((x) => t.near(x)).join(' + '))] : undefined),
          row(v.tight.mid ? '가장 작은 반지름(가운데 줄)' : '가장 작은 반지름(굽은 안쪽)', radiusText(v.tight.r, t), Number.isFinite(v.tight.r) ? [span(`구간 ${fmtCount(v.tight.seg + 1)}`)] : undefined),
          ...(near ? [row('가장 가까운 부품', h('b', { class: 'num' }, near.within || near.gap <= 0 ? '닿음' : t.down(near.gap)), [h('b', {}, placeName(d, this.sent[near.body]!)), ' · ', span(`첫 끝에서 ${t.near(near.s)}`), ...(near.rough ? [' · ', span('자유 곡면이라 어림값(실제는 더 멀 수 있음)')] : [])])] : []),
          ...v.clamps.map((c) => row(`클램프 ${fmtCount(c.no)}`, t.near(c.s), [span('첫 끝에서 줄을 따라'), ' · ', fileSpan(c.via.name)]))),
        ...(v.cut === null ? [] : [hintLine(CUT_NOTE)]),
        ...(v.bent ? [h('p', { class: 'dlg-error' }, BENT_NOTE)] : []),
      );
    }
    if (this.left) kids.push(hintLine(`숨긴 바디 ${fmtCount(this.left)}개에 닿는지는 보지 않았습니다.`));
    const sum = totals(this.runs, this.got, t);
    if (this.runs.length > 1 && sum.list.length)
      kids.push(h('h3', { class: 'fit-kind' }, '지름마다 자를 길이의 합'), h('div', { role: 'list', 'aria-label': '지름마다 자를 길이의 합' }, ...sum.list.map((x) => h('div', { role: 'listitem', class: 'prop-row' }, h('span', {}, `Ø${this.host.fmt.num(t.n(x.od), this.host.fmt.places)}`, ` ×${fmtCount(x.many)}`), h('b', { class: 'num' }, `${this.host.fmt.num(x.cut, this.host.fmt.places)}${t.unit ? ` ${t.unit}` : ''}`)))), ...(sum.left ? [hintLine(`자를 길이를 내지 못한 줄 ${fmtCount(sum.left)}개는 넣지 않았습니다.`)] : []));
    const save = (label: string, what: 'pdf' | 'csv' | 'xlsx'): HTMLButtonElement => {
      const b = this.button(label, () => this.save(what));
      b.disabled = !this.got.some((x) => x);
      return b;
    };
    kids.push(h('div', { class: 'tree-tools' }, this.button('다시 셈하기', () => {
      this.complain('');
      this.ask();
    }, '숨기거나 다시 보인 부품을 지금대로 봅니다'), this.button('줄이 다 보이게', () => this.look(r)), save('그림과 표 PDF로 저장', 'pdf'), save('엑셀로 저장', 'xlsx'), save('CSV로 저장', 'csv')));
    return kids;
  }
  private save(what: 'pdf' | 'csv' | 'xlsx' | 'wires'): void {
    const { d, host } = this;
    const source = { d, runs: this.runs.map((r) => ({ ...r })), got: [...this.got], done: [...this.done], left: this.left, ride: this.ride.source(), stuck: [...this.stuck], net: this.net && this.wires.said ? { done: this.net, said: this.wires.said, spare: this.harness.spare } : null, title: (i: number): string => this.title(i), name: (b: number): string => placeName(d, this.sent[b]!) };
    void import('./hosepaper').catch(host.fail?.('호스와 케이블의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.hose !== this) return;
      try {
        await host.saveDxf?.(what === 'csv' ? m.hoseCsv(source, host.fmt) : what === 'wires' ? m.wireCsv(source, host.fmt) : what === 'xlsx' ? await m.hoseXlsx(source, host.fmt) : m.hosePdf(source, host.fmt, host.viewer ?? null));
      } catch (e) {
        if (d.hose === this) host.toast?.([`호스와 케이블을 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return this.done.some((x) => x);
  }
  private erase(): void {
    if (this.drawn) for (const id of Object.values(IDS)) this.host.viewer?.removeMesh?.(id);
    this.drawn = '';
  }
  marks(v: Viewer3d): Annotation3d[] {
    // 움직여 두었으면 그 자세의 줄
    const moved = spread(this.d) ? this.ride.lines() : null;
    const live = !spread(this.d);
    if (moved) return this.posed(v, moved);
    const key = live && this.tagged ? JSON.stringify([this.now, this.runs.map((r) => [r.od, r.bend, r.by]), this.done.map((x) => x && [x.route, x.bad]), this.net?.parts.map((p) => [p.hi, p.lo]), [...this.wires.litParts()]]) : '';
    if (key !== this.drawn) {
      this.erase();
      if (key) this.paint(v);
      this.drawn = key;
    }
    if (!key) return [];
    const scene = (p: V3): V3 => p.map((c) => c / this.mm) as V3;
    // 가닥의 표가 가리키는 끝의 이름과 갈라지는 데(628차)
    const said = this.wires.said;
    const knots = said ? this.net!.knots.flatMap((k, i): Annotation3d[] => {
      const a = k.at[0] && scene(this.onLine(k.at[0].line, k.at[0].s));
      const text = said.knots[i]!;
      return a && v.project(a)?.onScreen ? [{ kind: 'point', a, label: text.own ? isolateText(text.text) : uiTranslate(text.text, screenLanguage()) }] : [];
    }) : [];
    return [...knots, ...this.done.flatMap((x, i): Annotation3d[] => {
      if (!x) return [];
      const q = x.route[Math.floor(x.route.length / 2)]!;
      const r = this.runs[i]!;
      const a = scene(q[0]);
      const bundle = bundleOf(this.net, i);
      // 묶음의 굵기는 토막마다 달라, 그 줄의 이름만
      const od = bundle ? null : r.od;
      // 곡선이 하나뿐이면 첫 끝의 이름과 겹친다: 가운데에
      const at = said ? scene(this.onLine(i, x.long.reduce((n, c) => n + c, 0) / 2)) : a;
      return v.project(at)?.onScreen ? [{ kind: 'point', a: at, label: `${r.name ? this.title(i) : uiTranslate(this.title(i), screenLanguage())}${od === null ? '' : ` Ø${this.host.fmt.num(this.talk.n(od), this.host.fmt.places)}`}` }] : [];
    })];
  }
  /** 그 자세의 줄들: 모자라는 구간은 빨강, 굽힘 반지름을 지킬 수 없는 구간은 주황 */
  private posed(v: Viewer3d, moved: readonly (readonly RideLine[])[]): Annotation3d[] {
    const first = moved.flat()[0]?.at[0];
    const key = first ? `자세 ${JSON.stringify(moved.map((l) => l.map((x) => [x.state, x.at.length, x.at[0], x.at[x.at.length >> 1], x.at[x.at.length - 1]])))}` : '';
    if (key === this.drawn) return [];
    this.erase();
    this.drawn = key;
    if (!first) return [];
    const out: Record<keyof typeof IDS, number[]> = { ok: [], tight: [], hit: [], lit: [] };
    moved.forEach((l, i) => l.forEach(({ at, state }) => {
      const s = [0];
      for (let k = 1; k < at.length; k++) s.push(s[k - 1]! + len(sub(at[k]!, at[k - 1]!)));
      const wide = (this.runs[i]!.od ?? s[s.length - 1]! / 100) / 2;
      tube(out, at.map((p) => sub(p, first)), s, wide, Infinity, () => state);
    }));
    this.put(v, out, first);
    return [];
  }
  /** 줄마다 관으로: 급하게 굽은 데와 가까운 데는 다른 색 */
  private paint(v: Viewer3d): void {
    const first = this.done.find((x) => x)!.route[0]![0];
    const out: Record<keyof typeof IDS, number[]> = { ok: [], tight: [], hit: [], lit: [] };
    const lit = this.wires.litParts();
    const size = Math.max(...this.done.flatMap((x) => (x ? x.route.map((q) => len(sub(q[3], q[0]))) : [])));
    this.done.forEach((x, i) => {
      if (!x) return;
      const r = this.runs[i]!;
      const parts = this.net?.parts.flatMap((p, k) => (p.line === i ? [{ p, k }] : [])) ?? [];
      const used = parts.some(({ p }) => p.wires.length || p.maybe.length);
      // 여러 가닥이 지나면 토막마다 묶음의 지름으로(모르면 적어도 이만한 굵기로)
      const thin = (r.od ?? size / 100) / 2;
      const bits = used ? parts.map(({ p, k }) => { const wide = Math.max(r.od ?? 0, p.hi ?? p.lo) / 2 || thin; const need = this.wires.said?.parts[k]?.need ?? null; return { a: p.a, b: p.b, wide, least: need === null ? wide : need + wide, lit: lit.has(k) }; }) : [{ a: 0, b: Infinity, wide: thin, least: r.bend === null ? thin : r.bend + (r.by === 'in' ? thin : 0), lit: false }];
      const line = splitLine(x.route, Math.max(0.02 * bits.reduce((m, q) => Math.min(m, q.wide), Infinity), 1e-3));
      const bad = (s: number, least: number, bright: boolean): keyof typeof IDS => {
        if (x.bad.some(([a, b]) => s >= a && s <= b)) return 'hit';
        let k = 1;
        while (k < line.s.length - 1 && line.s[k]! < s) k++;
        const [u, w] = [line.on[k - 1]!, line.on[k]!];
        const on = u + ((w - u) * (s - line.s[k - 1]!)) / (line.s[k]! - line.s[k - 1]! || 1);
        const seg = Math.min(x.route.length - 1, Math.floor(on));
        return 1 / curveAt(x.route[seg]!, Math.min(1, on - seg)) < least * (1 - 1e-9) ? 'tight' : bright ? 'lit' : 'ok';
      };
      for (const q of bits) {
        const cut = between(line, q.a, q.b);
        tube(out, cut.at.map((p) => sub(p, first)), cut.s, q.wide, Math.max(q.wide, line.s[line.s.length - 1]! / 200), (s) => bad(s, q.least, q.lit));
      }
    });
    this.put(v, out, first);
  }
  private put(v: Viewer3d, out: Record<keyof typeof IDS, number[]>, first: V3): void {
    for (const k of Object.keys(IDS) as (keyof typeof IDS)[]) {
      if (!out[k].length) continue;
      v.setMesh?.({ id: IDS[k], positions: Float32Array.from(out[k], (c) => c / this.mm), origin: first.map((c) => c / this.mm) as V3, edges: new Float32Array(0), color: [...COLORS[k]], triangleEdges: false, fit: false });
      v.setItemLooks?.([[IDS[k], { opacity: 1, pickable: false }]]);
    }
  }
  /** 줄 하나(또는 그 줄의 한 자리)가 보이게 */
  private look(r: Run, x?: Told): void {
    const { viewer: v } = this.host;
    const done = this.done[this.runs.indexOf(r)];
    if (!v || !done) return;
    const wide = (r.od ?? 10) * 5;
    const pts = x?.at ? [-1, 1].map((k) => x.at!.map((c) => c + k * wide) as V3) : done.route.flat().concat(r.via.map((q) => placeOf(q, r)));
    this.fly(pts);
  }
  /** 그 점들(mm)이 다 보이게 다가간다 */
  private fly(pts: readonly V3[]): void {
    const { viewer: v } = this.host;
    if (!v || !pts.length) return;
    const at = pts.map((p) => p.map((c) => c / this.mm) as V3);
    const box = { min: [0, 1, 2].map((k) => at.reduce((m, p) => Math.min(m, p[k]!), Infinity)) as V3, max: [0, 1, 2].map((k) => at.reduce((m, p) => Math.max(m, p[k]!), -Infinity)) as V3 };
    const cam = v.getCamera();
    void v.flyTo(cameraLooking(cam, cameraBack(cam), box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
  /** 줄 i를 따라 s만큼 간 점(mm) */
  private onLine(i: number, s: number): V3 {
    const on = this.done[i];
    return on ? alongLine(splitLine(on.route, 0.05), s) : [0, 0, 0];
  }
  /** 토막들이 보이게 */
  private lookAt(parts: readonly number[]): void {
    this.fly(parts.flatMap((k) => { const p = this.net?.parts[k]; const on = p && this.done[p.line]; return on ? between(splitLine(on.route, 1), p.a, p.b).at : []; }));
  }
}
/** 곧은 토막들로 나눈 줄의 a ~ b만 */
function between(line: Line, a: number, b: number): { at: V3[]; s: number[] } {
  const end = line.s[line.s.length - 1]!;
  const [lo, hi] = [Math.min(end, Math.max(0, a)), Math.min(end, b)];
  const mid = line.s.flatMap((s, k) => (s > lo && s < hi ? [k] : []));
  return { at: [alongLine(line, lo), ...mid.map((k) => line.at[k]!), alongLine(line, hi)], s: [lo, ...mid.map((k) => line.s[k]!), hi] };
}
const LOST = '이 파일에서 그 면을 찾지 못했습니다. 다시 고르십시오.';

/** 점들을 잇는 열두 모 관. 토막마다 kind가 고른 데에 넣고, 긴 토막은 step마다 나눈다. 두 끝은 막는다 */
function tube<K extends string>(out: Record<K, number[]>, at: readonly V3[], s: readonly number[], r: number, step: number, kind: (s: number) => K): void {
  const pts: V3[] = [];
  const long: number[] = [];
  at.forEach((p, i) => {
    if (i) {
      const many = Math.ceil((s[i]! - s[i - 1]!) / step);
      for (let k = 1; k < many; k++) {
        pts.push(p.map((c, q) => at[i - 1]![q]! + ((c - at[i - 1]![q]!) * k) / many) as V3);
        long.push(s[i - 1]! + ((s[i]! - s[i - 1]!) * k) / many);
      }
    }
    pts.push([...p]);
    long.push(s[i]!);
  });
  const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const way = pts.map((_, i) => unit(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)));
  let x = unit(cross(way[0]!, Math.abs(way[0]![0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const rings = pts.map((p, i) => {
    // 앞 고리의 축을 지금 쪽에 눕힌다: 관이 꼬여 보이지 않는다
    const k = dot(x, way[i]!);
    x = unit([x[0] - k * way[i]![0], x[1] - k * way[i]![1], x[2] - k * way[i]![2]]);
    const y = cross(way[i]!, x);
    return Array.from({ length: 12 }, (_, j): V3 => { const [c, q] = [r * Math.cos((j * Math.PI) / 6), r * Math.sin((j * Math.PI) / 6)]; return [0, 1, 2].map((n) => p[n]! + x[n]! * c + y[n]! * q) as V3; });
  });
  for (let i = 1; i < rings.length; i++) {
    const to = out[kind((long[i - 1]! + long[i]!) / 2)];
    for (let j = 0; j < 12; j++) {
      const [a, b, c, e] = [rings[i - 1]![j]!, rings[i - 1]![(j + 1) % 12]!, rings[i]![(j + 1) % 12]!, rings[i]![j]!];
      to.push(...a, ...b, ...c, ...a, ...c, ...e);
    }
  }
  for (const [ring, p, back, k] of [[rings[0]!, pts[0]!, true, long[0]!], [rings[rings.length - 1]!, pts[pts.length - 1]!, false, long[long.length - 1]!]] as const) for (let j = 0; j < 12; j++) out[kind(k)].push(...p, ...(back ? ring[(j + 1) % 12]! : ring[j]!), ...(back ? ring[j]! : ring[(j + 1) % 12]!));
}
