/**
 * 도면에 넣을 단면의 목록(574차 — 내보내기 조각): 3D 보기의 단면 도구로 고른 평면을 하나씩 더해 두면, 투영도(DXF · PDF)가 그림들과 한 장에 단면도 A–A · B–B …를 넣는다.
 *
 * - 목록은 문서에 붙는다(StepDoc.cuts): 다른 파일을 열면 비고, 같은 파일을 다시 삼각화하거나 부품 파일을 더하면 이어진다(doc.ts carryDocState). 바꿀 때마다 새 배열로 갈아 끼워,
 *   셈을 기다리는 저장은 누른 때의 목록을 그대로 쓴다
 * - 이름은 목록 차례에서 나온다. 쓰지 않는 글자 I · O · Q · S · X · Z는 ASME Y14.3-2003 1.7.3을 옮겨 적은 글의 검색 요지에서 본 것이다(본문은 읽지 못했다). 스무 글자를 다 쓰면 AA부터는 스스로 정한 것
 */
import type { SectionState } from 'opencad-viewer3d';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { openDialog } from './dialog';
import { h, icon } from './dom';
import { fmtCount } from './format';
import type { CutAsk } from './projectdxf';

/** 단면 하나: normal 쪽을 잘라 내고 그쪽에서 본다(장면 단위) */
export type SavedCut = Pick<SectionState, 'normal' | 'offset'>;

const LETTERS = 'ABCDEFGHJKLMNPRTUVWY';
/** i째(0부터) 단면의 이름: A … Y, AA, AB … */
export function cutName(i: number): string {
  const n = LETTERS.length;
  return (i < n ? '' : cutName(Math.floor(i / n) - 1)) + LETTERS[i % n]!;
}
/** 화면에 적는 이름: A–A */
export const cutTitle = (name: string): string => `${name}–${name}`;
export const cutAsks = (list: readonly SavedCut[]): CutAsk[] => list.map(({ normal, offset }, i) => ({ name: cutName(i), normal, offset }));

/** 같은 평면을 같은 쪽에서 보는 단면의 자리(없으면 −1). size는 장면의 크기 */
export function findCut(list: readonly SavedCut[], { normal: n, offset }: SavedCut, size: number): number {
  return list.findIndex((c) => c.normal.every((v, k) => Math.abs(v - n[k]!) < 1e-9) && Math.abs(c.offset - offset) <= 1e-9 * Math.max(size, Math.abs(offset)));
}
const sizeOf = (d: StepDoc): number => {
  const b = d.scene.bounds;
  return b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 0;
};

/** 자리와 보는 쪽의 글. 축에 직각이면 「X = 40 mm」 · 「+X 쪽에서 봄」, 아니면 「위치 40 mm」 · 「(0.6, 0, 0.8) 쪽에서 봄」 */
export function cutPlace({ normal, offset }: SavedCut, f: Fmt): [at: string, from: string] {
  const k = normal.findIndex((v) => Math.abs(v) > 1 - 1e-12);
  if (k >= 0) {
    const s = Math.sign(normal[k]!);
    const axis = 'XYZ'[k]!;
    return [`${axis} = ${f.len(offset * s)}`, `${s > 0 ? '+' : '−'}${axis} 쪽에서 봄`];
  }
  return [`위치 ${f.len(offset)}`, `(${normal.map((v) => f.num(v, 4)).join(f.sep)}) 쪽에서 봄`];
}

/** 목록을 쓰는 앱의 길 */
export interface CutHost {
  readonly doc: StepDoc | null;
  readonly viewerRef: { readonly section: SectionState | null } | null;
  readonly fmt: Fmt;
  toast(msg: string | string[], kind?: 'info' | 'warn', ms?: number, action?: { label: string; run: () => void }): unknown;
}

/** 켜 둔 단면을 목록에 더하고 알린다. 이미 있으면 그 이름만 알린다 */
export function addCut(host: CutHost, d: StepDoc, plane: SavedCut): void {
  const list = d.cuts ?? [];
  const at = findCut(list, plane, sizeOf(d));
  if (at < 0) d.cuts = [...list, { normal: [...plane.normal], offset: plane.offset }];
  const show = { label: '목록 보기', run: () => void (host.doc === d && openCuts(host, d)) };
  if (at < 0) host.toast([`도면에 넣을 단면에 더했습니다: ${cutTitle(cutName(list.length))}(모두 ${fmtCount(list.length + 1)}개).`, '내보내기의 투영도 DXF·PDF가 다른 그림과 한 장에 넣습니다.'], 'info', 9000, show);
  else host.toast(`도면에 이미 넣은 단면입니다: ${cutTitle(cutName(at))}.`, 'info', 6000, show);
}

/** 단면 목록과 「켜 둔 단면 더하기」(대화 상자 둘이 함께 쓴다) */
export function cutBlock(host: CutHost, d: StepDoc): HTMLElement {
  const rows = h('ol', { class: 'cut-rows' });
  const none = h('p', { class: 'cut-none' }, '넣은 단면이 없습니다. 단면을 켜고 자를 자리를 맞춘 뒤 더하십시오.');
  const plus = h('button', { type: 'button', class: 'btn small' }, '켜 둔 단면 더하기');
  const button = (title: string, name: string, cls: string, off: boolean, run: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: `icon-btn ${cls}`, title, 'aria-label': name, disabled: off });
    b.append(icon(cls === 'cut-drop' ? 'close' : 'chevronDown', 16));
    b.addEventListener('click', run);
    return b;
  };
  /** 다시 그린 뒤 초점: at째 줄의 cls 단추, 흐려졌으면 그 줄의 다른 단추, 줄이 없으면 더하기 */
  const draw = (at = -1, cls = ''): void => {
    const list = d.cuts ?? [];
    const put = (next: SavedCut[], i: number, what: string): void => {
      d.cuts = next;
      draw(i, what);
    };
    const swap = (i: number, j: number, what: string): void => {
      const next = [...list];
      [next[i], next[j]] = [next[j]!, next[i]!];
      put(next, j, what);
    };
    rows.replaceChildren(
      ...list.map((c, i) => {
        const name = cutTitle(cutName(i));
        const [place, from] = cutPlace(c, host.fmt);
        return h(
          'li',
          {},
          h('b', {}, name),
          h('span', { class: 'cut-place' }, h('span', {}, place), ' ', h('span', { class: 'cut-from' }, from)),
          button('위로 옮기기', `위로 옮기기: ${name}`, 'cut-up', i === 0, () => swap(i, i - 1, 'cut-up')),
          button('아래로 옮기기', `아래로 옮기기: ${name}`, 'cut-down', i === list.length - 1, () => swap(i, i + 1, 'cut-down')),
          button('빼기', `빼기: ${name}`, 'cut-drop', false, () => put(list.filter((_, k) => k !== i), Math.min(i, list.length - 2), 'cut-drop')),
        );
      }),
    );
    rows.hidden = !list.length;
    none.hidden = !!list.length;
    const now = host.viewerRef?.section;
    plus.disabled = !now || findCut(list, now, sizeOf(d)) >= 0;
    if (!cls) return;
    const line = rows.children[at];
    (line?.querySelector<HTMLElement>(`.${cls}:not(:disabled)`) ?? line?.querySelector<HTMLElement>('button:not(:disabled)') ?? (plus.disabled ? plus.closest('dialog')?.querySelector<HTMLElement>('.dlg-close') : plus))?.focus({ preventScroll: true });
  };
  plus.addEventListener('click', () => {
    const now = host.viewerRef?.section;
    if (!now) return;
    d.cuts = [...(d.cuts ?? []), { normal: [...now.normal], offset: now.offset }];
    draw(d.cuts.length - 1, 'cut-drop');
  });
  draw();
  return h(
    'div',
    { class: 'cut-block', role: 'group', 'aria-labelledby': 'cut-title', 'aria-describedby': 'cut-hint' },
    h('span', { class: 'dlg-label', id: 'cut-title' }, '도면에 넣을 단면'),
    rows,
    none,
    h('div', {}, plus),
    h('span', { class: 'dlg-hint', id: 'cut-hint' }, '단면도를 다른 그림과 한 장에 놓고, 자르는 선과 보는 방향을 그 단면이 선으로 보이는 그림에 표시합니다. 이름은 목록 차례대로 붙이며 I·O·Q·S·X·Z는 쓰지 않습니다.'),
  );
}

/** 목록만 있는 대화 상자(알림과 DXF 메뉴에서). 이름표는 상자의 제목과 같은 글이라 보이지 않게 하고 묶음의 이름으로만 남긴다 */
export function openCuts(host: CutHost, d: StepDoc): void {
  const block = cutBlock(host, d);
  block.querySelector<HTMLElement>('#cut-title')!.hidden = true;
  openDialog('도면에 넣을 단면', [block], { cls: 'image' });
}

/** 저장 알림에 덧붙일 글: 켜 둔 단면이 목록에 없으면 그 말 */
export const strayNote = (d: StepDoc, list: readonly SavedCut[], plane: SavedCut | null | undefined): string[] => (plane && findCut(list, plane, sizeOf(d)) < 0 ? ['지금 켜 둔 단면은 도면에 넣을 단면에 더하지 않아 그리지 않았습니다.'] : []);
