/**
 * 407차: 변환 연산자(CARTESIAN_TRANSFORMATION_OPERATOR) 배율이 0·음수·수가 아니면 배율 1이나 거울 배율로 채우지 않는다
 * (406차 남은 일 — 스키마 규칙은 배율 > 0).
 * 전: scene.ts `placement`가 배율을 `num(…, 1) || 1`로 읽어 0이면 1로, 글·열거·참조처럼 수가 아닌 칸도 1로 바꿨고,
 * 음수는 그대로 써서 부품을 점 대칭(거울)으로 그렸다 — 사상 항목의 사상 원천·대상, 조립 자리(바로 쓴 변환 연산자·
 * ITEM_DEFINED_TRANSFORMATION 자식 쪽) 모두 경고 없이.
 * 후: 그런 배율은 읽지 못한 배치(null) — 부르는 곳이 403·405차 길(「읽지 못해 뺀 부분」)로 뺀다.
 * 칸이 `$`(생략)·`*`(유도)면 스키마 기본 배율 1 그대로(옛 동작 — 대조), 0.5는 제 배율(대조).
 * 재발 막기: src에 `num(…) || 1` 꼴(0을 말없이 1로 바꾸는 줄)이 없어야 한다.
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P3 = [number, number, number];
const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const partWarnings = (s: Scene3d): string[] => (s.warnings ?? []).filter((x) => x.startsWith('읽지 못해 뺀 부분'));
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;

/** 원점 o·기본 축·배율 칸 scale(STEP 글 그대로)인 변환 연산자 */
const cto = (w: StepText, scale: (w: StepText) => string, o: P3 = [0, 0, 0]): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(o)},${scale(w)},#${w.dir([0, 0, 1])}`);

/** 사상 항목: 사상 원천 = 배율 scale 변환 연산자(원점), 대상 = (10, 0, 0) 배치 → 정육면체 a + 정육면체 b를 (5, 0, 0)에 */
function mappedOrigin(scale: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${cto(w, scale)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${w.ax2([10, 0, 0])}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 사상 항목: 사상 원천 = 원점 배치, 대상 = 배율 scale 변환 연산자((10, 0, 0)) → 정육면체 a + 정육면체 b를 (5, 0, 0)에 */
function mappedTarget(scale: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${cto(w, scale, [10, 0, 0])}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조립: 부품 a를 표현 관계에 바로 쓴 변환 연산자((10, 0, 0)·배율 scale)로 + 부품 b를 (5, 0, 0)에 */
function asmDirect(scale: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const atB = w.ax2([5, 0, 0]);
  const root = w.product('asm', [atB], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const op = cto(w, scale, [10, 0, 0]);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), atB, 'b');
  return w.bytes();
}

/** 조립: 부품 a를 ITEM_DEFINED_TRANSFORMATION(자식 쪽 = 배율 scale 변환 연산자(원점), 부모 쪽 = (10, 0, 0) 배치)으로 + 부품 b를 (5, 0, 0)에 */
function asmItem(scale: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const atA = w.ax2([10, 0, 0]);
  const atB = w.ax2([5, 0, 0]);
  const root = w.product('asm', [atA, atB], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const idt = w.add('ITEM_DEFINED_TRANSFORMATION', `'','',#${cto(w, scale)},#${atA}`);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${idt}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), atB, 'b');
  return w.bytes();
}

const lit = (s: string) => () => s;
/** 쓸 수 없는 배율 칸 — 0·음수(스키마 규칙 위반)·수가 아닌 칸(글·열거·참조) */
const BAD = [
  { cell: '0.', scale: lit('0.'), why: '0(전: 배율 1로)' },
  { cell: '-2.', scale: lit('-2.'), why: '음수(전: 점 대칭 거울로)' },
  { cell: "'2.'", scale: lit("'2.'"), why: '글(전: 배율 1로)' },
  { cell: '.T.', scale: lit('.T.'), why: '열거(전: 배율 1로)' },
  { cell: '#점', scale: (w: StepText) => `#${w.pt([1, 1, 1])}`, why: '참조(전: 배율 1로)' },
];
const PLACES = [
  { where: '사상 원천', build: mappedOrigin, asm: false },
  { where: '사상 대상', build: mappedTarget, asm: false },
  { where: '조립 자리(바로 쓴 변환 연산자)', build: asmDirect, asm: true },
  { where: '조립 자리(ITEM_DEFINED_TRANSFORMATION 자식 쪽)', build: asmItem, asm: true },
];

describe('변환 연산자 배율 — 생략·유도는 기본 1, 0.5는 제 배율(대조, 407차)', () => {
  it.each([
    { where: '사상 원천 $', bytes: () => mappedOrigin(lit('$')), max: 11 },
    { where: '사상 원천 *', bytes: () => mappedOrigin(lit('*')), max: 11 },
    { where: '사상 원천 0.5(역 — 두 배)', bytes: () => mappedOrigin(lit('0.5')), max: 12 },
    { where: '사상 대상 $', bytes: () => mappedTarget(lit('$')), max: 11 },
    { where: '사상 대상 0.5', bytes: () => mappedTarget(lit('0.5')), max: 10.5 },
    { where: '조립 자리(바로) $', bytes: () => asmDirect(lit('$')), max: 11 },
    { where: '조립 자리(바로) 0.5', bytes: () => asmDirect(lit('0.5')), max: 10.5 },
    { where: '조립 자리(자식 쪽) $', bytes: () => asmItem(lit('$')), max: 11 },
  ])('$where → 정육면체 둘, 경고 0, 끝 x $max', ({ bytes, max }) => {
    const s = stepToScene(bytes());
    expect(s.meshes).toHaveLength(2);
    expect(partWarnings(s)).toEqual([]);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
    expect(s.bounds!.max[0]).toBeCloseTo(max, 6);
  });
});

describe('쓸 수 없는 변환 연산자 배율을 1·거울로 채워 말없이 그리지 않는다(407차)', () => {
  const cases = PLACES.flatMap((p) => BAD.map((b) => ({ ...p, ...b })));
  it.each(cases)('$where 배율 $cell — $why: 그 자리 형상만 빼고 「읽지 못해 뺀 부분 1곳」, 멀쩡한 b는 그대로', ({ build, scale, asm }) => {
    const s = stepToScene(build(scale));
    expect(s.meshes).toHaveLength(1);
    expect(partWarnings(s)).toEqual([PART]);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
    expect(s.bounds!.max[0]).toBeCloseTo(6, 6);
    if (asm) {
      const kids = meta(s).products[0]!.children;
      expect(kids.map((k) => k.name)).toEqual(['a', 'b']);
      expect(kids[0]!.meshIds).toEqual([]);
    }
  });
});

describe('0을 말없이 1로 바꾸는 줄 0(407차 재발 막기)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  const root = join(__dirname, '../..');
  it('src에 `num(…) || 1` 꼴 줄이 없다', () => {
    const bad: string[] = [];
    for (const file of walk(join(root, 'src'))) {
      const rel = relative(root, file).split('\\').join('/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/\bnum\(.*\)\s*\|\|\s*1(?![\d.])/.test(line)) bad.push(`${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
  });
});
