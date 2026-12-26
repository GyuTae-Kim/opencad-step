/**
 * 내보내기(순수, DOM 없음): 화면용 삼각형을 STL(이진)·OBJ로, 측정 기록·의미 PMI 표를 CSV로.
 * 좌표는 세계 좌표(자리 변환 matrix·묶음 원점 origin 반영), 단위는 장면 단위 그대로(STL은 단위가 없어 머리에 적는다).
 * 화면용 삼각형이라 곡면은 면을 현으로 근사한 것이다(3D 프린트·미리 보기용 — 정밀 형상은 STEP 원본).
 * 515차: 원점에서 먼 모형의 정밀도 — STL은 빼낼 거리(farShift), OBJ는 자릿수(coord). SKP 뷰어 509차(같은 저작자 opencad-skp src/convert/meshfile.ts — 이 파일에서 옮겨 간 사본)의 판단 그대로.
 * 앱은 내보낼 때 import()로 받는다(첫 화면 JS 밖 — 문서를 열면 미리 받아 둔다). 그림 저장 크기 글·파일 이름은 format.ts.
 */
import type { Mesh3d } from 'opencad-viewer3d/types';

import { MAX_DECIMALS } from './display';
import { faceKindLabel } from './faces';
import { fmtCount } from './format';
import { edgeTitle } from './measure';

export { imageFileName } from './filename';
// 558차: 고른 평평한 면의 윤곽 DXF
export { faceDxf } from './facedxf';
// 559차: 켜 둔 단면의 자른 자리 윤곽 DXF
export { sectionDxf } from './sectiondxf';
// 562차: 한 방향 또는 세 방향에서 본 투영도 DXF(셈은 투영도 워커)
export { piecesOf, runProjection } from './projectrun';
// 565차: 투영도를 용지와 축척에 맞춘 PDF로 — 고르는 상자와 표제란에 적을 것
export { pdfDialogBody, sheetAsk } from './pdfdlg';
// 574차: 도면에 넣을 단면의 목록
export { addCut, cutAsks, cutBlock, openCuts, strayNote } from './cutlist';
// 560차: 켜 둔 단면의 성질(넓이 · 도심 · 단면 2차 모멘트)
export { sectionProps } from './sectionprops';
// 556차: GLB(색 · 조립 구조까지)
export { glbNotes, meshesToGlb } from './glb';
export { imageSizeLabel } from './format';

type V3 = [number, number, number];

/** 그물 정점 i의 세계 좌표 */
function worldPoint(m: Mesh3d, i: number): V3 {
  const P = m.positions;
  const o = m.origin ?? [0, 0, 0];
  const x = P[i * 3]! + o[0];
  const y = P[i * 3 + 1]! + o[1];
  const z = P[i * 3 + 2]! + o[2];
  const M = m.matrix;
  if (!M) return [x, y, z];
  return [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!];
}

/** 거울 변환(행렬식 < 0)이면 감기를 뒤집어야 바깥 법선이 지켜진다 */
function mirrored(m: Mesh3d): boolean {
  const M = m.matrix;
  if (!M) return false;
  return M[0]! * (M[5]! * M[10]! - M[9]! * M[6]!) - M[4]! * (M[1]! * M[10]! - M[9]! * M[2]!) + M[8]! * (M[1]! * M[6]! - M[5]! * M[2]!) < 0;
}

function triCount(m: Mesh3d): number {
  return Math.floor((m.indices ? m.indices.length : m.positions.length / 3) / 3);
}

/** 515차: 이보다(mm) 먼 자리의 STL 좌표(32비트 수)는 눈금이 1/16 mm를 넘는다 — 1e7 mm(10 km)면 1 mm, 5e8 mm면 64 mm(SKP 509차 STL_FAR와 같은 값) */
export const STL_FAR_MM = 1e6;

/**
 * 515차: 축마다 모형 전체가 원점에서 1 km(STL_FAR_MM)보다 멀면 STL에서 빼낼 거리(장면 단위), 아니면 0 — 전에는 그대로 담아 1e7 mm 둘레의 2.3 mm 정육면체가 3 × 2.5 mm로 뭉개졌다.
 * 근거는 SKP 509차와 같다: 이진 STL은 좌표를 32비트 수로 적고(Wikipedia 「STL (file format)」 — 「Each triangle is described by twelve 32-bit floating-point numbers」)
 * 단위·자리 뜻이 없다. 빼는 거리는 1 m의 배수(SKP와 같음 — mm 파일 1,000 · m 파일 1). 인치 파일은 1 m가 둥근 수가 아니라 1,000 in의 배수(결정(12-17 — 원칙: 알린 거리를 사람이 그대로 다시 더할 수 있게) — SKP는 늘 mm로 써 이 경우가 없다).
 * 유한한 좌표만 본다(SKP는 묶음 원점이 모두 있을 때만 보지만 이 앱의 묶음 원점은 크기 비례라 — brep.ts needsOrigin — 큰 먼 모형에는 없을 수 있다)
 */
export function farShift(meshes: readonly Mesh3d[], units = 'mm'): V3 {
  const mm = units === 'inch' ? 25.4 : units === 'm' ? 1000 : 1;
  const far = STL_FAR_MM / mm;
  const step = mm >= 1000 ? 1 : 1000;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    if (!triCount(m)) continue;
    for (let i = 0, n = m.positions.length / 3; i < n; i++) {
      const p = worldPoint(m, i);
      for (let a = 0; a < 3; a++)
        if (Number.isFinite(p[a])) {
          if (p[a]! < lo[a]!) lo[a] = p[a]!;
          if (p[a]! > hi[a]!) hi[a] = p[a]!;
        }
    }
  }
  return lo.map((v, a) => (Number.isFinite(v) && (v > far || hi[a]! < -far) ? Math.floor(v / step) * step : 0)) as V3;
}

/** 515차: STL을 옮겨 담았으면 앱 내보내기 알림의 덧글(옮긴 거리 = 뺀 거리의 반대, 단위는 앞 글의 단위), 아니면 null — 첫 화면 밖 조각에 둔다 */
export function farNote(shift: V3): string | null {
  return shift.some((v) => v) ? `원점에서 먼 모형이라 STL은 원점 가까이로 옮겨 담았습니다(X ${fmtCount(0 - shift[0])} · Y ${fmtCount(0 - shift[1])} · Z ${fmtCount(0 - shift[2])}만큼). 원래 자리가 필요하면 OBJ로 내보내십시오.` : null;
}

/**
 * 547차: 화면과 다르게 담은 것을 말하는 덧글 — 단면(cut)은 보기만 자르고 분해(spread)는 보기만 벌리므로 STL·OBJ에는 자르지 않은 부품이 조립 자리로 들어간다.
 * 전에는 「보이는 것」을 골라 반으로 잘린 화면에서 내보내도 온전한 부품이 나간다는 말이 없었다.
 * 556차: 색을 담는 GLB는 화면에서만 바꾼 색(불투명도 · 흐리게 · 부품 색 — tint)도
 */
export function viewNotes(cut: boolean, spread: boolean | 'moved', tint = false): string[] {
  return [...(cut ? ['단면은 보기만 자르므로 자르지 않은 온전한 부품을 담았습니다.'] : []), ...(spread ? [spread === 'moved' ? '움직여 본 자세가 아니라 원래 조립 자리로 담았습니다.' : '분해해 벌린 자리가 아니라 원래 조립 자리로 담았습니다.'] : []), ...(tint ? ['화면에서 바꾼 색·불투명도가 아니라 파일의 색으로 담았습니다.'] : [])];
}

/** 이진 STL(80바이트 머리 + 삼각형 수 + 삼각형마다 법선·세 점·속성 2바이트). 515차: shift만큼 빼서 담는다(farShift) */
export function meshesToStl(meshes: readonly Mesh3d[], header = 'OpenCAD STEP viewer', shift: V3 = [0, 0, 0]): ArrayBuffer {
  let n = 0;
  for (const m of meshes) n += triCount(m);
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const head = new TextEncoder().encode(header.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head.subarray(0, 80));
  dv.setUint32(80, n, true);
  const at = (m: Mesh3d, i: number): V3 => {
    const p = worldPoint(m, i);
    return [p[0] - shift[0], p[1] - shift[1], p[2] - shift[2]];
  };
  let off = 84;
  for (const m of meshes) {
    const I = m.indices;
    const flip = mirrored(m);
    for (let t = 0; t < triCount(m); t++) {
      const ia = I ? I[t * 3]! : t * 3;
      let ib = I ? I[t * 3 + 1]! : t * 3 + 1;
      let ic = I ? I[t * 3 + 2]! : t * 3 + 2;
      if (flip) [ib, ic] = [ic, ib];
      const a = at(m, ia);
      const b = at(m, ib);
      const c = at(m, ic);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = u[1]! * w[2]! - u[2]! * w[1]!;
      const ny = u[2]! * w[0]! - u[0]! * w[2]!;
      const nz = u[0]! * w[1]! - u[1]! * w[0]!;
      const l = Math.hypot(nx, ny, nz) || 1;
      for (const v of [nx / l, ny / l, nz / l, ...a, ...b, ...c]) {
        dv.setFloat32(off, v, true);
        off += 4;
      }
      dv.setUint16(off, 0, true);
      off += 2;
    }
  }
  return buf;
}

/**
 * 262차: OBJ 읽개가 줄을 나누는 글자 — \n·\r와, 글로 읽어 나누는 읽개(Python splitlines 등)가 줄로 보는 U+000B·000C·001C~001E·0085·줄·문단 구분(Zl·Zp)
 * (문서 이름·메시 이름은 파일 글 — STEP `\N\`·`\X\0A`·`\X\85`로도 들어온다)
 */
const LINE_BREAK = /[\n\v\f\r\x1c-\x1e\x85\p{Zl}\p{Zp}]+/gu;

/**
 * 548차: OBJ 그물마다 `o` 이름 — 같은 이름의 둘째부터 `_2` · `_3`…을 붙인다(온 차례 = 모델 트리 차례). 전에는 같은 볼트 넷이 모두 `o 볼트`라 받는 프로그램에서
 * 어느 자리인지 가릴 수 없었다. 붙인 이름이 파일에 이미 있는 이름이면 그 수를 건너뛴다(파일 이름은 바꾸지 않는다)
 */
function objNames(meshes: readonly Mesh3d[]): string[] {
  // 이름의 빈칸·줄바꿈 꼴은 _로, 끝 역빗금도 _로(262차 — OBJ 줄 이음이라 다음 v 줄이 이름에 붙어 첫 정점이 빠졌다)
  const names = meshes.map((m) => (m.name || m.id).replace(/[\s\x1c-\x1e\x85]+/g, '_').replace(/\\$/, '_'));
  const taken = new Set(names);
  const last = new Map<string, number>();
  return names.map((name) => {
    let n = last.get(name) ?? 0;
    let out = name;
    if (n) while (taken.has((out = `${name}_${n + 1}`))) n++;
    taken.add(out);
    last.set(name, n + 1);
    return out;
  });
}

/** OBJ 글(그물마다 o 이름, 정점·면 — 1부터 세는 번호) */
export function meshesToObj(meshes: readonly Mesh3d[], comment = 'OpenCAD STEP viewer'): string {
  // 262차: 머리 주석의 줄바꿈은 빈칸으로(전에는 문서 이름의 줄바꿈이 주석 줄을 끊어 뒤 글이 v·f·mtllib 문장으로 읽혔다)
  const out: string[] = [`# ${comment.replace(LINE_BREAK, ' ')}`];
  let base = 1;
  const names = objNames(meshes);
  for (const [k, m] of meshes.entries()) {
    out.push(`o ${names[k]}`);
    const nv = m.positions.length / 3;
    for (let i = 0; i < nv; i++) {
      const p = worldPoint(m, i);
      out.push(`v ${coord(p[0])} ${coord(p[1])} ${coord(p[2])}`);
    }
    const I = m.indices;
    const flip = mirrored(m);
    for (let t = 0; t < triCount(m); t++) {
      const a = (I ? I[t * 3]! : t * 3) + base;
      const b = (I ? I[t * 3 + 1]! : t * 3 + 1) + base;
      const c = (I ? I[t * 3 + 2]! : t * 3 + 2) + base;
      out.push(flip ? `f ${a} ${c} ${b}` : `f ${a} ${b} ${c}`);
    }
    base += nv;
  }
  return `${out.join('\n')}\n`;
}

/**
 * CSV 수 칸: 유효 숫자 9자리. 532차: 1,000부터는 소수 MAX_DECIMALS(6)자리 — 화면(측정 띠 · 상태 막대 · 패널)은 정수 자리를 모두 보이고 설정 소수 자리(기본 3, 6까지)를 붙이는데,
 * 9자리로 자르면 1 m²(1,000,000 mm²)부터 면 넓이의 끝 소수를, 10억 mm²부터는 정수 끝자리까지(띠 2,086,563,033.022 → CSV 2086563030) 잃었고, 소수 6자리 설정에서는
 * 1,000 mm부터 길이 · 거리의 끝 소수가 띠와 달랐다(다시 읽어 화면 수 꼴로 견줌 — 1,000 안은 9자리가 이미 소수 6자리를 넘는다)
 */
function num(v: number): string {
  return Number.isFinite(v) ? String(Number(Math.abs(v) < 1e3 ? v.toPrecision(9) : v.toFixed(MAX_DECIMALS))) : '0';
}

/**
 * OBJ 좌표 글: 유효 숫자 9자리, 515차: 10만(mm면 100 m)부터는 소수 4자리 — 먼 자리의 그물은 묶음 원점(배정밀도)을 따로 두어 9자리로 자르면 5e8 mm에서 1 mm 눈금이 되었다
 * (SKP 509차 meshfile.ts num과 같음). 10만 안은 전과 같은 글
 */
function coord(v: number): string {
  return Number.isFinite(v) ? String(Number(Math.abs(v) < 1e5 ? v.toPrecision(9) : v.toFixed(4))) : '0';
}

/** 표 프로그램이 수식으로 읽는 첫 글자 */
const FORMULA_START = /^[=+\-@\t\r]/;
/** 수(또는 빈칸으로 나눈 수들, 점 좌표 글) — 수식이 될 수 없다 */
const NUMBERS = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?: [-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)*$/;

/**
 * CSV 칸 하나(쉼표·따옴표·줄바꿈이 있으면 따옴표로). 파일에서 온 글(부품·PMI 이름 등)이 = + - @ 탭·CR로 시작하면
 * 엑셀 등이 수식으로 실행하지 않게 앞에 '를 붙인다(수와 점 좌표 글은 그대로)
 */
export function csvCell(v: string | number): string {
  let s = typeof v === 'number' ? num(v) : v;
  if (typeof v === 'string' && FORMULA_START.test(s) && !NUMBERS.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 줄들 → CSV(줄바꿈 CRLF, 엑셀이 한글을 읽게 BOM은 부르는 쪽이 붙인다) */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 측정 기록 한 줄(장면 단위 값 — CSV를 만들 때 표시 단위로 바꾼다) */
export type MeasureRecord =
  | { type: 'distance'; a: V3; b: V3; distance: number; dx: number; dy: number; dz: number }
  | { type: 'face'; kind: string; stepId: number; file?: string; radius?: number; minorRadius?: number; halfAngleDeg?: number; endRadii?: [number, number]; area: number; perimeter: number; exact: boolean }
  /** 525차: minorRadius = 타원 짧은 반지름, sweepDeg = 원호(한 바퀴가 아닌 원)의 호 각(도) — 측정 띠에 보이는 것 */
  | { type: 'edge'; kind: string; stepId: number; file?: string; length: number; radius?: number; minorRadius?: number; sweepDeg?: number }
  /** 개체 측정 한 줄: 이름표(번역 글)·값(길이는 장면 단위, 각은 도)·두 개체 이름 */
  | { type: 'entity'; label: string; unit: 'length' | 'angle'; value: number; approx?: boolean; a: string; b: string }
  /** 559차: 고른 두 면 사이 값(두께 · 벽 두께 · 반지름 차이 · 평행 면 거리 — facefacts.ts pairFact) */
  | { type: 'pair'; label: string; value: number; approx?: boolean; faces: [FaceRef, FaceRef] };

/** 측정 기록 줄이 가리키는 면 */
export interface FaceRef {
  kind: string;
  stepId: number;
  file?: string;
}

/**
 * 측정 기록 → CSV 줄(머리 줄 포함). f는 표시 단위로 바꾸는 배율과 단위 글, label은 이름표 번역.
 * 524차(다시 읽어 측정 띠와 견줌): 고른 면 줄의 값 · 단위 칸은 띠의 주요 치수(measure.ts faceSummary)와 같게 — 원기둥 · 구는 지름(Ø), 원환은 큰 반지름(R — 작은 반지름은
 * 종류 칸 끝 「r…」, 모서리 줄의 「R…」 꼴), 원뿔은 반각(°). 전에는 반지름이 있으면 모두 두 배를 「Ø」로 적어 원뿔은 띠에 없는 놓인 자리 반지름의 지름, 원환은 큰 반지름의
 * 두 배였고 반각 · 작은 반지름은 없었다. 넓이 · 둘레 칸은 단위 칸이 없어 머리에 단위(「넓이 (mm²)」 — 띠는 「넓이 12 mm²」)
 * 525차(모서리 줄을 같은 꼴로 견줌): 종류 칸에 띠의 타원 짧은 반지름(「r…」 — 원환 면 줄 꼴)과 원호의 호 각(「…°」)도 — 전에는 반지름 하나뿐이라 타원은 짧은 반지름이
 * 없고 원호는 호 각이 없어 한 바퀴 원과 가를 수 없었다(값 칸은 그대로 길이 — 띠의 둘레 · 호 길이 · 길이)
 * 529차: 고른 면 · 모서리 줄의 종류 칸 이름은 측정 띠 · 고르기 목록과 같은 이름(faces.ts faceKindLabel · measure.ts edgeTitle — 「원기둥 면 #12」 · 「원 모서리 #9」, 화면 언어로).
 * 전에는 「면 cylinder #12」 · 「모서리 circle #9」처럼 해석기 낱말이라 같은 CSV의 개체 측정 줄(「축 사이 거리 (원기둥 면 ↔ 원기둥 면)」)과도 달랐고 다른 언어에서도 영어 낱말로 남았다
 * 559차: 원뿔 면 줄의 종류 칸 끝에 띠와 같은 전체 각과 양 끝 지름, 고른 두 면 사이 값은 한 줄로(「두께 (평면 #12 ↔ 평면 #15)」)
 */
export function measureRows(records: readonly MeasureRecord[], f: { factor: number; unit: string }, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const u = f.unit;
  // 단위 배율에서 생기는 끝자리 오차(0.9999999999999999)를 지운다 — 532차: 유효 숫자 15자리(12자리는 소수 3자리 설정에서 10억 mm, 6자리 설정에서 100만 mm부터 화면에 보이는 끝 소수를 잘랐다)
  const k0 = f.factor;
  const sc = (x: number) => Number((x * k0).toPrecision(15));
  // 각(도 — 단위 배율 없음): 개체 측정 각 · 원뿔 반각
  const deg = (x: number) => Number(x.toPrecision(12));
  // 555차: 이은 문서면 그 번호의 파일도(CSV라 방향 표시 글자 없이)
  const id = (r: { stepId: number; file?: string }) => `#${r.stepId}${r.file ? ` (${r.file})` : ''}`;
  const rows: (string | number)[][] = [[label('순번'), label('종류'), label('값'), label('단위'), 'dx', 'dy', 'dz', label('점 A'), label('점 B'), `${label('넓이')}${u ? ` (${u}²)` : ''}`, `${label('둘레')}${u ? ` (${u})` : ''}`]];
  records.forEach((r, i) => {
    if (r.type === 'distance') rows.push([i + 1, label('거리'), sc(r.distance), u, sc(r.dx), sc(r.dy), sc(r.dz), r.a.map((x) => num(sc(x))).join(' '), r.b.map((x) => num(sc(x))).join(' '), '', '']);
    else if (r.type === 'face') {
      const R = r.radius;
      const ring = r.kind === 'torus' && R !== undefined;
      const dia = (r.kind === 'cylinder' || r.kind === 'sphere') && R !== undefined;
      const cone = r.kind === 'cone' && r.halfAngleDeg !== undefined;
      const minor = ring && r.minorRadius !== undefined ? ` r${num(sc(r.minorRadius))}` : '';
      const taper = cone ? ` ${label('전체 각')} ${num(deg(r.halfAngleDeg! * 2))}°${r.endRadii ? ` ${r.endRadii.map((x) => `Ø${num(sc(x * 2))}`).join(' – ')}` : ''}` : '';
      const value = dia ? sc(R * 2) : ring ? sc(R) : cone ? deg(r.halfAngleDeg!) : '';
      rows.push([i + 1, `${label(faceKindLabel(r.kind))} ${id(r)}${minor}${taper}`, value, dia ? `${u} (Ø)` : ring ? `${u} (R)` : cone ? '°' : '', '', '', '', '', '', `${r.exact ? '' : '≈'}${num(r.area * k0 * k0)}`, `${r.exact ? '' : '≈'}${num(sc(r.perimeter))}`]);
    } else if (r.type === 'entity') rows.push([i + 1, `${label(r.label)} (${label(r.a)} ↔ ${label(r.b)})${r.approx ? ' ≈' : ''}`, r.unit === 'angle' ? deg(r.value) : sc(r.value), r.unit === 'angle' ? '°' : u, '', '', '', '', '', '', '']);
    else if (r.type === 'pair') rows.push([i + 1, `${label(r.label)} (${r.faces.map((x) => `${label(faceKindLabel(x.kind))} ${id(x)}`).join(' ↔ ')})${r.approx ? ' ≈' : ''}`, sc(r.value), u, '', '', '', '', '', '', '']);
    // 모서리: 값 = 길이, 원·원호·타원이면 종류 칸에 반지름(타원은 긴 반지름 R과 짧은 반지름 r), 원호는 호 각
    else {
      const ring = `${r.radius !== undefined ? ` R${num(sc(r.radius))}` : ''}${r.minorRadius !== undefined ? ` r${num(sc(r.minorRadius))}` : ''}${r.sweepDeg !== undefined ? ` ${num(deg(r.sweepDeg))}°` : ''}`;
      // 기록의 원은 호 각이 없으면 한 바퀴(app.ts는 한 바퀴가 아닌 원만 sweepDeg를 남긴다 — 띠의 「원 모서리」 · 「원호 모서리」와 같은 판정)
      const title = edgeTitle({ kind: r.kind, sweepDeg: r.kind === 'circle' ? (r.sweepDeg ?? 360) : r.sweepDeg });
      rows.push([i + 1, `${label(title)} ${id(r)}${ring}`, sc(r.length), u, '', '', '', '', '', '', '']);
    }
  });
  return rows;
}

