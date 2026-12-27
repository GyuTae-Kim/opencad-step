/**
 * 원판에 앉히기의 대화 상자(606차 — 「원판에 앉히기…」를 누를 때 받는 조각): 고른 부품(없으면 보이는 부품)에서 판금과 판을 찾아(검사 워커 — sheetmetal.ts) 두께와 재질이 같은 것끼리 묶고, 넣은 크기의 원판에
 * 몇 장이 드는지 앉혀 본다(nest.worker.ts). 배치를 그림으로 보이고, 부품을 끌거나 단추로 옮기고 빼고 되돌릴 수 있다. 파일은 nestpaper.ts.
 *
 * - 처음에 든 원판의 크기 · 사이 · 가장자리는 앱이 정한 값이고 화면에 그렇게 적는다. 값은 넣은 것만 셈한다
 * - 앉히는 동안 진행을 보이고, 멈추면 그때까지 가장 나은 것을 쓴다. 창을 닫으면 워커를 끝낸다. 앉힌 것과 손으로 옮긴 자리는 문서마다 남아 다시 열면 그대로다
 * - 부품이 겹치거나 사이가 좁거나 넣은 값이 앉힌 뒤에 바뀌었으면 저장하지 않는다
 * - 608차: 원판의 크기를 여럿 넣을 수 있고, 장수를 적은 것은 남은 토막으로 보아 먼저 채운다. 크기와 장수는 묶음마다다
 * - 같은 배치가 여러 장이면 그림은 하나이고, 고치면 그 장들이 모두 바뀐다
 */
import { closeDialog, openDialog, selectRow } from './dialog';
import { fieldNum, type Fmt, sceneMm } from './display';
import { selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import type { FileNote } from './facedxf';
import { kText } from './flatjob';
import { sheetShape } from './flatpaper';
import { fmtCount } from './format';
import { isolateText } from './ftext';
import { boxOf, type Fault, goBy, type P2, placeOf, pushed, scrap, type Seat, type Stock } from './nest';
import { BENDS, askOf, gather, HOW, type Layout, nested, type NestGroup, type NestKind, type NestPrices, type NestRequest, type NestResponse, type NestTab, type NestUse, type NestWhy, numbersText, placed, settle, TURNS } from './nestask';
import { groupText, nestFile, type NestWhat } from './nestpaper';
import { partialNote } from './placed';
import { errorText, failReason } from './protocol';
import { work } from './askwork';
import { along } from './sheetflat';
import type { SheetRequest, SheetResponse, SheetResult } from './sheetmetal';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface NestHost {
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}
const WHY: Record<NestWhy, string> = {
  mesh: '닫힌 입체의 면과 모서리로 읽을 수 없음',
  flat: '굽힌 곳이 없음',
  thick: '두께가 고르지 않음',
  bend: '안과 밖의 반지름 차이가 두께와 다른 굽힘이 있음',
  sharp: '각지게 꺾이거나 맞붙은 판임',
  formed: '원기둥이 아닌 굽은 면이 있음',
  edge: '가장자리가 판에 수직이 아님',
  closed: '닫힌 고리라 어디를 자를지 알 수 없음',
  lap: '펼치면 서로 겹침',
  block: '판으로 보기에는 두꺼움(두께가 너비의 ¼을 넘음)',
  skew: '축마다 다르게 늘린 자리',
};
/** 이 창에서 기억하는 것(길이는 mm). 원판의 크기와 값은 묶음마다. own은 사람이 고쳤는지: 아니면 인치 문서에서는 인치로 떨어지는 값에서 시작한다 */
const START = { mm: { sheet: [2438, 1219], gap: 5, edge: 10, step: 10 }, inch: { sheet: [2438.4, 1219.2], gap: 5.08, edge: 10.16, step: 12.7 } } as const;
const memory: { use: Omit<NestUse, 'sheet'>; sheet: P2; prices: Omit<NestPrices, 'sheet'>; step: number; own: boolean } = { use: { more: [], gap: 0, edge: 0, turns: 'quarter', flip: false, how: 'shape', sets: 1 }, sheet: [0, 0], prices: { metre: null, pierce: null }, step: 0, own: false };
/** 형상마다의 판금 답(굽힌 곳이 없는 판까지) */
const known = new WeakMap<StepDoc, Map<Float32Array, SheetResult>>();
/** 그림마다의 번호(윤곽을 나눠 쓰는 이름표가 문서에서 하나뿐이게) */
let pictures = 0;
const MISSING = '원판에 앉히는 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.';

export function openNest(host: NestHost, d: StepDoc): void {
  const chosen = new Set(selectionItemIds(d));
  const meshes = d.scene.meshes.filter((m) => (chosen.size ? chosen.has(m.id) : host.isVisible(m.id)));
  const read = known.get(d) ?? known.set(d, new Map()).get(d)!;
  const box = h('div', { class: 'flat-box nest' });
  let stop: (() => void) | null = null;
  const dlg = openDialog('원판에 앉히기', [box], { cls: 'flat nest', note: partialNote(d), onClose: () => stop?.() });
  const show = (): void => {
    stop = null;
    if (dlg.el.isConnected && host.doc === d) box.replaceChildren(...table(host, d, new Set(meshes.map((m) => m.id)), read, (s) => (stop = s)));
  };
  const shapes: SheetRequest['shapes'] = [];
  const order: Float32Array[] = [];
  // 같은 형상을 여러 자리에 놓았으면 한 번만
  for (const [positions, m] of new Map(meshes.map((x) => [x.positions, x]))) {
    if (read.has(positions)) continue;
    const s = sheetShape(d, m);
    if (!s) read.set(positions, { why: 'mesh' });
    else {
      shapes.push(s);
      order.push(positions);
    }
  }
  if (!shapes.length) return show();
  const count = h('span', {}, ` 0 / ${fmtCount(shapes.length)}`);
  box.append(h('p', { class: 'dlg-text', role: 'status' }, h('span', {}, '판과 판금을 찾는 중…'), count));
  stop = work<SheetResponse>(
    () => new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-plates' }),
    (id) => ({ id, type: 'sheets', shapes, level: true }) satisfies SheetRequest,
    (m, end) => {
      if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
      else if (m.type === 'sheets') {
        end();
        order.forEach((p, i) => read.set(p, m.sheets[i]!));
        show();
      }
    },
    (why) => {
      stop = null;
      box.replaceChildren(h('p', { class: 'dlg-text', role: 'alert' }, h('span', {}, '판과 판금을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
    },
    MISSING,
  );
}

const span = (s: string): HTMLElement => h('span', {}, s);
const join = (l: readonly (HTMLElement | string)[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));

function table(host: NestHost, d: StepDoc, ids: ReadonlySet<string>, read: ReadonlyMap<Float32Array, SheetResult>, hold: (stop: (() => void) | null) => void): HTMLElement[] {
  const { groups, rest } = gather(d, ids, read);
  const f = host.fmt;
  /** mm → 화면의 수 */
  const mm = sceneMm(d.scene.units) || 1;
  const len = (v: number): string => f.len(v / mm);
  const num = (v: number): string => f.lenNum(v / mm);
  const long = (v: number): string => (Number.isFinite(sceneMm(d.scene.units)) ? `${f.num(v / 1000, 2)} m` : f.len(v));
  const others = rest.length ? h('p', { class: 'dlg-hint' }, span(`앉히지 않은 부품 ${fmtCount(rest.reduce((n, x) => n + x[1], 0))}개:`), ' ', ...join(rest.map(([why, n]) => h('span', {}, span(WHY[why]), ` ${fmtCount(n)}`)))) : null;
  if (!groups.length) return [h('p', { class: 'dlg-text' }, '원판에 앉힐 판이나 판금이 없습니다. 두께가 한결같은 판과, 그것을 둥글게 굽힌 부품만 앉힙니다.'), ...(others ? [others] : [])];

  const same = (a: NestGroup, b: NestGroup): boolean => a.key === b.key && a.kinds.length === b.kinds.length && a.kinds.every((k, i) => k.label === b.kinds[i]!.label && k.ids.join() === b.kinds[i]!.ids.join() && k.area === b.kinds[i]!.area);
  if (!memory.own) {
    const { sheet, gap, edge, step } = START[d.scene.units === 'inch' ? 'inch' : 'mm'];
    Object.assign(memory, { sheet: [...sheet], step });
    Object.assign(memory.use, { gap, edge });
  }
  const kept = nested.get(d) ?? [];
  const tabs = groups.map((g): NestTab => {
    const had = kept.find((t) => same(t.g, g));
    if (had) return had;
    const t: NestTab = { g, use: { ...memory.use, more: [], sheet: [...memory.sheet] }, price: null, off: new Set(), across: new Set(), sheets: [], of: [], out: [], left: [], all: [], sum: { sheets: 0, scraps: 0, least: 0, pieces: 0, room: 0, used: 0, cut: 0, loops: 0, unpriced: 0, money: null }, faults: [], past: [] };
    return t;
  });
  nested.set(d, tabs);
  /** 앉힌 때의 물음과, 지금 칸들의 물음 */
  const own = (u: NestUse): NestUse => ({ ...u, sheet: [...u.sheet], more: u.more.map((x) => ({ ...x, size: [...x.size] })) });
  const drafts = tabs.map((t) => ({ use: own(t.use), off: new Set(t.off), across: new Set(t.across) }));
  const stale = (i: number): boolean => {
    const [t, x] = [tabs[i]!, drafts[i]!];
    const same = (p: ReadonlySet<number>, q: ReadonlySet<number>): boolean => p.size === q.size && [...p].every((k) => q.has(k));
    return JSON.stringify(t.use) !== JSON.stringify(x.use) || !same(t.off, x.off) || !same(t.across, x.across);
  };
  /** 아직 한 번도 앉히지 않은 묶음(고른 것을 바꿔 다시 열면 앞서 앉힌 묶음과 섞인다). 빼고 저장하지 않는다 */
  const bare = (t: NestTab): boolean => !t.sheets.length && !t.left.some(Boolean) && t.off.size < t.g.kinds.length;
  const prices = (): NestPrices => ({ ...memory.prices, sheet: null });

  // ── 칸 ──
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const tell = (why: string): void => {
    wrong.hidden = !why;
    wrong.textContent = why;
  };
  /** 수를 넣는 칸. take가 까닭을 돌려주면 받지 않는다. 비울 수 있으면 null이 온다 */
  const field = (label: string, tail: string, get: () => number | null, take: (v: number | null) => string, name = label): HTMLElement => {
    const show = (): string => {
      const v = get();
      return v === null ? '' : fieldNum(v, 6);
    };
    const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: show(), 'aria-label': name });
    el.addEventListener('change', () => {
      const v = el.value === '' ? null : Number(el.value.replace(',', '.'));
      const why = el.validity.badInput || (v !== null && !Number.isFinite(v)) ? '수를 읽지 못했습니다.' : take(v);
      tell(why);
      if (why) return;
      memory.own = true;
      el.value = show();
      mark();
    });
    return h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el);
  };
  const unit = f.unit ? ` (${f.unit})` : '';
  /** 화면의 길이 ↔ mm */
  const shown = (v: number): number => Number(((v / mm) * f.factor).toPrecision(10));
  const taken = (v: number): number => (v / f.factor) * mm;
  const every = (set: (u: NestUse) => void): void => {
    set(memory.use as NestUse);
    for (const x of drafts) set(x.use);
  };
  const lengthField = (label: string, key: 'gap' | 'edge'): HTMLElement =>
    field(label, unit, () => shown(memory.use[key]), (v) => {
      if (v === null || v < 0) return '부품 사이와 가장자리 여유는 0이거나 그보다 큰 수입니다.';
      every((u) => (u[key] = taken(v)));
      return '';
    });
  const priceField = (label: string, get: () => number | null, set: (v: number | null) => void, name = label): HTMLElement =>
    field(label, '', get, (v) => {
      if (v !== null && v < 0) return '값은 0이거나 그보다 큰 수입니다. 비우면 값이 없는 것으로 봅니다.';
      set(v);
      for (const t of tabs) settle(t, prices());
      views.forEach((x) => x.draw());
      mark();
      return '';
    }, name);
  const turnField = selectRow('돌려 놓기', Object.entries(TURNS), memory.use.turns, (v) => {
    every((u) => (u.turns = v as NestUse['turns']));
    views.forEach((x) => x.list());
    mark();
  }, '결이나 압연 방향이 있는 재료는 반 바퀴만 돌립니다. 결은 원판의 가로 방향이고, 부품은 긴 쪽을 결에 맞춥니다.');
  const howField = selectRow('놓는 법', Object.entries(HOW), memory.use.how, (v) => {
    every((u) => (u.how = v as NestUse['how']));
    mark();
  });
  const flip = h('input', { type: 'checkbox' });
  flip.checked = memory.use.flip;
  flip.addEventListener('change', () => {
    every((u) => (u.flip = flip.checked));
    mark();
  });

  // ── 앉히기 ──
  let halt: (() => void) | null = null;
  const go = h('button', { type: 'button', class: 'btn primary' }, '앉히기');
  const cease = h('button', { type: 'button', class: 'btn', hidden: true }, '멈추고 이 결과 쓰기');
  const bar = h('progress', { class: 'cmp-bar', max: 1, value: 0, 'aria-label': '원판에 앉히는 중', hidden: true });
  const told = h('p', { class: 'dlg-text nest-told', role: 'status' });
  const working = (on: boolean): void => {
    go.disabled = on;
    cease.hidden = bar.hidden = !on;
    if (on) bar.value = 0;
  };
  /** 묶음들을 앉힌다. more면 그대로 두고 사람이 뺀 것만 더 앉힌다 */
  const run = (list: readonly number[], more = false): void => {
    halt?.();
    const best = new Map<number, Extract<NestResponse, { type: 'best' }>['result']>();
    const used = list.map((i) => ({ use: own(drafts[i]!.use), off: new Set(drafts[i]!.off), across: new Set(drafts[i]!.across) }));
    const asks = list.map((i, n) => {
      const t = tabs[i]!;
      if (!more) return askOf(t.g, used[n]!.use, used[n]!.off, used[n]!.across, 'part', t.price);
      const ask = askOf(t.g, t.use, t.off, t.across, 'part', t.price);
      return { ...ask, fixed: t.sheets, fixedOf: t.of, parts: ask.parts.map((p, k) => ({ ...p, n: t.out[k] ?? 0 })) };
    });
    const finish = (say: string): void => {
      halt = null;
      hold(null);
      const back = document.activeElement === cease;
      working(false);
      if (back) go.focus({ preventScroll: true });
      list.forEach((i, n) => {
        const got = best.get(n);
        const t = tabs[i]!;
        if (!got) return;
        const lost = t.g.kinds.map((_, k) => got.left.find((x) => x.part === k)?.n ?? 0);
        if (more) t.past.push({ sheets: t.sheets, of: t.of, out: t.out });
        else Object.assign(t, { ...used[n], left: lost, past: [] });
        t.out = more ? lost : [];
        t.sheets = got.sheets.map((l) => l.slice());
        t.of = got.of;
        settle(t, prices());
      });
      views.forEach((x) => x.draw());
      mark();
      told.textContent = say;
    };
    working(true);
    told.textContent = '원판에 앉히는 중입니다. 더 나은 배치를 찾는 동안 언제든 멈출 수 있습니다.';
    const cut = work<NestResponse>(
      () => new Worker(new URL('../worker/nest.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-nest' }),
      (id) => ({ id, type: 'nests', asks }) satisfies NestRequest,
      (m, end) => {
        if (m.type === 'progress') bar.value = (m.at + m.part) / asks.length;
        else if (m.type === 'best') best.set(m.at, m.result);
        else if (m.type === 'nests') {
          end();
          finish('');
        }
      },
      (why) => {
        halt = null;
        hold(null);
        working(false);
        told.replaceChildren(span('앉히지 못했습니다:'), ' ', ...warningNodes(why, true));
      },
      MISSING,
    );
    halt = () => {
      cut();
      finish('멈춘 때까지 찾은 배치입니다. 다시 앉히면 처음부터 찾습니다.');
    };
    hold(cut);
  };
  cease.addEventListener('click', () => halt?.());
  go.addEventListener('click', () => run(tabs.map((_, i) => i)));

  // ── 저장 ──
  const why = h('p', { class: 'dlg-hint' });
  const save = ([['dxf', 'DXF로 저장'], ['pdf', '배치도 PDF로 저장'], ['xlsx', '엑셀로 저장'], ['csv', 'CSV로 저장']] as const).map(([what, label]) => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', () => {
      // 저장했다는 알림이 상자 뒤에 있다
      closeDialog();
      if (host.doc !== d) return;
      void nestFile(what satisfies NestWhat, d, tabs, prices(), f)
        .then((x) => host.saveDxf(x))
        .catch((e: unknown) => host.saveDxf({ notes: [`파일로 내보내지 못했습니다: ${failReason(errorText(e))}`] }));
    });
    return b;
  });
  const whole = h('p', { class: 'nest-sum num' });
  /** 저장할 수 있는지와 그 까닭, 넣은 값이 바뀌었는지 */
  function mark(): void {
    const old = tabs.some((t, i) => bare(t) || (t.sheets.length > 0 && stale(i)));
    const bad = tabs.reduce((n, t) => n + t.faults.length, 0);
    const none = tabs.every((t) => !t.sheets.length);
    for (const b of save) b.disabled = none || old || bad > 0;
    why.textContent = none ? '' : old ? '넣은 값이나 부품이 앉힌 뒤에 바뀌었습니다. 다시 앉히면 저장할 수 있습니다.' : bad ? `겹치거나 사이가 좁은 데가 ${fmtCount(bad)}곳 있어 저장하지 않습니다. 붉은 부품을 옮기거나 되돌리십시오.` : '앉힌 뒤에 부품끼리의 거리와 가장자리 여유, 개수를 처음부터 다시 재어 맞는지 봤습니다.';
    const paid = tabs.filter((t) => t.sum.money !== null);
    whole.hidden = none || tabs.length < 2;
    whole.replaceChildren(...join([h('b', {}, span(`원판 모두 ${fmtCount(tabs.reduce((n, t) => n + t.sum.sheets, 0))}장`)), ...(tabs.some((t) => t.sum.scraps) ? [span(`남은 토막 ${fmtCount(tabs.reduce((n, t) => n + t.sum.scraps, 0))}장`)] : []), ...(paid.length ? [span(`금액 ${f.num(paid.reduce((n, t) => n + t.sum.money!, 0), 2)}`)] : [])]));
    views.forEach((x) => x.stale());
  }
  const views = tabs.map((t, i) => section(i, t));

  /** 묶음 하나의 칸과 부품과 배치 */
  function section(i: number, t: NestTab): { el: HTMLElement; draw: () => void; list: () => void; stale: () => void } {
    const x = drafts[i]!;
    const name = groupText(t, d, f);
    const side = (label: string, k: 0 | 1): HTMLElement =>
      field(label, unit, () => shown(x.use.sheet[k]), (v) => {
        if (v === null || !(v > 0)) return '원판의 크기는 0보다 큰 수입니다.';
        x.use.sheet[k] = taken(v);
        memory.sheet[k] = x.use.sheet[k];
        return '';
      }, `${label}: ${name}`);
    /** 다른 크기의 원판과 남은 토막: 한 줄에 하나 */
    const stock = h('div', { class: 'nest-stock' });
    const lines = (): void => {
      const cell = (label: string, n: number, get: () => number | null, take: (v: number | null) => string): HTMLElement => field(label, label === '가로' || label === '세로' ? unit : '', get, take, `${n}. ${label}: ${name}`);
      const add = h('button', { type: 'button', class: 'btn small', 'data-act': 'stock' }, '다른 크기나 남은 토막 더하기');
      add.addEventListener('click', () => {
        x.use.more.push({ size: [...x.use.sheet], n: null, price: null });
        lines();
        mark();
        stock.querySelector<HTMLInputElement>('li:last-child input')?.focus({ preventScroll: true });
      });
      const side = (m: Stock, k: 0 | 1) => (v: number | null): string => {
        if (v === null || !(v > 0)) return '원판의 크기는 0보다 큰 수입니다.';
        m.size[k] = taken(v);
        return '';
      };
      stock.replaceChildren(
        ...(x.use.more.length
          ? [
              h('ul', { role: 'list', 'aria-label': `다른 크기와 남은 토막: ${name}` }, ...x.use.more.map((m, k) => {
                const drop = h('button', { type: 'button', class: 'btn small', 'aria-label': `빼기: ${k + 1}` }, '빼기');
                drop.addEventListener('click', () => {
                  x.use.more.splice(k, 1);
                  lines();
                  mark();
                  stock.querySelector<HTMLElement>('[data-act=stock]')?.focus({ preventScroll: true });
                });
                return h('li', { class: 'fit-limits' }, cell('가로', k + 1, () => shown(m.size[0]), side(m, 0)), cell('세로', k + 1, () => shown(m.size[1]), side(m, 1)), cell('있는 장수', k + 1, () => m.n, (v) => {
                  if (v !== null && (!(v >= 1) || !Number.isInteger(v))) return '있는 장수는 1이거나 그보다 큰 정수입니다. 비우면 얼마든지 사는 크기로 봅니다.';
                  m.n = v;
                  return '';
                }), cell('원판 1장의 값', k + 1, () => m.price, (v) => {
                  if (v !== null && v < 0) return '값은 0이거나 그보다 큰 수입니다. 비우면 값이 없는 것으로 봅니다.';
                  m.price = v;
                  return '';
                }), drop);
              })),
              h('p', { class: 'dlg-hint' }, '있는 장수를 적은 것은 남은 토막으로 보아 작은 것부터 먼저 채웁니다. 비운 것은 새로 사는 크기이고, 모든 크기에 값을 넣으면 값이 적은 쪽으로, 아니면 넓이가 작은 쪽으로 섞습니다.'),
            ]
          : []),
        add,
      );
    };
    const parts = h('ul', { class: 'nest-parts', role: 'list' });
    const list = (): void =>
      parts.replaceChildren(
        ...t.g.kinds.map((k, n) => {
          const on = h('input', { type: 'checkbox' });
          on.checked = !x.off.has(n);
          on.addEventListener('change', () => {
            if (on.checked) x.off.delete(n);
            else x.off.add(n);
            mark();
          });
          const turn = h('input', { type: 'checkbox' });
          turn.checked = x.across.has(n);
          turn.addEventListener('change', () => {
            if (turn.checked) x.across.add(n);
            else x.across.delete(n);
            mark();
          });
          return h(
            'li',
            {},
            h('label', { class: 'set-row' }, on, h('span', { class: 'set-no num' }, k.label), h('span', { class: 'set-name', 'data-i18n-ui': '' }, k.name), h('span', { class: 'set-many num' }, `×${fmtCount(k.ids.length * x.use.sets)}`)),
            h('p', { class: 'nest-facts num' }, ...join([span(`${num(k.flat.size[0])} × ${len(k.flat.size[1])}`), ...(k.flat.bends.length ? [span(`굽힘 ${fmtCount(k.flat.bends.length)}곳`)] : []), ...(k.mirror ? [span('거울에 비친 부품')] : [])])),
            ...(x.use.turns === 'grain' ? [h('label', { class: 'check nest-across' }, turn, span('결에 직각으로'))] : []),
          );
        }),
      );
    const sum = h('p', { class: 'nest-sum num' });
    const less = h('div', {});
    const boards = h('div', { class: 'nest-boards' });
    const bendy = h('p', { class: 'dlg-hint', hidden: true }, BENDS);
    /** 고치는 배치(첫 원판의 번호)와 고른 부품 */
    let open: { no: number; seat: number } | null = null;

    /** 배치 하나를 고친다: 그 배치인 원판이 모두 바뀐다 */
    const edit = (l: Layout, next: Seat[], out: number[] | null, seat: number): void => {
      t.past.push({ sheets: t.sheets, of: t.of, out: t.out });
      t.sheets = t.sheets.map((s, no) => (l.nos.includes(no) ? next : s));
      if (out) t.out = t.g.kinds.map((_, k) => (t.out[k] ?? 0) + (out[k] ?? 0) * l.nos.length);
      open = next.length ? { no: l.nos[0]!, seat } : null;
      settle(t, prices());
      draw();
      mark();
    };
    const back = (to: number): void => {
      const was = t.past[to];
      if (!was) return;
      t.past.length = to;
      Object.assign(t, { sheets: was.sheets, of: was.of, out: was.out });
      settle(t, prices());
      open = open && t.sheets[open.no] ? { no: open.no, seat: Math.min(open.seat, t.sheets[open.no]!.length - 1) } : null;
      draw();
      mark();
    };
    const draw = (): void => {
      const { sum: s } = t;
      const focus = boards.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.act : undefined;
      sum.hidden = !t.sheets.length;
      const kinds = new Set(t.of.filter((k) => !scrap(t.use, k)));
      sum.replaceChildren(...join([h('b', {}, span(`원판 ${fmtCount(s.sheets)}장`)), ...(s.scraps ? [span(`남은 토막 ${fmtCount(s.scraps)}장`)] : []), ...(kinds.size > 1 ? [span(`새 원판의 크기 수 ${fmtCount(kinds.size)}`)] : []), span(`넓이로만 본 하한 ${fmtCount(s.least)}장`), span(`부품 ${fmtCount(s.pieces)}개`), span(`쓴 몫 ${f.num(s.used * 100, 1)}%`), span(`자르는 길이 ${long(s.cut)}`), span(`뚫기 ${fmtCount(s.loops)}번`), ...(s.money === null ? [] : [h('b', {}, span(`금액 ${f.num(s.money, 2)}`))]), ...(s.unpriced ? [span(`값이 없는 원판 ${fmtCount(s.unpriced)}장은 빠짐`)] : [])]));
      const lines = (counts: readonly number[]): HTMLElement[] => counts.flatMap((n, k) => (n ? [h('span', {}, `${t.g.kinds[k]!.label} `, h('span', { 'data-i18n-ui': '' }, t.g.kinds[k]!.name), ` ×${fmtCount(n)}`)] : []));
      const [lost, out] = [lines(t.left), lines(t.out)];
      const again = h('button', { type: 'button', class: 'btn small', 'data-act': 'again' }, '뺀 것 다시 앉히기');
      again.addEventListener('click', () => {
        open = null;
        run([i], true);
      });
      less.replaceChildren(...(lost.length ? [h('p', { class: 'dlg-error' }, span('원판보다 커서 놓지 못한 부품:'), ' ', ...join(lost))] : []), ...(out.length ? [h('p', { class: 'dlg-text' }, span('원판에서 뺀 부품:'), ' ', ...join(out), ' ', again)] : []));
      bendy.hidden = !t.all.some((l) => l.seats.some((q) => t.g.kinds[q.part]!.flat.bends.length));
      boards.replaceChildren(...t.all.map((l, at) => board(l, at)));
      if (focus) (boards.querySelector<HTMLElement>(`[data-act="${focus}"]:not(:disabled)`) ?? boards.querySelector<HTMLElement>('[data-act]:not(:disabled)'))?.focus({ preventScroll: true });
    };
    const faultText = (x: Fault, l: Layout): string => {
      const no = (k: number): string => t.g.kinds[l.seats[k]!.part]!.label;
      return x.why === 'edge' ? (x.d < -0.01 ? `${no(x.a)}: 원판 밖으로 ${len(-x.d)}` : `${no(x.a)}: 가장자리까지 ${len(Math.max(0, x.d))}`) : x.d > 0 ? `${no(x.a)} · ${no(x.b!)}: 사이 ${len(x.d)}` : `${no(x.a)} · ${no(x.b!)}: 겹치거나 닿음`;
    };
    const board = (l: Layout, at: number): HTMLElement => {
      const mine = open && l.nos.includes(open.no) ? open : null;
      const wrongs = t.faults.filter((x) => x.sheet === at);
      const [W, H] = l.size;
      const title = l.nos.length > 1 ? `원판 번호 ${numbersText(l.nos)}(같은 배치 ${fmtCount(l.nos.length)}장)` : `원판 번호 ${numbersText(l.nos)}`;
      const pen = h('button', { type: 'button', class: 'btn small', 'aria-expanded': String(!!mine), 'data-act': `open${at}` }, '배치 고치기');
      pen.addEventListener('click', () => {
        open = mine ? null : { no: l.nos[0]!, seat: 0 };
        draw();
      });
      return h(
        'section',
        { class: 'nest-board', 'aria-label': `${name}: ${title}` },
        h('div', { class: 'nest-head' }, h('p', { class: 'nest-facts num' }, ...join([h('b', {}, span(title)), ...(t.use.more.length ? [span(`${scrap(t.use, l.of) ? '남은 토막' : '원판'} ${num(W)} × ${len(H)}`)] : []), span(`부품 ${fmtCount(l.seats.length)}개`), span(`쓴 몫 ${f.num((l.area / W / H) * 100, 1)}%`), ...(l.rest ? [span(`남는 토막 ${num(l.rest[2])} × ${len(l.rest[3])}`)] : [])])), pen),
        picture(l, wrongs, mine),
        ...(wrongs.length ? [h('p', { class: 'dlg-error' }, ...join(wrongs.slice(0, 20).map((x) => span(faultText(x, l)))))] : []),
        ...(mine ? [tools(l, mine)] : []),
      );
    };
    /** 고른 부품을 옮기고 돌리고 빼는 단추들 */
    const tools = (l: Layout, mine: { no: number; seat: number }): HTMLElement => {
      const s = l.seats[mine.seat]!;
      const kind = t.g.kinds[s.part]!;
      const put = (next: Seat): void => edit(l, l.seats.map((q, k) => (k === mine.seat ? next : q)), null, mine.seat);
      const act = (key: string, label: string, go: () => void, off = false): HTMLButtonElement => {
        const b = h('button', { type: 'button', class: 'btn small', 'data-act': key, disabled: off }, label);
        b.addEventListener('click', go);
        return b;
      };
      const pick = h('select', { class: 'dlg-select', 'aria-label': '옮길 부품', 'data-act': 'pick' }) as HTMLSelectElement;
      l.seats.forEach((q, k) => pick.append(h('option', { value: String(k), selected: k === mine.seat, 'data-i18n-ui': '' }, `${t.g.kinds[q.part]!.label} ${t.g.kinds[q.part]!.name} (${num(q.x)}, ${num(q.y)})`)));
      pick.addEventListener('change', () => {
        open = { no: mine.no, seat: Number(pick.value) };
        draw();
      });
      const step = h('input', { type: 'number', class: 'dlg-input flat-num', step: 'any', min: '0', value: fieldNum(shown(memory.step), 4), autocomplete: 'off', 'aria-label': '한 번에 옮기는 거리', 'data-act': 'step' });
      step.addEventListener('change', () => {
        const v = Number(step.value.replace(',', '.'));
        if (v > 0 && Number.isFinite(v)) memory.step = taken(v);
        step.value = fieldNum(shown(memory.step), 4);
      });
      const by = (dx: number, dy: number) => (): void => put({ ...s, x: s.x + dx * memory.step, y: s.y + dy * memory.step });
      const push = (axis: 0 | 1) => (): void => put(pushed(askOf(t.g, t.use, t.off, t.across), l.seats, mine.seat, axis));
      const spin = (): void => {
        const turn = (s.turn + (t.use.turns === 'grain' ? 180 : t.use.turns === 'fine' ? 15 : 90)) % 360;
        // 두른 네모의 가운데를 그대로 두고
        const [a, b] = [boxOf(kind.part, s), boxOf(kind.part, { ...s, turn })];
        put({ ...s, turn, x: s.x + (a[0] - b[0]) / 2, y: s.y + (a[1] - b[1]) / 2 });
      };
      return h(
        'div',
        { class: 'nest-tools', role: 'group', 'aria-label': '배치 고치기' },
        h('div', { class: 'nest-row' }, pick, h('label', { class: 'fit-field nest-step' }, span('한 번에 옮기는 거리'), step, f.unit)),
        h('div', { class: 'nest-row' }, act('left', '왼쪽으로', by(-1, 0)), act('right', '오른쪽으로', by(1, 0)), act('up', '위로', by(0, 1)), act('down', '아래로', by(0, -1)), act('pushx', '왼쪽 끝까지 밀기', push(0)), act('pushy', '아래 끝까지 밀기', push(1))),
        h('div', { class: 'nest-row' }, act('spin', t.use.turns === 'grain' ? '반 바퀴 돌리기' : t.use.turns === 'fine' ? '15° 돌리기' : '90° 돌리기', spin), act('drop', '원판에서 빼기', () => edit(l, l.seats.filter((_, k) => k !== mine.seat), t.g.kinds.map((_, k) => (k === s.part ? 1 : 0)), Math.min(mine.seat, l.seats.length - 2))), act('undo', '되돌리기', () => back(t.past.length - 1), !t.past.length), act('first', '처음 배치로', () => back(0), !t.past.length)),
        h('p', { class: 'dlg-hint' }, '그림의 부품을 눌러 고르고 끌어 옮길 수도 있습니다. 끌어 옮긴 자리가 이웃에 걸리면 붉게 보입니다.'),
      );
    };
    const picture = (l: Layout, wrongs: readonly Fault[], mine: { no: number; seat: number } | null): SVGSVGElement => {
      const NS = 'http://www.w3.org/2000/svg';
      const [W, H] = l.size;
      // 화면 좌표: 긴 변이 1000, 세로는 아래로
      const k = 1000 / Math.max(W, H);
      const X = (v: number): string => (v * k).toFixed(2);
      const Y = (v: number): string => ((H - v) * k).toFixed(2);
      const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
        const e = document.createElementNS(NS, tag);
        for (const [n, v] of Object.entries(attrs)) e.setAttribute(n, String(v));
        e.append(...kids);
        return e;
      };
      const svg = el('svg', { viewBox: `-4 -4 ${(W * k + 8).toFixed(2)} ${(H * k + 8).toFixed(2)}`, role: 'img', 'aria-label': `배치도: 원판 ${num(W)} × ${len(H)}, 부품 ${fmtCount(l.seats.length)}개`, class: mine ? 'nest-pic nest-edit' : 'nest-pic' }) as SVGSVGElement;
      const frame = (cls: string, [x0, y0, w, q]: readonly [number, number, number, number]): SVGElement => el('rect', { class: cls, x: X(x0), y: Y(y0 + q), width: X(w), height: X(q) });
      svg.append(frame('nest-sheet', [0, 0, W, H]));
      if (l.rest) svg.append(frame('nest-left', l.rest));
      const red = new Set(wrongs.flatMap((x) => [x.a, ...(x.b === undefined ? [] : [x.b])]));
      // 같은 부품을 같은 쪽으로 놓은 것은 윤곽을 한 번만 적고 나눠 쓴다(구멍 수백 개인 판이 수백 장일 수 있다)
      const defs = el('defs', {});
      svg.append(defs);
      const shapes = new Map<string, string>();
      const no = ++pictures;
      const shapeOf = (kind: NestKind, s: Seat): string => {
        const key = `${s.part}-${s.turn}${s.flip ? 'f' : ''}`;
        const had = shapes.get(key);
        if (had) return had;
        const id = `nest-${no}-${key}`;
        const p = placed(kind, { ...s, x: 0, y: 0 });
        const at = (v: readonly number[]): string => `${(v[0]! * k).toFixed(2)} ${(-v[1]! * k).toFixed(2)}`;
        const g = el('g', { id }, el('path', { class: 'nest-shape', 'fill-rule': 'evenodd', d: p.loops.map((q) => `M${q.segs.flatMap((v) => along(v, Math.PI / 16).slice(1)).map(at).join('L')}Z`).join('') }));
        for (const b of p.bends) g.append(el('path', { class: b.up ? 'flat-up' : 'flat-down', d: `M${at(b.a)}L${at(b.b)}` }));
        defs.append(g);
        shapes.set(key, id);
        return id;
      };
      l.seats.forEach((s, n) => {
        const kind = t.g.kinds[s.part]!;
        const p = goBy(placeOf(kind.part, s), kind.spot.at);
        const g = el('g', { class: `nest-part${red.has(n) ? ' nest-bad' : ''}${mine?.seat === n ? ' nest-on' : ''}` }, el('use', { href: `#${shapeOf(kind, s)}`, x: X(s.x), y: Y(s.y) }));
        const size = Math.min(30, kind.spot.r * k * 1.1, (1.9 * kind.spot.r * k) / (0.62 * kind.label.length));
        if (size > 4) g.append(el('text', { x: X(p[0]), y: Y(p[1]), dy: '0.36em', 'font-size': size.toFixed(1) }, kind.label));
        grab(svg, g, l, n, k);
        svg.append(g);
      });
      return svg;
    };
    /** 누르면 고르고, 고치는 배치에서는 끌어 옮긴다 */
    const grab = (svg: SVGSVGElement, g: SVGElement, l: Layout, n: number, k: number): void => {
      let from: P2 | null = null;
      let by: P2 = [0, 0];
      const scale = (): number => svg.getBoundingClientRect().width / svg.viewBox.baseVal.width || 1;
      g.addEventListener('pointerdown', (e) => {
        if (e.button || !svg.classList.contains('nest-edit')) return;
        from = [e.clientX, e.clientY];
        by = [0, 0];
        g.setPointerCapture?.(e.pointerId);
      });
      g.addEventListener('pointermove', (e) => {
        if (!from) return;
        by = [(e.clientX - from[0]) / scale(), (e.clientY - from[1]) / scale()];
        g.setAttribute('transform', `translate(${by[0].toFixed(2)} ${by[1].toFixed(2)})`);
      });
      g.addEventListener('pointercancel', () => {
        from = null;
        g.removeAttribute('transform');
      });
      g.addEventListener('pointerup', () => {
        if (!from) return;
        from = null;
        if (Math.hypot(...by) < 3) return;
        const s = l.seats[n]!;
        edit(l, l.seats.map((q, j) => (j === n ? { ...s, x: s.x + by[0] / k, y: s.y - by[1] / k } : q)), null, n);
      });
      g.addEventListener('click', () => {
        if (!g.isConnected) return;
        open = { no: l.nos[0]!, seat: n };
        draw();
      });
    };
    list();
    lines();
    draw();
    const el = h(
      'section',
      { class: 'nest-group', 'aria-label': name },
      h('h3', { class: 'nest-title' }, h('span', {}, `두께 ${len(t.g.t)}`), ...(t.g.material ? [' · ', h('span', { 'data-i18n-ui': '' }, isolateText(t.g.material))] : [])),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': `원판: ${name}` }, side('원판 가로', 0), side('원판 세로', 1), priceField('원판 1장의 값', () => t.price, (v) => (t.price = v), `원판 1장의 값: ${name}`)),
      stock,
      parts,
      sum,
      less,
      bendy,
      boards,
    );
    const dim = (): void => {
      el.classList.toggle('nest-old', t.sheets.length > 0 && stale(i));
    };
    return { el, draw, list, stale: dim };
  }
  mark();
  // 앉히지 않은 묶음은 열면 바로 앉혀 본다. 앉힌 것이 있으면 그대로 보인다
  const fresh = tabs.flatMap((t, i) => (bare(t) ? [i] : []));
  if (fresh.length) queueMicrotask(() => go.isConnected && run(fresh));
  return [
    h('p', { class: 'dlg-text' }, '두께와 재질이 같은 판과 판금을 원판에 앉혀, 몇 장이 드는지 봅니다. 원판의 크기와 사이, 여유의 처음 값은 앱이 정한 것이니 쓰는 값으로 고치십시오.'),
    h(
      'div',
      { class: 'fit-limits', role: 'group', 'aria-label': '앉히는 값' },
      field('조립의 벌 수', '', () => memory.use.sets, (v) => {
        if (v === null || !(v >= 1) || !Number.isInteger(v)) return '벌 수는 1이거나 그보다 큰 정수입니다.';
        every((u) => (u.sets = v));
        views.forEach((x) => x.list());
        return '';
      }),
      lengthField('부품 사이', 'gap'),
      lengthField('가장자리 여유', 'edge'),
      priceField('자르는 길이 1 m의 값', () => memory.prices.metre, (v) => (memory.prices.metre = v)),
      priceField('뚫기 1번의 값', () => memory.prices.pierce, (v) => (memory.prices.pierce = v)),
    ),
    turnField,
    howField,
    h('label', { class: 'check nest-flip' }, flip, span('뒤집어 놓아도 됨(두 면이 같은 재료)')),
    wrong,
    h('div', { class: 'dlg-actions' }, go, cease),
    bar,
    told,
    ...views.map((x) => x.el),
    whole,
    h('div', { class: 'dlg-actions nest-save' }, ...save),
    why,
    h('p', { class: 'dlg-hint' }, '가장 적은 장수라고 약속하지 않습니다. 넓이로만 본 하한은 부품의 넓이를 모두 더해 원판으로 나눈 것이라, 이보다 적은 장수는 없습니다.'),
    h('p', { class: 'dlg-hint' }, '남는 토막은 부품을 두른 네모에서 부품 사이만큼 뗀 가장 넓은 빈 네모입니다. 자르는 길이는 윤곽의 길이이고, 윤곽마다 한 번 뚫는 것으로 셉니다.'),
    ...(groups.some((g) => g.kinds.some((k) => k.flat.bends.length)) ? [h('p', { class: 'dlg-hint' }, `판금은 K 값 ${f.num(Number(kText()), 4)}에서 펼친 것입니다.`)] : []),
    ...(others ? [others] : []),
  ];
}
