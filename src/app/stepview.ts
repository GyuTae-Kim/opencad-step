/**
 * 조립 차례의 목록(587차 — 분해 막대의 「조립 차례」를 누를 때 받는 조각): 패널의 탭 하나. 단계마다 놓는 부품과 적은 말을 보이고, 단계의 앞뒤 바꾸기 · 합치기 · 부품을 다른 단계로 옮기기 · 말 적기를 한다.
 *
 * - 단계의 번호는 분해 막대의 단계 글과 조립 차례 PDF의 번호이고, 부품의 번호는 부품표의 번호다. 「3단계」를 누르면 3D가 그 단계의 부품을 뺀 자리로 간다
 * - 고치는 것은 모두 버튼과 메뉴라 손가락과 키보드로 같다. 끌어 놓기는 두지 않는다. 고친 뒤 초점은 고친 단계를 따라간다. 목록 안에서 Ctrl·⌘+Z는 목록을 되돌린다(적는 칸에서는 글을)
 * - 셈한 것만 말한다: 곧게 빼는 길이 먼저 놓인 것에 닿으면 무엇에 닿는지. 되지 않는다고 말하지 않는다(돌리거나 기울여 끼울 수도 있다)
 */
import type { OrderSheet, SheetItem } from './assembly';
import type { StepDoc } from './doc';
import { h, icon } from './dom';
import type { ExplodeMode } from './explode';
import { fmtCount, fmtPercent } from './format';
import { fileSpan, isolateText } from './ftext';
import { composing } from './keys';
import { openMenu } from './menu';
import type { Panel } from './panel';
import { beside, type HandStep, merge, move, shift, stepsOf, write } from './stepedit';
import type { StepOrder } from './steporder';
import { letterOf } from './stepwords';
import { growList } from './viewerkit';

/** 앱이 넘기는 것(StepApp) */
export interface StepsHost {
  readonly explodeOpen: boolean;
  toggleExplode(on?: boolean): void;
  setExplodeMode(m: ExplodeMode): void;
  setExplode(t: number): void;
  selectItems(ids: readonly string[] | null, label: string, fit?: boolean): void;
  togglePanel(on?: boolean): void;
  say(text: string): void;
  stepsPdf(): void;
}
/** 한 번에 그리는 단계의 수 */
const ROWS = 100;
/** 부품은 번호의 차례, 그 뒤에 하위 조립의 글자 */
const byNo = (a: string, b: string): number => (parseInt(a) || 1e9 + a.length) - (parseInt(b) || 1e9 + b.length) || (a < b ? -1 : +(a > b));
/** 같은 부품을 모은 줄: 번호(하위 조립이면 글자)와 이름, 단계에서 몇 번째 덩이들인지 */
interface Row {
  no: string;
  names: string[];
  which: number[];
}

/** 목록을 연다: 분해 보기를 「조립한 방향으로」로 바꿔 같은 차례를 보인다 */
export function openSteps(host: StepsHost, panel: Panel, d: StepDoc, order: StepOrder): void {
  d.stepList ??= new StepList(host, panel, d, order);
  order.hold = true;
  if (!host.explodeOpen) host.toggleExplode(true);
  host.setExplodeMode('way');
  order.need();
  panel.setTab('steps');
  panel.redraw();
  host.togglePanel(true);
}

export class StepList {
  private body: HTMLElement | null = null;
  private readonly shown = new WeakMap<StepDoc, number>();
  /** 낱개로 편 줄들 */
  private readonly open = new Set<string>();
  /** 그린 것: 바뀌었을 때만 다시 그린다 */
  private drawn: unknown[] = [];
  /** 다시 그린 뒤 초점을 둘 곳: 어느 덩이가 든 단계의 어느 버튼인지 */
  private focus: { key: string; what: string } | null = null;
  /** 지금 3D가 보이는 단계(1부터) */
  private at = 0;
  /** 그물 id → 부품표의 번호와 이름 */
  private names: Map<string, { no: number; name: string }> | null = null;

  constructor(
    private readonly host: StepsHost,
    private readonly panel: Panel,
    private readonly d: StepDoc,
    private readonly order: StepOrder,
  ) {}

  private state(): unknown[] {
    const { sheet, steps, news, failed, loose, busy, back, ahead } = this.order;
    return [sheet, steps, news, failed, loose, busy !== null && !sheet, back.length, ahead.length];
  }
  /** 차례나 나아간 만큼이 바뀌었다 */
  refresh(): void {
    if (!this.body?.isConnected || this.d.panelTab !== 'steps') return;
    const now = this.state();
    if (now.some((v, i) => v !== this.drawn[i])) {
      const { body } = this;
      const to = this.focus ?? this.spot();
      const { scrollTop } = body;
      body.replaceChildren();
      this.render(body);
      body.scrollTop = scrollTop;
      if (to && this.order.busy === null) this.refocus(body, to);
    } else {
      const pct = this.body.querySelector('.steps-part');
      if (pct && this.order.busy !== null) pct.textContent = fmtPercent(this.order.busy);
    }
  }
  /** 지금 초점이 있는 자리(목록 안이면) */
  private spot(): { key: string; what: string } | null {
    const el = document.activeElement;
    const what = this.body?.contains(el) && [...el!.classList].find((c) => c.startsWith('steps-'));
    return what ? { key: el!.closest<HTMLElement>('.steps-row')?.dataset.keys?.split('\n')[0] ?? '', what } : null;
  }
  /** 3D가 보이는 단계의 표시 */
  mark(at = this.at): void {
    this.at = at;
    this.body?.querySelectorAll<HTMLElement>('.steps-row').forEach((el) => {
      const on = this.host.explodeOpen && Number(el.dataset.no) === at;
      el.classList.toggle('sel', on);
      const go = el.querySelector('.steps-go')!;
      if (on) go.setAttribute('aria-current', 'step');
      else go.removeAttribute('aria-current');
    });
  }

  private ids(list: readonly number[]): string[] {
    return list.map((i) => this.order.ids[i]!);
  }
  /** 덩이의 번호와 이름들. 부품표에 없는 것은 - */
  private told({ ids, group }: SheetItem): { no: string; names: string[] } {
    if (group !== undefined) return { no: letterOf(group), names: [this.order.sheet!.groups[group]!.name ?? ''] };
    this.names ??= new Map(this.order.parts!.list.flatMap(({ no, name, id, places }) => places.flatMap((l) => l.map((m) => [m, { no, name: name || id }] as const))));
    const all = new Map(this.ids(ids).map((m) => [this.names!.get(m)?.no ?? -1, this.names!.get(m)?.name ?? ''] as const));
    const list = [...all].sort((a, b) => a[0] - b[0]);
    return { no: list.map(([n]) => (n < 0 ? '-' : String(n))).join(', '), names: list.map(([, n]) => n) };
  }
  private numbers(list: readonly SheetItem[]): string {
    return [...new Set(list.map((x) => this.told(x).no))].sort(byNo).join(', ');
  }
  /** 고칠 목록: 지금 보이는 단계와 같은 차례 */
  private hand(): HandStep[] {
    return stepsOf(this.order.sheet!, this.order.ids, this.order.words);
  }
  /** 고친다. 셈하는 동안 누른 것은 받지 않는다: 보이는 단계의 번호가 곧 바뀐다. key는 고친 뒤 초점을 둘 단계에 든 덩이 */
  private put(next: HandStep[], key: string, what: string): void {
    if (this.order.busy !== null) return;
    this.focus = { key, what };
    this.order.edit(next);
  }

  render(body: HTMLElement): void {
    const { order, host } = this;
    const { sheet, news } = order;
    this.body = body;
    this.drawn = this.state();
    const act = (label: string, cls: string, off: boolean, run: () => void, title?: string): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: `btn small ${cls}`, disabled: off, title: title ?? null }, label);
      b.addEventListener('click', run);
      return b;
    };
    const status: HTMLElement[] = [];
    if (order.failed) {
      status.push(h('p', { class: 'cmp-status', role: 'alert' }, `떼는 차례를 찾지 못했습니다: ${order.failed}`), act('다시 시도', '', false, () => order.retry()));
    } else if (!sheet) status.push(h('p', { class: 'cmp-status', role: 'status' }, h('span', {}, '떼는 차례를 찾는 중…'), ' ', h('span', { class: 'num steps-part', 'aria-hidden': 'true' }, fmtPercent(order.busy ?? 0))));
    else if (!sheet.steps.length) status.push(h('p', { class: 'cmp-status' }, '끼우는 차례를 정할 수 있는 부품이 없습니다. 부품이 하나뿐이거나, 서로 닿지 않거나, 서로 물려 곧게 뺄 수 없습니다.'));
    else status.push(h('p', { class: 'hint' }, order.steps ? '고친 차례입니다. 부품마다 끼우는 방향은 형상에서 셈했습니다.' : '앱이 형상에서 셈한 차례입니다.'));
    const tools = h(
      'div',
      { class: 'steps-tools' },
      act('되돌리기', 'steps-undo', !order.back.length, () => this.turn('undo')),
      act('다시 하기', 'steps-redo', !order.ahead.length, () => this.turn('redo')),
      act('앱의 차례로', 'steps-auto', !order.steps, () => {
        this.focus = { key: '', what: 'steps-undo' };
        order.edit(null);
      }, '고친 차례를 버리고 앱이 셈한 차례로 돌아갑니다. 되돌릴 수 있습니다'),
      act('PDF로 저장…', 'steps-pdf', !sheet?.steps.length, () => host.stepsPdf()),
      act('목록 닫기', 'steps-close', false, () => this.close()),
    );
    const told: HTMLElement[] = [];
    if (news && sheet) {
      if (news.lost.length) {
        const names = [...new Set(news.lost)];
        told.push(h('p', { class: 'steps-news' }, h('span', {}, `이 파일에 없는 부품 ${fmtCount(news.lost.length)}개를 뺐습니다:`), ' ', ...names.flatMap((n, i) => [i ? ' · ' : '', n ? fileSpan(n) : h('span', {}, '(이름 없음)')])));
      }
      const by = new Map<number, SheetItem[]>();
      for (const { ids, step } of news.added) by.set(step, [...(by.get(step) ?? []), { ids }]);
      for (const [step, l] of by) told.push(h('p', { class: 'steps-news' }, `새 부품 번호 ${this.numbers(l)}: ${step}단계에 넣었습니다.`));
    }
    if (order.loose) told.push(h('p', { class: 'steps-news' }, '최근 문서에 남지 않는 파일이라, 고친 차례는 이 파일을 닫으면 사라집니다.'));
    const box = h('div', { class: 'steps' }, h('h2', {}, '조립 차례'), ...status, tools, ...told);
    if (sheet?.steps.length) {
      const hand = this.hand();
      box.append(
        ...growList(this.d, this.shown, ROWS, sheet.steps, h('ol', { class: 'steps-list', role: 'list' }), (s) => this.row(s, sheet.steps.indexOf(s), hand), (n) => `처음 ${fmtCount(n)}개만 보입니다.`),
        h('p', { class: 'hint' }, '부품을 곧게 빼는 길만 봅니다. 돌리거나 기울여 끼우는 것, 공구가 들어갈 자리는 보지 않습니다.'),
        h('p', { class: 'hint' }, '고친 차례는 이 브라우저의 최근 문서와 함께 남습니다. 보기 링크에는 담기지 않습니다.'),
      );
    }
    box.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && !(k === 'y' && e.ctrlKey)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.turn(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    });
    body.append(box);
    this.mark();
  }
  private turn(way: 'undo' | 'redo'): void {
    if (this.order.busy !== null) return;
    this.focus = { key: '', what: `steps-${way}` };
    this.order[way]();
  }
  /** 고친 단계로 초점을 돌려준다. 흐려진 버튼이면 같은 줄의 다른 버튼 */
  private refocus(box: HTMLElement, to: { key: string; what: string }): void {
    this.focus = null;
    const row = to.key ? [...box.querySelectorAll<HTMLElement>('.steps-row')].find((el) => el.dataset.keys!.split('\n').includes(to.key)) : null;
    const at = row ?? box;
    const el = at.querySelector<HTMLElement>(`.${to.what}:not(:disabled)`) ?? at.querySelector<HTMLElement>(row ? '.steps-go' : '.steps-tools button:not(:disabled)');
    el?.focus({ preventScroll: true });
    if (!row || !this.body) return;
    // 옮겨 간 단계가 보이게 패널만 굴린다
    const [r, b] = [row.getBoundingClientRect(), this.body.getBoundingClientRect()];
    if (r.top < b.top) this.body.scrollTop += r.top - b.top;
    else if (r.bottom > b.bottom) this.body.scrollTop += Math.min(r.top - b.top, r.bottom - b.bottom);
  }

  /** 닫는다. 고치지 않았으면 분해 보기도 열기 전으로 */
  private close(): void {
    const { d, order } = this;
    delete d.stepList;
    order.release();
    if (!order.steps && !order.back.length && !order.ahead.length) {
      order.stop();
      delete d.order;
      this.host.setExplode(d.explode);
    }
    this.panel.setTab('tree');
    this.panel.el.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true });
  }

  /** 3D를 그 단계로: 그 단계의 부품까지 뺀 자리 */
  private go(i: number): void {
    const { host } = this;
    const { steps } = this.order.sheet!;
    if (!host.explodeOpen) host.toggleExplode(true);
    host.setExplodeMode('way');
    host.setExplode((steps.length - i) / steps.length);
    host.selectItems(this.ids(steps[i]!.items.flatMap((x) => x.all)), `${i + 1}단계`);
  }

  /** 같은 부품을 한 줄로 */
  private rows(s: OrderSheet['steps'][number]): Row[] {
    const by = new Map<string, Row>();
    s.items.forEach((x, k) => {
      const { no, names } = this.told(x);
      const key = `${no}\n${names.join('\n')}`;
      const had = by.get(key);
      if (had) had.which.push(k);
      else by.set(key, { no, names, which: [k] });
    });
    return [...by.values()].sort((a, b) => byNo(a.no, b.no));
  }

  private row(s: OrderSheet['steps'][number], i: number, hand: readonly HandStep[]): HTMLElement {
    const { sheet } = this.order;
    const n = i + 1;
    const keys = hand[i]!.parts.map((l) => l.join('|'));
    const step = `${n}단계`;
    const tool = (what: string, label: string, pic: 'chevronDown' | 'collapse', off: boolean, run: () => void): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: `icon-btn ${what}`, title: label, 'aria-label': `${label}: ${step}`, disabled: off }, icon(pic, 16));
      b.addEventListener('click', run);
      return b;
    };
    const go = h('button', { type: 'button', class: 'btn small steps-go', title: '3D에서 이 단계 보기' }, step);
    go.addEventListener('click', () => this.go(i));
    const g = s.group < 0 ? null : sheet!.groups[s.group]!;
    const [up, down] = [beside(hand, i, -1), beside(hand, i, 1)];
    const head = h(
      'div',
      { class: 'steps-head' },
      go,
      sheet!.groups.length ? h('span', { class: 'steps-of' }, h('span', {}, g ? `하위 조립 ${letterOf(s.group)}` : '전체 조립'), ...(g?.name ? [' ', fileSpan(g.name)] : []), ...(g && g.many > 1 ? [` ×${fmtCount(g.many)}`] : [])) : h('span', { class: 'steps-of' }),
      tool('steps-up', '앞으로', 'chevronDown', up < 0, () => this.put(shift(hand, i, -1), keys[0]!, 'steps-up')),
      tool('steps-down', '뒤로', 'chevronDown', down < 0, () => this.put(shift(hand, i, 1), keys[0]!, 'steps-down')),
      tool('steps-join', '앞 단계와 합치기', 'collapse', up < 0, () => this.put(merge(hand, i), keys[0]!, 'steps-join')),
    );
    const list = h('ul', { role: 'list' });
    for (const r of this.rows(s)) this.part(list, s, i, r, hand);
    const notes = [
      ...new Set(s.hits.map(({ who, by }) => `번호 ${this.numbers([who])}: 곧게 빼는 길이 먼저 놓인 번호 ${this.numbers(by)}에 닿습니다.`)),
      ...s.hung.map((l) => `번호 ${this.numbers(l.map((x) => ({ ids: [x] })))}: 서로 물려 곧게 뺄 길을 찾지 못했습니다.`),
      ...(s.alone.length ? [`번호 ${this.numbers(s.alone.map((x) => ({ ids: [x] })))}: 다른 부품에 닿지 않아 빼는 방향을 알 수 없습니다.`] : []),
    ];
    const note = h('input', { type: 'text', class: 'dlg-input steps-note', value: s.note ?? '', 'aria-label': `할 일: ${step}`, title: '이 단계에서 할 일을 적습니다(예: 볼트 넷, 10 N·m). 조립 차례 PDF와 분해 막대에 함께 나옵니다', autocomplete: 'off', enterkeyhint: 'done' });
    // 다른 칸으로 옮겨 가며 바뀌면 초점은 옮겨 간 그 칸에
    note.addEventListener('change', () => {
      if (this.order.busy !== null) return;
      this.focus = null;
      this.order.edit(write(hand, i, note.value.trim()));
    });
    note.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !composing(e) && !e.repeat) note.dispatchEvent(new Event('change'));
    });
    return h('li', { class: 'steps-row', 'data-no': n, 'data-keys': keys.join('\n') }, head, list, ...notes.map((t) => h('p', { class: 'steps-warn' }, icon('warn', 14), h('span', {}, t))), h('label', { class: 'steps-todo' }, h('span', {}, '할 일'), note));
  }

  /** 부품 한 가지의 줄. 여럿이면 낱개로 펴서 하나씩 옮길 수 있다 */
  private part(list: HTMLElement, s: OrderSheet['steps'][number], i: number, r: Row, hand: readonly HandStep[]): void {
    const idsOf = (which: readonly number[]): string[] => this.ids(which.flatMap((k) => s.items[k]!.all));
    const name = r.names.map((x) => x || '(이름 없음)');
    const line = (which: readonly number[], what: HTMLElement, more: HTMLElement | null, label: string): HTMLElement => {
      const go = h('button', { type: 'button', class: 'btn small steps-move', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': `옮기기: ${label}` }, '옮기기');
      go.addEventListener('click', () => this.targets(go, i, which, hand, label));
      return h('li', { class: 'steps-part-row' }, what, more, go);
    };
    const see = (which: readonly number[], label: string, ...inner: (Node | string)[]): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'steps-name', title: '3D에서 고르기' }, ...inner);
      b.addEventListener('click', () => this.host.selectItems(idsOf(which), label));
      return b;
    };
    const label = name.map((x, k) => (r.names[k] ? isolateText(x) : x)).join(', ');
    const inner = [h('span', { class: 'num steps-no' }, r.no), ' ', ...name.flatMap((x, k) => [k ? ' · ' : '', r.names[k] ? fileSpan(x) : h('span', {}, x)])];
    const { length } = r.which;
    if (length === 1) {
      list.append(line(r.which, see(r.which, label, ...inner), null, label));
      return;
    }
    const key = `${hand[i]!.parts[r.which[0]!]!.join('|')} ${r.no}`;
    const each = h('ul', { role: 'list', class: 'steps-each', hidden: !this.open.has(key) });
    const wide = h('button', { type: 'button', class: 'btn small steps-many', title: '하나씩 보기', 'aria-expanded': String(this.open.has(key)), 'aria-label': `하나씩 보기: ${label} ×${fmtCount(length)}` }, `×${fmtCount(length)}`);
    const fill = (): void => {
      if (!each.childElementCount) r.which.forEach((k, m) => each.append(line([k], see([k], `자리 ${m + 1}`, h('span', {}, `자리 ${m + 1}`)), null, `${label} ${m + 1}`)));
    };
    if (!each.hidden) fill();
    wide.addEventListener('click', () => {
      each.hidden = !each.hidden;
      if (each.hidden) this.open.delete(key);
      else this.open.add(key);
      fill();
      wide.setAttribute('aria-expanded', String(!each.hidden));
    });
    const li = line(r.which, see(r.which, label, ...inner), wide, label);
    li.append(each);
    list.append(li);
  }

  /** 옮길 단계 고르기: 같은 묶음의 단계들과 새 단계 */
  private targets(at: HTMLElement, i: number, which: readonly number[], hand: readonly HandStep[], label: string): void {
    const key = hand[i]!.parts[which[0]!]!.join('|');
    const to = (j?: number): void => this.put(move(hand, i, which, j), key, 'steps-move');
    openMenu(
      at,
      [
        ...hand.flatMap((s, j) => (j !== i && s.track === hand[i]!.track ? [{ label: `${j + 1}단계로`, run: () => to(j) }] : [])),
        { label: '새 단계로 나누기', sep: true, disabled: hand[i]!.parts.length === which.length, run: () => to() },
      ],
      `옮기기: ${label}`,
    );
  }
}
