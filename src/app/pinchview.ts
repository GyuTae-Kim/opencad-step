/**
 * 손이 끼일 데의 칸(619차 — 움직여 보기의 「손이 끼일 데 보기」를 누를 때 받는 조각): 볼 몸의 굵기를 받아, 움직이는 동안 그 굵기가 들어갔다가 물리는 데를 줄과 3D로 보인다. 셈은 pinch.ts(워커), 말은 pinchask.ts, 저장은 그때 받는 조각(pinchpaper.ts)이다.
 *
 * - 움직이는 부품과 길은 움직여 보기(moveview.ts)의 것 그대로다. 그것을 바꾸면 답을 지우고 다시 누르게 한다
 * - 굵기는 사람이 넣는다. 비었으면 셈하지 않고 비었다고 말한다. 넣은 값은 이 브라우저에 남는다
 * - 줄을 누르면 처음 물리는 자세로 옮기고, 물린 자리에 그 굵기의 공을 둔다. 두 부품은 비쳐 보인다
 * - 이어 움직일 때(623차)는 이음으로 함께 가는 부품끼리도 본다. 공과 칠은 그것을 댄 부품과 함께 움직인다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { work } from './askwork';
import { selectRow } from './dialog';
import { fieldNum, sceneMm } from './display';
import type { StepDoc } from './doc';
import { h, once } from './dom';
import { hintLine, limitField } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { LookInput } from './looks';
import type { MoveHost } from './moveview';
import { growList, placeName } from './panelview';
import type { Pinch } from './pinch';
import { areaText, ballOf, besideText, BOTH, careTexts, COLORS, colorOf, cureText, entryText, freeList, gapText, keepUse, keptUse, limitsFor, type Moving, NAMES, type Part, partWrong, PAST, pastList, pinchAsk, pinchedOf, type PinchMarks, type PinchRequest, type PinchResponse, type PinchTable, type PinchUse, poseK, ROUGH, seatAt, seenParts, sizeText, sumText, type Talk, talkOf, tightText, WAYS, whenText } from './pinchask';
import { cameraBack, cameraLooking } from './viewhelp';

type V3 = [number, number, number];
/** 움직여 보기가 건네는 것 */
export interface PinchHost {
  /** 이어 움직이는데 이음이 정해지지 않았으면 까닭 */
  moving(): Moving | string | null;
  go(s: number): void;
  /** 지금 자세 */
  now(): number;
  /** 물리는 자세들이 바뀌었다 */
  found(): void;
}
const span = (s: string): HTMLElement => h('span', {}, s);
const BALL = 'pinch-ball';
/** 공을 둔 동안 두 부품의 불투명도 */
const FAINT = 0.35;
/** 저장하는 조각이 읽는 것 */
export interface PinchSource {
  d: StepDoc;
  table: PinchTable;
  talk: Talk;
  name: (mesh: string) => string;
  /** 그림을 찍는 동안 그 자리로(null이면 보던 것으로) */
  dress?: (i: number | null) => void;
}

export class PinchPane implements PinchMarks {
  readonly el = h('div', { class: 'pinch' });
  table: PinchTable | null = null;
  private readonly use: PinchUse = keptUse();
  private readonly mm: number;
  private stop: (() => void) | null = null;
  private at: number | null = null;
  /** 3D에 그려 둔 것과, 그것을 그린 때의 답 */
  private drawn: string[] = [];
  private key: PinchTable | null = null;
  private held: number | null = null;
  /** 칠이 놓인 자세 */
  private stood = NaN;
  private readonly grown = new WeakMap<object, number>();
  private readonly form = h('div', {});
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly told = h('div', {});
  private readonly limits = h('div', {});

  constructor(private readonly d: StepDoc, private host: MoveHost, private readonly move: PinchHost) {
    this.mm = sceneMm(d.scene.units) || 1;
    this.el.append(
      h('h3', { class: 'fit-kind' }, '손이 끼일 데'),
      hintLine('움직이는 동안 넣은 굵기가 들어갔다가 물리는 데를 찾습니다. 굵기는 지름이 그만큼인 공으로 봅니다. 몸의 굵기와 틈은 잰 값이나 쓰는 규격의 값을 넣으십시오.'),
      this.form, this.wrong, this.told, this.limits,
    );
    const m = move.moving();
    this.limits.replaceChildren(...limitsFor(m && typeof m === 'object' ? m : {}).map((s) => hintLine(s)));
    this.fill();
  }
  follow(host: MoveHost): void {
    this.host = host;
  }
  drop(): void {
    this.halt();
    this.at = null;
    this.erase();
  }
  /** 움직임을 바꿨다: 앞의 답은 그 움직임의 것이 아니다 */
  stale(): void {
    if (!this.table && !this.stop) return;
    this.halt();
    this.clear();
    this.told.replaceChildren(hintLine('움직임이 바뀌었습니다. 「끼일 데 찾기」를 다시 누르십시오.'));
  }
  /** 셈을 끝낸다(문서를 바꿀 때도) */
  halt(): void {
    this.stop?.();
    this.stop = null;
  }
  /** 그 굵기보다 좁은 자세들(라디안이나 장면 단위). 줄을 골라 두었으면 그 데의 것만 */
  get pinched(): [number, number][] {
    const x = this.at === null ? undefined : this.table?.list[this.at];
    return x ? [[...x.tight]] : pinchedOf(this.table);
  }
  private clear(): void {
    this.table = null;
    this.at = null;
    this.move.found();
    this.host.drawMarks?.();
    this.host.applyLooks?.();
  }

  // ───────────── 넣는 것 ─────────────
  private button(label: string, run: (e: MouseEvent) => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private fill(): void {
    const f = this.host.fmt;
    const k = f.factor / this.mm;
    const unit = f.unit ? ` (${f.unit})` : '';
    const row = (p: Part, i: number): HTMLElement => {
      // 앱이 적어 둔 이름은 흐린 글로 둔다: 화면 언어로 옮겨지고, 적으면 그 이름이 된다
      const own = NAMES.includes(p.name);
      const was = p.name;
      const name = h('input', { type: 'text', class: 'dlg-input', value: own ? '' : p.name, placeholder: own ? p.name : '', autocomplete: 'off', maxlength: '40' });
      name.addEventListener('change', () => {
        p.name = name.value.trim() || (own ? was : '');
        keepUse(this.use);
        this.show();
      });
      const field = (label: string, key: 'd' | 'open' | 'shut'): HTMLElement =>
        limitField(label, unit, p[key] === null ? '' : fieldNum(p[key]! * k, Math.max(6, f.places)), this.wrong, (v) => {
          const was = p[key];
          p[key] = v === null ? null : v / k;
          const why = v === null || Number.isFinite(v) ? partWrong(p) : '굵기와 틈은 0보다 큰 수입니다.';
          if (why) p[key] = was;
          else if (was !== p[key]) {
            keepUse(this.use);
            this.old();
          }
          return why;
        });
      const drop = this.button('이 줄 빼기', () => {
        this.use.parts.splice(i, 1);
        keepUse(this.use);
        this.old();
        this.fill();
        [...this.form.querySelectorAll<HTMLElement>('.pinch-add')][0]?.focus({ preventScroll: true });
      });
      return h('div', { class: 'fit-limits pinch-size', role: 'group', 'aria-label': `볼 몸 ${fmtCount(i + 1)}` }, h('label', { class: 'fit-field' }, h('span', {}, '볼 몸'), name), field('몸의 굵기', 'd'), field('늘 벌어져 있어야 할 틈', 'open'), field('늘 막혀 있어야 할 틈', 'shut'), drop);
    };
    const add = this.button('볼 몸 더하기', () => {
      this.use.parts.push({ name: '', d: null, open: null, shut: null });
      this.fill();
      [...this.form.querySelectorAll<HTMLElement>('.pinch-size')].pop()?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
    });
    add.classList.add('pinch-add');
    const outer = h('input', { type: 'checkbox' });
    outer.checked = this.use.outer;
    outer.addEventListener('change', () => {
      this.use.outer = outer.checked;
      keepUse(this.use);
      if (this.table) this.take({ ...this.table, use: { ...this.table.use, outer: outer.checked } });
    });
    this.form.replaceChildren(
      ...this.use.parts.map(row),
      h('div', { class: 'tree-tools' }, add),
      hintLine('틈의 두 칸은 비우면 몸의 굵기와 같은 것으로 봅니다. 넣으면 늘 벌어져 있어야 할 틈보다 좁아지는 데와, 늘 막혀 있어야 할 틈보다 벌어져 들어갈 수 있는 데를 봅니다.'),
      selectRow('어느 쪽으로 움직이는지', Object.entries(WAYS) as [string, string][], this.use.way, (v) => {
        this.use.way = v as PinchUse['way'];
        keepUse(this.use);
        this.old();
      }),
      h('label', { class: 'check' }, outer, span('밖에서 들어올 수 있는 데만 보기')),
      h('div', { class: 'tree-tools' }, this.button('끼일 데 찾기', once(() => this.run()))),
    );
  }
  /** 넣은 값을 바꿨다 */
  private old(): void {
    if (!this.table && !this.stop) return;
    this.halt();
    this.clear();
    this.told.replaceChildren(hintLine('값이 바뀌었습니다. 「끼일 데 찾기」를 다시 누르십시오.'));
  }

  // ───────────── 셈 ─────────────
  private run(): void {
    this.halt();
    this.clear();
    const m = this.move.moving();
    const say = (why: string, what = ''): void => {
      this.stop = null;
      this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, span(why), ...(what ? [' ', h('b', {}, span(what))] : [])));
    };
    if (!m) return say('움직일 축이나 방향을 먼저 고르십시오.');
    if (typeof m === 'string') return say(m);
    if (!seenParts(this.use).length) return say('비어 있어 셈하지 않았습니다:', '몸의 굵기');
    const { ask, moving, ids, girths } = pinchAsk(this.d, m, (id) => this.d.vis.on(id), this.use, this.mm);
    if (moving === ids.length && !m.link) return say('가만히 있을 부품이 보이지 않습니다.');
    const use = { ...this.use };
    const rate = h('span', { class: 'num' });
    const quit = this.button('멈추기', () => {
      this.halt();
      say('멈췄습니다.');
    });
    this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, span('물리는 데를 찾는 중…'), ' ', rate, ' ', quit));
    this.stop = work<PinchResponse>(
      () => new Worker(new URL('../worker/pinch.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-pinch' }),
      (id) => ({ id, type: 'pinch', ask }) satisfies PinchRequest,
      (r, over) => {
        if (r.type === 'progress') rate.textContent = `${Math.min(99, Math.floor((100 * r.done) / r.total))}%`;
        else if (r.type === 'pinches') {
          over();
          this.stop = null;
          this.take({ use, move: m, girths, ids, list: [], hidden: 0, answer: r.answer, rough: ask.shapes.filter((s) => s?.faceNames[0] === 'mesh').length, unread: r.answer.unread.length });
        }
      },
      (why) => say(why),
      '손이 끼일 데를 보는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private take(t: PinchTable): void {
    const list = t.answer.list.filter((x) => !t.use.outer || x.entry !== 'no');
    this.table = { ...t, list, hidden: t.answer.list.length - list.length };
    this.at = null;
    this.move.found();
    this.show();
    this.host.drawMarks?.();
    this.host.applyLooks?.();
  }

  // ───────────── 답 ─────────────
  /** 걸린 뒤의 것을 펼쳐 두었는지 */
  private opened = false;
  private name(x: PinchTable, k: number): string {
    return placeName(this.d, x.ids[k]!);
  }
  show(): void {
    const { table: t } = this;
    if (!t) return;
    const k = talkOf(this.host.fmt, t.move, this.mm);
    const row = (x: Pinch): HTMLElement => {
      const i = t.list.indexOf(x);
      const p = t.girths[x.girth]!;
      const b = h('button', { type: 'button', class: `link-btn${this.at === i ? ' sel' : ''}`, 'data-pinch': String(i), title: '누르면 처음 물리는 자세로 옮기고 그 굵기의 공을 둡니다.', ...(this.at === i ? { 'aria-current': 'true' } : {}) }, h('b', { class: 'num' }, `${i + 1}.`), ' ', this.dot(x.girth), ...(p.name ? [' ', this.part(p)] : []), ' ', h('b', { class: 'num' }, sizeText(p, k)));
      b.addEventListener('click', () => this.go(i));
      const line = (...q: (Node | string)[]): HTMLElement => h('div', { class: 'vol-line' }, ...q);
      return h('div', { role: 'listitem', class: 'fit-off' }, h('div', { class: 'prop-row' }, b),
        line(fileSpan(this.name(t, x.a)), ' ↔ ', fileSpan(this.name(t, x.b)), ...(x.link ? [' · ', span(BOTH)] : [])),
        line(h('b', { class: 'fit-why' }, whenText(x, p, k)), ...[tightText(x, k)].flatMap((q) => (q ? [' · ', span(q)] : []))),
        line(span(gapText(x, k)), ' · ', span(areaText(x, k)), ...(x.approx ? [' · ', span(ROUGH)] : [])),
        ...(x.beside ? [line(span(besideText(x, k)), ' ', fileSpan(this.name(t, x.beside.a)))] : []),
        line(span(entryText(x, k))),
        line(...cureText(x, p, k).flatMap((s, n) => [...(n ? [' · '] : []), span(s)])));
    };
    const [free, past] = [freeList(t), pastList(t)];
    const more = h('details', { class: 'link-more' }, h('summary', {}, span(PAST)), ...(past.length ? growList(t.answer, this.grown, 40, past, h('div', { role: 'list', 'aria-label': PAST }), row, (n) => `그 밖 ${fmtCount(past.length - n)}줄은 목록에 넣지 않았습니다.`) : [])) as HTMLDetailsElement;
    more.open = this.opened;
    more.addEventListener('toggle', () => (this.opened = more.open));
    this.told.replaceChildren(
      h('p', { class: `move-say${free.length ? ' bad' : ''}`, role: 'status' }, h('b', {}, span(sumText(t)))),
      ...(this.pinched.length ? [hintLine('돌린 각이나 민 길이 밑에 점을 찍은 범위가 손이 끼일 데가 넣은 굵기보다 좁은 데입니다. 줄을 고르면 그 데의 것만 찍습니다.')] : []),
      ...careTexts(t, k).map((s) => hintLine(s)),
      ...(free.length ? growList(t, this.grown, 40, free, h('div', { role: 'list', 'aria-label': '손이 끼일 데' }), row, (n) => `그 밖 ${fmtCount(free.length - n)}줄은 목록에 넣지 않았습니다.`) : []),
      ...(past.length ? [more] : []),
      h('div', { class: 'tree-tools' }, this.button('끼일 데 PDF로 저장', once(() => this.save('pdf'))), this.button('끼일 데 CSV로 저장', once(() => this.save('csv'))), this.button('끼일 데 엑셀로 저장', once(() => this.save('xlsx')))),
    );
  }
  /** 앱이 적어 둔 이름은 옮기고, 사람이 적은 이름은 그대로 */
  private part(p: Part): HTMLElement {
    return NAMES.includes(p.name) ? span(p.name) : fileSpan(p.name);
  }
  private dot(girth: number): HTMLElement {
    return h('span', { class: `pinch-dot pinch-${girth % COLORS.length}`, 'aria-hidden': 'true' });
  }
  private save(what: 'pdf' | 'csv' | 'xlsx'): void {
    const { d, host, table } = this;
    if (!table) return;
    const source: PinchSource = { d, table, talk: talkOf(host.fmt, table.move, this.mm), name: (id) => placeName(d, id), dress: this.dress };
    void import('./pinchpaper').catch(host.fail?.('손이 끼일 데의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (m && d.pinch === this) void host.saveDxf?.(await m.pinchFile(what, source, host.fmt, host.viewer));
    });
  }

  // ───────────── 3D ─────────────
  private go(i: number): void {
    const t = this.table!;
    this.at = i;
    this.move.found();
    this.move.go(t.list[i]!.first / poseK(t.move));
    this.show();
    this.told.querySelector<HTMLElement>(`[data-pinch="${i}"]`)?.focus({ preventScroll: true });
    this.host.drawMarks?.();
    this.host.applyLooks?.();
    const v = this.host.viewer;
    if (v) void v.flyTo(this.camera(v, i));
  }
  /** 그 자리의 공과 둘레가 화면에 차게 */
  camera(v: Viewer3d, i: number, cam = v.getCamera()): ReturnType<typeof cameraLooking> {
    const x = this.table!.list[i]!;
    const { girth } = x;
    const ball = ballOf(this.table!, x);
    const half = (2.2 * this.table!.girths[girth]!.d!) / this.mm;
    return cameraLooking(cam, cameraBack(cam), { min: ball.map((c) => c - half) as V3, max: ball.map((c) => c + half) as V3 }, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight));
  }
  /** 공을 둔 동안 두 부품은 비쳐 보인다(움직여 보기의 겉모습에 얹는다) */
  looks(inp: LookInput): LookInput {
    const t = this.table;
    const x = this.at === null ? undefined : t?.list[this.at];
    if (!x) return inp;
    const opacity = new Map(inp.opacity);
    for (const id of [t!.ids[x.a]!, t!.ids[x.b]!]) opacity.set(id, Math.min(FAINT, opacity.get(id) ?? 1));
    return { ...inp, opacity };
  }
  get tagged(): boolean {
    return !!this.table?.list.length;
  }
  private erase(): void {
    for (const id of this.drawn) this.host.viewer?.removeMesh?.(id);
    this.drawn = [];
    this.key = null;
    this.held = null;
    this.stood = NaN;
  }
  /** 지금 자세(라디안이나 장면 단위) */
  private pose(t: PinchTable): number {
    return this.move.now() * poseK(t.move);
  }
  marks(v: Viewer3d): Annotation3d[] {
    const live = this.table && !(this.d.explode > 0) ? this.table : null;
    if (live !== this.key) {
      this.erase();
      if (live) this.paint(v, live, null);
      this.key = live;
    }
    if (this.held !== this.at) {
      if (this.held !== null) v.removeMesh?.(BALL);
      this.held = live ? this.at : null;
      if (this.held !== null) this.hold(v, live!.list[this.held]!);
      // 줄을 고르면 그 굵기의 것만 칠한다: 거의 같은 높이의 두 칠을 비치게 겹치면 얼룩진다
      if (live) this.paint(v, live, this.held === null ? null : live.list[this.held]!.girth);
    }
    if (!live) return [];
    const s = this.pose(live);
    if (live.move.link && s !== this.stood) {
      this.stood = s;
      // 칠과 공은 그것을 댄 부품과 함께 간다
      const own = this.held === null ? 0 : (live.list[this.held]!.link ?? 0);
      const ride = this.drawn.map((id) => [id, id === BALL ? own : Number(id.split('@')[1] ?? 0)] as const).filter((x) => x[1]);
      if (ride.length) v.setItemLooks?.(ride.map(([id, link]) => [id, { matrix: live.move.link!.at(link, s) }]));
    }
    return live.list.flatMap((x, i): Annotation3d[] => { const p = seatAt(live, x, x.ball, s); return (!x.past || i === this.held) && v.project(p)?.onScreen ? [{ kind: 'point', a: p, label: String(i + 1) }] : []; });
  }
  /** 굵기와 공을 댄 링크마다 그물 하나(only면 그 굵기만): 그 부품의 겉에 물리는 칸들. 걸린 뒤의 것은 줄을 고를 때만 공으로 보인다 */
  private paint(v: Viewer3d, t: PinchTable, only: number | null): void {
    this.stood = NaN;
    const links = [...new Set(t.list.flatMap((x) => [x.link ?? 0, ...(x.twin ?? []).map((q) => q.link)]))];
    t.girths.forEach((_, g) => links.forEach((link) => {
      const own = t.list.filter((x) => x.girth === g && !x.past).flatMap((x) => [...((x.link ?? 0) === link ? [x.spots] : []), ...(x.twin ?? []).filter((q) => q.link === link).map((q) => q.spots)]);
      if (!own.length) return;
      const id = link ? `pinch-${g}@${link}` : `pinch-${g}`;
      const has = this.drawn.includes(id);
      if (only !== null && only !== g) {
        if (has) v.removeMesh?.(id);
        this.drawn = this.drawn.filter((x) => x !== id);
        return;
      }
      if (has) return;
      v.setMesh?.({ id, positions: patches(own, 0.05 * Math.min(...t.answer.cells) * (1 + 3 * t.girths.filter((q) => q.d! > t.girths[g]!.d!).length)), edges: new Float32Array(0), color: [...colorOf(g)], triangleEdges: false, fit: false });
      v.setItemLooks?.([[id, { opacity: 1, pickable: false, edgeColor: [...colorOf(g)] }]]);
      this.drawn.push(id);
    }));
  }
  private hold(v: Viewer3d, x: Pinch): void {
    const r = this.table!.girths[x.girth]!.d! / 2 / this.mm;
    v.setMesh?.({ id: BALL, positions: ballMesh(r), edges: new Float32Array(0), origin: x.ball, color: [...colorOf(x.girth)], triangleEdges: false, fit: false });
    v.setItemLooks?.([[BALL, { opacity: 0.75, pickable: false }]]);
    this.stood = NaN;
    if (!this.drawn.includes(BALL)) this.drawn.push(BALL);
  }
  private readonly dress = (i: number | null): void => {
    const t = this.table;
    if (!t) return;
    this.at = i;
    this.move.go(i === null ? 0 : t.list[i]!.first / poseK(t.move));
    this.host.applyLooks?.();
    if (this.host.viewer) this.marks(this.host.viewer);
  };
}

/** 칸마다 겉에 붙은 네모(삼각형 둘). lift만큼 띄운다: 굵기가 여럿이면 가는 것이 위에. 칸 사이의 금으로 아래 것이 비치지 않게 조금 넓힌다 */
export function patches(spots: readonly Float32Array[], lift: number): Float32Array {
  const out = new Float32Array(spots.reduce((n, s) => n + s.length / 7, 0) * 18);
  let k = 0;
  for (const s of spots)
    for (let i = 0; i < s.length; i += 7) {
      const half = 1.08 * s[i + 6]!;
      const n: V3 = [s[i + 3]!, s[i + 4]!, s[i + 5]!];
      const e: V3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      let u: V3 = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];
      const l = Math.hypot(...u) || 1;
      u = [u[0] / l, u[1] / l, u[2] / l];
      const w: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const at = (a: number, b: number): void => {
        for (let c = 0; c < 3; c++) out[k++] = s[i + c]! + n[c]! * lift + (u[c]! * a + w[c]! * b) * half;
      };
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) at(a, b);
    }
  return out;
}
/** 원점을 가운데로 한 공의 그물 */
export function ballMesh(r: number): Float32Array {
  const out: number[] = [];
  const [N, M] = [24, 12];
  const at = (i: number, j: number): void => {
    const [a, b] = [(2 * Math.PI * i) / N, (Math.PI * j) / M];
    out.push(r * Math.sin(b) * Math.cos(a), r * Math.sin(b) * Math.sin(a), r * Math.cos(b));
  };
  for (let j = 0; j < M; j++)
    for (let i = 0; i < N; i++) {
      if (j) [[i, j], [i, j + 1], [i + 1, j]].forEach(([a, b]) => at(a!, b!));
      if (j < M - 1) [[i + 1, j], [i, j + 1], [i + 1, j + 1]].forEach(([a, b]) => at(a!, b!));
    }
  return Float32Array.from(out);
}
