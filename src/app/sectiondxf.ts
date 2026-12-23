/**
 * 켜 둔 단면 → 자른 자리의 윤곽 DXF와 알림 글(559차 — 순수, 내보내기 조각). 윤곽은 sectioncut.ts, DXF 글은 면 윤곽과 같은 dxf.ts.
 * 보이는 부품만 담고, 평면이 지나는 보이는 부품이 없으면 파일을 만들지 않고 까닭을 돌려준다
 */
import type { StepDoc } from './doc';
import { dxfReal, outlineDxf } from './dxf';
import { type FileNote, gapNote, MM, NO_UNIT, short, unitTail } from './facedxf';
import type { FaceSurfaceLookup } from './facesnap';
import { fmtCount } from './format';
import { type CutPart, sectionOutline } from './sectioncut';

/** 그물 하나 → 자를 부품(면 · 모서리의 식까지) */
export function cutPart(d: Pick<StepDoc, 'edges' | 'faces'>, mesh: StepDoc['scene']['meshes'][number], surf: FaceSurfaceLookup | null): CutPart {
  const t = d.faces?.tableOf.get(mesh.id);
  return {
    mesh,
    faces: t === undefined ? null : d.faces!.tables[t]!,
    edges: d.edges?.tables[d.edges.tableOf.get(mesh.id) ?? -1] ?? null,
    ...(surf && t !== undefined ? { surf: (f: number) => surf(t, f) } : {}),
  };
}

export function sectionDxf(
  d: Pick<StepDoc, 'scene' | 'edges' | 'faces'>,
  plane: { normal: readonly number[]; offset: number },
  shown: (id: string) => boolean,
  surf: FaceSurfaceLookup | null,
): FileNote {
  const { units, meshes } = d.scene;
  const mm = MM[units];
  const names = { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] };
  const cut = (on: boolean) => sectionOutline(meshes.filter((m) => shown(m.id) === on).map((m) => cutPart(d, m, surf)), plane, names, mm);
  const o = cut(true);
  if (!o) return { notes: [cut(false) ? '단면이 지나는 부품이 모두 숨겨져 있어 저장하지 않았습니다. 부품을 보이게 하고 다시 저장하십시오.' : '단면이 지나는 부품이 없어 저장하지 않았습니다. 단면 위치를 부품 안으로 옮기십시오.'] };
  const unit = unitTail(units);
  const holes = o.loops.filter((l) => l.hole).length;
  return {
    text: outlineDxf(o, units, o.rough ? `OpenCAD STEP section: ${o.rough} curve(s) written as polylines, max deviation ${dxfReal(o.sag, 6)}${unit}` : undefined),
    tail: '-section.dxf',
    notes: [
      `단면 윤곽을 DXF로 저장했습니다: 부품 ${fmtCount(o.parts)}개 · 바깥 윤곽 ${fmtCount(o.loops.length - holes)}개 · 구멍 ${fmtCount(holes)}개 · 크기 ${short(o.size[0])} × ${short(o.size[1])}${unit}`,
      ...(o.rough ? [`곡선 ${fmtCount(o.rough)}개는 원이나 타원이 아니어서 꺾은선으로 적었습니다(곡선과의 차이 ${short(o.sag, 2)}${unit} 이하).`] : []),
      ...(o.open ? [`윤곽 ${fmtCount(o.open)}개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.`] : []),
      ...gapNote(o.gap, units),
      ...(units === 'unknown' ? [NO_UNIT] : []),
    ],
  };
}
