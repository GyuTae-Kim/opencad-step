/**
 * 측정 띠(휴대폰·터치, 3D 보기 아래 가운데)의 글(순수 함수, DOM 없음): 측정·면 고르기 안내, 거리와 dx·dy·dz, 고른 면의 주요 치수.
 * touch(손가락이 주인 기기)면 안내에서 키(Esc) 설명을 빼고 길게 누르기(정밀 조준, aim.ts)를 알린다.
 * 키 설명이 있는 원래 글(넓은 화면·마우스)은 그대로 둔다.
 */
import type { MeasureResult } from 'opencad-viewer3d';
import { boxIsEmpty, boxSize, emptyBox, itemBounds, unionBox } from 'opencad-viewer3d/bounds';
import type { Scene3d } from 'opencad-viewer3d/types';
import type { Fmt } from './display';
import { edgeKindLabel, isFullCircle, type EdgePick } from './edges';
import type { MeasureLine } from './entmeasure';
import { faceKindLabel, type FacePick } from './faces';

/** 측정 안내(찍은 점 수 0~2, 결과가 있는지) */
export function measureHint(points: number, hasResult: boolean, touch = false): string {
  if (hasResult || points >= 2) return touch ? '측정: 다시 누르면 새로 잽니다' : '측정: 다시 누르면 새로 잽니다 · Esc 지우기';
  if (points === 1) return touch ? '측정: 끝점을 누르십시오' : '측정: 끝점을 누르십시오 · Esc 취소';
  return touch ? '측정: 잴 시작점을 누르십시오 · 길게 누르면 정밀 조준' : '측정: 잴 시작점을 누르십시오';
}

/** 패널 아래 띠의 측정 안내(아직 결과가 없을 때) */
export function panelMeasureHint(touch = false): string {
  return touch
    ? '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다) · 길게 누르면 정밀 조준'
    : '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기';
}

/** 면 고르기 안내(아직 고른 면이 없을 때) — 모서리 가까이 누르면 모서리를 고른다 */
export function faceHint(touch = false): string {
  return touch ? '면 고르기: 면이나 모서리를 누르십시오 · 길게 누르면 정밀 조준' : '면 고르기: 면이나 모서리를 누르십시오';
}

/** 여러 개 고르기 안내(손가락 기기에서 고르기 단위 그대로 누를 때마다 더하고 빼기 — 몸체 단위면 몸체) */
export function multiHint(body = false): string {
  return body ? '여러 개 고르기: 바디를 누르면 더하고, 다시 누르면 뺍니다' : '여러 개 고르기: 부품을 누르면 더하고, 다시 누르면 뺍니다';
}

/** 개체 측정 안내(고른 개체 수 0~1) */
export function entityHint(picked: number, touch = false): string {
  if (picked >= 1) return touch ? '개체 측정: 두 번째 면·모서리·꼭짓점을 누르십시오' : '개체 측정: 두 번째 면·모서리·꼭짓점을 누르십시오 · Esc 지우기';
  return touch ? '개체 측정: 면·모서리·꼭짓점을 누르십시오 · 길게 누르면 정밀 조준' : '개체 측정: 면·모서리·꼭짓점을 누르십시오(끝점·중간점에 붙습니다)';
}

/**
 * 3D 보기 위 측정 글(코어 setMeasureFormat): 거리와 축별 길이를 표시 단위·소수 자리·화면 언어로.
 * tr은 이름표 번역(캔버스 글이라 번역층이 못 바꾼다)
 */
export function measureLabelLines(m: Pick<MeasureResult, 'distance' | 'dx' | 'dy' | 'dz'>, f: Fmt, tr: (ko: string) => string = (x) => x): string[] {
  return [`${tr('거리')} ${f.len(m.distance)}`, `ΔX ${f.lenNum(m.dx)}  ΔY ${f.lenNum(m.dy)}  ΔZ ${f.lenNum(m.dz)}`];
}

/** 측정 결과 글: 거리(굵게)와 축별 길이(패널 아래 띠와 같은 꼴, 표시 단위·소수 자리) */
export function measureLines(m: Pick<MeasureResult, 'distance' | 'dx' | 'dy' | 'dz'>, f: Fmt): { value: string; axes: string } {
  return { value: f.len(m.distance), axes: `dx ${f.lenNum(m.dx)} · dy ${f.lenNum(m.dy)} · dz ${f.lenNum(m.dz)}` };
}

/**
 * 개체 측정 값 줄 글(길이는 표시 단위, 각은 도 — 화면용 삼각형으로 잰 길이는 ≈).
 * 측정 띠·패널 아래 띠가 바로 쓰므로 첫 화면에 둔다(개체 측정 계산 entpick.ts는 코어 조각에)
 */
export function lineValue(l: MeasureLine, f: Fmt): string {
  return l.unit === 'angle' ? f.deg(l.value) : `${l.approx ? '≈ ' : ''}${f.len(l.value)}`;
}

/** 고른 면 요약: 종류, 주요 치수(Ø·R, 없으면 null), 이름·값 쌍(이름은 번역 글, 값은 숫자·단위) */
export interface FaceSummary {
  kind: string;
  main: string | null;
  facts: [string, string][];
}

/**
 * 고른 면의 주요 치수: 원기둥·구는 지름(Ø)과 반지름, 원환은 큰 반지름(R)과 작은 반지름, 원뿔은 반각·전체 각과 양 끝 지름(558차),
 * 그 밖(평면·곡면)은 둘레. 넓이는 늘 보인다. B-rep에서 정확히 구하지 못한 넓이·둘레(B-스플라인 등)는 "≈"를 붙인다.
 */
export function faceSummary(fp: FacePick, f: Fmt): FaceSummary {
  const facts: [string, string][] = [];
  let main: string | null = null;
  const r = fp.radius;
  if ((fp.kind === 'cylinder' || fp.kind === 'sphere') && r !== undefined) {
    main = `Ø${f.len(r * 2)}`;
    facts.push(['반지름', f.len(r)]);
  } else if (fp.kind === 'torus' && r !== undefined) {
    main = `R${f.len(r)}`;
    if (fp.minorRadius !== undefined) facts.push(['작은 반지름', f.len(fp.minorRadius)]);
  } else if (fp.kind === 'cone' && fp.halfAngleDeg !== undefined) facts.push(['반각', f.deg(fp.halfAngleDeg)], ...coneFacts(fp, f));
  // 정확하지 않은(화면용 삼각형으로 잰) 값은 ≈
  const approx = fp.exact ? '' : '≈ ';
  facts.push(['넓이', `${approx}${f.area(fp.area)}`]);
  if (!main && fp.kind !== 'cone') facts.push(['둘레', `${approx}${f.len(fp.perimeter)}`]);
  return { kind: faceKindLabel(fp.kind), main, facts };
}

/** 원뿔 면의 전체 각과 양 끝 지름(카운터싱크는 전체 각으로 적는다). 끝이 원이 아니면 각만 */
export function coneFacts(fp: FacePick, f: Fmt): [string, string][] {
  return [['전체 각', f.deg(fp.halfAngleDeg! * 2)], ...(fp.endRadii ? [['양 끝 지름', fp.endRadii.map((r) => `Ø${f.len(r * 2)}`).join(' – ')] as [string, string]] : [])];
}

/** 모서리 이름: 한 바퀴 원은 "원 모서리", 그 밖은 종류 이름 */
export function edgeTitle(ep: Pick<EdgePick, 'kind' | 'sweepDeg'>): string {
  return isFullCircle(ep) ? '원 모서리' : edgeKindLabel(ep.kind);
}

/**
 * 고른 모서리의 주요 치수: 원은 지름(Ø)과 반지름·둘레, 원호는 반지름(R)·호 각·호 길이, 타원은 두 반지름과 길이,
 * 직선·곡선은 길이. 길이는 해석기가 곡선에서 적분한 정확한 값이다.
 */
export function edgeSummary(ep: EdgePick, f: Fmt): FaceSummary {
  const facts: [string, string][] = [];
  let main: string | null = null;
  const r = ep.radius;
  if (ep.kind === 'circle' && r !== undefined) {
    if (isFullCircle(ep)) {
      main = `Ø${f.len(r * 2)}`;
      facts.push(['반지름', f.len(r)], ['둘레', f.len(ep.length)]);
    } else {
      main = `R${f.len(r)}`;
      facts.push(['호 각', f.deg(ep.sweepDeg)], ['호 길이', f.len(ep.length)]);
    }
  } else if (ep.kind === 'ellipse' && r !== undefined) {
    facts.push(['긴 반지름', f.len(r)]);
    if (ep.minorRadius !== undefined) facts.push(['짧은 반지름', f.len(ep.minorRadius)]);
    facts.push(['길이', f.len(ep.length)]);
  } else main = f.len(ep.length);
  return { kind: edgeTitle(ep), main, facts };
}

/** 고른 항목들(그물·선)의 외형 크기 — 축에 나란한 범위의 X·Y·Z 길이(장면 단위). 고른 형상이 없으면 null */
export function selectionSize(scene: Pick<Scene3d, 'meshes' | 'lines'>, ids: readonly string[]): [number, number, number] | null {
  const want = new Set(ids);
  let b = emptyBox();
  for (const it of [...scene.meshes, ...scene.lines]) if (want.has(it.id)) b = unionBox(b, itemBounds(it));
  if (boxIsEmpty(b)) return null;
  const s = boxSize(b);
  return [s[0], s[1], s[2]];
}
