/**
 * 투영도 저장의 화면 쪽(562차 — 내보내기 조각): 보이는 부품과 보는 방향을 투영도 워커(project.worker.ts)에 넘기고, 받은 DXF 글에 알림 글을 붙여 돌려준다.
 * 오래 걸리면 알림에 나아간 만큼과 「멈추기」를 보인다. 멈추면 워커를 끝내고 파일을 만들지 않는다
 */
import type { CameraState } from 'opencad-viewer3d';
import { cameraBasis } from 'opencad-viewer3d/camera';
import type { FaceSurfacePayload } from '../facesurf';
import type { StepDoc } from './doc';
import { h, toastOf } from './dom';
import { type FileNote, MM, NO_UNIT, short, unitTail } from './facedxf';
import { fmtCount, fmtPercent } from './format';
import type { ViewFrame } from './project';
import type { ProjectDone, ProjectHow, ProjectRequest, ProjectResponse } from './projectdxf';

/** 이보다(ms) 오래 걸리면 알림을 띄운다 */
const SOON = 400;

/** 카메라 → 보는 틀. 축에 나란한 방향은 1e-16의 찌꺼기 없이 */
export function viewFrame(c: Pick<CameraState, 'yaw' | 'pitch' | 'roll'>): ViewFrame {
  const b = cameraBasis(c as CameraState);
  const [X, Y, n] = [b.right, b.up, b.back].map((v) => v.map((x) => (Math.abs(x) < 1e-9 ? 0 : 1 - Math.abs(x) < 1e-15 ? Math.sign(x) : x)));
  return { X, Y, n } as unknown as ViewFrame;
}

/** 그물 · 면 표 · 모서리 표에서 셈에 쓰는 칸만(같은 형상을 여러 자리에 놓았으면 표는 한 번) */
export function projectRequest(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, meshes: StepDoc['scene']['meshes'], cam: CameraState, how: ProjectHow): Omit<ProjectRequest, 'id' | 'type' | 'surfaces'> {
  const faces: ProjectRequest['faces'] = {};
  const edges: ProjectRequest['edges'] = {};
  const { units } = d.scene;
  return {
    how,
    frame: viewFrame(cam),
    units,
    mm: MM[units],
    parts: meshes.map(({ id, color, positions, indices, edges: lines, matrix, origin }) => {
      const face = d.faces?.tableOf.get(id) ?? -1;
      const edge = d.edges?.tableOf.get(id) ?? -1;
      const f = d.faces?.tables[face];
      const e = d.edges?.tables[edge];
      if (f) faces[face] ??= { triStart: f.triStart, kinds: f.kinds, params: f.params, like: f.like };
      if (e) edges[edge] ??= { segStart: e.segStart, kinds: e.kinds, params: e.params, curveStart: e.curveStart, curves: e.curves };
      return { mesh: { id, color, positions, indices, edges: lines, matrix, origin }, face, edge };
    }),
    faces,
    edges,
    names: { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] },
  };
}

/** 받은 결과 → 저장할 파일과 알림 글 */
export function projectNote({ text, size, lines, fair, bent }: ProjectDone, how: ProjectHow, parts: number, units: keyof typeof MM): FileNote {
  if (!text) return { notes: ['이 방향에서 그릴 선이 없어 저장하지 않았습니다.'] };
  const unit = unitTail(units);
  // 맞춘 곡선이 있으면 크기는 그 차이보다 잔 자리를 보이지 않는다
  const step = 10 ** Math.min(7, Math.max(0, Math.floor(-Math.log10(Math.max(fair.sag, bent.sag)))));
  const [w, t] = size.map((v) => short(fair.n || bent.n ? Math.round(v * step) / step : v));
  return {
    text,
    tail: how === 'view' ? '-view.dxf' : '-3views.dxf',
    notes: [
      `투영도를 DXF로 저장했습니다: 부품 ${fmtCount(parts)}개 · 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 숨은 선 ${fmtCount(lines[2])}개 · 크기 ${w} × ${t}${unit}`,
      ...(how === 'view' ? [] : [how === 'third' ? '크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.' : '크기는 앞·위·오른쪽에서 본 세 그림을 제1각법으로 놓은 전체입니다.']),
      ...(fair.n ? [`곡선 ${fmtCount(fair.n)}개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다(곡선과의 차이 ${short(fair.sag, 2)}${unit} 이하).`] : []),
      ...(bent.n ? [`곡선 ${fmtCount(bent.n)}개는 식을 읽지 못했거나 스플라인으로 맞추지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 ${short(bent.sag, 2)}${unit}).`] : []),
      ...(units === 'unknown' ? [NO_UNIT] : []),
    ],
  };
}

let seq = 0;
/**
 * 투영도를 워커에서 만든다. done은 끝나면 저장할 파일과 알림 글, 멈췄으면 null. 셈하다 던지거나 워커가 멈추면 Error로, 워커 파일을 받지 못하면 Event로 거절한다.
 * surfaces: 면 표에 식이 없는 곡면을 받는 길, wait: 오래 걸릴 때 알림(닫는 함수를 돌려준다)
 */
export function runProjection(
  d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>,
  meshes: StepDoc['scene']['meshes'],
  cam: CameraState,
  how: ProjectHow,
  surfaces: Promise<FaceSurfacePayload | null> | null,
  wait: (msg: string, stop: () => void) => () => void,
): { stop: () => void; done: Promise<FileNote | null> } {
  let stop = (): void => undefined;
  const done = new Promise<FileNote | null>((resolve, reject) => {
    const id = ++seq;
    let w: Worker | null = null;
    let off = false;
    let close: (() => void) | undefined;
    const pct = h('span', { class: 'num', 'aria-hidden': 'true' }, fmtPercent(0));
    const timer = setTimeout(() => {
      close = wait('투영도의 보이는 선과 숨은 선을 가르는 중입니다.', stop);
      toastOf.get(close)?.children[1]?.append(' ', pct);
    }, SOON);
    const end = (go: () => void): void => {
      if (off) return;
      off = true;
      clearTimeout(timer);
      w?.terminate();
      close?.();
      go();
    };
    stop = () => end(() => resolve(null));
    const fail = (message?: string): void => end(() => reject(new Error(message || '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)')));
    void Promise.resolve(surfaces)
      .then((s) => {
        if (off) return;
        w = new Worker(new URL('../worker/project.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-project' });
        w.onmessage = ({ data: m }: MessageEvent<ProjectResponse>) => {
          if (off || (m.id && m.id !== id)) return;
          if (m.type === 'progress') pct.textContent = fmtPercent(m.done / m.total);
          else if (m.type === 'project') end(() => resolve(projectNote(m.result, how, meshes.length, d.scene.units)));
          else fail(m.message);
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          if ('message' in ev) fail(ev.message);
          else end(() => reject(ev));
        };
        w.onmessageerror = () => fail();
        w.postMessage({ id, type: 'project', ...projectRequest(d, meshes, cam, how), surfaces: s } satisfies ProjectRequest);
      })
      .catch((e: unknown) => end(() => reject(e)));
  });
  return { stop: () => stop(), done };
}
