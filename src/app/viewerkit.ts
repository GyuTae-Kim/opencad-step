/**
 * 문서를 열 때 받는 3D 뷰어 조각(core.ts loadViewerCore의 import() 하나로만 받는다 — 첫 화면 JS 밖).
 * 코어 입구(opencad-viewer3d — 뷰어·그리기·고르기)와, 뷰어를 만든 뒤에만 쓰는 앱 모듈을 한 조각에 묶는다(받는 요청은 그대로 하나).
 * - TouchAim(aim.ts — 정밀 조준·길게 눌러 작업 메뉴): 뷰어를 만들 때 캔버스에 단다. 코어의 터치 끌기 문턱(pointer 모듈)도 함께 이 조각에
 * - 개체 측정(entpick.ts — 누른 면·모서리·꼭짓점을 개체로 보고 두 개체 사이 거리·각과 덧그림을 만든다): 뷰어의 누르기로만 쓴다.
 *   해석적으로 재는 entmeasure.ts와 최소 거리용 코어 bvh·closest 모듈도 함께 이 조각에
 * - 그래픽 문맥 잃음·되찾음 안내(gpucontext.ts — 코어 0.25.0 알림): 뷰어를 만들 때 단다
 * - 끌어온 점 나란함·수직의 기준 선분 거르기(trackdir.ts — 코어 0.28.0 trackDirs { edge }, 0.29.0 parallelEdge): 뷰어를 만들 때 쥐어 측정 붙잡기 선택에 넘긴다.
 *   그 선이 만나는 점과 첫 점에서 모서리에 수직인 방향 위 점의 이름(guideSnapLabel — 코어 0.29.0 trackDirs { meets }·116차 0.115.0 perpendicularDir)도 같은 모듈에 —
 *   상태 막대·측정 띠·결과 이름을 고를 때 쓴다
 * - 나무 조각(treeview.ts — 49차, 제품 나무·부품별 보이기 표를 보이는 줄만 그리는 가상 목록): 뷰어를 만들 때 패널에 넣는다(패널은 문서를 보일 때 나무를 그린다)
 * - 작업 메뉴 항목·불투명도 메뉴(ctxmenu.ts — 52차): 작업 메뉴는 뷰어가 있어야 열린다(3D 오른쪽 누르기·길게 누르기, 나무 줄, 여러 개 고르기 띠).
 *   64차: 3D 보기 화면 점에서 여는 길(contextAt — 앱 입구에서 옮김)과 겹친 것 고르기 목록(picklist.ts — 코어 0.47.0 pickCandidates)도
 * - 키보드 길잡이(keynav.ts — 53차): 패널 탭·라디오 묶음·도구 막대의 화살표와 띠·막대·패널을 닫을 때 초점 돌려주기 — 모두 문서가 있어야 쓴다
 * - 물리 속성 계산(physics.ts — 53차에 첫 화면 JS에서 옮김): 속성 탭의 부피·질량·무게중심·관성은 문서가 있어야 그린다.
 *   222차: 속성 탭 본문(propsview.ts — panel.ts renderProps·physSection에서 옮김, 부품 속성 줄 partinfo.ts와 physics.ts를 가져간다)째 이 조각에(앱이 패널에 넣는다)
 * - PMI 탭 본문(pmiview.ts — 54차에 첫 화면 JS에서 옮김): 표현·의미 PMI 표를 보이는 줄만 그리는 가상 목록, 나무 조각과 함께 패널에 넣는다.
 *   226차: 같은 모듈의 PMI 종류 이름(pmiTypeLabel·semanticLabel — panel.ts에서 옮김)은 PMI 표·아래 띠와 앱의 상태 막대·PMI 표 CSV가 쓴다(모두 문서가 있어야 — 문서는 뷰어 뒤)
 * - 단면 막대·3D 보기 위 단면 손잡이(sectionbar.ts — 226차, 앱 입구에서 옮김): 단면은 뷰어가 있어야 켜진다 — 앱이 뷰어를 만들 때(ensureViewer) 만들어
 *   3D 보기의 전과 같은 자리(손잡이는 조준 층 뒤, 막대는 끌어 놓기 안내 뒤)에 끼운다. 숨은 두 칸이라 시작 화면에 보이는 것·초점 차례·읽는 글은 같다
 * - (55~60차의 카메라 옮기기·움직임 줄이기 motion.ts는 61차에 뺐다 — 코어 0.48.0 animate 'auto'와 0.49.0 flyTo가 맡는다)
 * - 큰 장면 나눠 올리기(upload.ts — 58차, 앱 입구에서 옮김): 문서를 뷰어에 올릴 때 나눠 올릴지와 그물 수에 맞춘 몫
 * - 연 뒤 알림(opennotice.ts — 58차, 앱 입구에서 옮김): 끊긴 파일·조립 자리 상한·경고 수, 코어가 빼거나 고쳐 그린 장면 입력의 경고 글(61차 — 코어 0.50.0 onSceneIssues)
 * - 패널 정보 탭 본문(infoview.ts — 59차, panel.ts에서 옮김): 문서·파일 머리·단위·통계·경고 — 나무 조각과 함께 패널에 넣는다.
 *   223차: 레이어 탭 본문·제품 탭의 간섭 검사 묶음·아래 띠 줄(panelview.ts — panel.ts에서 옮김, 문서가 있어야 그린다)도 나무 조각과 함께 패널에 넣는다
 *   나눠 올리기 걸음마다 몫(upload.ts stepBudgetMs — 59차, 앞 두 걸음 8 ms)과 다시 그리기 간격(61차 — 코어 0.51.0 공개 선택으로, uploadOptions)도 같은 모듈
 * - 키보드로 3D 붙잡기·고르기(keysnap.ts — 62차, 코어 0.46.0·0.47.0 setKeyboardSnap): 뷰어를 만들 때 켜고 알림 영역·캔버스 키 안내를 단다, 도움말 키 표도
 * - 큰 그림 저장 대화 상자 본문(imagedlg.ts — 62차, 앱 입구에서 옮김): 뷰어가 있어야 연다
 * - 면 기준 보기·자르기 계산(viewhelp.ts — 63차, 앱 입구에서 옮김)과 저장된 보기의 방향 → 각(코어 camera dirToAngles), 개체 측정의 장면 범위(코어 sceneBounds —
 *   코어 입구가 내보낸다): 모두 뷰어가 있어야 쓴다
 * - 3D 강조 그리기(hipaint.ts — 65차, 앱 입구의 showFace를 옮김): 고른 것의 항목·구간 강조와 면·모서리 강조 선을 함께 그린다(앱은 그린 것을 기억해 겹친 것 목록 미리 강조 뒤 되돌린다).
 *   겹친 것 고르기 후보 묶음 열쇠(picklist.ts pickGroup — 코어 0.53.0 group)는 가상 커서 Tab에도 준다
 * - 부품 겉모습 걸기(looks.ts LookSync — 66차, 앱 입구에서 옮김): 불투명도·흐리게·부품 색·분해 행렬을 바뀐 묶음만 코어에 건다(뷰어가 있어야 건다 —
 *   앱의 반투명 보기 판정 translucentView는 doc.ts). 코어가 묶어 그리기 조각을 기다려 미룬 올리기의 상태 표시(upload.ts holdUpload — 69차, 코어 0.56.0)도.
 *   문서의 보이기를 뷰어 묶음에 거는 고리(looks.ts putVisibility — 106차, 앱 입구 applyVisibility에서 옮김)도
 * - 묶어 그리기 조각 미리 받기(upload.ts warmMerging — 74차, 코어 0.60.0): 이 조각이 들어오면 곧 받기 시작한다(기다리지 않는다 — 아래)
 * 여기에 더한 모듈은 앱 입구에서 값으로 가져오지 않는다(타입만 — tests/app/core-split.test.ts가 본다).
 */
import { warmMerging } from './upload';

export * from 'opencad-viewer3d';
export { TouchAim } from './aim';
// 553차: 부품표 CSV 줄(bom.ts — 속성 탭과 같은 물리 속성 계산을 쓴다)
export { bomRows, partsFor } from './bom';
export { contextAt, contextItems } from './ctxmenu';
// 555차: 해석 결과 → 문서 상태(docmake.ts — doc.ts에서 옮김, 뷰어를 만든 뒤에만 만든다)
export { createDoc } from './docmake';
export * from './entpick';
// 558차: 면 · 모서리 고르기와 고른 것의 글(facepick.ts — 앱 입구에서 옮김), 여러 면 고르기
export { chosenFaces, FaceBar, findEdge, findFace, logPick, pickDetail, pickText } from './facepick';
export { faceRangesByStepId } from './faces';
export { snapOnEdge } from './edges';
export { lineValue, measureHint, measureLabelLines, measureLines, multiHint, selectionSize } from './measure';
// 279차: 내려받기·공유 파일 이름(filename.ts — 그림 저장·STL/OBJ·CSV 이름의 줄기 다듬기, 문서가 있어야 만든다 — 첫 화면 JS 밖)
export { imageFileName, safeFileName } from './filename';
export { watchGraphicsContext } from './gpucontext';
// 557차: 구멍 표(holesview.ts — 찾기 holes.ts는 검사 워커가)
export { faceRanges, holesView } from './holesview';
// 591차: 끼움 표(fitsview.ts — 찾기 fits.ts는 검사 워커가, CSV · PDF fitspaper.ts는 저장할 때 받는다)
export { fitsView } from './fitsview';
// 593차: 체결 부품 표(fastview.ts — 찾기 fasten.ts는 검사 워커가, CSV · PDF fastpaper.ts는 저장할 때 받는다)
export { fastView } from './fastview';
// 596차: 두께와 구배의 도구 단추(moldtool.ts — 묶음 moldview.ts는 누를 때 받고, 재기는 mold.worker.ts가)
export { moldTool } from './moldtool';
// 597차: 움직여 보기의 도구 단추와 보기 링크로 열기(movetool.ts — 묶음 moveview.ts는 누를 때 받고, 걸리는 데 찾기는 move.worker.ts가)
export { moveTool, openMove } from './movetool';
export { paintHi } from './hipaint';
// 275차: 인쇄 동안 3D 보기를 지금 화면 그림으로 바꿔 두기(printShot — 같은 모듈, 뷰어가 있어야 그린다)
export { imageDialogBody, printShot } from './imagedlg';
// 566차: pickFile · growList는 앞 판과 견주기(compareview.ts)도 쓴다 — 그 조각이 여기서 가져가야 이 조각이 둘로 갈라지지 않는다
export { infoView, pickFile } from './infoview';
export { installKeyNav } from './keynav';
export { installKeySnap, keyHelpBody } from './keysnap';
// 66차: 부품 겉모습 걸기(looks.ts LookSync — 불투명도·흐리게·부품 색·분해 행렬, 뷰어가 있어야 건다 — 첫 화면 JS에서 옮김).
// 106차: 보이기 걸기(putVisibility — 앱 applyVisibility의 고리)도 같은 모듈에서
export { FILE_HIDDEN_NOTE, FILE_SHOWN_NOTE, fileHidden, fileHiddenIds, hiddenNote, leftOut, LookSync, partGroups, putVisibility, SHOW_FILE_HIDDEN } from './looks';
export { addedTo, growHome } from './addedto';
export { openNotice, sceneIssueLines } from './opennotice';
export { checkMeshes, footView, growList, interferenceLabel, interferenceView, layersView } from './panelview';
export { pickGroup } from './picklist';
// 580차: 투영도 DXF 메뉴의 항목(문서를 연 뒤에만 여는 메뉴의 긴 글 — 첫 화면 JS에서 옮김)
export { drawingsItem, flatItem, projectItems, quoteItem, stepItem } from './projectmenu';
// 뷰 큐브 면 글(코어가 캔버스에 그린다 — 앱이 화면 언어로 바꾼다, app.ts relabelCube). 61차: 코어 0.44.0에서 커진 viewcube 모듈을 첫 화면 JS에서 빼려고
// i18n.ts에서 이 조각으로 옮겼다(코어 뷰어가 이미 이 모듈을 쓴다)
export { CUBE_FACES } from 'opencad-viewer3d/viewcube';
export { pmiTypeLabel, pmiView, semanticLabel } from './pmiview';
// 568차: 앞 판과 견주기의 밀도 줄(comparespec.ts)도 속성 탭과 같은 글로
export { densityText } from './propsview';
export { propsView } from './propsview';
export { SectionBar } from './sectionbar';
export { holeMarks, holesFollow, holesTagged } from './holesview';
// 560차: 단면 성질 묶음과 3D의 도심 · 축(sectionview.ts — 셈 sectionprops.ts는 내보내기 조각)
export { openSheet, sheetMarks, showSheet, staleSheet } from './sectionview';
// 594차: 두 점 측정의 붙잡기 점 · 이름 · 잠금(snap.ts — 모서리 표 edges.ts와 함께 첫 화면 JS에서 옮김, 뷰어가 있어야 잰다)
export { arrowLock, circleCenters, hoverSnapLabel, isTrackDir, lockMeet, measureSnapOptions, refinedKind, snapPair, syncMeasurePickThrough, trackMark, viewerLockHint, viewerLockName } from './snap';
export { guideSnapLabel, straightEdgeFilter } from './trackdir';
export { groupGrid, releaseHold, treeView } from './treeview';
export { holdUpload, sceneUpload, uploadOptions } from './upload';
// 면 기준 보기·자르기 계산(viewhelp.ts — 63차에 첫 화면 JS에서 옮김: 면을 고른 뒤에만 쓴다)과 저장된 보기 방향 → 각(코어 camera dirToAngles —
// 첫 화면은 같은 모듈의 뷰 이름·숫자 키 표만 쓴다)
export { cameraBack, cameraLooking, faceBox, faceSectionPlane, faceViewDir, movedFace, panView } from './viewhelp';
export { dirToAngles } from 'opencad-viewer3d/camera';

// 74차(코어 0.60.0): 이 조각은 문서를 열 것 같을 때(열기 상자·끌어 오기) 또는 열기 시작할 때 받으므로, 들어오면 곧 묶어 그리기 조각도 받기 시작한다 — 파일 읽기·워커 해석과 겹쳐
// setScene 때 와 있으면 큰 조립의 나눠 올리기가 첫 걸음 그물 64개로 멈추지 않고 한 번에 올리기도 미루지 않는다(기다리지 않는다 — 늦으면 코어가 지금처럼 맡는다)
warmMerging();
