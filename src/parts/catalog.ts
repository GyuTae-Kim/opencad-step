/**
 * 규격 부품 CAD 생성기(standard-parts/)의 부품 목록: 치수 자료(site/parts/*.json — 파일마다 출처·대조 결과)를 부품·크기·길이 고르기로 묶는다.
 * 3D(step.ts)·2D(drawing.ts)·쪽 화면(page.ts)과 빌드의 정적 표(tools/parts-page.mjs — 같은 자료 파일)가 같은 자료를 쓴다.
 */
import bearings from '../../site/parts/bearings.json';
import iso4017 from '../../site/parts/iso4017.json';
import iso4032 from '../../site/parts/iso4032.json';
import iso4762 from '../../site/parts/iso4762.json';
import iso7089 from '../../site/parts/iso7089.json';
import keys from '../../site/parts/keys.json';

export type PartKind = 'iso4762' | 'iso4017' | 'iso4032' | 'iso7089' | 'bearing' | 'key';

export type CapScrewRow = (typeof iso4762.rows)[number];
export type HexBoltRow = (typeof iso4017.rows)[number];
export type NutRow = (typeof iso4032.rows)[number];
export type WasherRow = (typeof iso7089.rows)[number];
export type BearingRow = (typeof bearings.rows)[number];
export type KeyRow = (typeof keys.rows)[number];

/** 고른 부품: 갈래·크기(자료 줄의 size)·길이(길이가 있는 부품만) */
export interface PartChoice {
  kind: PartKind;
  size: string;
  length?: number;
}

/** 부품 갈래(쪽의 부품 고르기 차례 — 쪽 HTML의 option value와 같다) */
export const KINDS: readonly PartKind[] = ['iso4762', 'iso4017', 'iso4032', 'iso7089', 'bearing', 'key'];

/** 자료 줄(크기마다 한 줄) */
export function rowsOf(kind: PartKind): readonly { size: string }[] {
  switch (kind) {
    case 'iso4762':
      return iso4762.rows;
    case 'iso4017':
      return iso4017.rows;
    case 'iso4032':
      return iso4032.rows;
    case 'iso7089':
      return iso7089.rows;
    case 'bearing':
      return bearings.rows;
    case 'key':
      return keys.rows;
  }
}

/** 길이를 고르는 부품의 표준 길이 계열(없으면 null) */
function lengthSeries(kind: PartKind): readonly number[] | null {
  return kind === 'iso4762' ? iso4762.lengths : kind === 'iso4017' ? iso4017.lengths : kind === 'key' ? keys.lengths : null;
}

export function hasLength(kind: PartKind): boolean {
  return lengthSeries(kind) !== null;
}

export function sizesOf(kind: PartKind): string[] {
  return rowsOf(kind).map((r) => r.size);
}

/** 그 크기의 표준 길이(계열 가운데 그 크기의 범위 안 — 길이가 없는 부품은 빈 목록) */
export function lengthsOf(kind: PartKind, size: string): number[] {
  const series = lengthSeries(kind);
  const row = rowsOf(kind).find((r) => r.size === size) as { lMin?: number; lMax?: number } | undefined;
  if (!series || !row || row.lMin === undefined || row.lMax === undefined) return [];
  return series.filter((l) => l >= row.lMin! && l <= row.lMax!);
}

export function rowOf<K extends PartKind>(kind: K, size: string): RowOf<K> {
  const row = rowsOf(kind).find((r) => r.size === size);
  if (!row) throw new Error(`standard-parts: no ${kind} size ${size}`);
  return row as RowOf<K>;
}

export type RowOf<K extends PartKind> = K extends 'iso4762'
  ? CapScrewRow
  : K extends 'iso4017'
    ? HexBoltRow
    : K extends 'iso4032'
      ? NutRow
      : K extends 'iso7089'
        ? WasherRow
        : K extends 'bearing'
          ? BearingRow
          : KeyRow;

/** 고르기가 자료에 있는지(크기·길이) */
export function validChoice(c: PartChoice): boolean {
  if (!KINDS.includes(c.kind) || !sizesOf(c.kind).includes(c.size)) return false;
  return hasLength(c.kind) ? c.length !== undefined && lengthsOf(c.kind, c.size).includes(c.length) : c.length === undefined;
}

/** 수 글(소수 둘째 자리까지, 끝 0 뺌) */
export function num(x: number): string {
  return String(Math.round(x * 100) / 100);
}

/** 키 크기 글(자료 「8x7」 → 「8×7」) */
const times = (s: string): string => s.replace('x', '×');

/** 호칭(쪽 미리보기 제목·STEP 제품 이름): ISO 4762 M10×30 · ISO 4032 M10 · ISO 7089 10 · 6205 · DIN 6885 A 8×7×40 */
export function designation(c: PartChoice): string {
  switch (c.kind) {
    case 'iso4762':
      return `ISO 4762 ${c.size}×${num(c.length!)}`;
    case 'iso4017':
      return `ISO 4017 ${c.size}×${num(c.length!)}`;
    case 'iso4032':
      return `ISO 4032 ${c.size}`;
    case 'iso7089':
      return `ISO 7089 ${c.size}`;
    case 'bearing':
      return c.size;
    case 'key':
      return `DIN 6885 A ${times(c.size)}×${num(c.length!)}`;
  }
}

/** 파일 이름 줄기(ASCII 소문자): iso4762-m10x30 · iso4032-m10 · iso7089-10 · bearing-6205-envelope · key-a-8x7x40 */
export function fileStem(c: PartChoice): string {
  switch (c.kind) {
    case 'iso4762':
    case 'iso4017':
      return `${c.kind}-${c.size.toLowerCase()}x${num(c.length!)}`;
    case 'iso4032':
      return `iso4032-${c.size.toLowerCase()}`;
    case 'iso7089':
      return `iso7089-${c.size}`;
    case 'bearing':
      return `bearing-${c.size}-envelope`;
    case 'key':
      return `key-a-${c.size}x${num(c.length!)}`;
  }
}

/** 표 줄 id(쪽의 정적 표 — tools/parts-page.mjs rowId와 같은 꼴) */
export function rowId(kind: PartKind, size: string): string {
  return `${kind}-${size.toLowerCase()}`;
}

/** ISO 724 보통 나사: 수나사 골지름 d3 = d − 1.22687P, 암나사 안지름 D1 = d − 1.08253P */
export const minorExternal = (d: number, P: number): number => d - 1.22687 * P;
export const minorInternal = (d: number, P: number): number => d - 1.08253 * P;

/** 육각 맞변 s의 외접원 반지름(맞모서리의 반) */
export const hexRadius = (s: number): number => s / Math.sqrt(3);

/**
 * 육각 구멍붙이 볼트의 나사 길이: 짧은 볼트(ISO 4762의 l ≤ fullThreadMax)는 머리 밑까지 나사, 긴 볼트는 b.
 * 육각 볼트(ISO 4017)는 전나사.
 */
export function threadLength(c: PartChoice): number {
  if (c.kind === 'iso4762') {
    const row = rowOf('iso4762', c.size);
    return c.length! <= row.fullThreadMax ? c.length! : row.b;
  }
  return c.length ?? 0;
}

/** 고르기 기본값: 그 갈래에서 고른 크기(없으면 가운데 크기), 길이는 고른 길이(없으면 호칭 지름의 세 배쯤 — 키는 범위 가운데) */
export function defaultChoice(kind: PartKind, size?: string, length?: number): PartChoice {
  const sizes = sizesOf(kind);
  const s = size && sizes.includes(size) ? size : kind === 'bearing' ? '6205' : kind === 'key' ? '8x7' : kind === 'iso7089' ? '10' : 'M10';
  if (!hasLength(kind)) return { kind, size: s };
  const ls = lengthsOf(kind, s);
  if (length !== undefined && ls.includes(length)) return { kind, size: s, length };
  const row = rowOf(kind, s) as { d?: number; lMin: number; lMax: number };
  const want = row.d ? row.d * 3 : (row.lMin + row.lMax) / 2;
  const near = ls.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), ls[0]!);
  return { kind, size: s, length: near };
}
