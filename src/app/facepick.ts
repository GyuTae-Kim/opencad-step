/**
 * B-rep 면 · 모서리 고르기의 뷰어 조각(558차 — 첫 화면의 앱 입구에서 옮김: 면 · 모서리는 뷰어가 있어야 고른다).
 * 누른 삼각형 · 선분 → 면 · 모서리, 측정 기록 줄, 면 고르기 띠의 단추(정면 · 자르기 · 윤곽 DXF · 여러 개), 여러 면 고르기, 고른 것의 글(띠 · 상태 막대 · 3D 측정 글).
 * 여러 면은 문서의 faceSel에 고른 차례로 담고 d.face · d.pick은 그 마지막 면이다(정면 보기 · 자르기 · 나무 · 속성은 전처럼 하나를 본다)
 */
import type { Pick3d } from 'opencad-viewer3d';
import type { StepApp } from './app';
import type { CurveSnap } from './snap';
import type { Fmt } from './display';
import { sceneNow, type StepDoc } from './doc';
import type { FaceRef, MeasureRecord } from './export';
import { h, icon } from './dom';
import { edgeAt, edgeDetails, isFullCircle, type EdgePick } from './edges';
import { entityId, entityOf } from './entityid';
import { kindCounts, pairFact } from './facefacts';
import { faceAt, faceDetails, faceKindLabel, type FacePick } from './faces';
import { fmtCount } from './format';
import { edgeSummary, edgeTitle, faceHint, faceSummary } from './measure';

/** 1 mm가 장면 단위로 얼마인지 */
const MM = { mm: 1, inch: 1 / 25.4, m: 1e-3, unknown: 1 } as const;
export type FaceSelection = StepDoc['faceSel'];

/** 누른 삼각형의 B-rep 면(면 표가 없거나 못 찾으면 null) */
export function findFace(d: StepDoc, p: Pick3d): FacePick | null {
  const fx = d.faces;
  const ti = fx?.tableOf.get(p.id);
  if (!fx || ti === undefined) return null;
  const mesh = sceneNow(d).meshes.find((m) => m.id === p.id);
  const table = fx.tables[ti];
  if (!mesh || !table) return null;
  const f = faceAt(table, p.raw ?? p.index);
  const fp = f < 0 ? null : faceDetails(mesh, table, f, fx.kinds);
  return fp && Object.assign(fp, entityOf(fx.joined, fp.stepId));
}

/** 누른 윤곽선 선분의 B-rep 모서리(모서리 표가 없거나 못 찾으면 null) */
export function findEdge(d: StepDoc, p: Pick3d, curves: CurveSnap | null): EdgePick | null {
  const ex = d.edges;
  const ti = ex?.tableOf.get(p.id);
  if (!ex || ti === undefined) return null;
  const mesh = sceneNow(d).meshes.find((m) => m.id === p.id);
  const table = ex.tables[ti];
  if (!mesh || !table) return null;
  const e = edgeAt(table, p.raw ?? p.index);
  const ep = e < 0 ? null : edgeDetails(mesh, table, e, ex.kinds);
  // 곡선 계산 조각을 받았으면 가운데 점은 곡선 위(곡선 길이 가운데 — 개체 측정의 가운데 점 붙잡기도)
  if (ep && ep.kind !== 'line') ep.mid = curves?.mid(mesh, table, e) ?? ep.mid;
  return ep && Object.assign(ep, entityOf(ex.joined, ep.stepId));
}

/** 고른 면 · 모서리를 측정 기록에 */
export function logPick(d: StepDoc): void {
  // 524차: 원환 작은 반지름 · 원뿔 반각도(측정 기록 CSV의 값 칸이 측정 띠의 주요 치수와 같게 — export.ts measureRows)
  if (d.face) {
    const { kind, radius, minorRadius, halfAngleDeg, endRadii, area, perimeter, exact } = d.face;
    d.measureLog.push({ type: 'face', kind, ...entityId(d.face), ...(radius !== undefined ? { radius } : {}), ...(minorRadius !== undefined ? { minorRadius } : {}), ...(halfAngleDeg !== undefined ? { halfAngleDeg } : {}), ...(endRadii ? { endRadii } : {}), area, perimeter, exact });
  }
  // 525차: 타원 짧은 반지름 · 원호(한 바퀴가 아닌 원)의 호 각도(측정 기록 CSV 모서리 줄의 종류 칸이 측정 띠 measure.ts edgeSummary와 같게)
  if (d.edge) {
    const { kind, length, radius, minorRadius, sweepDeg } = d.edge;
    const arc = sweepDeg !== undefined && !isFullCircle(d.edge);
    d.measureLog.push({ type: 'edge', kind, ...entityId(d.edge), length, ...(radius !== undefined ? { radius } : {}), ...(minorRadius !== undefined ? { minorRadius } : {}), ...(arc ? { sweepDeg } : {}) });
  }
}

/** 559차: 고른 두 면 사이 값(두께 등)을 측정 기록에. 같은 두 면의 줄이 있으면 더 적지 않는다(셋째 면을 더했다 뺀 때) */
function logPair(d: StepDoc, faces: readonly FacePick[]): void {
  const fact = pairFact(sceneNow(d).meshes, faces, MM[d.scene.units]);
  if (!fact) return;
  const row: MeasureRecord = { type: 'pair', label: fact.label, value: fact.value, ...(fact.approx ? { approx: true } : {}), faces: faces.map((f) => ({ kind: f.kind, ...entityId(f) })) as [FaceRef, FaceRef] };
  const key = JSON.stringify(row);
  if (!d.measureLog.some((r) => r.type === 'pair' && JSON.stringify(r) === key)) d.measureLog.push(row);
}

const same = (a: FacePick, b: FacePick): boolean => a.meshId === b.meshId && a.face === b.face;
/** 고른 면들(고른 차례). of를 주면 그 면으로 할 일의 면들 — 고른 면 가운데 하나면 고른 것 모두, 아니면 그 면만 */
export function chosenFaces(d: StepDoc, of: FacePick | null = d.face): FacePick[] {
  const all = d.faceSel.map((x) => x.face);
  return !of ? [] : all.some((x) => same(x, of)) ? all : [of];
}

/** 면 하나를 더하거나, 이미 있으면 뺀 것 */
export function toggledFaces(sel: FaceSelection, face: FacePick, pick: Pick3d): FaceSelection {
  const rest = sel.filter((x) => !same(x.face, face));
  return rest.length < sel.length ? rest : [...sel, { face, pick }];
}

/** 여러 면의 글 조각: 머리(면 수와 두 면 사이 값), 이름 · 값 줄(종류별 수, 넓이 합) */
export function facesText(d: StepDoc, f: Fmt): { head: string; pair: [string, string] | null; facts: [string, string][] } {
  const faces = chosenFaces(d);
  const p = pairFact(sceneNow(d).meshes, faces, MM[d.scene.units]);
  return {
    head: `면 ${fmtCount(faces.length)}개`,
    pair: p && [p.label, `${p.approx ? '≈ ' : ''}${f.len(p.value)}`],
    facts: [
      ...kindCounts(faces).map(([k, n]): [string, string] => [faceKindLabel(k), fmtCount(n)]),
      ['넓이 합', `${faces.every((x) => x.exact) ? '' : '≈ '}${f.area(faces.reduce((n, x) => n + x.area, 0))}`],
    ],
  };
}

/** 고른 면 · 모서리의 띠 글(조각마다 따로 번역되게) */
export function pickText(d: StepDoc, f: Fmt): (Node | string)[] {
  const row = (facts: readonly [string, string][]): Node => h('span', { class: 'mb-sub' }, ...facts.flatMap(([k, v], i) => [...(i ? [' · '] : []), h('span', {}, k), ` ${v}`]));
  if (d.faceSel.length > 1) {
    const t = facesText(d, f);
    return [h('b', { class: 'mb-value' }, h('span', {}, t.head), ...(t.pair ? [' · ', h('span', {}, t.pair[0]), ` ${t.pair[1]}`] : [])), row(t.facts)];
  }
  const s = d.face ? faceSummary(d.face, f) : edgeSummary(d.edge!, f);
  return [h('b', { class: 'mb-value' }, h('span', {}, s.kind), s.main ? ` ${s.main}` : null), row(s.facts)];
}

/** 상태 막대의 고른 면 · 모서리 조각 */
export function pickDetail(d: StepDoc, f: Fmt): string[] {
  const { face, edge } = d;
  if (d.faceSel.length > 1) {
    const t = facesText(d, f);
    return [t.head, ...(t.pair ?? [])];
  }
  if (face) return [faceKindLabel(face.kind), ...(face.radius !== undefined ? [`R${f.len(face.radius)}`] : [])];
  if (edge) return [edgeTitle(edge), edge.radius !== undefined ? `R${f.len(edge.radius)}` : f.len(edge.length)];
  return [];
}

type FaceHost = Pick<StepApp, 'doc' | 'touch' | 'faceMode' | 'onPick' | 'paint' | 'lookAtFace' | 'sectionByFace' | 'saveFaceDxf' | 'selectionChanged'>;

/** 면 고르기 띠의 단추들과 여러 면 고르기 */
export class FaceBar {
  /** 누를 때마다 더하고 빼기(손가락 기기에서 Ctrl·⌘·Shift 대신) */
  adding = false;
  readonly els: HTMLButtonElement[];
  private readonly on: (() => boolean)[];

  constructor(private readonly host: FaceHost) {
    const face = (): FacePick | null => host.doc?.face ?? null;
    const button = (label: string, title: string, svg: Node | null, run: () => void): HTMLButtonElement => {
      // 그림이 없으면 글을 굵게 — 좁은 화면에서도 숨지 않는다
      const b = h('button', { type: 'button', class: 'mb-btn', title, 'aria-label': label }, svg, h(svg ? 'span' : 'b', {}, label));
      b.addEventListener('click', run);
      return b;
    };
    this.els = [
      button('정면', '고른 면을 정면으로 보기', icon('focus', 16), () => host.lookAtFace()),
      button('자르기', '고른 면으로 자르기', icon('section', 16), () => host.sectionByFace()),
      button('DXF', '고른 면의 윤곽을 실제 크기 DXF로 저장', null, () => void host.saveFaceDxf()),
      button('여러 개', '여러 면 고르기: 누르면 더하고, 다시 누르면 뺍니다', icon('multi', 16), () => this.toggle()),
    ];
    this.els[3]!.classList.add('mb-many');
    const known = (): boolean => !!(face()?.normal || face()?.axis);
    this.on = [known, known, () => !!host.doc && chosenFaces(host.doc).some((f) => f.normal), () => true];
  }

  /** 띠를 맞춘다(on = 면 고르기 띠) */
  refresh(on: boolean): void {
    if (!this.host.faceMode) this.adding = false;
    this.els.forEach((b, i) => (b.hidden = !on || !this.on[i]!()));
    this.els[3]!.classList.toggle('on', this.adding);
    this.els[3]!.setAttribute('aria-pressed', String(this.adding));
  }

  toggle(): void {
    this.adding = !this.adding;
    this.host.selectionChanged();
  }

  /** 누른 면을 더하거나 뺀다. 모서리 · 빈 곳 · 단면 채움은 고른 것을 그대로 둔다 */
  press(p: Pick3d | null): void {
    const d = this.host.doc;
    const face = d && p?.kind === 'mesh' && !p.section ? findFace(d, p) : null;
    if (!d || !p || !face) return;
    const next = toggledFaces(d.faceSel, face, p);
    const n = d.measureLog.length;
    const last = next[next.length - 1];
    this.host.onPick(last?.pick ?? null, true, false);
    // 뺀 뒤 남은 면은 이미 적은 것이다
    if (last?.face !== face) d.measureLog.length = n;
    if (next.length < 2) return;
    d.faceSel = next;
    logPair(d, next.map((x) => x.face));
    this.host.paint({ face: last!.face, faces: next.map((x) => x.face) });
    this.host.selectionChanged();
  }

  /** 아직 고른 면이 없을 때의 안내 */
  hint(): string {
    return this.adding ? '여러 면 고르기: 면을 누르면 더하고, 다시 누르면 뺍니다' : faceHint(this.host.touch);
  }
}
