/**
 * 406차: 배치 행렬의 역행렬이 특이하면(변환 연산자 배율이 아주 작거나 커서 행렬식이 0·무한) 단위 행렬로 채우지 않는다
 * (403·405차 꼴의 나머지 — 지시문 (가) `return identity()` 자리 가운데 사상 항목·조립 자리가 다루지 않은 math.ts `invert`).
 * 전: math.ts `invert`가 행렬식이 0이면 `identity()`를 돌려줘, 사상 항목의 사상 원천(mapping_origin)이나 조립 자리(ITEM_DEFINED_TRANSFORMATION)
 * 자식 쪽 배치가 배율 1e-120 꼴 변환 연산자이면 그 배치를 단위로 보고 부품을 대상 자리에 배율 1로 경고 없이 그렸다.
 * 행렬식이 무한(배율 1e120)이면 역행렬이 0·NaN 행렬이었다(장면에서는 좌표 검사가 이미 빼고 셌다 — 대조로 둠).
 * 후: `invert`는 특이하거나 수가 아니면 null — 부르는 두 곳은 그 자리를 읽지 못한 배치로 보고 403·405차 길(「읽지 못해 뺀 부분」)로 뺀다.
 * 특이하지 않은 배율(0.5)은 그대로 제 역행렬(대조).
 * 재발 막기: src의 `return identity()`·`?? identity()`·`|| identity()` 줄은 허용 목록(줄마다 까닭 — 자리 값을 주지 않은 것)에 있어야 한다.
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { frameMatrix, invert, isIdentity, makeFrame, mul } from '../../src/math';
import { stepToScene, type StepMeta } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const partWarnings = (s: Scene3d): string[] => (s.warnings ?? []).filter((x) => x.startsWith('읽지 못해 뺀 부분'));
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;

/** 원점 (0, 0, 0)·기본 축·배율 scale인 변환 연산자 */
const cto = (w: StepText, scale: string): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([0, 0, 0])},${scale},#${w.dir([0, 0, 1])}`);

/** 사상 항목: 사상 원천 = 배율 scale 변환 연산자, 대상 = (10, 0, 0) 배치 → 정육면체 a(한 변 1)를 1/scale 배로 (10, 0, 0)에 + 정육면체 b를 (5, 0, 0)에 */
function mapped(scale: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${cto(w, scale)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${w.ax2([10, 0, 0])}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조립: 부품 a를 ITEM_DEFINED_TRANSFORMATION(자식 쪽 = 배율 scale 변환 연산자, 부모 쪽 = (10, 0, 0) 배치)으로 + 부품 b를 (5, 0, 0)에 */
function asm(scale: string): Uint8Array {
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

describe('math.ts invert — 특이하거나 수가 아니면 단위 행렬이 아니라 null(406차)', () => {
  const f = makeFrame([1, 2, 3], [0, 0, 1], [1, 0, 0]);
  it('특이하지 않은 배치(배율 0.5)는 제 역행렬 — 곱하면 단위', () => {
    const m = frameMatrix(f, 0.5);
    const inv = invert(m);
    expect(inv).not.toBeNull();
    expect(isIdentity(mul(m, inv!), 1e-9)).toBe(true);
  });
  it.each([
    { why: '배율 1e-120(행렬식이 0으로 사라짐 — 전: 단위 행렬)', m: () => frameMatrix(f, 1e-120) },
    { why: '배율 1e120(행렬식이 무한 — 전: 0·NaN 행렬)', m: () => frameMatrix(f, 1e120) },
    { why: '0 행렬(전: 단위 행렬)', m: () => new Float64Array(16) },
    { why: '수가 아닌 칸(전: 단위 행렬)', m: () => frameMatrix({ ...f, x: [Number.NaN, 0, 0] }) },
  ])('$why → null', ({ m }) => {
    expect(invert(m())).toBeNull();
  });
});

describe('역행렬이 특이한 배치를 단위로 놓아 말없이 그리지 않는다(406차)', () => {
  it('정상 대조: 사상 원천 배율 0.5 → 정육면체 a를 두 배로 (10, 0, 0)에(끝 x 12), 경고 0', () => {
    const s = stepToScene(mapped('0.5'));
    expect(s.meshes).toHaveLength(2);
    expect(partWarnings(s)).toEqual([]);
    expect(s.bounds!.max[0]).toBeCloseTo(12, 6);
  });

  it.each([
    { scale: '1.E-120', why: '행렬식 0(전: 단위로 보고 배율 1로 (10, 0, 0)에 말없이)' },
    { scale: '1.E120', why: '행렬식 무한(전에도 역행렬 끝 칸이 NaN이라 좌표 검사가 뺐다 — 같은 셈 그대로인지 대조)' },
  ])('사상 원천 배율 $scale — $why: 그 사상 항목만 빼고 「읽지 못해 뺀 부분 1곳」, 멀쩡한 b는 그대로', ({ scale }) => {
    const s = stepToScene(mapped(scale));
    expect(s.meshes).toHaveLength(1);
    expect(partWarnings(s)).toEqual([PART]);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
    expect(s.bounds!.max[0]).toBeCloseTo(6, 6);
  });

  it('정상 대조: 조립 자리 자식 쪽 배율 0.5 → a를 두 배로 (10, 0, 0)에(끝 x 12), 경고 0', () => {
    const s = stepToScene(asm('0.5'));
    expect(s.meshes).toHaveLength(2);
    expect(partWarnings(s)).toEqual([]);
    expect(s.bounds!.max[0]).toBeCloseTo(12, 6);
  });

  it('조립 자리 자식 쪽 배율 1.E-120(전: 단위로 보고 부모 자리에 배율 1로 말없이): 그 자리 형상만 빼고 「읽지 못해 뺀 부분 1곳」, 마디 이름은 남음', () => {
    const s = stepToScene(asm('1.E-120'));
    expect(s.meshes).toHaveLength(1);
    expect(partWarnings(s)).toEqual([PART]);
    expect(s.bounds!.max[0]).toBeCloseTo(6, 6);
    const kids = meta(s).products[0]!.children;
    expect(kids.map((k) => k.name)).toEqual(['a', 'b']);
    expect(kids[0]!.meshIds).toEqual([]);
  });
});

/** 읽지 못한 자리를 단위 변환으로 채울 수 있는 줄 — 남겨도 되는 것은 자리 값을 주지 않은 꼴뿐(줄마다 까닭) */
const ALLOW: { file: string; has: string; why: string }[] = [
  { file: 'src/scene.ts', has: 'if (!nauoRel.has(nauo)) return identity();', why: '자리 변환 관계가 없는 조립 쓰임 — 자리 값을 주지 않은 것(405차 판단, 옛 동작)' },
  { file: 'src/scene.ts', has: 'if (rel.parts ? !rwt : rel.args.length < 5) return identity();', why: '변환 부분이 없는 표현 관계(같은 좌표) — 자리 값을 주지 않은 것(405차 판단)' },
  {
    file: 'src/scene.ts',
    has: '(pd && pdWorld.get(pd)) || identity()',
    why: '제도 모형이 어느 제품에도 이어지지 않음(pd 0 — 값을 주지 않은 것, 단일 부품이면 맞음)·읽지 못한 자리 아래 제품은 lostHere로 먼저 null(405차)',
  },
  { file: 'src/compareparts.ts', has: 'const toNow = G?.D ?? identity();', why: '두 판 사이의 전체 옮김이 없음 — 읽지 못한 자리가 아니라 옮기지 않은 것(566차)' },
  { file: 'src/compareparts.ts', has: 'const D = mul(b.frame, invert(a.frame) ?? identity());', why: '부품의 놓인 자리는 장면이 이미 그린 것이라 뒤집힌다 — 못 뒤집는 자리의 부품은 장면에 없다(405차). 견줌 값에만 쓴다(566차)' },
  { file: 'src/compareparts.ts', has: 'const movesOf = ({ a, b, motion }: Pair): M4[] => [...(motion ? [motion.D] : []), identity(), mul(b.frame, invert(a.frame) ?? identity())];', why: '〃 — 앞 모양을 겹쳐 볼 후보 자리의 하나라, 틀려도 겹치는 면이 모자라 쓰이지 않는다(567차, 568차에 한 함수로 모음)' },
  { file: 'src/compareparts.ts', has: 'T: p.doubt?.T ?? p.skin?.T ?? p.diff?.T ?? at(p.motion?.D ?? identity())', why: '옮긴 자리가 없음 — 읽지 못한 자리가 아니라 제자리(568차)' },
  { file: 'src/compareparts.ts', has: 'const places = [mul(back, a.pose), mul(mul(back, mul(b.frame, invert(a.frame) ?? identity())), a.pose)];', why: '〃 — 삼각형 겉을 겹쳐 볼 후보 자리의 하나라, 틀려도 두 겉이 벌어져 쓰이지 않는다(569차)' },
  { file: 'src/app/comparejob.ts', has: 'matrix: mul(base, mesh.matrix ?? identity())', why: '행렬이 없는 그물은 장면 좌표에 바로 적힌 것 — 읽지 못한 자리의 부품은 장면에 없다(570차)' },
  { file: 'src/facediff.ts', has: 'const world = seats[0] ?? identity();', why: '돌림을 찾을 때 가까운 것을 앞에 둘 자리 — 줄마다 자리가 하나는 있어 비지 않고, 비어도 찾는 차례만 바뀐다(567차)' },
];

describe('단위 변환으로 채우는 줄 허용 목록(406차 재발 막기)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  const root = join(__dirname, '../..');
  it('src의 `return identity()`·`?? identity()`·`|| identity()` 줄은 모두 허용 목록에 있고, 목록의 줄은 저마다 한 번씩 있다(math.ts invert는 0)', () => {
    const hits = new Map<number, number>();
    const bad: string[] = [];
    for (const file of walk(join(root, 'src'))) {
      const rel = relative(root, file).split('\\').join('/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!/return identity\(\)|\?\? identity\(\)|\|\| identity\(\)/.test(line)) return;
          const k = ALLOW.findIndex((a) => a.file === rel && line.includes(a.has));
          if (k < 0) bad.push(`${rel}:${i + 1}: ${line.trim()}`);
          else hits.set(k, (hits.get(k) ?? 0) + 1);
        });
    }
    expect(bad).toEqual([]);
    expect(ALLOW.map((_, k) => hits.get(k) ?? 0)).toEqual(ALLOW.map(() => 1));
    expect(ALLOW.every((a) => a.why.length > 0)).toBe(true);
  });
});
