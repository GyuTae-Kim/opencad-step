/**
 * 작은 DXF R12(AC1009) ASCII 쓰기: 도면(drawing.ts)의 선·원·호·글을 LINE·CIRCLE·ARC·TEXT로. AutoCAD·LibreCAD·OpenCAD DWG에서 열린다.
 * 표: 선 종류(CONTINUOUS·CENTER·HIDDEN — 무늬 길이는 도면 글 높이에 맞춤), 레이어(0·OUTLINE·HIDDEN·CENTER·THIN·DIM), 글꼴(STANDARD).
 * 지름 기호 Ø는 R12 글 제어 부호 %%c로 쓴다. 단위는 mm(R12 머리에는 단위 칸이 없어 수를 mm로 쓴다).
 */
import type { Drawing, Entity, Layer } from './drawing';

/** 레이어 → 색 번호(ACI)·선 종류 */
export const DXF_LAYERS: Readonly<Record<Layer, { color: number; ltype: 'CONTINUOUS' | 'CENTER' | 'HIDDEN' }>> = {
  OUTLINE: { color: 7, ltype: 'CONTINUOUS' },
  HIDDEN: { color: 2, ltype: 'HIDDEN' },
  CENTER: { color: 1, ltype: 'CENTER' },
  THIN: { color: 3, ltype: 'CONTINUOUS' },
  DIM: { color: 4, ltype: 'CONTINUOUS' },
};

/** 수 글(소수 여섯째 자리까지, 끝 0 뺌 — 늘 소수점 하나) */
function f(x: number): string {
  const s = (Math.round(x * 1e6) / 1e6).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? `${s}0` : s === '-0.0' ? '0.0' : s;
}

/** 그룹 코드·값 쌍(줄마다 하나) */
const pairs = (...kv: (string | number)[]): string[] => kv.map(String);

function entity(e: Entity): string[] {
  const head = ['0', e.type === 'label' ? 'TEXT' : e.type.toUpperCase(), '8', e.layer];
  switch (e.type) {
    case 'line':
      return [...head, ...pairs(10, f(e.a[0]), 20, f(e.a[1]), 30, '0.0', 11, f(e.b[0]), 21, f(e.b[1]), 31, '0.0')];
    case 'circle':
      return [...head, ...pairs(10, f(e.c[0]), 20, f(e.c[1]), 30, '0.0', 40, f(e.r))];
    case 'arc':
      return [...head, ...pairs(10, f(e.c[0]), 20, f(e.c[1]), 30, '0.0', 40, f(e.r), 50, f(e.start), 51, f(e.end))];
    case 'label':
      // 가운데 맞춤(72 = 1 가운데, 73 = 2 가운데): 맞춤 점 11·21이 글 가운데
      return [...head, ...pairs(10, f(e.at[0]), 20, f(e.at[1]), 30, '0.0', 40, f(e.h), 1, e.text.replace(/Ø/g, '%%c'), 50, f(e.angle), 72, 1, 73, 2, 11, f(e.at[0]), 21, f(e.at[1]), 31, '0.0')];
  }
}

/** 표 하나 */
function table(name: string, rows: string[][]): string[] {
  return ['0', 'TABLE', '2', name, ...pairs(70, rows.length), ...rows.flat(), '0', 'ENDTAB'];
}

/** 도면 → DXF 글(줄 끝 \r\n — 오래된 읽개도 받는다) */
export function drawingToDxf(d: Drawing): string {
  // 선 무늬: 도면 글 높이에 맞춘 길이(작은 부품도 끊긴 선으로 보이게)
  const u = d.textHeight;
  const ltypes: string[][] = [
    ['0', 'LTYPE', '2', 'CONTINUOUS', ...pairs(70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0')],
    ['0', 'LTYPE', '2', 'CENTER', ...pairs(70, 0, 3, 'Center ____ _ ____ _', 72, 65, 73, 4, 40, f(u * 9), 49, f(u * 6), 49, f(-u), 49, f(u), 49, f(-u))],
    ['0', 'LTYPE', '2', 'HIDDEN', ...pairs(70, 0, 3, 'Hidden __ __ __', 72, 65, 73, 2, 40, f(u * 1.8), 49, f(u * 1.2), 49, f(-u * 0.6))],
  ];
  const layers: string[][] = [
    ['0', 'LAYER', '2', '0', ...pairs(70, 0, 62, 7, 6, 'CONTINUOUS')],
    ...(Object.keys(DXF_LAYERS) as Layer[]).map((name) => ['0', 'LAYER', '2', name, ...pairs(70, 0, 62, DXF_LAYERS[name].color, 6, DXF_LAYERS[name].ltype)]),
  ];
  const styles: string[][] = [['0', 'STYLE', '2', 'STANDARD', ...pairs(70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, f(u), 3, 'txt', 4, '')]];
  const lines = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', ...pairs(1, 'AC1009'),
    '9', '$INSBASE', ...pairs(10, '0.0', 20, '0.0', 30, '0.0'),
    '9', '$EXTMIN', ...pairs(10, f(d.min[0]), 20, f(d.min[1]), 30, '0.0'),
    '9', '$EXTMAX', ...pairs(10, f(d.max[0]), 20, f(d.max[1]), 30, '0.0'),
    '9', '$LIMMIN', ...pairs(10, f(d.min[0]), 20, f(d.min[1])),
    '9', '$LIMMAX', ...pairs(10, f(d.max[0]), 20, f(d.max[1])),
    '9', '$LTSCALE', ...pairs(40, '1.0'),
    '9', '$TEXTSIZE', ...pairs(40, f(u)),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    ...table('LTYPE', ltypes),
    ...table('LAYER', layers),
    ...table('STYLE', styles),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...d.entities.flatMap(entity),
    '0', 'ENDSEC',
    '0', 'EOF',
  ];
  return lines.join('\r\n') + '\r\n';
}
