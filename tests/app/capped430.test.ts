/**
 * 430차: 장면 한도(`MAX_PLACEMENTS` 25만 자리)로 방문하지 못한 부품의 PMI · 저장된 보기 — 429차 남은 일 (1).
 * 전: scene.ts `visitPd`가 한도에서 자식 고리를 끊으면 남은 부품은 놓인 자리(`pdWorld`)가 없어, 그 부품에 딸린 제도 모형의 주석 · 저장된
 * 보기가 `identity()`(원점)에 놓였다. 형상이 모두 한도 밖이면(그물 0) 표현 밖 홀로 있는 입체 길이 그 입체를 원점에 그렸다.
 * 고치기 전 코드로 돌려 봄(한도 줄이 둘이던 6줄 판): 6개 중 4 실패 — 곁 부품 있는 한도 줄은 주석 1개를 그렸고(0 기대), 형상이 맨 뒤
 * 부품뿐인 한도 줄은 그물 1개를 그렸다(0 기대), 재발 막기 둘. 곁 부품 있는 한도 줄은 시간(줄마다 약 1.6초)으로 뺐다 — 남은 한도 줄이
 * 주석 · 보기 · 형상 셋을 함께 본다. 보기가 원점에 놓이는 것은 같은 `place()` 길(코드 읽기 — 고치기 전 시험이 앞 단언에서 멈춰 안 봄).
 * 후: 한도에서 멈춘 조립 아래 부품의 주석 · 보기는 원점에 놓지 않고 기존 장면 한도 경고에 든다(새 원문 0), 한도에 걸린 파일은 홀로 있는
 * 입체 길을 타지 않는다. 한도 안 조립은 그대로 그 자리에 놓는다(대조).
 * 작은 합성 입력: 형상 없는 하위 조립을 층마다 8벌씩 쌓고 그 뒤 부품 하나(정육면체 1 · x 10에 놓음). 608차: 한도를 작게 넘겨 3층으로 본다(전에는 25만을 넘기려고 6층 — 자리 약 60만).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

/** 뿌리 1 + 쌓은 것 1 + 8 + 64 + 512 + 끝의 부품 1 */
const CAPPED = expect.stringMatching(/^조립 자리가 많아 587개 가운데 앞의 \d+개만 놓았다\(같은 하위 조립을 층마다 거듭 쓴 파일일 수 있음\)$/) as unknown as string;
const LIMIT = 500;
const NOTHING = '그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)';
const FAN = 8;
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;

/**
 * 조립 asm: (sibling이면) 부품 b(정육면체 1)를 x −3에 → 형상 없는 하위 조립(층 layers, 층마다 FAN벌) → 부품 leaf(정육면체 1)를 x 10에.
 * leaf 제품에 PMI 선 하나((0, −2, 0)–(1, −2, 0))와 그 제도 모형의 저장된 보기 하나(카메라 (0.5, 0.5, 5), 보기 창 2 × 2 가운데)
 */
function capAsm(layers: number, sibling: boolean): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
  if (sibling) w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), w.ax2([-3, 0, 0]), 'b');
  let sub = w.product('e', [], ctx, 'SHAPE_REPRESENTATION');
  for (let d = 0; d < layers; d++) {
    const p = w.product(`p${d}`, [], ctx, 'SHAPE_REPRESENTATION');
    for (let j = 0; j < FAN; j++) w.place(p, sub, w.ax2([0, 0, 0]), `u${d}_${j}`);
    sub = p;
  }
  w.place(root, sub, w.ax2([0, 0, 0]), 'big');
  const lf = w.product('leaf', [cube(w, 1, [0, 0, 0], 'leaf').solid], ctx);
  w.place(root, lf, w.ax2([10, 0, 0]), 'leaf');
  const pl = w.add('POLYLINE', `'',(#${w.pt([0, -2, 0])},#${w.pt([1, -2, 0])})`);
  const occ = w.add('ANNOTATION_CURVE_OCCURRENCE', `'dim',(),#${pl}`);
  const dm = w.add('DRAUGHTING_MODEL', `'pmi model',(#${occ}),#${ctx}`);
  w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${dm},#${lf.rep}`);
  const win2d = w.add('AXIS2_PLACEMENT_2D', `'',#${w.add('CARTESIAN_POINT', `'',(-1.,-1.)`)},#${w.add('DIRECTION', `'',(1.,0.)`)}`);
  const win = w.add('PLANAR_BOX', `'',2.,2.,#${win2d}`);
  const vol = w.add('VIEW_VOLUME', `.PARALLEL.,#${w.pt([0, 0, 5])},5.,5.,.F.,0.,.F.,.F.,#${win}`);
  const cam = w.add('CAMERA_MODEL_D3', `'top',#${w.ax2([0.5, 0.5, 5], [0, 0, 1], [1, 0, 0])},#${vol}`);
  w.add('CAMERA_USAGE', `#${cam},#${dm}`);
  return w.bytes();
}

interface CapCase {
  what: string;
  layers: number;
  sibling: boolean;
  meshes: number;
  /** PMI 선의 세계 x 두 끝(그리지 않으면 null) */
  pmiX: [number, number] | null;
  /** 저장된 보기가 남으면 그 목표 x의 아래 끝(맨 뒤 부품 자리 x 10 언저리), 빼면 null */
  viewMinX: number | null;
  warnings: string[];
}

const CAP_CASES: CapCase[] = [
  { what: '대조 — 한도 안(2층): 맨 뒤 부품 · 주석 · 보기는 그 자리(x 10~11)에, 경고 0', layers: 2, sibling: true, meshes: 2, pmiX: [10, 11], viewMinX: 9, warnings: [] },
  { what: '대조 — 형상이 맨 뒤 부품뿐 · 한도 안(2층): 그 자리에 그린다', layers: 2, sibling: false, meshes: 1, pmiX: [10, 11], viewMinX: 9, warnings: [] },
  {
    what: '형상이 맨 뒤 부품뿐 · 한도를 넘음(3층): 그 입체 · 주석 · 보기를 원점에 놓지 않고 장면 한도 경고에 든다',
    layers: 3,
    sibling: false,
    meshes: 0,
    pmiX: null,
    viewMinX: null,
    warnings: [CAPPED, NOTHING],
  },
];

describe('장면 한도로 놓지 못한 부품의 PMI · 저장된 보기 · 형상은 원점에 놓지 않는다(430차)', () => {
  it.each(CAP_CASES)('$what', (c) => {
    const s = stepToScene(capAsm(c.layers, c.sibling), { faceTable: false, props: false, placements: LIMIT });
    expect(s.meshes).toHaveLength(c.meshes);
    const pres = meta(s).pmi?.presentations ?? [];
    if (c.pmiX) {
      expect(pres).toHaveLength(1);
      const l = s.lines.find((x) => x.id === pres[0]!.id)!;
      const ox = l.origin?.[0] ?? 0;
      expect([l.positions[0]! + ox, l.positions[3]! + ox]).toEqual(c.pmiX);
    } else expect(pres).toHaveLength(0);
    const views = meta(s).pmi?.views ?? [];
    if (c.viewMinX !== null) {
      expect(views).toHaveLength(1);
      expect(views[0]!.target[0]).toBeGreaterThan(c.viewMinX);
    } else expect(views).toHaveLength(0);
    expect(s.warnings ?? []).toEqual(c.warnings);
  });
});

describe('한도 · 깊이 · 자리 못 읽음을 함께 보는 줄(430차 재발 막기)', () => {
  const src = readFileSync(join(__dirname, '../../src/scene.ts'), 'utf8');
  it('제도 모형 자리의 원점 대체 줄은 하나이고 자리 못 읽음 · 깊이 상한 · 장면 한도를 모두 본다', () => {
    const lines = src.split('\n').filter((l) => l.includes('pdWorld.get(pd)) || identity()'));
    expect(lines).toHaveLength(1);
    for (const k of ['lostHere', 'deepHere', 'capHere']) expect(lines[0]).toContain(k);
  });
  it('표현 밖 홀로 있는 입체 길은 깊이 상한과 장면 한도에 걸린 파일에서 타지 않는다', () => {
    expect(src).toContain('if (!meshSeq && !deepCut && !capped && !f.joined) {');
  });
});

/* (나) 429차 남은 일 (2): 자리 변환을 읽지 못한 쓰임 아래(405차 `visitLost` — 마디 이름만 만드는 길)가 깊이 32를 넘을 때 — 셈만 */

const PART1 = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

/** 조립 asm: 부품 b(정육면체 1)를 x −3에 + 자리 변환 관계가 끊긴 쓰임(405차 relRef 꼴) 아래 n단 사슬 c1 … c(n−1) → leaf(정육면체 1) */
function lostChain(n: number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), w.ax2([-3, 0, 0]), 'b');
  let parent = w.product('c1', [], ctx, 'SHAPE_REPRESENTATION');
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'c1','c1','',#${root.pd},#${parent.pd},$`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#99999,#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  for (let k = 2; k < n; k++) {
    const c = w.product(`c${k}`, [], ctx, 'SHAPE_REPRESENTATION');
    w.place(parent, c, w.ax2([0, 0, 0]), `c${k}`);
    parent = c;
  }
  w.place(parent, w.product('leaf', [cube(w, 1, [0, 0, 0], 'leaf').solid], ctx), w.ax2([0, 0, 0]), 'leaf');
  return w.bytes();
}

/** 제품 나무에서 사슬 마디(c1 … · leaf) 이름 수 */
function chainNames(nodes: StepMeta['products']): number {
  let n = 0;
  for (const x of nodes) n += (/^c\d+$|^leaf$/.test(x.name) ? 1 : 0) + chainNames(x.children);
  return n;
}

const LOST_CASES: { what: string; n: number; names: number }[] = [
  { what: '대조 — 32단: 사슬 마디 이름 32개가 모두 남는다', n: 32, names: 32 },
  { what: '35단: 깊이 32를 넘는 마디 2개(c34 · leaf)는 이름도 만들지 않는다 — 경고는 자리 못 읽음 1곳뿐(429차 남은 일 셈, 고치지 않음)', n: 35, names: 33 },
];

describe('(나) 자리 못 읽은 쓰임 아래 깊이 32를 넘는 마디 이름(430차 셈)', () => {
  it.each(LOST_CASES)('$what', (c) => {
    const s = stepToScene(lostChain(c.n), { faceTable: false, props: false });
    expect(chainNames(meta(s).products)).toBe(c.names);
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings ?? []).toEqual([PART1]);
  });
});
