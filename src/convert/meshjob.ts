/**
 * STEP STL 변환 쪽(step-stl-converter/)의 워커 안 일(DOM 없음 — 해석 워커 parse.worker.ts의 'mesh' 요청, Node 시험에서도 부른다):
 * 파일 바이트 → (압축이면 풀고) 해석(app/job.ts parseStepFile — 앱 열기와 같은 길) → 보이는 그물 → STL(이진)·OBJ 바이트(app/export.ts — 앱 「내보내기」와 같은 함수).
 *
 * - 그물은 앱이 파일을 막 열었을 때 보이는 것과 같다: 파일이 숨긴 레이어의 그물은 넣지 않는다(app/doc.ts createVisibility — 뷰어가 처음부터 끄는 레이어).
 *   선·점(와이어프레임·PMI)은 삼각형이 아니라 넣지 않는다.
 * - 질량 속성은 적분하지 않는다(해석기의 미룬 길 stepToSceneDeferred로 열고 적분 거리·곡면 정의는 버린다 — 이 요청이 끝나면 워커에 남는 것이 없다).
 * - 머리 글(STL 80바이트 머리·OBJ 첫 줄 주석)은 앱 내보내기와 같은 꼴 「OpenCAD STEP viewer - 이름 - units 단위」.
 * - 원점에서 1 km 넘게 떨어진 모형의 STL은 원점 가까이로 옮겨 담고 뺀 거리를 결과(shift)에 담는다(515차 — STL 좌표는 32비트 수, 앱 내보내기와 같은 farShift). OBJ는 원래 자리 그대로.
 * - 524차: 해석기 경고(끊긴 파일 · 조립 자리 상한 · 문법 오류로 건너뛴 문장 · 삼각화하지 못한 면 등 — 앱 열기 정보 탭과 같은 줄, 압축 풀기 알림이 맨 앞)를 결과(warnings)에 담는다.
 *   전에는 압축 풀기 알림만 넘겨 앞부분만 든 STL도 결과 줄이 말없이 「완료」였다. SKP 변환 쪽(opencad-skp src/convert/meshjob.ts)과 같은 판단 —
 *   「알림은 앱 열기와 같은 것: … 일부만 읽은 파일은 결과와 함께」.
 * - 551차: 파일이 숨긴 형상(INVISIBILITY)이나 숨긴 레이어의 그물을 뺐으면 그것도 warnings에 — 전에는 부품이 빠진 STL이 말없이 「완료」였다.
 *   555차: 조립과 부품 파일이 함께 든 ZIP은 이은 조립을 바꾸고 그렇게 알린다.
 *   556차: GLB(glb.ts)는 같은 그물에 색 · 제품 나무를 더 담고 좌표는 m다(결과의 units도 m).
 *   형상을 모두 숨긴 파일은 앱 열기처럼 숨긴 형상을 그대로 바꾸고 그렇게 알린다(job.ts). 552차: options.hidden(「숨긴 형상도 넣기」)이면 숨긴 형상 · 레이어의 그물도 넣는다.
 */
import type { Mesh3d, Scene3d } from 'opencad-viewer3d/types';
import { createVisibility, stepLayers, stepProducts } from '../app/docmake';
import { farShift, glbNotes, meshesToGlb, meshesToObj, meshesToStl } from '../app/export';
import { joinedNote, joinedParts } from '../app/entityid';
import { stemName } from '../app/files';
import { parseStepFile } from '../app/job';
import { fileHidden } from '../app/looks';
import { emptyReason, sceneHasGeometry, type MeshFormat, type MeshResult, type ParseOptions } from '../app/protocol';
import { HIDDEN_LEFT_OUT } from '../messages';

/** 쓰기(STL·OBJ 만들기)가 차지하는 진행 몫 — 해석이 대부분의 시간 */
const WRITE_SHARE = 0.05;

/** 앱이 파일을 막 열었을 때 보이는 그물(파일이 숨긴 레이어의 그물은 뺀다 — 뷰어와 같은 판정) */
export function shownMeshes(scene: Scene3d): Mesh3d[] {
  const vis = createVisibility(stepLayers(scene), { presentations: [], semantic: [], views: [] });
  return scene.meshes.filter((m) => vis.visible(m.id));
}

/** 그물의 삼각형 수(export.ts triCount와 같은 셈) */
function triangles(m: Mesh3d): number {
  return Math.floor((m.indices ? m.indices.length : m.positions.length / 3) / 3);
}

/**
 * 파일 하나 → STL·OBJ. progress(0~1, 단계 이름)를 부른다. STEP이 아니거나 읽지 못하면 앱 열기와 같은 오류를 던진다(job.ts).
 * 삼각형이 없으면 던지지 않고 빈 결과(triangles 0·empty)를 돌려준다 — 화면이 까닭을 가려 알린다
 */
export async function stepToMeshFile(
  name: string,
  data: ArrayBuffer | Uint8Array,
  format: MeshFormat,
  options: ParseOptions = {},
  progress: (fraction: number, stage: string) => void = () => {},
): Promise<MeshResult> {
  // 적분 거리·곡면 정의를 받는 되부름을 주면 해석기가 질량 속성을 적분하지 않는다(미룬 길) — 받은 것은 버린다
  const res = await parseStepFile(name, data, (f, stage) => progress(f * (1 - WRITE_SHARE), stage), options, () => {}, () => {});
  const scene = res.scene;
  const units = scene.units ?? 'unknown';
  const solid = (l: Mesh3d[]): Mesh3d[] => l.filter((m) => triangles(m) > 0);
  const meshes = solid(options.hidden ? scene.meshes : shownMeshes(scene));
  let count = 0;
  for (const m of meshes) count += triangles(m);
  const left = !options.hidden && (meshes.length < solid(scene.meshes).length || (!(scene.meta as { hiddenShown?: string } | undefined)?.hiddenShown && fileHidden(stepProducts(scene)) !== null));
  const parts = joinedParts(scene);
  const glb = format === 'glb';
  const warnings = [...(glb ? glbNotes(units) : []), ...(parts ? [joinedNote(parts)] : []), ...(scene.warnings ?? []), ...(left ? [HIDDEN_LEFT_OUT] : [])];
  const base = { meshes: meshes.length, units: glb ? 'm' : units, ...(res.source ? { source: res.source } : {}), ...(warnings.length ? { warnings } : {}) };
  if (!count) return { ...base, data: new ArrayBuffer(0), triangles: 0, meshes: 0, empty: { geometry: sceneHasGeometry(scene), reason: emptyReason(scene) ?? '' } };
  // 단계 이름은 화면에 보이지 않는다(변환 쪽은 진행 막대만 — 워커가 단계가 바뀌면 바로 알린다)
  progress(1 - WRITE_SHARE, format);
  const head = `OpenCAD STEP viewer - ${name} - units ${units}`;
  let bytes: ArrayBuffer;
  let shift: [number, number, number] | null = null;
  if (format === 'stl') {
    shift = farShift(meshes, units);
    bytes = meshesToStl(meshes, head, shift);
  } else if (glb) {
    const { parts: list, size } = meshesToGlb(meshes, stepProducts(scene), stemName(name), units);
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of list) {
      all.set(p, at);
      at += p.length;
    }
    bytes = all.buffer;
  } else {
    // OBJ 글 → UTF-8(이름에 한글이 있을 수 있다). 옮길 버퍼가 바이트 길이와 꼭 맞게(남는 몫이 있으면 잘라 복사)
    const u = new TextEncoder().encode(meshesToObj(meshes, head));
    bytes = u.byteLength === u.buffer.byteLength ? (u.buffer as ArrayBuffer) : u.slice().buffer;
  }
  return { ...base, data: bytes, triangles: count, ...(shift?.some((v) => v) ? { shift } : {}) };
}
