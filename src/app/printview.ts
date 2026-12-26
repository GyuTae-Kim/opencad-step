/**
 * 3D 프린트 표(605차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품을 평평한 면마다 바닥에 놓아 보며 닿는 넓이 · 받침 · 다리 · 높이 · 무게중심을 워커(print.worker.ts)로 재어 부품의 형상마다 한 줄로 보이고,
 * 넣은 한계보다 얇은 벽 · 좁은 틈 · 작은 구멍과 막힌 빈 속을 찾는다. 놓는 쪽을 누르면 그 자세로 돌려 3D에 보이고 그대로 STL로 저장한다. PDF · 엑셀 · CSV는 저장할 때 받는 조각(printpaper.ts)
 *
 * - 잰 값만 말한다. 뽑힌다거나 안 뽑힌다고 하지 않는다. 처음부터 들어 있는 각과 층의 두께는 앱이 정한 것이라고 적는다
 * - 3D에 보이는 것은 고른 자세로 돌린 사본이다(닿는 데 · 받침이 드는 데 · 다리의 색과 바닥의 판). 그동안 원래 바디는 보이지 않게 둔다. 부품을 숨기거나 다른 부품을 다시 보이면 함께 거둔다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { type Fmt, fieldNum } from './display';
import { meshById, spread, type StepDoc } from './doc';
import { h } from './dom';
import { findGroup, goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import { sidesOf } from './fittable';
import { fmtCount } from './format';
import { spotAt, wayAt, wayText } from './milltable';
import { mmOf } from './millview';
import { cover } from './moldpaint';
import { growList } from './panelview';
import type { Pose, PrintAnswer, PrintAsk } from './print';
import { printAsk } from './printask';
import { type Aim, footOf, layers, onPlate, type Plate, poseMatrix, type PrintRow, printRows, ranked, stands } from './printtable';
import { cameraBack, cameraLooking } from './viewhelp';
import type { Spot } from './wall';

type V3 = [number, number, number];
export interface PrintTable {
  rows: PrintRow[];
  shown: number;
  unread: number;
  /** 이 표를 잴 때 넣은 것(mm · 도) */
  asked: PrintAsk;
}
export interface PrintMore {
  aim: Aim;
  open: PrintRow | null;
  /** 3D에 보이는 자세 */
  pose: Pose | null;
  at: Map<PrintRow, number>;
  spot: Map<object, number>;
  /** 지금 그린 「이 자세로 STL 저장」의 줄과 놓는 쪽마다의 단추(부품을 고르면 제품 탭이 다시 그려져 갈린다) */
  bar: HTMLElement | null;
  ways: Map<Pose, HTMLElement>;
}
/** 고른 자세의 표시를 지금 그린 단추들에 */
const tell = ({ bar, ways, pose }: PrintMore): void => {
  if (bar) bar.hidden = !pose;
  for (const [p, b] of ways) if (p === pose) b.setAttribute('aria-current', 'true');
  else b.removeAttribute('aria-current');
};
/** 3D의 자세(doc.ts StepDoc.print) */
export interface PrintMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}

/** 넣은 것(mm · 도). 문서를 바꿔도 이 창에서 기억한다. 각 45°와 층 0.2 mm는 앱이 정한 처음 값이다 */
const asked: PrintAsk = { angle: 45, span: null, thin: null, gap: null, hole: null };
export const FIRST = { angle: 45, layer: 0.2 } as const;
const desk: { layer: number } & Plate = { layer: FIRST.layer, w: null, d: null, h: null, gap: 0 };
const shown = { rows: new WeakMap<StepDoc, number>(), lists: new WeakMap<object, number>() };
const [COPY, PLATE] = ['print-pose', 'print-plate'];
export const AIM: Record<Aim, string> = { hold: '받침이 적게', low: '낮게', fine: '층 계단이 작게' };

export const printTitle = (x: PrintRow): string => `3D 프린트 ${sideText(x.sides[0]!)}${x.sides[0]!.body ? `-${x.sides[0]!.body}` : ''}`;
/** 출력판과 층의 두께를 그 문서의 단위로 */
export const deskOf = (d: Pick<StepDoc, 'scene'>): typeof desk => {
  const mm = mmOf(d);
  const by = (v: number | null): number | null => (v === null ? null : v / mm);
  return { layer: desk.layer / mm, w: by(desk.w), d: by(desk.d), h: by(desk.h), gap: desk.gap / mm };
};
/** 부피의 글: 받침은 작아 cm³보다 mm³이 낫다 — 표시 단위의 세제곱 */
export const cubic = (v: number, f: Fmt): string => `${f.num(v * f.factor ** 3, v * f.factor ** 3 < 100 ? 1 : 0)}${f.unit ? ` ${f.unit}³` : ''}`;
/** 놓는 쪽의 글: 어느 쪽이 아래인지(지금 보는 자리의 장면 좌표) */
export const downText = (m: Mesh3d, p: Pose, f: Fmt): string => wayText(wayAt(m, p.d), (n, q) => f.num(n, q));
/** 놓는 쪽 하나의 글 조각. k는 층의 두께와 판(deskOf) */
export function poseBits(p: Pose, m: Mesh3d, k: ReturnType<typeof deskOf>, f: Fmt): string[] {
  const plate = onPlate(footOf(m, p), k);
  return [
    p.touch > 0 ? `닿는 넓이 ${f.area(p.touch)}` : '평평하게 닿는 면이 없음',
    p.over > 0 ? `받침이 드는 넓이 ${f.area(p.over)}` : '받침이 드는 면이 없음', ...(p.over > 0 ? [`받침의 부피 ${cubic(p.hold, f)}`] : []),
    ...(p.bridge > 0 ? [`다리 ${f.area(p.bridge)}(가장 긴 데 ${f.len(p.span)})`] : []),
    `높이 ${f.len(p.high)}`, `층의 수 ${fmtCount(layers(p.high, k.layer))}`, `층 계단 평균 ${f.num(p.stair * k.layer * f.factor, 3)}${f.unit ? ` ${f.unit}` : ''}`,
    ...(p.touch > 0 ? [p.stand > 0 ? `무게중심이 바닥 안(테두리까지 ${f.len(p.stand)})` : `무게중심이 바닥 밖(${f.len(0 - p.stand)})`] : []),
    ...(plate ? [plate.tall ? '판보다 높음' : plate.fits ? `한 판에 ${fmtCount(plate.many)}개` : '판에 들지 않음'] : []),
  ];
}
/** 찾은 것의 셈: 얇은 벽 · 좁은 틈 · 작은 구멍 · 빈 속 · 떨어진 덩어리 */
export const foundBits = ({ r }: Pick<PrintRow, 'r'>, a: PrintAsk): string[] => [
  ...(a.thin === null || !r.thin.length ? [] : [`얇은 벽 ${fmtCount(r.thin.length)}곳`]), ...(a.gap === null || !r.gap.length ? [] : [`좁은 틈 ${fmtCount(r.gap.length)}곳`]), ...(a.hole === null || !r.holes.length ? [] : [`작은 구멍 ${fmtCount(r.holes.length)}개`]),
  ...(r.voids.length ? [`막힌 빈 속 ${fmtCount(r.voids.length)}개`] : []), ...(r.lumps > 1 ? [`떨어진 덩어리 ${fmtCount(r.lumps)}개`] : []),
];

class Marks implements PrintMarks {
  /** 지금 3D에 놓은 자세와, 보이지 않게 둔 바디 */
  private on: { pose: Pose; id: string; high: Annotation3d | null } | null = null;
  constructor(private readonly d: StepDoc, private readonly host: Host, private readonly st: PrintMore) {}
  get tagged(): boolean {
    return !!this.st.pose;
  }
  /** 고른 자세의 사본을 놓거나 거둔다. 부품들만 보이기를 그만두면 원래 조립으로 돌아간다 */
  marks(v: Viewer3d): Annotation3d[] {
    const { st, d, host } = this;
    const id = st.open?.ids[st.at.get(st.open) ?? 0];
    const m = st.pose && id !== undefined && host.isolated && !spread(d) && d.vis.on(id) ? meshById(d.scene, id) : null;
    if (!m) {
      if (this.on) st.pose = null;
      this.drop();
      return [];
    }
    if (this.on?.pose !== st.pose || this.on.id !== id) {
      this.drop();
      this.put(v, m, st.pose!, id!);
    }
    v.setItemVisible?.(id!, false);
    return this.on!.high ? [this.on!.high] : [];
  }
  private put(v: Viewer3d, m: Mesh3d, p: Pose, id: string): void {
    const k = deskOf(this.d);
    const plate = onPlate(footOf(m, p), k);
    const [lo, hi] = boxOf(m, m.matrix);
    const seat: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
    const M = poseMatrix(m, p, plate?.fits ? plate.turn : 0);
    for (let c = 0; c < 3; c++) M[12 + c] = M[12 + c]! + seat[c]!;
    const empty = { tri: new Uint32Array(0), corner: new Float32Array(0), part: new Uint8Array(0) };
    const copy: Mesh3d = { ...cover(m, { kind: p.paint, ...empty }, COPY, 'print'), matrix: Float64Array.from(M) };
    v.setMesh?.(copy);
    const [a, b] = boxOf(m, M);
    const size = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    // 바닥의 판: 넣은 크기로, 넣지 않았으면 부품보다 조금 넓게
    const [w, l] = k.w !== null && k.d !== null ? [k.w / 2, k.d / 2] : [(b[0] - a[0]) / 2 + 0.1 * size, (b[1] - a[1]) / 2 + 0.1 * size];
    const z = 0 - 1e-3 * size;
    v.setMesh?.({ id: PLATE, positions: Float32Array.from([-w, -l, z, w, -l, z, w, l, z, -w, l, z]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), color: [0.55, 0.6, 0.66, 1], doubleSided: true, triangleEdges: false, fit: false, origin: seat });
    v.setItemLooks?.([[COPY, { opacity: 1, pickable: false }], [PLATE, { opacity: 0.35, pickable: false }]]);
    const foot: V3 = [b[0] + 0.04 * size, b[1] + 0.04 * size, a[2]];
    this.on = { pose: p, id, high: { kind: 'distance', a: foot, b: [foot[0], foot[1], b[2]], label: this.host.fmt.len(p.high) } };
    const box = { min: a.map((c, i) => c - (i < 2 ? 0.06 : 0.02) * size) as V3, max: b.map((c) => c + 0.06 * size) as V3 };
    const cam = v.getCamera();
    // 아래의 받침이 드는 면도 보이게 조금 밑에서 본다: 옆으로 누운 눈높이만 낮춘다
    const eye = cameraBack(cam);
    const flat = Math.hypot(eye[0], eye[1]) || 1;
    const side: V3 = Math.hypot(eye[0], eye[1]) < 0.05 ? [0.6, -0.75, -0.25] : [(eye[0] / flat) * 0.97, (eye[1] / flat) * 0.97, p.over + p.bridge > 0 ? -0.24 : 0.35];
    void v.flyTo(cameraLooking(cam, side, box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
  drop(): void {
    const v = this.host.viewer;
    if (!this.on) return;
    v?.removeMesh?.(COPY);
    v?.removeMesh?.(PLATE);
    v?.setItemVisible?.(this.on.id, this.d.vis.on(this.on.id));
    this.on = null;
  }
}
/** 행렬 M으로 놓은 그물을 둘러싼 상자 */
function boxOf(m: Mesh3d, M: ArrayLike<number> | undefined): [V3, V3] {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < m.positions.length; i += 3) spotAt({ ...(M ? { matrix: M } : {}), ...(m.origin ? { origin: m.origin } : {}) }, [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]).forEach((v, k) => {
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  });
  return [lo, hi];
}

export const printView = findGroup<PrintTable, PrintMore, PrintAnswer[]>({
  title: '3D 프린트 표',
  alone: true,
  about: '보이는 부품을 어느 쪽으로 놓고 뽑을지: 놓는 쪽마다의 받침과 높이, 얇은 벽과 좁은 틈, 막힌 빈 속을 표로 보이고 고른 자세로 STL을 저장합니다',
  finding: '놓는 쪽을 재는 중…',
  failed: '놓는 쪽을 재지 못했습니다:',
  missing: '3D 프린트 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 3D 프린트 표를 보입니다.',
  worker: 'opencad-step-prints',
  spawn: (name) => new Worker(new URL('../worker/print.worker.ts', import.meta.url), { type: 'module', name }),
  answer: 'prints',
  ask: (d, visible) => {
    const mm = mmOf(d);
    const by = (v: number | null): number | null => (v === null ? null : v / mm);
    return printAsk(d, visible, mm, { angle: asked.angle, span: by(asked.span), thin: by(asked.thin), gap: by(asked.gap), hole: by(asked.hole) });
  },
  table: (d, result, { ids, skipped, seatOf }, parts) => {
    const { rows, mesh } = printRows(result, ids, seatOf!, sidesOf(parts), (id) => meshById(d.scene, id)?.name ?? id);
    return { rows, shown: ids.length + skipped, unread: skipped + mesh, asked: { ...asked } };
  },
  more: (was) => ({ aim: was?.aim ?? 'hold', open: null, pose: null, at: new Map(), spot: new Map(), bar: null, ways: new Map() }),
  reset: (d) => shown.rows.delete(d),
  gone: (d, host) => {
    if (!d.print) return;
    (d.print as Marks).drop();
    d.print = undefined;
    host?.drawMarks();
  },
  body: (d, host, { more }, t, fresh, open, again) => {
    const f = host.fmt;
    if (!d.print) {
      if (t.rows.length === 1) more.open = t.rows[0]!;
      d.print = new Marks(d, host, more);
    }
    const say = t.rows.length ? `놓는 쪽을 잰 부품 ${fmtCount(t.rows.length)}종` : '놓는 쪽을 잴 부품이 없습니다.';
    const kids: HTMLElement[] = [hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`)];
    if (fresh) host.say?.(say);
    const tools: [string, () => void][] = [];
    const stl = (more.bar = h('div', { class: 'tree-tools' }));
    more.ways = new Map();
    if (t.rows.length) kids.push(...body(d, host, more, t, again));
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아닌 바디 ${fmtCount(t.unread)}개는 보지 못했습니다. 닫히지 않은 겉은 안과 밖을 가를 수 없어 그대로 뽑기 어렵습니다.`));
    if (t.rows.length) {
      kids.push(
        hintLine('받침의 부피는 받침이 드는 면에서 곧장 아래로 부품이나 바닥을 만나는 데까지를 꽉 채운 것입니다. 받침을 성기게 채우는 몫과 층마다의 재료, 늘어지거나 휘는 것은 보지 않습니다.'),
        hintLine('다리는 받치는 두 벽 사이의 평평한 천장입니다. 한 판에 놓는 수는 부품의 가로와 세로로 줄지어 놓은 어림입니다. 앱은 잰 값만 말하고 뽑히는지는 말하지 않습니다.'),
      );
      const save = (what: 'csv' | 'xlsx' | 'pdf' | 'stl') => (): void => {
        const retry = host.fail?.('3D 프린트 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./printpaper')
          .catch(retry)
          .then(async (m) => {
            if (m && open()) await host.saveDxf?.(await m.printFile(what, d, t, more, f, host.viewer));
          });
      };
      const b = h('button', { type: 'button', class: 'btn small', title: '3D에 보이는 자세 그대로, 바닥이 Z = 0이고 가운데가 원점인 STL로 저장합니다' }, '이 자세로 STL 저장');
      b.addEventListener('click', save('stl'));
      const back = h('button', { type: 'button', class: 'btn small' }, '원래 자리로 보기');
      back.addEventListener('click', () => {
        const at = more.pose && more.ways.get(more.pose);
        more.pose = null;
        host.drawMarks();
        at?.focus({ preventScroll: true });
        tell(more);
      });
      stl.append(b, back);
      kids.splice(kids.length - 2, 0, stl);
      tell(more);
      tools.push(['3D 프린트 표 PDF로 저장', save('pdf')], ['3D 프린트 표 엑셀로 저장', save('xlsx')], ['3D 프린트 표 CSV로 저장', save('csv')]);
    }
    return { kids, tools };
  },
});

function body(d: StepDoc, host: Host, st: PrintMore, t: PrintTable, again: () => void): HTMLElement[] {
  const f = host.fmt;
  const mm = mmOf(d);
  const span = (s: string): HTMLElement => h('span', {}, s);
  const unit = f.unit ? ` (${f.unit})` : '';
  const list = h('div', { role: 'list', 'aria-label': '뽑을 부품' });
  const more = h('div', {});
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const join = (l: HTMLElement[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));
  const seatOf = (x: PrintRow): { id: string; m: Mesh3d } => {
    const id = x.ids[st.at.get(x) ?? 0]!;
    return { id, m: meshById(d.scene, id)! };
  };
  /** 부품만 보이고 고른 자세를 놓는다(null이면 원래 자리) */
  const look = (x: PrintRow, faces: readonly number[], label: string, pose: Pose | null): void => {
    st.open = x;
    st.pose = null;
    host.showFaces(new Map([[seatOf(x).id, faces]]), label);
    if (host.isolated) host.unisolate?.();
    host.isolateSelection?.('hide');
    st.pose = pose;
    host.drawMarks();
    tell(st);
  };
  const place = (x: PrintRow, key: object, label: string, nodes: (Node | string)[], under: HTMLElement[], faces: readonly number[], at: V3, half: number, dir: V3): HTMLElement =>
    placeRow(d, {
      at: st.spot, key, many: 1, label, off: false, title: '누르면 그 자리로 갑니다.', nodes, under,
      go: () => {
        const { id, m } = seatOf(x);
        st.pose = null;
        tell(st);
        goTo(d, host, new Map([[id, faces]]), label, { at: spotAt(m, at), dir: wayAt(m, dir), half });
        host.drawMarks();
      },
    });
  const spots = (x: PrintRow, all: readonly Spot[], title: '얇은 벽' | '좁은 틈'): HTMLElement[] => {
    const text = (s: Spot): string => (title === '얇은 벽' ? `두께 ${f.lenNum(s.d)}` : `폭 ${f.lenNum(s.d)}`);
    return all.length
      ? [h('h4', { class: 'mill-kind' }, span(title), ` ${fmtCount(all.length)}`), ...growList(all, shown.lists, 20, all, h('div', { role: 'list', 'aria-label': title }), (s) => place(x, s, `${title} ${f.lenNum(s.d)} · ${sideText(x.sides[0]!)} · ${all.indexOf(s) + 1}`, [span(text(s))], [...(s.sharp ? [span('두 면이 만나는 날이라 끝에서 0입니다')] : []), ...(s.area ? [span(`넓이 ${f.area(s.area)}`)] : [])], s.faces ?? [s.f, s.g], s.p.map((v, k) => (v + s.q[k]!) / 2) as V3, Math.max(4 * s.d, 8 / mm), s.look), (n) => `그 밖 ${fmtCount(all.length - n)}줄은 목록에 넣지 않았습니다.`)]
      : [];
  };
  const detail = (x: PrintRow): HTMLElement => {
    const { m } = seatOf(x);
    const k = deskOf(d);
    const poses = ranked(x.r.poses, st.aim);
    const ways = h('div', { role: 'list', 'aria-label': '놓는 쪽' });
    const grown = growList(x, shown.lists, 12, poses, ways, (p) => {
      const b = h('button', { type: 'button', class: 'link-btn print-pose', title: '누르면 이 자세로 돌려 3D에 보입니다' }, h('b', { class: 'num' }, String(poses.indexOf(p) + 1)), ' ', span(`${downText(m, p, f)}쪽을 아래로`), ...(p.now ? [' ', span('(파일의 자세)')] : []));
      st.ways.set(p, b);
      b.addEventListener('click', () => {
        const held = document.activeElement === b;
        look(x, p.faces, `${printTitle(x)} · ${downText(m, p, f)}`, p);
        // 부품만 보이면 패널이 다시 그려진다: 초점을 새로 그린 같은 단추로
        if (held && !b.isConnected) st.ways.get(p)?.focus({ preventScroll: true });
      });
      return h('div', { role: 'listitem', class: `print-way${stands(p) ? '' : ' fit-off'}` }, b, h('div', { class: 'vol-line' }, ...join(poseBits(p, m, k, f).map(span))));
    }, (n) => `그 밖 ${fmtCount(poses.length - n)}줄은 목록에 넣지 않았습니다.`);
    const { r } = x;
    return h(
      'div', { class: 'mill-more' }, ...(poses.some((p) => p.touch > 0) ? [] : [hintLine('평평하게 바닥에 놓을 면이 없습니다.')]), ...grown,
      h('div', { class: 'print-key' }, h('p', { class: 'mold-key down' }, span('바닥에 닿는 데')), h('p', { class: 'mold-key hook' }, span('받침이 드는 데')), h('p', { class: 'mold-key lack' }, span('다리'))),
      ...spots(x, r.thin, '얇은 벽'), ...spots(x, r.gap, '좁은 틈'),
      ...(r.holes.length ? [h('h4', { class: 'mill-kind' }, span('작은 구멍'), ` ${fmtCount(r.holes.length)}`), ...growList(r.holes, shown.lists, 20, r.holes, h('div', { role: 'list', 'aria-label': '작은 구멍' }), (q) => place(x, q, `작은 구멍 Ø${f.lenNum(q.d)} · ${sideText(x.sides[0]!)} · ${r.holes.indexOf(q) + 1}`, [span(`Ø${f.lenNum(q.d)}`)], [span(`깊이 ${f.len(q.deep)}`)], q.faces, q.at, Math.max(4 * q.d, 8 / mm), [0, 0, 1]), (n) => `그 밖 ${fmtCount(r.holes.length - n)}줄은 목록에 넣지 않았습니다.`)] : []),
      ...(r.voids.length ? [h('h4', { class: 'mill-kind' }, span('막힌 빈 속'), ` ${fmtCount(r.voids.length)}`), hintLine('밖으로 난 구멍이 없어 속의 가루나 물, 받침이 나오지 못합니다.'), h('div', { role: 'list', 'aria-label': '막힌 빈 속' }, ...r.voids.map((v, i) => place(x, v, `막힌 빈 속 ${i + 1} · ${sideText(x.sides[0]!)}`, [span(`부피 ${cubic(v.volume, f)}`)], [], v.faces, v.at, Math.max(1.5 * Math.cbrt(v.volume), 8 / mm), [0, 0, 1])))] : []),
    );
  };
  const row = (x: PrintRow): HTMLElement => {
    const { m } = seatOf(x);
    const k = deskOf(d);
    const [best] = ranked(x.r.poses, st.aim);
    const found = foundBits(x, t.asked);
    const el = placeRow(d, {
      at: st.at, key: x, many: x.ids.length, label: printTitle(x), off: false, title: '누르면 그 부품만 보이고 놓는 쪽들을 폅니다.',
      nodes: x.sides.flatMap((q, i) => [...(i ? [' · '] : []), ...sideNodes(q)]),
      under: [...(best ? [h('b', {}, `${downText(m, best, f)}쪽을 아래로`), ...poseBits(best, m, k, f).filter((s) => /^(받침|높이|층의 수|한 판|판)/.test(s)).map(span)] : []), ...found.map((s) => h('b', {}, s))],
      go: () => {
        look(x, [], printTitle(x), null);
        if (list.isConnected) fill();
      },
    });
    el.classList.add('weld-line');
    if (st.open === x) el.append(detail(x));
    return el;
  };
  function fill(): void {
    const held = list.contains(document.activeElement) ? [...list.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
    list.replaceChildren();
    st.ways = new Map();
    more.replaceChildren(...growList(d, shown.rows, 100, t.rows, list, row, (n) => `그 밖 ${fmtCount(t.rows.length - n)}줄은 목록에 넣지 않았습니다.`));
    tell(st);
    if (held >= 0) [...list.querySelectorAll<HTMLElement>('button')][held]?.focus({ preventScroll: true });
  }
  /** 비우면 보지 않는 한계: 바꾸면 다시 잰다 */
  const limit = (label: string, key: 'thin' | 'gap' | 'hole' | 'span'): HTMLElement =>
    limitField(label, unit, asked[key] === null ? '' : fieldNum((asked[key]! / mm) * f.factor, 6), wrong, (n) => {
      if (n !== null && !(n > 0)) return '한계는 0보다 큰 수입니다. 비우면 가리지 않습니다.';
      asked[key] = n === null ? null : (n / f.factor) * mm;
      again();
      return null;
    });
  const size = (label: string, key: 'w' | 'd' | 'h' | 'gap' | 'layer'): HTMLElement => {
    const v = desk[key];
    return limitField(label, unit, v === null ? '' : fieldNum((v / mm) * f.factor, 6), wrong, (n) => {
      if (key === 'layer' ? !(n! > 0) : n !== null && !(key === 'gap' ? n >= 0 : n > 0)) return key === 'layer' ? '층의 두께는 0보다 큰 수입니다.' : '판의 크기는 0보다 큰 수입니다. 비우면 판에 드는지 보지 않습니다.';
      if (key === 'layer' || key === 'gap') desk[key] = ((n ?? 0) / f.factor) * mm;
      else desk[key] = n === null ? null : (n / f.factor) * mm;
      fill();
      return null;
    });
  };
  fill();
  const aim = h('select', { class: 'dlg-select' }, ...(Object.keys(AIM) as Aim[]).map((k) => h('option', { value: k }, AIM[k]))) as HTMLSelectElement;
  aim.value = st.aim;
  aim.addEventListener('change', () => {
    st.aim = aim.value as Aim;
    fill();
  });
  const angle = limitField('받침 없이 되는 각', ' (°)', fieldNum(asked.angle, 6), wrong, (n) => {
    if (n === null || !(n >= 0 && n <= 90)) return '각은 0°에서 90°까지입니다.';
    asked.angle = n;
    again();
    return null;
  });
  return [
    h('div', { class: 'fit-limits weld-four', role: 'group', 'aria-label': '뽑는 조건' }, angle, size('층의 두께', 'layer'), limit('건널 수 있는 다리', 'span'), limit('가장 얇은 벽', 'thin'), limit('가장 좁은 틈', 'gap'), limit('가장 작은 구멍', 'hole')),
    h('div', { class: 'fit-limits weld-four', role: 'group', 'aria-label': '출력판' }, size('판의 가로', 'w'), size('판의 세로', 'd'), size('판의 높이', 'h'), size('부품 사이', 'gap')),
    wrong,
    hintLine('각은 바닥과 이루는 각입니다: 이보다 누운 아랫면에 받침이 드는 것으로 봅니다. 처음에 든 45°와 층 0.2 mm는 앱이 정한 값이니 쓰는 프린터와 재료의 것으로 고치십시오. 나머지는 넣은 것만 봅니다.'),
    h('label', { class: 'fit-field print-aim' }, span('앞세울 것'), aim),
    more,
  ];
}
