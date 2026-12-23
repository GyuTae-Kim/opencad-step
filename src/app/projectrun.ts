/**
 * 투영도 저장의 화면 쪽(562차 — 내보내기 조각): 보이는 부품과 보는 방향을 투영도 워커(project.worker.ts)에 넘기고, 받은 DXF 글에 알림 글을 붙여 돌려준다.
 * 오래 걸리면 알림에 나아간 만큼과 「멈추기」를 보인다. 멈추면 워커를 끝내고 파일을 만들지 않는다
 */
import type { CameraState } from 'opencad-viewer3d';
import { cameraBasis } from 'opencad-viewer3d/camera';
import type { FaceSurfacePayload } from '../facesurf';
import type { StepDoc } from './doc';
import { h, toastOf } from './dom';
import { type FileNote, gapNote, MM, NO_UNIT, short, unitTail } from './facedxf';
import { fmtCount, fmtPercent } from './format';
import type { ViewFrame } from './project';
import type { ProjectDone, ProjectHow, ProjectRequest, ProjectResponse } from './projectdxf';

/** 무엇을 어떻게 그릴지: 중심선 · 전체 치수를 넣는지(notes)와, 단면도면 그 평면 */
export type ProjectWhat = Pick<ProjectRequest, 'how' | 'notes' | 'plane'>;

/** 이보다(ms) 오래 걸리면 알림을 띄운다 */
const SOON = 400;

/** 카메라 → 보는 틀. 축에 나란한 방향은 1e-16의 찌꺼기 없이 */
export function viewFrame(c: Pick<CameraState, 'yaw' | 'pitch' | 'roll'>): ViewFrame {
  const b = cameraBasis(c as CameraState);
  const [X, Y, n] = [b.right, b.up, b.back].map((v) => v.map((x) => (Math.abs(x) < 1e-9 ? 0 : 1 - Math.abs(x) < 1e-15 ? Math.sign(x) : x)));
  return { X, Y, n } as unknown as ViewFrame;
}

/** 그물 · 면 표 · 모서리 표에서 셈에 쓰는 칸만(같은 형상을 여러 자리에 놓았으면 표는 한 번) */
export function projectRequest(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, meshes: StepDoc['scene']['meshes'], cam: CameraState, what: ProjectWhat | ProjectHow): Omit<ProjectRequest, 'id' | 'type' | 'surfaces'> {
  const faces: ProjectRequest['faces'] = {};
  const edges: ProjectRequest['edges'] = {};
  const { units } = d.scene;
  return {
    ...(typeof what === 'string' ? { how: what } : what),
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

/** 받은 결과 → 저장할 파일과 알림 글. aslant면 그림의 가로 · 세로가 축과 나란하지 않은 것(비스듬히 보았거나, 축을 따라 보되 화면을 돌린 것) */
export function projectNote({ text, size, lines, notes, cut, fair, bent }: ProjectDone, how: ProjectHow, parts: number, units: keyof typeof MM, aslant = false): FileNote {
  if (!text) return { notes: [how === 'section' ? '단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.' : '이 방향에서 그릴 선이 없어 저장하지 않았습니다.'] };
  const unit = unitTail(units);
  // 맞춘 곡선이 있으면 크기는 그 차이보다 잔 자리를 보이지 않는다
  const step = 10 ** Math.min(7, Math.max(0, Math.floor(-Math.log10(Math.max(fair.sag, bent.sag)))));
  const [w, t] = size.map((v) => short(fair.n || bent.n ? Math.round(v * step) / step : v));
  return {
    text,
    tail: cut ? '-section-view.dxf' : how === 'view' ? '-view.dxf' : '-3views.dxf',
    notes: [
      cut
        ? `단면도를 DXF로 저장했습니다: 자른 부품 ${fmtCount(cut.parts)}개 · 자른 윤곽 ${fmtCount(cut.outer)}개 · 구멍 ${fmtCount(cut.holes)}개 · 뒤에 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 크기 ${w} × ${t}${unit}`
        : `투영도를 DXF로 저장했습니다: 부품 ${fmtCount(parts)}개 · 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 숨은 선 ${fmtCount(lines[2])}개 · 크기 ${w} × ${t}${unit}`,
      ...(how === 'view' || cut ? [] : [how === 'third' ? '크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.' : '크기는 앞·위·오른쪽에서 본 세 그림을 제1각법으로 놓은 전체입니다.']),
      ...(notes ? [notes[0] ? `중심선 ${fmtCount(notes[0])}개와 전체 치수 ${fmtCount(notes[1])}개를 넣었습니다.` : `전체 치수 ${fmtCount(notes[1])}개를 넣었습니다. 이 방향에서 그을 중심선은 없습니다.`] : []),
      ...(notes && aslant ? ['그림의 가로·세로가 축과 나란하지 않아 전체 치수는 부품이 아니라 이 그림의 크기입니다.'] : []),
      ...(fair.n ? [`곡선 ${fmtCount(fair.n)}개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다(곡선과의 차이 ${short(fair.sag, 2)}${unit} 이하).`] : []),
      ...(bent.n ? [`곡선 ${fmtCount(bent.n)}개는 식을 읽지 못했거나 스플라인으로 맞추지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 ${short(bent.sag, 2)}${unit}).`] : []),
      ...(cut?.open ? [`윤곽 ${fmtCount(cut.open)}개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.`] : []),
      ...(cut ? gapNote(cut.gap, units) : []),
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
  what: ProjectWhat,
  surfaces: Promise<FaceSurfacePayload | null> | null,
  wait: (msg: string, stop: () => void) => () => void,
): { stop: () => void; done: Promise<FileNote | null> } {
  let stop = (): void => undefined;
  const done = new Promise<FileNote | null>((resolve, reject) => {
    const id = ++seq;
    let w: Worker | null = null;
    let off = false;
    let close: (() => void) | undefined;
    const { X, n } = viewFrame(cam);
    const aslant = (what.plane ? [what.plane.normal] : what.how === 'view' ? [X, n] : []).some((d) => d.every((v) => Math.abs(v) < (1 - 1e-9) * Math.hypot(d[0]!, d[1]!, d[2]!)));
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
          else if (m.type === 'project') end(() => resolve(projectNote(m.result, what.how, meshes.length, d.scene.units, aslant)));
          else fail(m.message);
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          if ('message' in ev) fail(ev.message);
          else end(() => reject(ev));
        };
        w.onmessageerror = () => fail();
        w.postMessage({ id, type: 'project', ...projectRequest(d, meshes, cam, what), surfaces: s } satisfies ProjectRequest);
      })
      .catch((e: unknown) => end(() => reject(e)));
  });
  return { stop: () => stop(), done };
}
