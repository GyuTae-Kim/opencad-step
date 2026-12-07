/**
 * 405차: 조립 자리(NAUO) 변환을 읽지 못하면 하위 조립을 부모 원점에 말없이 그리지 않는다(403차 사상 항목 꼴의 조립 쪽 — README 403차 남은 일).
 * 전: scene.ts `nauoTransform`이 자리 변환 관계(CONTEXT_DEPENDENT_SHAPE_REPRESENTATION)의 표현 관계·변환 연산자 참조가 끊기거나
 * ITEM_DEFINED_TRANSFORMATION 배치·변환 연산자 배치를 읽지 못하면 `identity()`로 놓아 부품이 부모 원점에 경고 없이 그려졌고,
 * 그 부품의 PMI도 놓인 자리가 없어 `identity()`(원점)에 그려졌다.
 * 후: 모델 트리 마디(이름 — 하위 마디 포함)는 남기고 그 자리의 형상·PMI만 빼서 「읽지 못해 뺀 부분」에 센다.
 * 자리 변환 관계가 없는 쓰임·변환 부분이 없는 표현 관계(같은 좌표)는 옛 동작 그대로 단위 변환(경고 0).
 * 재발 막기: nauoTransform 안의 `identity()`는 그 두 꼴뿐이어야 한다(읽지 못한 값을 단위 변환으로 채우는 줄이 다시 들어오지 않게).
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../../src/index';
import { cube, StepText } from '../stepText';

const PART = (n: number): string => `읽지 못해 뺀 부분 ${n}곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)`;
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const partWarnings = (s: Scene3d): string[] => (s.warnings ?? []).filter((x) => x.startsWith('읽지 못해 뺀 부분'));

type Slot = 'none' | 'noCdsr' | 'noRwt' | 'relRef' | 'opRef' | 'idtChild' | 'idtParent' | 'cto';

/**
 * 조립 asm: 부품 a를 (10, 0, 0)에(자리 변환을 slot 꼴로 망가뜨림) + 부품 b를 (5, 0, 0)에 그대로.
 * pmi면 a에 PMI 선 하나((0, -2, 0)–(1, -2, 0)), sub면 a가 하위 조립(그 안 부품 c를 (0, 0, 2)에)
 */
function asm(slot: Slot, opts: { pmi?: boolean; sub?: boolean } = {}): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const atA = w.ax2([10, 0, 0]);
  const atB = w.ax2([5, 0, 0]);
  const root = w.product('asm', [atA, atB], ctx, 'SHAPE_REPRESENTATION');
  const atC = w.ax2([0, 0, 2]);
  const a = opts.sub ? w.product('a', [atC], ctx, 'SHAPE_REPRESENTATION') : w.product('a', [cube(w, 1).solid], ctx);
  if (opts.sub) w.place(a, w.product('c', [cube(w, 1, [0, 0, 0], 'c').solid], ctx), atC, 'c');
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const lost = (): number => w.add('AXIS2_PLACEMENT_3D', `'',#99999,$,$`);
  const idt = (i1: number, i2: number): number => w.add('ITEM_DEFINED_TRANSFORMATION', `'','',#${i1},#${i2}`);
  if (slot !== 'noCdsr') {
    let rel = 99999;
    if (slot === 'noRwt') rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
    else if (slot !== 'relRef') {
      const op =
        slot === 'opRef'
          ? 99999
          : slot === 'idtChild'
            ? idt(lost(), atA)
            : slot === 'idtParent'
              ? idt(a.origin, lost())
              : slot === 'cto'
                ? w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#99999,1.,#${w.dir([0, 0, 1])}`)
                : idt(a.origin, atA);
      rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
    }
    w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  }
  w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), atB, 'b');
  if (opts.pmi) {
    const pl = w.add('POLYLINE', `'',(#${w.pt([0, -2, 0])},#${w.pt([1, -2, 0])})`);
    const occ = w.add('ANNOTATION_CURVE_OCCURRENCE', `'dim',(),#${pl}`);
    const dm = w.add('DRAUGHTING_MODEL', `'pmi model',(#${occ}),#${ctx}`);
    w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${dm},#${a.rep}`);
  }
  return w.bytes();
}

describe('조립 자리(NAUO) 변환을 읽지 못하면 부모 원점에 말없이 그리지 않는다(405차)', () => {
  it('정상 대조: a를 (10, 0, 0)에 그리고 경고 0', () => {
    const s = stepToScene(asm('none'));
    expect(s.meshes).toHaveLength(2);
    expect(partWarnings(s)).toEqual([]);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
    expect(s.bounds!.max[0]).toBeCloseTo(11, 6);
  });

  it.each([
    { slot: 'noCdsr', why: '자리 변환 관계가 없는 쓰임' },
    { slot: 'noRwt', why: '변환 부분이 없는 표현 관계(같은 좌표)' },
  ] satisfies { slot: Slot; why: string }[])('옛 동작 그대로 $slot — $why: 단위 변환(부모 원점)에 그리고 경고 0', ({ slot }) => {
    const s = stepToScene(asm(slot));
    expect(s.meshes).toHaveLength(2);
    expect(partWarnings(s)).toEqual([]);
    expect(s.bounds!.min[0]).toBeCloseTo(0, 6);
  });

  it.each([
    { slot: 'relRef', why: '자리 변환 관계의 표현 관계 참조가 끊김' },
    { slot: 'opRef', why: '표현 관계의 변환 연산자 참조가 끊김' },
    { slot: 'idtChild', why: 'ITEM_DEFINED_TRANSFORMATION 자식 쪽 배치의 원점 참조가 끊김' },
    { slot: 'idtParent', why: 'ITEM_DEFINED_TRANSFORMATION 부모 쪽 배치의 원점 참조가 끊김' },
    { slot: 'cto', why: '변환 연산자(CARTESIAN_TRANSFORMATION_OPERATOR_3D) local_origin 참조가 끊김' },
  ] satisfies { slot: Slot; why: string }[])('$slot — $why(전: 부모 원점에 말없이): 그 자리 형상만 빼고 「읽지 못해 뺀 부분 1곳」, 마디 이름은 남음', ({ slot }) => {
    const s = stepToScene(asm(slot));
    expect(s.meshes).toHaveLength(1);
    expect(partWarnings(s)).toEqual([PART(1)]);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
    expect(s.bounds!.max[0]).toBeCloseTo(6, 6);
    const kids = meta(s).products[0]!.children;
    expect(kids.map((k) => k.name)).toEqual(['a', 'b']);
    expect(kids[0]!.meshIds).toEqual([]);
  });

  it('하위 조립: 자리를 읽지 못하면 그 아래 마디 이름(c)은 남고 형상은 빠진다 — 정상 대조는 c를 (10, 0, 2)에', () => {
    const ok = stepToScene(asm('none', { sub: true }));
    expect(ok.meshes).toHaveLength(2);
    expect(ok.bounds!.max[2]).toBeCloseTo(3, 6);
    const s = stepToScene(asm('relRef', { sub: true }));
    expect(s.meshes).toHaveLength(1);
    expect(partWarnings(s)).toEqual([PART(1)]);
    const a = meta(s).products[0]!.children[0]!;
    expect(a.name).toBe('a');
    expect(a.children.map((k) => k.name)).toEqual(['c']);
    expect(a.children[0]!.meshIds).toEqual([]);
  });

  it('PMI: 자리를 읽지 못한 부품의 주석은 원점에 그리지 않고 센다(전: 원점에 말없이) — 정상 대조는 부품 자리(+10)에', () => {
    const ok = stepToScene(asm('none', { pmi: true }));
    expect(meta(ok).pmi?.presentations ?? []).toHaveLength(1);
    const l = ok.lines.find((x) => x.id === meta(ok).pmi!.presentations[0]!.id)!;
    const ox = l.origin?.[0] ?? 0;
    expect([l.positions[0]! + ox, l.positions[3]! + ox]).toEqual([10, 11]);
    expect(partWarnings(ok)).toEqual([]);
    const s = stepToScene(asm('relRef', { pmi: true }));
    expect(meta(s).pmi?.presentations ?? []).toHaveLength(0);
    expect(partWarnings(s)).toEqual([PART(2)]);
  });
});

describe('nauoTransform 단위 변환 줄(405차 재발 막기)', () => {
  it('nauoTransform 안의 `identity()`는 자리 값을 주지 않은 두 꼴(자리 변환 관계 없음·변환 부분 없음)뿐이다', () => {
    const src = readFileSync(join(__dirname, '../../src/scene.ts'), 'utf8');
    const start = src.indexOf('const nauoTransform = ');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n  };\n', start));
    const lines = body.split('\n').filter((l) => l.includes('identity()'));
    expect(lines.map((l) => l.trim())).toEqual(['if (!nauoRel.has(nauo)) return identity();', 'if (rel.parts ? !rwt : rel.args.length < 5) return identity();']);
  });
});
