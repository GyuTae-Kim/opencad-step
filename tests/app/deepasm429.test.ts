/**
 * 429차: 조립 깊이 상한(32단)을 넘는 부품 — README 406차 남은 일 「제도 모형이 이어진 제품을 깊이 32 · 장면 한도로 방문하지 못하면 그 PMI를
 * 원점에 놓습니다(그 부품 형상도 그리지 않는 한도 길, 셈 필요)」.
 * 전: scene.ts `visitPd`·`visitRep`가 깊이 32를 넘으면 경고 없이 돌아가 그 아래 부품·표현이 말없이 빠졌고, 그 부품의 PMI는 놓인 자리
 * (`pdWorld`)가 없어 `identity()`(원점)에 그려졌다. 형상이 그 깊은 부품뿐이면 그물 하나가 그려졌다(대체 길 — 제품 구조 밖 형상·표현 밖
 * 입체 — 이 자리 변환 없이 그림, 어느 길인지는 코드 읽기).
 * 고치기 전 코드로 돌려 봄: 11개 중 5 실패(33단 두 사슬의 경고 · PMI 원점 · 깊은 부품만 · 재발 막기 줄). 34단 PMI · 사상 항목 사슬 깊은 형상만
 * 줄은 고친 뒤 더함(고치기 전 코드로는 안 돌림).
 * 후: 깊이 상한에서 멈춘 자리를 세어 「조립 깊이가 32단을 넘는 자리 N곳은 놓지 않았다(형상·PMI)」로 알리고, 그 부품의 PMI는 원점에
 * 그리지 않고 같은 셈에 넣는다. 32단은 그대로 다 그린다(대조).
 * 재발 막기: scene.ts의 `depth > 32` 줄은 깊이를 세는 두 줄과 405차 마디만 만드는 길(이미 「읽지 못해 뺀 부분」으로 셈)뿐이어야 한다.
 * (나) 428차 다듬기 길(꺾임 선 법선 · 꺾임 선 나눔 · 배율 표본 비킴)이 424차 꺾은선 돌출 곡면 위 면에도 걸리는지 — 삼각형 수 상한 · 넓이.
 * 함수 단위·작은 합성 입력(정육면체 둘·면 하나) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
type Via = 'nauo' | 'mapped';

const DEEP = (n: number): string => `조립 깊이가 32단을 넘는 자리 ${n}곳은 놓지 않았다(형상·PMI)`;
const NOTHING = '그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)';
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;

/**
 * 조립 asm: 부품 b(정육면체 1)를 x −3~−2에 + 깊이 leaf단 사슬 맨 아래 부품 leaf(정육면체 1) — 층마다 (1, 0, 0) 옮김이라 leaf는 x leaf~leaf+1.
 * via nauo면 제품 사슬(NAUO + 자리 변환 관계), mapped면 한 제품 안 사상 항목(MAPPED_ITEM) 사슬. pmi면 leaf 제품에 PMI 선 하나((0, −2, 0)–(1, −2, 0))
 */
function chain(leaf: number, via: Via, opts: { pmi?: boolean; sibling?: boolean } = {}): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const sib = opts.sibling !== false;
  if (via === 'nauo') {
    const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
    if (sib) w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), w.ax2([-3, 0, 0]), 'b');
    let parent = root;
    for (let k = 1; k < leaf; k++) {
      const c = w.product(`c${k}`, [], ctx, 'SHAPE_REPRESENTATION');
      w.place(parent, c, w.ax2([1, 0, 0]), `c${k}`);
      parent = c;
    }
    const lf = w.product('leaf', [cube(w, 1, [0, 0, 0], 'leaf').solid], ctx);
    w.place(parent, lf, w.ax2([1, 0, 0]), 'leaf');
    if (opts.pmi) {
      const pl = w.add('POLYLINE', `'',(#${w.pt([0, -2, 0])},#${w.pt([1, -2, 0])})`);
      const occ = w.add('ANNOTATION_CURVE_OCCURRENCE', `'dim',(),#${pl}`);
      const dm = w.add('DRAUGHTING_MODEL', `'pmi model',(#${occ}),#${ctx}`);
      w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${dm},#${lf.rep}`);
    }
  } else {
    let belowO = w.ax2([0, 0, 0]);
    let below = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'leaf',(#${cube(w, 1, [0, 0, 0], 'leaf').solid},#${belowO}),#${ctx}`);
    const mapped = (): number => w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${belowO},#${below}`)},#${w.ax2([1, 0, 0])}`);
    for (let k = leaf - 1; k >= 1; k--) {
      const o = w.ax2([0, 0, 0]);
      const mi = mapped();
      below = w.add('SHAPE_REPRESENTATION', `'r${k}',(#${mi},#${o}),#${ctx}`);
      belowO = o;
    }
    const items = [mapped()];
    if (sib) items.unshift(cube(w, 1, [-3, 0, 0], 'b').solid);
    w.product('asm', items, ctx, 'SHAPE_REPRESENTATION');
  }
  return w.bytes();
}

interface DeepCase {
  what: string;
  via: Via;
  leaf: number;
  meshes: number;
  maxX: number;
  warnings: string[];
}

const DEEP_CASES: DeepCase[] = [
  { what: '제품 사슬 32단 — 대조: 맨 아래 부품도 그 자리(x 32~33)에, 경고 0', via: 'nauo', leaf: 32, meshes: 2, maxX: 33, warnings: [] },
  { what: '제품 사슬 33단 — 맨 아래 부품은 빼고 깊이 경고 1곳', via: 'nauo', leaf: 33, meshes: 1, maxX: -2, warnings: [DEEP(1)] },
  { what: '사상 항목 사슬 32단 — 대조: 맨 아래 표현도 그 자리(x 32~33)에, 경고 0', via: 'mapped', leaf: 32, meshes: 2, maxX: 33, warnings: [] },
  { what: '사상 항목 사슬 33단 — 맨 아래 표현은 빼고 깊이 경고 1곳', via: 'mapped', leaf: 33, meshes: 1, maxX: -2, warnings: [DEEP(1)] },
];

/**
 * 형상이 깊은 부품뿐인 조립 — 고치기 전 제품 사슬은 원점에 그물 하나를 그렸다(시험으로 봄). 사상 항목 사슬 줄은 고친 뒤에 더해
 * 고치기 전 코드로는 돌리지 않았다(표현 밖 입체 길이 그릴 것으로 봄 — 코드 읽기)
 */
const ONLY_DEEP: { what: string; via: Via }[] = [
  { what: '제품 사슬', via: 'nauo' },
  { what: '사상 항목 사슬', via: 'mapped' },
];

describe('조립 깊이 32단을 넘는 부품은 말없이 빼지 않고 알린다(429차)', () => {
  it.each(DEEP_CASES)('$what', (c) => {
    const s = stepToScene(chain(c.leaf, c.via));
    expect(s.meshes).toHaveLength(c.meshes);
    expect(s.bounds!.max[0]).toBeCloseTo(c.maxX, 6);
    expect(s.warnings ?? []).toEqual(c.warnings);
  });

  it('PMI: 32단 부품의 주석은 그 자리(x 32~33)에 — 33단 부품의 주석은 원점에 그리지 않고 깊이 경고에 센다(부품 + 주석 2곳)', () => {
    const ok = stepToScene(chain(32, 'nauo', { pmi: true }));
    expect(meta(ok).pmi?.presentations ?? []).toHaveLength(1);
    const l = ok.lines.find((x) => x.id === meta(ok).pmi!.presentations[0]!.id)!;
    const ox = l.origin?.[0] ?? 0;
    expect([l.positions[0]! + ox, l.positions[3]! + ox]).toEqual([32, 33]);
    expect(ok.warnings ?? []).toEqual([]);
    const s = stepToScene(chain(33, 'nauo', { pmi: true }));
    expect(meta(s).pmi?.presentations ?? []).toHaveLength(0);
    expect(s.warnings ?? []).toEqual([DEEP(2)]);
    // 34단: 멈춘 곳(c33) 아래 부품의 주석도 — 멈춘 제품 정의만이 아니라 그 아래 제품 정의까지 원점에 놓지 않는다
    const s34 = stepToScene(chain(34, 'nauo', { pmi: true }));
    expect(meta(s34).pmi?.presentations ?? []).toHaveLength(0);
    expect(s34.warnings ?? []).toEqual([DEEP(2)]);
  });

  it.each(ONLY_DEEP)('깊은 형상만 있는 $what 33단: 맨 아래 형상을 제품 구조 밖 · 표현 밖 형상으로 원점에 그리지 않는다', (c) => {
    const s = stepToScene(chain(33, c.via, { sibling: false }));
    expect(s.meshes).toHaveLength(0);
    expect(s.warnings ?? []).toEqual([DEEP(1), NOTHING]);
  });
});

describe('깊이 상한 줄(429차 재발 막기)', () => {
  it('scene.ts의 `depth > 32`는 깊이를 세는 두 줄과 405차 마디만 만드는 길뿐이다', () => {
    const src = readFileSync(join(__dirname, '../../src/scene.ts'), 'utf8');
    const lines = src
      .split('\n')
      .filter((l) => l.includes('depth > 32'))
      .map((l) => l.trim());
    expect(lines).toEqual(['if (depth > 32) {', 'if (path.has(pd) || depth > 32) return;', 'if (depth > 32) {']);
  });
});

/* (나) 428차 다듬기 길이 424차 꺾은선 돌출 곡면 위 면(평면 z = 0 안의 꺾임)에 걸릴 때 — 삼각형 수 상한 · 넓이 */

/** 면 하나를 열린 껍질로 감싼 파일 */
function oneFace(face: (w: StepText) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const shell = w.add('OPEN_SHELL', `'',(#${face(w)})`);
  w.product('face', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 꺾임 하나 x = 2((0,0,0)→(2,1,0) → (5,1,0)), 끝 토막은 평면 z = 0 밖(424차 BENT) */
const BENT: P[] = [
  [0, 0, 0],
  [2, 1, 0],
  [5, 1, 0],
  [5, 1, 3],
];
/** 꺾임 둘 x = 2·4(지그재그, 424차 ZIGZAG) */
const ZIGZAG: P[] = [
  [0, 0, 0],
  [2, 1, 0],
  [4, 0, 0],
  [6, 1, 0],
  [6, 1, 3],
];

interface FoldCase {
  what: string;
  curve: P[];
  /** 면 꼭짓점(+z에서 반시계, 평면 z = 0) */
  pts: P[];
  area: number;
  /** 삼각형 수 상한(정확한 수는 다듬기 바뀜에 흔들려 단언하지 않음) */
  maxTris: number;
}

const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [
  [x0, y0, 0],
  [x1, y0, 0],
  [x1, y1, 0],
  [x0, y1, 0],
];

const FOLD_CASES: FoldCase[] = [
  { what: '꺾임 하나 · 사각 (0,1)~(4,2.5)', curve: BENT, pts: rect(0, 1, 4, 2.5), area: 6, maxTris: 16 },
  {
    what: '꺾임 하나 · 마름모(비스듬한 변 둘이 꺾임을 가로지름)',
    curve: BENT,
    pts: [
      [2.5, 1, 0],
      [4, 2, 0],
      [2.5, 3, 0],
      [1, 2, 0],
    ],
    area: 3,
    maxTris: 16,
  },
  { what: '꺾임 둘 · 사각 (1,1.5)~(5,3)', curve: ZIGZAG, pts: rect(1, 1.5, 5, 3), area: 6, maxTris: 16 },
  { what: '대조 — 꺾임을 안 가로지르는 한 띠 위 사각 (2.5,1.5)~(4.5,2.5)', curve: BENT, pts: rect(2.5, 1.5, 4.5, 2.5), area: 2, maxTris: 16 },
];

const foldScene = (c: FoldCase): Scene3d =>
  stepToScene(
    oneFace((w) => {
      const curve = w.add('POLYLINE', `'',(${c.curve.map((p) => `#${w.pt(p)}`).join(',')})`);
      const surf = w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${curve},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);
      const vs = c.pts.map((p) => w.vertex(p));
      const oes = c.pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % c.pts.length]!, w.line(p, c.pts[(i + 1) % c.pts.length]!)), true));
      return w.face([w.bound(w.loop(oes))], surf, true);
    }),
  );

function trisAndArea(s: Scene3d): { tris: number; area: number } {
  let tris = 0;
  let area = 0;
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    for (let k = 0; k + 2 < I.length; k += 3) {
      const [a, b, c] = [I[k]! * 3, I[k + 1]! * 3, I[k + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      tris++;
    }
  }
  return { tris, area };
}

describe('(나) 428차 다듬기 길 — 424차 꺾은선 돌출 곡면 위 면의 삼각형 수 · 넓이(429차 셈)', () => {
  it.each(FOLD_CASES)('$what', (c) => {
    const s = foldScene(c);
    const { tris, area } = trisAndArea(s);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(c.maxTris);
    expect(Math.abs(area - c.area)).toBeLessThanOrEqual(0.02 * c.area);
    expect(s.warnings ?? []).toEqual([]);
  });
});
