/**
 * 접는 차례의 대화 상자(607차 — 「접는 차례…」를 누를 때 받는 조각): 고른 부품(없으면 보이는 부품)에서 판금을 찾아(검사 워커) 절곡기에서 접는 차례를 찾고(fold.worker.ts), 걸음마다 판을 어떻게 놓는지 · 백게이지의
 * 거리 · 옆모습 · 접은 모양을 보인다. 차례는 손으로 바꿔 볼 수 있고, 닿는 걸음은 그 자리에서 멈춘 모습을 보인다. 파일은 foldpaper.ts.
 *
 * - 공구의 처음 값은 앱이 정한 것이라고 적는다. 고친 값은 이 브라우저에 남는다. 값을 고치면 바로 다시 찾고, 손으로 바꾼 차례는 그대로 두고 다시 대어 본다
 * - 펼친 길이는 「판금 전개도」의 K와 직접 넣은 길이다
 * - 번호는 접는 차례다: 펼친 그림 · 걸음 · 까닭이 같은 번호를 쓴다
 */
import { work } from './askwork';
import { closeDialog, openDialog, selectRow } from './dialog';
import { fieldNum, type Fmt } from './display';
import { selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import { type FileNote } from './facedxf';
import { found, kText, type Laid, lay, type Part, partsOf, times } from './flatjob';
import { sheetShape } from './flatpaper';
import { placeTags } from './flattags';
import { askOf, benchOf, careText, doneText, factText, FIELDS, FORCE, type FoldRequest, type FoldResponse, gaugeText, keepUse, keptUse, LIMITS, mmOf, moveText, numbersOf, PUNCH, seenText, SIDE, SOLID, type Talk, talkOf, whyText } from './foldask';
import { type Bench, type Brake, type Fold, type FoldAnswer, followOrder, groupAt, sizeAfter, toolFault } from './foldorder';
import { foldFile, type FoldWhat } from './foldpaper';
import { type Pic, sidePic, solidPic } from './foldpic';
import { fmtCount } from './format';
import { errorText, failReason } from './protocol';
import { along, type FlatSheet } from './sheetflat';
import type { SheetRequest, SheetResponse } from './sheetmetal';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface FoldHost {
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}
const MISSING = '접는 차례 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.';
const FAULT: Record<NonNullable<ReturnType<typeof toolFault>>, string> = {
  tip: '끝 각은 20°부터 178°까지입니다.',
  vee: '공구의 값은 모두 0보다 큰 수입니다.',
  high: '펀치가 끝의 뾰족한 데보다 짧습니다. 높이를 늘리거나 두께를 줄이십시오.',
  back: '물러난 깊이가 펀치의 높이에 견줘 큽니다. 깊이를 줄이거나 높이를 늘리십시오.',
};
/** 형상마다 손으로 정한 차례(묶음의 번호) */
const orders = new WeakMap<Float32Array, number[]>();

const span = (s: string): HTMLElement => h('span', {}, s);
const join = (l: readonly (HTMLElement | string)[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));

export function openFold(host: FoldHost, d: StepDoc): void {
  const chosen = new Set(selectionItemIds(d));
  const meshes = d.scene.meshes.filter((m) => (chosen.size ? chosen.has(m.id) : host.isVisible(m.id)));
  const known = found.get(d) ?? found.set(d, new Map()).get(d)!;
  const box = h('div', { class: 'flat-box fold' });
  let stop: (() => void) | null = null;
  const dlg = openDialog('접는 차례', [box], { cls: 'flat fold', onClose: () => stop?.() });
  const show = (): void => {
    stop = null;
    if (dlg.el.isConnected && host.doc === d) box.replaceChildren(...body(host, d, partsOf(d, meshes, known), (s) => (stop = s)));
  };
  const shapes: SheetRequest['shapes'] = [];
  const order: Float32Array[] = [];
  // 같은 형상을 여러 자리에 놓았으면 한 번만
  for (const [positions, m] of new Map(meshes.map((x) => [x.positions, x]))) {
    if (known.has(positions)) continue;
    const s = sheetShape(d, m);
    if (!s) known.set(positions, { why: 'mesh' });
    else {
      shapes.push(s);
      order.push(positions);
    }
  }
  if (!shapes.length) return show();
  const count = h('span', {}, ` 0 / ${fmtCount(shapes.length)}`);
  box.append(h('p', { class: 'dlg-text', role: 'status' }, span('판금 부품을 찾는 중…'), count));
  stop = work<SheetResponse>(
    () => new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-folds' }),
    (id) => ({ id, type: 'sheets', shapes }) satisfies SheetRequest,
    (m, end) => {
      if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
      else if (m.type === 'sheets') {
        end();
        order.forEach((p, i) => known.set(p, m.sheets[i]!));
        show();
      }
    },
    (why) => {
      stop = null;
      box.replaceChildren(h('p', { class: 'dlg-text', role: 'alert' }, span('판금 부품을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
    },
    MISSING,
  );
}

function body(host: FoldHost, d: StepDoc, parts: Part[], hold: (stop: (() => void) | null) => void): HTMLElement[] {
  const f = host.fmt;
  const list = parts.flatMap((p) => lay(d, p) ?? []);
  if (!list.length) return [h('p', { class: 'dlg-text' }, '접을 판금 부품이 없습니다. 두께가 한결같은 판을 둥글게 굽힌 부품만 봅니다.')];
  const use = keptUse();
  let now = list[0]!;
  let bench: Bench | null = null;
  let answer: FoldAnswer | null = null;
  let halt: (() => void) | null = null;

  // ── 공구의 칸 ──
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const tell = (why: string): void => {
    wrong.hidden = !why;
    wrong.textContent = why;
  };
  const unit = f.unit ? ` (${f.unit})` : '';
  const per = mmOf(d);
  const field = (label: string, tail: string, get: () => number | null, take: (v: number | null) => string): { el: HTMLElement; show: () => void } => {
    const text = (): string => {
      const v = get();
      return v === null ? '' : fieldNum(Number(v.toPrecision(10)), 6);
    };
    const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: text(), 'aria-label': label });
    el.addEventListener('change', () => {
      const v = el.value === '' ? null : Number(el.value.replace(',', '.'));
      const why = el.validity.badInput || (v !== null && !Number.isFinite(v)) ? '수를 읽지 못했습니다.' : take(v);
      tell(why);
      if (why) return;
      el.value = text();
      keepUse(use);
      seek();
    });
    return { el: h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el), show: () => (el.value = text()) };
  };
  const tools = FIELDS.map((x) => {
    const k = x.unit === 'len' ? f.factor / per : 1;
    const { el } = field(x.name, x.unit === 'len' ? unit : x.unit === 'deg' ? ' (°)' : '', () => use.brake[x.key] * k, (v) => {
      if (v === null || !(v > 0)) return FAULT.vee;
      const next: Brake = { ...use.brake, [x.key]: v / k };
      const bad = toolFault(next);
      if (bad) return FAULT[bad];
      use.brake = next;
      return '';
    });
    return { x, el };
  });
  const goose = (): void => {
    for (const { x, el } of tools) if (x.goose) el.hidden = use.brake.punch !== 'goose';
  };
  const strong = field('인장 강도', ' (N/mm²)', () => use.strong, (v) => {
    if (v !== null && !(v > 0)) return '인장 강도는 0보다 큰 수입니다. 비우면 힘을 셈하지 않습니다.';
    use.strong = v;
    return '';
  });
  const punch = selectRow('펀치의 꼴', Object.entries(PUNCH), use.brake.punch, (v) => {
    const next = { ...use.brake, punch: v as Brake['punch'] };
    const bad = toolFault(next);
    use.brake = next;
    goose();
    tell(bad ? FAULT[bad] : '');
    if (bad) return;
    keepUse(use);
    seek();
  }, '거위목 펀치는 앞쪽(사람 쪽)이 물러나 있어, 안으로 접은 날개가 그 속으로 들어갑니다.');

  // ── 차례 ──
  const told = h('p', { class: 'dlg-text fold-told', role: 'status' });
  const pane = h('div', { class: 'fold-pane' });
  const why = h('p', { class: 'dlg-hint' });
  const save = ([['pdf', 'PDF로 저장'], ['csv', 'CSV로 저장'], ['dxf', '차례 번호를 적은 전개도 DXF로 저장']] as const).map(([what, label]) => {
    const b = h('button', { type: 'button', class: 'btn small', disabled: true }, label);
    b.addEventListener('click', () => {
      const [a, q, x] = [answer, bench, now];
      if (!a || !q || !x.flat) return;
      // 저장했다는 알림이 상자 뒤에 있다
      closeDialog();
      if (host.doc !== d) return;
      try {
        void host.saveDxf(foldFile(what satisfies FoldWhat, d, { ...x, flat: x.flat }, q, a, use, orders.has(x.part.shape), f));
      } catch (e) {
        void host.saveDxf({ notes: [`파일로 내보내지 못했습니다: ${failReason(errorText(e))}`] });
      }
    });
    return b;
  });
  const settle = (a: FoldAnswer | null): void => {
    answer = a;
    const { flat } = now;
    for (const b of save) b.disabled = !a || !flat;
    why.textContent = a && !flat ? '펼치면 서로 겹치는 부품이라 저장하지 않습니다.' : '';
  };
  function seek(): void {
    halt?.();
    halt = null;
    hold(null);
    settle(null);
    const bad = toolFault(use.brake);
    if (bad) return tell(FAULT[bad]);
    const q = (bench = benchOf(d, now, use.brake));
    const own = orders.get(now.part.shape);
    // 손으로 정한 차례는 그대로 두고 새 공구로 다시 대어 본다
    if (own) return draw(followOrder(q, own));
    pane.classList.add('fold-old');
    told.replaceChildren(span('접는 차례를 찾는 중…'));
    const part = h('span', { class: 'num' });
    halt = work<FoldResponse>(
      () => new Worker(new URL('../worker/fold.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-fold' }),
      (id) => ({ id, type: 'order', ...askOf(d, now, use.brake) }) satisfies FoldRequest,
      (m, end) => {
        if (m.type === 'progress') {
          part.textContent = ` ${f.num(m.part * 100, 0)}%`;
          if (!part.isConnected) told.append(part);
        } else if (m.type === 'order') {
          end();
          halt = null;
          hold(null);
          draw(m.answer);
        }
      },
      (text) => {
        halt = null;
        hold(null);
        pane.replaceChildren();
        told.replaceChildren(span('접는 차례를 찾지 못했습니다:'), ' ', ...warningNodes(text, true));
      },
      MISSING,
    );
    hold(halt);
  }
  /** 손으로 차례를 바꾼다. focus는 다시 그린 뒤 초점을 둘 단추 */
  const reorder = (next: number[] | null, focus: string): void => {
    if (next) orders.set(now.part.shape, next);
    else orders.delete(now.part.shape);
    seek();
    // 맨 끝까지 옮겼으면 그 걸음의 다른 단추로
    const other = focus.replace(/^(up|down)/, (v) => (v === 'up' ? 'down' : 'up'));
    ([focus, other, 'find'].flatMap((k) => pane.querySelector<HTMLElement>(`[data-act="${k}"]:not(:disabled)`) ?? [])[0])?.focus({ preventScroll: true });
  };
  function draw(a: FoldAnswer): void {
    const q = bench!;
    settle(a);
    pane.classList.remove('fold-old');
    const own = orders.has(now.part.shape);
    const no = numbersOf(a, q.sheet.bends.length);
    const talk = talkOf(d, f, q, use, no);
    told.replaceChildren(h('b', { class: a.done ? '' : 'fold-no' }, span(doneText(a, own))), ' ', span(seenText(a, own)));
    const order = [...a.steps, ...a.left].map((x) => groupAt(q.sheet, x));
    const swap = (i: number, by: number) => (): void => {
      const next = [...order];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      reorder(next, `${by < 0 ? 'up' : 'down'}${i + by}`);
    };
    const back = h('button', { type: 'button', class: 'btn small', 'data-act': 'find' }, '차례를 다시 찾기');
    back.addEventListener('click', () => reorder(null, 'find'));
    const size = sizeAfter(q.sheet, a.steps, a.steps.length - 1).map((v) => v / per) as [number, number, number];
    pane.replaceChildren(
      ...(own ? [h('div', { class: 'nest-row' }, back)] : []),
      ...(now.flat ? [plan(now, now.flat, no, a, f)] : []),
      h('p', { class: 'dlg-hint' }, '펼친 그림의 번호가 접는 차례입니다. 위로 접는 굽힘선은 긴 점선, 아래로는 짧은 점선입니다.'),
      ...(a.left.length ? [h('div', { class: 'fold-left', role: 'group', 'aria-label': '접지 못한 굽힘' }, h('p', { class: 'dlg-label' }, '접지 못한 굽힘'), h('ul', { role: 'list' }, ...a.left.map((x) => h('li', {}, h('b', { class: 'num' }, x.bends.map((b) => fmtCount(no[b]!)).filter((v, i, l) => l.indexOf(v) === i).join(', ')), ' ', ...join(whyText(x.stuck!, talk).map(span)), ' ', h('span', { class: 'fold-dim' }, x.never ? '어느 모양에서도 접지 못함' : '아래의 차례로 접은 뒤에'), ...(x.stuck!.at === undefined ? [] : [svg(sidePic(q, [...a.steps, x], a.steps.length), `옆에서 본 모습: ${fmtCount(no[x.bends[0]!]!)}`)])))))] : []),
      h('ol', { class: 'fold-steps', role: 'list' }, ...a.steps.map((x, i) => step(x, i, a, talk, swap(i, -1), swap(i, 1), order.length))),
      ...(a.steps.length ? [h('p', { class: 'dlg-text num' }, span(a.steps.length === order.length ? '다 접은 크기' : '여기까지 접은 크기'), ` ${f.lenNum(size[0])} × ${f.lenNum(size[1])} × ${f.len(size[2])}`)] : []),
    );
  }
  function step(x: Fold, i: number, a: FoldAnswer, talk: Talk, up: () => void, down: () => void, all: number): HTMLElement {
    const q = bench!;
    const act = (key: string, label: string, name: string, run: () => void, off: boolean): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'btn small', 'data-act': `${key}${i}`, disabled: off, 'aria-label': name }, label);
      b.addEventListener('click', run);
      return b;
    };
    const n = fmtCount(i + 1);
    const angle = f.deg((q.sheet.bends[x.bends[0]!]!.angle * 180) / Math.PI);
    return h(
      'li',
      { class: `fold-step${x.stuck ? ' fold-stuck' : ''}` },
      h('div', { class: 'nest-head' }, h('p', { class: 'fold-title num' }, h('b', {}, `${n}. `, span(`${angle} 접기`)), ' — ', ...join(moveText(x, !i, talk, now.part.mirror).map(span))), h('div', { class: 'nest-row' }, act('up', '앞으로', `앞으로: ${n}`, up, !i), act('down', '뒤로', `뒤로: ${n}`, down, i + 1 >= all || i + 1 >= a.steps.length))),
      ...(x.stuck ? [h('p', { class: 'dlg-error' }, ...join(whyText(x.stuck, talk).map(span)))] : []),
      h('p', { class: 'nest-facts num' }, ...join([...gaugeText(x, talk).map((s, k) => (k ? span(s) : h('b', {}, span(s)))), ...factText(x, talk).map(span)])),
      ...careText(x, talk, now.part.mirror).map((s) => h('p', { class: 'nest-facts fold-care' }, s)),
      h('div', { class: 'fold-pics' }, svg(sidePic(q, a.steps, i), `옆에서 본 모습: ${n}`), svg(solidPic(q, a.steps, i, now.part.mirror), `접은 모양: ${n}`)),
    );
  }

  goose();
  queueMicrotask(() => told.isConnected && seek());
  return [
    h('p', { class: 'dlg-text' }, '절곡기에서 어떤 차례로 접어야 이미 접은 날개가 공구에 닿지 않는지 봅니다. 공구의 처음 값은 앱이 정한 것이니 쓰는 값으로 고치십시오. 고친 값은 이 브라우저에 남습니다.'),
    ...(list.length > 1 ? [selectRow('접을 부품', list.map((x, i): [string, string] => [String(i), `${x.part.name}${times(x.part)}`]), '0', (v) => {
      now = list[Number(v)]!;
      tell('');
      pane.replaceChildren();
      seek();
    })] : [h('p', { class: 'flat-name', 'data-i18n-ui': '' }, `${now.part.name}${times(now.part)}`)]),
    punch,
    h('div', { class: 'fit-limits', role: 'group', 'aria-label': '공구와 기계' }, ...tools.map((x) => x.el), strong.el),
    wrong,
    told,
    pane,
    h('div', { class: 'dlg-actions nest-save' }, ...save),
    why,
    h('p', { class: 'dlg-hint' }, SIDE),
    h('p', { class: 'dlg-hint' }, SOLID),
    ...LIMITS.map((s) => h('p', { class: 'dlg-hint' }, s)),
    h('p', { class: 'dlg-hint' }, FORCE),
    h('p', { class: 'dlg-hint' }, `펼친 길이는 「판금 전개도」의 K 값(${f.num(Number(kText()), 4)})으로 셈한 것입니다. 길이를 직접 넣은 굽힘은 그 길이입니다.`),
  ];
}

const NS = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(NS, tag);
  for (const [n, v] of Object.entries(attrs)) e.setAttribute(n, String(v));
  e.append(...kids);
  return e;
};
/** 그림 하나. 세로는 아래로 */
function svg({ items, box: [x0, y0, x1, y1] }: Pic, name: string): SVGSVGElement {
  const k = 400 / Math.max(x1 - x0, y1 - y0, 1e-6);
  const at = ([x, y]: readonly [number, number]): string => `${((x - x0) * k).toFixed(1)} ${((y1 - y) * k).toFixed(1)}`;
  const out = el('svg', { viewBox: `0 0 ${((x1 - x0) * k).toFixed(1)} ${((y1 - y0) * k).toFixed(1)}`, role: 'img', 'aria-label': name, class: 'fold-pic' }) as SVGSVGElement;
  for (const { pts, tone, light } of items) out.append(el('path', { class: `fold-${tone}${light === undefined ? '' : ` fold-lit${Math.min(3, Math.floor(light * 4))}`}`, d: `M${pts.map(at).join('L')}${pts.length > 2 ? 'Z' : ''}` }));
  return out;
}
/** 펼친 그림에 접는 차례의 번호를 */
function plan({ plan: p }: Laid, flat: FlatSheet, no: readonly number[], a: FoldAnswer, f: Fmt): HTMLElement {
  const [w, t] = flat.size;
  const k = 1000 / Math.max(w, t);
  const x = (v: number): string => (v * k).toFixed(2);
  const y = (v: number): string => ((t - v) * k).toFixed(2);
  const tags = placeTags(flat, k, (b) => String(no[b]!), { size: () => [28, 28], stub: 8, aside: 3, lead: 16, near: 150, dims: false });
  const pads = [0, 1, 2, 3].map((i) => tags.reduce((m, { box }) => Math.max(m, box ? (i < 2 ? 28 - box.c[i]! : box.c[i - 2]! + 28 - [w * k, t * k][i - 2]!) + 8 : 0), 36)) as [number, number, number, number];
  const pic = el('svg', { viewBox: [-pads[0], -pads[3], w * k + pads[0] + pads[2], t * k + pads[1] + pads[3]].map((v) => v.toFixed(2)).join(' '), role: 'img', 'aria-label': `펼친 그림: ${f.lenNum(w)} × ${f.len(t)}` });
  pic.append(el('path', { class: 'flat-sheet', 'fill-rule': 'evenodd', d: flat.loops.map((l) => `M${l.segs.flatMap((s) => along(s).slice(1)).map((q) => `${x(q[0])} ${y(q[1])}`).join('L')}Z`).join('') }));
  for (const b of flat.bends) pic.append(el('line', { class: p.bends[b.no]!.up ? 'flat-up' : 'flat-down', x1: x(b.a[0]), y1: y(b.a[1]), x2: x(b.b[0]), y2: y(b.b[1]) }));
  for (const { text, box, lead } of tags) {
    if (lead) pic.append(el('line', { class: 'flat-lead', x1: x(lead.line[0][0] / k), y1: y(lead.line[0][1] / k), x2: x(lead.line[1][0] / k), y2: y(lead.line[1][1] / k) }));
    if (!box) continue;
    const c = { x: x(box.c[0] / k), y: y(box.c[1] / k) };
    pic.append(el('circle', { class: Number(text) > a.steps.length || a.steps[Number(text) - 1]?.stuck ? 'flat-dot fold-dot' : 'flat-dot', cx: c.x, cy: c.y, r: 25 }), el('text', { class: 'flat-no', ...c, dy: '0.36em' }, text));
  }
  return h('div', { class: 'flat-pic' }, pic);
}
