/** 제품 탭의 도구 단추와 묶음들(598차 — 뷰어 조각 viewerkit.ts): 패널(첫 화면)은 이 하나만 부르고, 도구가 늘어도 첫 화면은 그대로다 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { coatTool } from './coattool';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { drainTool } from './draintool';
import { bendView } from './bendview';
import { fastView } from './fastview';
import { fitsView } from './fitsview';
import { gearView } from './gearview';
import * as holes from './holesview';
import { hoseTool } from './hosetool';
import { inspectTool } from './inspecttool';
import { liftTool } from './lifttool';
import { madeTool } from './madetool';
import { millView } from './millview';
import { moldTool } from './moldtool';
import { moveTool } from './movetool';
import { oringView } from './oringview';
import { packTool } from './packtool';
import type { PanelHost } from './panel';
import { printView } from './printview';
import { pullTool } from './pulltool';
import { stackTool } from './stacktool';
import { weldView } from './weldview';

/** 끼움 표(591차) · 체결 부품 표(593차) · 벤딩 표(602차) · 용접 표(603차) · 깎기 표(604차) · 3D 프린트 표(605차) · 두께와 구배(596차) · 움직여 보기(597차) · 검사표(598차) · 공차 쌓기(599차) · 들어 올릴 때(610차) · 액이 고이는 데(612차) · 상자에 담기(614차) · 칠할 넓이(615차) · 이 부품을 빼려면(616차) · 전에 만든 부품 찾기(617차) · 호스와 케이블(626차) · O링 자리(629차) · 기어의 이(630차): 나무 도구 줄에 단추를 더하고, 연 묶음들을 돌려준다 */
export const toolViews = (d: StepDoc, host: PanelHost, tools: HTMLElement): HTMLElement[] => [fitsView, fastView, oringView, gearView, bendView, weldView, millView, printView, moldTool, moveTool, inspectTool, stackTool, liftTool, drainTool, packTool, coatTool, pullTool, madeTool, hoseTool].flatMap((view) => view(d, host, tools) ?? []);
/** 3D의 번호: 구멍 번호(holesview.ts)와 검사 번호(inspectview.ts), 공차 쌓기의 화살표(600차 — stackview.ts), 벤딩 표의 꺾인 점(602차 — bendview.ts), 용접 이음(603차 — weldview.ts), 깎는 방향(604차 — millview.ts), 뽑을 자세의 높이(605차 — printview.ts), 볼트에 겹친 공구(609차 — wrenchview.ts)와 바꿀 길이(618차 — boltlenview.ts), 매달린 자세(610차 — liftview.ts), 고인 액(612차 — drainview.ts), 담은 상자(614차 — packview.ts), 가릴 데(615차 — coatview.ts), 빼는 걸음의 화살(616차 — pullview.ts), 겹쳐 놓은 전에 만든 부품(617차 — madeview.ts), 손이 끼일 데(619차 — pinchview.ts), 이어 움직이기의 축과 길(620차 — linkview.ts), 호스와 케이블의 줄(626차 — hoseview.ts) */
export const holeMarks = (d: StepDoc, v: Viewer3d, f: Fmt): Annotation3d[] => [...holes.holeMarks(d, v, f), ...(d.inspect?.marks(v) ?? []), ...(d.stack?.marks(v) ?? []), ...(d.bend?.marks(v) ?? []), ...(d.weld?.marks(v) ?? []), ...(d.mill?.marks(v) ?? []), ...(d.print?.marks(v) ?? []), ...(d.wrench?.marks(v) ?? []), ...(d.lens?.marks(v) ?? []), ...(d.torch?.marks(v) ?? []), ...(d.lift?.marks(v) ?? []), ...(d.drain?.marks(v) ?? []), ...(d.pack?.marks(v) ?? []), ...(d.coat?.marks(v) ?? []), ...(d.pull?.marks(v) ?? []), ...(d.made?.marks(v) ?? []), ...(d.pinch?.marks(v) ?? []), ...(d.links?.marks(v) ?? []), ...(d.hose?.marks(v) ?? [])];
export const holesTagged = (d: StepDoc, fresh?: boolean): boolean => holes.holesTagged(d, fresh) || !!d.inspect?.tagged || !!d.stack?.tagged || !!d.bend?.tagged || !!d.weld?.tagged || !!d.mill?.tagged || !!d.print?.tagged || !!d.wrench?.tagged || !!d.lens?.tagged || !!d.torch?.tagged || !!d.lift?.tagged || !!d.drain?.tagged || !!d.pack?.tagged || !!d.coat?.tagged || !!d.pull?.tagged || !!d.made?.tagged || !!d.pinch?.tagged || !!d.links?.tagged || !!d.hose?.tagged;
