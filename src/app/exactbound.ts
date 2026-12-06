/**
 * 개체 측정 "부품 사이 최소 거리"의 오목한 자리 받기(45차 — 순수, DOM 없음, 접선 조각 안).
 *
 * 구멍 안에 든 축처럼 오목한 면이 낀 자리는 면을 나눈 현이 곡면 안쪽으로 들어가 삼각형 값이 정확한 값보다 작다. 그래서 exactdist.ts의 다듬기가
 * 삼각형 값보다 먼 정류점에 가면 버렸다(더 가까운 다른 자리가 있을 수 있어서). 여기서는 그 먼 정류점이 두 부품 사이의 전역 최소라는 것을 보인다.
 *
 * 축 H(구멍 쪽 면의 축)에서 잰 거리 ρ(x)를 쓴다. ρ는 1-립시츠라 ρ(y) − ρ(x) ≤ |x − y|이므로,
 * 안쪽 부품의 면이 모두 K_in = {ρ ≤ ρin} 안이고 바깥쪽 부품의 면이 모두 K_out = {ρ ≥ ρout} 안이면 두 부품 사이는 ρout − ρin 이상이다.
 * - 후보: 다듬은 두 면이 H에 나란한 원기둥·원뿔·원환(구멍 쪽 면은 H를 감싼다 — 오목)이고, 면 표의 식으로 닫힌 꼴의 ρ 범위가
 *   안쪽 면 최댓값 ρin < 바깥쪽 면 최솟값 ρout, 다듬은 거리가 ρout − ρin과 같을 때(그 두 면의 전역 최소이고 두 점이 잘린 면 안 — exactdist가 본다)
 * - 면마다 ρ 범위(받는 쪽에 넉넉하게):
 *   · 원기둥·원뿔·원환(H에 나란함)·구: 면 표의 식(닫힌 꼴). 원뿔은 꼭짓점 높이 범위를 처짐만큼 넓힌다
 *   · 평면: 안쪽은 경계 현마다 참 모서리가 K_in 안이면(이웃 면이 K_in 안, 아니면 두 끝과 모서리 처짐) 면도 안(평면 영역은 경계의 볼록 껍질 안 — K_in은 볼록).
 *     바깥쪽은 평면이 H와 만나는 점 p가 면 밖이고(삼각형 밖이며 경계 현마다 처짐보다 멀다) 경계가 모두 K_out 안이면 면도 밖(ρ는 그 평면에서 p만 극소인 볼록 함수)
 *   · 그 밖: 꼭짓점·삼각형의 ρ 범위를 면 처짐만큼 넓힌 것
 * - 나머지 면 짝(K_in·K_out로 갈리지 않는 것)은 차례로 하나라도 서면 된다(모두 하한 ≥ ρout − ρin):
 *   ① 참 면을 품는 두 상자 사이 ② H 둘레 원통 좌표로 두 면의 ρ 범위 틈과 축 방향 범위 틈(√(Δρ² + Δh²))
 *   ③ 평면 법선으로 비춘 두 볼록 집합의 틈(원기둥·원뿔은 두 끝 원, 구·원환은 닫힌 꼴, 평면은 꼭짓점과 경계 현의 그 방향 처짐)
 *   ④ 두 면 삼각형 사이 최소 거리(삼각형 상자로 거른 뒤 삼각형끼리 — 코어 조각과 나눠 받지 않게 여기서 잰다) − 두 면 처짐
 * - 면 처짐(참 면이 그 면 삼각형에서 떨어질 수 있는 한도): 곡면 처짐(원기둥·원뿔·원환은 삼각형이 축 둘레로 덮는 각, 구는 삼각형 평면과 중심 사이 —
 *   닫힌 꼴)의 두 배 + 경계 현의 모서리 처짐 + float32 반올림. 평면은 경계 현의 모서리 처짐뿐이다.
 *   모서리 처짐(모서리 표 곡선 정의): 직선 0, 원은 화살 높이, 타원은 가장 작은 곡률 반지름의 화살 높이(호는 곡선 평면 안 — 그 법선 쪽으로는 0),
 *   B-스플라인은 그 토막 매개변수 구간에 닿는 조절점까지 현 거리의 최댓값(볼록 껍질 — 유리면 가중치가 양수일 때).
 *   B-스플라인·회전·밀기 곡면은 곡면 처짐 상한을 세우지 못해 무한대 — 그런 면은 ①~③으로 갈리지 않으면 받지 않는다(삼각형 값 "≈" 그대로)
 * 이웃 면은 경계 현(그 면 삼각형에서 한 번만 쓰인 변)의 두 끝 좌표(float32 그대로)가 같은 다른 면, 현의 모서리는 그물 윤곽선 토막(같은 좌표)으로 찾는다.
 * 시간 한도를 넘으면 받지 않는다.
 *
 * 363차 — 구 소켓 안의 공: 바깥쪽 면이 구(소켓 — 중심 C·반지름 R)이고 안쪽 면도 구(공)면 축 대신 점 C까지 거리 δ(x) = |x − C|를 ρ로 쓴다(1-립시츠라 같은 논증).
 * 구면의 δ 범위는 [|e − r|, e + r](e = 그 구 중심과 C 사이)라 소켓은 [R, R] — 공 전체가 소켓 구 안(e + r < R)이고 다듬은 거리가 R − (e + r)일 때만 후보다.
 * 다른 곡면은 닫힌 꼴 없이 삼각형 범위 ± 처짐, 평면 밖 판정은 축과 만나는 점 대신 C의 발(그 평면에서 δ가 극소인 유일한 점), 원통 좌표 틈은 δ 범위 틈만(축 방향 없음).
 * 답 점(C + R·u — u는 C에서 공 중심 쪽)이 잘린 소켓 면 밖이면 다듬기(exactdist)가 면 밖으로 버려 여기에 오지 않는다
 *
 * 364차 — 기운 축(구멍 축 H에 나란하지 않은 원기둥 축): 최소가 축 끝 원(면 경계 모서리) 위라 면 짝 다듬기로는 못 구한다. ρ는 원기둥 모선 위에서 볼록이라
 * 잘린 원기둥 면 위 ρ의 최댓값은 경계 위 — 경계가 원 모서리(테두리 원)와 두 끝이 그 원 위인 곧은 모서리(이음선)뿐이면 테두리 원마다 1차원(원 매개변수) 최댓값(rimRhoMax —
 * 원 전체에서 그보다 크지 않음을 보인 상한)이 그 면의 ρ 상한이다(closedRange). 후보(rimSteps)는 가장 큰 값 v의 끝 원 위 점과 반지름 쪽 구멍 벽 위 발, 거리 R − v
 * (끝 원 전체가 구멍 원기둥 안 — v < R일 때만; 발이 잘린 구멍 면 안인지는 exactdist가 본다). 나머지 면 짝은 45차 그대로 갈려야 받는다
 *
 * 366차 — 기운 원뿔(원뿔대 핀): 원뿔의 모선도 곧은 선이라 ρ는 모선 위에서 볼록이다. 면 위 점을 지나는 모선 토막(면 안 가장 긴 것)의 끝은 면 경계이거나
 * 꼭짓점(곡면이 매끈하지 않은 유일한 점 — 그 너머는 다른 쪽 원뿔)이라, 꼭짓점이 면 밖이면 원기둥과 같은 테두리 원 상한이 선다(원뿔 위 곧은 모서리는 모선뿐).
 * 꼭짓점이 면 밖인지는 처짐으로 본다(참 면은 그 면 삼각형에서 처짐 안 — 꼭짓점이 삼각형 상자 ± 처짐 밖이거나 삼각형마다 처짐보다 멀면 밖). 면 안이면(뾰족한 원뿔)
 * 꼭짓점의 ρ가 더 클 수 있어 테두리 원을 두지 않는다(후보도 받기도 서지 않음). 바깥쪽 구멍 벽은 원기둥만
 *
 * 367차 — 꼭짓점 있는 기운 원뿔(뾰족한 핀): 모선 토막의 끝은 테두리 원이거나 꼭짓점 q라 면 위 ρ 최댓값 ≤ max(테두리 원 최댓값, ρ(q)). q를 후보로 쓰려면 q가 참 면 위여야
 * 한다(아니면 틀린 작은 값) — 확실할 때만(apexOn): 테두리 원이 모두 원뿔과 같은 축이고 한쪽 원뿔에만 있으며, 일반 모선(원호 끝·이음선 각이 아닌 각)과 만나는 원 수가
 * 홀수(면은 유한이라 모선의 먼 끝은 면 밖이고 원을 지날 때마다 안팎이 바뀐다 — 홀수면 q 둘레가 면 안)이고, 면 삼각형 정점 하나가 q(삼각화의 극점)이며,
 * 테두리 원·곧은 모서리가 아닌 모서리가 면 가까이(처짐 안) 없을 때(삼각화가 극점으로 접은 아주 작은 원이 있으면 홀짝이 틀린다).
 * 그러면 테두리 원과 q를 함께 상한·후보로 쓴다(이음선은 끝이 테두리 원 정점이거나 q 정점). 면 밖(366차 apexAway)이면 그대로, 둘 다 못 보이면 테두리 원을 두지 않는다(「≈」).
 * 꼭짓점 정점은 축 둘레 각이 없어(반올림 잡음) 처짐의 덮는 각에서 뺀다 — 예전에는 뾰족한 원뿔 면의 처짐이 무한대(모름)였다
 *
 * 368차 — 원뿔 구멍(접시 자리 — 바깥쪽 벽이 원뿔): ρ는 기운 벽까지 참 거리보다 작은 하한이라 원뿔 벽 짝은 받지 못했다. 원뿔(꼭짓점 o, 열리는 쪽 단위 축 a, 반각 α)마다
 * 잣대 ρ′(x) = cos α · ρ(x) − sin α · h(x)(h = (x − o)·a — Axis.k = [sin α, cos α])를 쓴다: 볼록(ρ 볼록 + 1차)·1-립시츠(기울기 길이 1)이고 원뿔 입체 K = {ρ′ ≤ 0},
 * K 안에서 −ρ′는 K 경계까지 거리라 위 논증이 그대로 선다(안쪽 최댓값 rin·바깥쪽 최솟값 rout). 원뿔 벽 자신(같은 원뿔)은 ρ′ = 0(맞은쪽 원뿔도 2 sin α |h| ≥ 0),
 * 원기둥·원뿔 면은 테두리 원(과 367차 꼭짓점) 위 최댓값(rimMax — 축에 수직인 원은 h가 일정해 rimRhoMax 그대로, 아니면 h 최솟값으로 넉넉하게),
 * 선분·삼각형은 cos α · (ρ 최소) − sin α · (h 최대) 하한, 바깥쪽 평면은 기울기 θ(법선과 축 사이)가 θ + α < 90°일 때만 축과 만나는 점이 그 평면의 유일한 극소다.
 * 나머지 면 짝의 원통 좌표 틈은 참 ρ·h로 본다(잣대와 무관한 하한). ρ 길이 맞지 않을 때만 이 잣대로 다시 보아 예전 받기·추적 글은 그대로다.
 * 후보(rimSteps)는 핀 테두리 원·꼭짓점의 ρ′ 최댓값 v < 0인 점과 벽 위 발(점에서 cos α · ŵ − sin α · a 쪽으로 −v), 거리 −v — 축이 나란한 핀만 세운다(exactdist)
 *
 * 369차 — 원뿔 구멍 안의 기운 축 핀: 기운 끝 원은 원 위에서 h가 바뀌어 368차 상한(ρ 최댓값과 h 최솟값을 따로)이 넉넉했다. 원 위 ρ′ 최댓값을 따로 보인다(rimGaugeMax —
 * V + sin α · h > 0이면 ρ′ ≤ V ⟺ cos²α · ρ² − (V + sin α · h)² ≤ 0, 2차 삼각 다항식이라 rimRhoMax와 같은 3차 테일러 상한 나누기). 면 위 ρ′ 최댓값이
 * 테두리 원·꼭짓점 위라는 논증(모선 위 볼록)과 끝 평면(경계가 볼록 K_in 안)은 축 기울기와 무관하므로 exactdist가 기운 핀도 후보로 세운다
 *
 * 376차 — 원뿔 자리 안의 공(볼 시트): 구면의 ρ′ 범위가 없어(삼각형 범위 ± 처짐) 공–원뿔 벽 정류점이 늘 「gap」이었다. ρ′는 볼록이고 기울기 길이가 어디서나 1이라
 * 구 위 최댓값은 ρ′(중심) + r로 닿고 최솟값은 ρ′(중심) − r 이상이다(gaugeRange — 잘린 구면은 예전 삼각형 범위와 겹친 몫). 공 전체가 원뿔 입체 안이고
 * 다듬은 거리가 −(ρ′(중심) + r)일 때만 후보가 맞고(벽 위 발이 잘린 벽 안인지는 exactdist의 면 짝 다듬기가 봄), 나머지 면 짝은 368차 그대로 갈려야 받는다
 *
 * 377차 — 비스듬히 자른 타원 끝: 원기둥 핀의 끝 평면이 축에 비스듬하면 옆면 테두리가 타원 모서리라 테두리 원이 없었다(「rim edges」). 면 위 ρ·ρ′ 최댓값이 경계 위라는
 * 논증(모선 위 볼록)은 경계 곡선 꼴과 무관하고, 타원(c + X cos t + Y sin t — X ⊥ Y, 길이가 두 반지름)도 ρ²·F가 2차 삼각 다항식이라 rimRhoMax·rimGaugeMax 셈이 그대로다.
 * 그래서 원기둥 면 경계의 타원 모서리를 모서리 표의 타원 정의 그대로 테두리로 쓴다 — 타원이 원기둥 위(rimOnCylinder — 축에 수직으로 비춘 중심이 축 위, 비춘 X·Y가
 * 직교하고 길이 r1)이고 그 모서리의 경계 현 끝 정점이 타원 위(nearRim)일 때만(모두 반올림 안). 원뿔 면의 타원 끝은 테두리로 두지 않는다
 *
 * 46차 — 시간 조각: 받기는 측정할 때 한 번 150 ms까지 돌아 화면(주 스레드)을 그만큼 멈췄다. 그물·면 표·모서리 표는 화면 쪽에만 있다(해석 워커는 결과를
 * 옮겨 보내 그물을 들고 있지 않다 — 워커로 옮기면 두 부품 그물·면 표·모서리 곡선을 잴 때마다 다시 보내거나 워커가 사본을 들어야 한다). 그래서 같은 계산을
 * 생성기(certifySteps — 일 사이사이 yield)로 두고, 앱은 sliced로 8 ms 남짓씩 돌리며 그 사이 화면을 그린다(먼저 "≈" 값을 보이고 받으면 바꾼다).
 * 한도는 쉰 틈을 뺀 시계로 보므로 한 번에 돌린 것(drain)과 같은 일·같은 답이다.
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { BsplineDef } from '../edgecurve';
import type { StepFaceTable } from '../scene';
import { edgeArc, toWorld } from './curvesnap';
import type { SnapFaceIndex } from './facesnap';
import type { SnapEdgeIndex } from './snap';

type V3 = [number, number, number];

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const norm = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): V3 | null => {
  const l = norm(a);
  return l > 0 && Number.isFinite(l) ? [a[0]! / l, a[1]! / l, a[2]! / l] : null;
};

/**
 * 축 직선(세계 — 점 o, 단위 방향 a). 363차: a가 null이면 점 o 하나(구 소켓의 중심 — ρ는 그 점까지 거리).
 * 368차: k = [sin α, cos α]면 원뿔 구멍 잣대 — o는 꼭짓점, a는 열리는 쪽, 잣대는 ρ′ = cos α · ρ − sin α · (x − o)·a(머리글)
 */
export interface Axis {
  o: V3;
  a: V3 | null;
  k?: [number, number];
}

/** 점 x와 축 사이 거리 ρ(점 잣대면 그 점까지, 368차 원뿔 잣대면 ρ′) */
export const rho = (H: Axis, x: readonly number[]): number => {
  const d = sub(x, H.o);
  if (!H.a) return norm(d);
  const r = norm(sub(d, [H.a[0] * dot(d, H.a), H.a[1] * dot(d, H.a), H.a[2] * dot(d, H.a)]));
  return H.k ? H.k[1] * r - H.k[0] * dot(d, H.a) : r;
};

/**
 * 선분 pq와 축 사이 최소 거리(ρ는 볼록 — 선분 위 이차식의 최소). 점 잣대면 점과 선분 사이 거리.
 * 368차 원뿔 잣대면 ρ′ 최솟값의 하한 cos α · (ρ 최소) − sin α · (두 끝 h 가운데 큰 것)
 */
export function segRho(H: Axis, p: readonly number[], q: readonly number[]): number {
  const a = H.a;
  if (!a) return segDist(H.o, [p[0]!, p[1]!, p[2]!], [q[0]!, q[1]!, q[2]!]);
  if (H.k) return H.k[1] * segRho({ o: H.o, a }, p, q) - H.k[0] * Math.max(dot(sub(p, H.o), a), dot(sub(q, H.o), a));
  const proj = (v: V3): V3 => sub(v, [a[0] * dot(v, a), a[1] * dot(v, a), a[2] * dot(v, a)]);
  const u = proj(sub(p, H.o));
  const w = proj(sub(q, p));
  const ww = dot(w, w);
  const t = ww > 0 ? Math.min(1, Math.max(0, -dot(u, w) / ww)) : 0;
  return norm([u[0] + w[0] * t, u[1] + w[1] * t, u[2] + w[2] * t]);
}

/**
 * 삼각형 abc와 축 사이 최소 거리(축이 삼각형을 지나면 0, 아니면 세 변의 최소). 점 잣대면 점과 삼각형 사이 거리.
 * 368차 원뿔 잣대면 ρ′ 최솟값의 하한(segRho와 같은 꼴 — 세 꼭짓점 h 가운데 큰 것)
 */
function triRho(H: Axis, a: V3, b: V3, c: V3): number {
  if (!H.a) return pointTri(H.o, a, b, c);
  if (H.k) return H.k[1] * triRho({ o: H.o, a: H.a }, a, b, c) - H.k[0] * Math.max(dot(sub(a, H.o), H.a), dot(sub(b, H.o), H.a), dot(sub(c, H.o), H.a));
  // 축 방향으로 비춘 평면에서 원점(축)이 삼각형 안인지
  const e1 = Math.abs(H.a[0]) < 0.9 ? cross(H.a, [1, 0, 0]) : cross(H.a, [0, 1, 0]);
  const f1 = unit(e1)!;
  const f2 = cross(H.a, f1);
  const q = (v: V3): [number, number] => [dot(sub(v, H.o), f1), dot(sub(v, H.o), f2)];
  const [A, B, C] = [q(a), q(b), q(c)];
  const s = (p: [number, number], r: [number, number]) => p[0] * r[1] - p[1] * r[0];
  const w1 = s([B[0] - A[0], B[1] - A[1]], [-A[0], -A[1]]);
  const w2 = s([C[0] - B[0], C[1] - B[1]], [-B[0], -B[1]]);
  const w3 = s([A[0] - C[0], A[1] - C[1]], [-C[0], -C[1]]);
  if ((w1 >= 0 && w2 >= 0 && w3 >= 0) || (w1 <= 0 && w2 <= 0 && w3 <= 0)) return 0;
  return Math.min(segRho(H, a, b), segRho(H, b, c), segRho(H, c, a));
}

/** 반지름 r 원호의 현 길이 L에 대한 화살 높이(작은 호 — L > 2r이면 무한대) */
const sagitta = (r: number, L: number): number => (L <= 2 * r ? r - Math.sqrt(Math.max(0, r * r - (L * L) / 4)) : Infinity);

/**
 * 경계 현: 꼭짓점 번호 두 개, 이웃 면(-1 = 없음), 모서리 처짐(참 모서리가 현에서 떨어질 수 있는 한도 — 세계), 곡선 자리(원·타원은 곡선 평면 법선,
 * B-스플라인은 그 토막을 품는 조절점 — 어느 방향으로 비춘 처짐을 줄인다)
 */
interface Chord {
  a: number;
  b: number;
  nb: number;
  sag: number;
  dev?: { n?: V3; cp?: V3[] };
  /** 맞춘 모서리 표 번호(364차 — 테두리 원) */
  e?: number;
}

/** 현 c의 참 모서리가 단위 방향 u로 비춘 현 범위([u·A, u·B])에서 벗어날 수 있는 한도(직선 0, 원·타원은 평면 안 처짐의 u 성분, B-스플라인은 조절점) */
function chordSlack(c: Chord, u: V3, A: V3, B: V3): number {
  if (c.sag === 0) return 0;
  const n = c.dev?.n;
  if (n) return c.sag * Math.sqrt(Math.max(0, 1 - dot(n, u) ** 2));
  const cp = c.dev?.cp;
  if (cp) {
    const lo = Math.min(dot(u, A), dot(u, B));
    const hi = Math.max(dot(u, A), dot(u, B));
    return cp.reduce((m, q) => Math.max(m, dot(u, q) - hi, lo - dot(u, q)), 0);
  }
  return c.sag;
}

/** 면 하나(세계): 종류, 삼각형 범위, 경계 현(꼭짓점 번호 두 개, 이웃 면, 모서리 처짐), 처짐, 상자 */
interface FaceData {
  f: number;
  kind: string;
  t0: number;
  t1: number;
  chords: Chord[];
  /** 참 면이 삼각형에서 떨어질 수 있는 한도(세계 — 무한대면 모름) */
  sag: number;
  lo: V3;
  hi: V3;
  /** 면 표 식을 세계로(축·점·반지름 둘 — 배율을 곱한 것) */
  ax?: V3;
  org?: V3;
  r1?: number;
  r2?: number;
  /** 평면 단위 법선(세계) */
  n?: V3;
  /**
   * 참 면을 품는 상자(세계): 처짐을 알면 삼각형 상자 ± 처짐, 모르면 해석 곡면의 닫힌 꼴(원기둥·원뿔은 축 방향 범위 — 꼭짓점 ± 경계 현 처짐 — 의 두 끝 원,
   * 구·원환은 곡면 전체). 못 정하면 null
   */
  cbox?: [V3, V3] | null;
  /** 경계 현 처짐의 최댓값 + 반올림(세계) */
  es?: number;
  /** 원기둥·원뿔: 참 면을 품는 두 끝 원(중심·반지름 — 축은 ax) */
  ends?: [[V3, number], [V3, number]];
  /** 삼각형(처음 쓸 때 만든다 — ④) */
  tris?: Tri[];
  /** 원기둥·원뿔(366차 — 꼭짓점이 면 밖일 때, 367차 — 면 위임을 보였을 때도): 테두리 원(경계가 원 모서리와 이음선뿐일 때 — 364차, 아니면 null) */
  rims?: Rim[] | null;
  /**
   * 367차 원뿔: 꼭짓점이 참 면 위면 그 점(테두리 원과 함께 ρ 상한·후보 — apexOn), 면 밖인지 위인지 가르지 못해 테두리 원을 두지 않았으면 null,
   * 면 밖(apexAway)이거나 원뿔이 아니면 없음
   */
  apex?: V3 | null;
  /** 기운 원기둥·원뿔의 ρ 범위(축 H마다 한 번 — 364차 closedRange) */
  rimRange?: { H: Axis; r: [number, number] | null };
}

/** 364차: 원호(세계 — 점 c + X cos t + Y sin t, X·Y는 반지름 길이로 서로 수직, t0 ≤ t ≤ t1) — 원기둥 면의 테두리 원(377차: 타원 호도 — X·Y 길이가 두 반지름) */
export interface Rim {
  c: V3;
  X: V3;
  Y: V3;
  t0: number;
  t1: number;
}

/**
 * 364차: 원호 위 축 H까지 거리 ρ의 최댓값 — 값 v(그 자리 t)와, 원호 어디서도 그보다 크지 않음을 보인 상한 hi(hi − v는 반올림 남짓). 못 보이면 null(점 잣대도).
 * 축에 수직으로 비춘 원은 타원이라 ρ² = q(t) = |u + x cos t + y sin t|²는 2차 삼각 다항식이고 3차 도함수 한도가 닫힌 꼴이다
 * (q‴ = A1 sin t − B1 cos t + 8A2 sin 2t − 8B2 cos 2t → M3 = √(A1² + B1²) + 8√(A2² + B2²)). 이웃보다 작지 않은 표본(한 바퀴 64개)마다 q′ = 0을 뉴턴으로 다듬어
 * 가장 큰 q*를 잡고, 구간마다 두 끝에서 잰 3차 테일러 상한(q + q′s + q″s²/2 + M3 s³/6의 최댓값 — 작은 쪽)이 q* + ε 아래가 될 때까지 반으로 나눈다
 */
export function rimRhoMax(H: Axis, rim: Rim): { v: number; t: number; hi: number } | null {
  const a = H.a;
  if (!a) return null;
  const proj = (v: readonly number[]): V3 => sub(v, [a[0] * dot(v, a), a[1] * dot(v, a), a[2] * dot(v, a)]);
  const u = proj(sub(rim.c, H.o));
  const x = proj(rim.X);
  const y = proj(rim.Y);
  /** t에서 q, q′, q″(w = u + x cos t + y sin t, w″ = u − w) */
  const at = (t: number): [number, number, number] => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const w: V3 = [u[0] + x[0] * c + y[0] * s, u[1] + x[1] * c + y[1] * s, u[2] + x[2] * c + y[2] * s];
    const w1: V3 = [y[0] * c - x[0] * s, y[1] * c - x[1] * s, y[2] * c - x[2] * s];
    return [dot(w, w), 2 * dot(w, w1), 2 * (dot(w1, w1) + dot(w, sub(u, w)))];
  };
  const M3 = (Math.hypot(2 * dot(u, x), 2 * dot(u, y)) + 8 * Math.hypot((dot(x, x) - dot(y, y)) / 2, dot(x, y))) * (1 + 1e-9);
  const S = norm(u) + norm(x) + norm(y);
  const eps = 1e-12 * S * S;
  const lo = Math.min(rim.t0, rim.t1);
  const up = Math.max(rim.t0, rim.t1);
  if (!(up > lo) || !Number.isFinite(up - lo + M3 + S)) return null;
  const n = Math.max(8, Math.ceil((64 * (up - lo)) / (2 * Math.PI)));
  const ts = Array.from({ length: n + 1 }, (_, i) => lo + ((up - lo) * i) / n);
  const { peaks, best, tb } = trigPeaks(at, ts, lo, up);
  if (!capBelow(at, M3, ts, peaks, best + eps)) return null;
  return { v: Math.sqrt(Math.max(0, best)), t: tb, hi: Math.sqrt(Math.max(0, best + 2 * eps)) };
}

/**
 * 364차(369차에 rimRhoMax에서 꺼냄 — 같은 셈): 표본 ts(lo~up) 가운데 이웃보다 작지 않은 것마다 뉴턴(f″ < 0일 때만 — 원호 밖으로 가면 끝에 멈춤)으로 다듬은
 * 극대 자리들과 가장 큰 값·그 자리. at은 t에서 [f, f′, f″]
 */
function trigPeaks(at: (t: number) => [number, number, number], ts: number[], lo: number, up: number): { peaks: number[]; best: number; tb: number } {
  const n = ts.length - 1;
  const qs = ts.map((t) => at(t)[0]);
  let best = -Infinity;
  let tb = lo;
  const peaks: number[] = [];
  for (let i = 0; i <= n; i++) {
    if ((i > 0 && qs[i - 1]! > qs[i]!) || (i < n && qs[i + 1]! > qs[i]!)) continue;
    let t = ts[i]!;
    let [q, g, h] = at(t);
    for (let k = 0; k < 40 && h < 0 && g !== 0; k++) {
      const nt = Math.min(up, Math.max(lo, t - g / h));
      const r = at(nt);
      if (!(r[0] >= q)) break;
      const moved = Math.abs(nt - t);
      t = nt;
      [q, g, h] = r;
      if (moved <= 1e-15 * (1 + Math.abs(t))) break;
    }
    peaks.push(t);
    if (q > best) {
      best = q;
      tb = t;
    }
  }
  return { peaks, best, tb };
}

/**
 * 364차(369차에 rimRhoMax에서 꺼냄 — 같은 셈): ts의 처음~끝에서 f ≤ limit임을 보인다 — 구간마다 두 끝에서 잰 3차 테일러 상한(f + f′s + f″s²/2 + M3 s³/6의
 * 최댓값 — 작은 쪽, M3는 |f‴| 한도)이 limit 아래가 될 때까지 반으로 나눈다(극대 자리 peaks에서 먼저 끊음). 못 보이면 false
 */
function capBelow(at: (t: number) => [number, number, number], M3: number, ts: number[], peaks: number[], limit: number): boolean {
  /** 끝 τ에서 s ∈ [0, w]만큼 간 자리의 상한(q + g s + h s²/2 + M3 s³/6의 최댓값 — g는 가는 쪽 기울기) */
  const from = (q: number, g: number, h: number, w: number): number => {
    const f = (s: number) => q + g * s + (h * s * s) / 2 + (M3 * s * s * s) / 6;
    let m = Math.max(q, f(w));
    const disc = h * h - 2 * M3 * g;
    const s = M3 > 0 ? (disc >= 0 ? (-h - Math.sqrt(disc)) / M3 : NaN) : h < 0 ? -g / h : NaN;
    if (s > 0 && s < w) m = Math.max(m, f(s));
    return m;
  };
  const stack: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i++) stack.push([ts[i]!, ts[i + 1]!]);
  for (let k = 0; stack.length; k++) {
    if (k > 20000) return false;
    const [l, r] = stack.pop()!;
    const p = peaks.find((t) => t > l && t < r);
    if (p !== undefined) {
      stack.push([l, p], [p, r]);
      continue;
    }
    const [ql, gl, hl] = at(l);
    const [qr, gr, hr] = at(r);
    if (Math.min(from(ql, gl, hl, r - l), from(qr, -gr, hr, r - l)) <= limit) continue;
    const m = (l + r) / 2;
    if (!(m > l && m < r)) return false;
    stack.push([l, m], [m, r]);
  }
  return true;
}

/**
 * 377차: 점 p가 원호·타원 rim(c + X cos t + Y sin t — X ⊥ Y) 위인지 — p를 틀에 비춘 매개변수 각 t의 rim 점까지 tol 안
 * (그 점이 rim 위라 p와 곡선 사이 거리의 상한이다)
 */
function nearRim(rim: Rim, p: readonly number[], tol: number): boolean {
  const d = sub(p, rim.c);
  const t = Math.atan2(dot(d, rim.Y) / dot(rim.Y, rim.Y), dot(d, rim.X) / dot(rim.X, rim.X));
  const c = Math.cos(t);
  const s = Math.sin(t);
  return norm([d[0] - rim.X[0] * c - rim.Y[0] * s, d[1] - rim.X[1] * c - rim.Y[1] * s, d[2] - rim.X[2] * c - rim.Y[2] * s]) <= tol;
}

/**
 * 377차: 타원 rim이 원기둥(축 점 o·단위 축 a·반지름 R) 위인지 — 축에 수직으로 비춘 중심이 축 위이고 비춘 X·Y가 직교하며 길이가 R(모두 tol 안)이면
 * 비춘 타원은 축 둘레 반지름 R 원이라 rim 위 점의 축 거리는 R에서 tol 몇 배 안이다(아니면 모서리 정의가 면에서 어긋남 — 틀린 점을 후보로 세움)
 */
function rimOnCylinder(rim: Rim, o: V3, a: V3, R: number, tol: number): boolean {
  const proj = (v: readonly number[]): V3 => sub(v, [a[0] * dot(v, a), a[1] * dot(v, a), a[2] * dot(v, a)]);
  const x = proj(rim.X);
  const y = proj(rim.Y);
  return norm(proj(sub(rim.c, o))) <= tol && Math.abs(norm(x) - R) <= tol && Math.abs(norm(y) - R) <= tol && Math.abs(dot(x, y)) <= tol * R;
}

/**
 * 380차: 타원 rim이 원뿔(축 점 o·단위 축 a·그 점의 반지름 r1·반각의 탄젠트 tn — 반지름 r = r1 + tn · h, h는 o에서 잰 축 높이) 위인지.
 * rim 위 d(t) = c − o + X cos t + Y sin t에서 ρ²(t) = |축에 수직으로 비춘 d|²와 r(t)² = (k0 + k1 cos t + k2 sin t)²는 2차 삼각 다항식이라
 * F = ρ² − r² = A0 + A1 cos t + B1 sin t + A2 cos 2t + B2 sin 2t이고 |F| ≤ |A0| + √(A1² + B1²) + √(A2² + B2²) =: Fmax.
 * r의 최솟값 rmin = k0 − √(k1² + k2²)가 양수면(한쪽 원뿔 — 꼭짓점을 지나지 않음) |ρ − r| = |F| / (ρ + r) ≤ Fmax / rmin이라, Fmax ≤ tol · rmin이면
 * rim 위 모든 점의 축 거리가 그 높이의 원뿔 반지름에서 tol 안이다(아니면 모서리 정의가 면에서 어긋남 — 틀린 점을 후보로 세움)
 */
function rimOnCone(rim: Rim, o: V3, a: V3, r1: number, tn: number, tol: number): boolean {
  const proj = (v: readonly number[]): V3 => sub(v, [a[0] * dot(v, a), a[1] * dot(v, a), a[2] * dot(v, a)]);
  const d = sub(rim.c, o);
  const u = proj(d);
  const x = proj(rim.X);
  const y = proj(rim.Y);
  const k0 = r1 + tn * dot(d, a);
  const k1 = tn * dot(rim.X, a);
  const k2 = tn * dot(rim.Y, a);
  const A0 = dot(u, u) + (dot(x, x) + dot(y, y)) / 2 - k0 * k0 - (k1 * k1 + k2 * k2) / 2;
  const A1 = 2 * dot(u, x) - 2 * k0 * k1;
  const B1 = 2 * dot(u, y) - 2 * k0 * k2;
  const A2 = (dot(x, x) - dot(y, y)) / 2 - (k1 * k1 - k2 * k2) / 2;
  const B2 = dot(x, y) - k1 * k2;
  const rmin = k0 - Math.hypot(k1, k2);
  return rmin > 0 && Math.abs(A0) + Math.hypot(A1, B1) + Math.hypot(A2, B2) <= tol * rmin;
}

/** 축 a에 수직인 반지름 r 원(중심 c)을 품는 상자 */
function circleBox(c: V3, a: V3, r: number): [V3, V3] {
  const e = a.map((x) => r * Math.sqrt(Math.max(0, 1 - x * x))) as V3;
  return [
    [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
    [c[0] + e[0], c[1] + e[1], c[2] + e[2]],
  ];
}
const joinBox = (p: [V3, V3], q: [V3, V3]): [V3, V3] => [
  [Math.min(p[0][0], q[0][0]), Math.min(p[0][1], q[0][1]), Math.min(p[0][2], q[0][2])],
  [Math.max(p[1][0], q[1][0]), Math.max(p[1][1], q[1][1]), Math.max(p[1][2], q[1][2])],
];

/** 부품 하나: 그물, 세계 꼭짓점, 면들 */
interface PartData {
  mesh: Mesh3d;
  W: Float64Array;
  faces: FaceData[];
  /** 꼭짓점 float32 반올림이 세계에서 옮길 수 있는 한도 */
  round: number;
  /** 모서리 처짐을 모르는 경계 현의 까닭별 수(진단) */
  misses: Record<string, number>;
}

/** 그물 자리 변환이 균등 배율(회전·거울·이동 포함)이면 그 배율, 아니면 null */
function uniformScale(mesh: Mesh3d): number | null {
  const m = mesh.matrix;
  if (!m) return 1;
  const c = [0, 1, 2].map((j) => [m[j * 4]!, m[j * 4 + 1]!, m[j * 4 + 2]!]);
  const n = c.map(norm);
  const k = n[0]!;
  const tol = 1e-9 * k;
  if (!(k > 0) || Math.abs(n[1]! - k) > tol || Math.abs(n[2]! - k) > tol) return null;
  if (Math.abs(dot(c[0]!, c[1]!)) > tol * k || Math.abs(dot(c[1]!, c[2]!)) > tol * k || Math.abs(dot(c[0]!, c[2]!)) > tol * k) return null;
  return k;
}

const linear = (mesh: Mesh3d, v: readonly number[]): V3 => {
  const m = mesh.matrix;
  return m ? [m[0]! * v[0]! + m[4]! * v[1]! + m[8]! * v[2]!, m[1]! * v[0]! + m[5]! * v[1]! + m[9]! * v[2]!, m[2]! * v[0]! + m[6]! * v[1]! + m[10]! * v[2]!] : [v[0]!, v[1]!, v[2]!];
};

/** 축 둘레 각 차이의 최댓값(삼각형 세 꼭짓점 — π를 넘으면 π) */
function spanAbout(o: V3, a: V3, p: V3[]): number {
  const e = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
  const f1 = unit(e)!;
  const f2 = cross(a, f1);
  const ang = p.map((v) => Math.atan2(dot(sub(v, o), f2), dot(sub(v, o), f1)));
  let m = 0;
  for (let i = 0; i < ang.length; i++)
    for (let j = i + 1; j < ang.length; j++) {
      let d = Math.abs(ang[i]! - ang[j]!);
      if (d > Math.PI) d = 2 * Math.PI - d;
      m = Math.max(m, d);
    }
  return m;
}

/** 시계(ms): 동기로 돌면 performance.now, 시간 조각으로 나눠 돌면 쉰 틈을 뺀 시계(sliced) */
export type Now = () => number;
const clock: Now = () => performance.now();

/** 이만큼 일할 때마다 한 번 쉴 틈을 준다(조각 운전기가 시간을 본다 — 결과에는 상관없다) */
const TICK = 1024;

/**
 * 부품 자료 만들기(면 표·모서리 표가 있는 그물). 면 표가 모든 삼각형을 덮지 않거나 자리 변환이 균등 배율이 아니면 null.
 * 처짐은 머리글 규칙대로(모르면 무한대). 46차: 일 사이사이 쉴 틈(yield)을 주는 생성기 — 한도는 now로 본다
 */
function* partSteps(mesh: Mesh3d, fx: SnapFaceIndex, ex: SnapEdgeIndex | null, deadline: number, now: Now): Generator<void, PartData | null, void> {
  const ti = fx.tableOf.get(mesh.id);
  const table: StepFaceTable | undefined = ti === undefined ? undefined : fx.tables[ti];
  const k = uniformScale(mesh);
  const I = mesh.indices;
  const P = mesh.positions;
  if (!table || !k || !I) return null;
  const nf = table.kinds.length;
  if (table.triStart[nf] !== I.length / 3) return null;
  const nv = P.length / 3;
  const W = new Float64Array(P.length);
  let big = 0;
  for (let i = 0; i < nv; i++) {
    const w = toWorld(mesh, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    W[i * 3] = w[0];
    W[i * 3 + 1] = w[1];
    W[i * 3 + 2] = w[2];
    big = Math.max(big, Math.abs(P[i * 3]!), Math.abs(P[i * 3 + 1]!), Math.abs(P[i * 3 + 2]!));
    if (i % TICK === TICK - 1) yield;
  }
  // float32 꼭짓점은 참 꼭짓점에서 반올림만큼(상대 2⁻²⁴) — 세계로 배율
  const round = 2 * big * 2 ** -24 * k * Math.sqrt(3);
  // 같은 좌표 꼭짓점을 한 번호로
  const canon = new Int32Array(nv);
  const seen = new Map<string, number>();
  for (let i = 0; i < nv; i++) {
    const key = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
    const c = seen.get(key);
    if (c === undefined) seen.set(key, (canon[i] = i));
    else canon[i] = c;
    if (i % TICK === TICK - 1) yield;
  }
  if (now() > deadline) return null;
  const ekey = (a: number, b: number) => (canon[a]! < canon[b]! ? canon[a]! * nv + canon[b]! : canon[b]! * nv + canon[a]!);
  // 모서리 표: 윤곽선 토막 → (모서리, 꺾은선 안 토막 번호)
  const segEdge = new Map<number, [number, number]>();
  const eti = ex?.tableOf.get(mesh.id);
  const etab = eti === undefined ? undefined : ex!.tables[eti];
  const E = mesh.edges;
  let work = 0;
  if (etab && E) {
    const vid = (o: number): number => seen.get(`${E[o]},${E[o + 1]},${E[o + 2]}`) ?? -1;
    for (let e = 0; e + 1 < etab.segStart.length; e++)
      for (let s = etab.segStart[e]!; s < etab.segStart[e + 1]!; s++) {
        const a = vid(s * 6);
        const b = vid(s * 6 + 3);
        if (a >= 0 && b >= 0 && a !== b) segEdge.set(ekey(a, b), [e, s - etab.segStart[e]!]);
        if (++work % TICK === 0) yield;
      }
  }
  const misses: Record<string, number> = {};
  const miss = (why: string): number => ((misses[why] = (misses[why] ?? 0) + 1), Infinity);
  /** 경계 현(꼭짓점 a–b)의 모서리 처짐(그물 좌표 — 모르면 무한대) */
  const chordSag = (a: number, b: number): number => {
    const L = Math.hypot(P[a * 3]! - P[b * 3]!, P[a * 3 + 1]! - P[b * 3 + 1]!, P[a * 3 + 2]! - P[b * 3 + 2]!);
    const se = segEdge.get(ekey(a, b));
    if (!se || !etab || !E) return miss('nomatch');
    edge = se[0];
    const kind = ex!.kinds[etab.kinds[se[0]]!] ?? '';
    if (kind === 'line') return 0;
    if (kind !== 'circle' && kind !== 'ellipse' && kind !== 'bspline') return miss(kind);
    const arc = edgeArc(E, etab, se[0], ex!.kinds);
    if (arc?.def.kind === 'bspline') {
      // B-스플라인: 그 토막 매개변수 구간에 닿는 조절점들의 볼록 껍질 안(가중치가 모두 양수일 때) — 현까지 거리의 최댓값
      const pa: V3 = [P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!];
      const pb: V3 = [P[b * 3]!, P[b * 3 + 1]!, P[b * 3 + 2]!];
      const cp = bsplineCtrlFor(arc.def, arc.param(se[1]), arc.param(se[1] + 1));
      if (!cp) return miss('bspline');
      dev = { cp: cp.map((q) => toWorld(mesh, q[0], q[1], q[2])) };
      return cp.reduce((m, q) => Math.max(m, segDist(q, pa, pb)), 0);
    }
    if (!arc?.conic) return miss('noarc');
    // 그 토막이 덮는 매개변수 각이 반 바퀴보다 작아야 작은 호
    if (!(Math.abs(arc.param(se[1] + 1) - arc.param(se[1])) < Math.PI)) return miss('bigarc');
    const { a: ra, b: rb, X, Y } = arc.conic;
    const cn = unit(linear(mesh, cross(X, Y)));
    if (cn) dev = { n: cn };
    const rmin = Math.min(ra, rb) ** 2 / Math.max(ra, rb);
    return sagitta(rmin, L);
  };
  /** 마지막 chordSag의 곡선 자리(세계): 원·타원은 곡선 평면 법선(호는 그 평면 안), B-스플라인은 그 토막을 품는 조절점 */
  let dev: { n?: V3; cp?: V3[] } | null = null;
  /** 마지막 chordSag가 맞춘 모서리 표 번호(못 맞추면 −1 — 364차 테두리 원) */
  let edge = -1;
  // 면마다 경계 현(그 면 삼각형에서 한 번 쓰인 변)
  const owner = new Map<number, number[]>();
  const faces: FaceData[] = [];
  for (let f = 0; f < nf; f++) {
    const t0 = table.triStart[f]!;
    const t1 = table.triStart[f + 1]!;
    // 삼각형이 없는 면(삼각화에 실패한 면)은 어디 있는지 몰라 받지 않는다
    if (!(t1 > t0)) return null;
    const count = new Map<number, [number, number, number]>();
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let t = t0; t < t1; t++) {
      for (let c = 0; c < 3; c++) {
        const a = I[t * 3 + c]!;
        const b = I[t * 3 + ((c + 1) % 3)]!;
        const kk = ekey(a, b);
        const was = count.get(kk);
        count.set(kk, was ? [was[0], was[1], was[2] + 1] : [a, b, 1]);
        for (let q = 0; q < 3; q++) {
          lo[q] = Math.min(lo[q]!, W[a * 3 + q]!);
          hi[q] = Math.max(hi[q]!, W[a * 3 + q]!);
        }
      }
      if (++work % TICK === 0) yield;
    }
    const chords: FaceData['chords'] = [];
    for (const [kk, [a, b, n]] of count)
      if (n === 1) {
        dev = null;
        edge = -1;
        const sag = chordSag(a, b) * k;
        const cd = dev as { n?: V3; cp?: V3[] } | null;
        const ch: Chord = cd ? { a, b, nb: -1, sag, dev: cd } : { a, b, nb: -1, sag };
        if (edge >= 0) ch.e = edge;
        chords.push(ch);
        const o = owner.get(kk);
        if (o) o.push(f);
        else owner.set(kk, [f]);
        if (++work % TICK === 0) yield;
      }
    const kind = fx.kinds[table.kinds[f]!] ?? '';
    const p = table.params.subarray(f * 8, f * 8 + 8);
    const fd: FaceData = { f, kind, t0, t1, chords, sag: Infinity, lo, hi };
    if (kind !== 'plane' && kind !== '') {
      const ax = unit(linear(mesh, [p[2]!, p[3]!, p[4]!]));
      if (ax) {
        fd.ax = ax;
        fd.org = toWorld(mesh, p[5]!, p[6]!, p[7]!);
        fd.r1 = p[0]! * k;
        fd.r2 = kind === 'cone' ? p[1]! : p[1]! * k;
      }
    }
    faces.push(fd);
    if (now() > deadline) return null;
  }
  // 이웃 면
  for (const fd of faces)
    for (const c of fd.chords) {
      const o = owner.get(ekey(c.a, c.b));
      const nb = o?.find((g) => g !== fd.f);
      if (nb !== undefined) c.nb = nb;
      if (++work % TICK === 0) yield;
    }
  // 처짐
  const v = (i: number): V3 => [W[i * 3]!, W[i * 3 + 1]!, W[i * 3 + 2]!];
  for (const fd of faces) {
    const edge = fd.chords.reduce((m, c) => Math.max(m, c.sag), 0);
    let surf = 0;
    if (fd.kind === 'plane') {
      // 평면 법선: 가장 큰 삼각형
      let best = 0;
      for (let t = fd.t0; t < fd.t1; t++) {
        const n = cross(sub(v(I[t * 3 + 1]!), v(I[t * 3]!)), sub(v(I[t * 3 + 2]!), v(I[t * 3]!)));
        const l = norm(n);
        if (l > best) {
          best = l;
          fd.n = unit(n)!;
        }
        if (++work % TICK === 0) yield;
      }
    } else if (fd.ax && fd.org && (fd.kind === 'cylinder' || fd.kind === 'cone' || fd.kind === 'torus' || fd.kind === 'sphere')) {
      for (let t = fd.t0; t < fd.t1 && surf < Infinity; t++) {
        if (++work % TICK === 0) yield;
        const tri = [v(I[t * 3]!), v(I[t * 3 + 1]!), v(I[t * 3 + 2]!)];
        if (fd.kind === 'sphere') {
          const n = unit(cross(sub(tri[1]!, tri[0]!), sub(tri[2]!, tri[0]!)));
          surf = Math.max(surf, n ? fd.r1! - Math.abs(dot(sub(tri[0]!, fd.org), n)) : 0);
          continue;
        }
        const rads = tri.map((x) => {
          const d = sub(x, fd.org!);
          return norm(sub(d, [fd.ax![0] * dot(d, fd.ax!), fd.ax![1] * dot(d, fd.ax!), fd.ax![2] * dot(d, fd.ax!)]));
        });
        // 367차: 원뿔 꼭짓점 정점(축 위 — 반올림 안)은 축 둘레 각이 없어(삼각형의 두 변이 거기서 만나는 모선) 덮는 각에서 뺀다 — 예전에는 그 각이 반올림 잡음이라 처짐을 모름
        const span = spanAbout(fd.org, fd.ax, fd.kind === 'cone' ? tri.filter((_, i) => rads[i]! > round) : tri);
        if (!(span < Math.PI * 0.75)) {
          surf = Infinity;
          break;
        }
        const g = 1 - Math.cos(span / 2);
        const rmax = Math.max(...rads);
        if (fd.kind === 'cylinder') surf = Math.max(surf, fd.r1! * g);
        else if (fd.kind === 'cone') surf = Math.max(surf, rmax * g + (rmax - Math.min(...rads)) * g);
        else {
          // 원환: 큰 원 둘레 각과 관 둘레 각(관 중심 원에서 잰 각). 방추형의 레몬 쪽 면은 R이 음수(면 표 — 362차: 관 중심이 축 너머)라
          // 관 각을 그 중심에서 재고 축에서 가장 먼 거리가 R + r(= r − |R|)이다
          const R = fd.r1!;
          const phis = tri.map((x, i) => Math.atan2(dot(sub(x, fd.org!), fd.ax!), rads[i]! - R));
          let dphi = 0;
          for (let i = 0; i < 3; i++)
            for (let j = i + 1; j < 3; j++) {
              let d = Math.abs(phis[i]! - phis[j]!);
              if (d > Math.PI) d = 2 * Math.PI - d;
              dphi = Math.max(dphi, d);
            }
          if (!(dphi < Math.PI * 0.75)) {
            surf = Infinity;
            break;
          }
          surf = Math.max(surf, (R + fd.r2!) * g + fd.r2! * (1 - Math.cos(dphi / 2)));
        }
      }
    } else surf = Infinity;
    fd.sag = (fd.kind === 'plane' ? edge : 2 * surf + edge) + round;
    fd.es = edge + round;
    fd.cbox = faceBox(fd);
    if (++work % TICK === 0) yield;
  }
  // 364차: 원기둥 면의 테두리 원(366차: 원뿔 면도)
  for (const fd of faces) if ((fd.kind === 'cylinder' || fd.kind === 'cone') && fd.ax) fd.rims = rimsOf(fd);
  return { mesh, W, faces, round, misses };

  /**
   * 원기둥 면의 테두리 원(세계 — FaceData.rims): 경계 현이 모두 원 모서리이거나, 두 끝이 원 모서리 현의 꼭짓점인 곧은 모서리(이음선 — ρ는 선분 위 볼록이라
   * 끝에서 가장 크고 그 끝은 원 위)일 때. 다른 모서리가 있거나 원 정의가 없으면 null. 377차: 원기둥 면은 타원 모서리도(원기둥 위이고 정점이 타원 위일 때만). 380차: 원뿔 면도(원뿔 위 · 한쪽 원뿔이고 정점이 타원 위일 때만)
   */
  function rimsOf(fd: FaceData): Rim[] | null {
    if (!etab || !E) return null;
    const out: Rim[] = [];
    const seen = new Set<number>();
    const ends = new Set<number>();
    const lines: Chord[] = [];
    for (const c of fd.chords) {
      if (c.e === undefined) return null;
      const kind = ex!.kinds[etab.kinds[c.e]!] ?? '';
      if (kind === 'line') {
        lines.push(c);
        continue;
      }
      // 377차: 원기둥 면은 타원 모서리도(비스듬히 자른 끝 — 모서리 표의 타원 정의 그대로)
      // 380차: 원뿔 면도(비스듬히 자른 원뿔대 끝 — 원뿔의 평면 단면 타원)
      const ell = kind === 'ellipse' && (fd.kind === 'cylinder' || fd.kind === 'cone');
      const arc = kind === 'circle' || ell ? edgeArc(E, etab, c.e, ex!.kinds) : null;
      if (!arc?.conic || arc.def.kind !== (ell ? 'ellipse' : 'circle')) return null;
      ends.add(canon[c.a]!);
      ends.add(canon[c.b]!);
      if (seen.has(c.e)) continue;
      seen.add(c.e);
      const { X, Y, a: ra, b: rb } = arc.conic;
      const T0 = arc.param(0);
      const T1 = arc.param(arc.n);
      // 두 끝 매개변수를 기록에서 받지 못한 원호는 윤곽선 꼭짓점(float32) 각이라 그 반올림만큼 넓힌다(한 바퀴는 그대로 — 타원은 짧은 반지름으로 나눔)
      const known = arc.def.ta !== undefined && arc.def.tb !== undefined;
      const wide = known || Math.abs(T1 - T0) >= 2 * Math.PI - 1e-12 ? 0 : (4 * big * 2 ** -24) / Math.min(ra, rb);
      const ctr = arc.def.center;
      const rim: Rim = {
        c: toWorld(mesh, ctr[0], ctr[1], ctr[2]),
        X: linear(mesh, [X[0] * ra, X[1] * ra, X[2] * ra]),
        Y: linear(mesh, [Y[0] * rb, Y[1] * rb, Y[2] * rb]),
        t0: Math.min(T0, T1) - wide,
        t1: Math.max(T0, T1) + wide,
      };
      // 377차: 타원은 원기둥 위이고(rimOnCylinder) 이 면 경계 현의 끝 정점(그 모서리)이 모두 타원 위(반올림 안)일 때만 — 아니면 모서리 정의와 면·그물이 어긋남
      // 380차: 원뿔 면 타원은 rimOnCone(원뿔 위 · 한쪽 원뿔) — 꼭짓점 판정은 그대로(apexOn은 테두리가 모두 같은 축 원일 때만이라 타원이 끼면 apexAway일 때만 받음)
      const on = ell && (fd.kind === 'cone' ? rimOnCone(rim, fd.org!, fd.ax!, fd.r1!, Math.tan(fd.r2!), round) : rimOnCylinder(rim, fd.org!, fd.ax!, fd.r1!, round));
      if (ell && !(on && fd.chords.every((d) => d.e !== c.e || (nearRim(rim, v(d.a), round) && nearRim(rim, v(d.b), round))))) return null;
      out.push(rim);
    }
    // 367차: 원뿔은 이음선이 꼭짓점 정점(q에서 반올림 안)에서 끝나도 된다
    const tn = fd.kind === 'cone' ? Math.tan(fd.r2!) : 0;
    const h = tn === 0 ? NaN : -fd.r1! / tn;
    const q: V3 | null = Number.isFinite(h) ? [fd.org![0] + fd.ax![0] * h, fd.org![1] + fd.ax![1] * h, fd.org![2] + fd.ax![2] * h] : null;
    const end = (i: number): boolean => ends.has(canon[i]!) || (!!q && norm(sub(v(i), q)) <= round);
    if (!out.length || !lines.every((c) => end(c.a) && end(c.b))) return null;
    // 366차: 원뿔은 꼭짓점이 면 밖일 때만(모선 토막이 꼭짓점에서 끝나면 그 끝은 경계가 아니다). 367차: 꼭짓점이 참 면 위임을 보이면 테두리 원과 꼭짓점을 함께
    if (fd.kind !== 'cone' || apexAway(fd)) return out;
    fd.apex = q && apexOn(fd, out, seen, ends, lines, q) ? q : null;
    return fd.apex ? out : null;
  }

  /**
   * 367차: 원뿔 면 fd의 꼭짓점 q가 참 면 위인지(확실할 때만 true). 테두리 원(rims)이 모두 원뿔과 같은 축(원 평면이 축에 수직·중심이 축 위·반지름이 그 높이의 원뿔
   * 반지름)이고 한쪽 원뿔에만 있으면, q에서 나가는 일반 모선(원호 끝·이음선 각이 아닌 각)은 그 각을 덮는 원마다 한 번 가로지른다. 면은 유한이라 모선의 먼 끝은 면 밖이고
   * 원을 지날 때마다 안팎이 바뀌므로, 끊는 각들 사이 부채꼴 하나에서라도 덮는 원 수가 홀수면 q 둘레의 그 부채꼴이 면 안 — 면은 닫힌 집합이라 q도 면 위다
   * (반쪽 원뿔 면처럼 부채꼴마다 다를 수 있다). 더해 면 삼각형 정점 하나가 q(반올림 안 — 삼각화의 극점)여야 하고, 테두리 원(rimEdges)·곧은 모서리가 아닌 모서리의
   * 점(테두리 원 정점 ends는 뺌)이 면 가까이(처짐 + 반올림 안) 오지 않아야 한다(참 면 경계 위 점은 면 삼각형에서 처짐 안 — 삼각화가 아주 작은 원을 극점으로 접어
   * 경계 현에 없는 모서리가 있으면 홀짝이 틀린다). lines는 이음선 현(모선 — 그 각도 끊는다)
   */
  function apexOn(fd: FaceData, rims: Rim[], rimEdges: Set<number>, ends: Set<number>, lines: Chord[], q: V3): boolean {
    let pole = false;
    for (let t = fd.t0; t < fd.t1 && !pole; t++) for (let c = 0; c < 3; c++) if (norm(sub(v(I![t * 3 + c]!), q)) <= round) pole = true;
    const s = fd.sag + round;
    if (!pole || !Number.isFinite(s) || !etab || !E) return false;
    for (let e = 0; e + 1 < etab.segStart.length; e++) {
      if (rimEdges.has(e) || ex!.kinds[etab.kinds[e]!] === 'line') continue;
      for (let k = etab.segStart[e]! * 6; k < etab.segStart[e + 1]! * 6; k += 3) {
        const at = seen.get(`${E[k]},${E[k + 1]},${E[k + 2]}`);
        if (at !== undefined && ends.has(canon[at]!)) continue;
        const p = toWorld(mesh, E[k]!, E[k + 1]!, E[k + 2]!);
        if ([0, 1, 2].some((i) => p[i]! < fd.lo[i]! - s || p[i]! > fd.hi[i]! + s)) continue;
        for (let t = fd.t0; t < fd.t1; t++) if (pointTri(p, v(I![t * 3]!), v(I![t * 3 + 1]!), v(I![t * 3 + 2]!)) <= s) return false;
      }
    }
    const a = fd.ax!;
    const tn = Math.abs(Math.tan(fd.r2!));
    const ref = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const f1 = unit(ref)!;
    const f2 = cross(a, f1);
    const ang = (p: readonly number[]): number => Math.atan2(dot(sub(p, q), f2), dot(sub(p, q), f1));
    const full = (c: Rim): boolean => c.t1 - c.t0 >= 2 * Math.PI - 1e-12;
    const cuts: number[] = [];
    let side = 0;
    for (const c of rims) {
      const ra = norm(c.X);
      const d = sub(c.c, q);
      const h = dot(d, a);
      const tol = 1e-6 * (ra + Math.abs(h));
      const n = unit(cross(c.X, c.Y));
      const off = norm(sub(d, [a[0] * h, a[1] * h, a[2] * h]));
      if (!n || norm(cross(n, a)) > 1e-6 || off > tol || Math.abs(ra - Math.abs(h) * tn) > tol || Math.abs(norm(c.Y) - ra) > tol || Math.abs(dot(c.X, c.Y)) > tol * ra) return false;
      // 한쪽 원뿔: 원 중심이 모두 꼭짓점의 같은 쪽
      const sg = Math.sign(h);
      if (!sg || (side && sg !== side)) return false;
      side = sg;
      if (!full(c)) for (const t of [c.t0, c.t1]) cuts.push(ang([0, 1, 2].map((i) => c.c[i]! + c.X[i]! * Math.cos(t) + c.Y[i]! * Math.sin(t))));
    }
    for (const l of lines) for (const i of [l.a, l.b]) if (norm(sub(v(i), q)) > round) cuts.push(ang(v(i)));
    // 부채꼴마다 가운데 각(끊는 각이 없으면 한 바퀴가 한 부채꼴 — 각 0)
    const mids: number[] = cuts.length ? [] : [0];
    cuts.sort((x, y) => x - y);
    for (let i = 0; i < cuts.length; i++) {
      const hi = i + 1 < cuts.length ? cuts[i + 1]! : cuts[0]! + 2 * Math.PI;
      if (hi - cuts[i]! > 1e-6) mids.push((hi + cuts[i]!) / 2);
    }
    // 각 th 쪽 원 위 점의 원 매개변수(X·Y는 축에 수직인 같은 길이의 직교 짝)가 원호 안인 원 수가 홀수인 부채꼴이 있는지
    return mids.some((th) => {
      const w: V3 = [f1[0] * Math.cos(th) + f2[0] * Math.sin(th), f1[1] * Math.cos(th) + f2[1] * Math.sin(th), f1[2] * Math.cos(th) + f2[2] * Math.sin(th)];
      let hits = 0;
      for (const c of rims) {
        const t = Math.atan2(dot(w, c.Y), dot(w, c.X));
        if (full(c) || c.t0 + ((((t - c.t0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) <= c.t1) hits++;
      }
      return hits % 2 === 1;
    });
  }

  /**
   * 366차: 원뿔 면 fd의 꼭짓점이 참 면 밖인지 — 참 면은 그 면 삼각형에서 처짐(fd.sag) 안이라, 꼭짓점이 삼각형 상자 ± 처짐 밖이거나 삼각형마다 처짐보다 멀면 밖.
   * 반각의 탄젠트가 0이면(원기둥 꼴) 꼭짓점이 없다. 처짐을 모르면 false
   */
  function apexAway(fd: FaceData): boolean {
    const tn = Math.tan(fd.r2!);
    if (tn === 0) return true;
    const s = fd.sag;
    const h = -fd.r1! / tn;
    const q: V3 = [fd.org![0] + fd.ax![0] * h, fd.org![1] + fd.ax![1] * h, fd.org![2] + fd.ax![2] * h];
    if (!Number.isFinite(s) || !q.every(Number.isFinite)) return false;
    if ([0, 1, 2].some((i) => q[i]! < fd.lo[i]! - s || q[i]! > fd.hi[i]! + s)) return true;
    for (let t = fd.t0; t < fd.t1; t++) if (pointTri(q, v(I![t * 3]!), v(I![t * 3 + 1]!), v(I![t * 3 + 2]!)) <= s) return false;
    return true;
  }

  /** 참 면을 품는 상자(FaceData.cbox). 원기둥·원뿔은 두 끝 원(FaceData.ends)도 남긴다 */
  function faceBox(fd: FaceData): [V3, V3] | null {
    const s = fd.sag;
    let box: [V3, V3] | null = Number.isFinite(s) ? [sub(fd.lo, [s, s, s]), [fd.hi[0] + s, fd.hi[1] + s, fd.hi[2] + s]] : null;
    if (!fd.ax || !fd.org || fd.r1 === undefined) return box;
    const a = fd.ax;
    const o = fd.org;
    if (fd.kind === 'sphere') return box ?? [sub(o, [fd.r1, fd.r1, fd.r1]), [o[0] + fd.r1, o[1] + fd.r1, o[2] + fd.r1]];
    if (fd.kind === 'torus') {
      const e = a.map((x) => (fd.r1! + fd.r2!) * Math.sqrt(Math.max(0, 1 - x * x)) + fd.r2! * Math.abs(x)) as V3;
      return box ?? [sub(o, e), [o[0] + e[0], o[1] + e[1], o[2] + e[2]]];
    }
    if (fd.kind !== 'cylinder' && fd.kind !== 'cone') return box;
    // 원기둥·원뿔 위 축 방향 좌표는 면 안에서 극값이 없어(곡면 위 기울기가 0이 아님) 경계 위 — 꼭짓점 범위와, 경계 현마다 참 모서리가
    // 축 방향으로 벗어날 수 있는 만큼(chordSlack — 축에 수직인 원은 0). 면은 그 두 높이의 끝 원을 잇는 볼록 껍질 안이다
    let h0 = Infinity;
    let h1 = -Infinity;
    for (let t = fd.t0; t < fd.t1; t++)
      for (let c = 0; c < 3; c++) {
        const h = dot(sub(v(I![t * 3 + c]!), o), a);
        h0 = Math.min(h0, h);
        h1 = Math.max(h1, h);
      }
    for (const c of fd.chords) {
      const A = v(c.a);
      const B = v(c.b);
      const s = chordSlack(c, a, A, B);
      if (!Number.isFinite(s)) return box;
      h0 = Math.min(h0, Math.min(dot(sub(A, o), a), dot(sub(B, o), a)) - s);
      h1 = Math.max(h1, Math.max(dot(sub(A, o), a), dot(sub(B, o), a)) + s);
    }
    h0 -= round;
    h1 += round;
    const tn = fd.kind === 'cone' ? Math.tan(fd.r2!) : 0;
    const end = (h: number): [V3, number] => [[o[0] + a[0] * h, o[1] + a[1] * h, o[2] + a[2] * h], Math.max(0, fd.r1! + h * tn)];
    fd.ends = [end(h0), end(h1)];
    const cb = joinBox(circleBox(fd.ends[0][0], a, fd.ends[0][1]), circleBox(fd.ends[1][0], a, fd.ends[1][1]));
    // 둘 다 있으면 겹친 곳(둘 다 참 면을 품는다)
    if (!box) return cb;
    box = [
      [Math.max(box[0][0], cb[0][0]), Math.max(box[0][1], cb[0][1]), Math.max(box[0][2], cb[0][2])],
      [Math.min(box[1][0], cb[1][0]), Math.min(box[1][1], cb[1][1]), Math.min(box[1][2], cb[1][2])],
    ];
    return box;
  }
}

/**
 * 참 면을 품는 볼록 집합 위에서 n·(x − q)의 범위(평면 짝 — 면이 평면 한쪽에 있으면 그 평면까지가 하한).
 * 원기둥·원뿔은 두 끝 원, 구·원환은 중심에서 닫힌 꼴, 평면은 꼭짓점 ± 경계 현 처짐, 그 밖은 상자 꼭짓점. 못 정하면 null
 */
function signedRange(p: PartData, fd: FaceData, n: V3, q: V3): [number, number] | null {
  if (fd.ends && fd.ax) {
    const ext = Math.sqrt(Math.max(0, 1 - dot(n, fd.ax) ** 2));
    const s = fd.ends.map(([c, r]) => [dot(n, sub(c, q)) - r * ext, dot(n, sub(c, q)) + r * ext]);
    return [Math.min(s[0]![0]!, s[1]![0]!), Math.max(s[0]![1]!, s[1]![1]!)];
  }
  if (fd.org && fd.r1 !== undefined && (fd.kind === 'sphere' || fd.kind === 'torus')) {
    const s = dot(n, sub(fd.org, q));
    const e = fd.kind === 'sphere' ? fd.r1 : (fd.r1 + fd.r2!) * Math.sqrt(Math.max(0, 1 - dot(n, fd.ax!) ** 2)) + fd.r2! * Math.abs(dot(n, fd.ax!));
    return [s - e, s + e];
  }
  if (fd.kind === 'plane') {
    // 삼각형(꼭짓점) 범위와 경계 현마다 참 모서리가 n 쪽으로 벗어날 수 있는 만큼(평면 안 원·타원은 그 평면 법선 쪽으로 0)
    const I = p.mesh.indices!;
    const at = (i: number): V3 => [p.W[i * 3]!, p.W[i * 3 + 1]!, p.W[i * 3 + 2]!];
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = fd.t0; t < fd.t1; t++)
      for (let c = 0; c < 3; c++) {
        const s = dot(n, sub(at(I[t * 3 + c]!), q));
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
      }
    let ok = true;
    for (const c of fd.chords) {
      const A = at(c.a);
      const B = at(c.b);
      const s = chordSlack(c, n, A, B);
      if (!Number.isFinite(s)) ok = false;
      lo = Math.min(lo, Math.min(dot(n, sub(A, q)), dot(n, sub(B, q))) - s);
      hi = Math.max(hi, Math.max(dot(n, sub(A, q)), dot(n, sub(B, q))) + s);
    }
    if (ok) return [lo - p.round, hi + p.round];
  }
  const b = fd.cbox;
  if (!b) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (let c = 0; c < 8; c++) {
    const s = dot(n, sub([b[c & 1][0], b[(c >> 1) & 1][1], b[(c >> 2) & 1][2]], q));
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return [lo, hi];
}

/** 면 표 식으로 본 그 면의 ρ 범위(닫힌 꼴 — 축이 H에 나란한 원기둥·원뿔·원환, 구). 못 정하면 null */
function closedRange(fd: FaceData, H: Axis, W: Float64Array, I: Uint32Array): [number, number] | null {
  if (!fd.ax || !fd.org || fd.r1 === undefined) return null;
  // 368차: 원뿔 구멍 잣대(ρ′)
  if (H.k) return gaugeRange(fd, H, W, I);
  const e = rho(H, fd.org);
  // 363차: 점 잣대(구 소켓 중심)면 구면만 닫힌 꼴 [|e − r|, e + r](소켓 자신은 [R, R]) — 다른 곡면은 삼각형 범위로
  if (!H.a) return fd.kind === 'sphere' ? [Math.abs(e - fd.r1), e + fd.r1] : null;
  if (fd.kind === 'sphere') return [Math.max(0, e - fd.r1), e + fd.r1];
  // 364차: 기운 원기둥은 테두리 원의 최댓값 상한까지(아래 끝은 예전 길처럼 삼각형 범위 − 처짐). 366차: 기운 원뿔도(테두리 원이 있을 때 — 꼭짓점이 면 밖, 367차: 면 위임을 보였을 때도)
  if (norm(cross(fd.ax, H.a)) > 1e-9) return fd.kind === 'cylinder' || fd.kind === 'cone' ? tiltRange(fd, H, W, I) : null;
  if (fd.kind === 'cylinder') return [Math.abs(fd.r1 - e), fd.r1 + e];
  // 원환: 레몬 쪽 면(큰 반지름 음수 — 362차)은 [0, r − |R|](예전에는 사과 쪽 R + r까지로 잡아 구멍 안 레몬을 받지 못했다)
  if (fd.kind === 'torus') return [Math.max(0, fd.r1 - fd.r2! - e), fd.r1 + fd.r2! + e];
  if (fd.kind === 'cone') {
    // 면 높이 범위(꼭짓점 — 처짐만큼 넓힘)에서 반지름 r1 + h tan(반각)
    let h0 = Infinity;
    let h1 = -Infinity;
    for (let t = fd.t0; t < fd.t1; t++)
      for (let c = 0; c < 3; c++) {
        const i = I[t * 3 + c]!;
        const h = dot(sub([W[i * 3]!, W[i * 3 + 1]!, W[i * 3 + 2]!], fd.org), fd.ax);
        h0 = Math.min(h0, h);
        h1 = Math.max(h1, h);
      }
    if (!Number.isFinite(fd.sag)) return null;
    const tn = Math.tan(fd.r2!);
    const rs = [fd.r1 + (h0 - fd.sag) * tn, fd.r1 + (h1 + fd.sag) * tn].map((x) => Math.max(0, x));
    const rlo = Math.min(...rs);
    const rhi = Math.max(...rs);
    return [e < rlo ? rlo - e : e > rhi ? e - rhi : 0, rhi + e];
  }
  return null;
}

/**
 * 364차: 축 H에 나란하지 않은 원기둥 면(366차: 원뿔 면도)의 ρ 범위 — [삼각형 ρ 최솟값 − 처짐, 테두리 원마다 보인 최댓값 상한 가운데 가장 큰 것]
 * (ρ는 모선 위에서 볼록이라 면 위 최댓값은 경계 위 — 367차: 꼭짓점이 면 위인 원뿔은 경계와 꼭짓점 위). 테두리 원·처짐을 모르거나 상한을 못 보이면 null. H마다 한 번 잰다
 */
function tiltRange(fd: FaceData, H: Axis, W: Float64Array, I: Uint32Array): [number, number] | null {
  if (fd.rimRange?.H === H) return fd.rimRange.r;
  let r: [number, number] | null = null;
  if (fd.rims && Number.isFinite(fd.sag)) {
    // 368차: 원뿔 잣대는 음수일 수 있다(원뿔 입체 안)
    let hi = H.k ? -Infinity : 0;
    for (const c of fd.rims) {
      const m = rimMax(H, c);
      hi = m ? Math.max(hi, m.hi) : NaN;
    }
    // 367차: 꼭짓점이 참 면 위면 ρ(꼭짓점)도(모선 토막의 끝 — 반올림 몫을 더한 상한)
    if (fd.apex) hi = Math.max(hi, rho(H, fd.apex) + 1e-12 * (1 + norm(sub(fd.apex, H.o))));
    if (Number.isFinite(hi)) {
      let lo = Infinity;
      const v = (i: number): V3 => [W[i * 3]!, W[i * 3 + 1]!, W[i * 3 + 2]!];
      for (let t = fd.t0; t < fd.t1; t++) lo = Math.min(lo, triRho(H, v(I[t * 3]!), v(I[t * 3 + 1]!), v(I[t * 3 + 2]!)));
      r = [H.k ? lo - fd.sag : Math.max(0, lo - fd.sag), hi];
    }
  }
  fd.rimRange = { H, r };
  return r;
}

/**
 * 368차: 원호 위 잣대 H의 최댓값 — 축 잣대면 rimRhoMax 그대로, 원뿔 잣대면 v = cos α · ρ(t) − sin α · h(t)(t는 ρ 최댓값 자리)와 상한
 * hi = cos α · (ρ 상한) − sin α · (h_c − hypot(X·a, Y·a) — 원호 위 h의 하한) + 반올림 몫. 축에 수직인 원은 h가 일정해 hi − v가 반올림 남짓이다.
 * 369차: 기운 원(원 위 h의 바뀜 hypot(X·a, Y·a)가 반올림 몫보다 큼 — 위 식은 ρ 최댓값과 h 최솟값을 따로 잡아 넉넉하고 v도 ρ′ 최댓값이 아님)은 rimGaugeMax로
 */
function rimMax(H: Axis, c: Rim): { v: number; t: number; hi: number } | null {
  const a = H.a;
  if (!H.k || !a) return rimRhoMax(H, c);
  const [sn, cs] = H.k;
  const hc = dot(sub(c.c, H.o), a);
  const hx = dot(c.X, a);
  const hy = dot(c.Y, a);
  if (Math.hypot(hx, hy) > 1e-12 * (1 + Math.abs(hc) + norm(c.X))) return rimGaugeMax(H, c);
  const m = rimRhoMax({ o: H.o, a }, c);
  if (!m) return null;
  const v = cs * m.v - sn * (hc + hx * Math.cos(m.t) + hy * Math.sin(m.t));
  return { v, t: m.t, hi: cs * m.hi - sn * (hc - Math.hypot(hx, hy)) + 1e-12 * (1 + Math.abs(hc) + norm(c.X)) };
}

/**
 * 369차: 원호 위 원뿔 잣대 ρ′(t) = cos α · √q(t) − sin α · h(t)(q = ρ² — 2차 삼각 다항식, h = h_c + X·a cos t + Y·a sin t)의 최댓값 — 기운 원.
 * 값 v와 그 자리 t는 표본·뉴턴(ρ′의 1·2차 도함수 — 축 위 q = 0에서는 뉴턴 안 함)으로 잡고, 상한 V = v + 반올림 몫을 보인다: 원호 위 V + sin α · h > 0이면
 * ρ′ ≤ V ⟺ F(t) = cos²α · q(t) − (V + sin α · h(t))² ≤ 0이고, F는 2차 삼각 다항식 A0 + A1 cos t + B1 sin t + A2 cos 2t + B2 sin 2t
 * (|F‴| ≤ √(A1² + B1²) + 8√(A2² + B2²))라 rimRhoMax와 같은 3차 테일러 상한 나누기(capBelow — F의 극대 자리에서 먼저 끊음)로 F ≤ 0을 보인다.
 * 표본이 참 최댓값을 놓쳤으면 F > 0인 자리가 있어 여기서 걸린다. 못 보이면 null(후보·받기 「≈」 그대로)
 */
function rimGaugeMax(H: Axis, rim: Rim): { v: number; t: number; hi: number } | null {
  const a = H.a;
  if (!a || !H.k) return null;
  const [sn, cs] = H.k;
  const proj = (v: readonly number[]): V3 => sub(v, [a[0] * dot(v, a), a[1] * dot(v, a), a[2] * dot(v, a)]);
  const u = proj(sub(rim.c, H.o));
  const x = proj(rim.X);
  const y = proj(rim.Y);
  const hc = dot(sub(rim.c, H.o), a);
  const hx = dot(rim.X, a);
  const hy = dot(rim.Y, a);
  const lo = Math.min(rim.t0, rim.t1);
  const up = Math.max(rim.t0, rim.t1);
  const S = norm(u) + norm(x) + norm(y) + Math.abs(hc) + Math.hypot(hx, hy);
  if (!(up > lo) || !Number.isFinite(up - lo + S)) return null;
  /** t에서 ρ′, 그 1·2차 도함수(w = u + x cos t + y sin t — rimRhoMax의 q 꼴) */
  const at = (t: number): [number, number, number] => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const w: V3 = [u[0] + x[0] * c + y[0] * s, u[1] + x[1] * c + y[1] * s, u[2] + x[2] * c + y[2] * s];
    const w1: V3 = [y[0] * c - x[0] * s, y[1] * c - x[1] * s, y[2] * c - x[2] * s];
    const q = dot(w, w);
    const q1 = 2 * dot(w, w1);
    const q2 = 2 * (dot(w1, w1) + dot(w, sub(u, w)));
    const r = Math.sqrt(q);
    const h = hc + hx * c + hy * s;
    return [cs * r - sn * h, (cs * q1) / (2 * r) - sn * (hy * c - hx * s), cs * (q2 / (2 * r) - (q1 * q1) / (4 * q * r)) + sn * (h - hc)];
  };
  const n = Math.max(8, Math.ceil((64 * (up - lo)) / (2 * Math.PI)));
  const ts = Array.from({ length: n + 1 }, (_, i) => lo + ((up - lo) * i) / n);
  const m = trigPeaks(at, ts, lo, up);
  if (!Number.isFinite(m.best)) return null;
  const V = m.best + 1e-11 * (1 + S);
  // 원호 위 h 최솟값(h = h_c − hypot(hx, hy)인 자리가 원호 안이면 그 값, 아니면 두 끝 가운데 작은 것)
  const hm = Math.hypot(hx, hy);
  const tm = Math.atan2(-hy, -hx);
  const hmin = tm + 2 * Math.PI * Math.ceil((lo - tm) / (2 * Math.PI)) <= up ? hc - hm : Math.min(hc + hx * Math.cos(lo) + hy * Math.sin(lo), hc + hx * Math.cos(up) + hy * Math.sin(up));
  if (!(V + sn * hmin > 0)) return null;
  // F = cos²α · q − (g + p cos t + k sin t)²(g = V + sin α · h_c, p = sin α · hx, k = sin α · hy)
  const c2 = cs * cs;
  const g = V + sn * hc;
  const p = sn * hx;
  const k = sn * hy;
  const A0 = c2 * (dot(u, u) + (dot(x, x) + dot(y, y)) / 2) - g * g - (p * p + k * k) / 2;
  const A1 = c2 * 2 * dot(u, x) - 2 * g * p;
  const B1 = c2 * 2 * dot(u, y) - 2 * g * k;
  const A2 = c2 * ((dot(x, x) - dot(y, y)) / 2) - (p * p - k * k) / 2;
  const B2 = c2 * dot(x, y) - p * k;
  const M3 = (Math.hypot(A1, B1) + 8 * Math.hypot(A2, B2)) * (1 + 1e-9);
  const F = (t: number): [number, number, number] => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const cc = Math.cos(2 * t);
    const ss = Math.sin(2 * t);
    return [A0 + A1 * c + B1 * s + A2 * cc + B2 * ss, B1 * c - A1 * s + 2 * (B2 * cc - A2 * ss), -(A1 * c + B1 * s) - 4 * (A2 * cc + B2 * ss)];
  };
  if (!capBelow(F, M3, ts, trigPeaks(F, ts, lo, up).peaks, 0)) return null;
  return { v: m.best, t: m.tb, hi: V };
}

/** 368차: 원뿔 면 식(축 점 o·단위 축 ax·그 점의 반지름 r1·반각 r2 — 면 표)의 잣대(꼭짓점, 열리는 쪽 축, [sin α, cos α]). 반각이 0이거나 직각이면 null */
function gaugeOf(o: V3, ax: V3, r1: number, r2: number): Axis | null {
  const tn = Math.tan(r2);
  const sn = Math.abs(Math.sin(r2));
  const cs = Math.cos(r2);
  if (!(sn > 0) || !(cs > 0) || !Number.isFinite(tn)) return null;
  const h = -r1 / tn;
  const s = tn > 0 ? 1 : -1;
  return { o: [o[0] + ax[0] * h, o[1] + ax[1] * h, o[2] + ax[2] * h], a: [ax[0] * s, ax[1] * s, ax[2] * s], k: [sn, cs] };
}

/**
 * 368차: 원뿔 잣대 H로 본 면의 ρ′ 범위. 같은 원뿔 면(구멍 벽 자신·반쪽으로 나뉜 면 — 꼭짓점·축·반각이 같음)은 ρ′ = 0이라 [−어긋남, ∞)
 * (ρ′는 꼭짓점 이동에 1-립시츠, 축·sin·cos 바뀜에는 |x − o|의 2·1·1배 — 면 꼭짓점의 가장 먼 거리 + 처짐으로 어긋남을 잼; 장면 크기의 1e-9배를 넘으면 다른 원뿔),
 * 원기둥·원뿔 면은 테두리 원 상한(tiltRange — 축 방향 상관없이), 구면은 중심 ρ′ ± 반지름(376차 — 아래). 그 밖은 null(삼각형 범위로)
 */
function gaugeRange(fd: FaceData, H: Axis, W: Float64Array, I: Uint32Array): [number, number] | null {
  const G = fd.kind === 'cone' ? gaugeOf(fd.org!, fd.ax!, fd.r1!, fd.r2!) : null;
  if (G?.a && G.k && H.a && H.k) {
    let ext = 0;
    for (let t = fd.t0; t < fd.t1; t++)
      for (let c = 0; c < 3; c++) {
        const i = I[t * 3 + c]!;
        ext = Math.max(ext, norm(sub([W[i * 3]!, W[i * 3 + 1]!, W[i * 3 + 2]!], H.o)));
      }
    const m = 2 * norm(sub(G.a, H.a)) + Math.abs(G.k[0] - H.k[0]) + Math.abs(G.k[1] - H.k[1]);
    const shift = norm(sub(G.o, H.o)) + (m > 0 ? m * (ext + fd.sag) : 0);
    if (shift <= 1e-9 * (1 + ext)) return [-shift, Infinity];
  }
  // 376차: 구면(원뿔 자리 안의 공) — ρ′는 볼록이고 기울기 길이가 어디서나 1(축 위 점도 길이 1인 열미분이 있음)이라 구 위 최댓값은 ρ′(중심) + r
  // (중심에서 그 기울기 쪽 점에서 닿음), 최솟값은 ρ′(중심) − r 이상(1-립시츠). 잘린 구면도 품는 예전 길(꼭짓점 최댓값 + 처짐, 삼각형 하한 − 처짐)과 겹친 몫 —
  // 둘 다 참 범위를 품어 예전보다 넓어지지 않는다
  if (fd.kind === 'sphere') {
    const e = rho(H, fd.org!);
    let lo = e - fd.r1!;
    let hi = e + fd.r1!;
    if (Number.isFinite(fd.sag)) {
      let tl = Infinity;
      let th = -Infinity;
      const v = (i: number): V3 => [W[i * 3]!, W[i * 3 + 1]!, W[i * 3 + 2]!];
      for (let t = fd.t0; t < fd.t1; t++) {
        const a = v(I[t * 3]!);
        const b = v(I[t * 3 + 1]!);
        const c = v(I[t * 3 + 2]!);
        tl = Math.min(tl, triRho(H, a, b, c));
        th = Math.max(th, rho(H, a), rho(H, b), rho(H, c));
      }
      lo = Math.max(lo, tl - fd.sag);
      hi = Math.min(hi, th + fd.sag);
    }
    return [lo, hi];
  }
  return fd.kind === 'cylinder' || fd.kind === 'cone' ? tiltRange(fd, H, W, I) : null;
}

/**
 * 면 표의 원기둥 면 f(세계 — 축 점 o·단위 방향 a·반지름 r — partSteps와 같은 식). 366차: cone이면 원뿔 면도(r은 축 점에서의 반지름, cone 깃발이 참).
 * 368차: ang는 원뿔의 반각(면 표 그대로 — 원기둥은 0). 그 종류가 아니거나 자리 변환이 균등 배율이 아니면 null
 */
export function cylAxis(mesh: Mesh3d, fx: SnapFaceIndex, f: number, cone = false): { o: V3; a: V3; r: number; cone: boolean; ang: number } | null {
  const ti = fx.tableOf.get(mesh.id);
  const t = ti === undefined ? undefined : fx.tables[ti];
  const k = uniformScale(mesh);
  const kind = t && t.kinds[f] !== undefined ? fx.kinds[t.kinds[f]!] : undefined;
  if (!t || !k || !(kind === 'cylinder' || (cone && kind === 'cone'))) return null;
  const p = t.params.subarray(f * 8, f * 8 + 8);
  const a = unit(linear(mesh, [p[2]!, p[3]!, p[4]!]));
  return a ? { o: toWorld(mesh, p[5]!, p[6]!, p[7]!), a, r: p[0]! * k, cone: kind === 'cone', ang: kind === 'cone' ? p[1]! : 0 } : null;
}

/**
 * 364차 — 기운 축 후보(끝 원–구멍 벽): 안쪽 부품의 원기둥 면(366차: 원뿔 면도) pin과 구멍 벽 bore(원기둥 — 축 H·반지름 R, 축이 나란하지 않음).
 * pin의 테두리 원마다 ρ 최댓값(rimRhoMax) 가운데 가장 큰 v가 R보다 작으면(끝 원 전체가 구멍 원기둥 안) 그 끝 원 위 점 a와 반지름 쪽 구멍 벽 위 발 b, 거리 R − v
 * (367차: 꼭짓점이 참 면 위인 원뿔은 꼭짓점도 — ρ(꼭짓점)이 더 크면 a가 꼭짓점).
 * 368차: 구멍 벽이 원뿔이면 그 원뿔 잣대 ρ′의 가장 큰 v가 0보다 작을 때(핀 끝 원·꼭짓점이 원뿔 입체 안) 그 점 a와 원뿔 벽 위 발 b(a에서 cos α · ŵ − sin α · 축 쪽으로 −v), 거리 −v.
 * 아니면 null. 발이 잘린 구멍 면 안인지는 exactdist가, 그 거리가 두 부품의 전역 최소인지는 certifySteps가 본다
 */
export function* rimSteps(
  pin: { mesh: Mesh3d; face: number },
  bore: { mesh: Mesh3d; face: number },
  fx: SnapFaceIndex,
  ex: SnapEdgeIndex | null,
  deadline: number,
  trace: ((why: string) => void) | null,
  now: Now,
): Generator<void, { a: V3; b: V3; distance: number } | null, void> {
  const no = (why: string): null => (trace?.(`rim ${why}`), null);
  const ca = cylAxis(pin.mesh, fx, pin.face, true);
  const cb = cylAxis(bore.mesh, fx, bore.face, true);
  if (!ca || !cb) return no('kinds');
  // 368차: 구멍 벽이 원뿔이면(접시 자리) 그 원뿔 잣대 ρ′(머리글) — 축이 나란해도 된다
  const G = cb.cone ? gaugeOf(cb.o, cb.a, cb.r, cb.ang) : null;
  if (cb.cone && !G) return no('kinds');
  if (!G && !(norm(cross(ca.a, cb.a)) > 1e-9)) return no('parallel');
  const pp = yield* partSteps(pin.mesh, fx, ex, deadline, now);
  const fd = pp?.faces[pin.face];
  const rims = fd?.rims;
  // 367차: 원뿔 꼭짓점이 면 밖인지 위인지 가르지 못한 것은 「apex」
  if (!rims) return no(fd?.apex === null ? 'apex' : 'edges');
  const H: Axis = G ?? { o: cb.o, a: cb.a };
  let best: { v: number; p: V3 } | null = null;
  for (const c of rims) {
    const m = rimMax(H, c);
    if (!m) return no('max');
    const p: V3 = [0, 1, 2].map((i) => c.c[i]! + c.X[i]! * Math.cos(m.t) + c.Y[i]! * Math.sin(m.t)) as V3;
    if (!best || m.v > best.v) best = { v: m.v, p };
  }
  // 367차: 꼭짓점이 참 면 위면 그 점도 후보(테두리 원보다 구멍 축에서 멀면 꼭짓점과 구멍 벽 사이)
  if (fd?.apex) {
    const v = rho(H, fd.apex);
    if (!best || v > best.v) best = { v, p: [fd.apex[0], fd.apex[1], fd.apex[2]] };
  }
  if (G?.a && G.k) {
    // 368차: 원뿔 입체 안(v < 0)이면 벽 위 발은 그 점에서 cos α · ŵ − sin α · a 쪽으로 −v(ŵ는 축에서 그 점 쪽 단위 — 축 위면 못 정함)
    if (!best || !(best.v < 0)) return no('outside');
    const q = best.p;
    const ga = G.a;
    const hq = dot(sub(q, G.o), ga);
    const wq = unit(sub(sub(q, G.o), [ga[0] * hq, ga[1] * hq, ga[2] * hq]));
    if (!wq) return no('axis');
    const g = -best.v;
    const [sn, cs] = G.k;
    return { a: q, b: [q[0] + g * (cs * wq[0] - sn * ga[0]), q[1] + g * (cs * wq[1] - sn * ga[1]), q[2] + g * (cs * wq[2] - sn * ga[2])], distance: g };
  }
  if (!best || !(best.v < cb.r)) return no('outside');
  const d = sub(best.p, cb.o);
  const h = dot(d, cb.a);
  const w = unit(sub(d, [cb.a[0] * h, cb.a[1] * h, cb.a[2] * h]));
  if (!w) return no('axis');
  const b: V3 = [cb.o[0] + cb.a[0] * h + w[0] * cb.r, cb.o[1] + cb.a[1] * h + w[1] * cb.r, cb.o[2] + cb.a[2] * h + w[2] * cb.r];
  return { a: best.p, b, distance: cb.r - best.v };
}

/** 후보: 다듬은 두 면(안쪽 부품 면 fi·바깥쪽 부품 면 fo)과 그 거리 */
export interface ConcaveCandidate {
  inner: { mesh: Mesh3d; face: number };
  outer: { mesh: Mesh3d; face: number };
  distance: number;
}

/** 생성기를 쉬지 않고 끝까지 돌린 값 */
export function drain<T>(g: Generator<void, T, void>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/**
 * 시간 조각(46차): 생성기(make — 쉬는 틈마다 yield, 한도는 받은 시계 now로 본다)를 sliceMs 남짓씩 돌리고 setTimeout으로 이어 간다(화면이 그 사이에 그린다).
 * now는 쉰 틈(조각 사이)을 뺀 시계라, 한도가 같으면 한 번에 돌린 것(drain)과 같은 일·같은 답이다. cancel()하면 그만두고 done은 끝나지 않는다.
 * stats: 조각 수, 가장 긴 조각(ms), 일한 시간(ms — 쉰 틈 뺌). tick은 바탕 시계(시험이 바꾼다)
 */
export function sliced<T>(
  make: (now: Now) => Generator<void, T, void>,
  sliceMs = 8,
  tick: Now = clock,
): { done: Promise<T>; cancel(): void; stats: { slices: number; longest: number; busy: number } } {
  let paused = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stats = { slices: 0, longest: 0, busy: 0 };
  const now: Now = () => tick() - paused;
  const done = new Promise<T>((resolve, reject) => {
    let g: Generator<void, T, void> | null = null;
    let last = -1;
    const step = () => {
      if (stopped) return;
      const t0 = tick();
      if (last >= 0) paused += t0 - last;
      try {
        g ??= make(now);
        for (;;) {
          const r = g.next();
          if (r.done) {
            note(t0);
            resolve(r.value);
            return;
          }
          if (tick() - t0 >= sliceMs) break;
        }
      } catch (e) {
        reject(e);
        return;
      }
      last = note(t0);
      timer = setTimeout(step, 0);
    };
    step();
  });
  /** 조각 끝: 잰 값을 남기고 끝 시각 */
  function note(t0: number): number {
    const t1 = tick();
    stats.slices++;
    stats.longest = Math.max(stats.longest, t1 - t0);
    stats.busy += t1 - t0;
    return t1;
  }
  return {
    done,
    cancel() {
      stopped = true;
      clearTimeout(timer);
    },
    stats,
  };
}

/**
 * 오목한 자리 받기(머리글 규칙): 두 부품 사이 최소 거리가 정말 candidate.distance인지. 두 면이 H에 나란한(363차: 구 소켓 안의 공은 소켓 중심 잣대) 오목한 짝이고 모든 면 짝이 그보다 가깝지 않음을
 * 보이면 true. size는 장면 크기(허용치 기준), deadline은 now(한도를 보는 시계)의 한도. 쉴 틈(yield)을 주며 돈다 — 한 번에 끝까지는 drain, 시간 조각은 sliced
 * (345차: 아무도 부르지 않던 한 번에 돌리는 꼴 certifyConcave를 지웠다)
 */
export function* certifySteps(
  cand: ConcaveCandidate,
  fx: SnapFaceIndex,
  ex: SnapEdgeIndex | null,
  size: number,
  deadline: number,
  trace: ((why: string) => void) | null,
  now: Now,
): Generator<void, boolean, void> {
  const no = (why: string): false => (trace?.(`concave: ${why}`), false);
  // 부품 자료를 만들기 전에 두 면 종류부터(바깥쪽은 H를 감쌀 수 있는 원기둥·원뿔·원환, 안쪽은 그것과 구)
  const kindOf = (m: Mesh3d, f: number) => {
    const ti = fx.tableOf.get(m.id);
    const t = ti === undefined ? undefined : fx.tables[ti];
    return t && t.kinds[f] !== undefined ? (fx.kinds[t.kinds[f]!] ?? '') : '';
  };
  const ko = kindOf(cand.outer.mesh, cand.outer.face);
  const ki = kindOf(cand.inner.mesh, cand.inner.face);
  // 363차: 바깥쪽이 구(소켓)면 안쪽도 구(공)일 때만 — 소켓 중심까지 거리로 가른다
  const ball = ko === 'sphere' && ki === 'sphere';
  if (!ball && (!/^(cylinder|cone|torus)$/.test(ko) || !/^(cylinder|cone|torus|sphere)$/.test(ki))) return no('kinds');
  const pi = yield* partSteps(cand.inner.mesh, fx, ex, deadline, now);
  const po = pi ? yield* partSteps(cand.outer.mesh, fx, ex, deadline, now) : null;
  if (!pi || !po) return no('part');
  if (trace)
    for (const [nm, p] of [
      ['in', pi],
      ['out', po],
    ] as const) {
      const ch = p.faces.flatMap((f) => f.chords);
      const unk = p.faces.filter((f) => !Number.isFinite(f.sag));
      trace(
        `concave: ${nm} faces ${p.faces.length} unknown-sag ${unk.length}(${[...new Set(unk.map((f) => f.kind))].join('/')}) chords ${ch.length} no-neighbor ${ch.filter((c) => c.nb < 0).length} unknown-edge ${ch.filter((c) => !Number.isFinite(c.sag)).length} ${JSON.stringify(p.misses)}`,
      );
    }
  const fo = po.faces[cand.outer.face];
  const fi = pi.faces[cand.inner.face];
  if (!fo?.ax || !fo.org || !fi) return no('faces');
  const H: Axis = { o: fo.org, a: ball ? null : fo.ax };
  const Ii = cand.inner.mesh.indices!;
  const Io = cand.outer.mesh.indices!;
  const ri = closedRange(fi, H, pi.W, Ii);
  const ro = closedRange(fo, H, po.W, Io);
  const tol = 1e-9 * (1 + size);
  /** 아래 gap 판정과 같은 조건(안쪽 면 최댓값 < 바깥쪽 면 최솟값, 그 틈이 후보 거리) */
  const fits = (i: [number, number] | null, o: [number, number] | null): boolean => !!i && !!o && !(!(i[1] < o[0]) || Math.abs(o[0] - i[1] - cand.distance) > tol);
  // 368차: ρ로 맞지 않고 바깥쪽 면이 원뿔이면(접시 자리) 그 원뿔 잣대 ρ′로 다시 — 맞으면 아래 면마다 안·밖도 그 잣대(M)로, 아니면 예전 추적 글 그대로
  const G = !fits(ri, ro) && fo.kind === 'cone' && !ball ? gaugeOf(fo.org, fo.ax, fo.r1!, fo.r2!) : null;
  const gi = G && closedRange(fi, G, pi.W, Ii);
  const go = G && closedRange(fo, G, po.W, Io);
  const M: Axis = G && fits(gi, go) ? G : H;
  if (M === G) trace?.('concave: cone gauge');
  else if (!ri || !ro) return no('range');
  // 오목: 바깥쪽 면이 H를 감싸고(그 면 안쪽이 H 쪽), 안쪽 면 최댓값 < 바깥쪽 면 최솟값
  const rin = (M === H ? ri : gi)![1];
  const rout = (M === H ? ro : go)![0];
  // H가 바깥쪽 면 자신의 축이라, 이 조건은 안쪽 면이 바깥쪽 면에 둘러싸인(오목한) 짝에서만 선다
  if (!(rin < rout) || Math.abs(rout - rin - cand.distance) > tol) return no(`gap ${rout - rin} vs ${cand.distance}`);
  // 면마다 안(K_in)·밖(K_out)
  const v = (p: PartData, i: number): V3 => [p.W[i * 3]!, p.W[i * 3 + 1]!, p.W[i * 3 + 2]!];
  let work = 0;
  const isIn: boolean[] = [];
  for (const fd of pi.faces) {
    const r = closedRange(fd, M, pi.W, Ii);
    // 368차: 원뿔 잣대는 음수일 수 있다
    let m = M.k ? -Infinity : 0;
    if (!r && fd.kind !== 'plane' && Number.isFinite(fd.sag))
      for (let t = fd.t0; t < fd.t1; t++) {
        for (let c = 0; c < 3; c++) m = Math.max(m, rho(M, v(pi, Ii[t * 3 + c]!)));
        if (++work % TICK === 0) yield;
      }
    isIn.push(r ? r[1] <= rin + tol : fd.kind === 'plane' || !Number.isFinite(fd.sag) ? false : m + fd.sag <= rin + tol);
    if (++work % TICK === 0) yield;
  }
  // 평면: 경계 현마다 참 모서리가 K_in 안이면 면도 안(되풀이 — 이웃 평면이 안으로 바뀌면 다시 본다)
  for (let changed = true; changed; ) {
    changed = false;
    for (const fd of pi.faces) {
      if (isIn[fd.f] || fd.kind !== 'plane' || !fd.chords.length) continue;
      const ok = fd.chords.every((c) => (c.nb >= 0 && isIn[c.nb]) || Math.max(rho(M, v(pi, c.a)), rho(M, v(pi, c.b))) + c.sag + pi.round <= rin + tol);
      if (ok) changed = isIn[fd.f] = true;
      if ((work += fd.chords.length) >= TICK) {
        work = 0;
        yield;
      }
    }
    if (now() > deadline) return no('time');
  }
  const isOut: boolean[] = [];
  for (const fd of po.faces) {
    const r = closedRange(fd, M, po.W, Io);
    let m = Infinity;
    if (!r && fd.kind !== 'plane' && Number.isFinite(fd.sag))
      for (let t = fd.t0; t < fd.t1; t++) {
        m = Math.min(m, triRho(M, v(po, Io[t * 3]!), v(po, Io[t * 3 + 1]!), v(po, Io[t * 3 + 2]!)));
        if (++work % TICK === 0) yield;
      }
    isOut.push(r ? r[0] >= rout - tol : fd.kind === 'plane' || !Number.isFinite(fd.sag) ? false : m - fd.sag >= rout - tol);
    if (++work % TICK === 0) yield;
  }
  // 평면: H와 만나는 점 p가 면 밖이고 경계가 모두 K_out 안이면 면도 밖
  function* pOut(fd: FaceData): Generator<void, boolean, void> {
    const n = fd.n;
    // 363차: 점 잣대면 C를 지나는 법선 직선 — 그 평면과 만나는 점이 C의 발(그 평면에서 δ가 극소인 유일한 점, 아래 집합은 원판).
    // 368차: 원뿔 잣대면 평면 기울기 θ(법선과 축 사이)가 θ + α < 90°(|n·a| > sin α)일 때만 축과 만나는 점이 그 평면에서 ρ′의 유일한 극소(머리글)
    const ax = M.a ?? n;
    if (!n || !ax || Math.abs(dot(n, ax)) < 1e-6 || (M.k && !(Math.abs(dot(n, ax)) > M.k[0] + 1e-9))) return false;
    const q = v(po!, Io[fd.t0 * 3]!);
    const p: V3 = (() => {
      const s = dot(sub(q, M.o), n) / dot(ax, n);
      return [M.o[0] + ax[0] * s, M.o[1] + ax[1] * s, M.o[2] + ax[2] * s];
    })();
    for (let t = fd.t0; t < fd.t1; t++) {
      if (pointTri(p, v(po!, Io[t * 3]!), v(po!, Io[t * 3 + 1]!), v(po!, Io[t * 3 + 2]!)) <= po!.round + tol) return false;
      if (++work % TICK === 0) yield;
    }
    return fd.chords.every((c) => segDist(p, v(po!, c.a), v(po!, c.b)) > c.sag + po!.round + tol);
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const fd of po.faces) {
      if (isOut[fd.f] || fd.kind !== 'plane' || !fd.chords.length) continue;
      const ok = fd.chords.every((c) => (c.nb >= 0 && isOut[c.nb]) || segRho(M, v(po, c.a), v(po, c.b)) - c.sag - po.round >= rout - tol);
      if (ok && (yield* pOut(fd))) changed = isOut[fd.f] = true;
      if ((work += fd.chords.length) >= TICK) {
        work = 0;
        yield;
      }
    }
    if (now() > deadline) return no('time');
  }
  // 나머지 면 짝: 삼각형 사이 최소 거리 − 두 처짐
  const d = cand.distance;
  const boxesGap = (p: readonly [V3, V3], q: readonly [V3, V3]): number => {
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const g = Math.max(0, q[0][k]! - p[1][k]!, p[0][k]! - q[1][k]!);
      s += g * g;
    }
    return Math.sqrt(s);
  };
  const boxGap = (a: FaceData, b: FaceData): number => boxesGap([a.lo, a.hi], [b.lo, b.hi]);
  /** 면의 ρ 범위(닫힌 꼴, 아니면 삼각형 범위 ± 처짐 — 못 정하면 null) */
  const ranges = new Map<FaceData, [number, number] | null>();
  const rangeOf = (fd: FaceData, p: PartData, I: Uint32Array): [number, number] | null => {
    let r = ranges.get(fd);
    if (r !== undefined) return r;
    r = closedRange(fd, H, p.W, I);
    if (!r && Number.isFinite(fd.sag)) {
      let lo = Infinity;
      let hi = 0;
      for (let t = fd.t0; t < fd.t1; t++) {
        const tri = [v(p, I[t * 3]!), v(p, I[t * 3 + 1]!), v(p, I[t * 3 + 2]!)] as const;
        lo = Math.min(lo, triRho(H, tri[0], tri[1], tri[2]));
        for (const x of tri) hi = Math.max(hi, rho(H, x));
      }
      r = [Math.max(0, lo - fd.sag), hi + fd.sag];
    }
    ranges.set(fd, r);
    return r;
  };
  /** 면의 축 방향 범위(참 면을 품는 상자의 여덟 꼭짓점을 H에 비춘 것 — 없으면 null). 점 잣대는 축 방향이 없어 [0, 0](틈은 ρ 범위로만) */
  const axialOf = (fd: FaceData): [number, number] | null => {
    const a = H.a;
    if (!a) return [0, 0];
    const b = fd.cbox;
    if (!b) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (let c = 0; c < 8; c++) {
      const h = dot(sub([b[c & 1][0], b[(c >> 1) & 1][1], b[(c >> 2) & 1][2]], H.o), a);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  let tested = 0;
  let gap = NaN;
  const why = (a: FaceData, b: FaceData) => {
    const n = b.n ?? a.n;
    const s = n ? [signedRange(pi!, a, n, a.lo), signedRange(po!, b, n, a.lo)] : null;
    return `pair ${a.f}(${a.kind}${isIn[a.f] ? ' in' : ''}) ${b.f}(${b.kind}${isOut[b.f] ? ' out' : ''}) ${gap} sag ${a.sag} ${b.sag} es ${a.es} ${b.es} r ${a.r1} ax ${a.ax} n ${n} along ${JSON.stringify(s)} rho ${JSON.stringify([rangeOf(a, pi!, Ii), rangeOf(b, po!, Io)])} h ${JSON.stringify([axialOf(a), axialOf(b)])}`;
  };
  for (const a of pi.faces) {
    // 안쪽 면(안)과 바깥쪽 면(밖)은 이미 갈렸다 — 안이면 밖이 아닌 바깥쪽 면만
    for (const b of po.faces) {
      if (!(isIn[a.f] && isOut[b.f]) && !(yield* pairOk(a, b))) return no(trace ? why(a, b) : 'pair');
      // 짝 하나는 상자·범위 몇 개(평면 법선 쪽 범위는 두 면 삼각형을 훑는다)
      if ((work += 8 + (a.n || b.n ? a.t1 - a.t0 + b.t1 - b.t0 : 0)) >= TICK) {
        work = 0;
        yield;
      }
    }
    if (now() > deadline) return no('time');
  }
  trace?.(`concave: ok ${tested} triangle pairs`);
  return true;

  function* pairOk(a: FaceData, b: FaceData): Generator<void, boolean, void> {
    // 참 면을 품는 두 상자가 후보보다 멀면 된다(처짐을 모르는 면도)
    if (a.cbox && b.cbox && boxesGap(a.cbox, b.cbox) >= d - tol) return true;
    // H 둘레 원통 좌표: 두 면의 ρ 범위 사이 틈과 축 방향 범위 사이 틈 — |x − y|² ≥ Δh² + Δρ²
    const ra = rangeOf(a, pi!, Ii);
    const rb = rangeOf(b, po!, Io);
    const ha = axialOf(a);
    const hb = axialOf(b);
    if (ra && rb && ha && hb) {
      const gr = Math.max(0, rb[0] - ra[1], ra[0] - rb[1]);
      const gh = Math.max(0, hb[0] - ha[1], ha[0] - hb[1]);
      if (Math.hypot(gr, gh) >= d - tol) return true;
    }
    // 평면 법선 쪽으로 비춘 두 볼록 집합의 틈(가르는 축 — 어느 단위 방향이든 비춘 틈이 하한)
    for (const n of [a.n, b.n]) {
      if (!n) continue;
      const q = a.lo;
      const sa = signedRange(pi!, a, n, q);
      const sb = signedRange(po!, b, n, q);
      if (sa && sb && Math.max(sb[0] - sa[1], sa[0] - sb[1]) >= d - tol) return true;
    }
    const need = d + a.sag + b.sag - tol;
    gap = boxGap(a, b);
    if (!Number.isFinite(need)) return false;
    if (gap >= need) return true;
    tested++;
    const ta = (a.tris ??= faceTris(pi!, a));
    const tb = (b.tris ??= faceTris(po!, b));
    let k = 0;
    for (const x of ta)
      for (const y of tb) {
        if (++k % 4096 === 0 && now() > deadline) return false;
        if (k % 512 === 0) yield;
        if (boxesGap(x.box, y.box) >= need) continue;
        const dd = triTri(x.p, y.p);
        if (dd < need) {
          gap = dd;
          return false;
        }
      }
    return true;
  }
}

/** 면 삼각형(세계 꼭짓점 셋과 상자) */
interface Tri {
  p: [V3, V3, V3];
  box: [V3, V3];
}

function faceTris(p: PartData, fd: FaceData): Tri[] {
  const I = p.mesh.indices!;
  const at = (i: number): V3 => [p.W[i * 3]!, p.W[i * 3 + 1]!, p.W[i * 3 + 2]!];
  const out: Tri[] = [];
  for (let t = fd.t0; t < fd.t1; t++) {
    const q: [V3, V3, V3] = [at(I[t * 3]!), at(I[t * 3 + 1]!), at(I[t * 3 + 2]!)];
    out.push({
      p: q,
      box: [
        [Math.min(q[0][0], q[1][0], q[2][0]), Math.min(q[0][1], q[1][1], q[2][1]), Math.min(q[0][2], q[1][2], q[2][2])],
        [Math.max(q[0][0], q[1][0], q[2][0]), Math.max(q[0][1], q[1][1], q[2][1]), Math.max(q[0][2], q[1][2], q[2][2])],
      ],
    });
  }
  return out;
}

/** 두 삼각형 사이 거리: 서로 뚫으면 0, 아니면 꼭짓점–삼각형 여섯과 변–변 아홉 가운데 최소 */
function triTri(A: readonly [V3, V3, V3], B: readonly [V3, V3, V3]): number {
  for (let i = 0; i < 3; i++) if (segHitsTri(A[i]!, A[(i + 1) % 3]!, B) || segHitsTri(B[i]!, B[(i + 1) % 3]!, A)) return 0;
  let m = Infinity;
  for (let i = 0; i < 3; i++) {
    m = Math.min(m, pointTri(A[i]!, B[0], B[1], B[2]), pointTri(B[i]!, A[0], A[1], A[2]));
    for (let j = 0; j < 3; j++) m = Math.min(m, segSeg(A[i]!, A[(i + 1) % 3]!, B[j]!, B[(j + 1) % 3]!));
  }
  return m;
}

/** 선분 pq가 삼각형 T를 지나는지(묄러–트럼보어, 경계 포함) */
function segHitsTri(p: V3, q: V3, T: readonly [V3, V3, V3]): boolean {
  const d = sub(q, p);
  const e1 = sub(T[1], T[0]);
  const e2 = sub(T[2], T[0]);
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-300) return false;
  const s = sub(p, T[0]);
  const u = dot(s, h) / det;
  if (u < 0 || u > 1) return false;
  const qv = cross(s, e1);
  const v = dot(d, qv) / det;
  if (v < 0 || u + v > 1) return false;
  const t = dot(e2, qv) / det;
  return t >= 0 && t <= 1;
}

/** 두 선분 p1q1·p2q2 사이 거리(Ericson 5.1.9) */
function segSeg(p1: V3, q1: V3, p2: V3, q2: V3): number {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const cl = (x: number) => Math.min(1, Math.max(0, x));
  let s: number;
  let t: number;
  if (a <= 1e-300 && e <= 1e-300) return norm(r);
  if (a <= 1e-300) {
    s = 0;
    t = cl(f / e);
  } else {
    const c = dot(d1, r);
    if (e <= 1e-300) {
      t = 0;
      s = cl(-c / a);
    } else {
      const b = dot(d1, d2);
      const den = a * e - b * b;
      s = den > 0 ? cl((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = cl(-c / a);
      } else if (t > 1) {
        t = 1;
        s = cl((b - c) / a);
      }
    }
  }
  return norm(sub([p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s], [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t]));
}

/**
 * B-스플라인 모서리의 매개변수 구간 [t0, t1]을 품는 조절점들(볼록 껍질 성질): 그 구간에 닿는 조절점과 앞뒤 하나씩 더(꼭짓점 매개변수의 어림 몫).
 * 닫힌 곡선이나 구간이 매듭 밖이면 조절점 전부. 유리 곡선의 가중치가 양수가 아니거나 꼴이 틀리면 null
 */
export function bsplineCtrlFor(def: BsplineDef, t0: number, t1: number): V3[] | null {
  const p = def.degree;
  const K = def.knots;
  const n = K.length - p - 1;
  const stride = def.rational ? 4 : 3;
  if (!(n > 0) || def.ctrl.length < n * stride || !Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  const lo = Math.min(t0, t1);
  const hi = Math.max(t0, t1);
  const span = (t: number): number => {
    let i = p;
    while (i < n - 1 && K[i + 1]! <= t) i++;
    return i;
  };
  const all = def.period > 0 || lo < K[p]! || hi > K[n]!;
  const i0 = all ? 0 : Math.max(0, span(lo) - p - 1);
  const i1 = all ? n - 1 : Math.min(n - 1, span(hi) + 1);
  const out: V3[] = [];
  for (let i = i0; i <= i1; i++) {
    if (def.rational && !(def.ctrl[i * stride + 3]! > 0)) return null;
    out.push([def.ctrl[i * stride]!, def.ctrl[i * stride + 1]!, def.ctrl[i * stride + 2]!]);
  }
  return out;
}

/** 점 p와 선분 ab 사이 거리 */
function segDist(p: V3, a: V3, b: V3): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0;
  return norm(sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
}

/** 점 p와 삼각형 abc 사이 거리(Ericson 5.1.5) */
function pointTri(p: V3, a: V3, b: V3, c: V3): number {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  const at = (x: V3) => norm(sub(p, x));
  if (d1 <= 0 && d2 <= 0) return at(a);
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return at(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at([a[0] + ab[0] * (d1 / (d1 - d3)), a[1] + ab[1] * (d1 / (d1 - d3)), a[2] + ab[2] * (d1 / (d1 - d3))]);
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return at(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at([a[0] + ac[0] * (d2 / (d2 - d6)), a[1] + ac[1] * (d2 / (d2 - d6)), a[2] + ac[2] * (d2 / (d2 - d6))]);
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return at([b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]);
  }
  const den = 1 / (va + vb + vc);
  return at([a[0] + ab[0] * vb * den + ac[0] * vc * den, a[1] + ab[1] * vb * den + ac[1] * vc * den, a[2] + ab[2] * vb * den + ac[2] * vc * den]);
}
