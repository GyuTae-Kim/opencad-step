/**
 * 두께와 구배(596차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 누른 때 고른 부품의 바디마다 두께나 빼기 구배를 워커(mold.worker.ts)로 재어, 가장 얇은 데와 두꺼운 데 ·
 * 한계를 벗어난 자리 · 빠지지 않는 면을 줄로 보이고 3D에 칠한다.
 *
 * - 한계와 구배는 사용자가 넣은 것만 쓴다. 재료마다 권하는 두께는 적지 않는다
 * - 칠: 잰 바디를 그대로 덮는 그물(moldpaint.ts)을 얹고 바디는 보이지 않게만 둔다(불투명도 0). 누르기 · 측정 · 면 고르기는 바디가 받는다. 부품을 숨기면 함께 숨고, 분해해 벌리면 칠을 거둔다
 * - 줄을 누르면 그 자리로 다가가고, 두께는 잰 자리와 맞은편을 잇는 선을, 구배는 그 면을 강조한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { fieldNum, sceneMm } from './display';
import { meshById, selectionItemIds, type StepDoc } from './doc';
import { h, once } from './dom';
import type { DraftFace } from './draft';
import type { FileNote } from './facedxf';
import { faceKindLabel } from './faces';
import { type FindHost, hintLine, limitField } from './findgroup';
import { fmtCount } from './format';
import type { Hi } from './hipaint';
import type { LookInput } from './looks';
import type { MoldAsk, MoldBody, MoldRequest, MoldResponse } from './moldask';
import { bared, cover } from './moldpaint';
import type { PanelHost } from './panel';
import { growList, pairKeys, placeName } from './panelview';
import { errorText, failReason } from './protocol';
import { cameraLooking } from './viewhelp';
import type { Spot } from './wall';
import type { WallShape } from './wallbody';
import { warningNodes } from './warnparts';

export type MoldHost = PanelHost &
  Partial<Pick<FindHost, 'saveDxf' | 'fail' | 'isolated' | 'isolateSelection' | 'unisolate'>> & {
    readonly viewer: Viewer3d | null;
    applyLooks?(): void;
    paint?(h: Hi): void;
  };

type V3 = [number, number, number];
type Dir = 'x' | 'y' | 'z' | 'pick';
/** 넣은 것(길이는 장면 단위, 각은 도). 문서를 바꿔도 이 창에서 기억하지 않는다 */
export interface MoldAsked {
  what: 'wall' | 'draft';
  by: 'ball' | 'ray';
  thin: number | null;
  thick: number | null;
  dir: Dir;
  /** 고른 면이나 모서리에서 받은 방향과 그 이름 */
  along: { v: V3; name: string } | null;
  angle: number | null;
}
/** 잰 바디: 그물 id와 답 */
export interface MoldPart {
  id: string;
  got: MoldBody | null;
}
const AXES: Record<Exclude<Dir, 'pick'>, V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
/** 그 자리를 알리는 선 */
const LINE = { color: [0, 0.54, 0.66, 1], width: 4, hidden: 0.6 } as const;
const coverId = (id: string): string => `mold-${id}`;

/** 구배의 판정: 면마다 하나(걸린 데가 있으면 걸림, 모자란 데가 있으면 모자람) */
export type Verdict = 'hook' | 'lack' | 'up' | 'down' | 'both';
/** 걸린 데가 있는지: 넓이의 만분의 일보다 작은 것은 경계를 나눈 몫이다 */
export const verdictOf = (f: DraftFace): Verdict => (f.hook > 1e-4 * f.area ? 'hook' : f.short ? 'lack' : f.lo > 0 ? 'up' : f.hi < 0 ? 'down' : 'both');
export const VERDICT: Record<Verdict, string> = { hook: '뒤로 걸림', lack: '구배가 모자람', up: '빼는 쪽으로 빠짐', down: '반대쪽으로 빠짐', both: '두 쪽으로 나뉘어 빠짐' };

/** 문서의 바디 하나를 워커가 읽는 꼴로. 닫힌 입체가 아니거나 면 표가 없으면 null */
export function shapeOf(d: Pick<StepDoc, 'scene' | 'faces'>, id: string): WallShape | null {
  const m = meshById(d.scene, id);
  const f = d.faces?.tables[d.faces.tableOf.get(id) ?? -1];
  if (!m?.closed || !f) return null;
  return {
    positions: m.positions, ...(m.indices ? { indices: m.indices } : {}), ...(m.normals instanceof Float32Array ? { normals: m.normals } : {}),
    triStart: f.triStart, kinds: f.kinds, ...(f.like ? { like: f.like } : {}), params: f.params, faceNames: d.faces!.kinds,
    ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}),
  };
}

export class MoldView {
  readonly el = h('section', { class: 'prop-group mold' });
  private asked: MoldAsked = { what: 'wall', by: 'ball', thin: null, thick: null, dir: 'z', along: null, angle: null };
  private ids: string[] = [];
  private open = 0;
  private worker: Worker | null = null;
  private seq = 0;
  private parts: MoldPart[] = [];
  private painted: string[] = [];
  private at = '';
  private readonly out = h('div', {});
  private readonly form = h('div', {});
  private readonly shown = new WeakMap<MoldPart[], number>();

  constructor(private readonly d: StepDoc, private readonly host: MoldHost, private readonly gone: () => void) {
    this.el.append(h('h2', {}, '두께와 구배'), this.form, this.out);
    this.el.addEventListener('keydown', pairKeys);
  }

  /** 지금 고른 부품으로 다시 잰다(고른 것이 없으면 바디가 하나뿐인 문서만) */
  start(): void {
    const { d } = this;
    const all = d.scene.meshes.map((m) => m.id);
    const chosen = selectionItemIds(d).filter((id) => all.includes(id));
    const ids = chosen.length ? chosen : all.length === 1 ? all : [];
    this.stop();
    this.clear();
    if (!ids.length) {
      this.ids = [];
      this.form.replaceChildren();
      this.tell('잴 부품을 고른 뒤 다시 누르십시오.', false);
      return;
    }
    // 다른 부품만 보이게 해 둔 채로는 칠한 것이 보이지 않는다
    if (this.host.isolated && ids.some((id) => !d.vis.on(id))) this.host.unisolate?.();
    this.ids = ids.filter((id) => shapeOf(d, id));
    this.open = ids.length - this.ids.length;
    this.draw();
    this.run();
  }

  /** 워커를 끝내고 칠을 거둔다(문서를 바꾸거나 묶음을 닫을 때) */
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
  }
  private close(): void {
    this.stop();
    this.clear();
    this.gone();
  }

  // ───────────────────────── 재기 ─────────────────────────

  private direction(): V3 | null {
    const { dir, along } = this.asked;
    return dir === 'pick' ? (along?.v ?? null) : AXES[dir];
  }
  /** 고른 면의 법선(굽은 면은 축)이나 고른 모서리의 방향 */
  private picked(): MoldAsked['along'] {
    const { face, edge } = this.d;
    const v = face ? (face.normal ?? face.axis) : edge ? (edge.axis ?? (edge.kind === 'line' ? (edge.ends[1].map((c, k) => c - edge.ends[0][k]!) as V3) : undefined)) : undefined;
    const l = v ? Math.hypot(...v) : 0;
    if (!v || !(l > 0)) return null;
    return { v: v.map((c) => c / l) as V3, name: face ? (face.normal ? '고른 면에 수직' : '고른 면의 축') : edge!.axis ? '고른 원의 축' : '고른 모서리를 따라' };
  }

  private run(): void {
    const { d, asked } = this;
    this.stop();
    this.clear();
    const dir = this.direction();
    if (!this.ids.length) return this.tell('닫힌 입체가 아니라서 안과 밖을 가를 수 없습니다. 두께와 구배를 재지 않았습니다.', false);
    if (asked.what === 'draft' && !dir) return this.tell('평평한 면이나 곧은 모서리를 고른 뒤 방향을 다시 고르십시오.', false);
    const unit = sceneMm(d.scene.units);
    const ask: MoldAsk = asked.what === 'wall' ? { what: 'wall', by: asked.by, thin: asked.thin, thick: asked.thick } : { what: 'draft', dir: dir!, limit: asked.angle };
    const id = ++this.seq;
    const now = h('span', {});
    const stop = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    stop.addEventListener('click', once(() => {
      this.stop();
      this.tell('재기를 멈췄습니다.', false);
    }));
    this.out.replaceChildren(h('p', { class: 'hint', role: 'status' }, h('span', {}, '재는 중…'), ' ', now), h('div', { class: 'tree-tools' }, stop));
    const lost = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = new Worker(new URL('../worker/mold.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-mold' });
      this.worker = w;
      const end = (run: () => void): void => {
        if (this.worker !== w) return;
        this.stop();
        run();
      };
      w.onmessage = (ev: MessageEvent<MoldResponse>) => {
        const m = ev.data;
        if (this.worker !== w || (m.id && m.id !== id)) return;
        if (m.type === 'progress') now.textContent = `${Math.min(99, Math.floor(m.done * 100))}%`;
        else if (m.type === 'mold') end(() => this.done(m.bodies));
        else end(() => this.tell(m.message ? failReason(m.message) : lost));
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        end(() => this.tell('message' in ev ? (ev.message ? failReason(ev.message) : lost) : '두께와 구배 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'));
      };
      w.onmessageerror = () => end(() => this.tell(lost));
      w.postMessage({ id, shapes: this.ids.map((x) => shapeOf(d, x)!), mm: Number.isFinite(unit) ? unit : 1, ...ask } satisfies MoldRequest);
    } catch (e) {
      this.tell(failReason(errorText(e)));
    }
  }
  private tell(why: string, bad = true): void {
    const again = h('button', { type: 'button', class: 'btn small' }, '다시 재기');
    again.addEventListener('click', once(() => (this.ids.length ? this.run() : this.start())));
    this.out.replaceChildren(h('p', { class: 'hint', role: bad ? 'alert' : 'status' }, ...(bad ? [h('span', {}, '재지 못했습니다:'), ' '] : []), ...warningNodes(why, true)), h('div', { class: 'tree-tools' }, again, this.closer()));
  }
  private closer(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small' }, '결과 지우기');
    b.addEventListener('click', once(() => this.close()));
    return b;
  }
  private done(bodies: readonly (MoldBody | null)[]): void {
    this.parts = this.ids.map((id, i) => ({ id, got: bodies[i] ?? null }));
    this.cover();
    this.result(true);
  }

  // ───────────────────────── 칠 ─────────────────────────

  private cover(): void {
    const v = this.host.viewer;
    if (!v) return;
    this.painted = [];
    for (const { id, got } of this.parts) {
      const m = meshById(this.d.scene, id);
      const paint = got?.wall?.paint ?? got?.draft?.paint;
      // 한계 안의 것뿐이면 덮을 것이 없다
      if (!m || !paint || !(paint.part.length || paint.kind.some(Boolean))) continue;
      v.setMesh(cover(m, paint, coverId(id), got!.wall ? 'wall' : 'draft'));
      v.setItemLooks([[coverId(id), { opacity: 1, pickable: false }]]);
      this.painted.push(id);
    }
    this.host.applyLooks?.();
    this.follows();
  }
  private clear(): void {
    const v = this.host.viewer;
    const had = this.painted;
    this.painted = [];
    for (const id of had) {
      v?.removeMesh(coverId(id));
      v?.setItemPickOpaque(id, false);
    }
    if (had.length) this.host.applyLooks?.();
    if (this.at) this.host.paint?.({});
    this.at = '';
  }
  /** 바디의 겉모습(app.ts applyLooks): 칠이 덮은 바디는 보이지 않게만 둔다 */
  looks(inp: LookInput): LookInput {
    return this.d.explode > 0 ? inp : bared(inp, this.painted);
  }
  /** 부품을 숨기거나 분해하면 칠도(app.ts applyVisibility) */
  follows(): void {
    const v = this.host.viewer;
    const on = !(this.d.explode > 0);
    for (const id of this.painted) {
      v?.setItemVisible(coverId(id), on && this.d.vis.on(id));
      v?.setItemPickOpaque(id, on);
    }
  }

  // ───────────────────────── 그리기 ─────────────────────────

  /** 수 꼴이 바뀌면(제품 탭을 다시 그릴 때) 값도 다시 적는다 */
  redraw(): void {
    if (!this.ids.length) return;
    const active = document.activeElement;
    if (!this.el.contains(active)) this.draw();
    if (this.parts.length && !this.worker) this.result(false);
  }

  private select<T extends string>(label: string, list: readonly (readonly [T, string])[], now: T, set: (v: T) => void): HTMLElement {
    const s = h('select', { class: 'dlg-select' }, ...list.map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;
    s.value = now;
    s.addEventListener('change', () => set(s.value as T));
    return h('label', { class: 'fit-field' }, h('span', {}, label), s);
  }
  private draw(): void {
    const { asked, d } = this;
    const f = this.host.fmt;
    const names = [...new Set(this.ids.map((id) => placeName(d, id)))];
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const change = (x: Partial<MoldAsked>): void => {
      Object.assign(this.asked, x);
      this.run();
    };
    const size = (label: string, key: 'thin' | 'thick'): HTMLElement =>
      limitField(label, f.unit ? ` (${f.unit})` : '', asked[key] === null ? '' : fieldNum(asked[key]! * f.factor, Math.max(6, f.places)), wrong, (v) => {
        if (v !== null && !(v > 0)) return '한계는 0보다 큰 수입니다. 비우면 가리지 않습니다.';
        const next = v === null ? null : v / f.factor;
        const [thin, thick] = key === 'thin' ? [next, asked.thick] : [asked.thin, next];
        if (thin !== null && thick !== null && thin >= thick) return '얇은 한계가 두꺼운 한계보다 작아야 합니다.';
        if (next !== asked[key]) change({ [key]: next });
        return null;
      });
    const what = this.select('재는 것', [['wall', '두께'], ['draft', '빼기 구배']], asked.what, (v) => {
      this.asked.what = v;
      this.draw();
      this.form.querySelector<HTMLElement>('select')?.focus({ preventScroll: true });
      this.run();
    });
    const rest =
      asked.what === 'wall'
        ? [this.select('재는 법', [['ball', '들어가는 공'], ['ray', '면에 수직으로']], asked.by, (by) => change({ by })), size('얇은 한계', 'thin'), size('두꺼운 한계', 'thick')]
        : [
            this.select('빼는 방향', [['x', 'X'], ['y', 'Y'], ['z', 'Z'], ['pick', '고른 면이나 모서리']], asked.dir, (dir) => change({ dir, along: dir === 'pick' ? this.picked() : null })),
            limitField('가장 작은 구배', ' (°)', asked.angle === null ? '' : fieldNum(asked.angle, 6), wrong, (v) => {
              if (v !== null && !(v > 0 && v < 90)) return '구배는 0°보다 크고 90°보다 작은 각입니다. 비우면 0°인 면만 가립니다.';
              if (v !== asked.angle) change({ angle: v });
              return null;
            }),
          ];
    this.form.replaceChildren(
      hintLine(h('span', {}, names.length > 1 ? `고른 부품 ${fmtCount(names.length)}종` : names[0]!), ' · ', h('span', {}, `바디 ${fmtCount(this.ids.length)}개`)),
      ...(this.open && this.ids.length ? [hintLine(`닫힌 입체가 아닌 바디 ${fmtCount(this.open)}개는 재지 않습니다.`)] : []),
      ...(this.ids.length ? [h('div', { class: 'fit-limits', role: 'group', 'aria-label': '재는 법과 한계' }, what, ...rest), wrong] : []),
    );
  }

  /** 3D의 칠과 같은 색(styles.css — 값은 moldpaint.ts COLORS)의 견본과 그 뜻 */
  private key(kind: 'thin' | 'thick' | Exclude<Verdict, 'both'>, text: string): HTMLElement {
    return h('p', { class: `mold-key ${kind}` }, h('span', {}, text));
  }
  private result(fresh: boolean): void {
    const { asked } = this;
    const kids = asked.what === 'wall' ? this.walls(fresh) : this.drafts(fresh);
    const tools = h('div', { class: 'tree-tools' });
    const csv = h('button', { type: 'button', class: 'btn small' }, 'CSV로 저장');
    csv.addEventListener('click', once(() => this.save()));
    const again = h('button', { type: 'button', class: 'btn small', title: '지금 고른 부품으로 다시 잽니다' }, '고른 부품으로 다시 재기');
    again.addEventListener('click', once(() => this.start()));
    tools.append(csv, again, this.closer());
    this.out.replaceChildren(...kids, tools);
  }
  private save(): void {
    const { d, parts, host } = this;
    const again = host.fail?.('두께와 구배 저장 기능을 받지 못했습니다.', () => this.save());
    void import('./moldpaper').catch(again).then((m) => {
      if (m && d.mold === this) void host.saveDxf?.(m.moldCsv(d, { ...this.asked }, parts, host.fmt));
    });
  }

  /** 면의 이름: STEP 번호와 종류 */
  faceName(id: string, f: number): string {
    const t = this.d.faces!.tables[this.d.faces!.tableOf.get(id)!]!;
    return `면 #${t.stepIds[f] ?? 0}`;
  }
  private faceKind(id: string, f: number): string {
    const { faces } = this.d;
    return faceKindLabel(faces!.kinds[faces!.tables[faces!.tableOf.get(id)!]!.kinds[f]!] ?? 'unknown');
  }

  private row(label: string, head: (Node | string)[], under: (Node | string)[][], off: boolean, go: () => void): HTMLElement {
    const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, title: '누르면 그 자리로 갑니다.' }, ...head);
    const mark = (): void => {
      this.out.querySelectorAll<HTMLElement>('[data-pair]').forEach((x) => {
        const on = x.dataset.pair === this.at;
        x.classList.toggle('sel', on);
        if (on) x.setAttribute('aria-current', 'true');
        else x.removeAttribute('aria-current');
      });
    };
    if (label === this.at) {
      b.classList.add('sel');
      b.setAttribute('aria-current', 'true');
    }
    b.addEventListener('click', () => {
      this.at = label;
      go();
      mark();
    });
    return h('div', { role: 'listitem', class: off && 'fit-off' }, h('div', { class: 'prop-row' }, b), h('div', { class: 'vol-line' }, ...under.flatMap((q, i) => (i ? [' · ', ...q] : q))));
  }

  private walls(fresh: boolean): HTMLElement[] {
    const f = this.host.fmt;
    const { thin, thick, by } = this.asked;
    const got = this.parts.flatMap((p) => (p.got?.wall ? [{ id: p.id, w: p.got.wall }] : []));
    const best = (k: 'thinnest' | 'thickest'): { id: string; s: Spot } | null => got.reduce<{ id: string; s: Spot } | null>((m, { id, w }) => (w[k] && (!m || (k === 'thinnest' ? w[k]!.d < m.s.d : w[k]!.d > m.s.d)) ? { id, s: w[k]! } : m), null);
    const line = (id: string, s: Spot, head: string, off: boolean, k: string): HTMLElement =>
      this.row(k, [h('span', {}, head), ' ', h('b', { class: 'num' }, f.len(s.d))], [
        [h('span', {}, s.f === s.g ? this.faceName(id, s.f) : `${this.faceName(id, s.f)} ↔ ${this.faceName(id, s.g)}`)],
        ...(s.sharp ? [[h('span', {}, '두 면이 만나는 날이라 끝에서 0입니다')]] : []),
        ...(s.area === undefined ? [] : [[h('span', {}, `넓이 ${f.area(s.area)}`)]]),
      ], off, () => this.goSpot(s));
    const [a, z] = [best('thinnest'), best('thickest')];
    const some = (k: 'thin' | 'thick'): { id: string; s: Spot }[] => got.flatMap(({ id, w }) => w[k].map((s) => ({ id, s }))).sort((p, q) => (k === 'thin' ? p.s.d - q.s.d : q.s.d - p.s.d));
    const [low, high] = [some('thin'), some('thick')];
    const say = [thin === null ? '' : low.length ? `얇은 한계보다 얇은 자리 ${fmtCount(low.length)}곳` : '얇은 한계보다 얇은 자리가 없습니다.', thick === null ? '' : high.length ? `두꺼운 한계보다 두꺼운 자리 ${fmtCount(high.length)}곳` : '두꺼운 한계보다 두꺼운 자리가 없습니다.'];
    if (fresh) this.host.say?.(say.find(Boolean) ?? '두께를 쟀습니다.');
    const list = (title: string, all: { id: string; s: Spot }[], head: string, k: string): HTMLElement[] =>
      all.length ? [h('h3', { class: 'fit-kind' }, title), ...growList(this.parts, this.shown, 100, all, h('div', { role: 'list', 'aria-label': title }), (x) => line(x.id, x.s, head, true, `${k}${all.indexOf(x)}`), (n) => `그 밖 ${fmtCount(all.length - n)}줄은 목록에 넣지 않았습니다.`)] : [];
    return [
      h('div', { role: 'list', 'aria-label': '가장 얇은 데와 두꺼운 데' }, ...(a ? [line(a.id, a.s, '가장 얇은 자리', false, 'a')] : []), ...(z ? [line(z.id, z.s, '가장 두꺼운 자리', false, 'z')] : [])),
      ...(thin === null && thick === null ? [hintLine('한계를 넣으면 벗어난 자리를 3D에 칠하고 줄로 보입니다. 알맞은 두께는 재료와 공정에 따라 달라 앱이 정하지 않습니다.')] : []),
      ...(say[0] ? [low.length ? this.key('thin', say[0]) : hintLine(say[0])] : []),
      ...(say[1] ? [high.length ? this.key('thick', say[1]) : hintLine(say[1])] : []),
      ...list('얇은 자리', low, '두께', 'l'),
      ...list('두꺼운 자리', high, '두께', 'h'),
      hintLine(by === 'ball' ? '얇은 데는 맞은편 면에 닿을 때까지 키운 공, 두꺼운 데는 어느 면에도 걸리지 않는 가장 큰 공의 지름입니다.' : '면에 수직으로 들어가 맞은편으로 나올 때까지의 길이입니다. 판의 좁은 옆면에서는 판의 길이가 나옵니다.'),
      hintLine('두 면이 60°보다 벌어져 만나는 모서리는 얇은 벽으로 보지 않습니다. 식이 없는 굽은 면은 화면의 삼각형으로 재어 조금 어긋날 수 있습니다.'),
    ];
  }

  private drafts(fresh: boolean): HTMLElement[] {
    const f = this.host.fmt;
    const { angle, dir, along } = this.asked;
    const all = this.parts.flatMap((p) => (p.got?.draft ? p.got.draft.faces.map((x) => ({ id: p.id, x, v: verdictOf(x) })) : []));
    const of = (v: Verdict): typeof all => all.filter((x) => x.v === v);
    const deg = (v: number): string => `${f.num(v, 2)}°`;
    const range = (x: DraftFace): string => (Math.abs(x.hi - x.lo) < 0.005 ? deg((x.lo + x.hi) / 2) : `${deg(x.lo)} ~ ${deg(x.hi)}`);
    const [hook, lack] = [of('hook').sort((p, q) => q.x.hook - p.x.hook), of('lack').sort((p, q) => q.x.area - p.x.area)];
    const say = hook.length ? `뒤로 걸린 면 ${fmtCount(hook.length)}개` : '뒤로 걸린 면이 없습니다.';
    if (fresh) this.host.say?.(say);
    const line = (q: (typeof all)[number], l: typeof all, k: string): HTMLElement => {
      const { x } = q;
      const under = [
        [h('span', {}, `구배 ${range(x)}`)],
        ...(k === 'h' ? [[h('span', {}, `걸린 넓이 ${f.area(x.hook)}`)]] : x.lack > 0 && x.lack < x.area * 0.999 ? [[h('span', {}, `모자란 넓이 ${f.area(x.lack)}`)]] : []),
        [h('span', {}, `넓이 ${f.area(x.area)}`)],
        ...(x.approx ? [[h('span', {}, '삼각형으로 잰 값')]] : []),
      ];
      return this.row(`${k}${l.indexOf(q)}`, [this.faceName(q.id, x.f), ' ', h('span', {}, this.faceKind(q.id, x.f))], under, true, () => this.goFace(q.id, x));
    };
    const list = (title: string, l: typeof all, k: string): HTMLElement[] =>
      l.length ? [h('h3', { class: 'fit-kind' }, title), ...growList(this.parts, this.shown, 100, l, h('div', { role: 'list', 'aria-label': title }), (q) => line(q, l, k), (n) => `그 밖 ${fmtCount(l.length - n)}줄은 목록에 넣지 않았습니다.`)] : [];
    const blind = this.parts.reduce((m, p) => Math.max(m, p.got?.draft?.blind ?? 0), 0);
    const both = of('both').length;
    return [
      ...(dir === 'pick' && along ? [hintLine(h('span', {}, along.name), ` (${along.v.map((c) => f.num(c, 3)).join(f.sep)})`)] : []),
      hook.length ? this.key('hook', say) : hintLine(say),
      ...(lack.length ? [this.key('lack', angle === null ? `빼는 방향과 나란한(0°) 데가 있는 면 ${fmtCount(lack.length)}개` : `구배가 모자란 면 ${fmtCount(lack.length)}개`)] : []),
      this.key('up', `빼는 쪽으로 빠지는 면 ${fmtCount(of('up').length)}개`),
      this.key('down', `반대쪽으로 빠지는 면 ${fmtCount(of('down').length)}개`),
      ...(both ? [hintLine(`두 쪽으로 나뉘어 빠지는 면 ${fmtCount(both)}개`)] : []),
      ...list('뒤로 걸린 면', hook, 'h'),
      ...list(angle === null ? '0°인 데가 있는 면' : '구배가 모자란 면', lack, 'k'),
      hintLine('각은 빼는 방향과 나란한 면이 0°, 빼는 쪽을 보는 면이 90°, 반대쪽을 보는 면이 −90°입니다. 필요한 구배는 앱이 정하지 않습니다.'),
      hintLine(`뒤로 걸린 데는 그 바디의 다른 살이 빠질 길을 막은 자리입니다. ${f.len(blind)}보다 얕게 걸린 것은 찾지 못합니다.`),
    ];
  }

  // ───────────────────────── 자리로 가기 ─────────────────────────

  /** 잰 부품만 보이게 하고(다른 부품에 가리지 않게) 그 자리로 다가간다. look은 그 자리에서 눈으로 가는 방향 */
  private fly(at: V3, look: V3, half: number, old: NonNullable<Hi['old']>): void {
    const { host, d } = this;
    const v = host.viewer;
    if (d.scene.meshes.some((m) => this.ids.includes(m.id) !== d.vis.on(m.id))) {
      if (host.isolated) host.unisolate?.();
      const names = [...new Set(this.ids.map((id) => placeName(d, id)))];
      host.selectItems(this.ids, names.length > 1 ? `고른 부품 ${fmtCount(names.length)}종` : names[0]!);
      host.isolateSelection?.('hide');
    }
    host.paint?.({ old });
    if (!v || d.explode > 0) return;
    const box = { min: at.map((c) => c - half) as V3, max: at.map((c) => c + half) as V3 };
    void v.flyTo(cameraLooking(v.getCamera(), look, box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
  /** 잰 부품들의 크기(장면 단위) */
  private size(): number {
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const { got } of this.parts)
      for (const p of got?.box ?? [])
        for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, p[k]!), Math.max(hi![k]!, p[k]!)];
    return hi![0] >= lo![0] ? Math.hypot(hi![0] - lo![0], hi![1] - lo![1], hi![2] - lo![2]) : 1;
  }
  private goSpot(s: Spot): void {
    const w = s.p.map((c, k) => c - s.q[k]!) as V3;
    const l = Math.hypot(...w);
    const dir = (l > 0 ? w.map((c) => c / l) : s.look) as V3;
    // 잰 선을 두 자리의 밖으로 내밀어 겉에서도 보이게
    const over = Math.max(0.12 * l, 0.02 * this.size());
    const segs = Float32Array.from([...dir.map((c, k) => w[k]! + c * over), ...dir.map((c) => -c * over)]);
    this.fly(s.p, s.look, Math.max(4 * s.d, 0.15 * this.size()), { segs, origin: s.q, ...LINE });
  }
  private goFace(id: string, x: DraftFace): void {
    const t = this.d.faces!.tables[this.d.faces!.tableOf.get(id)!]!;
    // 면의 테두리를 강조한다(칠을 가리지 않게)
    const segs = rimOf(meshById(this.d.scene, id)!, t.triStart[x.f]!, t.triStart[x.f + 1]!, x.p);
    this.fly(x.p, x.look, Math.min(0.6 * this.size(), Math.max(0.8 * Math.sqrt(x.area), 0.15 * this.size())), { segs, origin: x.p, ...LINE });
  }
}

/** 삼각형 [from, to)의 테두리 선분(세계, o에서 잰 것) */
function rimOf(m: NonNullable<ReturnType<typeof meshById>>, from: number, to: number, o: V3): Float32Array {
  const M = m.matrix;
  const at = (v: number): V3 => {
    const [x, y, z] = [0, 1, 2].map((c) => m.positions[v * 3 + c]! + (m.origin?.[c] ?? 0)) as V3;
    return (M ? [0, 1, 2].map((c) => M[c]! * x + M[4 + c]! * y + M[8 + c]! * z + M[12 + c]! - o[c]!) : [x - o[0], y - o[1], z - o[2]]) as V3;
  };
  const edges = new Map<string, [V3, V3] | null>();
  for (let t = from; t < to; t++) {
    const p = [0, 1, 2].map((i) => at(m.indices ? m.indices[t * 3 + i]! : t * 3 + i));
    const k = p.map((q) => q.map((c) => c.toFixed(5)).join());
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const key = k[i]! < k[j]! ? `${k[i]}/${k[j]}` : `${k[j]}/${k[i]}`;
      edges.set(key, edges.has(key) ? null : [p[i]!, p[j]!]);
    }
  }
  return Float32Array.from([...edges.values()].flatMap((e) => (e ? [...e[0], ...e[1]] : [])));
}
export type MoldFile = Omit<FileNote, 'text'> & { text: string };
