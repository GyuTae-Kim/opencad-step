/**
 * 도면에 넣을 단면의 목록(574차 — 내보내기 조각): 3D 보기의 단면 도구로 고른 평면을 하나씩 더해 두면, 투영도(DXF · PDF)가 그림들과 한 장에 단면도 A–A · B–B …를 넣는다.
 *
 * - 목록은 문서에 붙는다(StepDoc.cuts): 다른 파일을 열면 비고, 같은 파일을 다시 삼각화하거나 부품 파일을 더하면 이어진다(doc.ts carryDocState). 바꿀 때마다 새 배열로 갈아 끼워,
 *   셈을 기다리는 저장은 누른 때의 목록을 그대로 쓴다
 * - 575차: 이웃한 두 줄이 나란하고 같은 쪽에서 보는 단면이면 하나로 잇는다(꺾인 단면). 평면의 차례와 꺾는 자리는 cutturn.ts가 고르고, 여기서 고치거나 도로 풀 수 있다
 * - 578차: 단면마다 온단면과 반단면(가운데 선의 한쪽만 자른 것) 가운데 고른다. 자른 윤곽이 그 가운데 선을 두고 대칭이 아니면 받지 않고 까닭을 말한다. 겉모습까지 대칭인지는 저장할 때 투영도 워커가 다시 본다
 * - 이름은 목록 차례에서 나온다. 쓰지 않는 글자 I · O · Q · S · X · Z는 ASME Y14.3-2003 1.7.3을 옮겨 적은 글의 검색 요지에서 본 것이다(본문은 읽지 못했다). 스무 글자를 다 쓰면 AA부터는 스스로 정한 것
 */
import type { SectionState } from 'opencad-viewer3d';
import type { Bend } from './cutbend';
import { type Half, halfFault } from './cuthalf';
import { type Picked, pickTurns, turnsOf } from './cutturn';
import { fieldNum, type Fmt } from './display';
import type { StepDoc } from './doc';
import { openDialog } from './dialog';
import { h, icon } from './dom';
import { MM } from './facedxf';
import { fmtCount } from './format';
import { composing } from './keys';
import type { CutAsk } from './projectdxf';
import { type CutNames, type CutPart, sectionFrame } from './sectioncut';
import { cutPart } from './sectiondxf';

/** 단면 하나: normal 쪽을 잘라 내고 그쪽에서 본다(장면 단위). bend가 있으면 거기서 꺾어 나란한 다음 평면으로 옮긴다. half면 반단면(578차 — 이은 단면에는 없다) */
export type SavedCut = Pick<SectionState, 'normal' | 'offset'> & { bend?: Bend; half?: Half };

const LETTERS = 'ABCDEFGHJKLMNPRTUVWY';
/** i째(0부터) 단면의 이름: A … Y, AA, AB … */
export function cutName(i: number): string {
  const n = LETTERS.length;
  return (i < n ? '' : cutName(Math.floor(i / n) - 1)) + LETTERS[i % n]!;
}
/** 화면에 적는 이름: A–A */
export const cutTitle = (name: string): string => `${name}–${name}`;
export const cutAsks = (list: readonly SavedCut[]): CutAsk[] => list.map(({ normal, offset, bend, half }, i) => ({ name: cutName(i), normal, offset, ...(bend ? { bend } : half ? { half } : {}) }));
/** 이은 평면들의 위치(구간 차례로) */
const planesOf = ({ offset, bend }: SavedCut): number[] => [offset, ...(bend?.turns ?? []).map((t) => t.offset)];
const faces = (a: SavedCut['normal'], b: SavedCut['normal']): boolean => a.every((v, k) => Math.abs(v - b[k]!) < 1e-9);

/** 같은 평면을 같은 쪽에서 보는 단면의 자리(없으면 −1). size는 장면의 크기. parts면 이은 단면의 평면 하나와 같은 것까지 */
export function findCut(list: readonly SavedCut[], { normal, offset }: SavedCut, size: number, parts = false): number {
  return list.findIndex((c) => (parts || !c.bend) && faces(c.normal, normal) && planesOf(c).some((v) => Math.abs(v - offset) <= 1e-9 * Math.max(size, Math.abs(offset))));
}
const sizeOf = (d: StepDoc): number => {
  const b = d.scene.bounds;
  return b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 0;
};

/** 방향이 장면의 축과 나란하면 그 이름과 부호 */
function axisOf(v: readonly number[]): { name: string; sign: number } | null {
  const k = v.findIndex((x) => Math.abs(x) > 1 - 1e-12);
  return k < 0 ? null : { name: 'XYZ'[k]!, sign: Math.sign(v[k]!) };
}
/** 자리와 보는 쪽의 글(이은 단면이면 평면마다의 자리를 차례대로). 축에 직각이면 「X = 40 mm」 · 「+X 쪽에서 봄」, 아니면 「위치 40 mm」 · 「(0.6, 0, 0.8) 쪽에서 봄」 */
export function cutPlace(c: SavedCut, f: Fmt): [at: string, from: string] {
  const { normal } = c;
  const axis = axisOf(normal);
  // 단위는 끝에 한 번
  const at = planesOf(c).map((v, i, l) => (i < l.length - 1 ? f.lenNum(v * (axis?.sign ?? 1)) : f.len(v * (axis?.sign ?? 1)))).join(' → ');
  if (axis) return [`${axis.name} = ${at}`, `${axis.sign > 0 ? '+' : '−'}${axis.name} 쪽에서 봄`];
  return [`위치 ${at}`, `(${normal.map((v) => f.num(v, 4)).join(f.sep)}) 쪽에서 봄`];
}

/** 목록을 쓰는 앱의 길 */
export interface CutHost {
  readonly doc: StepDoc | null;
  readonly viewerRef: { readonly section: SectionState | null; isVisible(id: string): boolean } | null;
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

/** 두 단면을 이을 수 있는지: 나란하고 같은 쪽에서 본다. 반단면은 잇지 않는다(이으면 고른 반쪽이 말없이 사라진다) */
const joinable = (a: SavedCut | undefined, b: SavedCut): boolean => !!a && faces(a.normal, b.normal) && !a.half && !b.half;
/** 이은 단면을 저마다의 단면으로(되돌아온 평면은 한 번만) */
const apartOf = (c: SavedCut): SavedCut[] => [...new Set(planesOf(c))].map((offset) => ({ normal: c.normal, offset }));
const seenParts = (host: CutHost, d: StepDoc): CutPart[] => d.scene.meshes.filter((m) => host.viewerRef?.isVisible(m.id)).map((m) => cutPart(d, m, null));
const namesOf = (d: StepDoc): CutNames => ({ faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] });
/** 평면들을 하나로 이은 단면. 꺾는 축을 주지 않으면 고른다. 셈은 보이는 부품을 평면마다 한 번 자르는 것이다 */
function bent(host: CutHost, d: StepDoc, normal: SavedCut['normal'], offsets: readonly number[], k?: 0 | 1): SavedCut {
  const got: Picked = pickTurns(seenParts(host, d), namesOf(d), MM[d.scene.units], normal, offsets, host.fmt.factor, k);
  return { normal, offset: got.offsets[0]!, bend: { k: got.k, turns: turnsOf(got) } };
}

/** 그리는 법의 값과 이름. 오른쪽 · 위쪽은 단면도에서 본 것이다 */
const HALVES: readonly (readonly [value: string, label: string, half: Half | null])[] = [
  ['full', '온단면', null],
  ['right', '반단면 — 오른쪽을 자름', { k: 0, side: 1 }],
  ['left', '반단면 — 왼쪽을 자름', { k: 0, side: -1 }],
  ['top', '반단면 — 위쪽을 자름', { k: 1, side: 1 }],
  ['bottom', '반단면 — 아래쪽을 자름', { k: 1, side: -1 }],
];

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
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const tell = (why: string): void => {
    wrong.textContent = why;
    wrong.hidden = !why;
  };
  /** 온단면으로 그릴지 반단면으로 그릴지. 자른 윤곽만으로 이미 대칭이 아니면 받지 않는다 */
  const halfRow = (c: SavedCut, name: string, replace: (c: SavedCut, cls: string) => void): HTMLElement => {
    const { half, ...whole } = c;
    const now = HALVES.find(([, , x]) => x?.k === half?.k && x?.side === half?.side)![0];
    const sel = h('select', { class: 'dlg-select cut-half', 'aria-label': `그리는 법: ${name}` }) as HTMLSelectElement;
    for (const [value, label] of HALVES) sel.append(h('option', { value, selected: value === now }, label));
    sel.addEventListener('change', () => {
      const [, , next] = HALVES.find(([v]) => v === sel.value)!;
      const fault = next && halfFault(seenParts(host, d), namesOf(d), MM[d.scene.units], c, next);
      if (!fault) return replace({ ...whole, ...(next ? { half: next } : {}) }, 'cut-half');
      sel.value = now;
      tell(fault === 'ridge' ? `${name}: 가운데 선 위에 모서리가 있어 반단면으로 그리지 않습니다 — 거기에는 중심선만 그어 그 모서리가 도면에서 사라집니다.` : next.k ? `${name}: 자른 모양이 위아래로 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.` : `${name}: 자른 모양이 좌우로 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.`);
    });
    return sel;
  };
  /** 이은 단면의 꺾는 자리 칸 하나와, 그 앞뒤 평면을 바꾸는 단추 */
  const turnRow = (i: number, j: number, name: string, replace: (c: SavedCut, cls: string) => void): HTMLElement => {
    const now = (): SavedCut & { bend: Bend } => (d.cuts ?? [])[i] as SavedCut & { bend: Bend };
    const { normal, bend } = now();
    const frame = sectionFrame(normal);
    const axis = axisOf(bend.k ? frame.Y : frame.X);
    const { factor, places, unit } = host.fmt;
    const sign = axis?.sign ?? 1;
    const show = (): string => fieldNum(now().bend.turns[j]!.at * sign * factor, places);
    const label = axis ? `꺾는 자리 ${fmtCount(j + 1)}: ${axis.name} =` : bend.k ? `꺾는 자리 ${fmtCount(j + 1)}(세로)` : `꺾는 자리 ${fmtCount(j + 1)}(가로)`;
    const num = h('input', { type: 'number', class: 'dlg-input cut-at', step: 'any', value: show(), autocomplete: 'off' });
    /** 받지 않는 까닭(받으면 빈 글). 이웃한 꺾는 자리를 넘지 않아야 한다 */
    const refused = (): string => {
      const v = (Number(num.value.replace(',', '.')) * sign) / factor;
      if (num.validity.badInput || !num.value || !Number.isFinite(v)) return '꺾는 자리를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오.';
      const { turns } = now().bend;
      return v > (turns[j - 1]?.at ?? -Infinity) && v < (turns[j + 1]?.at ?? Infinity) ? '' : '꺾는 자리의 차례가 뒤바뀝니다 — 이웃한 꺾는 자리 사이의 수를 쳐 넣으십시오.';
    };
    num.addEventListener('change', () => {
      const why = num.value === show() ? '' : refused();
      tell(why);
      if (!why && num.value !== show()) {
        const c = now();
        const at = (Number(num.value.replace(',', '.')) * sign) / factor;
        d.cuts = d.cuts!.map((x, n) => (n === i ? { ...c, bend: { ...c.bend, turns: c.bend.turns.map((t, m) => (m === j ? { ...t, at } : t)) } } : x));
      }
      num.value = show();
    });
    // 거절한 친 글은 칸에 남겨 고쳐 다시 Enter하게 한다(밀도 칸과 같게)
    num.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || composing(e) || !refused()) return;
      e.preventDefault();
      if (!e.repeat) tell(refused());
    });
    const turnover = h('button', { type: 'button', class: 'icon-btn cut-swap', title: '이 자리의 앞뒤 평면을 서로 바꾸기', 'aria-label': `앞뒤 평면 바꾸기: ${name} 꺾는 자리 ${fmtCount(j + 1)}` });
    turnover.append(icon('flip', 16));
    turnover.addEventListener('click', () => {
      const c = now();
      const all = planesOf(c);
      [all[j], all[j + 1]] = [all[j + 1]!, all[j]!];
      replace({ ...c, offset: all[0]!, bend: { ...c.bend, turns: c.bend.turns.map((t, m) => ({ ...t, offset: all[m + 1]! })) } }, 'cut-swap');
    });
    return h('span', { class: 'cut-turn' }, h('label', { class: 'cut-bend' }, h('span', {}, label), num, unit), turnover);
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
        const act = (label: string, cls: string, title: string, run: () => void): HTMLButtonElement => {
          const b = h('button', { type: 'button', class: `btn small ${cls}`, title }, label);
          b.addEventListener('click', run);
          return b;
        };
        const replace = (next: SavedCut, what: string): void => put(list.map((x, k) => (k === i ? next : x)), i, what);
        const above = list[i - 1];
        const { bend } = c;
        const more = [
          ...(bend
            ? [
                ...bend.turns.map((_, j) => turnRow(i, j, name, replace)),
                act(bend.k ? '좌우로 나누기' : '위아래로 나누기', 'cut-way', bend.k ? '단면도의 왼쪽에서 오른쪽으로 가며 평면을 바꿉니다. 꺾는 자리는 새로 고릅니다' : '단면도의 아래에서 위로 가며 평면을 바꿉니다. 꺾는 자리는 새로 고릅니다', () => replace(bent(host, d, c.normal, planesOf(c), bend.k ? 0 : 1), 'cut-way')),
                act('풀기', 'cut-split', '이은 평면을 저마다의 단면으로 도로 나눕니다', () => put([...list.slice(0, i), ...apartOf(c), ...list.slice(i + 1)], i + 1, 'cut-join')),
              ]
            : [halfRow(c, name, replace)]),
          ...(joinable(above, c) ? [act('위 단면과 잇기', 'cut-join', '나란한 두 단면을 직각으로 꺾어 이어 단면도 하나에 보입니다', () => put([...list.slice(0, i - 1), bent(host, d, c.normal, [...planesOf(above!), ...planesOf(c)]), ...list.slice(i + 1)], i - 1, 'cut-at'))] : []),
        ];
        return h(
          'li',
          {},
          h('b', {}, name),
          h('span', { class: 'cut-place' }, h('span', {}, place), ' ', h('span', { class: 'cut-from' }, from)),
          button('위로 옮기기', `위로 옮기기: ${name}`, 'cut-up', i === 0, () => swap(i, i - 1, 'cut-up')),
          button('아래로 옮기기', `아래로 옮기기: ${name}`, 'cut-down', i === list.length - 1, () => swap(i, i + 1, 'cut-down')),
          button('빼기', `빼기: ${name}`, 'cut-drop', false, () => put(list.filter((_, k) => k !== i), Math.min(i, list.length - 2), 'cut-drop')),
          more.length ? h('div', { class: 'cut-more', role: 'group', 'aria-label': name }, ...more) : null,
        );
      }),
    );
    wrong.hidden = true;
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
    wrong,
    h('div', {}, plus),
    h('span', { class: 'dlg-hint', id: 'cut-hint' }, '단면도를 다른 그림과 한 장에 놓고, 자르는 선과 보는 방향을 그 단면이 선으로 보이는 그림에 표시합니다. 이름은 목록 차례대로 붙이며 I·O·Q·S·X·Z는 쓰지 않습니다.'),
    h('span', { class: 'dlg-hint' }, '좌우나 위아래가 대칭인 부품은 반단면으로 바꾸면 가운데 선의 한쪽은 겉모습, 다른 쪽은 단면으로 그립니다. 저장할 때 겉모습까지 대칭인지 다시 보고, 아니면 온단면으로 넣고 알립니다.'),
    h('span', { class: 'dlg-hint' }, '구멍이 한 줄에 놓이지 않았으면 나란한 단면을 이웃한 줄에 두고 이으십시오. 자르는 선을 직각으로 꺾어 단면도 하나에 모두 보입니다.'),
  );
}

/** 목록만 있는 대화 상자(알림과 DXF 메뉴에서). 이름표는 상자의 제목과 같은 글이라 보이지 않게 하고 묶음의 이름으로만 남긴다 */
export function openCuts(host: CutHost, d: StepDoc): void {
  const block = cutBlock(host, d);
  block.querySelector<HTMLElement>('#cut-title')!.hidden = true;
  openDialog('도면에 넣을 단면', [block], { cls: 'image' });
}

/** 저장 알림에 덧붙일 글: 켜 둔 단면이 목록에 없으면 그 말 */
export const strayNote = (d: StepDoc, list: readonly SavedCut[], plane: SavedCut | null | undefined): string[] => (plane && findCut(list, plane, sizeOf(d), true) < 0 ? ['지금 켜 둔 단면은 도면에 넣을 단면에 더하지 않아 그리지 않았습니다.'] : []);
