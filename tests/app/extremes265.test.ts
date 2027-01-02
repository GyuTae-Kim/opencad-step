// @vitest-environment jsdom
/**
 * 265차(재발 막기): 끝값 장면 견딤 — 망가지지는 않았지만 끝에 있는 모델(리드가 적어 둔 기준 (1) 빈 모델, (2) 점·선 하나, (3) 아주 작은(0.001 mm)·아주 큰(1e9 mm),
 * (4) 원점에서 먼 작은 부품(1e9 둘레 3 mm), (5) 부피 0(열린 면)·밀도 0, (6) 부품 하나·같은 자리 둘, (7) 단위 km·µm·inch, (8) 깨진 범위)을 열어도
 * (가) 잡히지 않은 예외·끝없는 반복·NaN·Infinity가 화면·카메라에 없고, (나) 맞춤 보기·분해·단면·정보 탭·질량 속성·간섭·보기 링크·여는 알림이 0 나눔 없이 쓸 만한 값을 내며,
 * (다) 아주 큰·작은 값의 글이 읽을 만하고(「1e+…」·0이 아닌 값의 「0」 없음), (라) 원점에서 먼 모델에서 앱 쪽 셈이 정밀도를 잃지 않는다
 * (515차: STL 내보내기도 — 원점 가까이로 옮겨 담고 옮긴 거리를 알린다).
 * 520차: (7)의 데시미터 · 피트 파일에서 옛 판(519차 앞 — 장면 단위 in · m)이 만든 보기 링크와 최근 문서 분해 손질이 같은 크기로 걸린다(단위 낱말 u).
 * - 1부 소스 글: 범위 낱말·while 반복 셈(README·.runtime 표와 같다 — 새 자리면 실패)과 265차 고침 줄.
 * - 2부 순수: (라) 관성(원점에 둔 것과 1e9에 둔 같은 정육면체), 보기 링크 대상점·단면 위치, 최소 거리 다듬기의 잘린 경계 허용치, 접점·교차점 붙잡기(43차 교차 장면을 통째로
 *   1e9 옮긴 것), 통과 근거(분해 계획·간섭·겹친 부피·부피 0·고윳값·정확도 글·Fmt 큰 값).
 * - 3부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수(parseStepFile — 253·262차 꼴)):
 *   모델을 StepText로 메모리에서 만들어 열고 맞춤 보기·정보·속성 탭·분해(100%·X축)·단면(X 끝)을 돌며 DOM에 NaN·Infinity·지수 글이 없고 카메라가 유한한지,
 *   모델마다 기대 글을 단언한다. 보통 크기(예제)는 보기 링크 글이 전(유효 숫자 7자리)과 같다. 반복이 끝남은 시험 시간 한도로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(253~264차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐(횟수 고리 없음).
 *   12번: src를 소스 글로 읽는다(아래 파일의 고침 줄·범위 낱말·while을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Mesh3d, SnapPoint } from 'opencad-viewer3d/types';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { tangentSnapPoints } from '../../src/app/curvesnap';
import { closeDialog } from '../../src/app/dialog';
import { Fmt } from '../../src/app/display';
import { createDoc, type ProductNode } from '../../src/app/doc';
import { crossingsOf } from '../../src/app/edgecross';
import { edgeDetails } from '../../src/app/edges';
import { type ExactGeo, pointGeo, refineClosest } from '../../src/app/exactdist';
import { explodeMoves, explodePlan } from '../../src/app/explode';
import { installLocalization } from '../../src/app/i18n';
import { findInterference } from '../../src/app/interference';
import { parseStepFile } from '../../src/app/job';
import type { LookItem } from '../../src/app/looks';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { overlapVolume } from '../../src/app/overlap';
import { accuracyText, physProps, symEigen3 } from '../../src/app/physics';
import type { RecentBackend, RecentEntry } from '../../src/app/recent';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { decodeViewLink, encodeViewLink } from '../../src/app/viewlink';
import { stepToSceneDeferred } from '../../src/scene';
import { cube, type P3, r, StepText } from '../stepText';
import { crossStep } from './crossscene';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

type V3 = [number, number, number];
/** 원점에서 먼 자리(mm) */
const D = 1e9;
const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)![1];

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('265차 감사 표(소스 글): 끝값에 기대는 자리', () => {
  it('범위 낱말(bounds·bbox·boundingBox·extent)이 든 줄 수와 `while (` 줄 수가 파일마다 표와 같다(git grep -c 셈 — 새 자리면 표에 더한다)', () => {
    const count = (re: RegExp): Record<string, number> => Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.split('\n').filter((l) => re.test(l)).length]).filter(([, n]) => n > 0));
    expect(count(/bounds|bbox|boundingBox|extent/)).toEqual({
      // 550차 +1: makeFmt가 장면 범위를 Fmt에(작은 모형의 길이 자리) — Fmt는 빈 범위(−∞) · NaN · ∞이면 자리를 늘리지 않는다
      'src/app/app.ts': 3,
      'src/app/core.ts': 1,
      // 614차: 상자에 담기 — 3D에 상자를 세울 자리(범위가 없으면 원점에서)
      'src/app/packview.ts': 1,
      // 620차: 이어 움직이기 — PDF의 그림에 세 자세가 모두 들게 두른 상자(그물이 없으면 원점의 빈 상자)
      'src/app/linkpaper.ts': 1,
      'src/app/linkview.ts': 3,
      // 615차: 칠할 넓이 — 3D의 칠을 띄울 거리(범위가 없으면 0)
      'src/app/coatview.ts': 1,
      // 616차: 빼는 차례 — 화살과 옮겨 보일 거리에 쓰는 온 조립의 크기(범위가 없으면 1)
      'src/app/pullpaper.ts': 1,
      'src/app/pullview.ts': 1,
      // 610차: 들어 올릴 때 — 두른 상자(그릴 것이 없으면 null이라 건너뜀)
      'src/app/liftask.ts': 1,
      // 574차: 같은 단면인지 가릴 때 쓰는 장면의 크기 — 범위가 없으면 0(허용치는 위치의 절댓값에서)
      'src/app/cutlist.ts': 1,
      'src/app/display.ts': 3,
      'src/app/explode.ts': 1,
      'src/app/infoview.ts': 1,
      'src/app/interference.ts': 4,
      'src/app/measure.ts': 1,
      'src/app/opennotice.ts': 3,
      // 558차: 고른 면들의 크기(허용치의 바탕) — 넓이를 이 크기로 나눌 때 0이면 1로
      'src/app/outline.ts': 3,
      'src/app/physics.ts': 2,
      // 564차: 투영도의 구멍 표 — 속성 탭과 같은 소수 자리를 정하려고 장면 범위를 Fmt에(app.ts makeFmt와 같은 꼴)
      'src/app/projectrun.ts': 1,
      'src/app/propsview.ts': 1,
      // 587차: 고친 조립 차례에 남기는 부품의 상자(itemBounds를 받는 줄 — 그물이 있는 것만)
      'src/app/stepedit.ts': 1,
      // 588차: 판금 전개도 PDF의 단위 꼴(파일 단위의 Fmt에 넘기는 장면 상자)
      'src/app/flatjob.ts': 1,
      'src/app/stepText.ts': 2,
      'src/app/viewlink.ts': 1,
      // 602차: 실제 크기를 재는 상자(extent.ts)를 들이고 부름 둘 — 꼭짓점이 없으면 부르지 않고, 0이면 앞의 크기
      'src/brep.ts': 5,
      'src/pmitext.ts': 2,
      // 규격 부품 CAD 쪽 도면 범위(drawing.ts bounds — 자료 치수로 그린 유한 좌표만 · DXF 머리 범위와 SVG viewBox)
      'src/parts/drawing.ts': 2,
      'src/scene.ts': 4,
      // 566차: 면마다의 적분 한계(massprops의 오차 한계 값 — 장면 범위가 아니다)
      'src/shapesame.ts': 3,
    });
    // 28파일(표 W1~W5 — 글 끝·바이트 끝으로 끝나는 part21·archive·protocol은 셈 밖 근거 한 줄)
    expect(count(/while \(/)).toEqual({
      'src/analysis.ts': 2,
      // 555차: 이름이 같은 파일에 앞 번호를 붙이는 고리(붙일 때마다 이름이 길어져 끝난다)
      'src/app/bundle.ts': 1,
      // 563차: 투영도 중심선 — 지난 가림 토막 건너뛰기(배열 길이로 끝남)
      'src/app/centers.ts': 1,
      // 575차: 꺾은 자리에서 앞뒤 중심선을 짝짓기, 꺾는 자리를 고를 때 다른 평면에도 있는 자리 · 틈 앞의 자리 건너뛰기(셋 다 배열 길이로 끝남)
      'src/app/cutbend.ts': 1,
      // 578차: 꺾은선에서 길이의 몫마다의 점 — 토막 번호가 늘기만 하고 마지막 토막에서 끝남
      'src/app/cuthalf.ts': 1,
      'src/app/cutturn.ts': 2,
      'src/app/dom.ts': 1,
      // 608차: 드릴 프로그램 — 공구마다의 일을 하나씩 빼며 잇기(하나씩 줄어 끝), 쓰지 않은 가장 작은 공구 번호 찾기(쓴 번호의 수까지)
      'src/app/drill.ts': 1,
      'src/app/drillview.ts': 1,
      // 609차: 놓는 쪽 고르기(덮이지 않은 구멍이 줄기만 함)와 차례 세우기(한 번에 하나씩 놓음), 볼록 다각형 두르기(점을 하나씩 뺌)
      'src/app/drillsides.ts': 2,
      'src/app/wrench.ts': 1,
      // 611차: 용접 토치 — 부품의 나무 훑기, 다듬기(걸음이 늘지 않으면 반으로 줄어 끝남), 줄에서 자리 찾기와 구간의 끝 좁히기(반씩), 빼는 길(1 mm 넘게 나아가 상자 밖에서 끝남), 뒤로 미룰 부품 고르기(하나씩 줄어 끝)
      // 612차: 넣은 자세로 떼지 않고 갈 수 있는 데까지(끝에 닿거나 막히면 끝 — 7 → 8)
      'src/app/torch.ts': 8,
      // 630차: 기어의 이 — 둘레를 걷는 고리(지나간 모서리는 다시 지나지 않음)와 고른 범위를 넓히는 고리(점의 수까지), 반씩 좁히는 고리
      'src/app/gearmesh.ts': 1,
      'src/app/gearread.ts': 4,
      // 630차: 평면의 홈을 덮는 평면을 높이가 같은 것끼리 모으기(목록의 끝까지)
      'src/app/gland.ts': 1,
      // 612차: 고이는 데 — 구멍의 입을 따라 돌기(지운 만큼 줄어 끝). 613차에 셈을 나눔: 이어진 것끼리 묶기(머리까지 오르기 — 반씩 줄어 끝), 조각의 안을 찾아 반씩 좁히기(1e-4 mm에서 끝)
      'src/app/drain.ts': 1,
      'src/app/drainflood.ts': 2,
      // 610차: 판이 갈 수 있는 데 채우기(본 칸을 적어 다시 넣지 않음)와 둘로 나눠 끼울 자리 찾기, 넓게 놓인 구멍 고르기(정한 수까지 하나씩)
      'src/app/foldexit.ts': 2,
      // 626차: 호스와 케이블 — 줄을 토막으로 나누기(자리가 1에 닿으면 끝 — 걸음은 늘 0보다 큼), 끝이 붙은 부품에서 떨어질 때까지(바깥 지름의 3배에서 끝)와 더미에 넣기(머리까지), 3D의 색을 고를 토막 찾기. 보이지 않는 부품 — 넓이의 자리를 반씩 좁히기와 그물 고르기, 상자 나무의 마디를 쌓아 두고 하나씩 꺼내기 둘(마디마다 한 번)
      'src/app/hose.ts': 2,
      // 628차: 줄을 따라 간 만큼의 곡선 찾기(하나씩 나아가 끝) — hose.ts와 hosenear.ts에 하나씩. 배선의 마디 묶기(머리까지)와 가장 가까운 자리 찾기 · 그물을 쌓아 두고 걷기(마디마다 한 번), 쓰지 않은 끝의 이름 찾기(하나씩 늘어 끝)
      // 갈라지는 데에서 앞뒤로 떨어질 때까지 나아가기 둘(줄의 끝에서 끝), 가까운 모퉁이를 한 무리로 묶기(다리마다 한 번)
      'src/app/hosenear.ts': 6,
      'src/app/wires.ts': 3,
      'src/app/wiresask.ts': 1,
      'src/app/hoseview.ts': 1,
      'src/app/unseen.ts': 4,
      'src/app/liftask.ts': 1,
      // 598차: 검사표 — 십진수의 끝 0 지우기(자릿수가 하나씩 줄어 0에서 끝), 들인 표에 있는 시료까지 칸 늘리기(하나씩 늘어 끝)
      'src/app/inspect.ts': 1,
      'src/app/inspectpaper.ts': 1,
      // 596차: 빼기 구배 · 두께 — 삼각형 나무 내려가기(마디를 한 번씩, 쌓은 것이 비면 끝)
      'src/app/draft.ts': 1,
      'src/app/wall.ts': 2,
      // 605차: 바닥에 남은 살 — 나무 내려가기(마디를 한 번씩, 쌓은 것이 비면 끝)
      // 606차: 귀에서 비스듬히 재는 나무 내려가기도(1 → 2). 원판에 앉히기 — 몇 개뿐인 것을 한 장 덜 쓰는 놓기(장수가 1이 되거나 더 줄지 않으면 끝)
      'src/app/millrest.ts': 2,
      'src/app/nest.ts': 1,
      // 597차 +1: 빛 쏘기의 나무를 겉넓이로 나누기(나눌 때마다 삼각형이 줄어 끝)
      'src/app/wallbody.ts': 3,
      // 597차: 움직여 보기 — 나무를 내려가기(마디를 한 번씩), 두 삼각형이 가장 가까운 각을 찾기(볼 때마다 남은 각이 줄어 끝). 600차: 가운데 값으로 가르기 셋(두 끝이 마주 오고, 고르는 쪽은 늘 줄어든다)
      // 617차: 삼각형에 걸칠 수 있는 원호를 줄 세운 데서 반씩 줄여 찾기
      'src/app/movesweep.ts': 7,
      // 624차: 공차 쌓기 — 조일 폭을 반씩 좁혀 찾기(정수 lo · hi가 만나면 끝)
      'src/app/stack.ts': 1,
      // 600차: 이름표 벌리기 — 닿은 덩이를 묶을 때마다 덩이가 하나씩 줄어 끝
      'src/app/stackpic.ts': 1,
      'src/app/edges.ts': 2,
      'src/app/exactbound.ts': 1,
      // 589차: 고른 부품 담기 — 제품마다 닿는 개체 훑기(개체마다 이름표가 두 번까지만 바뀐다)와 쓰지 않은 번호 찾기(파일의 번호가 유한하다), 이은 번호의 파일 찾기, 종이의 치수 글을 겹치지 않게 묶기(묶음이 하나씩 준다)
      'src/app/extract.ts': 2,
      // 625차: 정보를 지운 STEP — 닿는 개체 훑기(개체마다 한 번 표시), 따옴표의 끝과 낱말의 끝 찾기 둘, 남은 글 세기(모두 글의 끝에서 그친다)
      'src/app/scrub.ts': 4,
      'src/app/flatdims.ts': 1,
      'src/app/stepjob.ts': 1,
      // 582차 +1: 함께 움직이는 앞부분을 네 칸씩 세기(목록 길이로 끝)
      'src/app/explode.ts': 2,
      'src/app/explodesnap.ts': 1,
      'src/app/explodetweak.ts': 1,
      // 548차: objNames — 쓰지 않은 이름이 나올 때까지 번호를 하나씩(이름 수가 유한해 그물 수 안에서 끝남)
      'src/app/export.ts': 1,
      'src/app/faces.ts': 2,
      'src/app/format.ts': 1,
      // 547차: fitAt — 삼각형 번호로 면을 반씩 찾기(정수 lo · hi 사이가 1이면 끝, 좌표에 기대지 않음)
      // 557차: 구멍 찾기 — 묶음 대표 찾기 · 이어진 벽 모으기(모두 셈이 줄면 끝난다). 559차: 해시 칸 늘리기는 단면 윤곽과 함께 쓰는 points.ts로(3 → 2 + 1)
      // 560차 +3: 같은 줄의 고리를 높이 차례로 이분 탐색(lo · hi가 만나면 끝)하고 그 자리부터 차례로 읽기(배열 길이로 끝), 물린 겹친 구멍 거두기(한 번 거둔 것은 다시 넣지 않음)
      // 561차 +2: 주인 없는 모서리를 고리 길이 안에서 건너뛰기 · 단을 높이 차례의 앞자리로 당기기(번호가 0이면 끝)
      'src/app/holes.ts': 7,
      // 573차: 지시선 다시 놓기 — 글을 놓아 볼 자리를 고리마다 셈하기(고리가 1.15배씩 멀어져 상한에서 끝, 상한이 수가 아니면 무한대에서 끝) · 놓을 것이 없어질 때까지 하나씩 놓기(자리의 번호가 늘기만 한다)
      'src/app/holesheet.ts': 2,
      // 594차: 단면을 셋까지 고르는 고리(남은 규격이 있는 동안 — 고를 것이 없으면 그친다)
      'src/app/inside.ts': 1,
      'src/app/interference.ts': 1,
      // 565차: 파일 이름의 가운데를 한 글자씩 줄이기(남은 글자 수가 0이면 끝)
      'src/app/nameink.ts': 1,
      'src/app/overlap.ts': 2,
      // 565차: 그림이 드는 표준 축척까지 한 단씩 내리기(그림의 크기는 그 앞에서 유한한지 보므로, 줄이면 언젠가 든다)
      'src/app/paper.ts': 1,
      // 579차: 부품 번호를 가리킬 그림을 좋은 것부터 보기(되풀이마다 볼 그림이 하나씩 준다)
      'src/app/partspot.ts': 1,
      // 565차: 베지에를 한 점에서 나누기(되풀이마다 점이 하나씩 준다)
      'src/app/pdf.ts': 1,
      'src/app/points.ts': 1,
      // 562차: 투영도 — 가림을 찾는 상자 나무(고르기 넷, 훑기 하나) · 면마다의 삼각형 묶음 · 같은 매듭 건너뛰기 · 보임이 바뀌는 자리 반씩 좁히기(폭 1e-9 비율이면 끝) ·
      // 토막 이분 탐색 · 겹친 토막 차례로 읽기 둘 · 꺾은선 매개변수 찾기(모두 배열 길이나 번호로 끝나거나 폭이 반씩 준다. 비교라 NaN이면 멈춘다)
      // 580차 +1: 분해도의 따라간 선이 가려지기 시작하는 자리 반씩 좁히기. 585차 +1: 앞 그림의 같은 토막을 차례로 찾기(배열 길이로 끝남)
      'src/app/project.ts': 14,
      // 595차: 앞 판을 읽어 견주는 고리(할 일이 있는 동안 — 나아간 만큼만 말한다)
      'src/app/revisejob.ts': 1,
      // 594차: 구멍 표의 단을 하나 더 늘릴 때까지 높이를 낮추기(되풀이마다 2.5 mm씩 줄어 가장 낮은 높이에서 끝)
      'src/app/projectpdf.ts': 1,
      // 580차: 이어진 부품들의 묶음 대표 찾기(거칠 때마다 대표 쪽으로 간다)
      'src/app/trails.ts': 1,
      // 582차: 서로 막는 부품들의 묶음 찾기(부품과 화살을 한 번씩 보면 끝난다)
      // 603차: 용접 — 한 조각의 자리를 앞으로만 옮기는 찾기(토막 수까지)와 나눌 구간의 더미(깊이로 막는다)
      'src/app/weld.ts': 2,
      // 602차: 자른 토막을 묶는 뿌리 찾기 — 번마다 뿌리 쪽으로 한 칸(토막 수까지)
      // 606차: 붙은 덩이의 우두머리 찾기도(1 → 2 — 갈 때마다 반으로 줄고 우두머리는 자기를 가리켜 끝난다)
      // 614차: 꼭짓점의 번호 묶기(머리까지 오르기 — 반씩 줄어 끝, 2 → 3). 담은 상자의 그림 — 칠할 차례 세우기(하나씩 줄어 끝)
      'src/app/tubes.ts': 3,
      'src/app/packpic.ts': 1,
      // 615차: 칠할 넓이 — 조각 잇기(머리까지 오르기) · 줄에 드는 변 더하기 · 사다리꼴 찾기(반씩 줄어 끝)
      // 616차: 띠 찾기(반씩 줄어 끝) · 아래 띠의 구간 넘기기(앞으로만), 테두리를 고리로 잇기(쓴 변을 하나씩 지움). 덩이 묶기(머리까지 오르기) 둘
      'src/app/carve.ts': 5,
      'src/app/coat.ts': 5,
      // 617차: 요약의 반지름을 가까운 것끼리 묶기(차례로 앞으로만) · 가장 가까운 반지름을 반씩 줄여 찾기
      'src/app/made.ts': 2,
      'src/app/pullout.ts': 2,
      // 619차: 손이 끼일 데 — 칸을 나누기 · 두 걸음 사이를 좁히기 · 겉을 따라 내려가기 · 칸을 잇기 · 덩이의 번호를 끝까지 따라가기(칸이나 걸음이 줄거나 다 본 것을 빼며 끝난다), 나무를 내려가기 셋
      // 620차: 걸음 사이를 좁혀 골을 찾기를 더함(9 → 10)
      'src/app/pinch.ts': 10,
      // 620차: 이어 움직이기 — 끝까지 걷기(걸음의 한도가 있고, 끝자리가 바뀌지 않으면 그만둠) · 갈라지는 데를 지나친 걸음을 빼기 · 자세가 든 걸음을 둘로 찾기
      'src/app/linkage.ts': 3,
      // 621차: 이어 움직이는 동안 걸리는 데 — 나무를 내려가기. 622차: 가까운 줄만 남기기(하나씩 준다)
      'src/app/linksweep.ts': 2,
      // 621차의 것을 622차에 뗌 — 자세가 든 구간을 둘로 찾기 · 갈 수 있는 데까지의 구간을 둘로 찾기(모두 줄며 끝난다)
      'src/app/linkway.ts': 3,
      'src/app/teeth.ts': 2,
      'src/app/pinchskin.ts': 3,
      'src/app/unmake.ts': 1,
      // 584차: 조립 차례 — 단계마다 적어도 하나는 끼우므로 끼울 것이 하나씩 넘게 준다
      'src/app/assembly.ts': 1,
      'src/app/protocol.ts': 3,
      // 559차: 단면 윤곽 — 묶음 대표 찾기 · 한 줄의 교점 짝짓기 · 끊긴 토막 잇기(되풀이마다 목록이 하나씩 줄거나 그만둔다)
      // 561차 +1: 꺾인 점에 붙은 안내 점 빼기(목록이 하나씩 줄고 첫 점은 남긴다)
      'src/app/sectioncut.ts': 4,
      'src/app/selink.ts': 1,
      'src/app/tangent.ts': 1,
      'src/app/treeview.ts': 2,
      'src/archive.ts': 3,
      // 562차: 꺾임 매듭으로 나눈 토막 찾기(배열 길이로 끝남) — 곡선 · 곡면 하나씩. 581차 +2: 그 토막에 든 씨앗의 처음과 끝 찾기(배열 길이로 끝남)
      'src/curves.ts': 3,
      'src/edgecurve.ts': 1,
      'src/glyphtrace.ts': 1,
      // 555차: 경로 끝 마디 견주기 · 번호가 든 파일 이분 탐색(둘 다 배열 길이로 끝남)
      'src/join.ts': 2,
      // 577차: 훑는 선에 걸친 변의 목록에서 자리를 반씩 찾기(정수 번호 사이가 0이면 끝, 좌표에 기대지 않음)
      'src/manyholes.ts': 1,
      // 586차 +1: 현에 걸리는 첫 매듭의 이분 탐색(배열 길이로 끝남). 안쪽 적분의 두 고리는 되짚은 u의 바퀴 수만큼 돈다 — 다듬기가 반 바퀴 넘는 걸음을 받지 않아 몇 바퀴 안
      'src/massprops.ts': 5,
      // 569차: 삼각형 겉 — 상자 나무 훑기 둘 · 매끈하게 이어진 삼각형 모으기(쌓은 것이 비면 끝) · 묶음의 뿌리 찾기(정수 번호, 좌표에 기대지 않음)
      // 596차 +1: 좁은 자리에서 두 삼각형의 꼭짓점 셋을 차례로 맞춰 보기(셋에서 끝)
      'src/meshskin.ts': 5,
      // 434차 +2: expandKnots 끝 매듭 앞·뒤 같은 값 줄 세기(`a < out.length`·`b < out.length`로 끝남)
      // 562차 +1: 같은 매듭 값 겹수 세기(`j < U.length`로 끝남)
      'src/nurbs.ts': 8,
      'src/part21.ts': 25,
      // 518차 −1: aspectFaces 측면 탐색이 측면 256개 한도의 while 대신 차례 번호 for 고리(큐 끝까지 — 끝값에 기대지 않음)
      'src/pmi.ts': 1,
      // 519차 pmitext.ts −1(0이라 뺌): textLiterals가 글 256개 · 들른 개체 1,024개 한도의 while 대신 차례 번호 for 고리
      'src/propsjob.ts': 2,
      // 555차: 제품 구조 읽기를 structure.ts로 옮김 2 → 1 + 1
      // 588차: 판금 알아보기 — 윤곽을 한 바퀴 도는 줄(토막 수로 끝을 둠)과 구멍 짝을 반씩 좁혀 찾는 줄
      // 591차: 같은 축의 벽을 한 묶음으로 잇는 뿌리 찾기
      'src/app/fits.ts': 1,
      // 592차: 양쪽 접시 구멍의 가운데 벽을 반씩 좁혀 찾는 줄
      'src/app/sheetmetal.ts': 3,
      // 592차: 볼록 껍질에서 오목한 점을 빼는 줄(점의 수로 끝을 둠)
      'src/app/stock.ts': 1,
      'src/scene.ts': 1,
      'src/structure.ts': 1,
      'src/surfaces.ts': 1,
      // 568차: 묶음의 뿌리 찾기(정수 번호 — 저를 가리키면 끝, 좌표에 기대지 않음)
      'src/facetags.ts': 2,
      // 566차: 매듭 칸을 반씩 찾기(정수 번호 사이가 0이면 끝, 좌표에 기대지 않음)
      'src/shapesame.ts': 1,
      // 583차 +1: 뒤집기의 쌓은 모서리(legalize) — earcut refine과 같은 고리라 뒤집을수록 외접원 조건이 나아져 끝나고, 좌표가 NaN이면 뒤집지 않는다
      // 601차 +1: 점을 담는 칸의 수를 두 배씩 늘리기(spaced) — 모서리 수(정수)에만 기댄다
      'src/tessellate.ts': 9,
      'src/wire.ts': 1,
      'src/worker/parse.worker.ts': 1,
    });
  });

  it('265차 고침 줄: 관성 기준점(G1)·보기 링크 자릿수(G2)·작은 값 글(G3)·그물 좌표 크기 허용치(G4 — 다듬기·접점·교차점)', () => {
    const phys = textOf('src/app/physics.ts');
    // 550차: keepTiny는 display.ts로(Fmt.area · vol도 쓴다)
    const display = textOf('src/app/display.ts');
    const props = textOf('src/app/propsview.ts');
    const link = textOf('src/app/viewlink.ts');
    const exact = textOf('src/app/exactdist.ts');
    const curve = textOf('src/app/curvesnap.ts');
    const cross = textOf('src/app/edgecross.ts');
    expect([
      phys.includes('const qq = (q ??= c);'),
      phys.includes('+ t0[i]! - qq[i]!) as V3;'),
      phys.includes('const o = q ?? [0, 0, 0];'),
      phys.includes('(centroid[Math.floor(n / 3)]! - o[Math.floor(n / 3)]!) * (centroid[n % 3]! - o[n % 3]!)'),
      display.includes('export function keepTiny('),
      display.includes('v.toLocaleString(locale, { maximumSignificantDigits: 3 })'),
      props.includes('const n = keepTiny((v, dg) => f.num(v, dg), f.locale);'),
      props.includes("else r('부피', `${ax}${vol(pp.volume)}`);"),
      props.includes("r('겉넓이', `${pp.areaExact ? '' : '≈ '}${area(pp.area)}`);"),
      props.includes("else r('질량', `${ax}${massText(pp.mass, n)}`);"),
      props.includes('const t = (v: number) => inertiaText(v, n);'),
      link.includes('const n7 = (v: number, scale?: number): string => {'),
      link.includes('const k = scale ? Math.ceil(Math.log10(Math.abs(v) / scale)) - 3 : 0;'),
      link.includes('return String(Number(v.toPrecision(k > 0 ? Math.min(17, 7 + k) : 7)));'),
      link.includes('...c.target.map((x) => n7(x, c.distance))'),
      link.includes('n7(v.sec.offset, v.cam?.distance)'),
      exact.includes('const mag = (G: ExactGeo, P: V3): number => Math.max(...((G.src && toLocal(G.src.mesh, P)?.p) || P).map(Math.abs));'),
      exact.includes('+ 1e-6 * (1 + mag(A, ea.P));'),
      exact.includes('+ 1e-6 * (1 + mag(B, eb.P));'),
      curve.includes('dist(q, p) <= 1e-6 * (1 + Math.max(...(toLocal(mesh, p)?.p ?? p).map(Math.abs)))'),
      cross.includes('dist(q, p) <= 1e-6 * (1 + mag(toLocal(mesh, p)?.p ?? p))'),
      cross.includes('for (let k = s0 * 6; k < s1 * 6; k++) lm = Math.max(lm, Math.abs(E[k]!));'),
      cross.includes('const eps = 1e-7 * (1 + lm + dist(eb[0], eb[1])) + 1e-15 * size;'),
      cross.includes('1e-6 * (1 + mag(lp ?? P))'),
    ]).toEqual(Array(24).fill(true));
  });
});

// ───────────────────────── 2부: 순수 함수 ─────────────────────────

/** 한 변 a 정육면체 그물(꼭짓점은 묶음 원점 기준 ±a/2 — origin을 주면 그 자리, 삼각형 12, 바깥에서 반시계) */
function cubeMesh(id: string, a: number, origin?: V3, closed = true): Mesh3d {
  const h = a / 2;
  const P = Float32Array.from({ length: 24 }, (_, k) => ((Math.floor(k / 3) >> k % 3) & 1 ? h : -h));
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  const I = Uint32Array.from(quads.flatMap((q) => [q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!]));
  return { id, positions: P, indices: I, color: [1, 1, 1, 1], closed, ...(origin ? { origin } : {}) } as Mesh3d;
}
/** 넓이만 있는 판(z = 0, a × a, 열린 메시) */
function plateMesh(id: string, a: number): Mesh3d {
  return { id, positions: Float32Array.from([0, 0, 0, a, 0, 0, a, a, 0, 0, a, 0]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), color: [1, 1, 1, 1] } as Mesh3d;
}
const node = (name: string, meshIds: string[], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** 3D 점(CARTESIAN_POINT 좌표 셋)을 모두 d만큼 옮긴 STEP — 맥락·배치 원점도 함께 옮겨 자리 변환은 그대로, 장면이 통째로 옮겨진다 */
function shifted(bytes: Uint8Array, d: number): Uint8Array {
  const text = new TextDecoder()
    .decode(bytes)
    .replace(/CARTESIAN_POINT\('([^']*)',\(([^,()]+),([^,()]+),([^,()]+)\)\)/g, (_, n: string, x: string, y: string, z: string) => `CARTESIAN_POINT('${n}',(${[x, y, z].map((v) => r(Number(v) + d)).join(',')}))`);
  return new TextEncoder().encode(text);
}
/** 43차 교차 장면(d만큼 옮김): 장면·모서리·면 표와 제품 이름 → 첫 그물 */
function crossScene(d: number) {
  const bytes = shifted(crossStep(), d);
  const { scene } = stepToSceneDeferred(bytes);
  const doc = createDoc('cross.stp', bytes.length, { scene, ms: 0 } as never);
  const byName = (name: string): Mesh3d => {
    let id: string | undefined;
    const walk = (n: ProductNode): void => {
      if (n.name === name && n.meshIds.length) id ??= n.meshIds[0];
      n.children.forEach(walk);
    };
    doc.products.forEach(walk);
    return scene.meshes.find((m) => m.id === id)!;
  };
  return { scene, ex: doc.edges!, fx: doc.faces!, byName };
}

describe('265차 순수 함수: 원점에서 먼 모델의 셈(라)과 통과 근거', () => {
  it('(라) 관성: 원점에 둔 3 mm 강철 정육면체와 1e9 둘레에 둔 같은 정육면체의 주 관성 모멘트가 m(a² + a²)/12와 1e-6 안으로 같다(고치기 전 — 세계 원점 기준 J가 자릿수를 잃음)', () => {
    const m = 7850 * 27e-9;
    const I = (m * 18e-6) / 12;
    const at = (o?: V3) => physProps([cubeMesh('c', 3, o)], null, { sceneMm: 1, densityOf: () => 7850 });
    const near = at();
    const far = at([D, D, D]);
    expect([near.inertia!.principal.map((v) => Math.abs(v / I - 1) < 1e-9), far.inertia!.principal.map((v) => Math.abs(v / I - 1) < 1e-6), dist(far.centroid!, [D, D, D]) < 1e-6]).toEqual([
      [true, true, true],
      [true, true, true],
      true,
    ]);
  });

  it('(라) 보기 링크: 1e9 둘레 대상점·단면 위치가 보는 거리의 1e-3 안으로 돌아오고, 값이 보는 거리의 1,000배 안인 보통 링크 글은 전(유효 숫자 7자리)과 같다', () => {
    const cam = { target: [D + 1.2345678, D - 2.5, D + 0.125] as V3, distance: 12.5, yaw: 0.7853981634, pitch: 0.5235987756, projection: 'perspective' as const };
    const back = decodeViewLink(`#${encodeViewLink({ cam, sec: { normal: [1, 0, 0], offset: D + 1.2345678 } })}`)!;
    const err = Math.max(...back.cam!.target.map((x, i) => Math.abs(x - cam.target[i]!)), Math.abs(back.sec!.offset - (D + 1.2345678)));
    const n7 = (v: number): string => String(Number(v.toPrecision(7)));
    const normal = { target: [10.123456789, -5.5, 2.25] as V3, distance: 50.123456, yaw: 0.7853981634, pitch: -0.25, projection: 'orthographic' as const };
    const zoom = { ...normal, target: [400.123456789, -0.5, 0] as V3, distance: 1 };
    expect([
      err <= cam.distance * 1e-3,
      encodeViewLink({ cam: normal, sec: { normal: [0, 0, 1], offset: 2.123456789 } }),
      encodeViewLink({ cam: zoom }),
    ]).toEqual([
      true,
      `view=cam:${[...normal.target, normal.distance, normal.yaw, normal.pitch].map(n7).join(',')},o;sec:0,0,1,${n7(2.123456789)}`,
      `view=cam:${[...zoom.target, zoom.distance, zoom.yaw, zoom.pitch].map(n7).join(',')},o`,
    ]);
  });

  it('(라) 최소 거리 다듬기: 잘린 경계 허용치는 그 쪽 그물 좌표 크기 — 1e9 둘레에서도 면 밖(1 mm 밖 꼴) 점을 받지 않는다(원점 그대로와 같은 null)', () => {
    const run = (o: V3): unknown => {
      const mesh = { id: 'm', positions: new Float32Array(9), origin: o } as unknown as Mesh3d;
      // x축과 나란한 곡선 꼴 개체(평평하지 않다고 둔다 — 다듬기를 탄다). 허용치가 1 mm를 넘을 때만 면 안으로 친다
      const A: ExactGeo = {
        dims: 1,
        flat: false,
        near: (q) => [q[0] - o[0]],
        ev: (x) => ({ P: [o[0] + x[0]!, o[1], o[2]], D: [[1, 0, 0]], H: [[0, 0, 0]] }),
        clamp: (x) => [x[0]!],
        atBound: () => 0,
        inside: (_x, tol) => tol >= 1,
        src: { mesh, face: 0 },
      };
      const a: V3 = [o[0] + 2, o[1], o[2]];
      const b: V3 = [o[0] + 2, o[1] + 3, o[2]];
      return refineClosest(A, pointGeo(b), { a, b, distance: 3 }, 10);
    };
    expect([run([0, 0, 0]), run([D, D, D])]).toEqual([null, null]);
  });

  it('(라) 붙잡기: 교차 장면을 통째로 1e9 옮겨도 삼각 판 아랫변이 원기둥 옆면을 뚫는 교차점·테두리 원 접점(중심이 앞 차례 점)이 원점 그대로와 같다', () => {
    const at = (d: number) => {
      const S = crossScene(d);
      const tri = S.byName('cross-line');
      const tt = S.ex.tables[S.ex.tableOf.get(tri.id)!]!;
      const edges = Array.from({ length: tt.kinds.length }, (_, e) => ({ e, x: edgeDetails(tri, tt, e, S.ex.kinds)! }));
      const low = edges.find(({ x }) => Math.abs(x.ends[0][2] - (10 + d)) < 1e-3 && Math.abs(x.ends[1][2] - (10 + d)) < 1e-3)!;
      const cross = crossingsOf(tri, tt, low.e, S.scene.meshes, S.ex, S.fx, null).map((s) => s.point);
      const rim = S.byName('rim-cylinder');
      const rt = S.ex.tables[S.ex.tableOf.get(rim.id)!]!;
      const circle = Array.from({ length: rt.kinds.length }, (_, e) => e).find((e) => {
        const x = edgeDetails(rim, rt, e, S.ex.kinds);
        return x?.kind === 'circle' && Math.abs(x.center![2] - (20 + d)) < 1e-3;
      })!;
      const known = [{ point: [d, d, 20 + d], kind: 'center' }] as unknown as SnapPoint[];
      const tangents = tangentSnapPoints(rim, rt, circle, S.ex.kinds, [50 + d, d, 20 + d], known).map((s) => s.point);
      return { cross, tangents };
    };
    const near = at(0);
    const far = at(D);
    const moved = (p: readonly number[]): V3 => [p[0]! - D, p[1]! - D, p[2]! - D];
    expect([near.cross.length, near.tangents.length, near.cross.every((p) => dist(p, [6, -8, 10]) < 1e-9)]).toEqual([1, 2, true]);
    expect([
      far.cross.length,
      far.cross.every((p) => dist(moved(p), [6, -8, 10]) < 1e-3),
      far.tangents.length,
      far.tangents.every((p) => near.tangents.some((q) => dist(moved(p), q) < 1e-5)),
    ]).toEqual([1, true, 2, true]);
  });

  it('통과 근거: 부품 하나·같은 자리 둘의 분해 계획(사방은 0 이동, X축은 떼기), 같은 자리 두 입체 간섭(안에 듦)·부피 0 쌍 겹친 부피 0, 열린 메시뿐이면 무게중심 없음, 0 행렬 고윳값, 부피 0 정확도 글, 큰·작은 수 글', () => {
    const a = cubeMesh('a', 3);
    const b = cubeMesh('b', 3);
    const items = [a, b] as unknown as LookItem[];
    const pair = [node('pair', [], [node('a', ['a']), node('b', ['b'])])];
    const one = explodePlan([a] as unknown as LookItem[], [node('a', ['a'])], 'step');
    const free = explodePlan(items, pair, 'step');
    const onX = explodePlan(items, pair, 'step', 'x');
    const movesX = [...explodeMoves(onX, 1)].map(([id, v]) => [id, v.map((x) => x + 0)]);
    expect([one.levels, one.steps.size, free.levels, explodeMoves(free, 1).size, onX.stacked, movesX]).toEqual([0, 0, 0, 0, 1, [['b', [3.75, 0, 0]]]]);
    const hit = findInterference([a, b] as never);
    expect(hit.pairs.map((p) => [p.a, p.b, p.count, !!p.inside])).toEqual([['a', 'b', 0, true]]);
    expect(overlapVolume(plateMesh('p', 3), plateMesh('q', 3))).toEqual({ volume: 0, err: 0, rays: 0, skipped: 0 });
    const flat = physProps([plateMesh('p', 3)], null, { sceneMm: 1, densityOf: () => 7850 });
    expect([flat.closed, flat.open, flat.volume, flat.centroid, flat.mass, flat.inertia, flat.area]).toEqual([0, 1, 0, null, null, null, 9]);
    expect(symEigen3([0, 0, 0, 0, 0, 0, 0, 0, 0]).values.every(Number.isFinite)).toBe(true);
    expect(accuracyText({ exact: false, volumeBound: 0, volume: 0 }).text).toBe('근삿값(화면용 삼각형)');
    // 큰 값은 Intl 묶음(지수 글 없음 — 21자리 넘는 자리의 수는 엔진 몫이라 꼴만 본다)
    const f = new Fmt('mm');
    expect([f.len(1e9), f.len(0.001), /^1(,\d{3}){9} mm³$/.test(f.vol(1e27)), /^1(,\d{3}){7}$/.test(f.num(1e21)), f.pt([D + 1.5, -D, 0])]).toEqual([
      '1,000,000,000 mm',
      '0.001 mm',
      true,
      true,
      '1,000,000,001.5, -1,000,000,000, 0',
    ]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

const enc = new TextEncoder();
/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253·262차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

/** 모델 STEP 글: 제품 하나(형상 항목들), 밀도(null이면 없음, 0이면 0), 길이 단위(SI 접두어로 바꾸면 km·µm, inch) */
function model(name: string, items: (w: StepText) => number[], o: { density?: number | null; si?: string; unit?: 'mm' | 'inch'; rep?: string } = {}): string {
  const w = new StepText();
  const ctx = w.context(o.unit ?? 'mm');
  const p = w.product(name, items(w), ctx, o.rep);
  if (o.density !== null) w.density(p.pd, o.density ?? 7850, ctx);
  const t = w.toString(`${name}.stp`);
  return o.si ? t.replace('SI_UNIT(.MILLI.,.METRE.)', `SI_UNIT(.${o.si}.,.METRE.)`) : t;
}
const cubeAt = (a: number, at: P3 = [0, 0, 0]) => (w: StepText) => [cube(w, a, at, 'body').solid];
/** 평면 판 하나(z = 0, 10 × 10 — 열린 면, FACE_BASED_SURFACE_MODEL) */
function flatFace(w: StepText): number[] {
  const P: P3[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
  ];
  const V = P.map((p) => w.vertex(p));
  const es = P.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, P[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  return [w.add('FACE_BASED_SURFACE_MODEL', `'',(#${w.add('CONNECTED_FACE_SET', `'',(#${face})`)})`)];
}
/** 같은 블록을 같은 자리에 두 번 놓은 조립 */
function coincident(): string {
  const w = new StepText();
  const ctx = w.context('mm');
  const block = w.product('block', [cube(w, 3, [0, 0, 0], 'body').solid], ctx);
  w.density(block.pd, 7850, ctx);
  const g1 = w.ax2([0, 0, 0]);
  const g2 = w.ax2([0, 0, 0]);
  const root = w.product('pair', [g1, g2], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, block, g1, 'block-1');
  w.place(root, block, g2, 'block-2');
  return w.toString('pair.stp');
}

/** 520차: 블록 둘(둘째는 X로 5 옮김) 조립 — 길이 단위는 SI 접두어 si(분해 손질 낱말 0/0 · 0/1) */
function pairText(name: string, si: string): string {
  const w = new StepText();
  const ctx = w.context('mm');
  const block = w.product('block', [cube(w, 3, [0, 0, 0], 'body').solid], ctx);
  const g1 = w.ax2([0, 0, 0]);
  const g2 = w.ax2([5, 0, 0]);
  const root = w.product(name, [g1, g2], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, block, g1, 'block-1');
  w.place(root, block, g2, 'block-2');
  return w.toString(`${name}.stp`).replace('SI_UNIT(.MILLI.,.METRE.)', `SI_UNIT(.${si}.,.METRE.)`);
}

/** 해석 결과의 범위를 깨뜨려 줄 파일 이름(8) */
const BAD_BOUNDS = 'badbounds.stp';

/** 해석 워커 대신(253·262차 꼴 — 같은 해석 함수). BAD_BOUNDS 이름이면 장면 범위를 NaN으로 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (m.name === BAD_BOUNDS) result.scene.bounds = { min: [NaN, NaN, NaN], max: [NaN, NaN, NaN] };
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
  startEl: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const clip = { text: null as string | null };

describe('265차 실제 앱: 끝값 모델을 열고 맞춤 보기·정보·속성·분해·단면·보기 링크를 돌아도 NaN·Infinity·지수 글·0 나눔이 없다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };
  const uncaught: string[] = [];
  const onRejection = (x: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(x)}`);
  const onException = (x: unknown): void => void uncaught.push(`uncaughtException: ${errorText(x)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  /** 모델마다 (가) 어긴 것 */
  const found: string[] = [];

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(253~264차와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: (t: string): Promise<void> => ((clip.text = t), Promise.resolve()) }) });
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (saved.clipboard) Object.defineProperty(navigator, 'clipboard', saved.clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    fast.restore();
  });

  /** 앱이 할 일이 없을 때까지(564차 — idle.ts). beforeAll이 넣는다 */
  let fast: ReturnType<typeof fastApp>;
  const settle = (): Promise<void> => fast.settle();
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  const toasts = (): Element[] => [...root.querySelector('.toasts')!.children];
  const toastText = (t: Element): string => t.querySelector(':scope > span')?.textContent ?? '';
  /** 패널 줄(이름 dt → 값 dd)과 안내 글 */
  const rows = (): Record<string, string> => Object.fromEntries([...body().querySelectorAll('.prop-row')].map((x) => [x.querySelector('dt')?.textContent ?? '', x.querySelector('dd')?.textContent ?? '']));
  const hints = (): string[] => [...body().querySelectorAll('p.hint')].map((x) => x.textContent ?? '');

  /** (가): 글·말풍선·칸 값에 NaN·Infinity·지수 글(1e+21 꼴)이 없고, 카메라·단면 값이 유한하다 */
  function bad(label: string): string[] {
    const out: string[] = [];
    const BAD = /NaN|Infinity|\d[eE][+-]\d/;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (BAD.test(n.nodeValue ?? '')) out.push(`${label}: 글 ${JSON.stringify((n.nodeValue ?? '').slice(0, 80))}`);
    for (const el of root.querySelectorAll('*'))
      for (const a of el.attributes)
        if (/NaN|Infinity/.test(a.value) || (/^(?:title|aria-label|aria-valuetext|value)$/.test(a.name) && BAD.test(a.value))) out.push(`${label}: @${a.name} ${a.value.slice(0, 80)}`);
    for (const i of root.querySelectorAll('input')) if (BAD.test(i.value)) out.push(`${label}: 칸 ${i.className} ${i.value}`);
    const c = app.viewer?.getCamera();
    if (c && !([...c.target, c.distance, c.yaw, c.pitch].every(Number.isFinite) && c.distance > 0)) out.push(`${label}: 카메라 ${JSON.stringify(c)}`);
    const st = app.viewer?.section;
    if (st && ![...st.normal, st.offset, st.position, st.min, st.max].every(Number.isFinite)) out.push(`${label}: 단면 ${JSON.stringify(st)}`);
    return out;
  }

  /** 열린 문서 한 바퀴: 맞춤 보기 → 정보 탭 → 속성 탭 → 분해 100%·X축 → 접기 → 단면 X 끝 → 끄기. 정보·속성 줄과 안내 글 */
  async function tour(label: string): Promise<{ info: Record<string, string>; props: Record<string, string>; notes: string[] }> {
    app.fit();
    await settle();
    found.push(...bad(`${label} 맞춤 보기`));
    inner.panel.setTab('info');
    await settle();
    const info = rows();
    found.push(...bad(`${label} 정보`));
    inner.panel.setTab('props');
    await settle();
    const props = rows();
    const notes = hints();
    found.push(...bad(`${label} 속성`));
    app.toggleExplode(true);
    app.setExplode(1);
    await settle();
    found.push(...bad(`${label} 분해`));
    app.setExplodeAxis('x');
    await settle();
    found.push(...bad(`${label} 분해 X`));
    app.setExplodeAxis('free');
    app.toggleExplode(false);
    app.setSectionAxis('x');
    app.setSectionPosition(1);
    await settle();
    found.push(...bad(`${label} 단면`));
    app.setSectionAxis(null);
    app.fit();
    await settle();
    found.push(...bad(`${label} 끝`));
    process.stderr.write(`[r265] ${label}: 정보 범위 ${info['범위 크기'] ?? '없음'} · 속성 ${JSON.stringify(props)} · 안내 ${notes.length}\n`);
    return { info, props, notes };
  }
  /** 열기(해석·올리기·연 뒤 알림까지) */
  async function open(name: string, text: string): Promise<boolean> {
    for (const t of toasts()) t.remove();
    const ok = await app.openFile(fileOf(name, enc.encode(text)), false);
    await settle();
    return ok;
  }
  const NO_SOLID = '닫힌 입체가 없어 부피·질량·무게중심을 구하지 못했습니다(열린 면·얇은 판).';
  // 시험마다 (가) 어긴 것을 새로 모은다(앞 시험의 것이 뒤 시험에 남지 않게)
  beforeEach(() => void (found.length = 0));

  it('(1) 빈 모델(제품 구조만): 이미 있는 「그릴 형상 …을 찾지 못했습니다」 오류 알림과 시작 화면 오류 줄, 덮개 없이 예제를 열 수 있는 채', async () => {
    expect(await open('empty.stp', model('empty', () => []))).toBe(false);
    const errors = toasts().filter((t) => t.classList.contains('error'));
    const text = errors.map(toastText).join(' ');
    process.stderr.write(`[r265] (1) 빈 모델 알림: ${text}\n`);
    expect([app.doc, errors.length, text.includes('그릴 형상(B-rep·삼각형)을 찾지 못했습니다.'), inner.startEl.hidden, app.loading]).toEqual([null, 1, true, false, null]);
    expect(bad('(1)')).toEqual([]);
  }, 20_000);

  it('(2) 점 하나·선 하나(범위 상자 크기 0인 축): 열리고 한 바퀴에 NaN·0 나눔이 없으며 속성은 「닫힌 입체가 없어 …」', async () => {
    expect(await open('point.stp', model('point', (w) => [w.add('GEOMETRIC_SET', `'',(#${w.pt([5, 5, 5])})`)], { rep: 'SHAPE_REPRESENTATION', density: null }))).toBe(true);
    const p = await tour('(2) 점');
    const lineItems = (w: StepText): number[] => [w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([10, 0, 0])})`)})`)];
    expect(await open('line.stp', model('line', lineItems, { rep: 'SHAPE_REPRESENTATION', density: null }))).toBe(true);
    const l = await tour('(2) 선');
    expect([p.notes.includes(NO_SOLID), l.notes.includes(NO_SOLID), l.info['범위 크기']]).toEqual([true, true, '10 × 0 × 0 mm']);
    expect(found).toEqual([]);
  }, 30_000);

  it('(3)·(7) 아주 작은(0.001 mm 정육면체·3 µm 단위)·아주 큰(1e9 mm) 모델: 크기 글이 읽을 만하고 0이 아닌 부피·질량·관성이 「0」으로 뭉개지지 않는다', async () => {
    const nonzero = (s: string | undefined): boolean => !!s && /[1-9]/.test(s);
    expect(await open('tiny.stp', model('tiny', cubeAt(0.001)))).toBe(true);
    const t = await tour('(3) 0.001 mm');
    expect(await open('micro.stp', model('micro', cubeAt(3), { si: 'MICRO' }))).toBe(true);
    const u = await tour('(7) 3 µm');
    expect(await open('huge.stp', model('huge', cubeAt(1e9)))).toBe(true);
    const h = await tour('(3) 1e9 mm');
    expect(found).toEqual([]);
    expect([t.props['외형 크기'], u.props['외형 크기'], h.props['외형 크기']]).toEqual(['≈ 0.001 × 0.001 × 0.001 mm', '≈ 0.003 × 0.003 × 0.003 mm', '≈ 1,000,000,000 × 1,000,000,000 × 1,000,000,000 mm']);
    expect([t, u, h].map((x) => ['부피', '질량', '주 관성 모멘트'].map((k) => nonzero(x.props[k])))).toEqual([
      [true, true, true],
      [true, true, true],
      [true, true, true],
    ]);
  }, 40_000);

  it('(4) 원점에서 먼 작은 부품(1e9 둘레 3 mm): 관성 글이 원점에 둔 같은 부품과 같고, 보기 링크의 대상점·단면 위치가 보는 거리의 1e-3 안으로 돌아오며, STL은 3 mm 그대로(515차)', async () => {
    expect(await open('near.stp', model('near', cubeAt(3)))).toBe(true);
    const near = await tour('(4) 원점 3 mm');
    expect(await open('far.stp', model('far', cubeAt(3, [D, D, D])))).toBe(true);
    const far = await tour('(4) 1e9 둘레 3 mm');
    expect(found).toEqual([]);
    const keys = ['부피', '질량', '주 관성 모멘트', '관성 Ixx · Iyy · Izz', '외형 크기'];
    expect(keys.map((k) => far.props[k])).toEqual(keys.map((k) => near.props[k]));
    // 보기 링크(카메라·단면 — 단면은 X 가운데)
    app.setSectionAxis('x');
    await settle();
    const cam = app.viewer!.getCamera();
    const st = app.viewer!.section!;
    clip.text = null;
    await app.copyViewLink();
    await settle();
    const link = decodeViewLink(new URL(clip.text ?? 'http://x/').hash)!;
    const err = Math.max(...link.cam!.target.map((x, i) => Math.abs(x - cam.target[i]!)), Math.abs(link.sec!.offset - st.offset));
    process.stderr.write(`[r265] (4) 보기 링크 ${clip.text} · 거리 ${cam.distance} · 오차 ${err}\n`);
    expect([Math.abs(st.offset - (D + 1.5)) < 1e-6, err <= cam.distance * 1e-3]).toEqual([true, true]);
    app.setSectionAxis(null);
    await settle();
    // 515차: 「STL — 보이는 것」은 원점 가까이로 옮겨 담아 3 mm 그대로이고 알림이 옮긴 거리를 말한다(전에는 32비트 좌표라 1e9 둘레 64 mm 눈금 — 크기 0).
    // OBJ는 원래 자리(소수 4자리) 그대로. 변환 쪽과 같은 함수(tests/convert/meshjob.test.ts 515차)
    const got: Record<string, Blob> = {};
    const own = app as unknown as { deliver: (b: Blob, name: string) => Promise<string> };
    own.deliver = async (b, name) => ((got[name.split('.').pop()!] = b), 'saved');
    try {
      for (const t of toasts()) t.remove();
      await app.exportMesh('stl', 'visible');
      await app.exportMesh('obj', 'visible');
    } finally {
      delete (own as { deliver?: unknown }).deliver;
    }
    const bytes = (b: Blob): Promise<ArrayBuffer> => new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as ArrayBuffer);
      r.readAsArrayBuffer(b);
    });
    const dv = new DataView(await bytes(got.stl!));
    const xs = Array.from({ length: dv.getUint32(80, true) * 9 }, (_, i) => dv.getFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, true));
    const span = (vs: number[]): number[] => [0, 1, 2].map((k) => Math.max(...vs.filter((_, i) => i % 3 === k)) - Math.min(...vs.filter((_, i) => i % 3 === k)));
    const v = new TextDecoder().decode(await bytes(got.obj!)).split('\n').filter((l) => l.startsWith('v ')).flatMap((l) => l.slice(2).split(' ').map(Number));
    expect([span(xs).map((s) => Math.abs(s - 3) < 1e-4), Math.max(...xs) < 1e4, span(v).map((s) => Math.abs(s - 3) < 1e-4), Math.min(...v) === D]).toEqual([[true, true, true], true, [true, true, true], true]);
    expect(toasts().map(toastText)).toEqual([
      'STL로 내보냈습니다: 메시 1개 · 삼각형 12개 · 단위 mm. 원점에서 먼 모형이라 STL은 원점 가까이로 옮겨 담았습니다(X -1,000,000,000 · Y -1,000,000,000 · Z -1,000,000,000만큼). 원래 자리가 필요하면 OBJ로 내보내십시오.',
      'OBJ로 내보냈습니다: 메시 1개 · 삼각형 12개 · 단위 mm.',
    ]);
  }, 40_000);

  it('547차 단면·분해를 켜고 내보내면 파일은 자르지 않은 부품을 조립 자리로 담고(끈 때와 같은 바이트) 알림이 그 사실을 말한다', async () => {
    expect(await open('pair.stp', coincident())).toBe(true);
    const own = app as unknown as { deliver: (b: Blob, name: string) => Promise<string> };
    let sent = '';
    own.deliver = async (b) => {
      sent = await new Promise<string>((ok) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result));
        r.readAsDataURL(b);
      });
      return 'saved';
    };
    const run = async (kind: 'stl' | 'obj'): Promise<[string, string]> => {
      for (const t of toasts()) t.remove();
      await app.exportMesh(kind, 'visible');
      return [sent, toasts().map(toastText).join('|')];
    };
    try {
      const plain = { stl: await run('stl'), obj: await run('obj') };
      const cut = '단면은 보기만 자르므로 자르지 않은 온전한 부품을 담았습니다.';
      const spread = '분해해 벌린 자리가 아니라 원래 조립 자리로 담았습니다.';
      const told = async (notes: string[]): Promise<void> => {
        for (const kind of ['stl', 'obj'] as const) expect(await run(kind)).toEqual([plain[kind][0], [plain[kind][1], ...notes].join(' ')]);
      };
      expect(plain.stl[1]).toMatch(/^STL로 내보냈습니다: 메시 2개 · 삼각형 \d+개 · 단위 mm\.$/);
      app.setSectionAxis('x');
      await settle();
      await told([cut]);
      app.toggleExplode(true);
      await settle();
      await told([cut, spread]);
      app.setSectionAxis(null);
      await settle();
      await told([spread]);
      app.toggleExplode(false);
      await settle();
      await told([]);
    } finally {
      delete (own as { deliver?: unknown }).deliver;
      app.setSectionAxis(null);
      app.toggleExplode(false);
    }
  }, 40_000);

  it('(5)·(6) 열린 면 하나·밀도 0·같은 자리 두 부품: 「닫힌 입체가 없어 …」·「파일에 밀도가 없습니다 …」, 같은 자리 둘은 닫힌 입체 2개 — 분해·단면에 NaN 없음', async () => {
    expect(await open('flat.stp', model('flat', flatFace, { rep: 'SHAPE_REPRESENTATION' }))).toBe(true);
    const f = await tour('(5) 열린 면');
    expect(await open('nodensity.stp', model('nodensity', cubeAt(3), { density: 0 }))).toBe(true);
    const z = await tour('(5) 밀도 0');
    expect(await open('pair.stp', coincident())).toBe(true);
    const p = await tour('(6) 같은 자리 둘');
    expect(found).toEqual([]);
    expect([f.notes.includes(NO_SOLID), f.props['닫힌 입체 · 열린 메시'], z.notes.some((x) => x.startsWith('파일에 밀도가 없습니다')), '질량' in z.props, p.props['닫힌 입체 · 열린 메시']]).toEqual([
      true,
      '0 · 1',
      true,
      false,
      '2 · 0',
    ]);
  }, 40_000);

  it('(7) 단위 km·inch: 환산 뒤 큰 값·인치 글이 읽을 만하다(km 파일은 장면 단위 m — 3 km = 「3,000 m」)', async () => {
    expect(await open('km.stp', model('km', cubeAt(3), { si: 'KILO' }))).toBe(true);
    const k = await tour('(7) 3 km');
    expect(await open('inch.stp', model('inch', cubeAt(3), { unit: 'inch' }))).toBe(true);
    const i = await tour('(7) 3 in');
    expect(found).toEqual([]);
    expect([k.props['외형 크기'], i.props['외형 크기']]).toEqual(['≈ 3,000 × 3,000 × 3,000 m', '≈ 3 × 3 × 3 in']);
  }, 30_000);

  it('(7) 519차 단위 데시미터 · 피트: 장면 단위가 파일 단위의 갈래(데시미터 → mm, 피트 → in — 전에는 크기 짐작으로 in · m)', async () => {
    expect(await open('dm.stp', model('dm', cubeAt(3), { si: 'DECI' }))).toBe(true);
    const d = await tour('(7) 3 dm');
    const foot = model('foot', cubeAt(3), { unit: 'inch' }).replace("CONVERSION_BASED_UNIT('INCH'", "CONVERSION_BASED_UNIT('FOOT'").replace('LENGTH_MEASURE(25.4)', 'LENGTH_MEASURE(304.8)');
    expect(await open('foot.stp', foot)).toBe(true);
    const f = await tour('(7) 3 ft');
    expect(found).toEqual([]);
    expect([d.info['장면 단위'], d.info['파일 길이 단위'], d.props['외형 크기'], f.info['장면 단위'], f.info['파일 길이 단위'], f.props['외형 크기']]).toEqual([
      'mm',
      'decimetre',
      '≈ 300 × 300 × 300 mm',
      'in',
      'foot',
      '≈ 36 × 36 × 36 in',
    ]);
  }, 30_000);

  it('(7) 520차 옛 보기 링크 · 최근 문서 손질(단위 낱말 없음): 519차 앞 장면 단위(3 dm은 in, 3 ft는 m)로 적힌 값으로 읽어 같은 크기로 건다, 새 링크 · 손질은 낱말 unit을 담는다', async () => {
    const IN = 25.4;
    const viewer = () => app.viewer!;
    /** 카메라 대상점 · 거리와 단면 위치를 기준(ref)에 견준 비(소수 4자리) */
    const ratios = (ref: number[]): number[] => {
      const c = viewer().getCamera();
      return [...c.target, c.distance, viewer().section?.offset ?? NaN].map((x, i) => Number((x / ref[i]!).toFixed(4)));
    };
    /** 옛 판이 지금 보기와 X 단면(위치 off)을 담았을 링크(값 ÷ k — 옛 단위로) */
    const oldLink = (k: number, off: number): string => {
      const c = viewer().getCamera();
      return `#${encodeViewLink({ cam: { target: c.target.map((x) => x / k) as V3, distance: c.distance / k, yaw: c.yaw, pitch: c.pitch, projection: c.projection }, sec: { normal: [1, 0, 0], offset: off / k } })}`;
    };
    const copied = async (): Promise<string> => {
      clip.text = null;
      await app.copyViewLink();
      await settle();
      return new URL(clip.text ?? 'http://x/').hash;
    };
    const got: Record<string, unknown> = {};
    // 3 dm 정육면체(지금 mm · 옛 in): 옛 링크(in 값)를 걸면 카메라 · 단면이 맞춤 보기와 같은 크기
    expect(await open('dm.stp', model('dm', cubeAt(3), { si: 'DECI' }))).toBe(true);
    app.fit();
    await settle();
    const c0 = viewer().getCamera();
    const ref = [...c0.target, c0.distance, 150];
    await app.applyViewLink(decodeViewLink(oldLink(IN, 150))!);
    await settle();
    got.dmOld = ratios(ref);
    // 새 링크는 unit:mm을 담고, 되걸면 같은 자리
    app.fit();
    await settle();
    app.setSectionAxis('x');
    app.setSectionPosition(0.5);
    await settle();
    const fresh = await copied();
    got.dmNewU = /[;=]unit:mm(?:;|$)/.test(fresh);
    app.setSectionAxis(null);
    viewer().setCamera({ ...viewer().getCamera(), distance: c0.distance * 7, target: [0, 0, 0] });
    await app.applyViewLink(decodeViewLink(fresh)!);
    await settle();
    got.dmNew = ratios(ref);
    // 3 ft 정육면체(지금 in · 옛 m): 옛 링크(m 값)
    const foot = model('foot', cubeAt(3), { unit: 'inch' }).replace("CONVERSION_BASED_UNIT('INCH'", "CONVERSION_BASED_UNIT('FOOT'").replace('LENGTH_MEASURE(25.4)', 'LENGTH_MEASURE(304.8)');
    expect(await open('foot.stp', foot)).toBe(true);
    app.fit();
    await settle();
    const f0 = viewer().getCamera();
    await app.applyViewLink(decodeViewLink(oldLink(1000 / IN, 18))!);
    await settle();
    got.ftOld = ratios([...f0.target, f0.distance, 18]);
    // mm 파일은 낱말 없이 전과 같은 링크
    expect(await open('mm.stp', model('mm', cubeAt(3)))).toBe(true);
    got.mmU = (await copied()).includes('unit:');
    // 최근 문서 손질: 옛 판이 남긴 손질(in 값 1)과 옛 링크 손질(in 값 2)을 블록 둘 dm 조립에 — 받으면 mm 25.4 · 50.8,
    // 되돌린 뒤 남긴 손질은 unit: 'mm'을 담고 다시 열면 그대로
    const store = new Map<string, RecentEntry>();
    const mem: RecentBackend = {
      entries: async () => [...store.values()].map((e) => ({ ...e })),
      put: async (e) => void store.set(e.id, { ...e }),
      touch: async (e) => void store.set(e.id, { ...e }),
      data: async () => null,
      remove: async (ids) => ids.forEach((id) => store.delete(id)),
      clear: async () => store.clear(),
    };
    // 앱과 분해 손질 도구가 함께 든 최근 문서 저장소의 백엔드만 이 시험 동안 메모리로(jsdom은 IndexedDB 없음 — null)
    const own = (app as unknown as { recent: { backend: RecentBackend | null } }).recent;
    const keep = own.backend;
    own.backend = mem;
    try {
      const pair = pairText('pairdm', 'DECI');
      const id = `pairdm.stp:${enc.encode(pair).length}`;
      store.set(id, { id, name: 'pairdm.stp', size: enc.encode(pair).length, time: 1, explode: { v: 1, axes: { x: [['0/1', 1]] } } });
      const moved = (): number | undefined => app.doc?.tweaks?.moves('x').get('0/1')?.[0];
      expect(await open('pairdm.stp', pair)).toBe(true);
      await settle();
      got.recentOld = moved();
      await app.applyViewLink(decodeViewLink('#view=exp:100,step,x;exm:0.01+0/1:200')!);
      await settle();
      got.linkOld = moved();
      app.tweakTool!.undo();
      await settle();
      got.saved = store.get(id)?.explode;
      expect(await open('pairdm.stp', pair)).toBe(true);
      await settle();
      got.recentNew = moved();
    } finally {
      own.backend = keep;
    }
    process.stderr.write(`[r520] ${JSON.stringify(got)}\n`);
    expect(found).toEqual([]);
    expect(got).toEqual({
      dmOld: [1, 1, 1, 1, 1],
      dmNewU: true,
      dmNew: [1, 1, 1, 1, 1],
      ftOld: [1, 1, 1, 1, 1],
      mmU: false,
      recentOld: 25.4,
      linkOld: 50.8,
      saved: { v: 1, axes: { x: [['0/1', 25.4]] }, unit: 'mm' },
      recentNew: 25.4,
    });
  }, 40_000);

  it('(8) 깨진 범위(NaN): 이미 있는 범위 경고가 정보 탭 경고와 연 뒤 알림에 들고, 정보 탭 범위는 「—」(NaN 글 없음)', async () => {
    expect(await open(BAD_BOUNDS, model('bad', cubeAt(3)))).toBe(true);
    const warn = toasts().filter((t) => t.classList.contains('warn')).map(toastText);
    const b = await tour('(8) NaN 범위');
    expect(found).toEqual([]);
    expect([b.info['범위 크기'], (app.doc!.scene.warnings ?? []).includes('3D 보기가 장면 범위를 형상에서 다시 셌다(파일의 범위가 잘못됨)'), warn.some((x) => x.startsWith('해석기 경고'))]).toEqual(['— × — × — mm', true, true]);
  }, 20_000);

  it('보통 크기(예제): 한 바퀴에 NaN이 없고 보기 링크의 카메라 글은 전(유효 숫자 7자리)과 같다, 처음부터 잡히지 않은 예외가 없다', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    await tour('보통 예제');
    expect(found).toEqual([]);
    const c = app.viewer!.getCamera();
    clip.text = null;
    await app.copyViewLink();
    await settle();
    const n7 = (v: number): string => String(Number(v.toPrecision(7)));
    const hash = new URL(clip.text ?? 'http://x/').hash;
    expect(hash).toContain(`cam:${[...c.target, c.distance, c.yaw, c.pitch].map(n7).join(',')},`);
    expect(uncaught).toEqual([]);
  }, 30_000);
});
