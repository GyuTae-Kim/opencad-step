/**
 * 칠할 넓이와 가릴 데(615차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 보이는 부품들에서 칠할 넓이 · 가릴 넓이 · 칠이 들어가지 않는 넓이를 갈라 보이고, 가릴 데마다 마개의 지름과 깊이나 테이프의 넓이와 둘레를 적는다.
 * 셈은 coat.ts · coatseek.ts(워커), 정하는 것과 말은 coatask.ts, 저장은 그때 받는 조각(coatpaper.ts)이다
 *
 * - 워커에는 닿은 틈이 바뀔 때만 다시 묻는다. 언제 칠하는지와 가릴지 말지를 바꾸는 것은 받은 답에서 바로 다시 나눈다
 * - 3D에는 칠할 데 · 가릴 데 · 들어가지 않는 데를 세 색으로 덧입힌다. 부품을 숨기면 그 부품의 칠도 숨는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { type KindRow, kindRows } from './bom';
import type { CoatAsk } from './coat';
import { after, areaText, COAT_LIMITS, coatAsk, type CoatEdits, type CoatMarks, type CoatNumber, coatOk, type CoatRequest, type CoatResponse, coatRows, type CoatRow, type CoatTable, coatTable, type CoatUse, faceKey, type Gap, HOW, keepCoat, keptCoat, type Look, longText, type MaskRow, maskRows, noEdits, paintNeed, type PlainRow, plainRows, plugRows, sideOf, type Sides, START, total, WHY } from './coatask';
import type { CoatFound } from './coatseek';
import { selectRow } from './dialog';
import { fieldNum } from './display';
import { propsPendingFor, spread, type StepDoc } from './doc';
import { h } from './dom';
import { type FindHost, goTo, hintLine, type Host, limitField } from './findgroup';
import type { V3 } from './fits';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { mmOf } from './liftask';
import { growList, pairKeys, placeName } from './panelview';
import { PARTIAL, partial } from './placed';
import { errorText, failReason } from './protocol';

export type CoatHost = Host & Partial<Pick<FindHost, 'saveDxf' | 'fail' | 'measured'>>;
const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
/** 칠할 데 · 가릴 데 · 들어가지 않는 데(견본은 styles.css .mold-key.up · lack · thick이 같은 값으로) */
export const TINT: readonly Rgba[] = [[0.3, 0.66, 0.42, 1], [0.95, 0.68, 0.12, 1], [0.12, 0.36, 0.86, 1]];
const LAYER = ['coat-paint', 'coat-mask', 'coat-block'] as const;
/** 저장하는 조각과 견적에 넘기는 것 */
export interface CoatSource {
  d: StepDoc;
  table: CoatTable;
  rows: CoatRow[];
  masks: MaskRow[];
  plain: PlainRow[];
  side: Sides;
  /** 읽지 못해 뺀 부품들 */
  left: string[];
  /** 그림을 찍을 때 그 자리들만 보인다(null이면 되돌린다) */
  dress?: (seats: readonly number[] | null) => void;
}

export class CoatView implements CoatMarks {
  readonly el = h('section', { class: 'prop-group lift' });
  private readonly mm: number;
  private readonly use: CoatUse = keptCoat();
  private readonly edits: CoatEdits = noEdits();
  private shown = new Set<string>();
  private kinds: KindRow[] = [];
  private asked: { ask: CoatAsk; ids: string[]; left: string[] } | null = null;
  private found: CoatFound | null = null;
  private source: CoatSource | null = null;
  private quoting = false;
  private stop: (() => void) | null = null;
  private drawn: string[] = [];
  private key = '';
  private tint = true;
  private hid: (readonly [id: string, on: boolean])[] | null = null;
  private readonly grown = new WeakMap<object, number>();
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly told = h('div', {});

  constructor(private readonly d: StepDoc, private host: CoatHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.el.addEventListener('keydown', pairKeys);
  }
  /** 제품 탭을 다시 그렸다 */
  follow(host: CoatHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다. 답이 있으면 그대로 둔다 */
  start(): void {
    if (this.found || this.stop) return this.draw();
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
  /** 지금 보이는 부품들로. 부품표의 번호는 부피 적분이 끝나야 정해지기도 한다 */
  private gather(): void {
    const { d, host } = this;
    this.shown = new Set(d.scene.meshes.filter((m) => host.isVisible(m.id)).map((m) => m.id));
    const why = '부피를 구하는 중입니다 — 끝나면 부품의 번호를 정합니다.';
    const go = (): void => {
      this.kinds = kindRows(d);
      this.draw();
      this.run();
    };
    if (propsPendingFor(d, this.shown) && host.measured) {
      this.el.replaceChildren(h('h2', {}, '칠할 넓이와 가릴 데'), h('p', { class: 'hint', role: 'status' }, why));
      void host.measured(d, why).then((same) => same && d.coat === this && go());
    } else go();
  }

  // ───────────────────────── 묻기 ─────────────────────────

  private say(why: string): void {
    this.found = this.source = null;
    this.told.replaceChildren(h('p', { class: 'dlg-error', role: 'status' }, why));
    this.host.drawMarks();
  }
  private run(): void {
    this.halt();
    if (!this.shown.size) return this.say('보이는 부품이 없습니다.');
    const asked = coatAsk(this.d, (id) => this.shown.has(id), this.use.gap);
    this.asked = asked;
    if (!asked.ids.length) return this.say('면을 읽을 수 있는 닫힌 부품이 없습니다.');
    const count = num('');
    this.told.replaceChildren(h('p', { class: 'hint', role: 'status' }, span('닿은 데와 구멍을 찾는 중…'), count, ' ', this.button('멈추기', () => {
      this.halt();
      this.say('멈췄습니다. 값을 바꾸면 다시 봅니다.');
    })));
    this.stop = work<CoatResponse>(
      () => new Worker(new URL('../worker/coat.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-coat' }),
      (id) => ({ id, type: 'coat', ask: asked.ask }) satisfies CoatRequest,
      (m, end) => {
        if (m.type === 'progress') return void (count.textContent = ` ${this.host.fmt.num((100 * m.done) / Math.max(1, m.total), 0)}%`);
        if (m.type !== 'coat') return;
        end();
        this.stop = null;
        this.found = m.found;
        this.split();
      },
      (why) => {
        this.stop = null;
        this.say(why);
      },
      '칠할 넓이를 셈하는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  /** 받은 답을 지금 정한 것으로 다시 나눈다 */
  private split(focus?: string): void {
    const { d, found, asked } = this;
    if (!found || !asked) return;
    const name = (id: string): string => placeName(d, id);
    const table = coatTable(found, asked.ask, asked.ids, this.kinds, name, this.use, this.edits);
    const side = sideOf(table, this.kinds, name);
    this.source = { d, table, rows: coatRows(table, this.kinds, name), masks: maskRows(table, side), plain: plainRows(table, side, d.scene.units === 'inch'), side, left: asked.left, dress: this.dress };
    this.answer(this.source);
    this.host.drawMarks();
    if (focus) [...this.told.querySelectorAll('input')].find((q) => q.getAttribute('aria-label') === focus)?.focus({ preventScroll: true });
  }

  // ───────────────────────── 화면 ─────────────────────────

  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private tick(label: string, own: string | null, on: boolean, set: (on: boolean) => void): HTMLElement {
    const box = h('input', { type: 'checkbox', ...(own ? { 'aria-label': own } : {}) }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => set(box.checked));
    return h('label', { class: 'check' }, box, span(label));
  }
  private field(label: string, key: CoatNumber, wrong: string): HTMLElement {
    const f = this.host.fmt;
    const long = key === 'gap' || key === 'play';
    const k = long ? f.factor / this.mm : 1;
    const tail = long ? (f.unit ? ` (${f.unit})` : '') : key === 'thick' ? ' (µm)' : key === 'ratio' ? '' : ' (%)';
    const v = this.use[key];
    return limitField(label, tail, v === null ? '' : fieldNum(Number((v * k).toPrecision(8)), 6), this.wrong, (x) => {
      const free = key === 'thick' || key === 'solid';
      if (x === null ? !free : !coatOk(key, x / k)) return wrong;
      (this.use as unknown as Record<string, number | null>)[key] = x === null ? null : x / k;
      keepCoat(this.use);
      if (key === 'gap') this.run();
      else this.split();
      return null;
    });
  }
  private draw(): void {
    const { d, use: u } = this;
    const f = this.host.fmt;
    const set = (k: 'thread' | 'fit' | 'touch') => (on: boolean): void => {
      u[k] = on;
      keepCoat(u);
      this.split();
    };
    const kinds = h('div', { role: 'group', 'aria-label': '가릴 것' }, this.tick('나사 구멍', null, u.thread, set('thread')), this.tick('끼우는 구멍과 축', null, u.fit, set('fit')), this.tick('닿는 면', null, u.touch, set('touch')));
    this.fits(kinds);
    this.el.replaceChildren(
      h('h2', {}, '칠할 넓이와 가릴 데'),
      h('p', { class: 'move-say' }, `보는 부품 ${fmtCount(this.shown.size)}개`),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      h('div', { class: 'tree-tools' }, this.button('지금 보이는 부품으로', () => this.gather(), '숨긴 부품을 빼고 다시 봅니다')),
      selectRow('언제 칠하는지', (['each', 'built'] as const).map((k): [string, string] => [k, HOW[k]]), u.how, (v) => {
        u.how = v as CoatUse['how'];
        keepCoat(u);
        this.fits(kinds);
        this.split();
      }),
      kinds,
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '틈과 두께' },
        this.field('맞닿은 것으로 볼 틈', 'gap', '틈은 0.001 mm부터 5 mm까지입니다.'),
        this.field('끼움으로 볼 지름의 틈', 'play', '0부터 20 mm까지입니다.'),
        this.field('도막 두께', 'thick', '0보다 크고 20,000 µm까지입니다. 모르면 비워 두십시오.'),
        this.field('버려지는 몫', 'loss', '0부터 100보다 작은 수까지입니다.'),
        this.field('도료의 고형분(부피)', 'solid', '0보다 크고 100까지입니다. 모르면 비워 두십시오.'),
        this.field('깊은 구멍으로 볼 깊이 ÷ 지름', 'ratio', '0보다 크고 100까지입니다.')),
      hintLine(`처음 값(틈 ${f.len(START.gap / this.mm)} · 지름의 틈 ${f.len(START.play / this.mm)} · 깊이 ÷ 지름 ${START.ratio})은 앱이 정한 것입니다. 고친 값은 이 브라우저에 남습니다.`),
      this.wrong,
      this.told,
      ...COAT_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '칠할 넓이와 가릴 데를 닫습니다')),
    );
    if (this.source) this.answer(this.source);
  }
  /** 조립한 뒤에는 끼운 데와 닿은 데를 가릴 수 없다: 나사 구멍만 고른다 */
  private fits(kinds: HTMLElement): void {
    [...kinds.children].forEach((x, i) => ((x as HTMLElement).hidden = i > 0 && this.use.how === 'built'));
  }
  private answer(s: CoatSource): void {
    const { d, mm, host, use: u } = this;
    const { table: t } = s;
    const f = host.fmt;
    const area = (v: number): string => areaText(f, mm, v);
    const long = (v: number): string => longText(f, mm, v);
    const sum = total(t);
    const need = paintNeed(sum.paint, u);
    const vol = (v: number): string => f.vol(Number((v / mm ** 3).toPrecision(4)));
    const open = (id: string): boolean => (this.told.querySelector(`details[data-part="${id}"]`) as HTMLDetailsElement | null)?.open ?? false;
    const fold = (id: string, title: string, ...body: HTMLElement[]): HTMLElement => h('details', { 'data-part': id, open: open(id) }, h('summary', {}, span(title)), ...body);
    const plugs = plugRows(s.masks);
    const unsure = s.plain.reduce((n, x) => n + x.list.length, 0);
    const metal = t.use.how === 'each' ? t.hardware.filter((seat) => !t.bodies[seat]).length : 0;
    const plugText = (x: { d: number; deep: number; through: boolean }): (Node | string)[] => [num(`Ø${f.lenNum(Number((x.d / mm).toPrecision(9)))}`), ' · ', h('span', {}, `깊이 ${long(x.deep)}`), ' · ', span(x.through ? '관통' : '막힘')];
    this.told.replaceChildren(
      h('p', { class: 'move-say', role: 'status' }, h('b', {}, `칠할 넓이 ${area(sum.paint)}`)),
      h('p', { class: 'move-say' }, span(`가릴 넓이 ${area(sum.mask)}`), ' · ', span(`칠이 들어가지 않는 넓이 ${area(sum.block)}`), ' · ', span(`겉넓이 ${area(sum.area)}`)),
      ...(need ? [h('p', { class: 'move-say' }, span(`마른 도막 ${vol(need.dry)}`), ...(need.wet === null ? [] : [' · ', span(`도료 ${vol(need.wet)}`)])), hintLine('넓이에 두께를 곱하고 버려지는 몫을 더한 이론 값입니다.')] : []),
      ...(s.left.length ? [h('p', { class: 'dlg-error lift-care' }, span(`겉이 닫히지 않았거나 면을 읽지 못한 부품 ${fmtCount(s.left.length)}개는 넣지 않았습니다:`), ' ', ...s.left.slice(0, 3).flatMap((id, i) => [...(i ? [' · '] : []), fileSpan(placeName(d, id))]), ...(s.left.length > 3 ? [' …'] : []))] : []),
      ...(metal ? [hintLine(`볼트 · 너트 · 와셔로 읽은 부품 ${fmtCount(metal)}개는 칠하지 않는 것으로 두었습니다. 「부품마다」에서 켤 수 있습니다.`)] : []),
      ...(unsure ? [h('p', { class: 'dlg-error lift-care' }, `나사인지 모르는 구멍 ${fmtCount(unsure)}개는 칠할 넓이에 들어 있습니다. 나사 구멍이면 「나사인지 모르는 구멍」에서 고르십시오.`)] : []),
      ...(t.deep.n ? [hintLine(`지름의 ${f.num(u.ratio, 2)}배보다 깊은 막힌 구멍 ${fmtCount(t.deep.n)}개(${area(t.deep.area)})는 속까지 칠해지는지 알 수 없습니다.`)] : []),
      ...(t.slots ? [h('p', { class: 'dlg-error lift-care' }, `장공에 끼운 것 ${fmtCount(t.slots)}곳: 장공의 벽은 가릴 데에 넣지 못했습니다. 3D에서 그 면을 고른 뒤 「고른 면 가리기」를 누르십시오.`)] : []),
      ...(t.use.how === 'built' && t.rooms ? [hintLine(`바깥과 이어지지 않는 빈 데 ${fmtCount(t.rooms)}곳의 속은 칠이 들어가지 않는 넓이에 넣었습니다.`)] : []),
      ...(t.rough ? [hintLine('굽은 면끼리 닿았거나 파고든 자리의 넓이는 어림입니다.')] : []),
      this.tick('3D에 세 색으로 보이기', '3D에 세 색으로 보이기', this.tint, (on) => {
        this.tint = on;
        host.drawMarks();
      }),
      h('div', { class: 'print-key' }, h('p', { class: 'mold-key up' }, span('칠할 데')), h('p', { class: 'mold-key lack' }, span('가릴 데')), h('p', { class: 'mold-key thick' }, span('칠이 들어가지 않는 데'))),
      this.picks(),
      h('h3', { class: 'fit-kind' }, '가릴 데'),
      ...(plugs.length ? [h('p', { class: 'move-say' }, span('마개'), ' ', ...plugs.flatMap((x, i) => [...(i ? [' / '] : []), ...plugText(x), num(` ×${fmtCount(x.count)}`)]))] : []),
      ...(s.masks.length ? growList(d, this.grown, 30, s.masks, h('div', { role: 'list', 'aria-label': '가릴 데' }), (x) => this.maskLine(x, area, long, plugText), (n) => `그 밖 ${fmtCount(s.masks.length - n)}줄은 목록에 넣지 않았습니다.`) : [hintLine(t.use.how === 'built' ? '가릴 데가 없습니다. 닿은 데는 칠이 들어가지 않는 넓이에 넣었습니다.' : '가릴 데를 찾지 못했습니다.')]),
      ...(s.plain.length ? [fold('plain', `나사인지 모르는 구멍 ${fmtCount(unsure)}개`, h('div', { role: 'list', 'aria-label': '나사인지 모르는 구멍' }, ...s.plain.map((x) => this.plainLine(x, plugText))))] : []),
      ...(t.gaps.length ? [fold('gaps', `칠한 뒤의 틈 ${fmtCount(t.gaps.length)}곳`, ...this.gapLines(s, long))] : []),
      fold('parts', `부품마다 ${fmtCount(s.rows.length)}줄`, h('div', { role: 'list', 'aria-label': '부품마다' }, ...s.rows.map((r) => this.partLine(r, t, area)))),
      this.tick('가공 견적에 칠할 넓이 쓰기', '가공 견적에 칠할 넓이 쓰기', this.quoting, (on) => {
        this.quoting = on;
      }),
      h('div', { class: 'tree-tools' }, this.button('그림과 표 PDF로 저장', () => this.save('pdf')), this.button('CSV로 저장', () => this.save('csv')), this.button('엑셀로 저장', () => this.save('xlsx'))),
    );
  }
  private maskLine(x: MaskRow, area: (v: number) => string, long: (v: number) => string, plugText: (x: { d: number; deep: number; through: boolean }) => (Node | string)[]): HTMLElement {
    const own = `가리기: ${x.no}`;
    const name = `${x.part ?? '—'}. ${x.name}`;
    const b = h('button', { type: 'button', class: 'link-btn', title: '3D에서 이 자리로 갑니다' }, h('b', { class: 'num' }, `${x.no}.`), ' ', span(WHY[x.why]));
    let at = 0;
    b.addEventListener('click', () => this.go(x.list[at++ % x.list.length]!));
    const plug = x.why === 'thread' || x.why === 'fit';
    const other = x.list[0]!.other;
    return h('div', { role: 'listitem', class: !x.on && 'fit-off' },
      h('div', { class: 'prop-row has-vol' }, b, h('span', { class: 'chip dim-chip' }, `×${fmtCount(x.list.length)}`)),
      h('div', { class: 'vol-line' }, fileSpan(name), ...(other === null ? [] : [' ↔ ', fileSpan(placeName(this.d, this.source!.table.ids[other]!))])),
      h('div', { class: 'vol-line' }, ...(plug ? [...plugText({ d: x.d!, deep: x.deep!, through: x.through }), ' · '] : x.long !== undefined ? [h('span', {}, `폭 ${long(x.d!)}`), ' · ', h('span', {}, `길이 ${long(x.long)}`), ' · ', h('span', {}, `깊이 ${long(x.deep!)}`), ' · '] : x.d !== null ? [num(`Ø${this.host.fmt.lenNum(Number((x.d / this.mm).toPrecision(9)))}`), ' · ', h('span', {}, `감쌀 길이 ${long(x.deep!)}`), ' · '] : []), num(`${x.rough ? '≈ ' : ''}${area(x.area)}`), ...(!plug && x.edge ? [' · ', h('span', {}, `둘레 ${long(x.edge)}`)] : []), ...(x.told && x.why === 'thread' ? [' · ', span('직접 정함')] : [])),
      ...(x.why === 'pick' || x.why === 'part' ? [] : [this.tick('가리기', own, x.on, (on) => {
        for (const m of x.list) {
          if (on) this.edits.off.delete(m.key);
          else this.edits.off.add(m.key);
        }
        // 갈래를 꺼 두고 하나만 켤 수는 없다: 갈래를 켠다
        const kind = x.why === 'touch' ? 'touch' : x.why === 'thread' || x.why === 'screw' ? 'thread' : 'fit';
        if (on && !this.use[kind]) {
          this.use[kind] = true;
          this.draw();
        }
        this.split(own);
      })]));
  }
  private plainLine(x: PlainRow, plugText: (x: { d: number; deep: number; through: boolean }) => (Node | string)[]): HTMLElement {
    const own = `나사 구멍으로 가리기: ${x.part ?? '—'} Ø${x.d.toFixed(3)}`;
    const b = h('button', { type: 'button', class: 'link-btn', title: '3D에서 이 자리로 갑니다' }, ...plugText(x));
    let at = 0;
    b.addEventListener('click', () => this.go(x.list[at++ % x.list.length]!));
    return h('div', { role: 'listitem' },
      h('div', { class: 'prop-row has-vol' }, b, h('span', { class: 'chip dim-chip' }, `×${fmtCount(x.list.length)}`)),
      h('div', { class: 'vol-line' }, fileSpan(`${x.part ?? '—'}. ${x.name}`), ...(x.tap ? [' · ', h('span', {}, `${x.tap}의 밑구멍 지름과 맞음`)] : [])),
      this.tick('나사 구멍으로 가리기', own, false, () => {
        for (const p of x.list) this.edits.tapped.add(p.key);
        this.split(own);
      }));
  }
  private gapLines(s: CoatSource, long: (v: number) => string): HTMLElement[] {
    const { thick } = this.use;
    // 같은 짝은 한 줄로
    const rows: { g: Gap; n: number }[] = [];
    for (const g of s.table.gaps) {
      const had = rows.find((r) => s.side(r.g.hole).no === s.side(g.hole).no && s.side(r.g.pin).no === s.side(g.pin).no && r.g.sides === g.sides && Math.abs(r.g.d - g.d) < 1e-3 && Math.abs(r.g.now - g.now) < 1e-4);
      if (had) had.n++;
      else rows.push({ g, n: 1 });
    }
    return [
      ...(thick === null ? [hintLine('도막 두께를 넣으면 칠한 뒤의 틈을 셈합니다.')] : [hintLine('구멍과 축을 모두 칠하면 지름의 틈이 두께의 네 배만큼, 하나만 칠하면 두 배만큼 줄어듭니다.')]),
      h('div', { role: 'list', 'aria-label': '칠한 뒤의 틈' }, ...rows.map(({ g, n }) => {
        const now = thick === null ? null : after(g, thick);
        const both = thick === null ? null : after(g, thick, 2);
        return h('div', { role: 'listitem', class: now !== null && now < 0 && 'fit-off' },
          h('div', { class: 'prop-row' }, h('span', {}, num(`Ø${this.host.fmt.lenNum(Number((g.d / this.mm).toPrecision(9)))}`), ' · ', h('span', {}, `지금 틈 ${long(g.now)}`)), h('span', { class: 'chip dim-chip' }, `×${fmtCount(n)}`)),
          h('div', { class: 'vol-line' }, fileSpan(s.side(g.hole).name), ' ↔ ', fileSpan(s.side(g.pin).name)),
          ...(now === null ? [] : [h('div', { class: 'vol-line' }, ...(now < 0 ? [h('b', { class: 'fit-why' }, `칠한 뒤 ${long(now)}: 끼워지지 않음`)] : [h('span', {}, `칠한 뒤 ${long(now)}`)]), ...(g.sides < 2 ? [' · ', h('span', {}, `가리지 않으면 ${long(both!)}`)] : []))]));
      })),
    ];
  }
  private partLine(r: CoatRow, t: CoatTable, area: (v: number) => string): HTMLElement {
    const name = `${r.no ?? '—'}. ${r.name}`;
    const own = `칠하기: ${r.no ?? '—'}`;
    const ids = r.seats.flat().map((s) => t.ids[s]!);
    const on = !r.none && !r.seats.flat().every((s) => this.edits.parts.get(t.ids[s]!) === false);
    return h('div', { role: 'listitem', class: !on && 'fit-off' },
      h('div', { class: 'prop-row' }, fileSpan(name), h('span', { class: 'chip dim-chip' }, `×${fmtCount(r.count)}`)),
      ...(r.none ? [] : [h('div', { class: 'vol-line' }, h('span', {}, `칠할 넓이 ${area(r.paint)}`), ' · ', h('span', {}, `가릴 넓이 ${area(r.mask)}`), ' · ', h('span', {}, `칠이 들어가지 않는 넓이 ${area(r.block)}`))]),
      this.tick('칠하기', own, on, (v) => {
        for (const id of ids) this.edits.parts.set(id, v);
        this.split(own);
      }));
  }
  /** 3D에서 고른 면을 가리거나 칠한다 */
  private picks(): HTMLElement {
    const set = (to: 'mask' | 'paint' | null) => (): void => {
      const { d, asked } = this;
      const seat = new Map(asked?.ids.map((id, i) => [id, i]));
      const faces = (d.faceSel.length ? d.faceSel.map((x) => x.face) : d.face ? [d.face] : []).filter((x) => seat.has(x.meshId));
      this.wrong.hidden = faces.length > 0;
      if (!faces.length) return void (this.wrong.textContent = '3D에서 보는 부품의 면을 고른 뒤 누르십시오.');
      for (const x of faces) {
        const i = seat.get(x.meshId)!;
        // 나눠 적은 면은 이어진 것이 함께 바뀐다
        const all = this.found!.coat.bodies[i]!.faces.find((g) => g.fs.includes(x.face))?.fs ?? [x.face];
        for (const f of all) {
          const key = faceKey(this.use.how, x.meshId, asked!.ask.seats[i]!.shape, f);
          if (to) this.edits.faces.set(key, to);
          else this.edits.faces.delete(key);
        }
      }
      this.split();
    };
    return h('div', { class: 'tree-tools', role: 'group', 'aria-label': '고른 면' }, this.button('고른 면 가리기', set('mask'), '3D에서 고른 면을 가릴 데에 넣습니다'), this.button('고른 면 칠하기', set('paint'), '3D에서 고른 면을 가리지 않습니다'), this.button('고른 면 되돌리기', set(null), '앱이 정한 대로 되돌립니다'));
  }
  private save(what: 'pdf' | 'csv' | 'xlsx'): void {
    const { d, host, source } = this;
    if (!source) return;
    void import('./coatpaper').catch(host.fail?.('칠할 넓이의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.coat !== this) return;
      try {
        const file = what === 'csv' ? m.coatCsv(source, host.fmt) : what === 'xlsx' ? await m.coatXlsx(source, host.fmt) : m.coatPdf(source, host.fmt, host.viewer ?? null);
        if (d.coat === this) await host.saveDxf?.(file);
      } catch (e) {
        if (d.coat === this) host.toast?.([`칠할 넓이를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 견적 ─────────────────────────

  painted(): ReadonlyMap<number, number> | null {
    if (!this.quoting || !this.source) return null;
    const by = new Map<number, { n: number; sum: number }>();
    for (const r of this.source.rows) {
      if (r.no === null) continue;
      const had = by.get(r.no) ?? { n: 0, sum: 0 };
      by.set(r.no, { n: had.n + r.count, sum: had.sum + r.paint * r.count });
    }
    return new Map([...by].map(([no, { n, sum }]) => [no, sum / n / this.mm ** 2]));
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return !!this.source;
  }
  private erase(): void {
    for (const id of this.drawn) this.host.viewer?.removeMesh?.(id);
    this.drawn = [];
    this.key = '';
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { source: s, d, mm } = this;
    const seen = s && !spread(d) ? s.table.ids.map((id) => this.host.isVisible(id)) : [];
    const live = !!s && seen.some(Boolean);
    const key = live && this.tint ? `${seen.map(Number).join('')}|${s!.table.use.how}|${JSON.stringify([...s!.masks.map((m) => [m.on, m.area, m.list.length]), s!.rows.map((r) => [r.paint, r.none])])}` : '';
    if (key !== this.key) {
      this.erase();
      if (key) this.paint(v, s!.table, seen);
      this.key = key;
    }
    if (!live) return [];
    return s!.masks.flatMap((x): Annotation3d[] => (x.on ? x.list.flatMap((m): Annotation3d[] => {
      const a = m.at.map((c) => c / mm) as V3;
      return seen[m.seat] && v.project(a)?.onScreen ? [{ kind: 'point', a, label: String(x.no) }] : [];
    }) : []));
  }
  /** 보이는 부품들의 겉을 세 색의 얇은 껍질로. 부품의 면과 겹쳐 얼룩지지 않게 크기의 만분의 다섯만큼 띄운다 */
  private paint(v: Viewer3d, t: CoatTable, seen: readonly boolean[]): void {
    const { asked, found, d } = this;
    const out: number[][] = [[], [], []];
    const b = d.scene.bounds;
    const lift = b ? 5e-4 * Math.hypot(...[0, 1, 2].map((k) => b.max[k]! - b.min[k]!)) : 0;
    const put = (look: Look, q: readonly V3[]): void => {
      const [u, w] = [1, 2].map((i) => q[i]!.map((c, k) => c - q[0]![k]!)) as [V3, V3];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      for (const p of q) out[look]!.push(...p.map((c, k) => c + (lift * n[k]!) / l));
    };
    asked!.ask.seats.forEach((seat, i) => {
      if (!seen[i]) return;
      const { positions: P, indices: I, triStart } = asked!.ask.shapes[seat.shape]!;
      const { matrix: M, origin: o = [0, 0, 0] } = seat;
      const at = (k: number): V3 => {
        const p = [P[k]! + o[0]!, P[k + 1]! + o[1]!, P[k + 2]! + o[2]!];
        return (M ? [0, 1, 2].map((r) => M[r]! * p[0]! + M[r + 4]! * p[1]! + M[r + 8]! * p[2]! + M[r + 12]!) : p) as V3;
      };
      const flip = !!M && M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[4]! * (M[1]! * M[10]! - M[2]! * M[9]!) + M[8]! * (M[1]! * M[6]! - M[2]! * M[5]!) < 0;
      t.looks[i]!.forEach((x, g) => {
        const cut = found!.coat.bodies[i]!.faces[g]!.cut;
        if (x.all === null && x.cut && cut) {
          x.cut.forEach((look, k) => put(look, [0, 1, 2].map((c) => [0, 1, 2].map((r) => cut.at[k * 9 + c * 3 + r]! / this.mm) as V3)));
          return;
        }
        if (x.all === null) return;
        for (const f of x.fs) for (let k = triStart[f]! * 3; k < triStart[f + 1]! * 3; k += 3) {
          const q = [0, 1, 2].map((c) => at((I ? I[k + c]! : k + c) * 3));
          put(x.all, flip ? [q[0]!, q[2]!, q[1]!] : q);
        }
      });
    });
    out.forEach((l, k) => {
      if (!l.length) return;
      const id = LAYER[k]!;
      v.setMesh?.({ id, positions: Float32Array.from(l), edges: new Float32Array(0), color: [...TINT[k]!], triangleEdges: false, fit: false });
      v.setItemLooks?.([[id, { opacity: 1, pickable: false, edgeColor: [...TINT[k]!] }]]);
      this.drawn.push(id);
    });
  }
  /** 그 부품만 보이면서 그 자리로: 닿는 면은 맞닿은 부품을 치워야 보인다 */
  private go(m: { at: V3; out: V3; seat: number; faces: number[]; d?: number | null; area?: number }): void {
    const id = this.source!.table.ids[m.seat]!;
    const half = Math.max(3 * (m.d ?? 0), 0.8 * Math.sqrt(m.area ?? 0), 10) / this.mm;
    goTo(this.d, this.host, new Map([[id, m.faces]]), placeName(this.d, id), { at: m.at.map((c) => c / this.mm), dir: m.out, half });
  }
  /** 종이에 넣을 그림을 찍는 동안: 그 자리들만 보이고 칠도 그것만. null이면 되돌린다 */
  private readonly dress = (seats: readonly number[] | null): void => {
    const v = this.host.viewer;
    const t = this.source?.table;
    if (!v || !t) return;
    if (this.hid) for (const [id, on] of this.hid) v.setItemVisible(id, on);
    this.hid = null;
    this.erase();
    if (!seats) return this.host.drawMarks();
    const own = new Set(seats.map((s) => t.ids[s]!));
    this.hid = this.d.scene.meshes.map((x) => [x.id, v.isVisible(x.id)] as const);
    for (const [id] of this.hid) v.setItemVisible(id, own.has(id));
    this.paint(v, t, t.ids.map((id) => own.has(id)));
  };
}
