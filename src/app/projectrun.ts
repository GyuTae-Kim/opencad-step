/**
 * 투영도 저장의 화면 쪽(562차 — 내보내기 조각): 보이는 부품과 보는 방향을 투영도 워커(project.worker.ts)에 넘기고, 받은 DXF · PDF(565차) 글에 알림 글을 붙여 돌려준다.
 * 오래 걸리면 알림에 나아간 만큼과 「멈추기」를 보인다. 멈추면 워커를 끝내고 파일을 만들지 않는다
 */
import type { CameraState } from 'opencad-viewer3d';
import { cameraBasis } from 'opencad-viewer3d/camera';
import type { FaceSurfacePayload } from '../facesurf';
import type { PartAsk } from './bom';
import { cutTitle } from './cutlist';
import { type DisplaySettings, Fmt } from './display';
import type { ProductNode, StepDoc } from './doc';
import { h, toastOf } from './dom';
import { type FileNote, gapNote, MM, NO_UNIT, short, unitTail } from './facedxf';
import { fmtCount, fmtPercent } from './format';
import type { HoleAsk } from './holesheet';
import type { HoleNode } from './holetable';
import { PAPERS, scaleText } from './paper';
import { itemsOf } from './partnames';
import type { ViewFrame } from './project';
import type { ProjectDone, ProjectHow, ProjectRequest, ProjectResponse } from './projectdxf';

/** 무엇을 어떻게 그릴지: 중심선 · 전체 치수를 넣는지(notes), 구멍 표와 꼬리표를 넣는지(holes — 표시 설정. 속성 탭과 같은 소수 자리로, 단위는 파일의 것으로 적는다), 단면도면 그 평면, 그림들과 한 장에 넣을 단면들(cuts), PDF면 용지와 축척(sheet), 부품 번호와 부품표를 넣는지(parts — bom.ts partAsk, 579차) */
export type ProjectWhat = Pick<ProjectRequest, 'how' | 'notes' | 'plane' | 'cuts' | 'sheet'> & { holes?: DisplaySettings; parts?: PartAsk };

/** 이보다(ms) 오래 걸리면 알림을 띄운다 */
const SOON = 400;

/** 카메라 → 보는 틀. 축에 나란한 방향은 1e-16의 찌꺼기 없이 */
export function viewFrame(c: Pick<CameraState, 'yaw' | 'pitch' | 'roll'>): ViewFrame {
  const b = cameraBasis(c as CameraState);
  const [X, Y, n] = [b.right, b.up, b.back].map((v) => v.map((x) => (Math.abs(x) < 1e-9 ? 0 : 1 - Math.abs(x) < 1e-15 ? Math.sign(x) : x)));
  return { X, Y, n } as unknown as ViewFrame;
}

/** 그물 · 면 표 · 모서리 표에서 셈에 쓰는 칸만(같은 형상을 여러 자리에 놓았으면 표는 한 번) */
export function projectRequest(d: Pick<StepDoc, 'scene' | 'faces' | 'edges' | 'products'>, meshes: StepDoc['scene']['meshes'], cam: CameraState, what: ProjectWhat | ProjectHow): Omit<ProjectRequest, 'id' | 'type' | 'surfaces'> {
  const faces: ProjectRequest['faces'] = {};
  const edges: ProjectRequest['edges'] = {};
  const { units } = d.scene;
  const { holes, parts, ...rest }: ProjectWhat = typeof what === 'string' ? { how: what } : what;
  return {
    ...rest,
    ...(holes ? { holes: holeAsk(d, meshes, holes) } : {}),
    ...(parts ? { items: itemsOf(parts, meshes, !!rest.sheet) } : {}),
    frame: viewFrame(cam),
    units,
    mm: MM[units],
    parts: meshes.map(({ id, color, positions, indices, edges: lines, matrix, origin, closed }) => {
      const face = d.faces?.tableOf.get(id) ?? -1;
      const edge = d.edges?.tableOf.get(id) ?? -1;
      const f = d.faces?.tables[face];
      const e = d.edges?.tables[edge];
      if (f) faces[face] ??= { triStart: f.triStart, kinds: f.kinds, params: f.params, like: f.like };
      if (e) edges[edge] ??= { segStart: e.segStart, kinds: e.kinds, params: e.params, curveStart: e.curveStart, curves: e.curves };
      return { mesh: { id, color, positions, indices, edges: lines, matrix, origin, closed }, face, edge };
    }),
    faces,
    edges,
    names: { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] },
  };
}

/** 구멍에 번호를 매길 때 쓰는 것: 보이는 그물이 든 마디만 남긴 제품 나무(차례는 화면의 나무 그대로), 나무에 없는 그물의 이름 */
function holeAsk(d: Pick<StepDoc, 'scene' | 'products'>, meshes: StepDoc['scene']['meshes'], show: DisplaySettings): HoleAsk {
  const { places, decimals } = new Fmt(d.scene.units, { ...show, unit: 'file' }, 'en', d.scene.bounds);
  const on = new Set(meshes.map((m) => m.id));
  const left = new Set(on);
  const keep = (list: readonly ProductNode[]): HoleNode[] =>
    list.flatMap((n) => {
      const ids = n.meshIds.filter((id) => on.has(id));
      for (const id of ids) left.delete(id);
      const children = keep(n.children);
      return ids.length || children.length ? [{ name: n.name, productId: n.productId, ...(n.def === undefined ? {} : { def: n.def }), meshIds: ids, children }] : [];
    });
  const products = keep(d.products);
  return { places, decimals, products, names: Object.fromEntries(meshes.flatMap((m) => (left.has(m.id) && m.name ? [[m.id, m.name]] : []))) };
}

/** 받은 결과 → 저장할 파일과 알림 글. aslant면 그림의 가로 · 세로가 축과 나란하지 않은 것(비스듬히 보았거나, 축을 따라 보되 화면을 돌린 것). asked는 넣은 부품표 */
export function projectNote({ text, size, lines, notes, circles, across, joins, holes, crowded, items, cut, cuts, sheet, fair, bent }: ProjectDone, how: ProjectHow, parts: number, units: keyof typeof MM, aslant = false, asked?: PartAsk): FileNote {
  if (!text) return { notes: [how === 'section' ? '단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.' : '이 방향에서 그릴 선이 없어 저장하지 않았습니다.'] };
  const unit = unitTail(units);
  // 맞춘 곡선이 있으면 크기는 그 차이보다 잔 자리를 보이지 않는다
  const step = 10 ** Math.min(7, Math.max(0, Math.floor(-Math.log10(Math.max(fair.sag, bent.sag)))));
  const [w, t] = size.map((v) => short(fair.n || bent.n ? Math.round(v * step) / step : v));
  const own = sheet && PAPERS.find((p) => p.key === sheet.paper)!;
  const paper = own && `${own.name}(${own.w} × ${own.h} mm)`;
  return {
    text,
    tail: `${cut ? '-section-view' : how === 'view' ? '-view' : '-3views'}.${sheet ? 'pdf' : 'dxf'}`,
    ...(sheet ? { type: 'application/pdf' } : {}),
    notes: [
      sheet
        ? cut
          ? `단면도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scaleText(sheet.scale)} · 자른 부품 ${fmtCount(cut.parts)}개.`
          : `투영도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scaleText(sheet.scale)} · 부품 ${fmtCount(parts)}개.`
        : cut
        ? `단면도를 DXF로 저장했습니다: 자른 부품 ${fmtCount(cut.parts)}개 · 자른 윤곽 ${fmtCount(cut.outer)}개 · 구멍 ${fmtCount(cut.holes)}개 · 뒤에 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 크기 ${w} × ${t}${unit}.`
        : `투영도를 DXF로 저장했습니다: 부품 ${fmtCount(parts)}개 · 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 숨은 선 ${fmtCount(lines[2])}개 · 크기 ${w} × ${t}${unit}.`,
      ...(sheet?.asked ? [`고른 축척(${scaleText(sheet.asked)})으로는 용지에 다 들지 않아, 들어가는 축척(${scaleText(sheet.scale)})으로 저장했습니다.`] : []),
      ...(how === 'view' || cut || sheet ? [] : [how === 'third' ? '크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.' : '크기는 앞·위·오른쪽에서 본 세 그림을 제1각법으로 놓은 전체입니다.']),
      ...(cuts ? cutNotes(cuts, units) : []),
      ...(notes ? [notes[0] ? `중심선 ${fmtCount(notes[0])}개와 전체 치수 ${fmtCount(notes[1])}개를 넣었습니다.` : `전체 치수 ${fmtCount(notes[1])}개를 넣었습니다. 이 방향에서 그을 중심선은 없습니다.`] : []),
      ...(circles ? [`피치원 ${fmtCount(circles)}개를 긋고, 거기 놓인 구멍·핀의 중심선은 원의 중심을 향하게 했습니다.`] : []),
      ...(across?.[0] ? [`피치원 ${fmtCount(across[0])}개에 지름 치수를 넣었습니다.`] : []),
      ...(across?.[1] ? [sheet ? `피치원 ${fmtCount(across[1])}개는 지름 치수를 놓을 자리가 없어 넣지 않았습니다. 더 큰 용지나 축척을 고르면 자리가 날 수 있습니다.` : `피치원 ${fmtCount(across[1])}개는 지름 치수를 놓을 자리가 없어 넣지 않았습니다.`] : []),
      ...(joins ? [`고른 간격으로 놓인 구멍·핀을 중심선 ${fmtCount(joins)}개로 이었습니다.`] : []),
      ...(notes && aslant ? ['그림의 가로·세로가 축과 나란하지 않아 전체 치수는 부품이 아니라 이 그림의 크기입니다.'] : []),
      ...(holes
        ? [
            ...(holes[0] ? [`구멍 ${fmtCount(holes[0])}개에 꼬리표를 붙이고 구멍 표에 적었습니다. 꼬리표는 제품 탭의 구멍 표·3D 번호와 같습니다.`] : [cut ? '단면에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.' : how === 'view' ? '이 방향에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.' : '앞·위·오른쪽에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.']),
            ...(sheet?.later?.includes('holes') ? [`구멍 표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 ${fmtCount(sheet.pages)}쪽).`] : []),
            ...(sheet?.small ? [`구멍이 촘촘해 꼬리표의 글자 높이를 ${short(sheet.small, 2)} mm로 줄였습니다. 더 큰 용지나 축척을 고르면 커집니다.`] : []),
            ...(crowded ? [`구멍이 너무 촘촘해 꼬리표 ${fmtCount(crowded)}개는 지시선이 다른 구멍을 지납니다. 지시선 끝의 화살촉이 제 구멍을 가리킵니다.`] : []),
            ...(holes[1] ? [`기울었거나 가려져 정면으로 보이지 않는 구멍 ${fmtCount(holes[1])}개는 넣지 않았습니다.`] : []),
            ...(holes[2] ? [`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(holes[2])}개는 구멍을 세지 않았습니다.`] : []),
          ]
        : []),
      ...(items && asked ? itemNotes(items, asked, sheet) : []),
      ...(fair.n ? [`곡선 ${fmtCount(fair.n)}개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다(곡선과의 차이 ${short(fair.sag, 2)}${unit} 이하).`] : []),
      ...(bent.n ? [`곡선 ${fmtCount(bent.n)}개는 식을 읽지 못했거나 스플라인으로 맞추지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 ${short(bent.sag, 2)}${unit}).`] : []),
      ...(cut?.open ? [`윤곽 ${fmtCount(cut.open)}개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.`] : []),
      ...(cut ? gapNote(cut.gap, units) : []),
      ...(sheet?.coded ? ['파일 이름의 글자를 브라우저가 그리지 못해, 표제란에는 유니코드 번호로 적었습니다.'] : []),
      ...(units === 'unknown' ? [sheet ? '단위를 모르는 파일이라 파일의 1을 1 mm로 보고 축척을 맞췄습니다.' : NO_UNIT] : []),
    ],
  };
}

/** 그린 부품의 수: 몸체가 여럿인 부품도 하나(상태 막대 · 부품표와 같게 — 579차), 제품에 이어지지 않은 그물은 하나씩 */
export function piecesOf(products: readonly ProductNode[], meshes: readonly { id: string }[]): number {
  const left = new Set(meshes.map((m) => m.id));
  const walk = (l: readonly ProductNode[]): number => l.reduce((n, x) => n + (x.meshIds.filter((id) => left.delete(id)).length ? 1 : 0) + walk(x.children), 0);
  return walk(products) + left.size;
}

/** 부품 번호와 부품표의 알림(579차) */
function itemNotes([placed, unseen]: NonNullable<ProjectDone['items']>, { list, pieces, loose }: PartAsk, sheet: ProjectDone['sheet']): string[] {
  const drawn = list.reduce((n, x) => n + x.places.length, 0);
  return [
    ...(placed ? [`부품 번호 ${fmtCount(placed)}개를 놓고 이름·개수를 부품표에 적었습니다. 번호는 부품표 CSV와 같습니다.`] : []),
    ...(unseen ? [`어느 그림에도 보이지 않는 부품 ${fmtCount(unseen)}종은 부품표에만 적고 *를 붙였습니다. 그 부품을 지나는 단면을 도면에 넣으면 번호가 놓입니다.`] : []),
    ...(drawn !== pieces ? [`부품표의 개수는 그린 부품만 센 ${fmtCount(drawn)}개입니다. 부품표 CSV는 ${fmtCount(pieces)}개입니다.`] : []),
    ...(loose ? [`제품 구조에 이어지지 않은 형상 ${fmtCount(loose)}개는 부품표에 넣지 않았습니다.`] : []),
    ...(sheet?.later?.includes('parts') ? [`부품표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 ${fmtCount(sheet.pages)}쪽).`] : []),
    ...(sheet?.digit ? [`부품 종류가 많아 부품 번호의 글자 높이를 ${short(sheet.digit, 2)} mm로 줄였습니다. 더 큰 용지를 고르면 커집니다.`] : []),
  ];
}

/** 한 장에 넣은 단면도들의 알림(574차) */
function cutNotes({ on, off, loose, plain, open, gap, bent, shut, past, half, odd, ridge }: NonNullable<ProjectDone['cuts']>, units: keyof typeof MM): string[] {
  const names = (l: readonly string[]): string => l.map(cutTitle).join(', ');
  return [
    ...(on.length ? [`단면도 ${fmtCount(on.length)}개를 함께 넣었습니다: ${names(on)}.`] : []),
    ...(bent ? [`나란한 평면을 꺾어 이은 단면: ${names(bent)}.`] : []),
    ...(half ? [`가운데 선의 한쪽만 자른 반단면: ${names(half)}. 다른 쪽은 자르지 않은 겉모습입니다.`] : []),
    ...(odd ? [`가운데 선의 양쪽 모양이 같지 않아 반단면 대신 온단면으로 넣었습니다: ${names(odd)}.`] : []),
    ...(ridge ? [`가운데 선 위에 모서리가 있어 반단면 대신 온단면으로 넣었습니다: ${names(ridge)}.`] : []),
    ...(shut ? [`꺾는 자리의 양쪽에서 잘린 부품이 달라 거기에 윤곽선을 그었습니다: ${names(shut)}. 선이 없게 하려면 꺾는 자리를 옮기십시오.`] : []),
    ...(past ? [`꺾는 자리가 보이는 부품의 밖이라 거기서는 꺾지 않았습니다: ${names(past)}.`] : []),
    ...(off.length ? [`단면 ${fmtCount(off.length)}개는 보이는 부품을 지나지 않아 넣지 않았습니다: ${names(off)}.`] : []),
    ...(loose.length ? [`단면 ${fmtCount(loose.length)}개는 선으로 보이는 그림이 없어, 자르는 선 대신 평면의 방향과 위치를 단면도에 적었습니다: ${names(loose)}.`] : []),
    ...(open ? [`단면도의 윤곽 ${fmtCount(open)}개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.`] : []),
    ...(plain ? [`윤곽이 닫히지 않은 자리 ${fmtCount(plain)}곳에는 빗금을 긋지 않았습니다.`] : []),
    ...gapNote(gap, units),
  ];
}

let seq = 0;
/**
 * 투영도를 워커에서 만든다. done은 끝나면 저장할 파일과 알림 글, 멈췄으면 null. 셈하다 던지거나 워커가 멈추면 Error로, 워커 파일을 받지 못하면 Event로 거절한다.
 * surfaces: 면 표에 식이 없는 곡면을 받는 길, wait: 오래 걸릴 때 알림(닫는 함수를 돌려준다)
 */
export function runProjection(
  d: Pick<StepDoc, 'scene' | 'faces' | 'edges' | 'products'>,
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
          else if (m.type === 'project') end(() => resolve(projectNote(m.result, what.how, piecesOf(d.products, meshes), d.scene.units, aslant, what.parts)));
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
