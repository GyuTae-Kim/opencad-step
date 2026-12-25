/**
 * 「앞 판」의 칸(595차): 부품 도면 한 벌과 가공 견적의 창에서 앞 판의 파일을 고르면 견주기 워커가 읽어 견주고(revise.ts), 달라진 종류의 수를 말한다. 두 창이 읽어 둔 것을 함께 쓴다
 */
import type { StepDoc } from './doc';
import { h } from './dom';
import { isolateText } from './ftext';
import { pickFile } from './infoview';
import { dropRevision, type Revision, readRevision, revisionFor, tallyWords, Unread } from './revise';
import { warningNodes } from './warnparts';

export interface ReviseHost {
  readonly touch: boolean;
  /** 지금 문서를 다시 읽는 길 */
  readonly source: { read(signal: AbortSignal, progress: (f: number, stage: string) => void, rename: (n: string) => void): Promise<ArrayBuffer> } | null;
}
/** hint는 앞 판을 고르면 무엇이 달라지는지, changed는 앞 판을 읽었거나 뺀 뒤에. stop은 창을 닫을 때 읽던 것을 그만둔다 */
export function reviseField(host: ReviseHost, d: StepDoc, hint: string, changed: (r: Revision | null) => void): { el: HTMLElement; stop: () => void } {
  const box = h('div', { class: 'set-was', role: 'group', 'aria-label': '앞 판' });
  let cancel: (() => void) | null = null;
  const button = (label: string, run: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', run);
    return b;
  };
  const row = (...x: (HTMLElement | string)[]): HTMLElement => h('div', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '앞 판'), h('div', { class: 'set-was-in' }, ...x));
  const choose = (): void => pickFile(box, host.touch, read);
  const show = (focus = false, wrong?: HTMLElement): void => {
    const r = revisionFor(d);
    let first: HTMLElement;
    if (r) {
      const drop = (first = button('앞 판 빼기', () => {
        dropRevision(d);
        show(true);
        changed(null);
      }));
      const words = tallyWords(r).flatMap((x, i) => [...(i ? [' · '] : []), h('span', {}, x)]);
      box.replaceChildren(
        row(h('span', { class: 'set-was-name', 'data-i18n-ui': '' }, isolateText(r.name)), drop),
        h('p', { class: 'dlg-hint', role: 'status' }, ...words, ...(r.partial ? [' ', h('span', {}, '다 읽지 못한 파일이 있어 견준 것이 모자랄 수 있습니다.')] : [])),
      );
    } else {
      const { compare } = d;
      first = compare ? button('견주기 탭의 앞 판 쓰기', () => read(compare.file)) : button('앞 판 파일 고르기…', choose);
      box.replaceChildren(row(first, ...(compare ? [button('앞 판 파일 고르기…', choose)] : [])), h('p', { class: 'dlg-hint' }, hint), ...(wrong ? [wrong] : []));
    }
    if (focus) first.focus({ preventScroll: true });
  };
  const read = (file: File): void => {
    const bar = h('progress', { class: 'cmp-bar', max: 1, value: 0, 'aria-label': '앞 판을 읽어 견주는 중' });
    const say = h('span', { role: 'status' }, '앞 판을 읽는 중');
    const halt = button('멈추기', () => {
      cancel?.();
      cancel = null;
      show(true);
    });
    box.replaceChildren(row(say, halt), bar);
    halt.focus({ preventScroll: true });
    const now = async (): Promise<Blob> => d.original ?? new Blob([await host.source!.read(new AbortController().signal, () => {}, () => {})]);
    const job = readRevision(d, file, now, (fraction, stage) => {
      bar.value = fraction;
      // 단계가 바뀔 때만 글을 바꾼다(알림 칸이라 바꿀 때마다 읽는다)
      if (say.dataset.stage === stage) return;
      say.dataset.stage = stage;
      say.textContent = stage;
    });
    const mine = (cancel = job.cancel);
    job.done.then(
      (r) => {
        if (cancel !== mine) return;
        cancel = null;
        show(true);
        if (r) changed(r);
      },
      (e: unknown) => {
        if (cancel !== mine) return;
        cancel = null;
        const parts = e instanceof Unread ? e.parts : ['견주기 기능을 받지 못했습니다.'];
        show(true, h('p', { class: 'dlg-error', role: 'alert' }, h('span', {}, '앞 판과 견주지 못했습니다:'), ' ', ...parts.flatMap((x) => [...warningNodes(x, true), ' '])));
      },
    );
  };
  show();
  return { el: box, stop: () => { cancel?.(); cancel = null; } };
}
