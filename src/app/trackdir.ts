/**
 * 끌어온 점 나란함·수직의 기준 선분 거르기와 그 선이 만나는 점의 이름(순수, DOM 없음).
 * - 기준 선분 거르기(코어 0.28.0 inference.trackDirs { edge }, 0.29.0 첫 점 나란함 parallelEdge에도 같은 함수)
 * - 끌어온 점의 나란함·수직 선이 만나는 점(코어 0.29.0 trackDirs { meets }, 0.30.0 { guides: true } — 두 끌어온 점의 안내 선끼리)의 이름:
 *   상태 막대·측정 띠·결과에 "끌어온 점에서 모서리와 나란히 · X축 위"·"… · 다른 끌어온 점에서 수직인 선 위"처럼
 * - 116차: 첫 점에서 모서리에 수직인 방향 위 점(코어 0.115.0 perpendicularDir)의 이름 "모서리에 수직"(guideSnapLabel — 위 이름과 함께 앱이 먼저 묻는다).
 *   117차: 그 점인지(isPerpendicularDir)를 가상 커서 알림 글(keysnap.ts keySnapAnnounceText)도 함께 쓴다.
 *   124차: 알림 글이 잠그지 않은 나란함·수직 후보에 쓸 상태 막대 이름(첫 점 나란함·끌어온 점 나란한·수직인 선·만나는 점까지)
 *   125차: 알림 글이 모든 측정 후보·찍은 첫 점에 쓸 상태 막대 이름(snapNameOf — 이 조각 이름 ?? 첫 화면 hoverSnapLabel, 축·붙잡지 않은 점·잠근 후보까지)
 * - 546차: 곡선 모서리를 나눈 꺾은선의 안쪽 꼭짓점(코어가 끝점으로 붙인다)의 이름 「곡선 위 점」(isCurveSplit — 같은 guideSnapLabel이 고른다)
 * 측정 붙잡기 계산이라 뷰어 조각(viewerkit.ts — 첫 화면 JS 밖)에 들어 있고, 앱은 뷰어를 만들 때 이 함수들을 쥐어
 * 측정 붙잡기 선택(snap.ts measureSnapOptions)에 넘기고 붙잡을 점·찍은 점의 이름을 고른다.
 */
import type { MeasureHoverSnap, MeasurePoint, SnapAxis, SnapSegment, TrackDirKind } from 'opencad-viewer3d';
import type { SnapKind } from 'opencad-viewer3d/types';
import { edgeAt } from './edges';
import { CURVE_POINT_LABEL, hoverSnapLabel, isTrackDir, type SnapEdgeIndex } from './snap';

/**
 * 곧은 B-rep 모서리(모서리 표 종류 'line')의 윤곽선 선분만 받는다. 원·타원·B-스플라인과 종류를 모르는 꺾은선 모서리('other')를 나눈 현,
 * 모서리 표가 없는 그물의 윤곽선, 선 묶음(와이어프레임 곡선·PMI 선 — 선분이 곧은 모서리인지 아는 표가 없다)은 받지 않는다.
 * 받지 않으면 코어는 앞서 받은 기준을 그대로 쓴다. 커서가 새 선분을 지날 때마다 불리므로(바로 앞 선분은 코어가 기억한다)
 * 그물 id → 표(Map), 선분 → 모서리(이분 탐색), 종류 번호 비교만 한다
 */
export function straightEdgeFilter(ex: SnapEdgeIndex): (seg: SnapSegment) => boolean {
  const line = ex.kinds.indexOf('line');
  return (seg) => {
    if (seg.kind !== 'edge' || line < 0) return false;
    const ti = ex.tableOf.get(seg.id);
    const t = ti === undefined ? undefined : ex.tables[ti];
    if (!t) return false;
    const e = edgeAt(t, seg.raw ?? seg.index);
    return e >= 0 && t.kinds[e] === line;
  };
}

/**
 * 끌어온 점의 나란함·수직 선이 만난 것(코어 0.29.0 trackDirs { meets } — 코어 README의 가르는 법): 'x'·'y'·'z' = 첫 점을 지나는 그 축(axis·direction),
 * 'parallel' = 첫 점의 "모서리와 나란히" 선(direction만), 'track-x'… = 다른 끌어온 점의 그 축(trackOther), 'edge' = 선분·윤곽선(segment), 'face' = 그물 면(face),
 * 'guide-parallel'·'guide-perpendicular' = 다른 끌어온 점의 나란한 선·수직인 선(0.30.0 meets { guides: true } — trackGuide, 같은 기준 모서리에 대한 안내).
 * 끌어온 점 안내(isTrackDir — trackFrom이 있고 잠그지 않은 나란함·수직)가 아니거나 만난 것이 없으면(그 선 위 점 — 0.27.0) null
 */
export type TrackDirMeet = SnapAxis | 'parallel' | 'edge' | 'face' | `track-${SnapAxis}` | `guide-${TrackDirKind}`;

/** 붙잡을 점·찍은 점(measureHoverSnap·measurePoints)에서 읽는 것 */
export interface TrackDirMeetInput {
  snap?: SnapKind | null;
  trackFrom?: readonly number[];
  locked?: boolean;
  axis?: SnapAxis;
  direction?: readonly number[];
  trackOther?: { axis: SnapAxis };
  segment?: unknown;
  face?: unknown;
  /** 코어 0.30.0: 두 끌어온 점의 안내 선끼리 만나는 점이면 둘째 끌어온 점의 선(그 종류만 본다) */
  trackGuide?: { kind: TrackDirKind };
}

export function trackDirMeet(p: TrackDirMeetInput | null | undefined): TrackDirMeet | null {
  if (!p || !isTrackDir(p)) return null;
  if (p.trackGuide) return `guide-${p.trackGuide.kind}`;
  if (p.axis) return p.axis;
  if (p.direction) return 'parallel';
  if (p.trackOther) return `track-${p.trackOther.axis}`;
  if (p.segment) return 'edge';
  return p.face ? 'face' : null;
}

/**
 * 만난 것의 이름(" · " 뒤 조각 — 사전에 따로 있다): "X축 위"(첫 점의 축), "시작점에서 나란한 선 위", "끌어온 점 Y축 위", "모서리 위", "면 위",
 * "다른 끌어온 점에서 나란한 선 위"·"다른 끌어온 점에서 수직인 선 위"
 */
export function trackDirMeetPlace(m: TrackDirMeet): string {
  if (m === 'guide-parallel') return '다른 끌어온 점에서 나란한 선 위';
  if (m === 'guide-perpendicular') return '다른 끌어온 점에서 수직인 선 위';
  if (m === 'parallel') return '시작점에서 나란한 선 위';
  if (m === 'edge') return '모서리 위';
  if (m === 'face') return '면 위';
  if (m.startsWith('track-')) return `끌어온 점 ${m.slice(6).toUpperCase()}축 위`;
  return `${m.toUpperCase()}축 위`;
}

/**
 * 끌어온 점 안내 선이 만나는 점의 이름: "끌어온 점에서 모서리와 나란히 · X축 위"·"끌어온 점에서 모서리에 수직 · 모서리 위"처럼 안내 이름(snap.ts — 0.27.0)에
 * 만난 것을 덧붙인다. 만나는 점이 아니면 null(앱은 그때 snap.ts hoverSnapLabel·snapLabel 그대로).
 * 안내 이름은 snap.ts hoverSnapLabel이 끌어온 점 선(isTrackDir — 잠그지 않음)에 고르는 TRACK_PARALLEL_LABEL·TRACK_PERPENDICULAR_LABEL 그대로다
 * (125차: 이름 상수 둘 대신 알림 이름(snapNameOf)도 쓰는 그 함수 하나를 첫 화면 조각에서 가져온다 — 첫 화면 조각의 내보내기를 늘리지 않게)
 */
export function trackDirMeetLabel(p: TrackDirMeetInput | null | undefined): string | null {
  const m = trackDirMeet(p);
  return m ? `${hoverSnapLabel(p)} · ${trackDirMeetPlace(m)}` : null;
}

/**
 * 첫 점에서 지나간 모서리에 수직인 방향 위 점(116차 — 코어 0.115.0 inference.perpendicularDirs, 값에 perpendicularDir)의 이름.
 * 첫 점 나란함 "모서리와 나란히"·끌어온 점 수직 선 "끌어온 점에서 모서리에 수직"과 같은 말이고, 첫 점에서 내린 수직 발(같은 snap 'perpendicular')은 그대로 「수직점」
 */
export const PERPENDICULAR_DIR_LABEL = '모서리에 수직';

/**
 * 첫 점에서 모서리에 수직인 방향 위 점인지(잠그지 않았고 끌어온 점 선이 아닌 perpendicularDir — 코어 0.115.0). 그 이름(PERPENDICULAR_DIR_LABEL)을
 * 상태 막대·측정 띠·결과(guideSnapLabel)와 가상 커서 알림 글(117차 — keysnap.ts keySnapAnnounceText)이 같은 규칙으로 고른다
 */
export function isPerpendicularDir(p: { snap?: SnapKind | null; perpendicularDir?: boolean; locked?: boolean; trackFrom?: readonly number[] } | null | undefined): boolean {
  return !!p?.perpendicularDir && p.snap === 'perpendicular' && !p.locked && !p.trackFrom;
}

/**
 * 546차: 코어가 「끝점」으로 붙인 점이 사실은 곡선 모서리를 나눈 꺾은선의 안쪽 꼭짓점(또는 한 바퀴 원의 이음 자리)인지.
 * 코어는 윤곽선 토막의 양 끝을 모두 끝점('endpoint')으로 붙이므로, 원호·B-스플라인을 나눈 자리마다 「끝점」이라고 했다. 그 점은 곡선 위에 있지만 모서리의
 * 끝(STEP 꼭짓점)이 아니다. 모서리 표로 그 토막이 모서리의 첫·마지막 토막이고 점이 바깥쪽 끝인지 보고, 아니면 참 — 이름은 「곡선 위 점」.
 * 앱이 준 끝점(snap.ts edgeSnapPoints — 고른 토막의 양 끝과 다른 자리)·선 묶음·모서리 표가 없는 그물은 거짓(「끝점」 그대로)
 */
export function isCurveSplit(p: { snap?: SnapKind | null; locked?: boolean; point?: readonly number[]; segment?: unknown } | null | undefined, ex: SnapEdgeIndex | null): boolean {
  const s = p?.segment as SnapSegment | undefined;
  const q = p?.point;
  if (!ex || !q || p.snap !== 'endpoint' || p.locked || s?.kind !== 'edge') return false;
  const t = ex.tables[ex.tableOf.get(s.id) ?? -1];
  const raw = s.raw ?? s.index;
  const e = t ? edgeAt(t, raw) : -1;
  if (!t || e < 0) return false;
  const tol = 1e-9 * Math.max(1, ...s.ends.flat().map(Math.abs));
  const at = (k: 0 | 1): boolean => s.ends[k].every((v, i) => Math.abs(v - q[i]!) <= tol);
  const k = at(0) ? 0 : at(1) ? 1 : -1;
  if (k < 0) return false;
  if (ex.kinds[t.kinds[e]!] === 'circle' && t.sweep[e]! >= Math.PI * 2 * (359.9 / 360)) return true;
  return k ? raw !== t.segStart[e + 1]! - 1 : raw !== t.segStart[e]!;
}

/**
 * 뷰어 조각이 고르는 안내 선 위 점의 이름(116차 — app.ts는 이 이름 ?? snap.ts hoverSnapLabel·snapLabel, 미리 보기와 찍은 점 모두):
 * 첫 점에서 모서리에 수직인 방향 위 점(잠그지 않았고 끌어온 점 선이 아닌 perpendicularDir — 코어 0.115.0)이면 "모서리에 수직",
 * 끌어온 점 안내 선이 만나는 점이면 trackDirMeetLabel, 546차: 모서리 표(ex)로 보아 곡선을 나눈 안쪽 꼭짓점이면 「곡선 위 점」(isCurveSplit), 아니면 null. 첫 화면 hoverSnapLabel을 늘리지 않으려고 이 조각에 둔다
 * (코어 결과(onMeasure)에는 snapB 'perpendicular'만 실려 앱은 찍은 점 measurePoints로 가른다 — 끌어온 점 안내 선과 같은 길)
 */
export function guideSnapLabel(p: (TrackDirMeetInput & { perpendicularDir?: boolean; point?: readonly number[] }) | null | undefined, ex: SnapEdgeIndex | null = null): string | null {
  if (isPerpendicularDir(p)) return PERPENDICULAR_DIR_LABEL;
  if (isCurveSplit(p, ex)) return CURVE_POINT_LABEL;
  return trackDirMeetLabel(p);
}

/**
 * 125차: 상태 막대·측정 띠의 스냅 이름(app.ts showHoverSnap — 이 조각의 guideSnapLabel ?? 첫 화면 snap.ts hoverSnapLabel)과 같은 규칙의 이름.
 * 가상 커서 알림 글(keysnap.ts keySnapAnnounceText)이 코어 틀 이름(「나란한 선」·「수직점」·「X축」·「스냅하지 않은 점」·「잠근 선 위 …」) 대신 쓴다 —
 * 미리 보기 후보(measureHoverSnap)와 찍은 첫 점(measurePoints — 결과 이름 snapPair와 같은 규칙). tangent = 코어 잠금이 앱 곡선 접선 잠금인지
 * (tangent.ts TangentLock.locked — 그러면 「접선 방향 · 잠금」·「잠근 접선 · 모서리 위」). 124차까지는 잠그지 않은 나란함·수직만 골랐다
 * (잠근 후보·축·붙잡지 않은 점은 코어 글 그대로 — 접선 잠금을 모르고, 첫 화면 이름 함수를 가져오지 않았다)
 */
export function snapNameOf(p: MeasureHoverSnap | MeasurePoint | null | undefined, tangent = false, ex: SnapEdgeIndex | null = null): string | null {
  return guideSnapLabel(p, ex) ?? hoverSnapLabel(p, tangent);
}
