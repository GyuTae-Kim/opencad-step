/**
 * 구멍 표(557차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 「구멍 표」 묶음과 CSV 줄. 찾기(holes.ts)는 검사 워커가 서로 다른 형상마다 한 번 하고,
 * 여기서는 제품 나무의 자리마다 그 결과를 세어 부품별로 같은 규격을 한 줄로 묶는다.
 *
 * 세는 것은 지금 보이는 바디다(「이것만 보기」도 보이기다) — 숨기거나 보이면 패널이 다시 그릴 때 저절로 맞는다. 숨긴 수와 세지 않은 자리를 표가 말한다
 *
 * 572차: 같은 구멍이 고른 간격으로 한 줄이나 격자로 늘어섰으면(lattice.ts) 그 수와 간격도. 간격이 같은 줄은 한데 묶어 줄이 많은 판에서도 길어지지 않는다
 * 571차: 같은 구멍이 원 위에 고르게 놓였으면(피치원 — pitch.ts) 그 규격의 줄과 두 CSV에 지름 · 수 · 간격 · 중심을 적는다
 * 560차: 규격마다 글자(A · B …), 그 규격의 구멍마다 번호(A1 · A2 …)를 붙여 3D의 여는 자리에 보이고 자리 CSV에 같은 번호로 적는다. 화면에는 겹치지 않고 가리지 않은 것만 그린다
 */
import type { Annotation3d, Viewer3d } from 'opencad-viewer3d';
import { h, once } from './dom';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { Hole, HoleRequest, HoleResponse, HoleResult, HoleShape, HoleSkip } from './holes';
import { type ArrayRow, BOTTOM, endWord, type Faces, holeBits, type HolePart, type HoleRow, type HoleSeat, holeShape, type HoleTable, holeTable, moved, type PitchRow, SHAPE } from './holetable';
import { markPair, type PanelHost } from './panel';
import { growList, pairKeys } from './panelview';
import { errorText, failReason } from './protocol';
import { nodeLabel } from './tree';
import { warningNodes } from './warnparts';

export { holeShape, holeTable } from './holetable';

/** 고른 면 번호들 → 그물마다 삼각형 범위(강조할 자리) */
export function faceRanges(d: Pick<StepDoc, 'faces'>, faces: ReadonlyMap<string, readonly number[]>): Map<string, { start: number; count: number }[]> {
  const out = new Map<string, { start: number; count: number }[]>();
  for (const [id, list] of faces) {
    const { triStart } = d.faces!.tables[d.faces!.tableOf.get(id)!]!;
    out.set(id, list.map((f) => ({ start: triStart[f]!, count: triStart[f + 1]! - triStart[f]! })));
  }
  return out;
}

/** 세지 않은 자리의 까닭 */
const SKIPS: Record<HoleSkip, string> = {
  side: '옆이 열린 원기둥 벽',
  end: '열렸는지 막혔는지 가리지 못한 원기둥 벽',
  void: '두 끝이 막힌 안쪽 빈 곳',
  ring: '가운데가 남은 고리 홈',
  cone: '원기둥 없이 원뿔뿐인 자리',
  free: '식을 모르는 곡면 벽',
  bend: '굽힌 관의 안쪽이나 굽은 통로',
};

const partName = (p: HolePart, label: (ko: string) => string): string => {
  const name = p.node ? nodeLabel(p.node).name : p.name;
  return !p.node || p.node.name || p.node.productId ? name : label(name);
};
/** 화면 꺾은선에서 읽은 값은 float32 끝자리를 뺀다 */
const figure = (v: number, f: Pick<Fmt, 'factor'>, approx: boolean): number => Number((v * f.factor).toPrecision(approx ? 6 : 12));

/** 560차: 구멍마다 한 줄 — 자리 번호(3D에 보이는 것과 같다)와 여는 쪽 가운데의 조립 좌표 · 밖으로 나가는 방향. 571차: 피치원 위의 구멍이면 그 지름과 중심. 572차: 줄 · 격자에 놓인 구멍이면 구멍 표 CSV의 그 규격에 적힌 차례로 몇째 것인지 */
export function seatRows(t: HoleTable, f: Pick<Fmt, 'factor' | 'unit'>, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${label(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const rows: (string | number)[][] = [[label('구멍 번호'), label('이름'), label('제품 번호'), label('부품 순번'), label('종류'), u('지름'), u('깊이'), u('X'), u('Y'), u('Z'), label('구멍 축 방향'), u('피치원 지름'), u('피치원 중심 X'), u('피치원 중심 Y'), u('피치원 중심 Z'), label('줄·격자 번호'), label('비고')]];
  const place = (p: readonly number[]): number[] => p.map((v) => Number((v * f.factor).toFixed(6)) + 0);
  for (const p of t.parts)
    for (const { tag, hole: x, seats } of p.rows)
      seats.forEach((s, i) =>
        rows.push([`${tag}${i + 1}`, partName(p, label), p.node?.productId ?? '', s.piece, label(endWord(x)), figure(x.d, f, x.approx), figure(x.depth, f, x.approx), ...place(s.at[0]!), s.out.map((v) => Number(v.toFixed(9)) + 0).join(' '), ...(s.ring ? [figure(s.ring.d, f, x.approx), ...place(s.ring.c)] : ['', '', '', '']), (s.arrays ?? []).length > 1 ? s.arrays!.map((q) => q.no).join('; ') : (s.arrays?.[0]?.no ?? ''), s.ring?.off || s.arrays?.some((q) => q.off) ? label('간격에서 벗어난 구멍') : '']),
      );
  return rows;
}

/** 구멍 표 CSV 줄(머리 줄 포함 — 화면 표와 같은 줄 · 글자). label은 화면 언어로 옮기는 함수 */
export function holeRows(t: HoleTable, f: Pick<Fmt, 'factor' | 'unit'>, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${label(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const rows: (string | number)[][] = [
    [label('구멍 기호'), label('이름'), label('제품 번호'), label('종류'), u('지름'), u('깊이'), u('카운터보어 지름'), u('카운터보어 깊이'), u('접시 자리 지름'), `${label('접시 자리 각')} (°)`, u('안쪽 홈 지름'), u('안쪽 홈 너비'), u('키 홈 폭'), u('키 홈 길이'), label('바닥 모양'), `${label('바닥 각')} (°)`, u('피치원 지름'), label('피치원 구멍 수'), `${label('피치원 간격')} (°)`, label('피치원 빈 자리'), label('줄·격자 종류'), label('줄 수'), label('한 줄의 자리 수'), label('줄·격자 구멍 수'), u('줄·격자 간격'), u('줄 사이 간격'), label('줄·격자 빈 자리'), label('부품당 개수'), label('부품 수'), label('전체 개수'), label('비고')],
  ];
  for (const p of t.parts) {
    for (const { tag, hole: x, per, rounds, arrays } of p.rows) {
      const n = (v: number): number => figure(v, f, x.approx);
      const deg = (v: number): number => Number(v.toPrecision(8));
      const of = (kind: string, get: (s: Hole['steps'][number]) => number | undefined): string | number => {
        const all = x.steps.flatMap((s) => (s.kind === kind ? Array<string | number>(s.n ?? 1).fill(get(s) ?? '') : []));
        return all.length > 1 && all.some((v) => v !== '') ? all.join('; ') : (all[0] ?? '');
      };
      /** 한 규격의 피치원이 여럿이면 하나씩 「; 」로 */
      const round = (get: (q: PitchRow) => number): string | number => {
        const all = rounds.flatMap((q) => Array<number>(q.many).fill(get(q)));
        return all.length > 1 ? all.join('; ') : (all[0] ?? '');
      };
      /** 줄 · 격자도 하나씩(값이 없는 것은 빈칸으로 두어 차례를 맞춘다) */
      const line = (get: (q: ArrayRow, one: ArrayRow['list'][number]) => string | number): string | number => {
        const all = arrays.flatMap((q) => q.list.map((one) => get(q, one)));
        return all.length > 1 && all.some((v) => v !== '') ? all.join('; ') : (all[0] ?? '');
      };
      rows.push([
        tag,
        partName(p, label),
        p.node?.productId ?? '',
        label(endWord(x)),
        n(x.d),
        n(x.depth),
        of('bore', (s) => n(s.d)),
        of('bore', (s) => n(s.depth!)),
        of('sink', (s) => n(s.d)),
        of('sink', (s) => deg(s.angle!)),
        of('groove', (s) => n(s.d)),
        of('groove', (s) => n(s.depth!)),
        of('key', (s) => n(s.d)),
        of('key', (s) => (s.depth === undefined ? undefined : n(s.depth))),
        x.bottom ? label(BOTTOM[x.bottom]) : '',
        x.angle === undefined ? '' : deg(x.angle),
        round((q) => n(q.d)),
        round((q) => q.n),
        round((q) => deg(360 / q.slots)),
        round((q) => q.gaps),
        line((q) => label(q.shape === 'row' ? '한 줄' : SHAPE[q.shape])),
        line((q) => q.rows),
        line((_, { cols }) => cols || ''),
        line((_, one) => one.n),
        line((q) => n(q.a)),
        line((q) => (q.b ? n(q.b) : '')),
        line((q) => q.gaps),
        per,
        p.pieces,
        per * p.pieces,
        [x.overlaps && '다른 구멍과 겹침', x.approx && '근삿값', [...rounds, ...arrays].some((q) => q.other) && '다른 구멍이 놓인 자리', [...rounds, ...arrays].some((q) => q.off) && '간격에서 벗어난 구멍'].flatMap((s) => (s ? [label(s)] : [])).join('; '),
      ]);
    }
  }
  return rows;
}

interface State {
  running: boolean;
  done: number;
  total: number;
  error?: string;
  results?: HoleResult[];
  /** 그물 → 결과 번호 */
  of: Map<string, number>;
  worker?: Worker;
  /** 3D에 번호를 보인다 */
  tags?: boolean;
  /** 번호를 붙일 자리들(보이는 바디가 바뀌면 지운다) */
  spots?: { text: string; group: string; seat: HoleSeat }[] | null;
  /** spots의 줄 이름을 지은 표시 꼴 */
  spotFmt?: Fmt;
}
/** 문서마다 찾은 구멍(문서를 놓으면 함께 놓인다) */
const states = new WeakMap<StepDoc, State>();
/** 문서마다 「더 보기」로 늘린 줄 수 */
const shown = new WeakMap<StepDoc, number>();
/** 지금 그린 묶음과 도구 줄(진행 · 결과가 오면 그 자리에서 갈아 끼운다) */
let drawn: { d: StepDoc; host: PanelHost; tools: HTMLElement; button: HTMLElement; el: HTMLElement | null } | null = null;
/** 찾는 중인 문서 — 다른 문서를 열거나 다시 누르면 멈춘다 */
let busy: StepDoc | null = null;
let seq = 0;

function stop(): void {
  const st = busy && states.get(busy);
  if (st) {
    st.worker?.terminate();
    if (st.running) states.delete(busy!);
  }
  busy = null;
}

const rowLabel = (p: HolePart, r: HoleRow, f: Fmt): string => `구멍 ${r.tag} · Ø${f.lenNum(r.hole.d)} ×${fmtCount(r.per * p.pieces)}`;
/** 한 번에 그리는 번호 수 — 이보다 촘촘하면 읽지 못한다. 확대하면 보이는 것 가운데서 다시 고른다 */
export const MAX_TAGS = 60;
/** 가렸는지 광선으로 따져 볼 자리 수 */
const MAX_LOOKS = 400;

/**
 * 560차: 3D에 붙일 자리 번호 — 보이고 가리지 않은 여는 쪽 가운데에, 글상자가 서로 겹치지 않는 것만(고른 줄의 것 먼저). 화면을 칸으로 나눠 곁의 글상자만 견주므로 셈은 구멍 수에
 * 비례한다. MAX_TAGS보다 많이 남으면 앞에서부터 자르지 않고 고르게 솎는다(앞줄만 차고 뒷줄이 비지 않게)
 */
export function holeMarks(d: StepDoc, v: Viewer3d, f: Fmt): Annotation3d[] {
  const st = states.get(d);
  if (!st?.tags || !st.results) return [];
  // 줄 이름은 단위 · 언어를 따르므로 꼴이 바뀌면 자리부터 다시
  if (st.spotFmt !== f) [st.spots, st.spotFmt] = [null, f];
  st.spots ??= holeTable(d, st.results, st.of, (id) => v.isVisible(id), true).parts.flatMap((p) => p.rows.flatMap((r) => r.seats.map((seat, i) => ({ text: `${r.tag}${i + 1}`, group: rowLabel(p, r, f), seat }))));
  const chosen = d.items?.label;
  const first = st.spots.filter((x) => x.group === chosen);
  const out: Annotation3d[][] = [];
  const [w, h] = [96, 48];
  const taken = new Map<string, [number, number, number, number][]>();
  // 분해로 옮긴 부품이면 그 행렬
  const by = new Map<string, Float64Array | undefined>();
  for (const id of new Set(st.spots.map((x) => x.seat.id))) by.set(id, v.itemLook(id)?.matrix);
  let looks = 0;
  for (const list of [first, st.spots]) {
    const got: Annotation3d[] = [];
    for (const { text, group, seat } of list) {
      if (looks >= MAX_LOOKS) break;
      if (list !== first && group === chosen) continue;
      if (!v.isVisible(seat.id)) continue;
      const ends = seat.at.map((p) => moved(by.get(seat.id), p, 1));
      const at = ends.map((p) => v.project(p, { id: seat.id }));
      // 관통이면 눈에 가까운 쪽
      const k = at.length > 1 && (at[1]?.depth ?? Infinity) < (at[0]?.depth ?? Infinity) ? 1 : 0;
      const p = at[k];
      if (!p?.visible) continue;
      // 점과 그 오른쪽 위에 놓이는 글상자를 함께 두른 네모
      const box: [number, number, number, number] = [p.x - 6, p.y - 40, p.x + 32 + text.length * 8, p.y + 6];
      const cells: string[] = [];
      for (let x = Math.floor(box[0] / w); x <= Math.floor(box[2] / w); x++) for (let y = Math.floor(box[1] / h); y <= Math.floor(box[3] / h); y++) cells.push(`${x} ${y}`);
      if (cells.some((c) => taken.get(c)?.some((q) => q[0] < box[2] && box[0] < q[2] && q[1] < box[3] && box[1] < q[3]))) continue;
      looks++;
      if (v.project(ends[k]!, { id: seat.id, occlusion: true })?.occluded) continue;
      for (const c of cells) {
        const had = taken.get(c);
        if (had) had.push(box);
        else taken.set(c, [box]);
      }
      got.push({ kind: 'point', a: ends[k]!, label: text });
    }
    out.push(got);
  }
  const lead = thin(out[0]!, MAX_TAGS);
  return [...lead, ...thin(out[1]!, MAX_TAGS - lead.length)];
}
/** 차례를 지키며 고르게 n개만 */
const thin = <T>(list: T[], n: number): T[] => (list.length > n ? list.filter((_, i) => Math.floor((i * n) / list.length) !== Math.floor(((i - 1) * n) / list.length)) : list);

/** 번호를 켰으면 true(앱이 덧그림을 다시 그린다). fresh면 보이는 바디가 바뀌어 자리부터 다시 센다 */
export function holesTagged(d: StepDoc, fresh = false): boolean {
  const st = states.get(d);
  if (!st?.tags) return false;
  if (fresh) st.spots = null;
  return true;
}

let settle: number | undefined;
/** 카메라가 움직이면 멈춘 뒤 한 번 redraw를 부른다 — 움직이는 동안은 고른 번호가 구멍을 따라간다. 598차: 검사표의 번호도(화면 밖으로 나간 것을 거두고 들어온 것을 보인다) */
export function holesFollow(d: StepDoc, redraw: () => void): void {
  if (!states.get(d)?.tags && !d.inspect?.tagged && !d.stack?.tagged && !d.bend?.tagged && !d.weld?.tagged && !d.mill?.tagged && !d.wrench?.tagged && !d.lens?.tagged && !d.torch?.tagged && !d.lift?.tagged && !d.drain?.tagged && !d.pack?.tagged && !d.coat?.tagged && !d.hose?.tagged) return;
  clearTimeout(settle);
  settle = window.setTimeout(redraw, 160);
}

/** 구멍 찾기를 검사 워커에서 시작한다 */
function run(d: StepDoc): void {
  stop();
  const st: State = { running: true, done: 0, total: 0, of: new Map() };
  states.set(d, st);
  shown.delete(d);
  busy = d;
  const shapes: HoleShape[] = [];
  // 같은 형상을 여러 자리에 놓았으면 한 번만
  const seen = new Map<object, number>();
  for (const m of d.scene.meshes) {
    let k = seen.get(m.positions);
    if (k === undefined) {
      const s = holeShape(m, d.faces, d.edges);
      if (!s) continue;
      seen.set(m.positions, (k = shapes.push(s) - 1));
    }
    st.of.set(m.id, k);
  }
  const id = ++seq;
  const finish = (x: Partial<State>): void => {
    st.worker?.terminate();
    if (states.get(d) !== st) return;
    Object.assign(st, { running: false, worker: undefined }, x);
    if (busy === d) busy = null;
    refresh(d, true);
  };
  const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  try {
    const w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-holes' });
    st.worker = w;
    w.onmessage = (ev: MessageEvent<HoleResponse>) => {
      const m = ev.data;
      if (st.worker !== w || (m.id && m.id !== id)) return;
      if (m.type === 'progress') {
        Object.assign(st, { done: m.done, total: m.total });
        refresh(d);
      } else if (m.type === 'holes') finish({ results: m.holes });
      else finish({ error: m.message ? failReason(m.message) : gone });
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      if (st.worker === w) finish({ error: 'message' in ev ? (ev.message ? failReason(ev.message) : gone) : '구멍 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.' });
    };
    w.onmessageerror = () => finish({ error: gone });
    w.postMessage({ id, type: 'holes', shapes } satisfies HoleRequest);
  } catch (e) {
    finish({ error: failReason(errorText(e)) });
  }
}

/** 그린 묶음을 제자리에서 갈아 끼운다(그 안에 있던 초점은 같은 차례의 단추로) */
function refresh(d: StepDoc, end = false): void {
  const at = drawn;
  if (at?.d !== d || !at.tools.isConnected) return;
  const old = at.el;
  const body = at.tools.closest('.panel-body');
  // 누른 사람이 그 자리를 보고 있으면(찾는 동안 다른 데로 굴리지 않았으면) 다 찾은 표의 첫 줄부터
  const watching = end && !!old && !!body && old.getBoundingClientRect().top < body.getBoundingClientRect().bottom;
  const held = old ? [...old.querySelectorAll<HTMLElement>('button')].indexOf(document.activeElement as HTMLElement) : -1;
  const el = draw(at.d, at.host, end);
  at.el = el;
  if (old && el) old.replaceWith(el);
  else if (el) at.tools.closest('.prop-group')?.after(el);
  else old?.remove();
  if (held >= 0) {
    const to = el?.querySelectorAll<HTMLElement>('button')[held] ?? at.button;
    // 손가락 기기의 시트에서는 도구 단추가 「⋯」 메뉴로 접힌다
    (to.checkVisibility?.() === false ? at.tools.querySelector<HTMLElement>('.tree-more-btn') : to)?.focus({ preventScroll: true });
  }
  // 아래 부품별 보이기 표(가상 목록)의 자리가 바뀌었다
  body?.dispatchEvent(new Event('scroll'));
  if (watching) lead(at);
}

/** 묶음의 첫 줄이 패널 본문 맨 위에 오게(본문만 굴린다) */
function lead(at: typeof drawn): void {
  const body = at?.tools.closest('.panel-body');
  if (body && at?.el) body.scrollTop += at.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
}

const words = (...x: (string | false | undefined)[]): (Node | string)[] => x.flatMap((s, i) => (s ? [...(i ? [' '] : []), h('span', {}, s)] : []));
/** 단 · 바닥 글 조각(낱말마다 따로 옮겨지게) */
const details = (x: Hole, f: Fmt): (Node | string)[][] =>
  holeBits(x).map((list) => {
    const out: (Node | string)[] = [];
    for (const b of list) {
      const text = typeof b === 'string' ? b : 'len' in b ? f.lenNum(b.len) : 'deg' in b ? (b.aside ? ` (${f.deg(b.deg)})` : f.deg(b.deg)) : 'n' in b ? fmtCount(b.n) : null;
      const last = out[out.length - 1];
      if (text === null) out.push(h('span', {}, (b as { ko: string }).ko));
      else if (typeof last === 'string') out[out.length - 1] = last + text;
      else out.push(text);
    }
    return out;
  });

/** 피치원 · 줄 · 격자의 빈 자리와 다른 구멍이 놓인 자리, 간격에서 벗어난 구멍의 글 */
const lacks = (x: { gaps: number; other: number; off: number }): (Node | string)[][] =>
  ([['빈 자리', x.gaps], ['다른 구멍이 놓인 자리', x.other], ['간격에서 벗어난 구멍', x.off]] as const).flatMap(([ko, n]) => (n ? [[h('span', {}, ko), ` ${fmtCount(n)}`]] : []));
/** 571차: 피치원 하나하나의 글(치수가 같은 것은 몇 곳인지로) */
const circles = (l: readonly PitchRow[], f: Fmt): (Node | string)[][] =>
  l.flatMap(({ d, n, slots, many, ...rest }) => {
    const [size, step] = [f.len(d), f.deg(360 / slots)];
    return [
      [h('span', {}, many > 1 ? `피치원 ${fmtCount(many)}곳 · 지름 ${size} · ${fmtCount(n)}개씩 · ${step} 간격` : `피치원 지름 ${size} · ${fmtCount(n)}개 · ${step} 간격`)],
      ...lacks(rest),
    ];
  });
/** 572차: 줄 · 격자의 글. 「격자 3 × 4 · 30 × 25 mm 간격」의 두 수와 두 간격은 같은 차례다 */
export function arrayWords({ shape, rows, a, b, list }: ArrayRow, f: Fmt): string {
  const [{ n, cols }, least, many] = [list[0]!, list[list.length - 1]!.n, list.length];
  const [step, apart] = [f.len(a), f.len(b)];
  if (shape === 'grid') return `${many > 1 ? `격자 ${fmtCount(many)}곳 ·` : '격자'} ${fmtCount(rows)} × ${fmtCount(cols)} · ${f.lenNum(b)} × ${step} 간격`;
  if (shape !== 'row') return `${shape === 'rows' ? '나란한' : '엇갈린'} ${fmtCount(rows)}줄 · ${many > 1 ? `${fmtCount(many)}곳 · ${fmtCount(n)}개씩` : `모두 ${fmtCount(n)}개`} · ${step} 간격 · 줄 사이 ${apart}`;
  return many > 1 ? `${fmtCount(many)}줄 · ${least < n ? `${fmtCount(least)}~` : ''}${fmtCount(n)}개씩 · ${step} 간격` : `한 줄 · ${fmtCount(n)}개 · ${step} 간격`;
}
const spacings = (l: readonly ArrayRow[], f: Fmt): (Node | string)[][] => l.flatMap((q) => [[h('span', {}, arrayWords(q, f))], ...lacks(q)]);

function draw(d: StepDoc, host: PanelHost, fresh: boolean): HTMLElement | null {
  const st = states.get(d);
  if (!st) return null;
  const f = host.fmt;
  const kids: HTMLElement[] = [];
  const hint = (...x: (Node | string)[]): void => {
    kids.push(h('p', { class: 'hint' }, ...x));
  };
  const tools = h('div', { class: 'tree-tools' });
  const button = (text: string, act: () => void): void => {
    const b = h('button', { type: 'button', class: 'btn small' }, text);
    b.addEventListener('click', once(act));
    tools.append(b);
  };
  const clear = (): void => {
    if (busy === d) stop();
    clearTimeout(settle);
    states.delete(d);
    if (st.tags) host.drawMarks();
    // 여기서 고른 강조만 거둔다
    if (drawn?.el?.querySelector('.sel')) host.selectItems(null, '');
    refresh(d);
  };
  if (st.running) hint(h('span', {}, '구멍을 찾는 중…'), st.total ? ` ${fmtCount(st.done)} / ${fmtCount(st.total)}` : '');
  else if (st.error) kids.push(h('p', { class: 'hint', role: fresh && 'alert' }, h('span', {}, '구멍을 찾지 못했습니다:'), ' ', ...warningNodes(st.error, true)));
  else {
    const t = holeTable(d, st.results!, st.of, (id) => host.isVisible(id));
    const kinds = t.parts.reduce((n, p) => n + p.rows.length, 0);
    const say = t.total ? `구멍 ${fmtCount(t.total)}개 · 규격 ${fmtCount(kinds)}종` : '보이는 바디에서 구멍을 찾지 못했습니다.';
    kids.push(h('p', { class: 'hint' }, say));
    if (fresh) host.say?.(say);
    hint(...words(`보이는 바디 ${fmtCount(t.shown)}개에서 셌습니다.`, !!t.hidden && `숨긴 바디 ${fmtCount(t.hidden)}개는 세지 않았습니다.`));
    const row = (label: string, body: (Node | string)[], count: string, faces: Faces, below: (Node | string)[] | null): HTMLElement => {
      const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, title: '누르면 그 면들을 강조하고 맞춰 봅니다' }, ...body);
      markPair(b, d.items);
      b.addEventListener('click', () => host.showFaces(faces, label));
      const line = h('div', { class: `prop-row${below ? ' has-vol' : ''}` }, b, h('span', { class: 'chip dim-chip' }, count));
      return h('div', { role: 'listitem' }, line, below && h('div', { class: 'vol-line' }, ...below));
    };
    const all = t.parts.flatMap((p) => p.rows.map((r, i) => ({ p, r, i })));
    const list = h('div', { role: 'list' });
    const item = ({ p, r, i }: (typeof all)[number]): HTMLElement => {
      const x = r.hole;
      const el = row(
        rowLabel(p, r, f),
        [`${r.tag}. Ø${f.lenNum(x.d)} `, ...words(endWord(x)), ` ${x.approx ? '≈ ' : ''}${f.len(x.depth)}`],
        `×${fmtCount(r.per * p.pieces)}`,
        r.faces,
        [...[...details(x, f), ...circles(r.rounds, f), ...spacings(r.arrays, f)].flatMap((q) => [...q, ' · ']), h('span', {}, `부품당 ${fmtCount(r.per)}개`), ...(p.pieces > 1 ? [' · ', h('span', {}, `부품 ${fmtCount(p.pieces)}개`)] : [])],
      );
      if (!i) {
        const l = p.node ? nodeLabel(p.node).name : p.name;
        el.prepend(h('div', { class: 'prop-row' }, h('b', { class: 'k' }, !p.node || p.node.name || p.node.productId ? fileSpan(l) : h('span', {}, l))));
      }
      return el;
    };
    if (all.length) {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = !!st.tags;
      const note = h('p', { class: 'hint' }, '줄의 글자와 차례로 A1, A2처럼 붙입니다. 겹치거나 가려진 번호는 그리지 않으니 확대하거나 돌려 보십시오.');
      note.hidden = !cb.checked;
      cb.addEventListener('change', () => {
        st.tags = cb.checked;
        note.hidden = !cb.checked;
        st.spots = null;
        clearTimeout(settle);
        host.drawMarks();
      });
      kids.push(h('label', { class: 'check' }, cb, h('span', {}, '3D에 구멍 번호 표시')), note);
    }
    if (all.length) kids.push(...growList(d, shown, 200, all, list, item, (n) => `그 밖 ${fmtCount(all.length - n)}줄은 목록에 넣지 않았습니다.`));
    if (t.skips.length || t.unread) {
      hint('세지 않은 자리');
      const rest = h('div', { role: 'list' }, ...t.skips.map((x) => row(SKIPS[x.why], [h('span', {}, SKIPS[x.why])], `×${fmtCount(x.n)}`, x.faces, null)));
      if (t.skips.length) kids.push(rest);
      if (t.unread) hint(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개`);
    }
    if (t.total) {
      hint('깊이는 여는 면에서 지름이 온전한 벽 끝까지입니다 — 바닥 원뿔은 빼고, 모서리를 둥글린 평평한 바닥은 바닥까지 잽니다. 여는 면이 기울었으면 가장 긴 쪽입니다.');
      hint('이어진 단은 한 구멍으로, 다른 구멍이 가로질러 끊은 같은 축·지름의 벽도 한 구멍으로 셉니다. 빈 곳을 사이에 둔 벽은 따로 셉니다. 나사인지는 모양으로 알 수 없어 적지 않습니다.');
      button('구멍 표 CSV로 저장', () => void host.saveHoles((label) => holeRows(t, f, label)));
      button('구멍 자리 CSV로 저장', () => void host.saveHoles((label) => seatRows(holeTable(d, st.results!, st.of, (id) => host.isVisible(id), true), f, label), 'seats'));
    }
  }
  button(st.running ? '멈추기' : '결과 지우기', clear);
  const el = h('section', { class: 'prop-group' }, h('h2', {}, '구멍 표'), ...kids, tools);
  el.addEventListener('keydown', pairKeys);
  return el;
}

/** 제품 탭을 그릴 때(panel.ts): 나무 도구 줄에 「구멍 표」 단추를 더하고, 찾은 것이 있으면 묶음을 돌려준다 */
export function holesView(d: StepDoc, host: PanelHost, tools: HTMLElement): HTMLElement | null {
  if (busy && busy !== d) stop();
  drawn = null;
  if (!d.faces || !d.edges) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '보이는 부품에서 관통·막힌 구멍을 찾아 지름·깊이·개수를 표로 보입니다' }, '구멍 표');
  button.addEventListener('click', () => {
    run(d);
    refresh(d);
    // 묶음은 나무 아래라 부품이 많으면 화면 밖이다
    lead(drawn);
  });
  tools.append(button);
  const el = draw(d, host, false);
  drawn = { d, host, tools, button, el };
  return el;
}
