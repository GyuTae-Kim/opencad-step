/**
 * 윤곽(outline.ts) → DXF 글(558차 — 순수, 내보내기 조각). AutoCAD 2000 판(AC1015)의 아스키 DXF로, 직선만의 고리는 닫힌 LWPOLYLINE, 원은 CIRCLE, 호는 ARC, 타원은 ELLIPSE,
 * B-스플라인은 SPLINE, 그 밖의 직선은 LINE이다. 바깥 윤곽은 OUTLINE, 구멍은 HOLES 도면층에 두고 단위는 $INSUNITS로 적는다. 투영도(562차)는 도면층과 선종류를 따로 받는다
 * 뼈대(CLASSES · TABLES · BLOCKS · OBJECTS의 칸과 차례)는 같은 저작자의 OpenCAD IFC 뷰어 층 평면 DXF(src/app/dxf.ts — DXF Reference R2000과 OpenCAD DWG 앱 새 도면의 꼴)를
 * 옮겼다. 배치 둘 · 출력 모양 사전까지 두는 것은 그것들이 빠진 R2000 파일을 받지 않는 읽개가 있어서다
 */
import { type Dim, STYLE } from './dims';
import type { Hatch } from './hatch';
import { type Loop, type P2, type Seg, segEnd } from './outline';

export type DxfUnits = 'mm' | 'inch' | 'm' | 'unknown';
/** 장면 단위 → $INSUNITS(0 = 단위 없음) */
const INSUNITS: Record<DxfUnits, number> = { mm: 4, inch: 1, m: 6, unknown: 0 };
export const OUTLINE_LAYER = 'OUTLINE';
export const HOLE_LAYER = 'HOLES';
const LAYERS = [
  ['0', 7],
  [HOLE_LAYER, 1],
  [OUTLINE_LAYER, 7],
] as const;
/** 562차: 투영도처럼 도면층을 따로 정하는 그림의 층(dashed면 그 선종류 — true는 HIDDEN, weight는 1/100 mm 선 굵기) */
export interface DrawLayer {
  name: string;
  color: number;
  dashed?: true | 'CENTER';
  weight: number;
}
/** 563차: 전체 치수(dims.ts)와, 용지 1 mm(인치 도면은 1 in)가 도면 단위로 얼마인지(DIMSCALE), 소수 자릿수 */
export interface DrawDims {
  list: readonly Dim[];
  scale: number;
  dec: number;
}
/** 564차: 도면층 layer에 적을 글(TEXT) — 왼쪽 아래, mid면 글자 가운데를 at에 */
export interface DrawWords {
  layer: string;
  list: readonly { at: P2; h: number; text: string; mid?: true }[];
}
/** 574차: 한 장에 넣은 단면도의 빗금(도면층 hatch)과, 자르는 선의 층 layer에 적을 채운 화살촉과 이름 */
export interface DrawCuts {
  hatch: string;
  hatches: readonly Pick<Hatch, 'rings' | 'angle' | 'step' | 'base'>[];
  layer: string;
  tips: readonly (readonly [P2, P2, P2])[];
  names: DrawWords['list'];
}
/** 579차: 부품 번호와 부품표의 글, 지시선 끝의 채운 점. face인 글(기본 글꼴에 없는 글자가 든 부품 이름)은 글꼴 파일 font로 적는다 */
export interface DrawTags {
  layer: string;
  list: readonly { at: P2; h: number; text: string; mid?: true; face?: true }[];
  pins: readonly { c: P2; r: number }[];
  font?: string;
}
/** 그런 글의 글자 스타일 */
const NAME_STYLE = 'PART_NAMES';
/** 글 → TEXT의 글: 파일의 코드 페이지에 없는 글자와 CAD가 따로 읽는 글자(역빗금 · ^)는 유니코드 번호로, 잇단 %는 하나씩 */
const coded = (s: string): string => Array.from({ length: s.length }, (_, i) => (/[ -[\]_-~]/.test(s[i]!) ? s[i]! : `\\U+${s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`)).join('').replaceAll('%%', '%%%%%%');
const CLASSES = [
  ['ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'],
  ['ACDBPLACEHOLDER', 'AcDbPlaceHolder'],
  ['LAYOUT', 'AcDbLayout'],
] as const;
const TURN = 2 * Math.PI;
/** 전체 치수의 도면층과 치수 스타일 */
export const DIM_LAYER = 'DIMENSIONS';
const DIM_STYLE = 'OPENCAD';

/** 602차: 공간에 놓인 길의 토막 — 곧은 선(a → b)이나, c 둘레로 법선 n에 대해 반시계로 도는 호(a → b) */
export interface SpaceLeg {
  layer: string;
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  arc?: { c: readonly [number, number, number]; r: number; n: readonly [number, number, number] };
}

/** 실수 글: 지수 꼴 없이 소수 dec자리까지, 끝 0은 지우되 한 자리는 둔다 */
export function dxfReal(v: number, dec = 9): string {
  const s = (Math.abs(v) < 0.5 * 10 ** -dec ? 0 : v).toFixed(dec);
  return s.replace(/0+$/, '').replace(/\.$/, '.0');
}

/** remark는 파일 맨 앞 주석 줄(999 — 아스키로, 맞춰 적은 곡선의 오차). layers를 주면 고리마다 layer에 토막 그대로 적는다(562차 — whole이면 직선만의 고리는 한 도형으로). dims는 전체 치수(563차), words는 구멍 표의 글(564차), cuts는 단면도의 빗금과 자르는 선(574차 — bold인 토막은 그 층의 선종류 대신 그 굵기의 이어진 선), tags는 부품 번호와 부품표(579차), rev는 구름의 번호와 달라진 것의 표(595차) */
export function outlineDxf(o: { loops: readonly (Pick<Loop, 'segs' | 'hole'> & { open?: true; layer?: string; whole?: true; bold?: number })[]; size: P2; space?: readonly SpaceLeg[] }, units: DxfUnits, remark?: string, layers?: readonly DrawLayer[], dims?: DrawDims, words?: DrawWords, cuts?: DrawCuts, tags?: DrawTags, rev?: DrawWords): string {
  const body: string[] = [];
  const put = (code: number, value: string | number): void => {
    body.push(String(code).padStart(3), String(value));
  };
  const real = (code: number, v: number, dec?: number): void => put(code, dxfReal(v, dec));
  const xyz = (code: number, p: readonly number[]): void => [p[0]!, p[1]!, p[2] ?? 0].forEach((v, k) => real(code + k * 10, v));
  let next = 1;
  const handle = (): string => (next++).toString(16).toUpperCase();
  const section = (name: string, fill: () => void): void => {
    put(0, 'SECTION');
    put(2, name);
    fill();
    put(0, 'ENDSEC');
  };
  /** 표 하나(항목마다 record를 부른다) */
  const table = (name: string, count: number, fill: (h: string) => void = () => undefined): void => {
    const h = handle();
    put(0, 'TABLE');
    put(2, name);
    put(5, h);
    put(330, 0);
    put(100, 'AcDbSymbolTable');
    put(70, count);
    fill(h);
    put(0, 'ENDTAB');
  };
  const record = (type: string, owner: string, marker: string, name: string): string => {
    const h = handle();
    put(0, type);
    put(type === 'DIMSTYLE' ? 105 : 5, h);
    put(330, owner);
    put(100, 'AcDbSymbolTableRecord');
    put(100, marker);
    put(2, name);
    // R2000의 BLOCK_RECORD에는 70이 없다(이어지는 340이 그 공간의 배치)
    if (type !== 'BLOCK_RECORD') put(70, 0);
    return h;
  };
  const owned = (owner: string): void => {
    put(102, '{ACAD_REACTORS');
    put(330, owner);
    put(102, '}');
    put(330, owner);
  };
  const [root, group, layoutDict, modelLayout, paperLayout, mlineDict, mlineStandard, plotSettings, plotStyles, plotNormal] = Array.from({ length: 10 }, handle) as string[] as [string, string, string, string, string, string, string, string, string, string];
  const [w, tall] = o.size;
  const metric = units !== 'inch';
  /** 선종류 HIDDEN의 [선, 틈] 길이(CAD 기본 선종류 파일의 값 — 미터 6.35 · 3.175, 인치 0.25 · 0.125) */
  const dash = metric ? [6.35, 3.175] : [0.25, 0.125];
  let vport = '';
  let model = '';
  let paper = '';
  let style = '';
  /** 치수마다 그림 블록의 표 항목 */
  const pictures: string[] = [];
  const list = dims?.list ?? [];
  /** 용지 mm → 용지 단위(인치 도면은 1/25 — 글자 높이 0.1 in) */
  const onPaper = (v: number): number => (metric ? v : v / 25);

  section('CLASSES', () => {
    for (const [name, cpp] of CLASSES) {
      put(0, 'CLASS');
      put(1, name);
      put(2, cpp);
      put(3, 'ObjectDBX Classes');
      for (const code of [90, 280, 281]) put(code, 0);
    }
  });
  section('TABLES', () => {
    table('VPORT', 1, (t) => {
      vport = record('VPORT', t, 'AcDbViewportTableRecord', '*ACTIVE');
      const aspect = 1.5;
      for (const [code, v] of [[10, 0], [20, 0], [11, 1], [21, 1], [12, w / 2], [22, tall / 2], [40, Math.max(tall, w / aspect) * 1.1 || 1], [41, aspect]] as const) real(code, v);
    });
    const centered = layers?.some((x) => x.dashed === 'CENTER');
    table('LTYPE', centered ? 5 : layers ? 4 : 3, (t) => {
      for (const [name, text] of [['ByBlock', ''], ['ByLayer', ''], ['Continuous', 'Solid line']] as const) {
        record('LTYPE', t, 'AcDbLinetypeTableRecord', name);
        put(3, text);
        put(72, 65);
        put(73, 0);
        put(40, '0.0');
      }
      if (!layers) return;
      const pattern = (name: string, text: string, runs: readonly number[]): void => {
        record('LTYPE', t, 'AcDbLinetypeTableRecord', name);
        put(3, text);
        put(72, 65);
        put(73, runs.length);
        real(40, runs.reduce((n, v) => n + Math.abs(v), 0));
        for (const v of runs) {
          real(49, v);
          put(74, 0);
        }
      };
      pattern('HIDDEN', 'Hidden __ __ __ __', [dash[0]!, -dash[1]!]);
      // 긴 선 · 틈 · 짧은 선 · 틈(CAD 기본 선종류 파일의 CENTER: 31.75 · 6.35 · 6.35 · 6.35, 인치 1.25 · 0.25 · 0.25 · 0.25)
      if (centered) pattern('CENTER', 'Center ____ _ ____ _ ____', [5, -1, 1, -1].map((v) => v * dash[0]!));
    });
    const all: readonly { name: string; color: number; dashed?: DrawLayer['dashed']; weight?: number }[] = layers ? [{ name: '0', color: 7 }, ...layers] : LAYERS.map(([name, color]) => ({ name, color }));
    table('LAYER', all.length, (t) => {
      for (const x of all) {
        record('LAYER', t, 'AcDbLayerTableRecord', x.name);
        put(62, x.color);
        put(6, x.dashed === true ? 'HIDDEN' : x.dashed ?? 'Continuous');
        put(370, x.weight ?? -3);
        put(390, plotNormal);
      }
    });
    const named = tags?.font && tags.list.some((x) => x.face) ? tags.font : '';
    table('STYLE', named ? 2 : 1, (t) => {
      for (const [name, font] of [['Standard', 'txt'], ...(named ? [[NAME_STYLE, named]] : [])] as const) {
        const h = record('STYLE', t, 'AcDbTextStyleTableRecord', name!);
        style ||= h;
        put(40, '0.0');
        put(41, '1.0');
        put(50, '0.0');
        put(71, 0);
        put(42, '2.5');
        put(3, font!);
      }
    });
    table('VIEW', 0);
    table('UCS', 0);
    table('APPID', 1, (t) => {
      record('APPID', t, 'AcDbRegAppTableRecord', 'ACAD');
    });
    table('DIMSTYLE', list.length ? 2 : 1, (t) => {
      record('DIMSTYLE', t, 'AcDbDimStyleTableRecord', 'Standard');
      if (!list.length) return;
      record('DIMSTYLE', t, 'AcDbDimStyleTableRecord', DIM_STYLE);
      // 배율 · 화살촉 · 보조선 틈 · 기준선 간격 · 보조선 나옴 · 글자 높이 · 글자 틈
      for (const [code, v] of [[40, dims!.scale], ...([[41, STYLE.arrow], [42, STYLE.exo], [43, 3.75], [44, STYLE.exe]] as const).map(([c, v]) => [c, onPaper(v)])] as const) real(code!, v!);
      // 글자는 치수선과 나란히(73 · 74) 그 위에(77), 끝 0 지움(78)
      for (const [code, v] of [[73, 0], [74, 0], [77, 1], [78, 8]] as const) put(code, v);
      for (const [code, v] of [[140, STYLE.text], [147, STYLE.gap]] as const) real(code, onPaper(v));
      // 화살촉이 밖이어도 보조선 사이에 치수선(172), 소수 자릿수(271), 십진(277), 소수점(278), 글자와 화살촉의 맞춤(289)
      for (const [code, v] of [[172, 1], [271, dims!.dec], [277, 2], [278, 46], [289, 3]] as const) put(code, v);
      put(340, style);
    });
    table('BLOCK_RECORD', 2 + list.length, (t) => {
      model = record('BLOCK_RECORD', t, 'AcDbBlockTableRecord', '*Model_Space');
      put(340, modelLayout);
      paper = record('BLOCK_RECORD', t, 'AcDbBlockTableRecord', '*Paper_Space');
      put(340, paperLayout);
      list.forEach((_, i) => {
        pictures.push(record('BLOCK_RECORD', t, 'AcDbBlockTableRecord', `*D${i + 1}`));
        put(340, 0);
      });
    });
  });
  section('BLOCKS', () => {
    for (const [name, owner] of [['*Model_Space', model], ['*Paper_Space', paper]] as const) {
      const head = (type: string, marker: string): void => {
        put(0, type);
        put(5, handle());
        put(330, owner);
        put(100, 'AcDbEntity');
        if (owner === paper) put(67, 1);
        put(8, '0');
        put(100, marker);
      };
      head('BLOCK', 'AcDbBlockBegin');
      put(2, name);
      put(70, 0);
      xyz(10, [0, 0]);
      put(3, name);
      put(1, '');
      head('ENDBLK', 'AcDbBlockEnd');
    }
    list.forEach((d, i) => picture(d, `*D${i + 1}`, pictures[i]!));
  });
  /** 치수의 그림 블록: 보조선 · 치수선 · 채운 화살촉 · 글자(색 · 선 굵기는 치수의 것을 따른다) */
  function picture(d: Dim, name: string, owner: string): void {
    const item = (type: string, marker: string, own = true): void => {
      put(0, type);
      put(5, handle());
      put(330, owner);
      put(100, 'AcDbEntity');
      put(8, '0');
      if (own) {
        put(62, 0);
        put(370, -2);
      }
      put(100, marker);
    };
    item('BLOCK', 'AcDbBlockBegin', false);
    put(2, name);
    // 1 = 이름 없는 블록(치수가 만든 것)
    put(70, 1);
    xyz(10, [0, 0]);
    put(3, name);
    put(1, '');
    for (const [a, b] of d.lines) {
      item('LINE', 'AcDbLine');
      xyz(10, a);
      xyz(11, b);
    }
    for (const [a, b, c] of d.tips) {
      item('SOLID', 'AcDbTrace');
      for (const [k, p] of [b, c, a, a].entries()) xyz(10 + k, p);
    }
    item('MTEXT', 'AcDbMText');
    xyz(10, d.mid);
    real(40, onPaper(STYLE.text) * dims!.scale);
    real(41, 0);
    put(71, 5);
    put(72, 1);
    // 지름 기호는 AutoCAD가 치수의 그림에 적는 꼴로
    put(1, d.text.replaceAll('Ø', '\\U+2205'));
    put(7, 'Standard');
    if (d.upright) xyz(11, [0, 1]);
    else if ((d.turn ?? d.tilt) !== undefined) xyz(11, [Math.cos((d.turn ?? d.tilt)!), Math.sin((d.turn ?? d.tilt)!)]);
    item('ENDBLK', 'AcDbBlockEnd', false);
  }

  section('ENTITIES', () => {
    const onto = (layer: string, bold?: number) => (type: string, marker: string): void => {
      put(0, type);
      put(5, handle());
      put(330, model);
      put(100, 'AcDbEntity');
      put(8, layer);
      if (bold) {
        put(6, 'Continuous');
        put(370, bold);
      }
      put(100, marker);
    };
    // 빗금은 맨 아래에: 윤곽과 글이 그 위에 그려진다
    for (const x of cuts?.hatches ?? []) hatching(x, onto(cuts!.hatch));
    for (const loop of o.loops) {
      const entity = onto(loop.layer ?? (loop.hole ? HOLE_LAYER : OUTLINE_LAYER), loop.bold);
      const poly = (pts: readonly P2[], closed: boolean): void => {
        entity('LWPOLYLINE', 'AcDbPolyline');
        put(90, pts.length);
        put(70, closed ? 1 : 0);
        for (const [x, y] of pts) {
          real(10, x);
          real(20, y);
        }
      };
      // 직선 · 꺾은선만의 고리는 닫힌 한 도형으로(끝점은 다음 토막의 시작점). 끝까지 이어지지 않은 윤곽(559차 단면)은 열린 채
      if ((!loop.layer || loop.whole) && loop.segs.every((s) => s.kind === 'line' || s.kind === 'poly')) {
        poly(loop.segs.flatMap((s) => (s.kind === 'line' ? [s.a] : s.kind === 'poly' ? s.pts.slice(0, -1) : [])).concat(loop.open ? [segEnd(loop.segs[loop.segs.length - 1]!)] : []), !loop.open);
        continue;
      }
      for (const s of loop.segs) draw(s, entity, poly);
    }
    for (const x of o.space ?? []) spaced(x, onto(x.layer));
    for (const [a, b, c] of cuts?.tips ?? []) {
      onto(cuts!.layer)('SOLID', 'AcDbTrace');
      for (const [k, p] of [b, c, a, a].entries()) xyz(10 + k, p);
    }
    // 지시선 끝의 점: 굵기가 반지름인 반원 둘(AutoCAD의 DONUT)
    for (const { c, r } of tags?.pins ?? []) {
      onto(tags!.layer)('LWPOLYLINE', 'AcDbPolyline');
      put(90, 2);
      put(70, 1);
      real(43, r);
      for (const x of [c[0] - r / 2, c[0] + r / 2]) {
        real(10, x);
        real(20, c[1]);
        real(42, 1);
      }
    }
    const said: { at: P2; h: number; text: string; mid?: true; layer: string; look?: string }[] = [...(cuts?.names ?? []).map((x) => ({ ...x, layer: cuts!.layer })), ...(words?.list ?? []).map((x) => ({ ...x, layer: words!.layer })), ...(rev?.list ?? []).map((x) => ({ ...x, layer: rev!.layer })), ...(tags?.list ?? []).map((x) => ({ ...x, text: coded(x.text), layer: tags!.layer, ...(x.face && tags!.font ? { look: NAME_STYLE } : {}) }))];
    for (const { at, h, text, mid, layer, look = 'Standard' } of said) {
      onto(layer)('TEXT', 'AcDbText');
      // 가운데로 맞춘 글은 둘째 점이 그 자리이고 첫 점은 읽는 쪽이 다시 셈한다
      xyz(10, mid ? [at[0] - (text.length * h) / 2, at[1] - h / 2] : at);
      real(40, h);
      put(1, text);
      put(7, look);
      if (mid) {
        put(72, 1);
        xyz(11, at);
      }
      put(100, 'AcDbText');
      if (mid) put(73, 2);
    }
    list.forEach((d, i) => {
      put(0, 'DIMENSION');
      put(5, handle());
      put(330, model);
      put(100, 'AcDbEntity');
      put(8, DIM_LAYER);
      put(100, 'AcDbDimension');
      put(2, `*D${i + 1}`);
      xyz(10, d.at);
      xyz(11, d.mid);
      // 0 회전 · 가로 · 세로 치수, 3 지름 치수(+ 128 글자를 따로 놓음 — 576차) + 32 이 블록은 이 치수만 쓴다
      const round = d.turn !== undefined;
      put(70, round ? 163 : 32);
      put(71, 5);
      // 상세 그림의 길이는 배율만큼 크게 그린 것이다: 잰 값에 곱할 배율을 이 치수에만 달리 준다(아래 DSTYLE 144)
      if (!d.zoom) real(42, d.value);
      const sign = d.tilt !== undefined && d.text.startsWith('Ø') ? '%%c' : '';
      if (sign || d.was) put(1, `${sign}<>${(d.was ?? '').replace('Ø', '%%c')}`);
      put(3, DIM_STYLE);
      if (round) {
        // 10은 글에서 먼 쪽, 15는 가까운 쪽의 원 위 점. 40은 원 밖으로 늘인 길이
        put(100, 'AcDbDiametricDimension');
        xyz(15, d.b);
        real(40, Math.max(0, Math.hypot(d.mid[0] - (d.a[0] + d.b[0]) / 2, d.mid[1] - (d.a[1] + d.b[1]) / 2) - d.value / 2));
        return;
      }
      put(100, 'AcDbAlignedDimension');
      xyz(13, d.a);
      xyz(14, d.b);
      real(50, d.tilt === undefined ? (d.upright ? 90 : 0) : (d.tilt * 180) / Math.PI);
      put(100, 'AcDbRotatedDimension');
      if (d.zoom) {
        put(1001, 'ACAD');
        put(1000, 'DSTYLE');
        put(1002, '{');
        put(1070, 144);
        real(1040, 1 / d.zoom);
        put(1002, '}');
      }
    });
  });
  /** 공간의 토막. 호의 중심과 각은 법선에서 정해지는 좌표(DXF의 임의 축 규칙: 법선이 Z에 가까우면 Y축, 아니면 Z축과의 외적이 X)로 적는다 */
  function spaced({ a, b, arc }: SpaceLeg, entity: (type: string, marker: string) => void): void {
    if (!arc) {
      entity('LINE', 'AcDbLine');
      xyz(10, a);
      xyz(11, b);
      return;
    }
    const { c, r, n } = arc;
    const cross = (p: readonly number[], q: readonly number[]): number[] => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
    const raw = cross(Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64 ? [0, 1, 0] : [0, 0, 1], n);
    const x = raw.map((v) => v / Math.hypot(...(raw as [number, number, number])));
    const y = cross(n, x);
    const on = (p: readonly number[], q: readonly number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
    const at = (p: readonly number[]): number => ((Math.atan2(on(p, y) - on(c, y), on(p, x) - on(c, x)) * 180) / Math.PI + 360) % 360;
    entity('ARC', 'AcDbCircle');
    xyz(10, [on(c, x), on(c, y), on(c, n)]);
    real(40, r);
    n.forEach((v, k) => real(210 + k * 10, v, 15));
    put(100, 'AcDbArc');
    real(50, at(a), 12);
    real(51, at(b), 12);
  }
  /** 빗금 하나(HATCH): 경계는 원호를 볼록으로 적은 닫힌 꺾은선들, 무늬는 CAD 기본 무늬 파일의 ANSI31(45° 선, 간격 3.175 mm · 0.125 in)을 돌리고 늘린 것. 안팎은 짝홀(75 = 0) */
  function hatching({ rings, angle, step, base }: DrawCuts['hatches'][number], entity: (type: string, marker: string) => void): void {
    entity('HATCH', 'AcDbHatch');
    xyz(10, [0, 0]);
    xyz(210, [0, 0, 1]);
    put(2, 'ANSI31');
    // 무늬 채우기 · 경계 도형과 이어지지 않음
    put(70, 0);
    put(71, 0);
    put(91, rings.length);
    for (const { pts, bulges } of rings) {
      // 2 = 꺾은선 경계, 1 = 바깥에서 준 것
      put(92, 3);
      put(72, bulges.some((v) => v) ? 1 : 0);
      put(73, 1);
      put(93, pts.length);
      pts.forEach(([x, y], i) => {
        real(10, x);
        real(20, y);
        if (bulges.some((v) => v)) real(42, bulges[i]!, 15);
      });
      put(97, 0);
    }
    put(75, 0);
    put(76, 1);
    real(52, (angle + 315) % 360);
    real(41, step / (metric ? 3.175 : 0.125));
    put(77, 0);
    put(78, 1);
    const way = (angle * Math.PI) / 180;
    real(53, angle);
    real(43, base[0]);
    real(44, base[1]);
    real(45, -step * Math.sin(way));
    real(46, step * Math.cos(way));
    put(79, 0);
    put(98, 1);
    real(10, 0);
    real(20, 0);
  }
  function draw(s: Seg, entity: (type: string, marker: string) => void, poly: (pts: readonly P2[], closed: boolean) => void): void {
    if (s.kind === 'poly') return poly(s.pts, false);
    if (s.kind === 'line') {
      entity('LINE', 'AcDbLine');
      xyz(10, s.a);
      xyz(11, s.b);
      return;
    }
    if (s.kind === 'spline') {
      const rational = s.ctrl.some((q) => Math.abs(q[2] / s.ctrl[0]![2] - 1) > 1e-12);
      entity('SPLINE', 'AcDbSpline');
      xyz(210, [0, 0, 1]);
      // 8 = 평면, 4 = 유리
      put(70, rational ? 12 : 8);
      put(71, s.degree);
      put(72, s.knots.length);
      put(73, s.ctrl.length);
      put(74, 0);
      for (const k of s.knots) real(40, k, 15);
      if (rational) for (const q of s.ctrl) real(41, q[2], 15);
      for (const q of s.ctrl) xyz(10, [q[0], q[1]]);
      return;
    }
    const a = Math.hypot(...s.u);
    const b = Math.hypot(...s.v);
    // DXF의 호는 늘 반시계 방향: 거꾸로 도는 것은 두 끝을 바꾼다. 타원은 긴 반지름이 첫 축이라 짧으면 두 축을 바꾸며 매개변수를 반의 반 바퀴 옮긴다
    const hand = Math.sign(s.u[0] * s.v[1] - s.u[1] * s.v[0]) || 1;
    const swap = b > a * (1 + 1e-9);
    const u: P2 = swap ? s.v : s.u;
    const [t0, t1] = [s.t0, s.t1].map((t) => hand * (swap ? t - Math.PI / 2 : t)) as [number, number];
    const full = Math.abs(t1 - t0) >= TURN - 1e-9;
    const lo = full ? 0 : ((Math.min(t0, t1) % TURN) + TURN) % TURN;
    const hi = full ? TURN : lo + Math.abs(t1 - t0);
    if (Math.abs(a - b) <= a * 1e-9) {
      entity(full ? 'CIRCLE' : 'ARC', 'AcDbCircle');
      xyz(10, s.c);
      real(40, a);
      if (full) return;
      const at = Math.atan2(u[1], u[0]);
      put(100, 'AcDbArc');
      for (const [code, t] of [[50, lo + at], [51, hi + at]] as const) real(code, (((t * 180) / Math.PI % 360) + 360) % 360, 12);
      return;
    }
    entity('ELLIPSE', 'AcDbEllipse');
    xyz(10, s.c);
    xyz(11, u);
    xyz(210, [0, 0, 1]);
    real(40, Math.min(a, b) / Math.max(a, b), 15);
    real(41, lo, 15);
    real(42, hi, 15);
  }

  section('OBJECTS', () => {
    const dictionary = (h: string, owner: string, entries: readonly (readonly [string, string])[], fallback?: string): void => {
      put(0, fallback ? 'ACDBDICTIONARYWDFLT' : 'DICTIONARY');
      put(5, h);
      if (owner === '0') put(330, 0);
      else owned(owner);
      put(100, 'AcDbDictionary');
      put(281, 1);
      for (const [name, ref] of entries) {
        put(3, name);
        put(350, ref);
      }
      if (!fallback) return;
      put(100, 'AcDbDictionaryWithDefault');
      put(340, fallback);
    };
    dictionary(root, '0', [['ACAD_GROUP', group], ['ACAD_LAYOUT', layoutDict], ['ACAD_MLINESTYLE', mlineDict], ['ACAD_PLOTSETTINGS', plotSettings], ['ACAD_PLOTSTYLENAME', plotStyles]]);
    dictionary(group, root, []);
    dictionary(layoutDict, root, [['Model', modelLayout], ['Layout1', paperLayout]]);
    const far = 1e20;
    for (const [h, name, space, tab] of [[modelLayout, 'Model', model, 0], [paperLayout, 'Layout1', paper, 1]] as const) {
      const isModel = tab === 0;
      put(0, 'LAYOUT');
      put(5, h);
      owned(layoutDict);
      put(100, 'AcDbPlotSettings');
      put(1, '');
      put(2, 'none_device');
      put(4, metric ? 'ISO_full_bleed_A3_(420.00_x_297.00_MM)' : 'ANSI_full_bleed_A_(11.00_x_8.50_Inches)');
      put(6, '');
      for (const code of [40, 41, 42, 43]) real(code, 0);
      real(44, metric ? 420 : 279.4);
      real(45, metric ? 297 : 215.9);
      for (const code of [46, 47, 48, 49, 140, 141]) real(code, 0);
      real(142, 1);
      real(143, 1);
      put(70, isModel ? 1712 : 688);
      put(72, metric ? 1 : 0);
      put(73, 0);
      put(74, isModel ? 0 : 5);
      put(7, '');
      put(75, isModel ? 0 : 16);
      put(100, 'AcDbLayout');
      put(1, name);
      put(70, 1);
      put(71, tab);
      for (const [code, v] of [[10, 0], [20, 0], [11, metric ? 420 : isModel ? 12 : 11], [21, metric ? 297 : isModel ? 9 : 8.5]] as const) real(code, v);
      xyz(12, [0, 0]);
      // 도형이 없는 배치는 빈 범위(최소 > 최대)
      xyz(14, isModel ? [0, 0] : [far, far, far]);
      xyz(15, isModel ? [w, tall] : [-far, -far, -far]);
      real(146, 0);
      xyz(13, [0, 0]);
      xyz(16, [1, 0]);
      xyz(17, [0, 1]);
      put(76, 0);
      put(330, space);
      if (isModel) put(331, vport);
    }
    dictionary(mlineDict, root, [['Standard', mlineStandard]]);
    put(0, 'MLINESTYLE');
    put(5, mlineStandard);
    owned(mlineDict);
    put(100, 'AcDbMlineStyle');
    put(2, 'Standard');
    put(70, 0);
    put(3, '');
    put(62, 256);
    real(51, 90);
    real(52, 90);
    put(71, 2);
    for (const offset of [0.5, -0.5]) {
      real(49, offset);
      put(62, 256);
      put(6, 'BYLAYER');
    }
    dictionary(plotSettings, root, []);
    dictionary(plotStyles, root, [['Normal', plotNormal]], plotNormal);
    put(0, 'ACDBPLACEHOLDER');
    put(5, plotNormal);
    owned(plotStyles);
  });
  put(0, 'EOF');

  // 머리는 핸들을 다 쓴 뒤에($HANDSEED = 다음 핸들)
  const rest = body.splice(0);
  section('HEADER', () => {
    put(9, '$ACADVER');
    put(1, 'AC1015');
    put(9, '$DWGCODEPAGE');
    put(3, 'ANSI_1252');
    put(9, '$EXTMIN');
    xyz(10, [0, 0]);
    put(9, '$EXTMAX');
    xyz(10, [w, tall]);
    put(9, '$INSUNITS');
    put(70, INSUNITS[units]);
    put(9, '$MEASUREMENT');
    put(70, metric ? 1 : 0);
    if (layers) {
      // 끊긴 선의 길이는 도면을 배치 용지(A3 · ANSI A)에 맞춰 뽑을 때의 것으로(유효 숫자 둘)
      put(9, '$LTSCALE');
      real(40, Number(Math.max(w / (metric ? 420 : 11), tall / (metric ? 297 : 8.5)).toPrecision(2)) || 1);
    }
    put(9, '$PSTYLEMODE');
    put(290, 1);
    put(9, '$HANDSEED');
    put(5, next.toString(16).toUpperCase());
  });
  return [...(remark ? ['999', remark] : []), ...body, ...rest].join('\r\n') + '\r\n';
}
