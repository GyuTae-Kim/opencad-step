/**
 * 볼트를 조일 공구의 칸(609차 — 체결 부품 표의 「공구가 들어가는지 보기」를 누를 때 받는 조각): 공구의 치수를 받아 워커(wrench.worker.ts)에 묻고, 볼트마다 되는 공구와 안 되는 까닭을 줄로 보인다. 줄을 누르면 그 자리로 가서
 * 공구를 3D에 겹쳐 도는 구간을 부채꼴로 보이고, 막는 부품을 붉게 칠한다.
 *
 * - 제품 탭을 다시 그려도 같은 칸을 다시 끼운다: 넣던 값과 초점이 그대로다. 표를 다시 찾거나 지우면 함께 없어진다
 * - 막는 것으로 보는 부품은 표를 찾을 때 보이던 것 모두다(줄을 누르면 다른 부품이 숨으므로 지금 보이는 것을 따르지 않는다)
 * - 치수를 바꾸면 바로 다시 셈한다. 셈하는 동안 앞의 답은 흐리게 둔다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Mesh3d, Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { fieldNum } from './display';
import { meshById, spread, type StepDoc } from './doc';
import { h, once } from './dom';
import type { FastTable } from './fastview';
import { goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { itemName } from './fastwords';
import { fmtCount } from './format';
import { growList } from './panelview';
import { warningNodes } from './warnparts';
import { type DriverSize, frameAt, type OutSize, type Say, type Tools } from './wrench';
import { DIM, endWords, keepTools, keptTools, KEY_DIM, sayText, startTools, swing, talkOf, TOOL, WRENCH_LIMITS, wrenchAsk, type WrenchMarks, type WrenchRequest, type WrenchResponse, type WrenchRow, wrenchRows, type WrenchTable } from './wrenchask';

type V3 = [number, number, number];
const SHOWN = new WeakMap<StepDoc, number>();
const span = (s: string): HTMLElement => h('span', {}, s);
const [TOOL_ID, FAN_ID, HIT_ID] = ['wrench-tool', 'wrench-fan', 'wrench-hit'];
const STEEL: Rgba = [0.35, 0.45, 0.62, 1];
const FAN: Rgba = [0.13, 0.6, 0.33, 1];
const HIT: Rgba = [0.86, 0.2, 0.18, 1];

/** 3D에 겹친 공구 하나 */
interface Shown {
  row: WrenchRow;
  joint: number;
  end: number;
  say: Say | null;
  hits: number[];
}

export class WrenchPane implements WrenchMarks {
  readonly el = h('div', { class: 'wrench' });
  table: WrenchTable | null = null;
  private tools: Tools = keptTools();
  private stop: (() => void) | null = null;
  private error = '';
  private only = false;
  private open: WrenchRow | null = null;
  private shown: Shown | null = null;
  private key = '';
  private drawn = 0;
  private readonly at = new Map<WrenchRow, number>();
  private readonly notes = h('div', {});
  private readonly fields = h('div', {});
  private readonly told = h('p', { class: 'hint', role: 'status' });
  private readonly list = h('div', {});
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });

  /** seen은 표를 찾을 때 보이던 그물, mm은 장면 단위 하나의 mm */
  constructor(private readonly d: StepDoc, private host: Host, private readonly t: FastTable, private readonly seen: readonly string[], private readonly mm: number) {
    this.el.append(h('h3', { class: 'fit-kind' }, '조일 공구'), this.notes, h('details', {}, h('summary', {}, span('공구의 치수와 여유 고치기')), this.fields), this.wrong, this.told, this.list, ...WRENCH_LIMITS.map((s) => hintLine(s)));
    this.run();
  }
  /** 제품 탭을 다시 그렸다 */
  follow(host: Host): this {
    this.host = host;
    // 다른 것을 골랐으면 겹친 공구를 거둔다
    if (this.shown && !this.list.contains(document.activeElement)) this.host.drawMarks();
    return this;
  }
  get running(): boolean {
    return !!this.stop;
  }

  // ───────────── 셈 ─────────────
  private run(): void {
    this.stop?.();
    const { d, t, seen, mm } = this;
    const { ask, ids } = wrenchAsk(d, t, seen, mm, this.tools);
    // 치수 칸들이 쥔 물건을 그대로 둔다: 갈아 끼우면 두 번째로 고친 여유나 연장대가 셈에 들지 않는다(610차)
    Object.assign(this.tools, ask.tools);
    if (!this.fields.firstChild) this.fill();
    this.error = '';
    this.el.classList.add('wrench-old');
    const count = h('span', {}, '');
    const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    quit.addEventListener('click', () => {
      this.halt();
      this.error = '멈췄습니다. 값을 바꾸면 다시 봅니다.';
      this.draw();
    });
    this.told.replaceChildren(span('볼트마다 공구를 대어 보는 중…'), count, ' ', quit);
    const end = work<WrenchResponse & { id: number; type: string }>(
      () => new Worker(new URL('../worker/wrench.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-wrench' }),
      (id) => ({ id, type: 'wrench', ...ask }) satisfies WrenchRequest,
      (m, over) => {
        if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
        else if (m.type === 'wrench') {
          over();
          this.stop = null;
          this.table = { result: m.result, ask, ids, rows: wrenchRows(m.result, ask, t, ids, mm, d) };
          this.open = null;
          this.shown = null;
          this.at.clear();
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
      '조일 공구 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
    this.stop = end;
  }
  private halt(): void {
    this.stop?.();
    this.stop = null;
  }
  drop(): void {
    this.halt();
    this.shown = null;
    if (this.key) for (const id of this.ids()) this.host.viewer?.removeMesh?.(id);
    this.key = '';
  }

  // ───────────── 치수 ─────────────
  private fill(): void {
    const f = this.host.fmt;
    const { tools: x, mm } = this;
    const by = f.factor / mm;
    const set = (change: () => void): string | null => {
      change();
      keepTools(x);
      this.run();
      return null;
    };
    const field = (label: string, get: () => number, put: (v: number) => void, kind: 'len' | 'zero' | 'deg' = 'len'): HTMLElement => {
      const k = kind === 'deg' ? 1 : by;
      const el = limitField(label, kind === 'deg' ? ' (°)' : f.unit ? ` (${f.unit})` : '', fieldNum(get() * k, 6), this.wrong, (v) => {
        if (v === null || !(kind === 'zero' ? v >= 0 : v > 0)) return kind === 'zero' ? '연장대의 길이는 0이거나 그보다 큰 수입니다.' : '공구의 치수와 각은 0보다 큰 수입니다.';
        if (kind === 'deg' && v > 360) return '한 번에 돌리는 각은 360°까지입니다.';
        return set(() => put(v / k));
      });
      return el;
    };
    const group = (name: string, kids: HTMLElement[]): HTMLElement[] => [h('p', { class: 'hint' }, name), h('div', { class: 'fit-limits', role: 'group', 'aria-label': name }, ...kids)];
    const parts: HTMLElement[] = [];
    const sizes = (o: Record<string, unknown>): string[] => Object.keys(o).sort((a, b) => Number(a) - Number(b));
    for (const s of sizes(x.out)) {
      const name = `맞변 ${f.len(Number(s) / mm)}의 소켓과 스패너`;
      parts.push(...group(name, (['wide', 'long', 'deep', 'jaw', 'thick', 'arm'] as const).map((k) => field(DIM[k], () => x.out[s]![k], (v) => ((x.out[s] as OutSize)[k] = v)))));
    }
    for (const s of sizes(x.in)) {
      const name = `맞변 ${f.len(Number(s) / mm)}의 육각 렌치`;
      parts.push(...group(name, (['long', 'short'] as const).map((k) => field(KEY_DIM[k], () => x.in[s]![k], (v) => (x.in[s]![k] = v)))));
    }
    for (const s of sizes(x.rec)) {
      const name = `너비 ${f.len(Number(s) / mm)} 홈의 드라이버`;
      parts.push(...group(name, (['blade', 'reach', 'grip', 'hand'] as const).map((k) => field(DIM[k], () => x.rec[s]![k], (v) => ((x.rec[s] as DriverSize)[k] = v)))));
    }
    const all = '모든 공구';
    const outer = sizes(x.out).length > 0;
    parts.push(
      ...group(all, [
        field('부품과의 여유', () => x.gap, (v) => (x.gap = v)),
        ...(outer
          ? [
              field(DIM.extend, () => x.extend, (v) => (x.extend = v), 'zero'), field(DIM.handle, () => x.handle, (v) => (x.handle = v)), field('라쳇 자루의 굵기', () => x.handleThick, (v) => (x.handleThick = v)),
              field('소켓을 한 번에 돌리는 각', () => x.turn.socket, (v) => (x.turn.socket = v), 'deg'), field('스패너를 한 번에 돌리는 각', () => x.turn.spanner, (v) => (x.turn.spanner = v), 'deg'),
            ]
          : []),
        ...(sizes(x.in).length ? [field('육각 렌치를 한 번에 돌리는 각', () => x.turn.key, (v) => (x.turn.key = v), 'deg')] : []),
      ]),
    );
    this.notes.replaceChildren(
      ...(outer ? [hintLine('소켓과 스패너의 치수는 앱이 정한 값입니다. 가진 공구를 재어 고치십시오. 소켓은 라쳇에 끼워 쓰고, 스패너는 뒤집어 가며 30°씩 돌리는 것으로 봅니다.')] : []),
      ...(sizes(x.in).length ? [hintLine('육각 렌치의 길이는 ISO 2936의 표준형입니다. 여섯 모라 60°마다 다시 끼웁니다.')] : []),
      ...(sizes(x.rec).length ? [hintLine('육각이 아닌 홈(십자 · 별 · 일자)은 곧은 드라이버로 봅니다. 날대와 손잡이가 들어가는지만 보고, 날이 홈에 맞는지는 모릅니다. 치수는 앱이 정한 값이니 가진 것을 재어 고치십시오.')] : []),
    );
    const reset = h('button', { type: 'button', class: 'btn small' }, '처음 치수로 되돌리기');
    reset.addEventListener('click', () => {
      keepTools(null);
      this.tools = startTools();
      this.wrong.hidden = true;
      this.fields.replaceChildren();
      this.run();
      this.fields.querySelector<HTMLElement>('.wrench-reset button')?.focus({ preventScroll: true });
    });
    this.fields.replaceChildren(...parts, h('div', { class: 'wrench-reset' }, reset, ' ', h('span', { class: 'hint' }, '고친 치수는 이 브라우저에 남아 다음에도 씁니다.')));
  }

  // ───────────── 줄 ─────────────
  private draw(): void {
    const { table: w } = this;
    this.el.classList.toggle('wrench-old', this.running);
    if (this.error) this.told.replaceChildren(...warningNodes(this.error, true));
    if (!w) {
      this.list.replaceChildren();
      return;
    }
    const n = (s: string): number => w.result.joints.filter((x) => x.state === s).length;
    const words = [[n('yes'), '조일 수 있는 볼트'], [n('order'), '이웃보다 먼저 조여야 하는 볼트'], [n('before'), '부품을 놓기 전에 조여야 하는 볼트'], [n('no'), '넣은 공구로 안 되는 볼트'], [n('unknown'), '모르는 볼트']] as const;
    if (!this.error) this.told.replaceChildren(...words.filter(([v]) => v).flatMap(([v, s], i) => [...(i ? [' · '] : []), span(`${s} ${fmtCount(v)}개`)]));
    const only = h('input', { type: 'checkbox' });
    only.checked = this.only;
    only.addEventListener('change', () => {
      this.only = only.checked;
      this.rows();
    });
    this.list.replaceChildren(
      ...(w.result.order.length ? [h('p', { class: 'hint' }, span('앞뒤가 매인 볼트를 조이는 차례:'), ' ', h('b', { class: 'num' }, w.result.order.map((i) => w.rows.find((r) => r.joints.includes(i))!.tagOf(i)).join(' → ')))] : []),
      h('label', { class: 'check' }, only, span('바로 조일 수 없는 것만 보기')),
      h('div', {}),
      h('div', { class: 'tree-tools' }, this.saver()),
    );
    this.rows();
  }
  private saver(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small' }, '조일 공구 CSV로 저장');
    b.addEventListener('click', once(() => this.save()));
    return b;
  }
  private save(): void {
    const { d, host, t, table } = this;
    const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', () => this.save());
    void import('./fastpaper')
      .catch(again)
      .then((m) => {
        if (m && table && d.wrench === this) void host.saveDxf?.(m.wrenchCsvFile(d, t, table, host.fmt));
      });
  }
  private rows(): void {
    const w = this.table!;
    const list = w.rows.filter((x) => !this.only || x.say.state !== 'yes');
    const box = this.list.children[this.list.children.length - 2]!;
    box.replaceChildren(...growList(this.d, SHOWN, 200, list, h('div', { role: 'list', 'aria-label': '조일 공구' }), (x) => this.row(x), (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`));
  }
  private row(x: WrenchRow): HTMLElement {
    const f = this.host.fmt;
    const el = placeRow(this.d, {
      at: this.at, key: x, many: x.joints.length, label: x.label, off: x.say.state !== 'yes',
      title: x.joints.length > 1 ? '누르면 그 볼트로 가서 공구를 겹쳐 보입니다. 다시 누르면 다음 볼트로 갑니다.' : '누르면 그 볼트로 가서 공구를 겹쳐 보입니다.',
      nodes: [h('b', { class: 'num' }, x.tags), ' ', span(itemName(this.t.joints[x.joints[0]!]!.bolt, f))],
      under: x.lines(f).map((l) => h('span', { class: x.say.state === 'yes' ? '' : 'wrench-why' }, ...l.map(span).flatMap((q, i) => (i ? [' ', q] : [q])))),
      go: (i) => {
        this.open = x;
        const j = x.joints[i]!;
        this.show(x, j, null);
        this.rows();
      },
    });
    if (this.open === x) el.append(this.more(x));
    return el;
  }
  /** 연 줄: 끝마다 공구마다의 답. 누르면 그 공구를 3D에 */
  private more(x: WrenchRow): HTMLElement {
    const k = talkOf(this.host.fmt, this.mm);
    const w = this.table!;
    const j = x.joints[this.at.get(x) ?? 0]!;
    const out = h('div', { class: 'wrench-more' });
    w.ask.joints[j]!.ends.forEach((_, i) => {
      const e = w.result.joints[j]!.ends[i]!;
      const lines = endWords(w, j, i, x.ends[i]!);
      out.append(h('p', { class: 'hint' }, h('b', {}, span(x.ends[i]!)), ...lines.flatMap((s) => [' · ', span(s)])));
      for (const s of e.tools) {
        const on = this.shown?.joint === j && this.shown.end === i && this.shown.say?.tool === s.tool;
        const b = h('button', { type: 'button', class: `link-btn wrench-tool${on ? ' sel' : ''}`, 'aria-pressed': String(on) }, span(TOOL[s.tool]), ' — ', span(sayText(s, k)));
        b.addEventListener('click', () => {
          this.show(x, j, { end: i, say: s });
          this.rows();
          [...this.list.querySelectorAll<HTMLElement>('.wrench-tool.sel')][0]?.focus({ preventScroll: true });
        });
        out.append(h('div', { class: s.ok ? 'wrench-yes' : 'wrench-no' }, b, ...(s.hits.length || s.fix.length ? [h('div', { class: 'vol-line' }, ...x.under(s, this.host.fmt).flatMap((q, n) => [...(n ? [' · '] : []), ...q.map(span).flatMap((v, m) => (m ? [' ', v] : [v]))]))] : [])));
      }
    });
    return out;
  }

  // ───────────── 3D ─────────────
  /** 그 볼트로 가서 공구를 겹친다. 고르지 않았으면 조이는 데 쓰는 공구, 안 되면 막힌 첫 공구 */
  private show(x: WrenchRow, joint: number, pick: { end: number; say: Say } | null): void {
    const w = this.table!;
    const { d, mm, t } = this;
    const say = w.result.joints[joint]!;
    const best = pick ?? x.first(joint);
    const end = best?.end ?? 0;
    const hits = [...new Set([...(best ? best.say.hits : []), ...(pick ? [] : say.ends.flatMap((e) => e.path.hits))])];
    this.shown = { row: x, joint, end, say: best?.say ?? null, hits };
    const e = w.ask.joints[joint]!.ends[end];
    const faces = new Map<string, readonly number[]>();
    const whole = (seat: number): void => {
      const id = w.ids[seat]!;
      const table = d.faces!.tables[d.faces!.tableOf.get(id) ?? -1];
      if (table) faces.set(id, Array.from(table.kinds, (_, f) => f));
    };
    const j = t.joints[joint]!;
    [j.bolt.seat, ...j.parts, ...j.washers.flat(), ...j.into.map((q) => q.seat), ...hits].forEach(whole);
    const u = e?.u ?? (j.bolt.found!.a.map((c) => 0 - c) as V3);
    const o = (e?.o ?? j.bolt.found!.o.map((c) => c * mm)).map((c) => c / mm);
    // 드라이버는 위로 길다: 손잡이의 끝까지 가운데에
    const tall = best?.say.tool === 'driver' ? best.say.bar.hi / mm : 0;
    const long = Math.max(best?.say.bar.long ?? 0, best?.say.head.hi ?? 0, 3 * j.bolt.d * mm) / mm;
    goTo(d, this.host, faces, x.label, tall ? { at: o.map((c, k) => c + u[k]! * 0.5 * tall), dir: u, half: 0.6 * tall } : { at: o.map((c, k) => c + u[k]! * 0.15 * long), dir: u, half: 0.75 * long });
    this.host.drawMarks();
  }
  get tagged(): boolean {
    return !!this.shown;
  }
  private ids(): string[] {
    return [TOOL_ID, FAN_ID, ...Array.from({ length: this.drawn }, (_, i) => `${HIT_ID}-${i}`)];
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { shown: s, table: w, d, mm } = this;
    const bolt = s && w ? w.ids[this.t.joints[s.joint]!.bolt.seat]! : '';
    // 줄을 떠나 다른 것을 보거나 분해해 벌렸으면 거둔다
    const live = !!s && !!w && !spread(d) && this.host.isVisible(bolt) && d.items?.label === s.row.label;
    const key = live ? [s!.joint, s!.end, s!.say?.tool, s!.hits.join()].join('|') : '';
    if (key !== this.key) {
      if (this.key) for (const id of this.ids()) v.removeMesh?.(id);
      this.key = key;
      this.drawn = 0;
      if (live) this.paint(v, s!);
    }
    if (!live || !s!.say?.bar.long || !s!.say.turn) return [];
    const e = w!.ask.joints[s!.joint]!.ends[s!.end]!;
    const [X, Y] = frameAt(e.u);
    const { say } = s!;
    const g = say!.from + Math.min(say!.turn, Math.PI) / 2;
    const at = [0, 1, 2].map((k) => (e.o[k]! + e.u[k]! * say!.bar.hi + (X[k]! * Math.cos(g) + Y[k]! * Math.sin(g)) * 0.62 * say!.bar.long) / mm) as V3;
    return v.project(at)?.onScreen ? [{ kind: 'point', a: at, label: this.host.fmt.deg(swing(say!)) }] : [];
  }
  private paint(v: Viewer3d, { joint, end, say, hits }: Shown): void {
    const w = this.table!;
    const e = w.ask.joints[joint]!.ends[end];
    const { mm, d } = this;
    if (e && say?.bar.long) {
      const { tool, fan } = toolMesh(e.u, say, w.ask.tools.extendWide / 2, mm);
      const put = (id: string, m: { p: number[]; edges: number[] }, color: Rgba, opacity: number): void => {
        v.setMesh?.({ id, positions: Float32Array.from(m.p), edges: Float32Array.from(m.edges), origin: e.o.map((c) => c / mm) as V3, color: [...color], triangleEdges: false, fit: false });
        v.setItemLooks?.([[id, { opacity, pickable: false }]]);
      };
      put(TOOL_ID, tool, STEEL, 0.8);
      if (fan.p.length) put(FAN_ID, fan, FAN, 0.35);
    }
    for (const seat of hits) {
      const m = meshById(d.scene, w.ids[seat]!);
      if (!m) continue;
      const id = `${HIT_ID}-${this.drawn++}`;
      v.setMesh?.(tint(m, id));
      v.setItemLooks?.([[id, { opacity: 1, pickable: false }]]);
    }
  }
}

/** 붉게 덮는 그물: 삼각형마다 제 법선 쪽으로 살짝 띄운다 */
function tint(m: Mesh3d, id: string): Mesh3d {
  const n = m.indices ? m.indices.length : m.positions.length / 3;
  const P = new Float32Array(n * 3);
  let size = 0;
  for (let i = 0; i < m.positions.length; i++) size = Math.max(size, Math.abs(m.positions[i]! - m.positions[i % 3]!));
  for (let t = 0; t < n; t += 3) {
    const q = [0, 1, 2].map((c) => {
      const k = (m.indices ? m.indices[t + c]! : t + c) * 3;
      return [m.positions[k]!, m.positions[k + 1]!, m.positions[k + 2]!];
    }) as [V3, V3, V3];
    const [a, b] = [0, 1, 2].reduce<[V3, V3]>(([x, y], k) => ((x[k] = q[1][k]! - q[0][k]!), (y[k] = q[2][k]! - q[0][k]!), [x, y]), [[0, 0, 0], [0, 0, 0]]);
    const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...c) || 1;
    q.forEach((p, i) => p.forEach((v, k) => (P[(t + i) * 3 + k] = v + (c[k]! / l) * 6e-4 * size)));
  }
  return { id, positions: P, color: [...HIT], triangleEdges: false, fit: false, ...(m.matrix ? { matrix: m.matrix } : {}), ...(m.origin ? { origin: m.origin } : {}) };
}
/** 공구의 그물(축의 자리가 원점, 장면의 단위): 머리의 원기둥, 연장대, 구간의 처음에 놓은 자루와, 도는 구간의 부채꼴 */
export function toolMesh(u: V3, s: Say, rod: number, mm: number): Record<'tool' | 'fan', { p: number[]; edges: number[] }> {
  const [X, Y] = frameAt(u);
  const at = ([x, y]: readonly [number, number], z: number): V3 => [0, 1, 2].map((k) => (X[k]! * x + Y[k]! * y + u[k]! * z) / mm) as V3;
  const round = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
  const out = { tool: { p: [] as number[], edges: [] as number[] }, fan: { p: [] as number[], edges: [] as number[] } };
  const { tool, fan } = out;
  const quad = (a: V3, b: V3, c: V3, d: V3): void => {
    tool.p.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  /** 밑그림을 lo에서 hi까지 세운 기둥. 모서리는 세운 변까지 그릴지 */
  const column = (l: readonly (readonly [number, number])[], lo: number, hi: number, upright: boolean): void =>
    l.forEach((a, i) => {
      const b = l[(i + 1) % l.length]!;
      quad(at(a, lo), at(b, lo), at(b, hi), at(a, hi));
      if (i > 1) tool.p.push(...at(l[0]!, hi), ...at(l[i - 1]!, hi), ...at(a, hi), ...at(l[0]!, lo), ...at(a, lo), ...at(l[i - 1]!, lo));
      for (const z of [lo, hi]) tool.edges.push(...at(a, z), ...at(b, z));
      if (upright) tool.edges.push(...at(a, lo), ...at(a, hi));
    });
  const drum = (r: number, lo: number, hi: number): void => column(Array.from({ length: 32 }, (_, i) => round(r, (Math.PI * i) / 16)), lo, hi, false);
  const { head, bar } = s;
  drum(head.r, head.lo, head.hi);
  // 드라이버는 도는 자루가 없다: 날대 위의 손잡이만
  if (s.tool === 'driver') {
    drum(bar.long, bar.lo, bar.hi);
    return out;
  }
  if (bar.lo > head.hi + 1e-6) drum(rod, head.hi, bar.lo);
  const [c, q, w] = [Math.cos(s.from), Math.sin(s.from), bar.wide / 2];
  column(([[0, -w], [bar.long, -w], [bar.long, w], [0, w]] as const).map(([x, y]) => [x * c - y * q, x * q + y * c] as const), bar.lo, bar.hi, true);
  const n = Math.ceil(s.turn / (Math.PI / 36));
  const z = (bar.lo + bar.hi) / 2;
  const on = (i: number): V3 => at(round(bar.long, s.from + (s.turn * i) / n), z);
  for (let i = 0; i < n; i++) {
    fan.p.push(...at([0, 0], z), ...on(i), ...on(i + 1));
    fan.edges.push(...on(i), ...on(i + 1));
  }
  if (n && s.turn < 2 * Math.PI - 1e-9) for (const i of [0, n]) fan.edges.push(...at([0, 0], z), ...on(i));
  return out;
}
