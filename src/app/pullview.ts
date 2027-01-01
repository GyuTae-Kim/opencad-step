/**
 * 이 부품을 빼려면(616차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 고른 부품을 꺼내기까지 먼저 풀 볼트와 먼저 뺄 부품을 걸음마다 보이고, 걸음을 누르면 3D에 그때 남은 것과 나오는 것을 보인다.
 * 셈은 pullout.ts · pullplan.ts(워커), 물음과 말은 pullask.ts, 저장은 그때 받는 조각(pullpaper.ts)이다
 *
 * - 걸음을 보는 동안의 자세는 「움직여 보기」와 같은 자리(doc.ts move)를 쓴다: 둘은 함께 열리지 않고, 분해 보기를 켜면 제자리로 돌아간다
 * - 보이는 부품만 본다. 숨긴 것은 없는 것이고, 숨기지 않고 없는 것으로 둘 수도 있다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba, Scene3d } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { type KindRow, kindRows } from './bom';
import { selectRow } from './dialog';
import { fieldNum } from './display';
import { type Poser, type ProductNode, propsPendingFor, selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import { fastenAsk } from './fasttable';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import type { FitSeat, V3 } from './fits';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { HoleShape } from './holes';
import { mmOf } from './liftask';
import type { Hi } from './hipaint';
import type { LookInput } from './looks';
import { growList, pairKeys, placeName } from './panelview';
import { PARTIAL, partial } from './placed';
import { errorText, failReason } from './protocol';
import { boltText, dirText, FALL_WORD, FIRST_ROOM, LOOSE, LOOSE_HOW, keepPull, keptPull, kgText, nameText, PULL_LIMITS, pullAsk, type PullBase, pullBase, type PullMarks, type PullName, type PullPicks, type PullRow, type PullTable, pullTable, type PullUse, type PullWorkerRequest, type PullWorkerResponse, pullWrench, roomOk, toolLines, UPS, workText } from './pullask';
import type { PullPlan, PullWrench } from './pullplan';
import { seatsOf } from './seats';
import { cameraBack, cameraLooking } from './viewhelp';

export type PullHost = Host & Partial<FindHost> & { applyLooks?(): void; reposed?(): void; collapseExplode?(): void; paint?(h: Hi): void };
const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
/** 나오는 것 · 떨어질 것 · 화살(견본은 styles.css .mold-key가 같은 값으로) */
export const PULLED: Rgba = [0.95, 0.68, 0.12, 1];
export const FALLING: Rgba = [0.82, 0.12, 0.16, 1];
export const ARROW: Rgba = [0.12, 0.36, 0.86, 1];
const ARROW_ID = 'pull-arrow';
/** 저장하는 조각에 넘기는 것 */
export interface PullSource {
  d: StepDoc;
  table: PullTable;
  picks: PullPicks;
  use: PullUse;
  nameOf: (seat: number) => string;
  /** 면을 읽지 못한 그물의 수 */
  unread: number;
  /** 고른 부품의 이름들 */
  target: string;
  /** 그림을 찍는 동안 그 걸음으로(null이면 보던 것으로) */
  dress?: (row: number | null) => void;
}

export class PullView implements PullMarks, Poser {
  readonly el = h('section', { class: 'prop-group lift' });
  private readonly mm: number;
  private readonly use: PullUse = keptPull();
  private picks: PullPicks = { target: [], fixed: [], gone: [], ties: [] };
  private shown = new Set<string>();
  private kinds: KindRow[] = [];
  private base: PullBase | null = null;
  private wrench: PullWrench | null = null;
  private source: PullSource | null = null;
  /** 보는 걸음(줄의 차례). 제자리면 null */
  private at: number | null = null;
  private back = false;
  private worker: Worker | null = null;
  private sent = false;
  /** 면을 읽지 못해 볼트와 끼움을 찾지 못한 그물의 수 */
  private unread = 0;
  private stop: (() => void) | null = null;
  private posedScene: { at: number; scene: Scene3d } | null = null;
  /** 화살을 세워 둔 걸음 */
  private arrow: PullRow | null = null;
  private readonly seats: Map<string, ProductNode>;
  private readonly grown = new WeakMap<object, number>();
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly asked = h('div', {});
  private readonly told = h('div', {});

  constructor(private readonly d: StepDoc, private host: PullHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.seats = seatsOf(d.products);
    this.el.addEventListener('keydown', pairKeys);
  }
  follow(host: PullHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다: 지금 고른 부품으로 */
  start(): void {
    const sel = this.selected();
    if (!this.base) {
      this.picks.target = sel;
      this.draw();
      if (sel.length) this.gather();
      return;
    }
    if (sel.length) this.aim(sel);
    else this.draw();
  }
  drop(): void {
    this.halt();
    this.worker?.terminate();
    this.worker = null;
    this.rest();
    if (this.arrow) this.host.viewer?.removeMesh?.(ARROW_ID);
    this.arrow = null;
  }
  /** 묶음을 닫는다(움직여 보기를 열 때도 — movetool.ts) */
  close(): void {
    this.gone();
  }
  private halt(): void {
    this.stop?.();
    this.stop = null;
  }
  /** 고른 것이 든 부품들의 그물. 바디 하나만 골랐으면 그 부품 모두 */
  private selected(): string[] {
    const solid = new Set(this.d.scene.meshes.map((m) => m.id));
    return [...new Set(selectionItemIds(this.d).flatMap((id) => this.seats.get(id)?.meshIds ?? [id]))].filter((id) => solid.has(id));
  }

  // ───────────────────────── 묻기 ─────────────────────────

  private gather(): void {
    const { d, host } = this;
    this.halt();
    this.rest();
    this.base = this.source = null;
    this.sent = false;
    this.shown = new Set(d.scene.meshes.filter((m) => host.isVisible(m.id)).map((m) => m.id));
    for (const id of this.picks.target) this.shown.add(id);
    const why = '부피를 구하는 중입니다 — 끝나면 부품의 번호와 무게를 정합니다.';
    const go = (): void => {
      this.kinds = kindRows(d);
      this.read();
    };
    if (propsPendingFor(d, this.shown) && host.measured) {
      this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, why));
      void host.measured(d, why).then((same) => same && d.pull === this && go());
    } else go();
  }
  private ask(make: (id: number) => PullWorkerRequest, say: string, on: (m: PullWorkerResponse) => void): void {
    this.halt();
    const count = num('');
    this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, span(say), count, ' ', this.button('멈추기', () => {
      this.halt();
      // 멈춘 워커는 끝났다: 다음에는 처음부터 읽는다
      this.base = null;
      this.say('멈췄습니다. 「지금 보이는 부품으로」를 누르면 다시 봅니다.');
    })));
    let kept: Worker | null = null;
    this.stop = work<PullWorkerResponse>(
      () => {
        // 읽어 둔 부품들을 쥔 워커가 있으면 이어 쓴다
        kept = this.worker ?? new Worker(new URL('../worker/pull.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-pull' });
        this.worker = null;
        return kept;
      },
      make,
      (m, end) => {
        if (m.type === 'progress') return void (count.textContent = ` ${this.host.fmt.num((100 * m.done) / Math.max(1, m.total), 0)}%`);
        void end;
        // 끝내지 않고 둔다
        this.worker = kept;
        this.stop = null;
        on(m);
      },
      (why) => {
        this.stop = null;
        this.base = null;
        this.say(why);
      },
      '빼는 차례를 셈하는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private read(): void {
    const { ask, ids, skipped } = fastenAsk(this.d, (id) => this.shown.has(id));
    this.unread = skipped;
    this.ask((id) => ({ id, type: 'read', shapes: ask.shapes as HoleShape[], seats: ask.seats as FitSeat[] }), '볼트와 끼움을 찾는 중…', (m) => {
      if (m.type !== 'read') return;
      this.base = pullBase(this.d, this.shown, ids, m, this.kinds);
      this.wrench = pullWrench(this.base);
      this.picks.ties = [...this.picks.ties.filter((t) => !t.weld), ...(this.d.weld?.pairs() ?? []).map((ids) => ({ ids, weld: true as const }))];
      this.solve();
    });
  }
  private solve(): void {
    const { base } = this;
    if (!base) return;
    this.rest();
    this.source = null;
    this.draw();
    const has = this.picks.target.some((id) => base.atomOf.has(id));
    if (!has) return this.say('뺄 부품을 3D나 나무에서 고른 뒤 「고른 부품으로」를 누르십시오.');
    if (this.picks.target.some((id) => this.picks.gone.includes(id))) return this.say('뺄 부품이 처음부터 없는 것에 들어 있습니다.');
    const ask = pullAsk(base, this.picks, this.use);
    this.ask((id) => ({ id, type: 'pull', ...(this.sent ? {} : { shape: { pieces: base.pieces, atoms: base.atoms } }), ask, wrench: this.wrench }), '빼는 차례를 찾는 중…', (m) => {
      if (m.type === 'plan') this.answer(m.plan);
    });
    this.sent = true;
  }
  private answer(plan: PullPlan): void {
    const base = this.base!;
    const table = pullTable(base, plan, this.picks.target, this.wrench);
    const nameOf = (seat: number): string => { const a = this.wrench?.atomOf[seat] ?? -1; const id = a < 0 ? undefined : base.meshes[a]![0]!; const s = id && base.side.get(id); return s ? nameText({ no: s.no, name: s.name, count: 1 }) : id ? placeName(this.d, id) : '—'; };
    this.source = { d: this.d, unread: this.unread, table, picks: { ...this.picks }, use: { ...this.use }, nameOf, target: this.names(this.picks.target), dress: this.dress };
    this.draw();
    this.host.drawMarks();
  }
  /** 고른 것을 바꾼다 */
  private aim(sel: string[]): void {
    this.picks.target = sel;
    if (this.base && sel.every((id) => this.base!.atomOf.has(id))) this.solve();
    else this.gather();
  }

  // ───────────────────────── 화면 ─────────────────────────

  private say(why: string): void {
    this.source = null;
    this.told.replaceChildren(h('p', { class: 'dlg-error', role: 'status' }, why));
    this.host.drawMarks();
  }
  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private names(ids: readonly string[]): string {
    const seen = new Map<string, number>();
    for (const id of ids) {
      const s = this.base?.side.get(id);
      const n = s ? nameText({ no: s.no, name: s.name, count: 1 }) : placeName(this.d, id);
      seen.set(n, (seen.get(n) ?? 0) + (s && s.body > 1 ? 0 : 1));
    }
    return [...seen].map(([n, c]) => (c > 1 ? `${n} ×${fmtCount(c)}` : n)).join(', ');
  }
  /** 고른 것들의 줄: 이름과, 고른 부품으로 바꾸는 단추 */
  private pickLine(label: string, ids: readonly string[], none: string, tools: HTMLElement[]): HTMLElement {
    return h('div', {}, h('div', { class: 'vol-line' }, h('b', {}, span(label)), ' ', ids.length ? fileSpan(this.names(ids)) : span(none)), h('div', { class: 'tree-tools' }, ...tools));
  }
  /** 고른 부품이 있으면 하고, 없으면 알린다 */
  private withSel(run: (sel: string[]) => void): () => void {
    return () => {
      const sel = this.selected();
      this.wrong.hidden = sel.length > 0;
      if (!sel.length) return void (this.wrong.textContent = '3D나 나무에서 부품을 고른 뒤 누르십시오.');
      run(sel);
    };
  }
  private draw(): void {
    const { picks: p, use: u, d } = this;
    const f = this.host.fmt;
    const again = (): void => (this.base ? this.solve() : p.target.length ? this.gather() : this.draw());
    const put = (key: 'fixed' | 'gone') => this.withSel((sel) => {
      p[key] = [...new Set([...p[key], ...sel])];
      again();
    });
    const clear = (key: 'fixed' | 'gone'): HTMLElement[] => (p[key].length ? [this.button('비우기', () => {
      p[key] = [];
      again();
    }, key === 'fixed' ? '움직이지 않을 것을 앱이 정한 대로 되돌립니다' : '없는 것으로 둔 부품을 되돌립니다')] : []);
    const auto = this.source?.table.answer.fixed ?? [];
    this.asked.replaceChildren(
      this.pickLine(p.fixed.length || !auto.length ? '움직이지 않을 것:' : '움직이지 않을 것(가장 무겁거나 큰 것):', p.fixed.length ? p.fixed : auto.flatMap((a) => this.base?.meshes[a] ?? []), '가장 무겁거나 큰 것', [this.button('고른 부품을 움직이지 않음', put('fixed')), ...clear('fixed')]),
      this.pickLine('처음부터 없는 것:', p.gone, '없음', [this.button('고른 부품을 없는 것으로', put('gone')), ...clear('gone')]),
      this.pickLine('서로 떼지 않을 것:', [], p.ties.length ? '' : '없음', [this.button('고른 부품들을 떼지 않음', this.withSel((sel) => {
        p.ties = [...p.ties, { ids: sel }];
        again();
      }), '용접했거나 억지로 끼운 부품들을 함께 고른 뒤 누릅니다. 용접 표에서 다리 길이를 넣은 이음은 저절로 들어갑니다')]),
      ...(p.ties.length ? [h('div', { role: 'list', 'aria-label': '서로 떼지 않을 것' }, ...p.ties.map((t) => h('div', { role: 'listitem', class: 'prop-row' }, h('span', {}, ...(t.weld ? [span('용접 표에서'), ' '] : []), fileSpan(this.names(t.ids))), this.button('떼어도 됨', () => {
        p.ties = p.ties.filter((x) => x !== t);
        again();
      }))))] : []),
    );
    const k = f.factor / this.mm;
    this.el.replaceChildren(
      h('h2', {}, '이 부품을 빼려면'),
      h('p', { class: 'hint' }, '고른 부품을 곧게 꺼낼 때까지 먼저 풀 볼트와 먼저 뺄 부품을 가장 적은 것으로 찾습니다.'),
      ...(this.shown.size ? [h('p', { class: 'hint' }, `보는 부품 ${fmtCount(this.shown.size)}개`)] : []),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      // 답이 넣는 칸들보다 먼저다: 휴대폰에서는 칸이 화면을 다 채운다
      this.pickLine('뺄 부품:', p.target, '고르지 않음', [this.button('고른 부품으로', this.withSel((sel) => this.aim(sel)), '3D나 나무에서 고른 부품을 뺍니다. 여럿이면 한 덩이로 봅니다')]),
      this.wrong,
      this.told,
      this.asked,
      h('div', { class: 'fit-limits' }, limitField('옆으로 남길 틈', f.unit ? ` (${f.unit})` : '', fieldNum(Number((u.room * k).toPrecision(8)), 6), this.wrong, (x) => {
        if (x === null || !roomOk(x / k)) return '옆으로 남길 틈은 0부터 1,000 mm까지입니다.';
        u.room = x / k;
        keepPull(u);
        again();
        return null;
      })),
      selectRow('중력의 반대쪽', UPS.map((v, i): [string, string] => [String(i), dirText(v, f)]), String(UPS.findIndex((v) => v.every((c, i) => c === u.up[i]))), (v) => {
        u.up = UPS[Number(v)]!;
        again();
      }),
      hintLine(`처음부터 그보다 가까운 짝은 닿지만 않으면 지나갑니다. 앱이 정한 처음 값은 ${f.len(FIRST_ROOM / this.mm)}입니다.`),
      ...PULL_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('지금 보이는 부품으로', () => this.gather(), '숨긴 부품을 빼고 다시 봅니다'), this.button('닫기', () => this.close(), '빼는 차례를 닫습니다')),
    );
    if (this.source) this.result(this.source);
    else if (!p.target.length) this.told.replaceChildren(h('p', { class: 'dlg-error', role: 'status' }, '뺄 부품을 3D나 나무에서 고른 뒤 「고른 부품으로」를 누르십시오.'));
  }
  private result(s: PullSource): void {
    const { table: t } = s;
    const { answer: a, rows } = t;
    const list = (atoms: readonly number[]): string => this.names(atoms.flatMap((x) => t.base.meshes[x]!));
    const f = this.host.fmt;
    const doubt = t.base.bolts.filter((b) => b.joint === null).length;
    const head = !a.ok
      ? [h('p', { class: 'dlg-error', role: 'status' }, '곧게는 나오지 않음'), ...(a.stuck?.atoms.length ? [h('div', { class: 'vol-line' }, span('끝까지 막는 것:'), ' ', fileSpan(list(a.stuck.atoms)), ' · ', h('span', {}, `방향 ${dirText(a.stuck.way, f)}`))] : []), ...(a.stuck?.joints.length ? [h('div', { class: 'vol-line' }, h('span', {}, `물러날 데가 없는 볼트 ${fmtCount(a.stuck.joints.length)}개`))] : []), hintLine('돌리거나 기울여 빼는 길은 모릅니다. 막는 것을 「처음부터 없는 것」에 넣고 다시 볼 수 있습니다.')]
      : [h('p', { class: 'move-say', role: 'status' }, `먼저 풀 볼트 ${fmtCount(t.bolts)}개 · 먼저 뺄 것 ${fmtCount(t.parts)}개`), ...(a.sure ? [] : [hintLine('더 적을 수 있음: 모든 묶음을 대어 보지 못했습니다.')])];
    const extra = [
      ...(this.unread ? [h('p', { class: 'dlg-error' }, `면을 읽지 못한 부품 ${fmtCount(this.unread)}개에서는 볼트와 끼움을 찾지 못했습니다. 그 부품을 묶은 볼트가 있는지 직접 보십시오.`)] : []),
      ...(a.bound.length ? [h('div', { class: 'vol-line' }, span('떼지 않는 것이라 함께 나옴:'), ' ', fileSpan(list(a.bound)))] : []),
      ...(doubt ? [hintLine(`머리가 둥글고 공구 홈이 없어 볼트인지 모르는 것 ${fmtCount(doubt)}개는 풀어야 하는 것으로 봤습니다.`)] : []),
      ...(t.base.rivets.length ? [hintLine('리벳과, 나사 구멍에 박힌 스터드는 떼지 않는 것으로 봤습니다.')] : []),
      ...(a.loose.length ? [h('p', { class: 'dlg-error' }, LOOSE), h('div', { role: 'list', 'aria-label': '처음부터 잡혀 있지 않은 부품' }, ...a.loose.map((x) => h('div', { role: 'listitem', class: 'vol-line' }, fileSpan(list(x.atoms)), ' — ', span(FALL_WORD[x.how]), ...(x.riders.length ? [' · ', span('거기 딸린 것:'), ' ', fileSpan(list(x.riders))] : [])))), hintLine(LOOSE_HOW)] : []),
    ];
    if (!rows.length) return this.told.replaceChildren(...head, ...extra);
    const order = this.back ? [...rows].reverse() : rows;
    const box = h('div', { role: 'list', 'aria-label': '빼는 차례' });
    const more = growList(t, this.grown, 60, order, box, (r) => this.rowLine(s, r), (left) => `빼는 차례 ${fmtCount(left)}줄이 더 있습니다.`);
    const flip = h('input', { type: 'checkbox' }) as HTMLInputElement;
    flip.checked = this.back;
    flip.addEventListener('change', () => {
      this.back = flip.checked;
      this.result(s);
      [...this.told.querySelectorAll('input')].find((x) => x.type === 'checkbox')?.focus({ preventScroll: true });
    });
    this.told.replaceChildren(
      ...head,
      ...extra,
      this.pager(rows.length),
      h('label', { class: 'check' }, flip, span('조립 차례로 보기')),
      h('div', { class: 'mold-key lack' }, span('나오는 것')),
      h('div', { class: 'mold-key hook' }, span('떨어질 것')),
      ...more,
      h('div', { class: 'tree-tools' }, this.button('그림과 표 PDF로 저장', () => this.save('pdf')), this.button('CSV로 저장', () => this.save('csv'))),
    );
  }
  /** 앞 · 다음과 지금 걸음 */
  private pager(n: number): HTMLElement {
    const at = this.at === null ? null : this.back ? n - 1 - this.at : this.at;
    const go = (to: number | null, own: string) => (): void => {
      this.show(to === null ? null : this.back ? n - 1 - to : to);
      [...this.told.querySelectorAll('button')].find((b) => b.dataset.pull === own && !b.disabled)?.focus({ preventScroll: true });
    };
    const b = (label: string, own: string, to: number | null, off: boolean): HTMLElement => {
      const x = this.button(label, go(to, own));
      x.dataset.pull = own;
      x.disabled = off;
      return x;
    };
    return h('div', { class: 'move-bar', role: 'group', 'aria-label': '걸음 넘기기' }, b('앞 걸음', 'prev', at === null ? null : at ? at - 1 : null, at === null), h('span', { class: 'num', role: 'status' }, at === null ? '제자리' : `걸음 ${at + 1} / ${n}`), b('다음 걸음', 'next', at === null ? 0 : Math.min(n - 1, at + 1), at === n - 1), b('제자리로', 'home', null, at === null));
  }
  private some(list: readonly PullName[]): Node {
    return fileSpan(list.map(nameText).join(', '));
  }
  private rowLine(s: PullSource, r: PullRow): HTMLElement {
    const f = this.host.fmt;
    const { rows } = s.table;
    const { back } = this;
    const last = r === rows[rows.length - 1];
    const no = back ? rows.length + 1 - r.no : r.no;
    const go = h('button', { type: 'button', class: 'link-btn', 'aria-pressed': String(this.at === r.no - 1), title: '이 걸음을 3D에 보입니다' }, h('b', { class: 'num' }, `${no}.`), ' ', span(back ? (r.kind === 'bolt' ? '볼트 조이기' : '제자리에 넣기') : workText(r, last)));
    go.classList.toggle('sel', this.at === r.no - 1);
    go.addEventListener('click', () => {
      this.show(this.at === r.no - 1 ? null : r.no - 1);
      this.told.querySelectorAll<HTMLElement>('[role=listitem] .link-btn')[back ? rows.length - r.no : r.no - 1]?.focus({ preventScroll: true });
    });
    const way = back ? (r.way.map((v) => 0 - v) as V3) : r.way;
    const line = (...kids: (Node | string)[]): HTMLElement => h('div', { class: 'vol-line' }, ...kids);
    const care = (...kids: (Node | string)[]): HTMLElement => h('div', { class: 'vol-line fit-why' }, ...kids);
    return h('div', { role: 'listitem' },
      h('div', { class: 'prop-row has-vol' }, go, ...(r.kind === 'bolt' ? [h('span', { class: 'chip dim-chip' }, `×${fmtCount(r.steps.length)}`)] : [])),
      line(this.some(r.names), ...(r.item && boltText(r, f) ? [' · ', span(boltText(r, f))] : [])),
      ...(r.ride.length ? [line(span('달려서 함께 나옴:'), ' ', this.some(r.ride))] : []),
      line(h('span', {}, `방향 ${dirText(way, f)}`), ...(r.go > 0 ? [' · ', h('span', {}, `벗어나기까지 ${f.len(r.go)}`)] : []), ' · ', r.kg > 0 ? num(kgText(f, r)) : span(kgText(f, r)), ...(r.bench ? [' · ', span('밖에 꺼내 놓고')] : [])),
      ...toolLines(r, f, this.mm, s.nameOf).map((bits) => (r.tool?.can === 0 ? care : line)(...bits.flatMap((b, i) => (i ? [' ', this.word(b)] : [this.word(b)])))),
      ...(r.before.length ? [line(span('공구가 들어가게 먼저 뺀 것:'), ' ', this.some(r.before))] : []),
      ...(r.spring.length ? [line(span('벌리거나 오므려 빼는 고리:'), ' ', this.some(r.spring))] : []),
      ...r.falls.map((x) => care(h('b', {}, span(back ? '이것을 넣을 때까지 받칠 것:' : FALL_WORD[x.how])), ' ', this.some(x.names), ' · ', x.kg > 0 ? num(kgText(f, x)) : span(kgText(f, x)))),
      ...r.tight.map(([p, q]) => care(span('틈이 없는 끼움이라 빠지지 않을 수 있음:'), ' ', this.some([p]), ' ↔ ', this.some([q]))),
      ...r.holes.map((x) => care(span('볼트가 있을 수 있음(맞댄 구멍에 그려지지 않음):'), ' ', this.some([x.a]), ' ↔ ', this.some([x.b]), ' ', num(`Ø${f.lenNum(x.d)} ×${fmtCount(x.count)}`))));
  }
  /** 부품의 이름이 든 토막은 옮기지 않는다 */
  private word(b: string): Node {
    return /^\d+\. /.test(b) ? fileSpan(b) : span(b);
  }
  private save(what: 'pdf' | 'csv'): void {
    const { d, host, source } = this;
    if (!source) return;
    void import('./pullpaper').catch(host.fail?.('빼는 차례의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.pull !== this) return;
      try {
        const file = what === 'csv' ? m.pullCsv(source, host.fmt) : m.pullPdf(source, host.fmt, host.viewer ?? null, undefined, this.at);
        if (d.pull === this) await host.saveDxf?.(file);
      } catch (e) {
        if (d.pull === this) host.toast?.([`빼는 차례를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return !!this.source;
  }
  get posed(): boolean {
    return this.at !== null && !!this.source;
  }
  private row(): PullRow | null {
    return this.at === null ? null : (this.source?.table.rows[this.at] ?? null);
  }
  /** 그물들과, 그 부품의 그물이 모두 들었으면 그 선 형상도 */
  private whole(ids: readonly string[]): string[] {
    const all = new Set(ids);
    const out = new Set(ids);
    for (const id of ids) {
      const n = this.seats.get(id);
      if (n?.lineIds && n.meshIds.every((m) => all.has(m))) for (const l of n.lineIds) out.add(l);
    }
    return [...out];
  }
  /** 온 조립의 대각선(장면 단위) */
  private size(): number {
    const b = this.d.scene.bounds;
    return b ? Math.hypot(...[0, 1, 2].map((k) => b.max[k]! - b.min[k]!)) : 1;
  }
  /** 나오는 것을 그만큼 옮긴다: 벗어나는 거리에 보기 좋게 조금 더 */
  private shift(r: PullRow): V3 {
    return r.way.map((v) => v * (r.go + 0.06 * this.size())) as V3;
  }
  get scene(): Scene3d | undefined {
    const r = this.row();
    if (!r) return undefined;
    if (this.posedScene?.at === this.at) return this.posedScene.scene;
    const ids = new Set(this.whole(r.meshes));
    const by = this.shift(r);
    const s = this.d.scene;
    const scene: Scene3d = { ...s, meshes: s.meshes.map((m) => (ids.has(m.id) ? { ...m, matrix: moved(m.matrix, by) } : m)) };
    this.posedScene = { at: this.at!, scene };
    return scene;
  }
  looks(inp: LookInput): LookInput {
    const r = this.row();
    if (!r) return inp;
    const by = this.shift(r);
    const T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...by, 1];
    const opacity = new Map(inp.opacity);
    for (const id of this.whole([...r.gone, ...this.source!.picks.gone])) opacity.set(id, 0);
    return { ...inp, opacity, poses: new Map(this.whole(r.meshes).map((id) => [id, T])), tint: new Map([...r.falls.flatMap((x) => x.meshes).map((id) => [id, FALLING] as const), ...r.meshes.map((id) => [id, PULLED] as const)]) };
  }
  link(): null {
    return null;
  }
  /** 제자리로 */
  rest(): void {
    if (this.at !== null) this.show(null);
  }
  private show(at: number | null): void {
    if (at !== null && this.d.explode > 0) this.host.collapseExplode?.();
    // 고른 것의 강조는 나오는 것의 색과 헷갈린다
    if (at !== null) this.host.paint?.({});
    if (at !== null && this.at === null) this.frame();
    this.at = at;
    this.posedScene = null;
    this.host.applyLooks?.();
    this.host.reposed?.();
    if (this.source && this.told.isConnected) this.result(this.source);
  }
  /** 모든 걸음에서 움직이는 것들과 지금 보이는 것을 두른 상자 */
  private reach(): { min: V3; max: V3 } {
    const by = new Map<string, V3[]>();
    for (const r of this.source!.table.rows) for (const id of r.meshes) by.set(id, [...(by.get(id) ?? []), r.way.map((v) => v * (r.go + 0.2 * this.size())) as V3]);
    const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const m of this.d.scene.meshes) if (this.shown.has(m.id)) eachPoint(m, (p) => {
      for (const q of [[0, 0, 0], ...(by.get(m.id) ?? [])]) for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]! + q[k]!), Math.max(max[k]!, p[k]! + q[k]!)];
    });
    return { min, max };
  }
  /** 첫 걸음을 볼 때 한 번: 보던 방향 그대로, 옮긴 것까지 화면에 들게 */
  private frame(): void {
    const v = this.host.viewer;
    if (!v?.flyTo || !this.source) return;
    const cam = v.getCamera();
    void v.flyTo(cameraLooking(cam, cameraBack(cam), this.reach(), v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
  marks(v: Viewer3d): Annotation3d[] {
    const r = this.row();
    // 같은 걸음이면 세워 둔 화살을 그대로 둔다(보는 방향이 바뀔 때마다 불린다)
    if (r && this.arrow === r) return [];
    if (this.arrow) v.removeMesh?.(ARROW_ID);
    this.arrow = r;
    if (!r) return [];
    const tip = this.arrowAt(r);
    v.setMesh?.({ id: ARROW_ID, positions: arrowMesh(tip.from, tip.to, 0.006 * this.size()), edges: new Float32Array(0), color: [...ARROW], triangleEdges: false, fit: false });
    v.setItemLooks?.([[ARROW_ID, { opacity: 1, pickable: false, edgeColor: [...ARROW] }]]);
    return [];
  }
  /** 옮긴 것의 앞에서 나아가는 화살 */
  private arrowAt(r: PullRow): { from: V3; to: V3 } {
    const ids = new Set(r.meshes);
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    let front = -Infinity;
    for (const m of this.scene!.meshes) if (ids.has(m.id)) eachPoint(m, (p) => {
      for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, p[k]!), Math.max(hi[k]!, p[k]!)];
      front = Math.max(front, p[0] * r.way[0] + p[1] * r.way[1] + p[2] * r.way[2]);
    });
    const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
    const go = front - mid.reduce((n, v, k) => n + v * r.way[k]!, 0) + 0.02 * this.size();
    const at = (d: number): V3 => mid.map((v, k) => v + r.way[k]! * d) as V3;
    return { from: at(go), to: at(go + 0.12 * this.size()) };
  }
  private readonly dress = (row: number | null): void => {
    this.at = row;
    this.posedScene = null;
    this.host.paint?.({});
    this.host.applyLooks?.();
    const v = this.host.viewer;
    if (v) this.marks(v);
  };
}
/** 옮긴 행렬(열 우선 4×4) */
function moved(m: ArrayLike<number> | undefined, by: V3): Float64Array {
  const out = Float64Array.from(m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  for (let k = 0; k < 3; k++) out[12 + k]! += by[k]!;
  return out;
}
/** 놓인 자리의 꼭짓점마다 */
export function eachPoint({ positions: P, matrix: M, origin: o = [0, 0, 0] }: Scene3d['meshes'][number], on: (p: V3) => void): void {
  for (let i = 0; i < P.length; i += 3) {
    const p = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
    on((M ? [0, 1, 2].map((k) => M[k]! * p[0]! + M[k + 4]! * p[1]! + M[k + 8]! * p[2]! + M[k + 12]!) : p) as V3);
  }
}
/** 여섯 모 자루와 촉의 삼각형들 */
function arrowMesh(from: V3, to: V3, r: number): Float32Array {
  const a = to.map((v, k) => v - from[k]!) as V3;
  const l = Math.hypot(...a) || 1;
  const d = a.map((v) => v / l) as V3;
  const side = Math.abs(d[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
  const x = [d[1] * side[2]! - d[2] * side[1]!, d[2] * side[0]! - d[0] * side[2]!, d[0] * side[1]! - d[1] * side[0]!];
  const n = Math.hypot(...x);
  const u = x.map((v) => v / n) as V3;
  const w: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const ring = (h: number, q: number): V3[] => Array.from({ length: 12 }, (_, i) => { const t = (i * Math.PI) / 6; return from.map((v, k) => v + d[k]! * h + q * (Math.cos(t) * u[k]! + Math.sin(t) * w[k]!)) as V3; });
  const neck = Math.max(0.4 * l, l - 6 * r);
  const rows = [ring(0, 0), ring(0, r), ring(neck, r), ring(neck, 2.6 * r), ring(l, 0)];
  const out: number[] = [];
  for (let k = 1; k < rows.length; k++) for (let i = 0; i < 12; i++) {
    const [p, q, s, t] = [rows[k - 1]![i]!, rows[k - 1]![(i + 1) % 12]!, rows[k]![(i + 1) % 12]!, rows[k]![i]!];
    out.push(...p, ...q, ...s, ...p, ...s, ...t);
  }
  return Float32Array.from(out);
}
