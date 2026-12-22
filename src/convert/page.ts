/**
 * STEP STL 변환 쪽 화면: step-stl-converter/index.html의 정적 틀에 몸(tool.ts — 파일 넣기·차례·결과 목록·ZIP·알림)을 붙인다.
 * 이 쪽 것: 저장 형식(name=format — STL(이진)·OBJ, 556차 GLB)과 곡면 품질(name=quality — 보통(빠름)·세밀(각 10°)) 고르기, 552차: 숨긴 형상도 넣기(name=hidden), 결과 줄의 「삼각형 n · 단위 · 크기」
 * (515차: 원점에서 먼 모형의 STL은 그 사이에 옮긴 거리 — 「원점 가까이로 옮김(X …, Y …, Z …)」), 523차: 줄 밑에 압축 풀기 알림(STEP 여럿 든 ZIP — 고른 이름 · 나머지 이름),
 * 524차: 해석기 경고도(끊긴 파일 · 조립 자리 상한 등 — 앱 열기 정보 탭과 같은 줄).
 */
import { h } from '../app/dom';
import { fmtCount, formatBytes } from '../app/format';
import type { MeshMaker } from './make';
import { FileQueue } from './queue';
import { admitFile, DEFAULT_TARGET, FORMAT_TITLE, HIDDEN_LABEL, MakerGone, type MeshFile, meshFailure, type MeshTarget, meshTarget, movedText, QUALITY_LABEL, unitText, zipFileName } from './rules';
import { type FileTool, mountFileTool } from './tool';

export type StlPage = FileTool<MeshTarget, MeshFile>;

/** 변환기 중 이 화면이 쓰는 것(make.ts MeshMaker) */
export type MeshWork = Pick<MeshMaker, 'make' | 'cancel' | 'release'>;

/**
 * 변환기를 처음 부를 때 받는다: 해석 워커 손님·STL·OBJ 쓰기(앱과 함께 쓰는 조각)를 쪽 첫 화면에서 받지 않게.
 * 받지 못하면(인터넷 끊김·새 배포 뒤 옛 조각) 그 파일은 「변환 기능을 받지 못했습니다」(MakerGone)로 끝나고, 다음 파일에서 다시 받는다.
 * 멈추기·놓기는 받은 뒤에만(받기 전에는 할 일이 없다)
 */
export function lazyWork(load: () => Promise<MeshWork>): MeshWork {
  let ready: Promise<MeshWork> | undefined;
  let work: MeshWork | undefined;
  return {
    make: async (file, data, target, progress) => {
      const w = await (ready ??= load().then(
        (x) => (work = x),
        (e: unknown) => {
          ready = undefined;
          throw new MakerGone(e);
        },
      ));
      return w.make(file, data, target, progress);
    },
    cancel() {
      work?.cancel();
    },
    release() {
      work?.release();
    },
  };
}

export function mountStlConverter(root: HTMLElement, maker: MeshWork): StlPage {
  const formats = [...root.querySelectorAll<HTMLInputElement>('input[name="format"]')];
  const qualities = [...root.querySelectorAll<HTMLInputElement>('input[name="quality"]')];
  const hidden = [...root.querySelectorAll<HTMLInputElement>('input[name="hidden"]')];
  const selected = (): MeshTarget => meshTarget(formats.find((r) => r.checked)?.value ?? DEFAULT_TARGET.format, qualities.find((r) => r.checked)?.value ?? DEFAULT_TARGET.quality, hidden.some((r) => r.checked));

  return mountFileTool<MeshTarget, MeshFile>(root, {
    page: 'step-stl-converter',
    queue: (hooks, admit) => new FileQueue<MeshTarget, MeshFile>((file, data, t, progress) => maker.make(file, data, t, progress), meshFailure, selected(), hooks, admit),
    admit: admitFile,
    selected,
    same: (a, b) => a.format === b.format && a.quality === b.quality && !a.hidden === !b.hidden,
    inputs: [...formats, ...qualities, ...hidden],
    // 옮길 낱말(형식 글·곡면 품질 이름)은 마디를 나눈다 — 한 글로 이으면 번역층이 이름까지 틀 자리 값으로 남긴다
    title: (t) => [h('span', {}, FORMAT_TITLE[t.format]), ' · ', h('span', {}, '곡면 품질'), ' ', h('span', {}, QUALITY_LABEL[t.quality]), ...(t.hidden ? [' · ', h('span', {}, HIDDEN_LABEL)] : [])],
    summary: (r) => `삼각형 ${fmtCount(r.triangles)} · ${unitText(r.units)}${r.shift ? ` · ${movedText(r.shift)}` : ''}`,
    meta: (r) => formatBytes(r.blob.size),
    // 523차: STEP 여럿 든 ZIP은 가장 큰 것만 바꿨다는 알림(고른 이름 · 나머지 이름 모두), 524차: 해석기 경고 모두 — 앱 열기 정보 탭 경고와 같은 줄
    notes: (r) => r.notes ?? [],
    zipName: zipFileName,
    // 방문 통계에는 GLB 갈래가 없다(opencad-site-kit ExportFormat)
    format: (t) => (t.format === 'glb' ? null : t.format),
    abort: () => maker.cancel(),
    idle: () => maker.release(),
  });
}
