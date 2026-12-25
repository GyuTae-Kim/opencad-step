/**
 * 고른 부품을 STEP으로 저장하는 대화 상자(589차 — 「STEP — 고른 것…」을 누를 때 받는 조각). 골라 담는 일은 견주기 워커가 한다(stepjob.ts · extract.ts — 큰 파일에서도 화면이 멈추지 않게).
 *
 * 부품은 제품 나무의 마디로 고른다: 바디 하나만 골랐어도 그 부품 전체이고, 하위 조립을 골랐으면 그 아래까지다. 같은 부품을 여러 자리에서 골랐으면 제 원점에는 한 번, 조립에서의 자리에는 고른 자리마다 놓는다
 */
import { closeDialog, openDialog, selectRow } from './dialog';
import { sceneMm } from './display';
import { productAt, productKeyOf, type ProductNode, selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { isolateText } from './ftext';
import { errorText, failReason } from './protocol';
import type { StepAnswer, StepAsk, StepPart, StepSaved } from './stepjob';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface StepHost {
  readonly doc: StepDoc | null;
  readonly source: { read(signal: AbortSignal, a: () => void, b: () => void): Promise<BlobPart> } | null;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}

/** 이 창에서 기억하는 것 */
const memory = { place: false, one: false };
let seq = 0;

/** 고른 마디들: 다른 고른 마디의 아래에 든 것은 뺀다 */
export function chosenNodes(d: StepDoc): ProductNode[] {
  if (d.selKey) {
    const n = productAt(d.products, d.selKey);
    return n ? [n] : [];
  }
  const keys = new Set(selectionItemIds(d).flatMap((id) => productKeyOf(d.products, id) ?? []));
  const above = (key: string): boolean => {
    for (let i = key.lastIndexOf('/'); i > 0; i = key.lastIndexOf('/', i - 1)) if (keys.has(key.slice(0, i))) return true;
    return false;
  };
  return [...keys].filter((k) => !above(k)).map((k) => productAt(d.products, k)!);
}
/** 형상이 다른 파일에 있는 부품들(자신이나 그 아래) */
const outside = (n: ProductNode): ProductNode[] => (n.files ? [n] : n.children.flatMap(outside));
const nameOf = (n: ProductNode): string => n.name || n.productId;

/** 대화 상자를 연다 */
export function openStepSave(host: StepHost, d: StepDoc): void {
  const picked = chosenNodes(d);
  const parts = new Map<number, StepPart>();
  for (const n of picked) {
    if (n.def === undefined || n.files) continue;
    const had = parts.get(n.def);
    if (had) had.at.push(n.matrix);
    else parts.set(n.def, { def: n.def, name: nameOf(n), at: [n.matrix] });
  }
  const list = [...parts.values()];
  const names = (l: readonly string[]): HTMLElement => h('div', { class: 'flat-rest' }, h('ul', { role: 'list' }, ...l.slice(0, 200).map((s) => h('li', { 'data-i18n-ui': '' }, s)), l.length > 200 ? h('li', {}, `처음 ${fmtCount(200)}개만 보입니다.`) : null));
  // 이름이 같은 다른 부품도 있어 개수는 부품마다
  const far = [...new Map(picked.flatMap(outside).map((n) => [n.def, n])).values()];
  const farBox = far.length ? h('div', {}, h('p', { class: 'dlg-text' }, `형상이 다른 파일에 있어 담지 못하는 부품 ${fmtCount(far.length)}개:`), names(far.map((n) => isolateText(nameOf(n))))) : null;
  if (!list.length) {
    openDialog('STEP으로 저장', [h('p', { class: 'dlg-text' }, far.length ? '고른 부품의 형상이 이 파일에 없습니다. 형상이 든 부품 파일을 함께 여십시오.' : '제품 구조가 없는 파일이라 고른 부품만 가를 수 없습니다.'), farBox], { cls: 'flat' });
    return;
  }

  let worker: Worker | null = null;
  const abort = new AbortController();
  const dlg = openDialog('STEP으로 저장', [], {
    cls: 'flat',
    onClose: () => {
      abort.abort();
      worker?.terminate();
    },
  });
  const state = h('p', { class: 'dlg-text', role: 'status', hidden: true });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const go = h('button', { type: 'button', class: 'btn primary' }, h('span', {}, 'STEP으로 저장'));
  const place = selectRow('놓을 자리', [['', '부품의 원점'], ['1', '조립에서의 자리']], memory.place ? '1' : '', (v) => (memory.place = !!v), '부품의 원점은 부품을 그린 좌표 그대로입니다. 조립에서의 자리는 새 조립 하나를 만들어 그 안에 지금 놓인 대로 둡니다.');
  const seat = place.querySelector('select')!;
  /** 한 파일이면 원점에 모두 겹치지 않게 조립에서의 자리에 */
  const sync = (): void => {
    const one = list.length > 1 && memory.one;
    seat.disabled = one;
    seat.value = one || memory.place ? '1' : '';
  };
  const file = list.length > 1 ? selectRow('저장할 파일', [['', '부품마다 하나(ZIP)'], ['1', '한 파일에 모두']], memory.one ? '1' : '', (v) => {
    memory.one = !!v;
    sync();
  }, '한 파일에 모두 담으면 조립에서의 자리에 놓습니다.') : null;
  sync();
  const box = dlg.el.querySelector('.dlg-body')!;
  box.append(
    h('p', { class: 'dlg-text' }, `부품 ${fmtCount(list.length)}개를 원본에서 그대로 옮깁니다. 형상을 다시 만들지 않으므로 곡면이 달라지지 않고, 색·레이어·속성·PMI는 고른 부품의 것만 담습니다.`),
    names(list.map((p) => `${isolateText(p.name)}${p.at.length > 1 ? ` ×${fmtCount(p.at.length)}` : ''}`)),
    ...(farBox ? [farBox] : []),
    place,
    ...(file ? [file] : []),
    state,
    wrong,
    h('div', { class: 'dlg-actions' }, go),
  );

  const fail = (why: string): void => {
    worker?.terminate();
    worker = null;
    if (!dlg.el.isConnected) return;
    state.hidden = true;
    go.disabled = false;
    wrong.hidden = false;
    wrong.replaceChildren(h('span', {}, 'STEP으로 저장하지 못했습니다:'), ' ', ...warningNodes(why, true));
  };
  const gone = '저장하던 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  const done = (r: StepSaved): void => {
    if (!dlg.el.isConnected || host.doc !== d) return;
    closeDialog();
    const zip = r.name.endsWith('.zip');
    void host.saveDxf({
      text: r.blob,
      type: zip ? 'application/zip' : 'model/step',
      name: r.name,
      notes: [
        zip ? `부품 ${fmtCount(r.parts)}개를 STEP 파일 ${fmtCount(r.files)}개로 저장해 ZIP 하나에 담았습니다.` : `부품 ${fmtCount(r.parts)}개를 STEP으로 저장했습니다.`,
        ...(r.apart ? ['부품이 든 원본 파일이 서로 달라 한 파일로 담지 못했습니다. 부품마다 저장했습니다.'] : []),
        ...(r.spread ? [`형상이 여러 파일에 나뉜 부품 ${fmtCount(r.spread)}개는 그 파일들을 함께 담았습니다. ZIP을 그대로 열면 이어집니다.`] : []),
        ...(r.repainted ? ['조립이 이 자리에만 덧입힌 색은 담지 않았습니다. 부품의 제 색으로 보입니다.'] : []),
        ...(far.length ? [`형상이 다른 파일에 있는 부품 ${fmtCount(far.length)}개는 형상 없이 이름만 남거나 빠졌습니다.`] : []),
      ],
    });
  };
  go.addEventListener('click', () => {
    go.disabled = true;
    wrong.hidden = true;
    state.hidden = false;
    const count = h('span', { 'aria-hidden': 'true' }, ' 0%');
    state.replaceChildren(h('span', {}, '원본에서 부품을 옮기는 중…'), count);
    const id = ++seq;
    const one = list.length > 1 && memory.one;
    const run = async (): Promise<void> => {
      const data = d.original ?? new Blob([await host.source!.read(abort.signal, () => {}, () => {})]);
      if (abort.signal.aborted) return;
      const w = (worker = new Worker(new URL('../worker/compare.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-extract' }));
      w.onmessage = ({ data: m }: MessageEvent<StepAnswer>) => {
        if (worker !== w || (m.id && m.id !== id)) return;
        if (m.type === 'progress') count.textContent = ` ${Math.round(m.fraction * 100)}%`;
        else if (m.type === 'extracted') {
          w.terminate();
          done(m.result);
        } else fail(m.message ? failReason(m.message) : gone);
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        fail('message' in ev ? (ev.message ? failReason(ev.message) : gone) : '저장 기능을 받지 못했습니다.');
      };
      w.onmessageerror = () => fail(gone);
      w.postMessage({ id, type: 'extract', file: { name: d.name, data }, parts: list, place: one || memory.place, one, mm: sceneMm(d.scene.units) || 1 } satisfies StepAsk);
    };
    void run().catch((e: unknown) => abort.signal.aborted || fail(failReason(errorText(e))));
  });
}
