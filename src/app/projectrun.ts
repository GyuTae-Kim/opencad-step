/**
 * 투영도 저장의 화면 쪽(562차 — 내보내기 조각): 보이는 부품과 보는 방향을 투영도 워커(project.worker.ts)에 넘기고, 받은 DXF · PDF(565차) 글에 알림 글을 붙여 돌려준다.
 * 오래 걸리면 알림에 나아간 만큼과 「멈추기」를 보인다. 멈추면 워커를 끝내고 파일을 만들지 않는다
 */
import type { CameraState } from 'opencad-viewer3d';
import { cameraBasis } from 'opencad-viewer3d/camera';
import type { FaceSurfacePayload } from '../facesurf';
import { flat, type PartAsk } from './bom';
import { cutTitle } from './cutlist';
import { type DisplaySettings, Fmt, screenLanguage } from './display';
import type { ProductNode, StepDoc } from './doc';
import { closeDialog, type DialogHandle, openDialog } from './dialog';
import { h, icon, toastOf } from './dom';
import { wayAsk } from './explode';
import { type FileNote, gapNote, MM, NO_UNIT, short, unitTail } from './facedxf';
import { fmtCount, fmtPercent } from './format';
import type { HoleAsk } from './holesheet';
import type { HoleNode } from './holetable';
import { PAPERS, scaleText } from './paper';
import { itemsOf, nameLines } from './partnames';
import type { ViewFrame } from './project';
import type { ProjectDone, ProjectHow, ProjectRequest, ProjectResponse } from './projectdxf';
import { seatCount, seatsOf } from './seats';
import { askOf, type HandStep, seatWords } from './stepedit';
import { spelled, stepWords } from './stepsay';
import type { Bough } from './unmake';

/** 무엇을 어떻게 그릴지: 중심선 · 전체 치수를 넣는지(notes), 구멍 표와 꼬리표를 넣는지(holes — 표시 설정. 속성 탭과 같은 소수 자리로, 단위는 파일의 것으로 적는다), 단면도면 그 평면, 그림들과 한 장에 넣을 단면들(cuts), PDF면 용지와 축척(sheet), 부품 번호와 부품표를 넣는지(parts — bom.ts partAsk, 579차), 분해 보기로 벌린 자리 그대로 그리면 그물마다 옮긴 거리(apart, 580차 — how는 view), 조립 차례를 한 단계씩 그리는지(steps, 584차 — how는 view이고 sheet · parts가 있다) */
export type ProjectWhat = Pick<ProjectRequest, 'how' | 'notes' | 'plane' | 'cuts' | 'inside' | 'sheet'> & { holes?: DisplaySettings; parts?: PartAsk; steps?: boolean; hand?: readonly HandStep[]; apart?: ReadonlyMap<string, readonly [number, number, number]> };

/** 이보다(ms) 오래 걸리면 알림을 띄운다 */
const SOON = 400;

/** 카메라 → 보는 틀. 축에 나란한 방향은 1e-16의 찌꺼기 없이 */
export function viewFrame(c: Pick<CameraState, 'yaw' | 'pitch' | 'roll'>): ViewFrame {
  const b = cameraBasis(c as CameraState);
  const [X, Y, n] = [b.right, b.up, b.back].map((v) => v.map((x) => (Math.abs(x) < 1e-9 ? 0 : 1 - Math.abs(x) < 1e-15 ? Math.sign(x) : x)));
  return { X, Y, n } as unknown as ViewFrame;
}

/** 그물 · 면 표 · 모서리 표에서 셈에 쓰는 칸만(같은 형상을 여러 자리에 놓았으면 표는 한 번) */
export function projectRequest(d: Pick<StepDoc, 'scene' | 'faces' | 'edges' | 'products'>, meshes: StepDoc['scene']['meshes'], cam: CameraState | null, what: ProjectWhat | ProjectHow): Omit<ProjectRequest, 'id' | 'type' | 'surfaces'> {
  const faces: ProjectRequest['faces'] = {};
  const edges: ProjectRequest['edges'] = {};
  const { units } = d.scene;
  const { holes, parts, apart, steps, hand, ...all }: ProjectWhat = typeof what === 'string' ? { how: what } : what;
  // 떨어뜨린 그림에서 잰 것은 조립한 치수가 아니다: 전체 치수 · 중심선 · 구멍 표(그림의 왼쪽 아래에서 잰 자리)와 단면은 넣지 않는다
  const { cuts: _, ...bare } = all;
  const rest = apart || steps ? { ...bare, notes: false } : all;
  const order = steps ? stepAsk(d.products, meshes) : null;
  let say = order && stepWords(screenLanguage());
  // 587차: 사람이 고친 차례와 적은 말
  const edit = order && hand ? askOf(hand, meshes.map((m) => m.id), seatWords(d)) : null;
  const said = edit?.steps.flatMap((s) => s.note ?? []) ?? [];
  const itemsIn = (): Partial<Pick<ProjectRequest, 'items'>> => (parts ? { items: itemsOf(parts, meshes, !!rest.sheet, order ? Object.keys(order.names) : [], say, said) } : {});
  let list = itemsIn();
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  if (say && !spelled(say, list.items?.inks)) {
    say = null;
    list = itemsIn();
  }
  return {
    ...rest,
    ...(holes && !apart && !steps ? { holes: holeAsk(d, meshes, holes) } : {}),
    ...(order ? { order: { ...order, ...(say ? { say } : {}), ...(edit ? { edit } : {}) } } : {}),
    ...(apart ? { apart: { by: meshes.map((m) => [...(apart.get(m.id) ?? [0, 0, 0])] as [number, number, number]), seats: seatIds(d.products, meshes) } } : {}),
    ...list,
    // 앞 · 위 · 오른쪽만 그리면 보는 방향이 없다(부품 도면 한 벌 — 590차)
    frame: cam ? viewFrame(cam) : { X: [1, 0, 0], Y: [0, 0, 1], n: [0, -1, 0] },
    units,
    mm: MM[units],
    parts: meshes.map(({ id, color, positions, indices, edges: lines, matrix, origin, closed }) => {
      const face = d.faces?.tableOf.get(id) ?? -1;
      const edge = d.edges?.tableOf.get(id) ?? -1;
      const f = d.faces?.tables[face];
      const e = d.edges?.tables[edge];
      if (f) faces[face] ??= { triStart: f.triStart, kinds: f.kinds, params: f.params, like: f.like };
      if (e) edges[edge] ??= { segStart: e.segStart, kinds: e.kinds, params: e.params, curveStart: e.curveStart, curves: e.curves };
      return { mesh: { id, color, positions, indices, edges: lines, matrix: moved(matrix, apart?.get(id)), origin, closed }, face, edge };
    }),
    faces,
    edges,
    names: { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] },
  };
}

/** 조립 차례를 셈할 나무(584차): 분해 보기의 「조립한 방향으로」와 같은 나무(explode.ts wayAsk)이고, 부품은 meshes의 번호로 적는다. 하위 조립의 이름은 표에 적을 꼴로 따로 */
function stepAsk(products: readonly ProductNode[], meshes: StepDoc['scene']['meshes']): NonNullable<ProjectRequest['order']> {
  const nth = meshes.flatMap((m, i) => (m.positions.length >= 9 ? [i] : []));
  const names: NonNullable<ProjectRequest['order']>['names'] = Object.create(null) as Record<string, never>;
  const { tree } = wayAsk(meshes, meshes, products, null, (n) => {
    const name = flat(n.name) || flat(n.productId);
    if (name) names[name] ??= nameLines(name);
    return name;
  });
  const back = (b: Bough): Bough => ('own' in b ? { own: b.own.map((i) => nth[i]!) } : { ...b, kids: b.kids.map(back) });
  return { tree: back(tree), names: { ...names } };
}

/** 옮긴 거리를 더한 배치(옮기지 않았으면 그대로) */
function moved(matrix: StepDoc['scene']['meshes'][number]['matrix'], d?: readonly number[]): typeof matrix {
  if (!d) return matrix;
  const m = [...(matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])] as unknown as NonNullable<typeof matrix>;
  for (const k of [0, 1, 2]) m[12 + k]! += d[k]!;
  return m;
}
/** 한 자리에 놓여 함께 움직이는 그물들(meshes의 차례) */
function seatIds(products: readonly ProductNode[], meshes: readonly { id: string }[]): number[][] {
  const seats = seatsOf(products);
  const out = new Map<ProductNode | string, number[]>();
  meshes.forEach(({ id }, i) => {
    const key = seats.get(id) ?? id;
    const had = out.get(key);
    if (had) had.push(i);
    else out.set(key, [i]);
  });
  return [...out.values()];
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

/** 조립 차례의 쪽이 많을 때 묻는 창. 저장을 누르지 않고 닫으면 그만둔다 */
function askMany({ steps, pages }: { steps: number; pages: number }, answer: (yes: boolean) => void): DialogHandle {
  let said = false;
  const say = (yes: boolean): void => {
    if (said) return;
    said = true;
    answer(yes);
  };
  const btn = h('button', { type: 'button', class: 'btn primary' }, icon('image', 16), h('span', {}, '저장'));
  btn.addEventListener('click', () => {
    say(true);
    closeDialog();
  });
  return openDialog('조립 차례 PDF로 저장', [h('p', { class: 'dlg-text' }, `조립 단계가 ${fmtCount(steps)}개라 PDF가 적어도 ${fmtCount(pages)}쪽입니다. 부품이 많으면 오래 걸릴 수 있습니다.`), h('p', { class: 'dlg-text' }, '쪽수를 줄이려면 창을 닫고 필요한 부품만 보이게 한 뒤 다시 저장하십시오.'), h('div', { class: 'dlg-actions' }, btn)], { onClose: () => say(false) });
}

/** 받은 결과 → 저장할 파일과 알림 글. aslant면 그림의 가로 · 세로가 축과 나란하지 않은 것(비스듬히 보았거나, 축을 따라 보되 화면을 돌린 것). asked는 넣은 부품표 */
export function projectNote({ text, size, lines, notes, circles, across, joins, holes, crowded, items, trails, cut, cuts, sheet, order, fair, bent }: ProjectDone, how: ProjectHow, parts: number, units: keyof typeof MM, aslant = false, asked?: PartAsk): FileNote {
  if (order) return orderNote(text, order, sheet, parts, units);
  if (!text) return { notes: [how === 'section' ? '단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.' : '이 방향에서 그릴 선이 없어 저장하지 않았습니다.'] };
  const unit = unitTail(units);
  // 맞춘 곡선이 있으면 크기는 그 차이보다 잔 자리를 보이지 않는다
  const step = 10 ** Math.min(7, Math.max(0, Math.floor(-Math.log10(Math.max(fair.sag, bent.sag)))));
  const [w, t] = size.map((v) => short(fair.n || bent.n ? Math.round(v * step) / step : v));
  const own = sheet && PAPERS.find((p) => p.key === sheet.paper)!;
  const paper = own && `${own.name}(${own.w} × ${own.h} mm)`;
  return {
    text,
    tail: `${trails ? '-exploded' : cut ? '-section-view' : how === 'view' ? '-view' : '-3views'}.${sheet ? 'pdf' : 'dxf'}`,
    ...(sheet ? { type: 'application/pdf' } : {}),
    notes: [
      sheet
        ? cut
          ? `단면도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scaleText(sheet.scale)} · 자른 부품 ${fmtCount(cut.parts)}개.`
          : trails
          ? `분해도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scaleText(sheet.scale)} · 부품 ${fmtCount(parts)}개.`
          : `투영도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scaleText(sheet.scale)} · 부품 ${fmtCount(parts)}개.`
        : cut
        ? `단면도를 DXF로 저장했습니다: 자른 부품 ${fmtCount(cut.parts)}개 · 자른 윤곽 ${fmtCount(cut.outer)}개 · 구멍 ${fmtCount(cut.holes)}개 · 뒤에 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 크기 ${w} × ${t}${unit}.`
        : trails
        ? `분해도를 DXF로 저장했습니다: 부품 ${fmtCount(parts)}개 · 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 크기 ${w} × ${t}${unit}.`
        : `투영도를 DXF로 저장했습니다: 부품 ${fmtCount(parts)}개 · 보이는 선 ${fmtCount(lines[0] + lines[1])}개 · 숨은 선 ${fmtCount(lines[2])}개 · 크기 ${w} × ${t}${unit}.`,
      ...(sheet?.asked ? [`고른 축척(${scaleText(sheet.asked)})으로는 용지에 다 들지 않아, 들어가는 축척(${scaleText(sheet.scale)})으로 저장했습니다.`] : []),
      ...(trails
        ? [
            '분해 보기로 벌린 자리 그대로 그렸습니다. 부품 사이의 거리가 조립한 치수가 아니므로 전체 치수·중심선·구멍 표·단면도는 넣지 않았고, 숨은 선도 뺐습니다.',
            ...(trails[0] ? [`벌린 부품을 제자리와 가는 일점쇄선 ${fmtCount(trails[0])}개로 이었습니다.`] : []),
            ...(trails[1] ? [`서로 붙어 읽히지 않는 일점쇄선 ${fmtCount(trails[1])}개는 넣지 않았습니다. 더 큰 용지나 축척을 고르면 더 들어가고, DXF에는 모두 담습니다.`] : []),
          ]
        : []),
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
      ...(items && asked ? itemNotes(items, asked, sheet, !!trails) : []),
      ...(fair.n ? [`곡선 ${fmtCount(fair.n)}개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다(곡선과의 차이 ${short(fair.sag, 2)}${unit} 이하).`] : []),
      ...(bent.n ? [`곡선 ${fmtCount(bent.n)}개는 식을 읽지 못했거나 스플라인으로 맞추지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 ${short(bent.sag, 2)}${unit}).`] : []),
      ...(cut?.open ? [`윤곽 ${fmtCount(cut.open)}개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.`] : []),
      ...(cut ? gapNote(cut.gap, units) : []),
      ...(sheet?.coded ? [CODED] : []),
      ...(units === 'unknown' ? [sheet ? NO_UNIT_SHEET : NO_UNIT] : []),
    ],
  };
}

/** 조립 차례의 알림(584차). 585차: 쪽마다 적은 것(하위 조립의 글자 · 다른 쪽에서 본 그림 · 표의 *)은 되풀이하지 않는다 — 휴대폰에서 알림이 화면의 위 반을 덮었다 */
function orderNote(text: string | null, { steps, hung, alone, hand }: NonNullable<ProjectDone['order']>, sheet: ProjectDone['sheet'], parts: number, units: keyof typeof MM): FileNote {
  if (!text || !sheet) return { notes: ['끼우는 차례를 정할 수 있는 부품이 없어 저장하지 않았습니다. 부품이 하나뿐이거나, 서로 닿지 않거나, 서로 물려 곧게 뺄 수 없습니다.'] };
  const lost = hung + alone;
  return {
    text,
    tail: '-assembly-steps.pdf',
    type: 'application/pdf',
    notes: [
      `조립 차례를 PDF로 저장했습니다: 용지 ${PAPERS.find((p) => p.key === sheet.paper)!.name} · 단계 ${fmtCount(steps)}개 · 모두 ${fmtCount(sheet.pages)}쪽 · 부품 ${fmtCount(parts)}개.`,
      hand ? '고친 조립 차례대로 그렸습니다. 끼우는 방향은 형상에서 셈했습니다.' : '파일에 조립 차례가 없어 형상에서 셈했습니다. 실제 작업 차례와 다를 수 있습니다.',
      ...(hand?.hits ? [`곧게 끼우는 길이 먼저 놓인 부품에 닿는 부품 ${fmtCount(hand.hits)}개는 그 쪽에 적었습니다.`] : []),
      ...(hand?.added ? [`고친 차례에 없던 부품 ${fmtCount(hand.added)}개는 앱이 단계를 골라 넣었습니다. 조립 차례 목록에서 확인하십시오.`] : []),
      ...(lost ? [`끼우는 차례를 알 수 없는 부품 ${fmtCount(lost)}개는 그 쪽에 적었습니다.`] : []),
      ...(sheet.asked ? [`고른 축척(${scaleText(sheet.asked)})으로는 용지에 다 들지 않아, 들어가는 축척(${scaleText(sheet.scale)})으로 저장했습니다.`] : []),
      ...(sheet.digit ? [digitNote(sheet.digit)] : []),
      ...(sheet.coded ? [CODED] : []),
      ...(units === 'unknown' ? [NO_UNIT_SHEET] : []),
    ],
  };
}
const digitNote = (h: number): string => `부품 종류가 많아 부품 번호의 글자 높이를 ${short(h, 2)} mm로 줄였습니다. 더 큰 용지를 고르면 커집니다.`;
const CODED = '파일 이름의 글자를 브라우저가 그리지 못해, 표제란에는 유니코드 번호로 적었습니다.';
const NO_UNIT_SHEET = '단위를 모르는 파일이라 파일의 1을 1 mm로 보고 축척을 맞췄습니다.';

/** 그린 부품의 수: 몸체가 여럿인 부품도 하나(상태 막대 · 부품표와 같게 — 579차) */
export const piecesOf = (products: readonly ProductNode[], meshes: readonly { id: string }[]): number => seatCount(products, meshes.map((m) => m.id));
/** 단면도의 「자른 부품」도 몸체가 아니라 부품으로 센다(580차) */
export const cutPieces = (r: ProjectDone, products: readonly ProductNode[], meshes: readonly { id: string }[]): ProjectDone => (r.cut ? { ...r, cut: { ...r.cut, parts: piecesOf(products, r.cut.on.map((i) => meshes[i]!)) } } : r);

/** 부품 번호와 부품표의 알림(579차) */
function itemNotes([placed, unseen]: NonNullable<ProjectDone['items']>, { list, pieces, loose }: PartAsk, sheet: ProjectDone['sheet'], apart: boolean): string[] {
  const drawn = list.reduce((n, x) => n + x.places.length, 0);
  return [
    ...(placed ? [`부품 번호 ${fmtCount(placed)}개를 놓고 이름·개수를 부품표에 적었습니다. 번호는 부품표 CSV와 같습니다.`] : []),
    ...(unseen && apart ? [`가려서 보이지 않는 부품 ${fmtCount(unseen)}종은 부품표에만 적고 *를 붙였습니다. 분해 정도나 보는 방향을 바꿔 보이게 하면 번호가 놓입니다.`] : []),
    ...(unseen && !apart ? [`어느 그림에도 보이지 않는 부품 ${fmtCount(unseen)}종은 부품표에만 적고 *를 붙였습니다. 그 부품을 지나는 단면을 도면에 넣으면 번호가 놓입니다.`] : []),
    ...(drawn !== pieces ? [`부품표의 개수는 그린 부품만 센 ${fmtCount(drawn)}개입니다. 부품표 CSV는 ${fmtCount(pieces)}개입니다.`] : []),
    ...(loose ? [`제품 구조에 이어지지 않은 형상 ${fmtCount(loose)}개는 부품표에 넣지 않았습니다.`] : []),
    ...(sheet?.later?.includes('parts') ? [`부품표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 ${fmtCount(sheet.pages)}쪽).`] : []),
    ...(sheet?.digit ? [digitNote(sheet.digit)] : []),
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
    let timer: ReturnType<typeof setTimeout>;
    const tell = (): void => {
      timer = setTimeout(() => {
        close = wait(what.steps ? '조립 차례를 찾아 단계마다 그리는 중입니다.' : '투영도의 보이는 선과 숨은 선을 가르는 중입니다.', stop);
        toastOf.get(close)?.children[1]?.append(' ', pct);
      }, SOON);
    };
    const hush = (): void => {
      clearTimeout(timer);
      close?.();
      close = undefined;
    };
    tell();
    let box: DialogHandle | null = null;
    const end = (go: () => void): void => {
      if (off) return;
      off = true;
      hush();
      box?.close();
      w?.terminate();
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
          if (m.type === 'many') {
            // 584차: 조립 단계가 많으면 그리기 전에 몇 쪽인지 말하고 묻는다
            hush();
            box = askMany(m, (yes) => {
              box = null;
              if (off) return;
              if (!yes) return stop();
              tell();
              w!.postMessage({ id, type: 'go' });
            });
          } else if (m.type === 'progress') pct.textContent = fmtPercent(m.done / m.total);
          else if (m.type === 'project') end(() => resolve(projectNote(cutPieces(m.result, d.products, meshes), what.how, piecesOf(d.products, meshes), d.scene.units, aslant, what.parts)));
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
