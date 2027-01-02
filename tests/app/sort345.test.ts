/**
 * 345차 (A) 목록 정렬·이름 비교(NC 334차 꼴): 사람에게 보이는 이름 목록이 사람이 기대하는 차례(숫자는 수로 — 「T2」 < 「T10」)로 서고,
 * 실행 환경(작업자 로컬 ko_KR·CI 러너 C.UTF-8·사용자 브라우저 UI 언어)에 따라 차례가 달라지지 않는다.
 * - STEP src 정렬 51줄 가운데 사람에게 보이는 목록을 세우는 자리는 다섯 줄(최근 문서·간섭 쌍·ZIP 안 STEP 항목·경고 둘) — 이름을 견주는 것은 없었다.
 *   최근 문서만 같은 시각(256차 깨진 기록의 시각 0·같은 ms)이면 저장소 차례(브라우저 저장소 getAll = 열쇠 「이름:크기」 코드 단위 차례)로 서서
 *   「T10」이 「T2」 앞, 「B」가 「a」 앞, 「é」가 「z」 뒤였다 → recent.ts nameOrder(화면 언어 Collator, numeric — 언어마다 한 번 만듦, 모르는 꼬리표·DOM 없는 곳은 'ko').
 * - 나머지 넷은 수 열쇠(겹친 수·푼 크기·개수)이고 같으면 파일 차례 — 이름 견줌 0. 제품 나무·나무 거르기·PMI 표·저장된 보기·레이어·겹친 것 고르기는 파일 차례 그대로(정렬 자리 아님 — 결정 거리).
 * 두 환경: 이 파일만 명령 앞에 LANG=C.UTF-8 LC_ALL=C.UTF-8을 붙여 한 번 더 — 시험 이름에 찍힌 차례가 같다(README 개발 345차).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { setScreenLanguage } from '../../src/app/display';
import { newestFirst, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례 — 코드 점) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 주석 줄을 비운 글(줄 차례 그대로) */
const code = (text: string): string =>
  text
    .split('\n')
    .map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l))
    .join('\n');
const SRC = tsFiles('src').map((f) => [f, code(read(f))] as const);

/** 파일 → `.sort(`·`toSorted(` 줄 수(345차 표 — 51줄·20파일; 367차: exactbound 한 줄 — 원뿔 꼭짓점 둘레 부채꼴을 끊는 각, 기하 내부 차례라 보이는 목록 아님 → 52줄·21파일; 424차: tessellate 한 줄 — 경계 현이 곡면 꺾임 선을 가로지르는 점을 현 위 비율 차례로 넣음, 기하 내부 차례라 보이는 목록 아님 → 53줄·21파일; 513차: surfaces 한 줄 — 쓸린 곡선이 축과 만나는 매개변수, 기하 내부 차례라 보이는 목록 아님 → 54줄·22파일; 518차: styles 한 줄 — 색 덮어쓰기(OVER_RIDING_STYLED_ITEM)를 사슬 차례로 걺, 해석 내부 차례라 보이는 목록 아님 → 55줄·23파일; 534차: brep 한 줄 — 면 표 · 모서리 표의 형식 배열을 원소 크기 차례로 버퍼 하나에 놓음(packTable), 메모리 배치라 보이는 목록 아님 → 56줄·23파일; 546차: interference 한 줄 — 만난 선분의 네 점을 늘어놓는 기하 내부 차례 → 57줄; 550차: pmi 한 줄 — 옛 데이텀 참조를 precedence 차례로(PMI 값 글의 데이텀, 아래 SHOWN) → 58줄·24파일) */
const SORT_LINES: Record<string, number> = {
  // 553차: 부품표 CSV의 줄 차례(파일)
  // 587차 +1: 「끼우는 단계」 칸의 단계 번호를 작은 것부터(수)
  'src/app/bom.ts': 2,
  // 563차: 투영도 중심선 — 면이 감싼 각과 한 직선 위 토막의 두 끝 차례(내부 — 수). 571차: 단면에 남은 피치원의 자리를 각 차례로, 치수가 같은 축을 가리려 곡면을 차례로(내부 — 수)
  'src/app/centers.ts': 6,
  'src/app/curvesnap.ts': 3,
  // 574차: 한 장에 넣은 단면도 — 자르는 선의 이름을 놓는 차례 · 겹친 토막을 앞에서부터 잇는 차례(내부 — 수)
  'src/app/cutsheet.ts': 2,
  // 594차: 단면 치수 — 윤곽을 만난 거리, 벽 · 바닥의 구간들, 가장 긴 벽(내부 — 수)
  'src/app/cutdims.ts': 6,
  // 575차: 꺾인 단면 — 부품 차례, 꺾은 자리에 닿은 끝과 거기 놓인 윤곽 · 중심선을 자리 차례로(내부 — 수). 꺾는 자리 고르기의 자리들과 평면의 차례(수 — 목록에는 구간 차례로 보인다)
  'src/app/cutbend.ts': 6,
  'src/app/cutturn.ts': 2,
  // 574차: 빗금 — 주사선이 윤곽과 만난 자리 · 비켜 갈 칸 · 무늬를 고를 부품의 차례(내부 — 수)
  'src/app/hatch.ts': 3,
  // 570차: 차이 보고서 — 그림에 적은 번호를 높이 차례로 놓기와 적지 못한 번호의 차례(수)
  'src/app/comparepdf.ts': 2,
  'src/app/exactbound.ts': 1,
  'src/app/exactdist.ts': 4,
  'src/app/explode.ts': 4,
  'src/app/explodefile.ts': 1,
  'src/app/explodesnap.ts': 2,
  'src/app/explodetweak.ts': 1,
  // 558차: 고른 면들의 종류별 수(많은 것부터 — 띠 · 패널의 짧은 줄)와 윤곽 고리 차례(파일)
  'src/app/facefacts.ts': 1,
  'src/app/facesnap.ts': 2,
  // 557차: 구멍 표의 줄(보이는 목록)과 찾기 안의 축 방향 차례(내부). 559차: 키 홈 옆 호들의 각 차례와 묶을 벽 찾기(내부 — 수) 둘 더. 560차: 겹친 구멍의 후보를 높이 · 둘레 각 차례로 찾기(내부 — 수) 둘 더, 구멍 번호의 자리 차례 하나. 561차: 벽 테두리의 줄 · 멈춘 높이 · 한 줄의 키 홈을 각 · 높이 차례로(내부 — 수) 셋, 앞 차수의 호 차례 하나는 뺌
  'src/app/holes.ts': 9,
  // 564차: 구멍 표의 줄 차례와 번호 차례를 holesview.ts에서 옮김(번호는 자리의 칸마다 한 번씩 부르는 한 줄). 571차: 한 규격의 피치원들
  // 572차: 한 규격의 줄 · 격자들과, 간격이 같은 줄들의 차례 · 한 구멍이 든 것들의 번호 차례 3 → 6
  'src/app/holetable.ts': 6,
  // 573차: 지시선을 다시 놓을 자리를 싼 것부터 — 고리마다 하나, 다른 구멍을 지나는 것들 하나(내부 — 수)
  // 576차 +2: 꺾은 지시선의 글자리를 가까운 것부터 · 꺾을 데와 글자리의 짝을 짧은 것부터(내부 — 수. 579차: 싼 묶음마다)
  'src/app/holesheet.ts': 4,
  // 576차: 피치원의 지름 치수 — 원 위의 구멍을 각 차례로 · 글자리를 싼 것부터, 도면의 피치원을 작은 것부터(내부 — 수)
  'src/app/pitchdims.ts': 2,
  // 594차: 저절로 넣는 단면 — 바닥의 큰 삼각형, 새 규격이 많은 평면, 꺾은 구간의 차례, 가장 굵은 축(내부 — 수)
  'src/app/inside.ts': 6,
  // 595차: 상세 원이 비킬 글 · 달라진 데의 상자와 번호 · 앞 판의 종류를 자리의 수로 짝짓기 · 더할 단면의 차례(모두 셈 안의 차례)
  'src/app/projectdxf.ts': 2,
  'src/app/changes.ts': 4,
  'src/app/revise.ts': 1,
  'src/app/revised.ts': 1,
  'src/app/interference.ts': 5,
  'src/app/outline.ts': 1,
  'src/app/overlap.ts': 1,
  'src/app/physics.ts': 1,
  // 562차: 투영도 — 선을 나누는 매개변수 차례(내부 — 수)
  // 571차: 피치원 찾기 — 중심까지의 거리 · 원 위의 각 · 넓은 쪽 자리 · 구멍이 많은 원부터(내부 — 수)
  'src/app/pitch.ts': 3,
  // 572차: 줄 · 격자 찾기 — 넓은 쪽 자리(pitch.ts에서 옮김) · 긴 토막 · 자리의 줄과 칸 · 이웃 줄까지의 거리 · 같은 후보를 가리는 번호 · 구멍이 많은 것부터(내부 — 수)
  'src/app/lattice.ts': 6,
  // 579차 +1: 자른 자리의 가로줄이 윤곽과 만난 자리를 왼쪽부터(내부 — 수)
  // 580차 +1: 분해도의 따라간 선을 나누는 자리(내부 — 수)
  'src/app/project.ts': 7,
  // 580차: 따라간 선 — 넓게 흩어진 축부터 · 덜 떨어진 부품부터 · 긴 토막부터 · 한 직선 위의 구간(내부 — 수)
  'src/app/trails.ts': 4,
  // 582차: 조립한 방향으로 떼기 — 부품이 보는 방향들을 넓은 것부터(내부 — 수)
  'src/app/unmake.ts': 1,
  'src/app/unmakesee.ts': 4,
  // 584차: 조립 차례 — 같은 부품인지 보는 열쇠와, 길을 막던 것을 가까운 차례부터(내부 — 수). 587차 +6: 고친 단계 안의 놓는 차례 · 닿는 것 · 그물이 가장 많이 든 단계 · 새 부품과 넣을 단계(모두 내부 — 수)
  'src/app/assembly.ts': 8,
  // 587차: 목록의 부품 줄과 번호(부품표의 번호 → 하위 조립의 글자), 이름이 같은 앞 파일의 가장 새것(내부 — 때)
  'src/app/stepview.ts': 3,
  'src/app/steporder.ts': 1,
  // 589차: 담을 개체를 파일 차례로, 이어진 치수의 눈금과 보조선을 끊을 자리(내부 — 수)
  'src/app/extract.ts': 1,
  'src/app/flatdims.ts': 2,
  // 591차: 끼움 찾기 — 같은 축을 가리는 열쇠, 벽 조각의 높이, 마주 보는 반원 벽, 호의 각, 한 축이 지나는 구멍의 차례(모두 내부 — 수). 끼움 표의 줄은 부품표의 번호 · 지름 · 어긋남의 차례(수)
  'src/app/fits.ts': 5,
  // 593차: 체결 부품 — 축의 후보 · 머리의 면 · 볼트가 지나는 차례(모두 재는 셈), 호칭 후보의 차례
  // 618차: 구멍의 벽을 축을 따라 세움(7 → 8 — 보이지 않음). 볼트의 길이는 짧은 것부터, 규격은 가는 것부터, 줄은 지금 길이의 차례(수)
  'src/app/fasten.ts': 8,
  'src/app/boltlen.ts': 4,
  // 619차: 살 목록의 번호(작은 것부터). 손이 끼일 데는 굵기의 차례 · 들어올 수 있는 것 · 넓은 것부터(수)이고, 나머지 둘은 셈 속(보이지 않음)
  'src/app/boltswap.ts': 1,
  // 620차: 이음 후보는 끄는 부품에 이어진 것부터(나머지는 찾은 차례), 이음 안의 부품은 끄는 것 먼저 · 핀은 끝. 벌어지는 이음의 번호는 작은 것부터(수)
  // 622차: 막대 밑에 그을 좁은 범위를 작은 것부터(보이지 않음), 맞물림에서 벌어지는 이음의 번호는 그대로(1 → 2)
  'src/app/linkask.ts': 3,
  'src/app/linkview.ts': 2,
  // 621차: 걸리는 줄은 그쪽으로 먼저 걸리는 것부터(수 — 앞쪽과 뒤쪽 한 줄에), 걸음의 금을 작은 것부터(내부)
  // 622차: 가까운 줄부터(수) · 볼 차례(내부). 재는 조각의 차례와 잇수를 셀 각(내부)
  'src/app/linksweep.ts': 4,
  'src/app/linknear.ts': 1,
  // 623차: 이의 둘레를 찾을 높이(내부) · 물리는 데는 갈 수 있는 데의 것부터, 굵기 · 넓이 차례(수) · 합칠 줄과 막대 밑에 찍을 범위(내부)
  'src/app/teeth.ts': 3,
  'src/app/linkpinch.ts': 3,
  'src/app/pinchask.ts': 1,
  'src/app/pinch.ts': 4,
  'src/app/pinchskin.ts': 1,
  'src/app/boltlenask.ts': 2,
  'src/app/fastname.ts': 1,
  // 살 목록은 종류 · 머리 · 호칭 · 길이, 볼트의 줄은 부품 번호 · 조이는 두께, 번호의 나열(수로만 견준다)
  'src/app/fasttable.ts': 4,
  // 630차: 기어의 줄과 맞물림의 줄은 부품 번호 · 잇수 · 축 사이의 차례(수), 읽지 못한 것은 부품 번호의 차례이고 낮은 이는 맨 뒤. 모듈의 짝은 우연일 확률이 낮은 것부터. gearread · gearmesh · gland의 것은 재는 셈, oringkeep은 가까운 자리부터 잇는 셈
  'src/app/gearask.ts': 5,
  'src/app/gearmesh.ts': 3,
  'src/app/gearread.ts': 9,
  'src/app/gland.ts': 1,
  'src/app/oringkeep.ts': 1,
  // 629차: O링 자리의 줄은 O링이 그려진 것이 먼저, 그 안에서 부품 번호 · 지름 · 너비의 차례(수). gland.ts의 것이 있으면 재는 셈
  'src/app/oringask.ts': 1,
  // 602차: 벤딩 표의 줄은 굽힌 것이 먼저, 그 안에서 부품 번호의 차례(수)이고 까닭은 많은 것부터. 반지름은 작은 것부터. 관 찾기 안의 여덟은 재는 셈(덮는 각 · 이어지는 벽 · 끝 평면 · 넓은 벽 · 긴 모서리)
  'src/app/bendtable.ts': 1,
  'src/app/bendview.ts': 2,
  // 603차: 용접 — 표의 줄은 켠 것이 먼저, 그 안에서 두 부품의 번호와 긴 것의 차례. 이어받을 이음은 가까운 것부터, 부품마다의 장은 번호의 차례(수). weld.ts는 모두 재는 셈, 남긴 것은 이름이 많이 맞는 것 · 나중 것
  // 604차: 겹친 구간을 앞에서부터(수). 앞 판의 이음은 가까운 것부터 잇고, 앞 판에만 있는 것은 번호의 차례. weld.ts의 넷은 세 부품이 모인 금의 구간과 덮이지 않은 긴 데(모두 수)
  'src/app/weldtable.ts': 3,
  'src/app/weldview.ts': 1,
  'src/app/weldwas.ts': 3,
  'src/app/weld.ts': 13,
  // 604차: 깎기 표 — 줄은 부품 번호의 차례, 치수는 종류의 차례와 깊이의 비가 큰 것부터, 깎는 부품이 아닌 까닭은 많은 것부터. mill.ts는 모두 재는 셈(방향의 차례는 넓게 닿는 것부터)
  'src/app/milltable.ts': 4,
  // 605차: 앞 판과 견주기 — 자리의 짝을 가까운 것부터(보이는 차례는 표의 것). 3D 프린트 표 — 줄은 부품 번호의 차례, 놓는 쪽은 앞세운 것의 차례(ranked), 나머지는 셈(볼록 테두리 · 돌리는 각)
  // 608차: 둘째는 견줄 치수를 크기의 차로 세운 것(보이는 차례가 아님)
  // 615차: 이어 볼 자세를 많이 맞는 것부터(보이지 않음 — 2 → 3)
  'src/app/millwas.ts': 3,
  'src/app/print.ts': 2,
  'src/app/printtable.ts': 5,
  // 606차: 원판에 앉히기 — 묶음은 얇은 것부터, 부품은 부품표의 번호 차례, 까닭은 많은 것부터, 종이의 표는 번호의 차례(모두 수). 같은 배치를 가리는 열쇠는 코드 단위로. nest.ts는 모두 셈(놓는 차례는 큰 것부터. 608차: 남은 토막은 작은 것부터, 나은 차례, 싼 크기부터 6 → 9)
  'src/app/nest.ts': 9,
  'src/app/nestask.ts': 4,
  'src/app/nestpaper.ts': 1,
  // 607차: 접는 차례 — 고리는 넓은 것부터, 구멍은 가까운 것부터, 구간과 볼록한 테두리의 점은 자리의 차례, 많을 때 남길 모양은 값이 싼 것부터, 입체는 넓은 면부터 가름(모두 수). 걸음의 줄은 찾은 차례 그대로다
  'src/app/foldorder.ts': 6,
  // 610차: 볼록한 테두리의 점(foldorder.ts에서 떼어 냄), 판을 옆으로 밀어 볼 거리는 짧은 것부터(보이지 않음). 들어 올릴 때 — 대어 볼 모임은 작은 것부터(보이지 않음), 찾은 짝은 덜 기우는 것부터(보이는 목록 — 기울기와 힘의 수), 고른 구멍의 입은 위를 보는 쪽부터
  'src/app/foldhull.ts': 1,
  'src/app/foldexit.ts': 1,
  'src/app/lift.ts': 2,
  // 626차: 호스와 케이블 — 지름마다의 합은 가는 것부터, 걸리는 부품과 줄은 가까운 것부터, 볼 부품은 상자가 가까운 것부터(보이지 않음)
  'src/app/hoseask.ts': 1,
  // 628차: 토막마다 잰 가까운 것을 모아 다시 세움(hosenear — 가까운 차례), 자세의 차례(hosemove), 줄 위의 자리와 담을 가닥의 굵은 차례(보이지 않음)
  'src/app/hosenear.ts': 4,
  'src/app/wires.ts': 2,
  'src/app/wirepack.ts': 3,
  // 627차: 움직일 때의 호스 — 볼 자세와 짐작의 차례(보이지 않음)
  'src/app/hosemove.ts': 6,
  'src/app/hosereach.ts': 1,
  // 626차: 밖에서 보이지 않는 부품은 막힌 것 · 보이지 않는 것 · 거의 보이지 않는 것의 차례, 겨눌 점은 틈의 가운데에 가까운 것부터(보이지 않음)
  'src/app/scrubview.ts': 1,
  // 627차: 틈을 깊이 지난 줄부터 더듬는다(보이지 않음)
  'src/app/unseen.ts': 2,
  'src/app/liftview.ts': 1,
  'src/app/foldpic.ts': 1,
  // 608차: 드릴 프로그램 — 방향은 구멍이 많은 쪽부터, 공구는 종류와 지름, 일은 공구의 차례, 번호는 A1 · A2 · A10(모두 코드의 비교). 나사는 밑구멍이 맞는 것부터. 되읽기의 벽은 높은 것부터. 화면의 규격 줄과 번호의 나열은 번호의 차례
  'src/app/drill.ts': 4,
  'src/app/drillask.ts': 2,
  'src/app/drillread.ts': 1,
  // 609차: 놓기마다의 구멍 번호와 공구, 뺀 까닭의 번호(보이는 목록 — 번호의 차례 byTag, +3)
  'src/app/drillview.ts': 6,
  // 609차: 놓는 쪽의 차례 · 가장 가까운 면(보이지 않음), 막히는 각과 가까운 삼각형의 차례(보이지 않음), 볼트의 줄(표의 차례)과 맞변(작은 것부터)
  'src/app/drillsides.ts': 3,
  'src/app/wrench.ts': 4,
  // 613차: 맞변을 작은 것부터 세우는 것을 wrenchask.ts로 옮김
  'src/app/wrenchask.ts': 2,
  'src/app/mill.ts': 8,
  'src/app/weldpaper.ts': 1,
  'src/app/weldkeep.ts': 1,
  // 611차: 짧은 각관의 굽은 벽은 넓은 것부터(보이지 않음 — 8 → 9)
  'src/app/tubes.ts': 9,
  // 611차: 용접 토치 — 대어 볼 각과 씨 · 나갈 쪽 · 막는 부품의 번호(보이지 않음), 종이와 CSV의 줄은 용접 표의 차례, 누르면 먼저 보일 구간은 안 되는 긴 것부터
  // 612차: 손잡이의 쪽마다 고른 자세는 넉넉한 것부터(보이지 않음 — 6 → 7)
  'src/app/torch.ts': 7,
  // 614차: 상자에 담기 — 놓는 차례와 볼 자리 · 작은 상자부터(보이지 않음), 담긴 갈래는 부품표의 차례, 단은 밑의 높이. 그림의 표시는 가장 넓은 면에
  'src/app/hug.ts': 1,
  'src/app/pack.ts': 9,
  'src/app/packask.ts': 2,
  // 615차: 칠할 넓이 — 꺾이는 자리 · 줄의 변 · 상자 나무 · 넓은 조각부터(보이지 않음). 가릴 데는 까닭 · 부품 번호 · 지름의 차례, 마개와 모르는 구멍은 지름의 차례(수)
  // 616차: 띠의 경계를 고르려 꼭짓점의 높이를 세움(5 → 6)
  'src/app/carve.ts': 6,
  'src/app/coat.ts': 2,
  'src/app/coatask.ts': 3,
  // 616차: 빼는 차례 — 부품 이름은 번호의 차례(수). 나머지는 방향 · 볼트를 고르는 셈의 차례(보이지 않음)
  'src/app/pullask.ts': 1,
  'src/app/pullout.ts': 9,
  // 617차: 전에 만든 부품 — 요약의 반지름과 넓이, 가장 가까운 반지름 찾기(보이지 않음). 고른 파일은 이름의 차례(nameOrder), 찾은 것은 부품표의 차례와 가까운 차례(수)
  'src/app/made.ts': 3,
  'src/app/madeview.ts': 2,
  'src/app/packpic.ts': 1,
  // 612차: 고이는 데 — 자른 높이 · 만나는 자리 · 짝 · 위아래 그림의 토막(보이지 않음), 닿는 부품의 번호. 보이는 고임은 많은 것부터(부피의 수), 본 자세는 적은 것부터(부피의 수 — 화면과 종이)
  // 613차: 셈을 drainflood.ts로 나눔(보이지 않음). 보이는 고임의 차례는 그대로 drain.ts에
  'src/app/drain.ts': 3,
  'src/app/drainflood.ts': 10,
  'src/app/drainpaper.ts': 1,
  'src/app/drainview.ts': 1,
  'src/app/torchask.ts': 3,
  'src/app/torchpaper.ts': 1,
  'src/app/torchview.ts': 1,
  'src/app/fittable.ts': 1,
  // 596차: 두께의 줄은 얇은 것(두꺼운 것)부터, 구배의 줄은 걸린 넓이 · 면의 넓이가 큰 것부터(모두 수). 안에서는 칸을 두께 차례로, 닿은 면 번호, 바라볼 쪽을 위에 가까운 차례로
  'src/app/moldview.ts': 2,
  // 598차: 검사표 — 검사 번호의 차례(나눈 번호 5.1 · 5.2까지)와 일반 공차의 구간, 번호가 먼저 가리킬 둥근 면. 두께와 구배의 PDF는 화면의 줄과 같은 차례(얇은 것 · 두꺼운 것 · 넓이가 큰 것부터)
  'src/app/inspect.ts': 5,
  // 599차: 공차 쌓기 — 틈을 크게 흔드는 치수부터(600차: 화면과 저장하는 표가 함께 쓰는 자리로). 기억한 사슬은 최근 것부터, 같은 이름의 검사표는 이 파일의 것 · 나중 것부터, 그림의 번호는 틈의 방향으로 놓인 차례, 자를 자리의 후보(내부 — 수)
  'src/app/stacksay.ts': 1,
  'src/app/stackkeep.ts': 1,
  // 624차: 두 면 사이의 길은 둥근 면을 덜 지나는 것부터(1 → 2)
  'src/app/stackview.ts': 2,
  'src/app/stackpaper.ts': 1,
  'src/app/stackpic.ts': 1,
  'src/app/inspectfind.ts': 1,
  'src/app/moldpaper.ts': 3,
  // 597차: 걸리는 부품의 줄은 먼저 걸리는 것부터(수). 안에서는 나무를 나누는 차례, 먼저 닿을 수 있는 삼각형과 짝부터
  // 617차: 원호를 한 축을 따라 줄 세우기와, 나눌 변의 차례(보이지 않음)
  'src/app/movesweep.ts': 7,
  'src/app/wall.ts': 5,
  'src/app/wallbody.ts': 1,
  // 590차: 전개도의 번호가 막힌 구간들과, 번호를 놓을 차례(긴 굽힘선 토막부터 — 내부)
  'src/app/flattags.ts': 2,
  // 588차: 판금 알아보기 — 넓은 삼각형 · 넓은 면부터, 가까운 굽힘 짝, 구멍을 자리 차례로, 굽힘선이 지나는 자리(모두 내부 — 수)
  // 592차 +1: 구멍 벽을 자리 차례로
  'src/app/sheetmetal.ts': 6,
  // 592차: 소재의 꼴 — 볼록 껍질의 점, 넓은 면의 방향부터 둘, 네모의 세 쪽, 넓은 둥근 면과 축부터(모두 내부 — 수). 가장 작은 네모를 찾을 각을 넓이와 차례로
  'src/app/stock.ts': 10,
  'src/app/quote.ts': 2,
  // 584차: 조립 차례 PDF — 표의 줄과 말에 적는 번호는 부품표의 차례(번호의 수로), 돌려 볼 쪽을 가까운 것부터(내부 — 수)
  // 587차 +1: 길이 닿는 하위 조립의 글자 차례
  'src/app/steppdf.ts': 4,
  // 585차: 번호를 가리켜 볼 칸을 온 그림의 차례로(내부 — 수)
  'src/app/partspot.ts': 1,
  // 579차: 부품 번호 — 지시선의 점 · 볼 자리 둘을 싼 것부터, 번호를 가까운 것부터(내부 — 수. 부품표의 줄은 부품표 CSV의 차례 그대로)
  'src/app/partsheet.ts': 4,
  'src/app/protocol.ts': 1,
  // 571차: 딴 이름의 고리를 넓은 것부터(내부 — 수)
  'src/app/nameink.ts': 1,
  'src/app/recent.ts': 1,
  // 559차: 단면 윤곽 — 교점의 줄 · 각 차례 셋(내부 — 수)과 고리 차례(파일)
  'src/app/sectioncut.ts': 5,
  'src/app/treeview.ts': 2,
  'src/archive.ts': 1,
  // 568차: 달라진 치수 · 색 · 속성 — 보이는 줄의 차례 하나와 붙은 면의 번호를 한 글로 잇는 차례(내부) 하나
  'src/attrdiff.ts': 2,
  // 602차 +1: 부품의 실제 크기를 잴 때 상자를 크게 넘는 면부터(내부 — 수)
  'src/brep.ts': 5,
  // 566차: 앞 판과 견주기 — 보이는 차이 목록 한 줄과 짝 후보의 차례(내부 — 수) 다섯
  'src/compareparts.ts': 6,
  'src/curves.ts': 2,
  'src/edgecurve.ts': 2,
  // 567차: 달라진 면 — 보이는 줄의 차례 하나와 짝 후보 · 둘레 각의 차례(내부 — 수) 일곱, 겹칠 자리의 후보 · 득표의 차례(내부 — 수) 다섯. 568차: 한 구멍의 면들을 반지름 차례로(내부 — 수) 하나 더
  'src/facediff.ts': 9,
  // 569차 +2: 삼각형 겉에서 넓은 평면부터 고르는 차례(내부 — 수)
  'src/facepose.ts': 8,
  // 555차: 훑는 차례(작은 파일부터) · 여는 조립 고르기(보이는 목록 아님)
  'src/join.ts': 2,
  'src/massprops.ts': 4,
  // 569차: 삼각형 겉 — 보이는 달라진 자리의 차례 하나와 변을 나눈 자리 · 어긋난 거리의 가운데값(내부 — 수) 둘
  // 577차: 구멍이 많은 면의 점을 훑는 차례(기하 내부 — 수)
  'src/manyholes.ts': 1,
  'src/meshskin.ts': 5,
  'src/pmi.ts': 1,
  // 553차: 겹친 자리별 색 덮어쓰기의 앞섬(내부 차례) 2 → 3
  'src/scene.ts': 3,
  // 566차: 같은 모양인지 — 맞춰 볼 방향의 차례 둘과 잘린 곡선의 조각 경계(모두 내부 — 수)
  'src/shapesame.ts': 3,
  'src/styles.ts': 1,
  // 609차: 되짚기에서 시작해 볼 골(보이지 않음, +1)
  'src/surfaces.ts': 2,
  'src/tessellate.ts': 11,
};
/** 사람에게 보이는 목록을 세우는 정렬(파일·코드 조각·목록·열쇠) — 나머지는 기하·내부 차례(화면에 안 보임) */
const SHOWN: [file: string, snip: string, list: string, key: string][] = [
  ['src/app/recent.ts', 'b.time - a.time || nameOrder(a.name, b.name)', '시작 화면 최근 문서', '마지막으로 연 때(새것 먼저) → 같으면 이름(화면 언어 자연 순서 — 345차)'],
  ['src/app/interference.ts', 'pairs.sort((x, y) => Number(!!y.inside) - Number(!!x.inside) || y.count - x.count)', '간섭 쌍 목록', '안에 듦 먼저 → 겹친 삼각형 수(같으면 부품 차례)'],
  // 358차: 견주는 크기는 zipRank — 목록 크기 칸은 압축 크기로 나올 수 있을 때만(저장은 압축 크기), 아니면 압축 크기(tests/app/ziprank358.test.ts)
  ['src/app/bom.ts', '.flat().sort((a, b) => a.at - b.at)', '부품표 CSV의 줄', '나무 차례(그 줄에 든 자리 가운데 처음 것 — 553차)'],
  ['src/app/stepview.ts', '[...by.values()].sort((a, b) => byNo(a.no, b.no))', '조립 단계의 부품 줄', '부품표의 번호 → 하위 조립의 글자(587차)'],
  ['src/app/holetable.ts', 'at.sort((a, b) => byHole(a.hole, b.hole))', '구멍 표의 줄(부품마다)', '지름 작은 것부터 → 관통 먼저 → 깊이 → 단 → 바닥(557차, 거의 같은 값은 다음 칸으로 — 564차)'],
  ['src/app/holetable.ts', '[...list].sort((a, b) => key(a) - key(b))', '구멍 번호(3D · 자리 CSV · 투영도의 꼬리표)', '놓인 부품 → 위에서 아래 → 뒤에서 앞 → 왼쪽에서 오른쪽(지름의 1/10000 안으로 이어지는 좌표는 한 자리로 묶음 — 560 · 564차)'],
  ['src/app/holetable.ts', 'x.rounds.sort((a, b) => a.d - b.d || a.n - b.n)', '한 규격의 피치원들(구멍 표의 줄 · CSV의 칸 · 도면의 표)', '지름 작은 것부터 → 구멍이 적은 것부터(571차)'],
  ['src/app/holetable.ts', 'x.arrays.sort(byArray)', '한 규격의 줄 · 격자들(구멍 표의 줄 · CSV의 칸 · 도면의 표)', '구멍이 많은 것부터 → 격자 · 나란한 줄 · 엇갈린 줄 · 한 줄 → 간격이 좁은 것부터(572차)'],
  ['src/archive.ts', '(plain.length ? plain : packed).slice().sort((a, b) => zipRank(b) - zipRank(a))', 'ZIP 안 STEP 항목(연 것·「나머지」 이름 알림)', '푼 크기 큰 것부터(같으면 ZIP 안 차례)'],
  ['src/compareparts.ts', 'order.indexOf(x.kind) - order.indexOf(y.kind) || rank.get(x)! - rank.get(y)!', '앞 판과 견준 차이', '갈래 → 제품 나무 차례(그 줄에 든 자리 가운데 처음 것 — 566차)'],
  ['src/attrdiff.ts', '.sort((x, y) => x.w - y.w || (x.k < y.k ? -1 : +(x.k > y.k)))', '부품의 달라진 치수 · 색 · 속성', '치수 → 기하 공차 → 데이텀 → 표현 PMI → 색 → 재질 → 속성(같은 갈래는 종류 · 값의 글 차례 — 파일에 적은 차례에 매이지 않게, 568차)'],
  ['src/facediff.ts', 'order.indexOf(p.what) - order.indexOf(q.what)', '모양이 바뀐 부품의 달라진 면', '구멍 → 필렛 → 평면 → 식이 있는 곡면 → 자유 곡면 → 면 묶음(같으면 찾은 차례 — 567차)'],
  ['src/meshskin.ts', 'out.spots.sort((x, y) => y.gap - x.gap)', '삼각형으로 적은 부품의 달라진 자리', '크게 어긋난 것부터(같으면 찾은 차례 — 569차)'],
  ['src/pmi.ts', '.sort((a, b) => precedence(f, a) - precedence(f, b))', '의미 PMI 값의 데이텀(「0.1 mm | A | B」)', 'DATUM_REFERENCE precedence(1차 · 2차 · 3차, 같으면 적힌 차례 — 550차)'],
  ['src/scene.ts', '[...unsupported].sort((a, b) => b[1] - a[1])', '경고 「지원하지 않는 개체」', '개수 큰 것부터(같으면 파일에 처음 나온 차례)'],
  ['src/scene.ts', '[...failReasons]', '경고 「삼각화하지 못한 면」 까닭', '개수 큰 것부터(같으면 처음 나온 차례)'],
];

describe('345차 (A) 정렬 표(소스 글): 사람에게 보이는 목록 정렬 자리와 비교 꼴', () => {
  it('`.sort(`·`toSorted(` 줄이 파일마다 표와 같고, 사람에게 보이는 목록을 세우는 줄이 그 자리에 있다 — 새 정렬 자리면 보이는 목록인지 판정해 표에', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of SRC) {
      const n = t.split('\n').filter((l) => /\.sort\(|\.toSorted\(/.test(l)).length;
      if (n) got[f] = n;
    }
    expect(got).toEqual(SORT_LINES);
    const lost = SHOWN.filter(([f, snip]) => !SRC.find(([p]) => p === f)?.[1].includes(snip)).map(([f, , list]) => `${f}: ${list}`);
    expect(lost).toEqual([]);
  });

  it('이름 견줌은 화면 언어 Collator 한곳(recent.ts nameOrder) — 지역 인자 없는 localeCompare 0·비교 함수 없는 sort() 0·Collator는 recent.ts 하나(numeric)', () => {
    const where = (re: RegExp): string[] => SRC.filter(([, t]) => re.test(t)).map(([f]) => f);
    expect(where(/\blocaleCompare\(/)).toEqual([]);
    expect(where(/\.(?:sort|toSorted)\(\s*\)/)).toEqual([]);
    expect(where(/\bIntl\.Collator\b/)).toEqual(['src/app/recent.ts']);
    const recent = SRC.find(([f]) => f === 'src/app/recent.ts')![1];
    expect([/new Intl\.Collator\(tag, \{ numeric: true \}\)/.test(recent), /Intl\.Collator\.supportedLocalesOf\(lang\)/.test(recent), /screenLanguage\(\)/.test(recent)]).toEqual([true, true, true]);
  });
});

const LANGS = ['ko', 'en', 'de', 'ja', 'zh-CN'] as const;
/** 같은 시각 항목들을 최근 문서 차례로(그 화면 언어에서) */
function order(lang: string, names: readonly string[], time = 1): string[] {
  setScreenLanguage(lang);
  try {
    return newestFirst(names.map((name, i) => ({ id: `${name}:${i}`, name, size: i + 1, time }))).map((e) => e.name);
  } finally {
    setScreenLanguage('');
  }
}
const TS = ['T10', 't3', 'T2'];
const PARTS = ['part11', 'Part10', 'Part9'];
const OS = ['O1001', 'O100', 'O99'];
const MIX = ['あ', 'é', 'B', '나', 'a', '가'];
afterEach(() => setScreenLanguage(''));

describe('345차 (A) 넣어 봄: 최근 문서 비교(같은 시각)의 차례 — 다섯 화면 언어', () => {
  for (const lang of LANGS) {
    it(`${lang}: ${order(lang, TS).join(' < ')} · ${order(lang, PARTS).join(' < ')} · ${order(lang, MIX).join(' < ')}`, () => {
      expect(order(lang, TS)).toEqual(['T2', 't3', 'T10']);
      expect(order(lang, PARTS)).toEqual(['Part9', 'Part10', 'part11']);
      expect(order(lang, OS)).toEqual(['O99', 'O100', 'O1001']);
      const mix = order(lang, MIX);
      expect(mix.filter((n) => /[a-zé]/i.test(n))).toEqual(['a', 'B', 'é']);
      expect(mix.filter((n) => /[가-힣]/.test(n))).toEqual(['가', '나']);
      // 글자 무리 차례는 언어 관례(ko만 한글 먼저 — NC 334차와 같음)
      expect(mix.indexOf('가') < mix.indexOf('a')).toBe(lang === 'ko');
    });
  }

  it('시각이 먼저(새것 먼저), 모르는 언어 꼬리표·화면 언어 없음(DOM 없는 곳)은 ko 차례, 언어를 바꿔도 같은 입력은 같은 차례', () => {
    setScreenLanguage('en');
    expect(newestFirst([{ name: 'a', time: 1 }, { name: 'b', time: 2 }, { name: 'T10', time: 2 }, { name: 'T2', time: 2 }]).map((e) => e.name)).toEqual(['b', 'T2', 'T10', 'a']);
    expect(() => order('!!', TS)).not.toThrow();
    expect([order('!!', TS), order('!!', MIX), order('', MIX)]).toEqual([['T2', 't3', 'T10'], order('ko', MIX), order('ko', MIX)]);
    expect(order('en', MIX)).toEqual(order('en', [...MIX].reverse()));
  });
});

describe('345차 (A) 실제 길: RecentStore.list(앱 시작 화면 목록) — 같은 시각 기록이 저장소 열쇠 차례로 서지 않는다', () => {
  it('브라우저 저장소처럼 열쇠(「이름:크기」) 코드 단위 차례로 돌려주는 저장소에서도 같은 시각 항목은 이름 자연 순서', async () => {
    const meta = new Map<string, RecentEntry>();
    const backend: RecentBackend = {
      // 브라우저 저장소 getAll은 열쇠 차례(코드 단위)로 돌려준다
      entries: async () => [...meta.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map((e) => ({ ...e })),
      put: async (e) => void meta.set(e.id, { ...e }),
      touch: async (e) => void meta.set(e.id, { ...e }),
      data: async () => null,
      remove: async (ids) => ids.forEach((id) => meta.delete(id)),
      clear: async () => meta.clear(),
    };
    const store = new RecentStore(backend, () => 1_700_000_000_000);
    for (const [i, n] of ['T10.stp', 't3.stp', 'T2.stp', 'B.stp', 'a.stp'].entries()) expect(await store.add(n, new Blob([new Uint8Array(i + 1)]))).toBe(true);
    expect((await store.list()).map((e) => e.name)).toEqual(['a.stp', 'B.stp', 'T2.stp', 't3.stp', 'T10.stp']);
  });
});
