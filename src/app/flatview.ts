/**
 * 판금 전개도의 대화 상자(588차 — 「판금 전개도…」를 누를 때 받는 조각): 고른 부품(없으면 보이는 부품)에서 판금을 찾아(검사 워커 — sheetmetal.ts) 펼친 그림과 굽힘 표를 보이고, DXF · PDF로 저장한다.
 *
 * - 펼친 길이는 K 하나로 셈하고, 굽힘 표에서 굽힘의 갈래(각 · 안쪽 반지름 · 방향)마다 펼친 길이나 공제값을 직접 넣을 수 있다. K는 이 창에서, 직접 넣은 값은 문서마다 기억한다.
 *   처음 K 0.4468은 The Fabricator의 글이 「많은 CAD의 처음 값」이라 적은 것(검색 요지)이고, 쓰는 재질과 공구의 값이 아니다
 * - 판금이 아닌 부품은 까닭과 함께 적는다. 한 형상을 여러 자리에 놓았으면 한 번만 셈하고 개수를 적는다. 거울에 비친 자리는 뒤집힌 그림이라 따로다
 */
import { buildZip } from '../convert/zip';
import { fieldNum, type Fmt, screenLanguage } from './display';
import { closeDialog, openDialog, selectRow } from './dialog';
import { selectionItemIds, type StepDoc } from './doc';
import { h, icon } from './dom';
import { type FileNote, NO_UNIT } from './facedxf';
import { safeFileName } from './filename';
import { found, howLong, kText, type Laid, lay, lostNote, memory, notesOf, pageOf, type Part, partsOf, plainName, remarkOf, times } from './flatjob';
import { flatDxf, flatPdf, sheetShape } from './flatpaper';
import { placeTags } from './flattags';
import { fmtCount } from './format';
import { composing } from './keys';
import { inker } from './nameink';
import { scaleText } from './paper';
import { Type } from './pdftext';
import { sheetAsk, sheetRows } from './pdfdlg';
import { paperName, partialNote } from './placed';
import { errorText, failReason } from './protocol';
import { allowance, along, type FlatSheet, setback } from './sheetflat';
import type { SheetFail, SheetRequest, SheetResponse } from './sheetmetal';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface FlatHost {
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}

const WHY: Record<SheetFail, string> = {
  mesh: '닫힌 입체의 면과 모서리로 읽을 수 없음',
  flat: '굽힌 곳이 없음',
  thick: '두께가 고르지 않음',
  bend: '안과 밖의 반지름 차이가 두께와 다른 굽힘이 있음',
  sharp: '각지게 꺾이거나 맞붙은 판임',
  formed: '원기둥이 아닌 굽은 면이 있음',
  edge: '가장자리가 판에 수직이 아님',
  closed: '닫힌 고리라 어디를 자를지 알 수 없음',
};

let seq = 0;

/** 대화 상자를 연다 */
export function openFlat(host: FlatHost, d: StepDoc): void {
  const chosen = new Set(selectionItemIds(d));
  const meshes = d.scene.meshes.filter((m) => (chosen.size ? chosen.has(m.id) : host.isVisible(m.id)));
  const known = found.get(d) ?? found.set(d, new Map()).get(d)!;
  const box = h('div', { class: 'flat-box' });
  let worker: Worker | null = null;
  const dlg = openDialog('판금 전개도', [box], { cls: 'flat', note: partialNote(d), onClose: () => worker?.terminate() });
  const show = (): void => {
    if (dlg.el.isConnected) box.replaceChildren(...drawn(host, d, partsOf(d, meshes, known)));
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
  box.append(h('p', { class: 'dlg-text', role: 'status' }, h('span', {}, '판금 부품을 찾는 중…'), count));
  const fail = (why: string): void => {
    worker?.terminate();
    if (dlg.el.isConnected) box.replaceChildren(h('p', { class: 'dlg-text', role: 'alert' }, h('span', {}, '판금 부품을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
  };
  const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  const id = ++seq;
  try {
    const w = (worker = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-sheets' }));
    w.onmessage = (ev: MessageEvent<SheetResponse>) => {
      const m = ev.data;
      if (m.id && m.id !== id) return;
      if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
      else if (m.type === 'sheets') {
        w.terminate();
        order.forEach((p, i) => known.set(p, m.sheets[i]!));
        show();
      } else fail(m.message ? failReason(m.message) : gone);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      fail('message' in ev ? (ev.message ? failReason(ev.message) : gone) : '전개도 기능을 받지 못했습니다.');
    };
    w.postMessage({ id, type: 'sheets', shapes } satisfies SheetRequest);
  } catch (e) {
    fail(failReason(errorText(e)));
  }
}

function drawn(host: FlatHost, d: StepDoc, parts: Part[]): HTMLElement[] {
  const sheets = parts.filter((p) => !('why' in p.result));
  const rest = parts.filter((p) => 'why' in p.result);
  const others = rest.length
    ? h('div', { class: 'flat-rest' }, h('p', { class: 'dlg-label' }, `펼치지 않은 부품 ${fmtCount(rest.length)}개`), h('ul', { role: 'list' }, ...rest.slice(0, 200).map((p) => h('li', {}, h('span', { 'data-i18n-ui': '' }, `${p.name}${times(p)}`), ' — ', h('span', {}, WHY[(p.result as { why: SheetFail }).why])))), rest.length > 200 ? h('p', { class: 'dlg-hint' }, `처음 ${fmtCount(200)}개만 보입니다.`) : null)
    : null;
  if (!sheets.length) return [h('p', { class: 'dlg-text' }, '펼칠 수 있는 판금 부품이 없습니다. 두께가 한결같은 판을 둥글게 굽힌 부품만 펼칩니다.'), ...(others ? [others] : [])];

  let now = sheets[0]!;
  const f = host.fmt;
  const pane = h('div', { class: 'flat-pane' });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const tell = (why: string): void => {
    wrong.hidden = !why;
    wrong.textContent = why;
  };
  /** 지금 부품의 그림과 표의 값을 다시 적는다(칸은 그대로 두어 옮겨 간 초점을 지킨다) */
  let refresh = (): void => undefined;
  const field = (label: string, value: () => string, take: (text: string) => string): HTMLInputElement => {
    const num = h('input', { type: 'number', class: 'dlg-input flat-num', step: 'any', value: value(), autocomplete: 'off', 'aria-label': label });
    /** 받지 않는 까닭(받으면 빈 글). 바뀌지 않았으면 그대로 */
    const refused = (): string => (num.value === value() && !num.validity.badInput ? '' : take(num.validity.badInput ? 'x' : num.value.replace(',', '.')));
    num.addEventListener('change', () => {
      tell(refused());
      refresh();
      num.value = value();
    });
    num.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !composing(e) && !e.repeat) num.dispatchEvent(new Event('change'));
    });
    return num;
  };
  const kField = field('K 값', kText, (s) => {
    const v = Number(s);
    if (!s || !(v >= 0 && v <= 1)) return 'K 값은 0부터 1까지의 수입니다.';
    memory.k = v;
    return '';
  });
  const act = (label: string, primary: boolean, run: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: `btn${primary ? ' primary' : ''}` }, h('span', {}, label));
    if (primary) b.prepend(icon('image', 16));
    b.addEventListener('click', run);
    return b;
  };
  const save = (what: 'dxf' | 'pdf', list: () => readonly Part[], zip = false) => (): void => {
    const job = what === 'dxf' ? saveDxf(host, d, list(), zip) : savePdf(host, d, list());
    void job.catch((e: unknown) => host.saveDxf({ notes: [`파일로 내보내지 못했습니다: ${failReason(errorText(e))}`] }));
  };
  const one = [act('DXF로 저장', true, save('dxf', () => [now])), act('PDF로 저장', true, save('pdf', () => [now]))];
  const all = sheets.length > 1 ? [act('모두 DXF로 저장(ZIP)', false, save('dxf', () => sheets, true)), act('모두 PDF로 저장', false, save('pdf', () => sheets))] : [];

  const pick = (): void => {
    const first = lay(d, now)!;
    const { plan, kinds, own } = first;
    const pic = h('div', { class: 'flat-pic' });
    const facts = h('p', { class: 'dlg-text flat-facts' });
    const marks: HTMLElement[] = [];
    const fields: [HTMLInputElement, () => string][] = [];
    const places = f.places;
    const body = h('tbody');
    kinds.forEach((x, i) => {
      const b = plan.bends[x.list[0]!]!;
      const wide = (): number => own.get(x.key) ?? allowance(b, plan.t, memory.k);
      const back = setback(b, plan.t);
      const show = (): string => fieldNum(wide() * f.factor, places);
      const less = (): string => fieldNum((back! - wide()) * f.factor, places);
      const put = (v: number, s: string): string => {
        if (s === '') own.delete(x.key);
        else if (!(v > 0) || !Number.isFinite(v)) return '펼친 길이가 0보다 커야 합니다. 비우면 K로 셈합니다.';
        else own.set(x.key, v);
        return '';
      };
      const a = field(`펼친 길이: ${fmtCount(i + 1)}`, show, (s) => put(Number(s) / f.factor, s));
      const c = back === null ? null : field(`공제값: ${fmtCount(i + 1)}`, less, (s) => put(back - Number(s) / f.factor, s));
      fields.push([a, show], ...(c ? [[c, less] as [HTMLInputElement, () => string]] : []));
      const mark = h('span', { class: 'flat-own', title: '직접 넣은 값' }, '*');
      marks.push(mark);
      body.append(h('tr', { 'data-key': x.key }, h('td', {}, h('b', {}, fmtCount(i + 1)), mark, x.list.length > 1 ? ` ×${fmtCount(x.list.length)}` : ''), h('td', {}, h('span', {}, b.up ? '위로' : '아래로'), ` ${f.deg((b.angle * 180) / Math.PI)}`), h('td', {}, f.lenNum(b.r)), h('td', {}, a), h('td', {}, c ?? '—')));
    });
    refresh = () => {
      const x = lay(d, now)!;
      const { flat } = x;
      pic.replaceChildren(flat ? picture(x, flat, f) : h('p', { class: 'dlg-error' }, '이 길이로 펼치면 서로 겹칩니다. 저장하지 않습니다.'));
      const holes = flat ? flat.loops.length - 1 : 0;
      facts.replaceChildren(h('span', {}, '두께'), ` ${f.len(plan.t)}`, ...(flat ? [' · ', h('span', {}, '펼친 크기'), ` ${f.lenNum(flat.size[0])} × ${f.len(flat.size[1])}`] : []), ' · ', h('span', {}, `굽힘 ${fmtCount(plan.bends.length)}곳`), ...(holes ? [' · ', h('span', {}, `구멍 ${fmtCount(holes)}개`)] : []));
      for (const b of one) b.disabled = !flat;
      fields.forEach(([el, value]) => (el.value = value()));
      marks.forEach((m, i) => (m.hidden = !own.has(kinds[i]!.key)));
    };
    refresh();
    const unit = f.unit ? ` (${f.unit})` : '';
    const col = (text: string, u = ''): HTMLElement => h('th', {}, h('span', {}, text), u);
    pane.replaceChildren(
      pic,
      facts,
      h('div', { class: 'flat-grid' }, h('table', { class: 'grid flat-table', 'aria-label': '굽힘 표' }, h('thead', {}, h('tr', {}, col('굽힘 번호'), col('방향과 각'), col('안쪽 반지름', unit), col('펼친 길이', unit), col('공제값', unit))), body)),
      ...notesOf(first, first.flat).map((t) => h('p', { class: 'dlg-hint' }, t)),
    );
  };
  pick();
  return [
    ...(sheets.length > 1 ? [selectRow('펼칠 부품', sheets.map((p, i): [string, string] => [String(i), `${p.name}${times(p)}`]), '0', (v) => {
      now = sheets[Number(v)]!;
      tell('');
      pick();
    })] : [h('p', { class: 'flat-name', 'data-i18n-ui': '' }, `${now.name}${times(now)}`)]),
    pane,
    h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, 'K 값'), kField, h('span', { class: 'dlg-hint' }, '펼친 길이 = 각 × (안쪽 반지름 + K × 두께). K는 재질과 공구에 따라 다릅니다. 처음 값은 흔히 쓰는 0.4468일 뿐이니, 쓰는 값이 있으면 바꾸거나 표에 펼친 길이나 공제값을 직접 넣으십시오.')),
    wrong,
    ...sheetRows(memory),
    h('div', { class: 'dlg-actions' }, ...one),
    ...(all.length ? [h('div', { class: 'dlg-actions' }, ...all)] : []),
    ...(others ? [others] : []),
  ];
}

/** 화면의 펼친 그림. 굽힘선은 위로 긴 점선 · 아래로 짧은 점선이고, 번호는 표의 줄이다 */
function picture({ plan, kinds }: Laid, flat: FlatSheet, f: Fmt): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const [w, t] = flat.size;
  const big = Math.max(w, t);
  // 화면 좌표로 옮긴다: 긴 변이 1000, 세로는 아래로
  const k = 1000 / big;
  const x = (v: number): string => (v * k).toFixed(2);
  const y = (v: number): string => ((t - v) * k).toFixed(2);
  const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
    const e = document.createElementNS(NS, tag);
    for (const [n, v] of Object.entries(attrs)) e.setAttribute(n, String(v));
    e.append(...kids);
    return e;
  };
  // 번호의 자리는 종이와 같은 셈으로(flattags.ts). 동그라미가 그림 밖으로 나가면 그만큼 넓힌다
  const tags = placeTags(flat, k, (b) => String(kinds.findIndex((q) => q.list.includes(b)) + 1), { size: () => [28, 28], stub: 8, aside: 3, lead: 16, near: 150, dims: false });
  const pads = [0, 1, 2, 3].map((i) => tags.reduce((m, { box }) => Math.max(m, box ? (i < 2 ? 28 - box.c[i]! : box.c[i - 2]! + 28 - [w * k, t * k][i - 2]!) + 8 : 0), 36)) as [number, number, number, number];
  const svg = el('svg', { viewBox: [-pads[0], -pads[3], w * k + pads[0] + pads[2], t * k + pads[1] + pads[3]].map((v) => v.toFixed(2)).join(' '), role: 'img', 'aria-label': `펼친 그림: ${f.lenNum(w)} × ${f.len(t)}` }) as SVGSVGElement;
  svg.append(el('path', { class: 'flat-sheet', 'fill-rule': 'evenodd', d: flat.loops.map((l) => `M${l.segs.flatMap((s) => along(s).slice(1)).map((p) => `${x(p[0])} ${y(p[1])}`).join('L')}Z`).join('') }));
  for (const b of flat.bends) svg.append(el('line', { class: plan.bends[b.no]!.up ? 'flat-up' : 'flat-down', x1: x(b.a[0]), y1: y(b.a[1]), x2: x(b.b[0]), y2: y(b.b[1]) }));
  for (const { text, box, lead } of tags) {
    if (lead) svg.append(el('line', { class: 'flat-lead', x1: x(lead.line[0][0] / k), y1: y(lead.line[0][1] / k), x2: x(lead.line[1][0] / k), y2: y(lead.line[1][1] / k) }));
    if (lead && !lead.along) svg.append(el('circle', { class: 'flat-end', cx: x(lead.line[0][0] / k), cy: y(lead.line[0][1] / k), r: 7 }));
    if (!box) continue;
    const at = { x: x(box.c[0] / k), y: y(box.c[1] / k) };
    svg.append(el('circle', { class: 'flat-dot', cx: at.x, cy: at.y, r: 25 }), el('text', { class: 'flat-no', ...at, dy: '0.36em' }, text));
  }
  return svg;
}

const LAYERS = '바깥 윤곽은 OUTLINE, 구멍은 HOLES, 굽힘선은 BEND_UP(위로)·BEND_DOWN(아래로) 도면층입니다.';
const lapNote = (n: number): string[] => (n ? [`펼치면 서로 겹치는 부품 ${fmtCount(n)}개는 뺐습니다.`] : []);

/** 펼칠 수 있는 것과, 겹쳐서 뺀 수 */
function laidOut(d: StepDoc, parts: readonly Part[]): { list: (Laid & { flat: FlatSheet })[]; lost: number } {
  const all = parts.map((p) => lay(d, p)!);
  const list = all.filter((x): x is Laid & { flat: FlatSheet } => !!x.flat);
  return { list, lost: all.length - list.length };
}
async function saveDxf(host: FlatHost, d: StepDoc, parts: readonly Part[], zip = false): Promise<void> {
  const { list, lost } = laidOut(d, parts);
  if (!list.length) return;
  closeDialog();
  const units = d.scene.units;
  const text = (x: Laid & { flat: FlatSheet }): string => flatDxf(x.flat, x.plan, units, remarkOf(x));
  const tail = [howLong(list, host.fmt), LAYERS, ...lapNote(lost), ...(units === 'unknown' ? [NO_UNIT] : [])];
  if (!zip) return host.saveDxf({ text: text(list[0]!), tail: '-flat.dxf', notes: ['전개도를 DXF로 저장했습니다.', ...tail] });
  const taken = new Set<string>();
  const files = list.map((x) => {
    const stem = plainName(x.part);
    let name = safeFileName(stem, `${x.part.ids.length > 1 ? `_x${x.part.ids.length}` : ''}.dxf`);
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = safeFileName(stem, `_${n}.dxf`);
    taken.add(name.toLowerCase());
    return { name, data: new TextEncoder().encode(text(x)) };
  });
  await host.saveDxf({ text: await buildZip(files), type: 'application/zip', tail: '-flat.zip', notes: [`전개도 ${fmtCount(files.length)}개를 DXF로 저장해 ZIP 하나에 담았습니다.`, ...tail] });
}

async function savePdf(host: FlatHost, d: StepDoc, parts: readonly Part[]): Promise<void> {
  const { list, lost } = laidOut(d, parts);
  if (!list.length) return;
  closeDialog();
  const lang = screenLanguage();
  let pen: ReturnType<typeof inker> | null = null;
  try {
    pen = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const pages = list.map((x) => pageOf(d, x, host.fmt, lang));
  const done = flatPdf(pages, sheetAsk(memory, paperName(d)), d.scene.units, new Type(pen), stepWords(lang) ?? ENGLISH);
  const [{ paper, scale }] = done.scales as [(typeof done.scales)[number]];
  await host.saveDxf({
    text: done.text,
    type: 'application/pdf',
    tail: '-flat.pdf',
    notes: [
      list.length > 1 ? `전개도 ${fmtCount(list.length)}개를 PDF로 저장했습니다: 모두 ${fmtCount(done.pages)}쪽. 축척은 쪽마다 적었습니다.` : `전개도를 PDF로 저장했습니다: 용지 ${paper.name} · 축척 ${scaleText(scale)}.`,
      howLong(list, host.fmt),
      ...(done.lost ? [lostNote(done.lost)] : []),
      ...lapNote(lost),
    ],
  });
}
