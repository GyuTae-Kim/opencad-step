/**
 * 구멍 표(557차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 「구멍 표」 묶음과 CSV 줄. 찾기(holes.ts)는 검사 워커가 서로 다른 형상마다 한 번 하고,
 * 여기서는 제품 나무의 자리마다 그 결과를 세어 부품별로 같은 규격을 한 줄로 묶는다.
 *
 * 세는 것은 지금 보이는 바디다(「이것만 보기」도 보이기다) — 숨기거나 보이면 패널이 다시 그릴 때 저절로 맞는다. 숨긴 수와 세지 않은 자리를 표가 말한다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { h, once } from './dom';
import type { Fmt } from './display';
import type { EdgeIndex, FaceIndex, ProductNode, StepDoc } from './doc';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { Hole, HoleRequest, HoleResponse, HoleResult, HoleShape, HoleSkip } from './holes';
import { markPair, type PanelHost } from './panel';
import { growList, pairKeys } from './panelview';
import { errorText, failReason } from './protocol';
import { nodeLabel } from './tree';
import { warningNodes } from './warnparts';

/** 그물 하나 → 구멍 찾기 입력. 닫힌 입체가 아니거나 면 · 모서리 표가 없으면 null */
export function holeShape(m: Mesh3d, faces: FaceIndex | null, edges: EdgeIndex | null): HoleShape | null {
  const f = faces?.tables[faces.tableOf.get(m.id) ?? -1];
  const e = edges?.tables[edges.tableOf.get(m.id) ?? -1];
  if (!m.closed || !f || !e || !m.edges) return null;
  return {
    positions: m.positions,
    ...(m.indices ? { indices: m.indices } : {}),
    triStart: f.triStart,
    kinds: f.kinds,
    ...(f.like ? { like: f.like } : {}),
    params: f.params,
    faceNames: faces!.kinds,
    edges: m.edges,
    segStart: e.segStart,
    edgeKinds: e.kinds,
    edgeParams: e.params,
    edgeNames: edges!.kinds,
  };
}

/** 고른 면 번호들 → 그물마다 삼각형 범위(강조할 자리) */
export function faceRanges(d: Pick<StepDoc, 'faces'>, faces: ReadonlyMap<string, readonly number[]>): Map<string, { start: number; count: number }[]> {
  const out = new Map<string, { start: number; count: number }[]>();
  for (const [id, list] of faces) {
    const { triStart } = d.faces!.tables[d.faces!.tableOf.get(id)!]!;
    out.set(id, list.map((f) => ({ start: triStart[f]!, count: triStart[f + 1]! - triStart[f]! })));
  }
  return out;
}

/** 그물 → 면 번호들(고르면 칠할 것) */
type Faces = Map<string, number[]>;
export interface HoleRow {
  no: number;
  hole: Hole;
  /** 부품 하나에 든 수 */
  per: number;
  faces: Faces;
}
export interface HolePart {
  node: ProductNode | null;
  /** 제품에 이어지지 않은 그물이면 그 이름 */
  name: string;
  /** 놓인 부품 수 */
  pieces: number;
  rows: HoleRow[];
}
export interface HoleTable {
  parts: HolePart[];
  /** 구멍 수(모든 자리) */
  total: number;
  /** 보이는 · 숨긴 바디 수 */
  shown: number;
  hidden: number;
  /** 닫힌 입체가 아니거나 삼각형뿐이라 읽지 못한 보이는 바디 수 */
  unread: number;
  skips: { why: HoleSkip; n: number; faces: Faces }[];
}

/** 치수가 같다고 볼 차: 파일 반올림(화면은 소수 셋째 자리) */
const near = (a = 0, b = 0): boolean => Math.abs(a - b) <= 1e-5 * Math.max(Math.abs(a), Math.abs(b));
const alike = (a: Hole, b: Hole): boolean =>
  a.through === b.through &&
  a.meets === b.meets &&
  a.bottom === b.bottom &&
  a.steps.length === b.steps.length &&
  near(a.d, b.d) &&
  near(a.depth, b.depth) &&
  near(a.angle, b.angle) &&
  // 양쪽에 단이 있는 관통 구멍은 찾은 쪽에 따라 차례가 거꾸로일 수 있다
  [a.steps, [...a.steps].reverse()].some((s) => s.every((x, i) => x.kind === b.steps[i]!.kind && x.n === b.steps[i]!.n && near(x.d, b.steps[i]!.d) && near(x.depth, b.steps[i]!.depth) && near(x.angle, b.steps[i]!.angle)));

/** 자리 행렬의 배율(세 축이 같고 서로 수직이 아니면 0) */
function scaleOf(m: ArrayLike<number> | undefined): number {
  if (!m) return 1;
  const c = [0, 4, 8].map((i) => [m[i]!, m[i + 1]!, m[i + 2]!]) as [number, number, number][];
  const s = c.map((v) => Math.hypot(...v));
  const skew = [[0, 1], [1, 2], [2, 0]].some(([i, j]) => Math.abs(c[i!]!.reduce((n, v, k) => n + v * c[j!]![k]!, 0)) > 1e-5 * s[0]! ** 2);
  return skew || s.some((v) => Math.abs(v - s[0]!) > 1e-5 * s[0]!) ? 0 : s[0]!;
}
const scaled = (x: Hole, s: number): Hole => ({ ...x, d: x.d * s, depth: x.depth * s, steps: x.steps.map((p) => ({ ...p, d: p.d * s, ...(p.depth === undefined ? {} : { depth: p.depth * s }) })) });

/** 찾은 구멍들을 보이는 자리마다 세어 표로. of: 그물 → 결과 번호 */
export function holeTable(d: Pick<StepDoc, 'products' | 'scene'>, results: readonly HoleResult[], of: ReadonlyMap<string, number>, visible: (id: string) => boolean): HoleTable {
  const t: HoleTable = { parts: [], total: 0, shown: 0, hidden: 0, unread: 0, skips: [] };
  const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const parts = new Map<string, { part: HolePart; at: { hole: Hole; faces: Faces; n: number }[] }>();
  const add = (to: Faces, id: string, faces: readonly number[]): void => {
    const had = to.get(id);
    if (had) for (const f of faces) had.push(f);
    else to.set(id, [...faces]);
  };
  const seat = (node: ProductNode | null, name: string, ids: readonly string[]): void => {
    const on: { id: string; k: number; s: number }[] = [];
    for (const id of ids) {
      const m = mesh.get(id);
      if (!m) continue;
      if (!visible(id)) {
        t.hidden++;
        continue;
      }
      t.shown++;
      const s = scaleOf(m.matrix);
      const k = of.get(id);
      if (k === undefined || !s || results[k]!.unread) t.unread++;
      else on.push({ id, k, s });
    }
    if (!on.length) return;
    for (const { id, k } of on) {
      for (const x of results[k]!.skips) {
        let y = t.skips.find((q) => q.why === x.why);
        if (!y) t.skips.push((y = { why: x.why, n: 0, faces: new Map() }));
        y.n++;
        add(y.faces, id, x.faces);
      }
    }
    // 같은 부품: 같은 제품 정의(없으면 이름 · 번호)에 보이는 바디까지 같은 자리
    const key = JSON.stringify([node?.def ?? [node?.name ?? name, node?.productId], on.map((x) => [x.k, x.s.toPrecision(7)])]);
    let p = parts.get(key);
    const first = !p;
    if (!p) parts.set(key, (p = { part: { node, name, pieces: 0, rows: [] }, at: [] }));
    p.part.pieces++;
    for (const { id, k, s } of on) {
      for (const raw of results[k]!.holes) {
        const hole = scaled(raw, s);
        let row = p.at.find((x) => alike(x.hole, hole));
        if (!row) p.at.push((row = { hole, faces: new Map(), n: 0 }));
        if (first) row.n++;
        row.hole.approx ||= hole.approx;
        add(row.faces, id, hole.faces);
        t.total++;
      }
    }
  };
  const left = new Set(mesh.keys());
  const walk = (list: readonly ProductNode[]): void => {
    for (const n of list) {
      if (n.meshIds.length) seat(n, n.name, n.meshIds);
      for (const id of n.meshIds) left.delete(id);
      walk(n.children);
    }
  };
  walk(d.products);
  for (const id of left) seat(null, mesh.get(id)!.name ?? id, [id]);
  let no = 0;
  for (const { part, at } of parts.values()) {
    if (!at.length) continue;
    at.sort((a, b) => a.hole.d - b.hole.d || Number(b.hole.through) - Number(a.hole.through) || a.hole.depth - b.hole.depth);
    part.rows = at.map((x) => ({ no: ++no, hole: x.hole, per: x.n, faces: x.faces }));
    t.parts.push(part);
  }
  return t;
}

const BOTTOM: Record<NonNullable<Hole['bottom']>, string> = { flat: '평평한 바닥', cone: '원뿔 바닥', ball: '둥근 바닥', other: '다른 꼴 바닥' };
const endWord = (x: Hole): string => (x.meets ? '다른 구멍과 만남' : x.through ? '관통' : '막힘');
/** 세지 않은 자리의 까닭 */
const SKIPS: Record<HoleSkip, string> = {
  side: '옆이 열린 원기둥 벽',
  end: '열렸는지 막혔는지 가리지 못한 원기둥 벽',
  void: '두 끝이 막힌 안쪽 빈 곳',
  ring: '가운데가 남은 고리 홈',
  cone: '원기둥 없이 원뿔뿐인 자리',
  free: '식을 모르는 곡면 벽',
};

/** 구멍 표 CSV 줄(머리 줄 포함 — 화면 표와 같은 줄 · 번호). label은 화면 언어로 옮기는 함수 */
export function holeRows(t: HoleTable, f: Pick<Fmt, 'factor' | 'unit'>, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${label(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const rows: (string | number)[][] = [
    [label('순번'), label('이름'), label('제품 번호'), label('종류'), u('지름'), u('깊이'), u('카운터보어 지름'), u('카운터보어 깊이'), u('접시 자리 지름'), `${label('접시 자리 각')} (°)`, u('안쪽 홈 지름'), u('안쪽 홈 너비'), u('키 홈 폭'), label('바닥 모양'), `${label('바닥 각')} (°)`, label('부품당 개수'), label('부품 수'), label('전체 개수'), label('비고')],
  ];
  for (const p of t.parts) {
    const name = p.node ? nodeLabel(p.node).name : p.name;
    for (const { no, hole: x, per } of p.rows) {
      // 화면 꺾은선에서 읽은 값은 float32 끝자리를 뺀다
      const n = (v: number): number => Number((v * f.factor).toPrecision(x.approx ? 6 : 12));
      const deg = (v: number): number => Number(v.toPrecision(8));
      const of = (kind: string, get: (s: Hole['steps'][number]) => number | undefined): string | number => {
        const all = x.steps.flatMap((s) => (s.kind === kind ? Array<string | number>(s.n ?? 1).fill(get(s) ?? '') : []));
        return all.length > 1 ? all.join('; ') : (all[0] ?? '');
      };
      rows.push([
        no,
        !p.node || p.node.name || p.node.productId ? name : label(name),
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
        x.bottom ? label(BOTTOM[x.bottom]) : '',
        x.angle === undefined ? '' : deg(x.angle),
        per,
        p.pieces,
        per * p.pieces,
        x.approx ? label('근삿값') : '',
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
function details(x: Hole, f: Fmt): (Node | string)[][] {
  const out = x.steps.map((s): (Node | string)[] => {
    if (s.kind === 'bore') return [...words('카운터보어'), ` Ø${f.lenNum(s.d)} `, ...words('깊이'), ` ${f.lenNum(s.depth)}`, ...(s.angle ? [` (${f.deg(s.angle)})`] : [])];
    if (s.kind === 'sink') return [...words('접시 자리·모따기'), ` Ø${f.lenNum(s.d)} × ${f.deg(s.angle)}`];
    if (s.kind === 'key') return [...words('키 홈 폭'), ` ${f.lenNum(s.d)}`, ...(s.n! > 1 ? [` ×${fmtCount(s.n!)}`] : [])];
    return [...words('안쪽 홈'), ` Ø${f.lenNum(s.d)} × ${f.lenNum(s.depth)}`];
  });
  if (x.bottom) out.push([...words(BOTTOM[x.bottom]), ...(x.angle ? [` ${f.deg(x.angle)}`] : [])]);
  return out;
}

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
    states.delete(d);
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
      const size = `Ø${f.lenNum(x.d)}`;
      const el = row(
        `구멍 ${r.no} · ${size} ×${fmtCount(r.per * p.pieces)}`,
        [`${r.no}. ${size} `, ...words(endWord(x)), ` ${x.approx ? '≈ ' : ''}${f.len(x.depth)}`],
        `×${fmtCount(r.per * p.pieces)}`,
        r.faces,
        [...details(x, f).flatMap((q) => [...q, ' · ']), h('span', {}, `부품당 ${fmtCount(r.per)}개`), ...(p.pieces > 1 ? [' · ', h('span', {}, `부품 ${fmtCount(p.pieces)}개`)] : [])],
      );
      if (!i) {
        const l = p.node ? nodeLabel(p.node).name : p.name;
        el.prepend(h('div', { class: 'prop-row' }, h('b', { class: 'k' }, !p.node || p.node.name || p.node.productId ? fileSpan(l) : h('span', {}, l))));
      }
      return el;
    };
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
