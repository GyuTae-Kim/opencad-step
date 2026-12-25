/**
 * 고른 평평한 면 → 윤곽 DXF와 알림 글(558차 — 순수, 내보내기 조각). 윤곽은 outline.ts, DXF 글은 dxf.ts.
 * 휜 면이 섞였거나 한 평면에 있지 않거나 경계가 온전한 고리로 이어지지 않으면 파일을 만들지 않고 까닭을 돌려준다
 */
import { numberLocale, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { outlineDxf } from './dxf';
import type { FacePick } from './faces';
import { fmtCount } from './format';
import { faceOutline, type OutlineFail } from './outline';

const FAIL: Record<OutlineFail | 'curved', string> = {
  curved: '윤곽은 평평한 면만 저장할 수 있습니다. 휜 면을 빼고 다시 고르십시오.',
  apart: '고른 면들이 한 평면에 있지 않아 저장하지 않았습니다. 같은 평면의 면만 고르십시오.',
  open: '이 면의 경계를 닫힌 윤곽으로 잇지 못해 저장하지 않았습니다.',
};
/** 1 mm가 장면 단위로 얼마인지 */
export const MM = { mm: 1, inch: 1 / 25.4, m: 1e-3, unknown: 1 } as const;

/** text가 있으면 저장할 글(tail은 파일 이름 꼬리, type은 DXF가 아닐 때의 MIME), 없으면 만들지 못한 까닭이 notes[0] */
export interface FileNote {
  text?: string;
  tail?: string;
  /** 589차: 문서 이름 + tail 대신 쓸 파일 이름 */
  name?: string;
  type?: string;
  notes: string[];
}
type Units = keyof typeof MM;
export const NO_UNIT = '단위를 모르는 파일이라 DXF에도 단위가 없습니다.';
export const unitTail = (units: Units): string => (units === 'inch' ? ' in' : units === 'unknown' ? '' : ` ${units}`);
/** 유효 숫자 digits자리 글(562차: 소수점은 화면 언어 꼴 — 전에는 독일어 화면에서도 점) */
export const short = (v: number, digits = 7): string => new Intl.NumberFormat(numberLocale(screenLanguage()), { maximumSignificantDigits: digits, useGrouping: false }).format(v);
export const gapNote = (gap: number, units: Units): string[] => (gap > MM[units] * 1e-3 ? [`이어지는 곡선의 끝이 파일 좌표의 반올림만큼(최대 ${short(gap, 2)}${unitTail(units)}) 벌어져 있습니다.`] : []);

export function faceDxf(d: Pick<StepDoc, 'scene' | 'edges'>, faces: readonly FacePick[]): FileNote {
  if (!faces.length || faces.some((f) => !f.normal)) return { notes: [FAIL.curved] };
  const units = d.scene.units;
  const byId = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const at = d.edges?.tableOf;
  const o = faceOutline(
    faces.map((f) => ({
      mesh: byId.get(f.meshId)!,
      triStart: f.triStart,
      triangles: f.triangles,
      normal: f.normal!,
      area: f.area,
      exact: f.exact,
      faceted: f.kind !== 'plane',
      table: d.edges?.tables[at?.get(f.meshId) ?? -1] ?? null,
    })),
    d.edges?.kinds ?? [],
    MM[units],
  );
  if (typeof o === 'string') return { notes: [FAIL[o]] };
  const unit = unitTail(units);
  const holes = o.loops.filter((l) => l.hole).length;
  return {
    text: outlineDxf(o, units),
    // 파일 이름 꼬리: 면 하나면 그 STEP 번호
    tail: faces.length > 1 ? '-faces.dxf' : `-face${faces[0]!.stepId}.dxf`,
    notes: [
      `윤곽을 DXF로 저장했습니다: 바깥 윤곽 ${fmtCount(o.loops.length - holes)}개 · 구멍 ${fmtCount(holes)}개 · 크기 ${short(o.size[0])} × ${short(o.size[1])}${unit}.`,
      ...(o.rough ? [`곡선 ${fmtCount(o.rough)}개는 파일의 식을 읽지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 ${short(o.sag, 2)}${unit}).`] : []),
      ...gapNote(o.gap, units),
      ...(units === 'unknown' ? [NO_UNIT] : []),
    ],
  };
}
