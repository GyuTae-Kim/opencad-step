/**
 * 액이 고이는 데(612차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 보이는 부품들을 정한 쪽이 위가 되게 걸었을 때, 담갔다 꺼내면 액(또는 담글 때 공기)이 남는 자리마다 양 · 깊이 · 넘치는 자리를 보인다. 셈은 drain.ts(워커), 말은 drainask.ts, 저장은 그때 받는 조각(drainpaper.ts)이다.
 *
 * - 보는 것은 누른 때 보이던 부품이다. 겉이 닫히지 않은 부품이 있으면 답하지 않고 어느 것인지 말한다
 * - 3D에는 고인 것을 채워 그린다. 부품은 파일의 자세 그대로고, 기울인 자세의 수평면은 비스듬히 보인다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { cameraBasis } from 'opencad-viewer3d/camera';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { selectRow } from './dialog';
import { fieldNum } from './display';
import { type StepDoc, spread } from './doc';
import { h } from './dom';
import type { Pool } from './drain';
import { careOf, DRAIN_LIMITS, drainAsk, type DrainMarks, drainOk, type DrainRequest, type DrainResponse, type DrainUse, type DrainWhat, keepDrain, keptDrain, KIND, kindOf, type PoolKind, type Seen, seenText, SHUT_CARE, spotOf, START, stepText, sumText, volOf, WORDS } from './drainask';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import { dot, unit, type V3 } from './fits';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { mmOf, UPS, upText } from './liftask';
import { growList, pairKeys, placeName } from './panelview';
import { PARTIAL, partial } from './placed';
import { errorText, failReason } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';

export type DrainHost = Host & Partial<Pick<FindHost, 'saveDxf' | 'fail' | 'measured'>>;
const span = (s: string): HTMLElement => h('span', {}, s);
const COLOR: Record<DrainWhat, Rgba> = { liquid: [0.1, 0.45, 0.85, 1], air: [0.95, 0.6, 0.1, 1] };
const LIP: Rgba = [0.86, 0.2, 0.18, 1];
const same = (a: V3, b: V3): boolean => dot(a, b) > 1 - 1e-9;

/** 답 하나: 물은 값과 함께 둔다 */
export interface Table {
  use: DrainUse;
  ids: string[];
  pools: { p: Pool; kind: PoolKind }[];
  small: { n: number; volume: number };
  over: [string, string][];
  step: number;
}

export class DrainView implements DrainMarks {
  readonly el = h('section', { class: 'prop-group lift' });
  private readonly mm: number;
  private readonly use: DrainUse;
  private shown = new Set<string>();
  private table: Table | null = null;
  private seen: Seen[] = [];
  private stop: (() => void) | null = null;
  private drawn: string[] = [];
  private key = '';
  private readonly grown = new WeakMap<object, number>();
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly told = h('div', {});
  private readonly pose = h('div', {});

  constructor(private readonly d: StepDoc, private host: DrainHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.use = { what: 'liquid', up: UPS[0]!, ...keptDrain() };
    this.el.addEventListener('keydown', pairKeys);
  }
  /** 제품 탭을 다시 그렸다 */
  follow(host: DrainHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다. 답이 있으면 그대로 둔다 */
  start(): void {
    if (this.table || this.stop) return this.draw();
    this.gather();
  }
  drop(): void {
    this.halt();
    this.erase();
  }
  private halt(): void {
    this.stop?.();
    this.stop = null;
  }
  private gather(): void {
    this.shown = new Set(this.d.scene.meshes.filter((m) => this.host.isVisible(m.id)).map((m) => m.id));
    this.seen = [];
    this.draw();
    this.run();
  }

  // ───────────────────────── 묻기 ─────────────────────────

  private ask(swing: number | undefined, doing: string, on: (m: DrainResponse, ids: string[], u: DrainUse) => void): void {
    this.halt();
    const u = { ...this.use };
    const { ask, ids } = drainAsk(this.d, (id) => this.shown.has(id), u);
    const count = h('span', { class: 'num' }, '');
    const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    quit.addEventListener('click', () => {
      this.halt();
      this.say('멈췄습니다. 값을 바꾸면 다시 봅니다.');
    });
    this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, span(doing), count, ' ', quit));
    this.stop = work<DrainResponse>(
      () => new Worker(new URL('../worker/drain.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-drain' }),
      (id) => ({ id, type: 'drain', ask, ...(swing === undefined ? {} : { swing }) }) satisfies DrainRequest,
      (m, end) => {
        if (m.type === 'progress') count.textContent = ` ${this.host.fmt.num((100 * m.done) / Math.max(1, m.total), 0)}%`;
        else {
          end();
          this.stop = null;
          on(m, ids, u);
        }
      },
      (why) => {
        this.stop = null;
        this.say(why);
      },
      '액이 고이는 데를 보는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private say(why: string): void {
    this.table = null;
    this.told.replaceChildren(h('p', { class: 'dlg-error', role: 'status' }, why));
    this.host.drawMarks();
  }
  private run(): void {
    const { d } = this;
    if (!this.shown.size) return this.say('보이는 부품이 없습니다.');
    this.ask(undefined, '고이는 데를 찾는 중…', (m, ids, use) => {
      if (m.type !== 'drain') return;
      const { result: r } = m;
      if (r.open.length) {
        const names = [...new Set(r.open.map((i) => placeName(d, ids[i]!)))];
        this.table = null;
        this.told.replaceChildren(
          h('p', { class: 'dlg-error', role: 'status' }, `겉이 닫히지 않은 부품이 ${fmtCount(r.open.length)}개 있어 셈하지 않았습니다. 새는 데가 진짜인지 알 수 없습니다. 숨긴 뒤 「지금 보이는 부품으로」를 누르십시오.`),
          h('ul', { class: 'hint' }, ...names.slice(0, 12).map((n) => h('li', {}, fileSpan(n)))),
        );
        return this.host.drawMarks();
      }
      this.table = { use, ids, small: r.small, step: r.step, over: r.over.map(([a, b]) => [ids[a]!, ids[b]!]), pools: r.pools.map((p) => ({ p, kind: kindOf(d, ids, p) })) };
      const out = r.pools.filter((p) => p.lip);
      const own: Seen = { what: use.what, up: use.up, n: out.length, volume: out.reduce((n, p) => n + p.volume, 0), shut: r.pools.length - out.length };
      this.seen = [own, ...this.seen.filter((x) => x.what !== own.what || !same(x.up, own.up))].slice(0, 12);
      this.draw();
      this.host.drawMarks();
    });
  }
  /** 넣은 각 안에서 가장 덜 고이는 자세 */
  private hunt(): void {
    this.ask((this.use.swing * Math.PI) / 180, '덜 고이는 자세를 찾는 중…', (m) => {
      if (m.type !== 'pose') return;
      const s = this.use.what === 'air' ? -1 : 1;
      if (!(m.best.volume < m.now.volume)) {
        this.draw();
        this.pose.replaceChildren(h('p', { class: 'hint', role: 'status' }, '이 각 안에서는 지금 자세보다 덜 고이는 자세를 찾지 못했습니다.'));
        return;
      }
      const from = this.use.up;
      this.use.up = m.best.up.map((v) => s * v) as V3;
      const deg = (Math.acos(Math.min(1, dot(unit(from), this.use.up))) * 180) / Math.PI;
      this.run();
      this.pose.replaceChildren(h('p', { class: 'hint', role: 'status' }, `${this.host.fmt.num(deg, 1)}° 기울인 자세로 바꿨습니다. 앞의 자세는 「본 자세」에 있습니다.`));
    });
  }

  // ───────────────────────── 화면 ─────────────────────────

  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private field(label: string, key: 'pass' | 'least' | 'swing', wrong: string): HTMLElement {
    const f = this.host.fmt;
    const k = key === 'swing' ? 1 : (f.factor / this.mm) ** (key === 'least' ? 3 : 1);
    const tail = key === 'swing' ? ' (°)' : f.unit ? ` (${f.unit}${key === 'least' ? '³' : ''})` : '';
    return limitField(label, tail, fieldNum(Number((this.use[key] * k).toPrecision(8)), 6), this.wrong, (x) => {
      if (x === null || !drainOk(key, x / k)) return wrong;
      this.use[key] = x / k;
      keepDrain(this.use);
      if (key !== 'swing') this.run();
      return null;
    });
  }
  private turn(up: V3): void {
    this.use.up = up;
    this.pose.replaceChildren();
    this.draw();
    this.run();
  }
  private draw(): void {
    const { d, use: u, host } = this;
    const f = host.fmt;
    const at = UPS.findIndex((v) => same(v, u.up));
    const what = selectRow('보는 것', [['liquid', '꺼낼 때 고이는 액'], ['air', '담글 때 갇히는 공기']], u.what, (v) => {
      u.what = v as DrainWhat;
      this.pose.replaceChildren();
      this.draw();
      this.run();
    });
    const side = selectRow('걸었을 때 위로 오는 쪽', [...(at < 0 ? [['own', upText(u.up, f)] as [string, string]] : []), ...UPS.map((v, i): [string, string] => [String(i), upText(v, f)])], at < 0 ? 'own' : String(at), (v) => {
      if (v !== 'own') this.turn(UPS[Number(v)]!);
    });
    const hung = d.lift?.hung;
    this.el.replaceChildren(
      h('h2', {}, '액이 고이는 데'),
      h('p', { class: 'move-say' }, `보는 부품 ${fmtCount(this.shown.size)}개`),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      h('div', { class: 'tree-tools' }, this.button('지금 보이는 부품으로', () => this.gather(), '숨긴 부품을 빼고 다시 봅니다')),
      what,
      side,
      h('div', { class: 'tree-tools' },
        ...(host.viewer ? [this.button('지금 화면대로 세우기', () => this.turn(unit([...cameraBasis(host.viewer!.getCamera()).up] as V3)), '3D를 걸어 놓을 자세로 돌린 뒤 누르십시오')] : []),
        ...(hung ? [this.button('들어 올릴 때의 자세로', () => this.turn(hung), '「들어 올릴 때」에서 매달려 멈춘 자세를 씁니다')] : [])),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '틈과 양' },
        this.field('지나가지 못하는 틈', 'pass', '틈은 0.05 mm이거나 그보다 커야 합니다.'),
        this.field('이보다 적으면 적지 않기', 'least', '0이거나 그보다 큰 수를 넣으십시오.'),
        this.field('기울일 수 있는 각', 'swing', '각은 0°보다 크고 90°까지입니다.')),
      hintLine(`처음 값(틈 ${f.len(START.pass / this.mm)} · ${volOf(d, f, START.least)} · ${START.swing}°)은 앱이 정한 것입니다. 쓰는 액에 맞게 고치십시오. 고친 값은 이 브라우저에 남습니다.`),
      this.wrong,
      this.pose,
      this.told,
      ...DRAIN_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '액이 고이는 데를 닫습니다')),
    );
    if (this.table) this.answer(this.table);
  }
  private answer(t: Table): void {
    const { d, host } = this;
    const f = host.fmt;
    const { what } = t.use;
    const w = WORDS[what];
    const lines = sumText(d, f, what, t.pools.map((x) => x.p));
    const row = (x: { p: Pool; kind: PoolKind; no: number }): HTMLElement => {
      const { p, kind, no } = x;
      const go = h('button', { type: 'button', class: 'link-btn', title: '3D에서 이 자리로 갑니다' }, h('b', { class: 'num' }, `${no}.`), ' ', h('b', { class: 'num' }, volOf(d, f, p.volume)));
      go.addEventListener('click', () => this.go(p, no));
      const names = [...new Set(p.parts.map((i) => placeName(d, t.ids[i]!)))];
      const floor = t.ids[p.floor];
      return h('div', { role: 'listitem' },
        h('div', { class: 'prop-row has-vol' }, go, h('span', { class: 'chip dim-chip' }, KIND[what][kind])),
        h('div', { class: 'vol-line' }, h('span', {}, `깊이 ${f.len(p.deep / this.mm)}`), ...(p.lip ? [' · ', span(w.lip), ' ', h('span', { class: 'num' }, spotOf(d, f, p.lip))] : [' · ', span('어느 쪽으로 기울여도 나가지 못합니다')])),
        h('div', { class: 'vol-line' }, span(w.hole), ' → ', ...(floor ? [fileSpan(placeName(d, floor)), ' '] : []), h('span', { class: 'num' }, spotOf(d, f, p.low))),
        ...careOf(p).map((x) => h('div', { class: 'vol-line lift-care' }, span(x))),
        h('div', { class: 'vol-line' }, ...names.slice(0, 4).flatMap((n, i) => (i ? [' · ', fileSpan(n)] : [fileSpan(n)])), ...(names.length > 4 ? [' ', h('span', {}, `외 ${fmtCount(names.length - 4)}개`)] : [])));
    };
    const list = t.pools.map((x, i) => ({ ...x, no: i + 1 }));
    const coarse = stepText(d, f, t.step);
    const over = [...new Map(t.over.map(([a, b]) => [[a, b].join(), [placeName(d, a), placeName(d, b)] as const])).values()];
    this.told.replaceChildren(
      h('h3', { class: 'fit-kind' }, w.name),
      ...lines.map((s, i) => h('p', { class: 'move-say', ...(i ? {} : { role: 'status' }) }, h('b', {}, s))),
      ...(t.pools.some((x) => x.kind === 'shut') ? [h('p', { class: 'dlg-error lift-care' }, SHUT_CARE)] : []),
      ...(t.small.n ? [hintLine(`적어서 뺀 것 ${fmtCount(t.small.n)}곳, 모두 ${volOf(d, f, t.small.volume)}`)] : []),
      ...(coarse ? [hintLine(coarse)] : []),
      ...(over.length ? [h('p', { class: 'dlg-error lift-care' }, span(`겹친 부품 ${fmtCount(over.length)}쌍은 한 덩이로 봤습니다:`), ' ', ...over.slice(0, 3).flatMap(([a, b], i) => [...(i ? [' / '] : []), fileSpan(a), ' · ', fileSpan(b)]), ...(over.length > 3 ? [' …'] : []))] : []),
      ...(list.length ? growList(d, this.grown, 30, list, h('div', { role: 'list', 'aria-label': w.name }), row, (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`) : []),
      h('div', { class: 'tree-tools' }, this.button('덜 고이는 자세 찾기', () => this.hunt(), '넣은 각 안에서 기울여 보며 넘치는 고임의 합이 가장 적은 자세를 찾습니다. 막힌 빈 속은 세지 않습니다')),
      ...(this.seen.length > 1 ? [this.poses()] : []),
      h('div', { class: 'tree-tools' }, this.button('그림과 표 PDF로 저장', () => this.save('pdf')), this.button('CSV로 저장', () => this.save('csv'))),
    );
  }
  /** 본 자세들: 적은 것부터. 누르면 그 자세로 */
  private poses(): HTMLElement {
    const own = this.seen.filter((x) => x.what === this.use.what).sort((p, q) => p.volume - q.volume);
    return h('div', {}, h('h3', { class: 'fit-kind' }, '본 자세'), h('div', { role: 'list', 'aria-label': '본 자세' }, ...own.map((x) => {
      const now = same(x.up, this.use.up);
      const b = h('button', { type: 'button', class: 'link-btn', title: '이 자세로 다시 봅니다', ...(now ? { 'aria-current': 'true' } : {}) }, h('span', { class: 'num' }, seenText(this.d, this.host.fmt, x)));
      b.addEventListener('click', () => this.turn(x.up));
      return h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, b, h('span', { class: 'hint' }, now ? '지금' : `${fmtCount(x.n)}곳`)));
    })));
  }
  private save(what: 'pdf' | 'csv'): void {
    const { d, host, table } = this;
    if (!table) return;
    const source = { d, table, seen: this.seen.filter((x) => x.what === table.use.what), name: (id: string): string => placeName(d, id) };
    void import('./drainpaper').catch(host.fail?.('액이 고이는 데의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.drain !== this) return;
      try {
        await host.saveDxf?.(what === 'csv' ? m.drainCsv(source, host.fmt) : m.drainPdf(source, host.fmt, host.viewer ?? null));
      } catch (e) {
        if (d.drain === this) host.toast?.([`액이 고이는 데를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return !!this.table?.pools.length;
  }
  private erase(): void {
    for (const id of this.drawn) this.host.viewer?.removeMesh?.(id);
    this.drawn = [];
    this.key = '';
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { table: t, d, mm } = this;
    const live = t && !spread(d) && t.ids.some((id) => this.host.isVisible(id));
    const key = live ? JSON.stringify([t.use, t.pools.map((x) => x.p.volume)]) : '';
    if (key !== this.key) {
      this.erase();
      if (live) this.paint(v, t);
      this.key = key;
    }
    if (!live) return [];
    return t.pools.flatMap(({ p }, i): Annotation3d[] => {
      const a = p.low.map((c) => c / mm) as V3;
      return v.project(a)?.onScreen ? [{ kind: 'point', a, label: String(i + 1) }] : [];
    });
  }
  private paint(v: Viewer3d, t: Table): void {
    const put = (id: string, positions: Float32Array, color: Rgba, opacity: number): void => {
      v.setMesh?.({ id, positions, edges: new Float32Array(0), color: [...color], triangleEdges: false, fit: false });
      v.setItemLooks?.([[id, { opacity, pickable: false, edgeColor: [...color] }]]);
      this.drawn.push(id);
    };
    t.pools.forEach(({ p }, i) => {
      if (p.skin.length) put(`drain-${i}`, p.skin.map((c, k) => (c + p.at[k % 3]!) / this.mm), COLOR[t.use.what], 0.55);
    });
    // 넘치는 자리마다 작은 덩이
    const lips = t.pools.flatMap(({ p }) => (p.lip ? [...ball(p.lip, Math.max(0.6, Math.min(3, 0.02 * Math.cbrt(p.volume) + 0.6)))] : []));
    if (lips.length) put('drain-lips', Float32Array.from(lips, (c) => c / this.mm), LIP, 1);
  }
  /** 그 고임이 화면에 차게 */
  private go(p: Pool, no: number): void {
    const v = this.host.viewer;
    this.host.say?.(`${no}. ${volOf(this.d, this.host.fmt, p.volume)}`);
    if (!v || spread(this.d)) return;
    const [lo, hi]: [V3, V3] = [[...p.low], [...p.low]];
    const see = (q: ArrayLike<number>): void => {
      for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, q[k]!), Math.max(hi[k]!, q[k]!)];
    };
    if (p.lip) see(p.lip);
    for (let i = 0; i < p.skin.length; i += 3) see([0, 1, 2].map((k) => p.skin[i + k]! + p.at[k]!));
    const air = 0.4 * Math.hypot(...[0, 1, 2].map((k) => hi[k]! - lo[k]!)) + 2;
    const box = { min: lo.map((c) => (c - air) / this.mm) as V3, max: hi.map((c) => (c + air) / this.mm) as V3 };
    const cam = v.getCamera();
    void v.flyTo(cameraLooking(cam, cameraBack(cam), box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
}
/** 점 둘레의 여덟 면 덩이 */
function ball(c: V3, r: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const p = [0, 1, 2].map((k): V3 => [0, 1, 2].map((q) => c[q]! + (q === k ? (i & (1 << k) ? -r : r) : 0)) as V3);
    const turned = ((i & 1) + ((i >> 1) & 1) + (i >> 2)) % 2;
    out.push(...p[0]!, ...(turned ? p[2]! : p[1]!), ...(turned ? p[1]! : p[2]!));
  }
  return out;
}
