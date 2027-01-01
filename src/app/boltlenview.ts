/**
 * 볼트 종류 줄이기의 칸(618차 — 체결 부품 표의 「볼트 종류 줄이기」를 누를 때 받는 조각): 한계와 살 수 있는 길이를 받아, 묶음마다 지금과 바꾼 뒤의 종류와 개수를 나란히 보이고 볼트마다 되는 길이와 까닭을 줄로 보인다.
 * 줄을 누르면 그 볼트로 가서 바꿀 길이를 3D에 겹친다.
 *
 * - 볼트의 앞뒤로 비어 있는 만큼만 워커(wrench.worker.ts)에 한 번 묻고, 값을 바꿀 때는 화면에서 바로 다시 셈한다
 * - 쓰는 값이 비었으면 셈하지 않고 무엇이 비었는지 말한다. 앱이 채워 넣는 것은 지금 쓰인 길이들뿐이다
 * - 막는 것으로 보는 부품은 표를 찾을 때 보이던 것 모두다(조일 공구의 칸과 같다)
 * - 620차: 「바꾸면 공구가 나빠지는 길이는 빼고 고르기」를 켜면 고른 길이로 공구를 대어 보고, 나빠지는 볼트가 없을 때까지 덜 늘린다
 * - 619차: 바꾼 길이로 조일 공구가 들어가는지 다시 본다. 바꾼 볼트는 다른 볼트의 공구를 막는 것으로도 그 길이다. 살 목록 · 부품표의 칸은 boltswap.ts
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { fieldNum } from './display';
import { spread, type StepDoc } from './doc';
import { h, once } from './dom';
import type { FastTable } from './fastview';
import { goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { fmtCount } from './format';
import { growList } from './panelview';
import { errorText, failReason } from './protocol';
import { warningNodes } from './warnparts';
import type { LookInput } from './looks';
import { distinct, type Limits, type Say } from './boltlen';
import { answerText, type Block, blocksOf, deepText, fieldOf, groupWords, lenAsk, type LenBase, lenOf, type LenRow, type Lengths, LEN_NOTES, lenTable, type LenTable, LIMIT, partAt, rangeText, readLengths, roomed, sumText, tally, growText, unthreaded, whyText, wrongText } from './boltlenask';
import { type Again, againSum, boughtText, change, pickTools, stateText, swapsOf } from './boltswap';
import { frameAt, type Tools, type WrenchResult } from './wrench';
import { keptTools, type RoomRequest, wrenchAsk, type WrenchMarks, type WrenchRequest, type WrenchResponse, wrenchRows } from './wrenchask';

type V3 = [number, number, number];
const span = (s: string): HTMLElement => h('span', {}, s);
const NEW: Rgba = [0.13, 0.6, 0.33, 1];
const MESH = 'bolt-length';
/** 겹친 길이가 보이게, 볼트를 두른 부품은 비쳐 보인다 */
const FAINT = 0.3;
/** 까닭 한 줄: 둘째만 파일의 글이다 */
const whyNodes = (w: readonly string[]): (Node | string)[] => w.flatMap((v, i) => (v ? [...(i ? [' '] : []), i === 1 ? h('bdi', {}, v) : span(v)] : []));
/** 묶음마다 「더 보기」로 늘린 줄 수 */
const SHOWN = new WeakMap<object, number>();

export class BoltLenPane implements WrenchMarks {
  readonly el = h('div', { class: 'wrench len' });
  table: LenTable | null = null;
  private base: LenBase | null = null;
  private limits: Limits;
  private texts: string[] = [];
  private reads: Lengths[] = [];
  private readonly keep = new Set<number>();
  private stop: (() => void) | null = null;
  private error = '';
  /** 바꾼 길이로 다시 본 공구와 그 말(셈하는 동안 · 멈춘 까닭) */
  again: Again | null = null;
  private halt: (() => void) | null = null;
  private readonly tool = h('div', {});
  /** 공구가 나빠지는 길이를 빼고 고르는지. weighing은 아직 대어 보는 중이거나 그만둔 까닭 */
  private tooled = false;
  private weighing = '';
  private shown: { say: Say; label: string } | null = null;
  private key = '';
  private readonly at = new Map<LenRow, number>();
  private readonly fields = h('div', {});
  private readonly told = h('p', { class: 'hint', role: 'status' });
  private readonly list = h('div', {});
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });

  /** seen은 표를 찾을 때 보이던 그물, mm은 장면 단위 하나의 mm, had는 체결 부품 표에 넣어 둔 한계(장면 단위) */
  constructor(private readonly d: StepDoc, private host: Host, private readonly t: FastTable, private readonly seen: readonly string[], private readonly mm: number, had: { held: number | null; least: number | null; most: number | null }, private readonly toolsNow: () => Tools | undefined = () => undefined) {
    const by = (v: number | null): number | null => (v === null ? null : v * mm);
    this.limits = { held: had.held, clear: null, least: by(had.least), most: by(had.most) };
    this.el.append(
      h('h3', { class: 'fit-kind' }, '볼트 종류 줄이기'),
      hintLine('규격이 같은 볼트의 길이를 모아 사 올 종류를 줄입니다. 넣은 값으로 볼트마다 되는 길이를 내고, 살 수 있는 길이 가운데 가장 적은 종류를 고릅니다.'),
      this.fields, this.wrong, this.told, this.list, ...LEN_NOTES.map((s) => hintLine(s)),
    );
    this.fill();
    this.run();
  }
  follow(host: Host): this {
    this.host = host;
    if (this.shown && !this.list.contains(document.activeElement)) this.host.drawMarks();
    return this;
  }
  /** 부품표의 칸(bom.ts) */
  bought(ids: readonly string[], tr: (ko: string) => string): string | undefined {
    const { table: x } = this;
    return x && swapsOf(x).size ? boughtText(this.t, x, ids, this.host.fmt, tr) : undefined;
  }
  drop(): void {
    this.stop?.();
    this.halt?.();
    this.stop = this.halt = null;
    this.shown = null;
    if (this.key) this.host.viewer?.removeMesh?.(MESH);
    this.key = '';
    this.soft();
  }

  // ───────────── 셈 ─────────────
  private run(): void {
    this.stop?.();
    this.error = '';
    const { base, ask, asked } = lenAsk(this.d, this.t, this.seen, this.mm);
    const count = span('');
    const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    const again = (why: string): void => {
      this.stop = null;
      this.error = why;
      this.draw();
    };
    quit.addEventListener('click', () => {
      this.stop?.();
      again('멈췄습니다.');
    });
    this.told.replaceChildren(span('볼트의 앞뒤로 비어 있는 데를 재는 중…'), count, ' ', quit);
    this.stop = this.send(
      (id) => ({ id, type: 'rooms', ...ask }) satisfies RoomRequest,
      (m, over) => {
        if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
        else if (m.type === 'rooms') {
          over();
          this.stop = null;
          roomed(this.d, this.t, base, asked, m.rooms);
          this.base = base;
          this.texts = base.groups.map((g) => g.lengths.map((v) => fieldOf(v, this.host.fmt, this.mm)).join(', '));
          this.solve();
        }
      },
      again,
      '볼트 종류 줄이기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private send(ask: (id: number) => object, on: (m: WrenchResponse, over: () => void) => void, fail: (why: string) => void, missing: string): () => void {
    return work<WrenchResponse & { id: number; type: string }>(() => new Worker(new URL('../worker/wrench.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-wrench' }), ask, on, fail, missing);
  }
  /** 넣은 값으로 다시 셈해 그린다 */
  private solve(): void {
    const { base } = this;
    if (!base) return;
    const by = this.mm / this.host.fmt.factor;
    this.reads = base.groups.map((g, i) => {
      const r = readLengths(this.texts[i]!, by);
      // 칸에는 소수 여섯 자리까지 적는다: 지금 쓰인 길이와 같은 것은 잰 값으로
      r.list = r.list.map((v) => g.lengths.find((x) => Math.abs(x - v) <= Math.max(0.02, 2e-4 * v)) ?? v);
      return r;
    });
    for (const b of base.bolts) delete b.tool;
    this.halt?.();
    this.halt = null;
    this.weighing = '';
    this.take(this.plan(base));
    if (this.tooled && swapsOf(this.table).size) this.weigh(base);
    this.draw();
    this.host.drawMarks();
  }
  private plan(base: LenBase): LenTable {
    return lenTable(this.t, base, this.limits, this.reads.map((r) => (r.bad.length ? [] : r.list)), this.keep);
  }
  private take(x: LenTable, again: Again | null = null): void {
    this.table = x;
    this.again = again;
    this.at.clear();
    this.shown = null;
    this.tool.replaceChildren();
  }
  /** 고른 길이로 공구를 대어 보고, 나빠진 볼트가 있으면 덜 늘려 다시 고른다(620차) */
  private weigh(base: LenBase): void {
    const { d, t, seen, mm } = this;
    const tools = this.toolsNow() ?? keptTools();
    this.weighing = '공구를 대어 보는 중…';
    const fail = (why: string): void => {
      this.halt = null;
      this.weighing = why;
      for (const b of base.bolts) delete b.tool;
      this.draw();
    };
    let ids: string[] = [];
    // 화면의 답은 다 대어 볼 때까지 공구를 보지 않은 것 그대로다. 멈추면 기다리던 답이 오지 않는다
    const run = (to: ReadonlyMap<number, number>): Promise<Pick<Again, 'then' | 'ask'>> =>
      new Promise((ok) => {
        const a = wrenchAsk(d, t, seen, mm, tools, to);
        ids = a.ids;
        this.halt = this.send(
          (id) => ({ id, type: 'wrench', ...a.ask }) satisfies WrenchRequest,
          (m, over) => {
            if (m.type !== 'wrench') return;
            over();
            ok({ then: m.result, ask: a.ask });
          },
          fail,
          '조일 공구 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
        );
      });
    const mine = this.reads;
    void pickTools(this.table!, t, () => this.plan(base), run).then(({ x, a }) => {
      // 마지막 답이 온 바로 뒤에 값을 고쳤으면 버린다
      if (this.reads !== mine || !this.tooled) return;
      this.halt = null;
      this.settle(x, a && { ...a, rows: wrenchRows(a.then, a.ask, t, ids, mm, d) });
    }).catch((e: unknown) => this.reads === mine && fail(failReason(errorText(e))));
  }
  /** 다 대어 본 답으로 다시 그린다. 쓰던 칸에 그대로 있게 한다 */
  private settle(x: LenTable, a: Again | null = null): void {
    const held = document.activeElement;
    const key = held && this.list.contains(held) ? ['data-buy', 'data-keep'].flatMap((k) => (held.hasAttribute(k) ? [`[${k}="${held.getAttribute(k)}"]`] : []))[0] : undefined;
    const text = held instanceof HTMLInputElement && key?.startsWith('[data-buy') ? held.value : null;
    this.weighing = '';
    this.take(x, a);
    this.draw();
    if (a) this.tells(x);
    const now = key ? this.list.querySelector<HTMLInputElement>(key) : null;
    if (now && text !== null) now.value = text;
    now?.focus({ preventScroll: true });
    this.host.drawMarks();
  }

  // ───────────── 넣는 것 ─────────────
  private fill(): void {
    const f = this.host.fmt;
    const field = (key: keyof Limits): HTMLElement => {
      const k = key === 'held' ? 1 : f.factor / this.mm;
      const now = this.limits[key];
      return limitField(LIMIT[key], key === 'held' || !f.unit ? '' : ` (${f.unit})`, now === null ? '' : fieldNum(now * k, Math.max(6, f.places)), this.wrong, (v) => {
        if (v !== null && !(key === 'held' ? v > 0 : v >= 0)) return key === 'held' ? '물릴 길이는 0보다 큰 수입니다.' : '띄울 거리와 나올 길이는 0이거나 그보다 큰 수입니다.';
        this.limits = { ...this.limits, [key]: v === null ? null : v / k };
        const { least, most } = this.limits;
        const cross = least !== null && most !== null && least > most;
        if (!cross) this.solve();
        return cross ? '나올 가장 짧은 길이가 가장 긴 길이보다 큽니다.' : null;
      });
    };
    this.fields.replaceChildren(h('div', { class: 'fit-limits', role: 'group', 'aria-label': '볼트 길이의 한계' }, ...(['held', 'clear', 'least', 'most'] as const).map(field)), this.toolBox());
  }
  private toolBox(): HTMLElement {
    const box = h('input', { type: 'checkbox', 'data-tooled': '' });
    box.checked = this.tooled;
    box.addEventListener('change', () => {
      this.tooled = box.checked;
      this.solve();
    });
    return h('div', {}, h('label', { class: 'check' }, box, span('바꾸면 공구가 나빠지는 길이는 빼고 고르기')), hintLine('「공구가 들어가는지 보기」에 넣은 공구의 치수로 봅니다. 그 치수를 고쳤으면 껐다가 다시 켜십시오.'));
  }
  private buyField(i: number): HTMLElement {
    const f = this.host.fmt;
    const input = h('input', { type: 'text', class: 'dlg-input', value: this.texts[i]!, autocomplete: 'off', spellcheck: 'false', 'data-buy': String(i) });
    input.addEventListener('change', () => {
      this.texts[i] = input.value;
      const held = document.activeElement === input;
      this.solve();
      if (held) this.list.querySelector<HTMLElement>(`[data-buy="${i}"]`)?.focus({ preventScroll: true });
    });
    const bad = this.reads[i]!.bad;
    return h('div', {}, h('label', { class: 'fit-field' }, h('span', {}, span('살 수 있는 길이'), f.unit ? ` (${f.unit})` : ''), input), ...(bad.length ? [h('p', { class: 'dlg-error', role: 'alert' }, span('읽지 못한 길이:'), ' ', h('bdi', {}, bad.join(' ')), ' ', span('길이 사이는 띄우고 소수점은 점으로 적으십시오.'))] : []));
  }

  // ───────────── 답 ─────────────
  private draw(): void {
    const { base, table: x } = this;
    if (this.error) this.told.replaceChildren(...warningNodes(this.error, true));
    if (!base || !x) return this.list.replaceChildren();
    const some = base.bolts.some((b) => !b.skip);
    if (!this.error) {
      const need = [...x.missing.map((k) => LIMIT[k]), ...(x.empty.length ? ['살 수 있는 길이'] : [])];
      const [was, now, moved] = [base.groups.reduce((n, g) => n + g.lengths.length, 0), x.plans.reduce((n, p) => n + p.after.length, 0), x.plans.reduce((n, p) => n + p.changed, 0)];
      this.told.replaceChildren(
        ...(!base.bolts.length || !some ? [span('길이를 셈할 수 있는 볼트가 없습니다.')]
          : need.length ? [span('비어 있어 셈하지 않았습니다:'), ' ', ...need.flatMap((s, i) => [...(i ? [' · '] : []), h('b', {}, span(s))])]
            : [h('b', {}, `모두 ${fmtCount(was)}종류 → ${fmtCount(now)}종류 · 바꿀 볼트 ${fmtCount(moved)}개`), ...this.toolWords(base)]),
      );
    }
    this.list.replaceChildren(
      ...base.groups.map((_, i) => this.group(x, i)),
      ...(x.pairs ? [hintLine(`함께 늘리면 서로 부딪히는 볼트 ${fmtCount(x.pairs)}쌍은 부딪히지 않는 데까지만 늘렸습니다.`)] : []),
      ...(base.headless ? [hintLine(`머리가 없는 멈춤 나사와 스터드 볼트 ${fmtCount(base.headless)}개는 보지 않았습니다.`)] : []),
      ...(x.plans.length ? [...(swapsOf(x).size ? [h('div', { class: 'tree-tools' }, this.looker()), this.tool] : []), h('div', { class: 'tree-tools' }, this.saver('csv', '볼트 길이 CSV로 저장'), this.saver('xlsx', '볼트 길이 엑셀로 저장')), hintLine('체결 부품 표 PDF와 살 목록 CSV, 부품표 CSV에도 바꿀 길이를 적습니다. 파일의 길이도 그대로 남깁니다.')] : []),
    );
  }
  /** 공구를 보고 고른 것인지: 대어 보는 동안과 그만둔 뒤에는 공구를 보지 않은 답이라고 말한다 */
  private toolWords(base: LenBase): (Node | string)[] {
    if (!this.tooled) return [];
    const { weighing } = this;
    if (weighing) {
      const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
      quit.addEventListener('click', () => {
        this.halt?.();
        this.halt = null;
        this.weighing = '멈췄습니다.';
        for (const b of base.bolts) delete b.tool;
        this.draw();
      });
      return [' · ', span(weighing), ' ', span('아래는 공구를 보지 않은 답입니다.'), ...(this.halt ? [' ', quit] : [])];
    }
    const held = base.bolts.filter((b) => b.tool).length;
    return [' · ', span(held ? `공구가 나빠져 덜 늘린 볼트 ${fmtCount(held)}개` : '공구가 나빠지는 볼트 없음')];
  }
  private saver(what: 'csv' | 'xlsx', label: string): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    const save = (): void => {
      const { d, host, t, table } = this;
      const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', save);
      void import('./boltlenpaper')
        .catch(again)
        .then(async (m) => {
          if (m && table && d.lens === this) void host.saveDxf?.(await m.lenFile(what, d, t, table, host.fmt, this.again));
        });
    };
    b.addEventListener('click', once(save));
    return b;
  }
  // ───────────── 바꾼 길이로 공구 다시 보기(619차) ─────────────
  private looker(): HTMLElement {
    const b = h('button', { type: 'button', class: 'btn small' }, '바꾼 길이로 공구가 들어가는지 보기');
    b.addEventListener('click', () => this.look());
    return b;
  }
  /** 지금 길이로 한 번, 바꾼 길이로 한 번 대어 본다 */
  private look(): void {
    const { d, t, seen, mm, table: x } = this;
    if (!x) return;
    this.halt?.();
    const tools = this.toolsNow() ?? keptTools();
    const quit = h('button', { type: 'button', class: 'btn small' }, '멈추기');
    const say = (why: string): void => {
      this.halt = null;
      this.tool.replaceChildren(h('p', { class: 'hint', role: 'status' }, span(why)));
    };
    quit.addEventListener('click', () => {
      this.halt?.();
      say('멈췄습니다.');
    });
    this.tool.replaceChildren(h('p', { class: 'hint', role: 'status' }, span('지금 길이와 바꾼 길이로 공구를 대어 보는 중…'), ' ', quit));
    const swaps = swapsOf(x);
    const run = (ask: ReturnType<typeof wrenchAsk>['ask'], on: (r: WrenchResult) => void): void => {
      this.halt = this.send(
        (id) => ({ id, type: 'wrench', ...ask }) satisfies WrenchRequest,
        (m, over) => {
          if (m.type !== 'wrench') return;
          over();
          this.halt = null;
          on(m.result);
        },
        say,
        '조일 공구 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
      );
    };
    const { ask, ids } = wrenchAsk(d, t, seen, mm, tools, swaps);
    run(wrenchAsk(d, t, seen, mm, tools).ask, (now) => run(ask, (then) => {
      this.again = { now, then, ask, rows: wrenchRows(then, ask, t, ids, mm, d) };
      this.tells(x);
    }));
  }
  private tells(x: LenTable): void {
    const a = this.again!;
    const f = this.host.fmt;
    const { moved, ok, worse, better } = againSum(a, x, swapsOf(x));
    const row = (i: number): HTMLElement => {
      const r = a.rows.find((q) => q.joints.includes(i))!;
      return h('div', { role: 'listitem', class: `vol-line${change(a, i) < 0 ? ' fit-off' : ''}` }, h('b', { class: 'num' }, x.base.tags[i]!), ' ', span(stateText(a.now, i)), ' → ', ...r.lines(f).flatMap((l, k) => [...(k ? [' · '] : []), ...l.flatMap((s, q) => (q ? [' ', span(s)] : [span(s)]))]));
    };
    const list = (title: string, l: number[]): HTMLElement[] => (l.length ? [hintLine(title), ...growList(l, SHOWN, 50, l, h('div', { role: 'list', 'aria-label': title }), row, (n) => `그 밖 ${fmtCount(l.length - n)}줄은 목록에 넣지 않았습니다.`)] : []);
    this.tool.replaceChildren(
      h('p', { class: 'len-sum', role: 'status' }, h('b', {}, `바꿀 볼트 ${fmtCount(moved)}개 가운데 ${fmtCount(ok)}개를 바꾼 길이로 조일 수 있습니다`)),
      ...list('바꾸면 공구가 나빠지는 볼트', worse), ...list('바꾸면 공구가 나아지는 볼트', better),
      ...(worse.length + better.length ? [] : [hintLine('지금 길이일 때와 답이 같습니다.')]),
      hintLine('「공구가 들어가는지 보기」에 넣은 공구의 치수로 봅니다. 치수나 길이를 고쳤으면 다시 누르십시오.'),
    );
  }
  private group(x: LenTable, i: number): HTMLElement {
    const f = this.host.fmt;
    const n = lenOf(f, this.mm);
    const g = x.base.groups[i]!;
    const p = x.plans[i];
    const { words, file } = groupWords(g, f);
    const name = h('p', { class: 'len-name' }, h('b', {}, span(words)), ...file.flatMap((s) => [' · ', h('bdi', {}, s)]), ' ', h('span', { class: 'chip dim-chip' }, `×${fmtCount(g.bolts.length)}`));
    const el = h('section', { class: 'len-group', 'aria-label': words }, name, this.buyField(i));
    if (!p) return el;
    const all = distinct([...g.lengths, ...p.after]);
    const [was, now] = [tally(p.says, all, (s) => s.bolt.now), tally(p.says, all, (s) => s.to)];
    const num = (v: number): HTMLElement => h('td', { class: 'num' }, v ? fmtCount(v) : '—');
    el.append(
      h('p', { class: 'len-sum' }, h('b', {}, sumText(p, g.lengths.length))),
      h('table', { class: 'len-table' }, h('thead', {}, h('tr', {}, ...['길이', '지금 개수', '바꾼 뒤 개수'].map((s) => h('th', { scope: 'col' }, s)))), h('tbody', {}, ...all.map((v, k) => h('tr', { class: !now[k]!.many && 'len-gone' }, h('th', { scope: 'row', class: 'num' }, n(v)), num(was[k]!.many), num(now[k]!.many))))),
    );
    const notes = unthreaded(p);
    if (notes) el.append(h('p', { class: 'hint len-care' }, growText(notes)));
    const blocks = blocksOf(p, n);
    if (blocks.length) el.append(hintLine('한 길이로 모으지 못하는 볼트'), h('div', { role: 'list', 'aria-label': '한 길이로 모으지 못하는 볼트' }, ...blocks.map((b) => this.block(x, b))));
    for (const q of x.deeper[i]!.slice(0, 3)) el.append(h('p', { class: 'hint' }, h('b', { class: 'num' }, q.bolts.map((b) => x.base.tags[b.joint]).join(', ')), ' ', span(deepText(q, n))));
    const rows = x.rows[i]!;
    el.append(...growList(p, SHOWN, 100, rows, h('div', { role: 'list', 'aria-label': '볼트마다 되는 길이' }), (r) => this.row(r), (k) => `그 밖 ${fmtCount(rows.length - k)}줄은 목록에 넣지 않았습니다.`));
    return el;
  }
  private block(x: LenTable, { a, b, text }: Block): HTMLElement {
    const part = partAt(this.t, x.base, this.d);
    const why = (s: Say, k: number): (Node | string)[] => {
      const w = s.fixed || s.stuck ? [answerText(s, lenOf(this.host.fmt, this.mm))] : whyText(s, part, this.host.fmt)[k] ?? [];
      return [h('b', { class: 'num' }, x.base.tags[s.bolt.joint]!), ' ', ...whyNodes(w)];
    };
    return h('div', { role: 'listitem', class: 'vol-line' }, ...why(a, 1), ' · ', ...why(b, 0), ' · ', span(text));
  }
  private row(r: LenRow): HTMLElement {
    const n = lenOf(this.host.fmt, this.mm);
    const { first: s, says } = r;
    const x = this.table!;
    const part = partAt(this.t, x.base, this.d);
    const moved = s.to !== s.bolt.now;
    const label = `볼트 길이 ${r.tags}`;
    const wrong = wrongText(s);
    const el = placeRow(this.d, {
      at: this.at, key: r, many: says.length, label, off: s.stuck || s.fine === false,
      title: says.length > 1 ? '누르면 그 볼트로 가서 바꿀 길이를 겹쳐 보입니다. 다시 누르면 다음 볼트로 갑니다.' : '누르면 그 볼트로 가서 바꿀 길이를 겹쳐 보입니다.',
      nodes: [h('b', { class: 'num' }, r.tags), ' ', span(moved ? answerText(s, n) : n(s.bolt.now))],
      under: [
        ...(moved ? [] : [span(answerText(s, n))]),
        ...(wrong ? [h('b', { class: 'fit-why' }, wrong)] : []),
        ...(s.range ? [span(rangeText(s.range, n))] : []),
        ...whyText(s, part, this.host.fmt).map((w) => h('span', {}, ...whyNodes(w))),
        ...(s.bolt.gap ? [span(`조이면 없어질 수 있는 틈 ${n(s.bolt.gap)}만큼 낮춰 봄`)] : []),
      ],
      go: (i) => this.show(says[i]!, label, `${this.t.joints[s.bolt.joint]!.bolt.size?.label ?? `Ø${n(s.bolt.d)}`} × ${n(says[i]!.to)}`),
    });
    if (!s.bolt.skip) {
      const id = String(s.bolt.joint);
      const box = h('input', { type: 'checkbox', 'data-keep': id });
      box.checked = says.every((q) => this.keep.has(q.bolt.joint));
      box.addEventListener('change', () => {
        for (const q of says) if (box.checked) this.keep.add(q.bolt.joint);
          else this.keep.delete(q.bolt.joint);
        this.solve();
        this.list.querySelector<HTMLElement>(`[data-keep="${id}"]`)?.focus({ preventScroll: true });
      });
      el.append(h('label', { class: 'check len-keep', 'aria-label': `바꾸지 않을 볼트: ${r.tags}` }, box, span('바꾸지 않음')));
    }
    return el;
  }

  // ───────────── 3D ─────────────
  private show(say: Say, label: string, size: string): void {
    const { d, t, mm } = this;
    const j = t.joints[say.bolt.joint]!;
    const f = j.bolt.found!;
    const faces = new Map<string, readonly number[]>();
    const ahead = say.bolt.room?.ahead?.seat;
    for (const seat of [j.bolt.seat, ...j.parts, ...j.washers.flat(), ...j.into.map((q) => q.seat), ...(ahead === undefined || ahead < 0 ? [] : [ahead])]) {
      const id = this.base!.ids[seat]!;
      const table = d.faces!.tables[d.faces!.tableOf.get(id) ?? -1];
      if (table) faces.set(id, seat === j.bolt.seat ? Array.from(table.kinds, (_, k) => k) : []);
    }
    this.shown = { say, label };
    this.size = size;
    const long = Math.max(say.to, say.bolt.now) / mm;
    goTo(d, this.host, faces, label, { at: f.o.map((c, k) => c + (f.a[k]! * long) / 2), dir: f.a, half: Math.max(1.2 * f.wide, 0.8 * long) });
    this.host.drawMarks();
  }
  private size = '';
  /** 비쳐 보이게 한 부품들 */
  private faint: string[] = [];
  private soft(): void {
    const s = this.key ? this.shown!.say.bolt : null;
    const j = s && this.t.joints[s.joint]!;
    const ahead = s?.room?.ahead?.seat ?? -1;
    const now = j ? [...j.parts, ...j.washers.flat(), ...j.into.map((q) => q.seat), ...(ahead < 0 ? [] : [ahead])].map((seat) => this.base!.ids[seat]!) : [];
    if (now.join() === this.faint.join()) return;
    this.faint = now;
    this.host.applyLooks?.();
  }
  looks(inp: LookInput): LookInput {
    if (!this.faint.length) return inp;
    const opacity = new Map(inp.opacity);
    for (const id of this.faint) opacity.set(id, Math.min(FAINT, opacity.get(id) ?? 1));
    return { ...inp, opacity };
  }
  get tagged(): boolean {
    return !!this.shown;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { shown: s, d, t } = this;
    const live = !!s && !spread(d) && this.host.isVisible(t.ids[t.joints[s.say.bolt.joint]!.bolt.seat]!) && d.items?.label === s.label;
    const key = live ? `${s!.say.bolt.joint}|${s!.say.to}` : '';
    if (key !== this.key) {
      if (this.key) v.removeMesh?.(MESH);
      this.key = key;
      if (live) this.paint(v, s!.say);
      this.soft();
    }
    if (!live) return [];
    const f = t.joints[s!.say.bolt.joint]!.bolt.found!;
    const tip = f.o.map((c, k) => c + (f.a[k]! * s!.say.to) / this.mm) as V3;
    return v.project(tip)?.onScreen ? [{ kind: 'point', a: tip, label: this.size }] : [];
  }
  /** 바꿀 길이의 자루: 그린 볼트에 묻히지 않게 조금 굵게 */
  private paint(v: Viewer3d, { bolt, to }: Say): void {
    const f = this.t.joints[bolt.joint]!.bolt.found!;
    const { p, edges } = shaft(f.a, (0.53 * bolt.d) / this.mm, to / this.mm);
    v.setMesh?.({ id: MESH, positions: Float32Array.from(p), edges: Float32Array.from(edges), origin: f.o, color: [...NEW], triangleEdges: false, fit: false });
    v.setItemLooks?.([[MESH, { opacity: 0.6, pickable: false }]]);
  }
}

/** 원점에서 a 쪽으로 long만큼 뻗은 기둥의 그물 */
export function shaft(a: V3, r: number, long: number): { p: number[]; edges: number[] } {
  const [X, Y] = frameAt(a);
  const out = { p: [] as number[], edges: [] as number[] };
  const N = 32;
  const at = (i: number, z: number): V3 => [0, 1, 2].map((k) => r * (X[k]! * Math.cos((2 * Math.PI * i) / N) + Y[k]! * Math.sin((2 * Math.PI * i) / N)) + a[k]! * z) as V3;
  const on = (z: number): V3 => a.map((c) => c * z) as V3;
  for (let i = 0; i < N; i++) {
    out.p.push(...at(i, 0), ...at(i + 1, 0), ...at(i + 1, long), ...at(i, 0), ...at(i + 1, long), ...at(i, long), ...on(0), ...at(i + 1, 0), ...at(i, 0), ...on(long), ...at(i, long), ...at(i + 1, long));
    for (const z of [0, long]) out.edges.push(...at(i, z), ...at(i + 1, z));
  }
  return out;
}
