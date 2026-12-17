/**
 * STEP STL 변환 쪽의 변환기(첫 파일을 넣을 때 받는 몫 — page.ts lazyWork): 앱 열기와 같은 해석 워커(app/client.ts ParseClient·worker/parse.worker.ts)에
 * 파일을 넘겨 STL·OBJ 바이트만 받는다(워커 안 일은 meshjob.ts — 장면·3D 보기는 이 쪽에 오지 않는다).
 * 파일마다 워커에 남는 문서가 없고, 기다리는 파일을 다 돌면(release) 워커를 놓는다 — 큰 조립 여럿을 차례로 넣어도 메모리는 한 벌만.
 */
import { ParseClient } from '../app/client';
import { MESH_MIME, MeshEmpty, type MeshFile, type MeshTarget, outputName, qualityOptions } from './rules';

export class MeshMaker {
  private readonly client = new ParseClient();

  /** 파일 하나 → STL·OBJ(data는 워커로 옮겨져 비워진다). 넣을 삼각형이 없으면 MeshEmpty */
  async make(file: File, data: ArrayBuffer, t: MeshTarget, progress: (fraction: number) => void): Promise<MeshFile> {
    const r = await this.client.mesh(file.name, data, t.format, (f) => progress(f), qualityOptions(t.quality));
    if (!r.triangles) throw new MeshEmpty(r.empty ?? { geometry: false, reason: '' });
    // 524차: 해석기 경고 모두(앱 열기 정보 탭과 같은 줄 — 523차 압축 풀기 알림이 맨 앞)
    const notes = r.warnings;
    return {
      blob: new Blob([r.data], { type: MESH_MIME[t.format] }),
      name: outputName(file.name, t.format),
      triangles: r.triangles,
      meshes: r.meshes,
      units: r.units,
      ...(r.shift ? { shift: r.shift } : {}),
      ...(notes?.length ? { notes } : {}),
    };
  }

  /** 돌던 해석을 멈춘다(워커를 끝낸다 — 다음 파일은 새 워커) */
  cancel(): void {
    this.client.cancel();
  }

  /** 워커를 놓는다(기다리는 파일을 다 돌았을 때 — 다음 파일은 새 워커) */
  release(): void {
    this.client.dispose();
  }
}
