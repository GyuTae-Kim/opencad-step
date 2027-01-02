/**
 * 정보를 지운 STEP의 대화 상자(625차 — 「STEP — 정보를 지워서…」를 누를 때 받는 조각): 담을 부품과 지울 것을 고르고, 만들어 다시 열어 확인한 것과 남은 글자를 모두 보인 뒤에 저장한다.
 * 만드는 일은 견주기 워커가 한다(scrubjob.ts · scrub.ts).
 *
 * - 뺄 부품은 사람이 정한다: 화면에서 숨긴 것을 빼거나, 고른 것을 빼거나 고른 것만 남긴다. 숨겼는데도 담기는 것이 있으면 적는다
 * - 밖에서 보이지 않는 부품을 찾아 주지는 않고, 바깥 모양에서 속을 짐작할 수 있다고 적는다
 * - 이름 표(새 이름 ↔ 원래 이름)는 따로 저장한다
 */
import { translate } from '../../site/i18n-core.mjs';
import { openDialog, selectRow } from './dialog';
import { type Quality, QUALITY_OPTIONS, sceneMm, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { h, once } from './dom';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { safeFileName } from './filename';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { partial } from './placed';
import { errorText, failReason } from './protocol';
import { DEFAULT_LABEL, keeps, partsOf, type Place, placesOf, seenOf, type Which } from './scrubask';
import type { LeftText, ScrubAnswer, ScrubAsk, ScrubDone } from './scrubjob';
import { chosenNodes } from './stepsave';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface ScrubHost {
  readonly doc: StepDoc | null;
  readonly source: { read(signal: AbortSignal, a: () => void, b: () => void): Promise<BlobPart>; quality?: Quality } | null;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}

/** 이 창에서 기억하는 것 */
const memory = { named: false, plain: false, title: DEFAULT_LABEL };
/** 목록에 보이는 줄 수 */
const ROWS = 200;
let seq = 0;

const WHAT: Record<LeftText['what'], string> = { kept: '원본의 이름', new: '새로 적음', seat: '놓인 자리의 번호(1.1부터)', word: '규격이 정한 낱말' };

/** 대화 상자를 연다 */
export function openScrub(host: ScrubHost, d: StepDoc): void {
  const { list, loose, wires, outside } = placesOf(d, chosenNodes(d));
  const text = (s: string): HTMLElement => h('p', { class: 'dlg-text' }, s);
  const cut = partial(d);
  if (!list.length || cut) {
    openDialog('정보를 지운 STEP', [text(cut ? '조립 자리를 모두 놓지 않은 문서라 만들 수 없습니다. 「모두 놓기」로 다시 연 뒤 누르십시오.' : '이 파일에는 제품으로 나뉜 형상이 없어 만들 수 없습니다.')], { cls: 'flat' });
    return;
  }
  const picked = list.filter((x) => x.picked).length;
  let which: Which = picked && picked < list.length ? 'rest' : list.some((x) => x.off) && list.some((x) => !x.off) ? 'shown' : 'all';

  let worker: Worker | null = null;
  let abort = new AbortController();
  const stop = (): void => {
    abort.abort();
    worker?.terminate();
    worker = null;
  };
  const dlg = openDialog('정보를 지운 STEP', [], { cls: 'flat', onClose: stop });
  const state = h('p', { class: 'dlg-text', role: 'status', hidden: true });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const told = h('div', {});
  const done = h('div', { class: 'scrub-done' });
  const go = h('button', { type: 'button', class: 'btn primary' }, h('span', {}, '만들어서 확인하기'));

  const names = (l: readonly (readonly [Place, number])[], title: string): HTMLElement =>
    h('details', { class: 'flat-rest' }, h('summary', {}, title), h('ul', { role: 'list' }, ...l.slice(0, ROWS).map(([x, n]) => h('li', {}, fileSpan(x.node.name || x.node.productId), n > 1 ? ` ×${fmtCount(n)}` : null)), l.length > ROWS ? h('li', {}, `처음 ${fmtCount(ROWS)}개만 보입니다.`) : null));
  const kinds = (l: readonly Place[]): (readonly [Place, number])[] => {
    const by = new Map<number, [Place, number]>();
    for (const x of l) {
      const had = by.get(x.node.def!);
      if (had) had[1]++;
      else by.set(x.node.def!, [x, 1]);
    }
    return [...by.values()];
  };
  /** 고른 것이 바뀌었다: 무엇을 담고 빼는지 다시 적고, 만들어 둔 것은 버린다 */
  const show = (): void => {
    stop();
    abort = new AbortController();
    done.replaceChildren();
    state.hidden = wrong.hidden = true;
    const [kept, out] = [true, false].map((on) => list.filter((x) => keeps(x, which) === on)) as [Place[], Place[]];
    go.disabled = !kept.length;
    const [off, part] = [kept.filter((x) => x.off).length, kept.filter((x) => x.part).length];
    const care = (s: string): HTMLElement => h('p', { class: 'dlg-text' }, h('b', {}, s));
    told.replaceChildren(
      h('p', { class: 'dlg-text' }, h('b', {}, kept.length ? `담는 부품 ${fmtCount(kinds(kept).length)}종 ${fmtCount(kept.length)}개, 빼는 부품 ${fmtCount(out.length)}개` : '담을 부품이 없습니다')),
      ...(off ? [care(`화면에서 숨긴 부품 ${fmtCount(off)}개도 담깁니다.`)] : []),
      ...(part ? [care(`바디 일부만 숨긴 부품 ${fmtCount(part)}개는 숨긴 바디까지 담깁니다.`)] : []),
      ...(out.length ? [names(kinds(out), '빼는 부품')] : []),
      ...(kept.length ? [names(kinds(kept), '담는 부품')] : []),
      ...(outside ? [text(`형상이 다른 파일에 있는 부품 ${fmtCount(outside)}개는 담지 못합니다.`)] : []),
      ...(loose ? [text(`제품에 매이지 않은 바디 ${fmtCount(loose)}개는 담지 못합니다.`)] : []),
      ...(wires ? [text(`선 형상만 있는 부품 ${fmtCount(wires)}개는 담지 않습니다.`)] : []),
    );
  };
  const choices: [Which, string][] = [['shown', '보이는 부품'], ...(picked ? ([['rest', '고른 부품을 뺀 나머지'], ['picked', '고른 부품만']] as [Which, string][]) : []), ['all', '모두']];
  const title = h('input', { type: 'text', class: 'dlg-input', value: memory.title, maxlength: '80', autocomplete: 'off', spellcheck: 'false', 'aria-label': '새 조립의 이름', 'aria-describedby': 'scrub-title-hint' });
  title.addEventListener('input', () => {
    memory.title = title.value.trim() || DEFAULT_LABEL;
    if (done.childElementCount || worker) show();
  });
  const fail = (why: string): void => {
    worker?.terminate();
    worker = null;
    if (!dlg.el.isConnected) return;
    state.hidden = true;
    go.disabled = false;
    wrong.hidden = false;
    wrong.replaceChildren(h('span', {}, '정보를 지운 STEP을 만들지 못했습니다:'), ' ', ...warningNodes(why, true));
  };
  const body = dlg.el.querySelector('.dlg-body')!;
  body.append(
    text('담을 부품의 모양과 자리, 색만 원본에서 옮기고 나머지는 새로 적습니다. 만든 사람 · 회사 · 날짜 · 프로그램 · 원래 파일 이름 · 설명 · 속성 · 재료 · PMI · 레이어와 파일이 숨긴 형상은 담지 않습니다. 하위 조립은 풀어 한 층으로 놓습니다.'),
    selectRow('담을 부품', choices, which, (v) => {
      which = v as Which;
      show();
    }),
    told,
    selectRow('부품 이름', [['', '번호로 바꾸기'], ['1', '그대로 두기']], memory.named ? '1' : '', (v) => {
      memory.named = !!v;
      show();
    }, '번호로 바꾸면 Part 001처럼 적습니다. 어느 부품인지는 이름 표를 따로 저장해 봅니다.'),
    selectRow('색', [['', '그대로 두기'], ['1', '지우기']], memory.plain ? '1' : '', (v) => {
      memory.plain = !!v;
      show();
    }),
    h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '새 조립의 이름'), title, h('span', { class: 'dlg-hint', id: 'scrub-title-hint' }, '새 파일의 이름으로도 씁니다. 원래 이름이나 회사 이름을 넣지 마십시오.')),
    text('밖에서 보이지 않는 부품을 찾아 주지는 않습니다. 뺄 부품을 먼저 숨기거나 고른 뒤 여십시오.'),
    text('속을 완전히 감추지는 못합니다. 남긴 부품의 모양은 원본 그대로라 구멍과 빈자리에서 속을 짐작할 수 있고, 부품을 뺀 자리는 비어 보입니다.'),
    state, wrong,
    h('div', { class: 'dlg-actions' }, go),
    done,
  );
  show();

  const gone = '만들던 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  /** 확인한 것과 남은 글자, 저장하는 단추 */
  const ready = (r: ScrubDone, name: string, rows: ReturnType<typeof partsOf>['rows']): void => {
    state.hidden = true;
    go.disabled = false;
    const save = h('button', { type: 'button', class: 'btn primary' }, h('span', {}, 'STEP으로 저장'));
    save.addEventListener('click', once(() => void host.saveDxf({ text: r.blob, type: 'model/step', name, notes: [`정보를 지운 STEP을 저장했습니다: 부품 ${fmtCount(r.parts)}종 ${fmtCount(r.seats)}개.`] })));
    const table = h('button', { type: 'button', class: 'btn' }, h('span', {}, '이름 표 저장'));
    table.addEventListener('click', once(() => {
      const tr = (ko: string): string => translate(ko, screenLanguage());
      const csv = toCsv([['새 이름', '원래 이름', '제품 번호', '담은 자리', '뺀 자리'].map(tr), ...rows.map((x) => [x.to, x.from, x.id, x.kept, x.cut])]);
      void host.saveDxf({ text: `\ufeff${csv}`, type: 'text/csv', name: name.replace(/\.step$/, '-names.csv'), notes: ['이름 표를 CSV로 저장했습니다. 원래 이름이 들어 있으니 STEP과 함께 보내지 마십시오.'] });
    }));
    const item = (t: LeftText): HTMLElement => h('li', {}, t.what === 'seat' ? null : h('b', {}, fileSpan(t.text)), t.what === 'seat' ? null : ' ', t.count > 1 ? `×${fmtCount(t.count)} ` : null, h('span', {}, WHAT[t.what]), t.also && t.what === 'new' ? ' · ' : null, t.also && t.what === 'new' ? h('b', {}, '원본에도 있는 글입니다') : null);
    const also = r.texts.filter((t) => t.also && t.what === 'new');
    const kept = r.texts.filter((t) => t.what === 'kept').length;
    done.replaceChildren(
      h('p', { class: 'dlg-text', role: 'status' }, h('b', {}, '새 파일을 다시 열어 확인했습니다.'), ' ', h('span', {}, `부품 ${fmtCount(r.parts)}종 ${fmtCount(r.seats)}개의 바디 수와 부피, 자리가 원본과 같습니다.`), ' ', h('span', {}, kept ? `원본의 이름 ${fmtCount(kept)}개를 남겼고, 지우기로 한 글자는 없습니다.` : '지우기로 한 글자는 하나도 없습니다.')),
      ...(also.length ? [h('p', { class: 'dlg-text' }, h('b', {}, '새로 적은 이름 가운데 원본에도 있는 글이 있습니다. 「새 파일에 남은 글」에서 확인하십시오.'))] : []),
      ...(r.hidden ? [text(`파일이 숨긴 형상 ${fmtCount(r.hidden)}개를 뺐습니다.`)] : []),
      ...(r.wires ? [text(`선 형상과 글 ${fmtCount(r.wires)}개를 뺐습니다.`)] : []),
      ...(r.styles ? [text(`옮기지 못한 색 ${fmtCount(r.styles)}개는 다른 색으로 보일 수 있습니다.`)] : []),
      h('details', { class: 'flat-rest', open: also.length ? '' : null }, h('summary', {}, `새 파일에 남은 글 ${fmtCount(r.texts.length)}개`), h('ul', { role: 'list' }, ...[...also, ...r.texts.filter((t) => !also.includes(t))].slice(0, ROWS).map(item), r.texts.length > ROWS ? h('li', {}, `처음 ${fmtCount(ROWS)}개만 보입니다.`) : null)),
      h('div', { class: 'dlg-actions' }, save, table),
    );
    // 누른 단추가 셈하는 동안 꺼져 초점이 창 밖으로 나가 있을 때만: 그사이 다른 칸으로 옮겨 간 사람의 초점은 두고 간다
    if (!document.activeElement || document.activeElement === document.body || document.activeElement === dlg.el) save.focus({ preventScroll: true });
    // 답이 단추 밑에 나와 작은 화면에서는 창 아래로 넘친다
    body.scrollTop += done.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
  };
  go.addEventListener('click', () => {
    show();
    go.disabled = true;
    state.hidden = false;
    const count = h('span', { 'aria-hidden': 'true' }, ' 0%');
    state.replaceChildren(h('span', {}, '새 파일을 만들어 확인하는 중…'), count);
    const id = ++seq;
    const { signal } = abort;
    const { parts, rows } = partsOf(list, which, memory.named);
    const name = safeFileName(memory.title, '.step');
    const run = async (): Promise<void> => {
      const data = d.original ?? new Blob([await host.source!.read(signal, () => {}, () => {})]);
      if (signal.aborted) return;
      const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
      const w = (worker = new Worker(new URL('../worker/compare.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-scrub' }));
      w.onmessage = ({ data: m }: MessageEvent<ScrubAnswer>) => {
        if (worker !== w || (m.id && m.id !== id)) return;
        if (m.type === 'progress') count.textContent = ` ${Math.round(m.fraction * 100)}%`;
        else if (m.type === 'scrubbed') {
          w.terminate();
          worker = null;
          if (dlg.el.isConnected && host.doc === d) ready(m.result, name, rows);
        } else fail(m.message ? failReason(m.message) : gone);
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if (worker === w) fail('message' in ev ? (ev.message ? failReason(ev.message) : gone) : '정보를 지우는 기능을 받지 못했습니다.');
      };
      w.onmessageerror = () => fail(gone);
      w.postMessage({
        id, type: 'scrub', file: { name: d.name, data }, title: memory.title, name, named: memory.named, colors: !memory.plain, mm: sceneMm(d.scene.units) || 1, quality: QUALITY_OPTIONS[host.source?.quality ?? 'normal'],
        parts: parts.map((p) => ({ def: p.def, id: p.id, name: p.name, at: p.places.map((x) => x.node.matrix), seen: p.places.map((x) => seenOf(x.ids.map((i) => mesh.get(i)!))) })),
      } satisfies ScrubAsk);
    };
    void run().catch((e: unknown) => signal.aborted || fail(failReason(errorText(e))));
  });
}
