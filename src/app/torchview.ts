/**
 * 용접 토치의 칸(611차 — 용접 표의 「토치가 들어가는지 보기」를 누를 때 받는 조각): 토치의 치수와 각의 폭을 받아 워커(torch.worker.ts)에 묻고, 켠 이음마다 댈 수 있는 길이와 막는 부품을 줄로 보인다. 번호는 용접 표의 것이다.
 * 3D에는 이음을 댈 수 있는 데와 없는 데로 갈라 칠하고, 구간을 누르면 거기에 토치를 겹치고 막는 부품을 붉게 덮는다.
 *
 * - 제품 탭을 다시 그려도 같은 칸을 다시 끼운다: 넣던 값과 초점이 그대로다. 용접 표를 다시 찾거나 지우면 함께 없어진다
 * - 막는 것으로 보는 부품은 용접 표를 찾을 때 보이던 것 모두다(줄을 누르면 다른 부품이 숨으므로 지금 보이는 것을 따르지 않는다)
 * - 용접 표에서 이음을 끄거나 쪽을 바꾸면 다시 셈하지 않고 줄만 고친다. 셈할 때 꺼져 있던 이음을 켜면 다시 보라고 한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { fieldNum } from './display';
import { meshById, spread, type StepDoc } from './doc';
import { h } from './dom';
import { goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import type { V3 } from './fits';
import { sideNodes } from './fitsview';
import { fmtCount } from './format';
import { tint } from './hitmesh';
import { growList } from './panelview';
import { PARTIAL, partial } from './placed';
import { type Hold, leanOf, lineOf, rodsOf, type Spot, type Torch, type TorchRun } from './torch';
import { isAngle, keepTorch, keptTorch, rowLines, runLines, seatName, sideName, spanOf, startsOf, startTorch, talkOf, tallyOf, torchAsk, type TorchMarks, torchOk, torchOrder, type TorchRequest, type TorchResponse, type TorchRow, torchRows, type TorchTable, TORCH_LIMITS, TORCH_NAME } from './torchask';
import { warningNodes } from './warnparts';
import type { WeldTable } from './weldview';

const SHOWN = new WeakMap<StepDoc, number>();
const span = (s: string): HTMLElement => h('span', {}, s);
const [TOOL_ID, HIT_ID] = ['torch-tool', 'torch-hit'];
const SEAM_ID = { ok: 'torch-ok', way: 'torch-way', no: 'torch-no' } as const;
const COLOR: Record<TorchRun['state'], Rgba> = { ok: [0.13, 0.6, 0.33, 1], way: [0.9, 0.6, 0.05, 1], no: [0.86, 0.2, 0.18, 1] };
const STEEL: Rgba = [0.35, 0.45, 0.62, 1];

/** 3D에 겹친 구간 하나 */
interface Shown {
  row: TorchRow;
  seam: number;
  side: number;
  run: TorchRun;
}

export class TorchPane implements TorchMarks {
  readonly el = h('div', { class: 'wrench torch' });
  table: TorchTable | null = null;
  rowsNow: TorchRow[] = [];
  private torch: Torch = keptTorch();
  private fmt: Host['fmt'];
  private stop: (() => void) | null = null;
  private error = '';
  private only = false;
  private paint = true;
  private open: { row: number; tag: string } | null = null;
  private shown: Shown | null = null;
  private key = '';
  private drawn = 0;
  private at = new Map<TorchRow, number>();
  private readonly fields = h('div', {});
  private readonly told = h('p', { class: 'hint', role: 'status' });
  private readonly list = h('div', {});
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });

  /** seen은 용접 표를 찾을 때 보이던 그물, mm은 장면 단위 하나의 mm */
  constructor(private readonly d: StepDoc, private host: Host, private readonly t: WeldTable, private readonly seen: readonly string[], private readonly mm: number) {
    this.fmt = host.fmt;
    this.el.append(
      h('h3', { class: 'fit-kind' }, '용접 토치'),
      hintLine('토치의 치수와 각의 폭은 앱이 정한 처음 값입니다. 쓰는 토치를 재어 고치십시오. 두 면 사이를 반으로 가르는 쪽에서 재고, 손잡이는 노즐 둘레로 어느 쪽으로든 돌려 쥐는 것으로 봅니다.'),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      h('details', {}, h('summary', {}, span('토치의 치수와 각 고치기')), this.fields), this.wrong, this.told, this.list, ...TORCH_LIMITS.map((s) => hintLine(s)),
    );
    this.fill();
    this.run();
  }
  /** 제품 탭을 다시 그렸다. 단위나 자릿수를 바꿨으면 칸과 줄의 수도 새로 적는다 */
  follow(host: Host): this {
    this.host = host;
    if (host.fmt !== this.fmt) {
      this.fmt = host.fmt;
      this.fill();
      if (!this.stop) this.draw();
    }
    if (this.shown && !this.list.contains(document.activeElement)) this.host.drawMarks();
    return this;
  }
  /** 용접 표에서 켠 것이나 쪽을 바꿨다 */
  picked(): void {
    if (this.table && !this.stop) this.draw();
  }
  get running(): boolean {
    return !!this.stop;
  }

  // ───────────── 셈 ─────────────
  private run(): void {
    this.halt();
    const { d, t, seen, mm } = this;
    this.error = '';
    if (!t.rows.some((x) => x.pick.on)) {
      this.error = '켠 이음이 없습니다. 용접 표에서 볼 이음을 켠 뒤 다시 보십시오.';
      this.table = null;
      return this.draw();
    }
    const { ask, ids, seams } = torchAsk(d, t.rows, t.ids, seen, mm, this.torch);
    this.el.classList.add('wrench-old');
    const count = h('span', { class: 'num' }, '');
    const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    quit.addEventListener('click', () => {
      this.halt();
      this.error = '멈췄습니다. 값을 바꾸면 다시 봅니다.';
      this.draw();
    });
    this.told.replaceChildren(span('이음을 따라 토치를 대어 보는 중…'), count, ' ', quit);
    this.stop = work<TorchResponse & { id: number; type: string }>(
      () => new Worker(new URL('../worker/torch.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-torch' }),
      (id) => ({ id, type: 'torch', ...ask }) satisfies TorchRequest,
      (m, over) => {
        if (m.type === 'progress') count.textContent = ` ${this.host.fmt.num((100 * m.done) / Math.max(1, m.total), 0)}%`;
        else if (m.type === 'torch') {
          over();
          this.stop = null;
          this.table = { result: m.result, ask, ids, seams };
          this.shown = null;
          this.at = new Map();
          SHOWN.delete(d);
          this.draw();
          this.host.drawMarks();
        }
      },
      (why) => {
        this.stop = null;
        this.error = why;
        this.draw();
      },
      '용접 토치 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private halt(): void {
    this.stop?.();
    this.stop = null;
  }
  drop(): void {
    this.halt();
    this.shown = null;
    this.erase(this.host.viewer);
  }

  // ───────────── 치수 ─────────────
  private fill(): void {
    const f = this.host.fmt;
    const { torch: x, mm } = this;
    const by = f.factor / mm;
    const field = (k: keyof Torch): HTMLElement => {
      const deg = isAngle(k);
      const m = deg ? 1 : by;
      return limitField(TORCH_NAME[k], deg ? ' (°)' : f.unit ? ` (${f.unit})` : '', fieldNum(Number((x[k] * m).toPrecision(10)), 6), this.wrong, (v) => {
        if (v === null || !torchOk(k, v / m)) return k === 'bend' ? '목이 굽은 각은 0°에서 120°까지입니다.' : deg ? '비킬 수 있는 각은 0°에서 80°까지입니다.' : k === 'gap' ? '여유는 0이거나 그보다 큰 수입니다.' : '토치의 치수는 0보다 큰 수입니다.';
        x[k] = v / m;
        keepTorch(x);
        this.run();
        return null;
      });
    };
    const group = (name: string, keys: readonly (keyof Torch)[]): HTMLElement[] => [h('p', { class: 'hint' }, name), h('div', { class: 'fit-limits', role: 'group', 'aria-label': name }, ...keys.map(field))];
    const reset = h('button', { type: 'button', class: 'btn small' }, '처음 치수로 되돌리기');
    reset.addEventListener('click', () => {
      keepTorch(null);
      this.torch = startTorch();
      this.wrong.hidden = true;
      this.fill();
      this.run();
      this.fields.querySelector<HTMLElement>('.wrench-reset button')?.focus({ preventScroll: true });
    });
    this.fields.replaceChildren(...group('노즐', ['wide', 'long', 'reach']), ...group('목과 손잡이', ['bend', 'neck', 'neckLong', 'grip', 'gripLong']), ...group('비킬 수 있는 각과 여유', ['side', 'run', 'gap']), h('div', { class: 'wrench-reset' }, reset, ' ', h('span', { class: 'hint' }, '고친 치수는 이 브라우저에 남아 다음에도 씁니다.')));
  }

  // ───────────── 줄 ─────────────
  readonly name = (seat: number): string => seatName(this.table!, this.t.who, this.d, seat);
  private draw(): void {
    const { table: w } = this;
    this.el.classList.toggle('wrench-old', this.running);
    if (this.error) this.told.replaceChildren(...warningNodes(this.error, true));
    if (!w) {
      this.list.replaceChildren(...(this.error ? [h('div', { class: 'tree-tools' }, this.button('다시 보기', () => this.run()))] : []));
      return;
    }
    const rows = (this.rowsNow = torchRows(w));
    if (this.shown && !rows.some((x) => x.seams.includes(this.shown!.seam))) this.shown = null;
    if (!this.error) this.told.replaceChildren(...(rows.length ? tallyOf(rows).flatMap((s, i) => [...(i ? [' · '] : []), span(s)]) : [span('켠 이음이 없습니다.')]));
    const known = new Set(w.seams.map((x) => x.row));
    const fresh = this.t.rows.filter((x) => x.pick.on && !known.has(x)).length;
    const { order, knots } = torchOrder(w, rows);
    const tag = (i: number): string => rows.flatMap((x) => (x.seams.includes(i) ? [x.tags[x.seams.indexOf(i)]!] : []))[0]!;
    const only = this.check('끝까지 댈 수 없는 것만 보기', this.only, (v) => {
      this.only = v;
      this.rows();
    });
    this.list.replaceChildren(
      ...(fresh ? [h('p', { class: 'hint' }, span(`새로 켠 이음 ${fmtCount(fresh)}줄은 아직 보지 않았습니다.`), ' ', this.button('켠 이음을 다시 보기', () => this.run()))] : []),
      ...(order.length ? [h('p', { class: 'hint' }, span('앞뒤가 매인 이음을 용접하는 차례:'), ' ', h('b', { class: 'num' }, order.map(tag).join(' → ')))] : []),
      ...(knots.length ? [h('p', { class: 'hint wrench-why' }, span('서로 먼저 용접해야 해 차례로는 풀리지 않는 이음:'), ' ', h('b', { class: 'num' }, knots.map(tag).join(', ')))] : []),
      this.check('댈 수 있는 구간과 없는 구간을 3D에 색으로 보이기', this.paint, (v) => {
        this.paint = v;
        this.host.drawMarks();
      }),
      h('p', { class: 'hint torch-key' }, ...(['ok', 'way', 'no'] as const).flatMap((s, i) => [...(i ? [' '] : []), h('span', {}, h('i', { class: `torch-dot torch-${s}`, 'aria-hidden': 'true' }), span({ ok: '댈 수 있음', way: '넣는 길 모름', no: '댈 수 없음' }[s]))])),
      only,
      h('div', {}),
      h('div', { class: 'tree-tools' }, this.button('용접 토치 PDF로 저장', () => this.save('pdf')), this.button('용접 토치 CSV로 저장', () => this.save('csv'))),
    );
    this.rows();
    this.host.drawMarks();
  }
  private button(label: string, run: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small' }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private check(label: string, on: boolean, set: (v: boolean) => void): HTMLElement {
    const box = h('input', { type: 'checkbox' });
    box.checked = on;
    box.addEventListener('change', () => set(box.checked));
    return h('label', { class: 'check' }, box, span(label));
  }
  private save(what: 'pdf' | 'csv'): void {
    const { d, host, t, table } = this;
    const again = host.fail?.('용접 토치 저장 기능을 받지 못했습니다.', () => this.save(what));
    void import('./torchpaper')
      .catch(again)
      .then((m) => {
        if (!m || !table || d.torch !== this) return;
        const source = { d, table, rows: this.rowsNow, who: t.who, shown: (id: string): boolean => host.isVisible(id) };
        void host.saveDxf?.(what === 'csv' ? m.torchCsv(source, host.fmt) : m.torchPdf(source, host.fmt, host.viewer ?? null));
      });
  }
  private rows(): void {
    const list = this.rowsNow.filter((x) => !this.only || x.say !== 'yes');
    const box = this.list.children[this.list.children.length - 2]!;
    box.replaceChildren(...growList(this.d, SHOWN, 200, list, h('div', { role: 'list', 'aria-label': '용접 토치' }), (x) => this.row(x), (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`));
  }
  private row(x: TorchRow): HTMLElement {
    const f = this.host.fmt;
    const many = x.seams.length;
    const el = placeRow(this.d, {
      at: this.at, key: x, many, label: this.label(x), off: x.say !== 'yes' && x.say !== 'ends',
      title: many > 1 ? '누르면 그 이음으로 가서 토치를 겹쳐 보입니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 이음으로 가서 토치를 겹쳐 보입니다.',
      nodes: [h('span', { class: 'insp-no num' }, x.tags.length > 4 ? `${x.tags.slice(0, 3).join(', ')} …` : x.tags.join(', ')), ' ', ...sideNodes(x.row.a), ' ↔ ', ...sideNodes(x.row.b)],
      under: rowLines(x, talkOf(f, this.mm), this.name).map((l, i) => h('span', { class: i || x.say === 'yes' ? '' : 'wrench-why' }, ...l.map(span).flatMap((q, k) => (k ? [' ', q] : [q])))),
      go: (i) => {
        this.open = { row: x.row.no, tag: x.tags[0]! };
        this.first(x, x.seams[i]!);
        this.rows();
      },
    });
    if (this.open?.row === x.row.no && this.open.tag === x.tags[0]) el.append(this.more(x));
    return el;
  }
  private label(x: TorchRow): string {
    return `용접 토치 ${x.tags[0]!}`;
  }
  /** 줄을 누르면 먼저 보일 구간: 본 쪽에서 안 되는 가장 긴 것, 없으면 되는 가장 긴 것 */
  private first(x: TorchRow, seam: number): void {
    const all = x.sides.flatMap((side) => this.table!.result.seams[seam]!.sides[side]!.runs.map((run) => ({ side, run })));
    const [best] = [...all].sort((p, q) => Number(p.run.state === 'ok') - Number(q.run.state === 'ok') || q.run.to - q.run.from - (p.run.to - p.run.from));
    if (best) this.show({ row: x, seam, ...best });
  }
  /** 연 줄: 쪽마다 구간들. 누르면 그 구간의 토치를 3D에 */
  private more(x: TorchRow): HTMLElement {
    const w = this.table!;
    const k = talkOf(this.host.fmt, this.mm);
    const seam = x.seams[this.at.get(x) ?? 0]!;
    const { a, b } = w.ask.seams[seam]!;
    const out = h('div', { class: 'wrench-more' });
    w.result.seams[seam]!.sides.forEach((s, side) => {
      if (!s.runs.length) return;
      const starts = startsOf(w.ask, seam, side);
      out.append(h('p', { class: 'hint' }, h('b', {}, span(sideName(x.row, side))), ' · ', span(`길이 ${k.len(s.long)}`), ...(x.sides.includes(side) ? [] : [' · ', span('용접할 쪽으로 고르지 않음')])));
      for (const r of s.runs) {
        const on = this.shown?.seam === seam && this.shown.run === r;
        const [p, q] = spanOf(r, starts[r.line]!, s.long);
        const [what, ...rest] = runLines(r, [a, b], k, this.name);
        const btn = h('button', { type: 'button', class: `link-btn wrench-tool${on ? ' sel' : ''}`, 'aria-pressed': String(on) }, h('span', { class: 'num' }, `${k.num(p)} ~ ${k.len(q)}`), ' — ', span(what![0]!));
        btn.addEventListener('click', () => {
          this.show({ row: x, seam, side, run: r });
          this.rows();
          this.list.querySelector<HTMLElement>('.wrench-tool.sel')?.focus({ preventScroll: true });
        });
        out.append(h('div', { class: r.state === 'ok' ? 'wrench-yes' : 'wrench-no' }, btn, ...(rest.length ? [h('div', { class: 'vol-line' }, ...rest.flatMap((l, n) => [...(n ? [' · '] : []), ...l.map(span).flatMap((v, m) => (m ? [' ', v] : [v]))]))] : [])));
      }
    });
    return out;
  }

  // ───────────── 3D ─────────────
  private spot({ seam, side, run }: Shown): Spot {
    const j = this.table!.ask.seams[seam]!;
    return lineOf(j.sides[side]![run.line]!, j.at, this.table!.ask.mm).at(run.at);
  }
  private show(x: Shown): void {
    const w = this.table!;
    const { d, mm } = this;
    this.shown = x;
    const j = w.ask.seams[x.seam]!;
    const faces = new Map<string, readonly number[]>();
    for (const seat of [j.a, j.b, ...x.run.hits]) {
      const id = w.ids[seat]!;
      const table = d.faces!.tables[d.faces!.tableOf.get(id) ?? -1];
      if (table) faces.set(id, Array.from(table.kinds, (_, f) => f));
    }
    const s = this.spot(x);
    const t = w.ask.torch;
    const tall = t.reach + t.long + t.neckLong * 0.7;
    // 이음을 따라 비스듬히 본다: 토치의 축을 따라 보면 토치가 이음을 가린다
    goTo(d, this.host, faces, this.label(x.row), { at: s.p.map((c, k) => (c + s.n[k]! * 0.4 * tall) / mm), dir: s.t, half: (0.7 * tall) / mm });
    this.host.drawMarks();
  }
  get tagged(): boolean {
    return !!this.table && (this.paint || !!this.shown);
  }
  private ids(): string[] {
    return [TOOL_ID, ...Object.values(SEAM_ID), ...Array.from({ length: this.drawn }, (_, i) => `${HIT_ID}-${i}`)];
  }
  private erase(v: Viewer3d | null | undefined): void {
    if (this.key) for (const id of this.ids()) v?.removeMesh?.(id);
    this.key = '';
    this.drawn = 0;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { shown: s, table: w, d } = this;
    if (!w) return [];
    const away = spread(d);
    const on = (seat: number): boolean => this.host.isVisible(w.ids[seat]!);
    // 줄을 떠나 다른 것을 보거나 분해해 벌렸으면 토치를 거둔다
    const live = !!s && !away && on(w.ask.seams[s.seam]!.a) && on(w.ask.seams[s.seam]!.b) && d.items?.label === this.label(s.row);
    const seams = away || !this.paint ? [] : this.rowsNow.flatMap((x) => x.seams.flatMap((i) => (on(w.ask.seams[i]!.a) && on(w.ask.seams[i]!.b) ? x.sides.map((side) => ({ i, side })) : [])));
    const key = live || seams.length ? JSON.stringify([live && [s!.seam, s!.side, s!.run.line, s!.run.from], seams.map((q) => `${q.i}/${q.side}`)]) : '';
    if (key !== this.key) {
      this.erase(v);
      this.key = key;
      if (seams.length) this.tubes(v, seams);
      if (live) this.tool(v, s!);
    }
    if (!live) return [];
    const at = this.spot(s!).p.map((c) => c / this.mm) as V3;
    const lean = leanOf(s!.run.hold);
    return s!.run.state === 'ok' && lean > Math.PI / 360 && v.project(at)?.onScreen ? [{ kind: 'point', a: at, label: talkOf(this.host.fmt, this.mm).deg(lean) }] : [];
  }
  /** 이음을 색으로: 부품의 모서리와 같은 자리라 굵은 줄로 얹는다 */
  private tubes(v: Viewer3d, seams: readonly { i: number; side: number }[]): void {
    const { mm } = this;
    const w = this.table!;
    const o = w.ask.seams[seams[0]!.i]!.at;
    const out: Record<TorchRun['state'], number[]> = { ok: [], way: [], no: [] };
    for (const { i, side } of seams) {
      const j = w.ask.seams[i]!;
      const { row, place } = w.seams[i]!;
      const r = Math.max(0.6, Math.min(3, 0.25 * Math.min(row.places[place]!.ta, row.places[place]!.tb) * mm));
      const lines = j.sides[side]!.map((p) => lineOf(p, j.at, mm));
      for (const run of w.result.seams[i]!.sides[side]!.runs) {
        const l = lines[run.line]!;
        const curved = j.sides[side]![run.line]!.length > 12;
        const n = curved ? Math.max(1, Math.ceil(((run.to - run.from) / l.long) * 72)) : 1;
        const pts = Array.from({ length: n + 1 }, (_, k) => l.at(run.from + ((run.to - run.from) * k) / n).p);
        for (let k = 0; k < n; k++) pipe(out[run.state], [], pts[k]!, pts[k + 1]!, r, 8, mm, o);
      }
    }
    for (const s of ['ok', 'way', 'no'] as const) if (out[s].length) this.put(v, SEAM_ID[s], out[s], [], o, COLOR[s], 1);
  }
  private put(v: Viewer3d, id: string, p: readonly number[], edges: readonly number[], origin: V3, color: Rgba, opacity: number): void {
    v.setMesh?.({ id, positions: Float32Array.from(p), edges: Float32Array.from(edges), origin: [...origin], color: [...color], triangleEdges: false, fit: false });
    v.setItemLooks?.([[id, { opacity, pickable: false }]]);
  }
  private tool(v: Viewer3d, s: Shown): void {
    const w = this.table!;
    const spot = this.spot(s);
    const m = torchMesh(spot, s.run.hold, w.ask.torch, this.mm);
    this.put(v, TOOL_ID, m.p, m.edges, m.origin, s.run.state === 'ok' ? STEEL : COLOR[s.run.state], 0.8);
    const { a, b } = w.ask.seams[s.seam]!;
    for (const seat of s.run.hits) {
      const mesh = seat === a || seat === b ? null : meshById(this.d.scene, w.ids[seat]!);
      if (!mesh) continue;
      const id = `${HIT_ID}-${this.drawn++}`;
      v.setMesh?.(tint(mesh, id));
      v.setItemLooks?.([[id, { opacity: 0.55, pickable: false }]]);
    }
  }
}

/** a에서 b까지의 기둥(mm). 장면 단위로, o에서 잰다. edges에는 두 끝의 테두리 */
function pipe(out: number[], edges: number[], a: V3, b: V3, r: number, n: number, mm: number, o: V3): void {
  const d = b.map((c, k) => c - a[k]!) as V3;
  const l = Math.hypot(...d);
  if (!(l > 0)) return;
  const w = d.map((c) => c / l) as V3;
  const e: V3 = Math.abs(w[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
  const c0: V3 = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
  const lx = Math.hypot(...c0);
  const x = c0.map((c) => c / lx) as V3;
  const y: V3 = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]];
  const at = (p: V3, i: number): V3 => {
    const g = (2 * Math.PI * i) / n;
    return [0, 1, 2].map((k) => (p[k]! + r * (Math.cos(g) * x[k]! + Math.sin(g) * y[k]!)) / mm - o[k]!) as V3;
  };
  const [ca, cb] = [a, b].map((p) => p.map((c, k) => c / mm - o[k]!) as V3) as [V3, V3];
  for (let i = 0; i < n; i++) {
    const [p, q, s, t] = [at(a, i), at(a, i + 1), at(b, i + 1), at(b, i)];
    out.push(...p, ...q, ...s, ...p, ...s, ...t, ...ca, ...q, ...p, ...cb, ...t, ...s);
    edges.push(...p, ...q, ...t, ...s);
  }
}
/** 토치의 그물(이음 위의 자리가 원점, 장면의 단위). 여유는 넣지 않은 제 굵기다 */
export function torchMesh(s: Spot, hold: Hold, t: Torch, mm: number): { p: number[]; edges: number[]; origin: V3 } {
  const origin = s.p.map((c) => c / mm) as V3;
  const [p, edges]: [number[], number[]] = [[], []];
  rodsOf(s, hold, { ...t, gap: 0 }).forEach(({ o, d, s0, s1, r }, i) => {
    const at = (l: number): V3 => o.map((c, k) => c + d[k]! * l) as V3;
    pipe(p, edges, at(i ? s0 : 0), at(s1), i ? r : Math.min(0.6, 0.05 * t.wide), i ? 28 : 8, mm, origin);
  });
  return { p, edges, origin };
}
