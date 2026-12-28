/**
 * 가공 견적의 대화 상자(592차 — 「가공 견적 표…」를 누를 때 받는 조각): 부품표의 종류마다 소재의 꼴과 크기 · 무게 · 겉넓이 · 구멍 · 굽힘 · 자르는 길이를 검사 워커에서 찾아 한 줄씩 보이고, 사용자가 넣은
 * 값으로 금액을 셈한다(quote.ts). CSV와 PDF는 quotepaper.ts.
 *
 * - 처음에 켜 둔 것은 고른 부품, 고른 것이 없으면 보이는 부품이다(부품 도면 한 벌과 같다). 볼트처럼 사는 부품을 이름으로 짐작해 빼지 않는다 — 끄면 합과 파일에서 빠지고, 다시 열어도 꺼져 있다
 * - 앱은 값을 정하지 않는다. 비운 칸은 「값 없음」이고 0이 아니다. 넣은 값과 여유는 이 창에서만 기억한다
 * - 595차: 앞 판을 고르면(revisefield.ts) 줄마다와 합에서 늘고 준 양을 함께 적는다. 앞 판도 같은 셈으로 읽으므로 넣은 값과 여유가 두 판에 똑같이 든다
 * - 찾은 답은 문서마다 형상으로 기억해, 다시 열면 바로 나온다. 창을 닫으면 워커를 끝낸다
 */
import { kindRows } from './bom';
import { closeDialog, openDialog } from './dialog';
import { type Fmt, fieldNum, sceneMm } from './display';
import { selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import { fmtCount } from './format';
import { isolateText } from './ftext';
import { growList } from './panelview';
import { massText } from './physics';
import { partialNote } from './placed';
import { errorText, failReason } from './protocol';
import { endWords, formText, grown, holeWords, LACK, priced, type Prices, type QuoteRow, quoteRows, remarksOf, sizeText, stockAsk, sumsOf, type Term, TERMS } from './quote';
import { foldNote, LEGEND, NONE, type Past, PAST, pastBits, PRICE, quoteCsvFile, type Quoted, quotePdf, sumWords, turnBits } from './quotepaper';
import { type Revision, revisionFor } from './revise';
import { type ReviseHost, reviseField } from './revisefield';
import type { SetFile } from './setjob';
import type { StockAnswer, StockRequest, StockResponse } from './stock';
import { warningNodes } from './warnparts';
import { nestLine } from './nestline';
import { weldLine } from './weldline';

/** 앱이 넘기는 것 */
export interface QuoteHost extends ReviseHost {
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: SetFile): Promise<void>;
  /** 부피 적분이 끝나기를 기다린다: 부품의 번호와 질량이 부품표 CSV와 같게. 그사이 다른 문서를 열었으면 거짓 */
  measured(d: StepDoc, why: string): Promise<boolean>;
}

/** 이 창에서 기억하는 것: 값과, 여유(mm) */
const memory: { prices: Record<Term, number | null>; margin: number } = { prices: { kg: null, metre: null, hole: null, bend: null, part: null }, margin: 0 };
const found = new WeakMap<StepDoc, Map<Float32Array, StockAnswer>>();
/** 문서마다 켜 둔 부품의 번호. 저장하면 창이 닫히므로, 다시 열어도 끈 것이 그대로이게 */
const picked = new WeakMap<StepDoc, Set<number>>();
/** 한 번에 그리는 줄의 수(나머지는 「N줄 더 보기」) */
const ROWS = 200;
let seq = 0;

/** 형상들을 검사 워커에 묻는다. 멈추는 함수를 돌려준다 */
function ask(shapes: StockRequest['shapes'], on: { progress: (part: number) => void; done: (list: StockAnswer[]) => void; fail: (why: string) => void }): () => void {
  const id = ++seq;
  const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  let w: Worker | null = null;
  let off = false;
  const end = (go?: () => void): void => {
    if (off) return;
    off = true;
    w?.terminate();
    go?.();
  };
  const fail = (message?: string): void => end(() => on.fail(message ? failReason(message) : gone));
  try {
    w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-quote' });
    w.onmessage = ({ data: m }: MessageEvent<StockResponse>) => {
      if (off || (m.id && m.id !== id)) return;
      if (m.type === 'progress') on.progress(m.done / m.total);
      else if (m.type === 'stocks') end(() => on.done(m.list));
      else fail(m.message);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      if ('message' in ev) fail(ev.message);
      else end(() => on.fail('가공 견적 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.'));
    };
    w.onmessageerror = () => fail();
    w.postMessage({ id, type: 'stocks', shapes } satisfies StockRequest);
  } catch (e) {
    fail(errorText(e));
  }
  return () => end();
}

export async function openQuote(host: QuoteHost, d: StepDoc): Promise<void> {
  if (!(await host.measured(d, '부피를 구하는 중입니다 — 끝나면 가공 견적의 창을 엽니다.'))) return;
  const kinds = kindRows(d);
  /** 지금 문서와(골랐으면) 앞 판에서 물어야 할 형상들. 답은 문서마다 기억한다 */
  const asks = (): { known: Map<Float32Array, StockAnswer>; key: Float32Array; shape: StockRequest['shapes'][number] }[] => {
    const rev = revisionFor(d);
    return [{ doc: d, rows: kinds }, ...(rev ? [{ doc: rev.doc, rows: kindRows(rev.doc) }] : [])].flatMap(({ doc, rows }) => {
      const known = found.get(doc) ?? found.set(doc, new Map()).get(doc)!;
      const { keys, shapes } = stockAsk(doc, rows, known);
      return keys.map((key, i) => ({ known, key, shape: shapes[i]! }));
    });
  };
  let stop: (() => void) | null = null;
  let back = false;
  const dlg = openDialog('가공 견적 표', [], { cls: 'flat quote', note: partialNote(d), onClose: () => (stop?.(), field.stop()) });
  const field = reviseField(host, d, '앞 판의 STEP 파일을 고르면 소재와 가공의 수, 금액이 얼마나 늘고 줄었는지 함께 적습니다.', () => find());
  const box = dlg.el.querySelector('.dlg-body')!;
  const show = (): void => {
    stop = null;
    if (!dlg.el.isConnected || host.doc !== d) return;
    box.replaceChildren(table(host, d, quoteRows(d, found.get(d)!, kinds), field.el, revisionFor(d)));
    // 앞 판의 칸에서 온 것이면 그 칸으로 돌아간다
    if (back) field.el.querySelector('button')?.focus({ preventScroll: true });
    back = false;
  };
  const find = (): void => {
    stop?.();
    back ||= field.el.contains(document.activeElement);
    const list = asks();
    if (!list.length) return show();
    const bar = h('progress', { class: 'cmp-bar', max: 1, value: 0, 'aria-label': '소재와 가공을 찾는 중' });
    box.replaceChildren(h('div', { class: 'flat-box' }, h('p', { class: 'dlg-text' }, '부품마다 소재의 꼴과 구멍, 굽힘을 찾는 중입니다. 창을 닫으면 그만둡니다.'), bar));
    stop = ask(list.map((x) => x.shape), {
      progress: (part) => void (bar.value = part),
      done: (got) => {
        got.forEach((x, i) => list[i]!.known.set(list[i]!.key, x));
        show();
      },
      fail: (why) => {
        stop = null;
        box.replaceChildren(h('p', { class: 'dlg-error', role: 'alert' }, h('span', {}, '소재와 가공을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
      },
    });
  };
  find();
}

function table(host: QuoteHost, d: StepDoc, rows: readonly QuoteRow[], pastEl: HTMLElement, rev: Revision | null): HTMLElement {
  const f = host.fmt;
  const mm = sceneMm(d.scene.units);
  /** 1 mm가 장면 단위로 얼마인지(단위를 모르면 여유도 그 수 그대로) */
  const one = Number.isFinite(mm) ? 1 / mm : 1;
  const chosen = new Set(selectionItemIds(d));
  const held = chosen.size ? undefined : picked.get(d);
  const on = held ?? new Set(rows.filter((r) => r.places.some((p) => p.ids.some((id) => (chosen.size ? chosen.has(id) : host.isVisible(id))))).map((r) => r.no));
  picked.set(d, on);
  const prices = (): Prices => ({ ...memory.prices, margin: memory.margin * one });
  // ── 앞 판(595차): 같은 값과 여유로 ──
  const mm2 = rev ? sceneMm(rev.doc.scene.units) : mm;
  /** 앞 판의 길이를 지금 문서의 단위로 */
  const k = Number.isFinite(mm) && Number.isFinite(mm2) ? mm2 / mm : 1;
  const olds = rev && new Map(quoteRows(rev.doc, found.get(rev.doc)!).map((r) => [r.no, r]));
  const old = (no: number, p: Prices): Quoted => {
    const row = olds!.get(no)!;
    return { cost: priced(row, { ...p, margin: Number.isFinite(mm2) ? memory.margin / mm2 : memory.margin }, mm2), row: { ...row, cut: row.cut && { ...row.cut, outer: row.cut.outer * k, inner: row.cut.inner * k } } };
  };
  const costed = (row: QuoteRow, p: Prices): Quoted => {
    const x = rev?.kinds.get(row.no);
    // 갈라진 종류는 앞 판의 양을 처음 짝에만 넣는다
    return { row, cost: priced(row, p, mm), ...(rev ? { was: x?.was && !x.split ? old(x.was.no, p) : null } : {}) };
  };
  const quoted = (): Quoted[] => {
    const p = prices();
    return rows.filter((r) => on.has(r.no)).map((row) => costed(row, p));
  };
  const past = (): Past | undefined => (rev ? { name: rev.name, gone: rev.gone.map((g) => old(g.row.no, prices())) } : undefined);
  const kg = (v: number): string => massText(v, (x, q) => f.num(x, q));
  const span = (s: string): HTMLElement => h('span', {}, s);
  const join = (l: HTMLElement[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));

  /** 옮길 글과 값 */
  const bit = ([ko, v]: readonly [string, string?]): HTMLElement => h('span', {}, span(ko), ...(v ? [` ${v}`] : []));

  // ── 줄 ──
  const rowsBox = h('div', { class: 'quote-rows' });
  const shown = new WeakMap<StepDoc, number>();
  const bits = (r: QuoteRow, by: number): HTMLElement[] => [
    ...r.bodies.map((b) => {
      const size = `${sizeText(b, (v) => f.lenNum(v))}${f.unit ? ` ${f.unit}` : ''}`;
      return h('b', {}, span(formText(b)), ` ${size}`, ...(b.n > 1 ? [` ×${fmtCount(b.n)}`] : []), ...(by > 0 ? [' ', span(`(여유 넣어 ${sizeText(b, (v) => f.lenNum(v), grown(b, by))})`)] : []));
    }),
    ...r.bodies.flatMap((b) => [...(b.section ? [span(`단면적 ${f.area(b.section)}`)] : []), ...(b.ends ? [span(`끝 각 ${endWords(b, (v) => f.deg(v))}`)] : [])]),
  ];
  /** 615차: 「칠할 넓이」에서 견적에 쓰기로 했으면 번호마다 하나의 칠할 넓이 */
  const coated = d.coat?.painted() ?? null;
  const line = (r: QuoteRow): HTMLElement => {
    const p = prices();
    const one = costed(r, p);
    const { cost } = one;
    const turned = turnBits(one, f).map(bit);
    const cb = h('input', { type: 'checkbox' });
    cb.checked = on.has(r.no);
    cb.addEventListener('change', () => {
      if (cb.checked) on.add(r.no);
      else on.delete(r.no);
      sum();
    });
    const name = r.name && r.id && r.id !== r.name ? `${r.name} (${r.id})` : r.name || r.id;
    const facts = [
      ...bits(r, p.margin),
      ...(cost.stockKg === null ? [] : [span(`소재 무게 ${kg(cost.stockKg)}`)]),
      ...(r.kg === null ? [] : [span(`부품 무게 ${kg(r.kg)}`)]),
      ...(r.area === null ? [] : [span(`겉넓이 ${f.area(r.area)}`)]),
      // 615차: 「칠할 넓이」에서 켰을 때만
      ...(coated?.has(r.no) ? [span(`칠할 넓이 ${f.area(coated.get(r.no))}`)] : []),
      ...(r.cut && !r.uncut ? [span(`자르는 길이 ${f.len(r.cut.outer + r.cut.inner)}`), ...(r.cut.windows ? [span(`안쪽 윤곽 ${fmtCount(r.cut.windows)}곳`)] : [])] : []),
      ...(r.bends ? [span(`굽힘 ${fmtCount(r.bends)}곳`)] : []),
      ...(r.drilled ? [span(`구멍 ${fmtCount(r.drilled)}개`)] : []),
    ];
    const more = [...(r.holes ?? []).map((x) => h('span', {}, ...holeWords(x, f).map((s) => (typeof s === 'string' ? s : span(s.ko))))), ...remarksOf(r).map(span)];
    const each = cost.each !== null ? join([span(`개당 ${f.num(cost.each, 2)}`), h('b', {}, span(`금액 ${f.num(cost.all, 2)}`))]) : cost.lacks.length ? [span('금액 없음:'), ' ', ...join(cost.lacks.map((x) => span(LACK[x])))] : [];
    return h(
      'li',
      {},
      h('label', { class: 'set-row' }, cb, h('span', { class: 'set-no num' }, String(r.no)), name ? h('span', { class: 'set-name', 'data-i18n-ui': '' }, isolateText(name)) : h('span', { class: 'set-name' }, '(이름 없음)'), h('span', { class: 'set-many num' }, `×${fmtCount(r.count)}`)),
      h('div', { class: 'quote-more num' }, ...(facts.length ? [h('p', {}, ...join(facts))] : []), ...(more.length ? [h('p', { class: 'quote-less' }, ...join(more))] : []), ...(turned.length ? [h('p', { class: 'quote-was' }, span('앞 판에서:'), ' ', ...join(turned))] : []), ...(each.length ? [h('p', { class: 'quote-cost' }, ...each)] : [])),
    );
  };
  const draw = (): void => rowsBox.replaceChildren(...growList(d, shown, ROWS, rows, h('ul', { role: 'list' }), line, (n) => `처음 ${fmtCount(n)}개만 보입니다.`));

  // ── 합 ──
  const total = h('div', { class: 'quote-total num', role: 'status' });
  const save = ([['csv', '견적 표 CSV로 저장'], ['pdf', '견적 표 PDF로 저장']] as const).map(([what, label]) => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', () => {
      const list = quoted();
      const off = rows.length - list.length;
      const file = what === 'csv' ? quoteCsvFile(d, list, prices(), f, past()) : quotePdf(d, list, prices(), f, off, past());
      // 저장했다는 알림이 상자 뒤에 있다
      closeDialog();
      if (host.doc === d) void host.saveDxf(file);
    });
    return b;
  });
  const told = (list: readonly Quoted[], x: Past): HTMLElement[] => {
    const { turns, lost } = pastBits(list, x, f);
    return [
      turns.length ? h('p', { class: 'quote-was' }, span(PAST.sum), ' ', ...join(turns.map(bit))) : h('p', { class: 'quote-was' }, PAST.same),
      ...(lost.length ? [h('p', { class: 'quote-less' }, span(PAST.lost), ' ', ...join(lost.map(span)))] : []),
      ...(x.gone.length ? [h('p', { class: 'quote-less' }, span(`${PAST.gone}:`), ' ', ...join(x.gone.map((g) => h('span', { 'data-i18n-ui': '' }, `${isolateText(g.row.name || g.row.id)} ×${fmtCount(g.row.count)}`))))] : []),
    ];
  };
  const sum = (): void => {
    const list = quoted();
    const s = sumsOf(list);
    const before = past();
    for (const b of save) b.disabled = !s.kinds;
    const { facts, notes } = sumWords(s, f);
    const words = s.kinds ? [`켠 부품 ${fmtCount(s.kinds)}종 · ${fmtCount(s.pieces)}개`, ...facts] : ['켠 부품이 없습니다.'];
    // 603차: 제품 탭의 용접 표에서 켠 이음의 합도(부품 하나의 몫이 아니라 줄에는 넣지 않는다)
    const weld = weldLine(d, f);
    const plates = nestLine(d, f);
    total.replaceChildren(h('p', { class: 'quote-sum' }, ...join(words.map(span))), ...(weld ? [h('p', { class: 'quote-less' }, ...join(weld.map(span)))] : []), ...(plates ? [h('p', { class: 'quote-less' }, ...join(plates.map(span)))] : []), ...(notes.length ? [h('p', { class: 'quote-less' }, ...notes.flatMap((x) => [span(x), ' ']))] : []), ...(before ? told(list, before) : []));
  };

  // ── 값 ──
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const field = (label: string, get: () => number | null, set: (v: number | null) => void, tail = ''): HTMLElement => {
    const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', placeholder: tail ? '0' : NONE });
    const v0 = get();
    num.value = v0 === null ? '' : fieldNum(v0, 6);
    num.addEventListener('change', () => {
      const v = Number(num.value.replace(',', '.'));
      wrong.hidden = !(num.validity.badInput || !Number.isFinite(v) || v < 0);
      if (!wrong.hidden) {
        wrong.textContent = '값과 여유는 0이거나 그보다 큰 수입니다. 비우면 값이 없는 것으로 봅니다.';
        return;
      }
      set(num.value === '' ? null : v);
      draw();
      sum();
    });
    return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), num);
  };
  const fields = h(
    'div',
    { class: 'fit-limits', role: 'group', 'aria-label': '값과 여유' },
    ...TERMS.map((t) => field(PRICE[t], () => memory.prices[t], (v) => (memory.prices[t] = v))),
    field('여유(한쪽)', () => (memory.margin ? memory.margin * one * f.factor : null), (v) => (memory.margin = (v ?? 0) / f.factor / one), f.unit ? ` (${f.unit})` : ' '),
  );
  const turn = (label: string, all: boolean): HTMLElement => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', () => {
      for (const r of rows) if (all) on.add(r.no);
      else on.delete(r.no);
      draw();
      sum();
    });
    return b;
  };
  draw();
  sum();
  return h(
    'div',
    { class: 'flat-box' },
    h('p', { class: 'dlg-text' }, '부품마다 드는 소재와 가공의 수입니다. 값을 넣으면 금액을 셈합니다. 넣지 않은 값은 금액에 들지 않습니다.'),
    pastEl,
    fields,
    wrong,
    total,
    h('div', { class: 'set-all' }, turn('모두 켜기', true), turn('모두 끄기', false), h('div', { class: 'set-all quote-save' }, ...save)),
    rowsBox,
    ...[...LEGEND, ...(rows.some((r) => r.folded) ? [foldNote(f)] : []), ...(rows.some((r) => !r.rho && r.places.length) ? ['밀도가 없는 부품은 무게를 비웁니다. 속성 탭에서 재질을 고른 뒤 다시 여십시오.'] : [])].map((s) => h('p', { class: 'dlg-hint' }, s)),
  );
}
