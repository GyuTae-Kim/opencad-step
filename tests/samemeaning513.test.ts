/**
 * 513차(리드가 정한 주제 — 「뜻이 같으면 결과도 같아야 한다」로 해석기 결함 찾기): 같은 형상을 다른 꼴로 쓴 합성 STEP 글이 같은 장면으로 읽히는지 견준다.
 * 견주는 것: 그물 · 면 수, 못 그린 면, 경고, 닫힘, 삼각형 부피 · 넓이(1%), 질량 속성 부피(1e-6), 면 표 넓이(1e-4), 상자, 무게중심, 감김과 법선, 제품 나무, 색.
 * ① 한 면의 적는 꼴: 단위 · 각 단위 · same_sense · 모서리와 고리 방향 · 차례 · 배치 생략 · 곡선 꼴 · 곡면 꼴(해석 · 회전 · 돌출 · 유리 B-스플라인 · 자름 · 띄움) · 껍질 묶음
 * ② 축에 닿는 면(원뿔 꼭짓점 · 극점 · 축에 중심을 둔 원을 돌린 구 띠)을 회전 곡면 · 유리 B-스플라인으로
 * ③ 글 꼴: 번호 · 차례 · 빈칸 · 줄바꿈 · 주석 · 실수 꼴 · 복합 조각 차례 · DATA 구역 · 글자 이스케이프 · 스키마 이름
 * ④ 조립: 자리 변환을 부모 · 자식에 나눔 · 배치 짝 · 관계 차례 · 단위 섞음 · 사상 항목 · 좌표에 바로  ⑤ 다면체 넷  ⑥ 색을 다는 자리
 * ⑦ 원뿔 꼭짓점 둘레의 헛 다듬기(곡면 점을 구한 수).
 * 전(고치기 전 — 513차에 셈): 원뿔 옆면을 선을 돌린 회전 곡면으로 쓰면 면이 빠지고(한 바퀴 도는 경계 하나로는 닫을 수 없는 면), 축에 중심을 둔 원(호)을 돌린 구 조각은
 * 건너편까지 그려졌으며(구 띠 넓이 87.8 → 916), 극점에서 극점까지 가는 유리 B-스플라인 구 조각은 접혔다(반쪽 둘 부피 112.7 → 72.4). 밑 원 하나로 닫힌 원뿔 면은
 * 결과는 맞지만 버릴 삼각형을 30만 개까지 나눴다(면 하나에 0.5~1.9초).
 * 견준 짝에서 뺀 것: 2^32를 넘는 개체 번호(문법 오류로 셈).
 * 514차: 꼭짓점까지 가는 원뿔을 띄운 OFFSET_SURFACE(바탕 꼭짓점을 극점으로 써 접혔다) · 거꾸로 자른 쓸린 곡선과 u · v 가운데 하나만 거꾸로 자른
 * RECTANGULAR_TRIMMED_SURFACE(곡면 방향을 보지 않아 법선이 뒤집혔다)를 쓴 글을 고쳐(sameForms.ts offsetInward · reverseSwept · reverseTrim …) 견준다.
 * 519차: 크기만 다른 같은 모형(마이크로미터 파일 · 1,000배 큰 mm 파일)과 장면 단위(파일 단위의 갈래)를 견준다(⑩ · ⑪). 전에는 면 배율(tessellate.ts faceMetric)의
 * 길쭉함 제한 1:50이 라디안과 길이를 그대로 견줘, 수가 큰 파일은 원뿔 면이 26배 잘게 나뉘고 넓이 0.12%가 거꾸로 감겼다(다각선 꼴은 삼각형 29배 · 넓이 +13.7%).
 * 521차: 온 둘레로 자른 쓸린 원(거꾸로 2π → 0 · 바로 0 → 2π)과 크기만 다른 B-스플라인 모형을 견준다(⑫ · ⑬). 전에는 구 조각을 원 건너편으로 골라
 * 삼각형이 수십 배 · 넓이 3%가 거꾸로 감겼고(geometry.ts sweptMid), 걸음 한도와 딱 같은 간격이 반올림으로 갈려 삼각형 수가 단위마다 3.6%까지 달랐다(tessellate.ts refineMesh).
 * 522차: ⑬에 해석 곡면과 극점에 닿는 구 면을 더해 면마다 같은 수를 본다. 전에는 극선 점 수(걸음 각과 딱 같은 걸음 — tessellate.ts angleSteps)와 다듬기가 나눌 가장 긴 모서리
 * (이등변 삼각형의 같은 두 변 — refineMesh)가 1e-16 흔들림으로 갈려 한 파일의 같은 반쪽 구 면 둘이 654 · 702개 · 615 · 613개였고 단위마다도 달랐다.
 */
import { describe, expect, it, vi } from 'vitest';
import { stepToScene, type StepMeta } from '../src/index';
import { ConeSurface } from '../src/surfaces';
import { BASE, diff, type Form, type Got, type M, mulMM, offsetInward, offsetOutward, offsetTrimmed, PROFILE, PROJ, read as readOnce, reverseSwept, reverseTrim, rot, type Seg, turnedText, type Turn, VOLUME, Writer } from './sameForms';
import { cube, r, StepText, type P3 } from './stepText';

const TURNS: readonly Turn[] = ['seam', 'halves', 'quarters'];
/** 같은 글은 한 번만 읽는다(기준 글을 여러 시험이 함께 쓴다). 읽은 값은 고치지 않는다 */
const had = new Map<string, Got>();
const read = (text: string): Got => {
  let got = had.get(text);
  if (!got) had.set(text, (got = readOnce(text)));
  return got;
};
/** 다른 짝만 「이름: 다른 점」으로 */
const differ = (list: [string, string[]][]): string[] => list.filter(([, d]) => d.length).map(([n, d]) => `${n}: ${d.join(' ; ')}`);

describe('513차 ① 같은 회전체를 다른 꼴로', () => {
  const FORMS: [string, Partial<Form>, { open?: boolean }?][] = [
    ...(['cm', 'm', 'inch', 'foot'] as const).map((unit): [string, Partial<Form>] => [`단위 ${unit}`, { unit }]),
    ['각 단위 도', { deg: true }],
    ['인치 · 도', { unit: 'inch', deg: true, curve: 'trimParam' }],
    ['곡면 same_sense 거꾸로(축 반대)', { flipSurf: true }],
    ['곡선 거꾸로 · 모서리 same_sense .F.', { flipCurve: true }],
    ['모서리 시작 · 끝 바꿈', { flipEdge: true }],
    ['모서리 둘 다', { flipEdge: true, flipCurve: true }],
    ['고리 거꾸로 · 경계 방향 .F.', { flipBound: true }],
    ['구멍 경계 먼저', { swap: true }],
    ['고리를 둘째 모서리부터 · LINE 시작점 다름', { rotate: 1 }],
    ['고리를 넷째 모서리부터', { rotate: 3 }],
    ['배치 축 · 참조 방향 생략', { omit: true }],
    ['이음선 자리 30°', { phase: Math.PI / 6 }],
    ['FACE_SURFACE', { faceType: 'FACE_SURFACE' }],
    ['ORIENTED_CLOSED_SHELL', { wrap: 'orientedShell' }],
    ['빈 곳 없는 BREP_WITH_VOIDS', { wrap: 'voidsNone' }],
    ['SHELL_BASED_SURFACE_MODEL(닫힌 껍질)', { wrap: 'shells' }, { open: true }],
    ['SHELL_BASED_SURFACE_MODEL(열린 껍질)', { wrap: 'openShell' }, { open: true }],
    ['FACE_BASED_SURFACE_MODEL', { wrap: 'faceSet' }, { open: true }],
    ...(['nurbs', 'trimParam', 'trimPoint', 'surfaceCurve', 'composite', 'polyline'] as const).map((curve): [string, Partial<Form>] => [`곡선 ${curve}`, { curve }]),
    ['곡선 nurbs 거꾸로', { curve: 'nurbs', flipCurve: true }],
    ...(['revolve', 'nurbs', 'extrude', 'trimmed'] as const).flatMap((surf): [string, Partial<Form>][] => [
      [`곡면 ${surf}`, { surf }],
      [`곡면 ${surf} 거꾸로 · 곡선 nurbs`, { surf, flipSurf: true, curve: 'nurbs' }],
    ]),
    ['곡면 revolve 자른 곡선을 돌림', { surf: 'revolve', curve: 'trimParam' }],
    ['곡면 revolve · 축 생략 · 이음선 30°', { surf: 'revolve', omit: true, phase: Math.PI / 6 }],
    ['곡면 revolve 열린 껍질', { surf: 'revolve', wrap: 'openShell' }, { open: true }],
    // 띄운 곡면은 곡면 적분 대신 삼각형이라(massprops 시험) 정밀 부피는 보지 않는다
    ['곡면 offset', { surf: 'offset' }, { open: true }],
  ];
  it.each(TURNS)('%s', (turn) => {
    const ref = read(turnedText(PROFILE, { turn }));
    expect([ref.failed, ref.closed, ref.warnings, ref.faces]).toEqual([0, '닫힘', [], { seam: 10, halves: 17, quarters: 31 }[turn]]);
    expect(Math.abs(ref.exact / VOLUME - 1)).toBeLessThan(1e-12);
    expect(differ(FORMS.map(([n, f, o]) => [n, diff(ref, read(turnedText(PROFILE, { turn, ...f })), o)]))).toEqual([]);
  }, 60_000);
});

describe('513차 ② 축에 닿는 면을 회전 곡면 · 유리 B-스플라인으로', () => {
  const h = Math.sqrt(8);
  const BODY: Record<string, Seg[]> = {
    원뿔: [{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [0, 5] }],
    '거꾸로 선 원뿔': [{ a: [0, 0], b: [3, 5] }, { a: [3, 5], b: [0, 5] }],
    '꼭짓점 둘': [{ a: [0, 0], b: [3, 5] }, { a: [3, 5], b: [0, 8] }],
    '반쪽 구': [{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [0, 3], c: [0, 0] }],
    구: [{ a: [0, -3], b: [0, 3], c: [0, 0] }],
    '구 띠(극점 없음)': [{ a: [0, -1], b: [h, -1] }, { a: [h, -1], b: [h, 1], c: [0, 0] }, { a: [h, 1], b: [0, 1] }],
  };
  const FORMS = [['revolve', 'basic'], ['revolve', 'nurbs'], ['revolve', 'trimParam'], ['nurbs', 'basic'], ['nurbs', 'nurbs']] as const;
  /** 입체 · 둘레 나눔 · 꼴 · 뒤집음의 모든 조합(180) 가운데 절반: 네 축의 어느 셋을 골라도 짝이 모두 나온다 */
  const PLAN = Object.keys(BODY).flatMap((name, b) => TURNS.flatMap((turn, t) => FORMS.flatMap(([surf, curve], k) => [false, true].filter((_, f) => (b + t + k + f) % 2 === 0).map((flipSurf) => ({ name, turn, form: `${surf} ${curve}`, surf, curve, flipSurf })))));
  it('견주는 조합: 네 축 가운데 어느 셋을 골라도 짝이 모두 든다', () => {
    const axes = [Object.keys(BODY).length, TURNS.length, FORMS.length, 2];
    const at = PLAN.map((p) => [p.name, p.turn, p.form, p.flipSurf]);
    expect(at.length).toBe(90);
    for (let skip = 0; skip < 4; skip++) expect(new Set(at.map((x) => x.filter((_, i) => i !== skip).join())).size, `축 ${skip}을 뺀 셋`).toBe(axes.filter((_, i) => i !== skip).reduce((n, k) => n * k, 1));
  });
  it.each(Object.keys(BODY))('%s', (name) => {
    const p = BODY[name]!;
    const list: [string, string[]][] = [];
    for (const turn of TURNS) {
      const ref = read(turnedText(p, { turn }));
      expect([ref.failed, ref.closed, ref.warnings], turn).toEqual([0, '닫힘', []]);
      for (const { form, surf, curve, flipSurf } of PLAN.filter((x) => x.name === name && x.turn === turn))
        list.push([`${turn} ${form}${flipSurf ? ' 거꾸로' : ''}`, diff(ref, read(turnedText(p, { turn, surf, flipSurf, curve, phase: curve === 'nurbs' ? 0.5 : 0 })))]);
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);
});

// ───────────────────────── 글 꼴 ─────────────────────────

/** [머리(DATA; 까지), 개체 줄, 꼬리] */
const cut = (t: string): [string[], string[], string[]] => {
  const l = t.split('\n');
  const a = l.indexOf('DATA;') + 1;
  const b = l.indexOf('ENDSEC;', a);
  return [l.slice(0, a), l.slice(a, b), l.slice(b)];
};
/** 개체 줄마다, 문자열('…') 밖만 */
const each = (t: string, f: (x: string) => string): string => {
  const [h, d, e] = cut(t);
  return [...h, ...d.map((x) => x.split(/('(?:[^']|'')*')/).map((y, i) => (i & 1 ? y : f(y))).join('')), ...e].join('\n');
};
const ids = (t: string, f: (n: number, count: number) => string): string => each(t, (x) => x.replace(/#(\d+)/g, (_m, n: string) => `#${f(Number(n), cut(t)[1].length)}`));
const schema = (t: string, s: string): string => t.replace(/FILE_SCHEMA\(\(.*?\)\)/, `FILE_SCHEMA(('${s}'))`);
/** 복합 인스턴스의 조각(괄호 깊이 0) */
const partsOf = (b: string): string[] => {
  const out: string[] = [];
  let d = 0;
  let s = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] === '(') d++;
    else if (b[i] === ')' && --d === 0) {
      out.push(b.slice(s, i + 1).trim());
      s = i + 1;
    }
  }
  return out;
};
const TEXT: Record<string, (t: string) => string> = {
  '번호를 뒤집음': (t) => ids(t, (n, c) => String(c + 1 - n)),
  // 소수 1,000,003을 법으로 한 곱이라 겹치지 않는다
  '번호를 띄엄띄엄 뒤섞음': (t) => ids(t, (n) => String((n * 7919) % 1_000_003)),
  '큰 번호(40억)': (t) => ids(t, (n) => String(4_000_000_000 + n)),
  '번호 앞 0': (t) => ids(t, (n) => String(n).padStart(8, '0')),
  '개체 차례를 뒤집음(참조가 모두 앞을 가리킴)': (t) => {
    const [h, d, e] = cut(t);
    return [...h, ...d.reverse(), ...e].join('\n');
  },
  'CRLF': (t) => t.replace(/\n/g, '\r\n'),
  'CR': (t) => t.replace(/\n/g, '\r'),
  '줄바꿈 없음': (t) => t.replace(/\n/g, ''),
  '쉼표마다 줄바꿈': (t) => each(t, (x) => x.replace(/,/g, ',\r\n  ')),
  '기호마다 빈칸 · 탭': (t) => each(t, (x) => x.replace(/([(),=;])/g, ' $1\t')),
  '주석(안에 문장 · 따옴표 꼴)': (t) => each(t, (x) => `/* #1=CARTESIAN_POINT('x',(9.,9.,9.)); */${x.replace(/([(,=])/g, "$1/* it's */")}`),
  '실수를 지수 꼴로': (t) => each(t, (x) => x.replace(/(?<![#\w.])(-?\d+\.\d*)(?![\dE])/g, (m) => (Number(m) === 0 ? '0.E0' : Number(m).toExponential().replace(/^(-?\d)e/, '$1.e').replace('e', 'E')))),
  '양수에 + 부호 · 0.0E+00': (t) => each(t, (x) => x.replace(/(?<=[(,])(\d+\.\d*)/g, '+$1').replace(/(?<=[(,])\+0\.(?=[,)])/g, '0.0000000000000000E+00')),
  '좌표를 정수로': (t) => each(t, (x) => (/^#\d+=(CARTESIAN_POINT|DIRECTION)/.test(x) || /^,\(/.test(x) ? x.replace(/(\d+)\.(?=[,)])/g, '$1') : x)),
  '복합 조각 차례를 뒤집음': (t) => {
    const [h, d, e] = cut(t);
    return [...h, ...d.map((x) => x.replace(/^(#\d+=)\((.*)\);$/, (_m, n: string, b: string) => `${n}(${partsOf(b).reverse().join('\n')});`)), ...e].join('\n');
  },
  'DATA 구역 둘(제3판)': (t) => {
    const [h, d, e] = cut(t);
    const k = d.length >> 1;
    return [...h.slice(0, -1), "DATA('A',('AUTOMOTIVE_DESIGN'));", ...d.slice(0, k), 'ENDSEC;', "DATA('B',('AUTOMOTIVE_DESIGN'));", ...d.slice(k), ...e].join('\n');
  },
  '이름을 \\X2\\ · \\X\\로': (t) => t.replace(/'part'/g, "'\\X2\\00700061\\X0\\\\X\\72t'"),
  'AP203': (t) => schema(t, 'CONFIG_CONTROL_DESIGN'),
  'AP203 제2판': (t) => schema(t, 'AP203_CONFIGURATION_CONTROLLED_3D_DESIGN_OF_MECHANICAL_PARTS_AND_ASSEMBLIES_MIM_LF { 1 0 10303 403 2 1 2 }'),
  'AP242': (t) => schema(t, 'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF { 1 0 10303 442 1 1 4 }'),
};

// ───────────────────────── 조립 ─────────────────────────

const T1 = rot(2, 30, [40, 5, -3]);
const T2 = mulMM(rot(0, 90, [-30, 0, 12]), rot(2, 20));
const back = (m: M): M => {
  const R = [0, 1, 2].map((i) => [m.R[0][i]!, m.R[1][i]!, m.R[2][i]!]) as M['R'];
  return { R, t: [0, 1, 2].map((i) => -(R[i]![0]! * m.t[0] + R[i]![1]! * m.t[1] + R[i]![2]! * m.t[2])) as P3 };
};
const col = (m: M, j: number): P3 => [m.R[0][j]!, m.R[1][j]!, m.R[2][j]!];
/** 자리 변환을 AXIS2_PLACEMENT_3D로(k = 단위의 mm) */
const ax = (w: StepText, m: M, k = 1): number => w.ax2(m.t.map((x) => x / k) as P3, col(m, 2), col(m, 0));

/** 부품 하나를 두 자리에 놓은 조립을 적는 꼴 */
type Asm = 'direct' | 'origin' | 'swap' | 'two' | 'three' | 'inchPart' | 'inchAssembly' | 'metrePart';
function assembly(form: Asm): string {
  const W = new Writer({ ...BASE, turn: 'halves', unit: form === 'inchPart' ? 'inch' : form === 'metrePart' ? 'm' : 'mm' });
  const w = W.w;
  const c = W.context();
  const part = w.product('part', W.body(W.turned(PROFILE)), c);
  const own = form === 'inchAssembly' ? w.context('inch') : form === 'inchPart' || form === 'metrePart' ? w.context() : c;
  const sub = (name: string): ReturnType<StepText['product']> => w.product(name, [], own, 'SHAPE_REPRESENTATION');
  const root = sub('root');
  for (const [T, n] of [[T1, '1'], [T2, '2']] as const) {
    if (form === 'origin') {
      // 자식 쪽 배치가 원점이 아님(T = B·A⁻¹)
      const A = rot(0, 40, [3, 2, 1]);
      w.place(root, { ...part, origin: ax(w, A) }, ax(w, mulMM(T, A)), n);
    } else if (form === 'swap') {
      // 관계의 두 표현과 변환의 두 배치를 함께 바꿈
      const idt = w.add('ITEM_DEFINED_TRANSFORMATION', `'','',#${ax(w, T)},#${part.origin}`);
      const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${root.rep},#${part.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${idt}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
      const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'${n}','${n}','',#${root.pd},#${part.pd},$`);
      w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
    } else if (form === 'two' || form === 'three') {
      // 자리 변환을 하위 조립과 나눔
      const A = rot(1, 50, [7, -8, 9]);
      const s = sub(`s${n}`);
      w.place(root, s, ax(w, A), `s${n}`);
      const rest = mulMM(back(A), T);
      if (form === 'two') w.place(s, part, ax(w, rest), n);
      else {
        const B = rot(2, -70, [1, 2, 3]);
        const s2 = sub(`t${n}`);
        w.place(s, s2, ax(w, B), `t${n}`);
        w.place(s2, part, ax(w, mulMM(back(B), rest)), n);
      }
    } else w.place(root, part, ax(w, T, form === 'inchAssembly' ? 25.4 : 1), n);
  }
  return w.toString();
}
/** 같은 두 자리를 사상 항목으로(대상이 배치 · 변환 연산자), 또는 좌표에 바로 */
function flatAssembly(form: 'map' | 'operator' | 'baked'): string {
  if (form === 'baked') {
    const W = new Writer({ ...BASE, turn: 'halves', bake: T1 });
    const c = W.context();
    const a = W.body(W.turned(PROFILE));
    (W as { f: Form }).f = { ...W.f, bake: T2 };
    W.w.product('root', [...a, ...W.body(W.turned(PROFILE))], c);
    return W.w.toString();
  }
  const W = new Writer({ ...BASE, turn: 'halves' });
  const w = W.w;
  const c = W.context();
  const rep = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'part',(${W.body(W.turned(PROFILE)).map((x) => `#${x}`).join(',')},#${w.ax2([0, 0, 0])}),#${c}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const items = [T1, T2].map((T) => {
    const to = form === 'map' ? ax(w, T) : w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',#${w.dir(col(T, 0))},#${w.dir(col(T, 1))},#${w.pt(T.t)},1.,#${w.dir(col(T, 2))}`);
    return w.add('MAPPED_ITEM', `'',#${map},#${to}`);
  });
  w.product('root', items, c, 'SHAPE_REPRESENTATION');
  return w.toString();
}

describe('513차 ③ 글 꼴 · ④ 조립', () => {
  it('③ 유리 B-스플라인 부품과 조립 파일을 글 꼴마다', () => {
    const part = turnedText(PROFILE, { turn: 'halves', surf: 'nurbs', curve: 'nurbs' });
    const asm = assembly('direct');
    const [p0, a0] = [read(part), read(asm)];
    const list: [string, string[]][] = [];
    for (const [n, f] of Object.entries(TEXT)) {
      for (const t of [part, asm]) expect(f(t), n).not.toBe(t);
      list.push([`부품 ${n}`, diff(p0, read(f(part)))], [`조립 ${n}`, diff(a0, read(f(asm)), { tree: !n.startsWith('개체 차례') })]);
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);

  it('④ 자리 변환을 나누고 · 바꾸고 · 단위를 섞어도 같은 자리', () => {
    const ref = read(assembly('direct'));
    expect([ref.meshes, ref.tree, Math.abs(ref.exact / (2 * VOLUME) - 1) < 1e-9]).toEqual([2, ['root//0', ' part/1/1', ' part/2/1'], true]);
    const deep = (n: number): string[] => ['1', '2'].flatMap((k) => [...['s', 't'].slice(0, n).map((s, i) => `${' '.repeat(i + 1)}${s}${k}/${s}${k}/0`), `${' '.repeat(n + 1)}part/${k}/1`]);
    const list: [string, string[]][] = (['origin', 'swap', 'inchPart', 'inchAssembly', 'metrePart'] as const).map((f) => [f, diff(ref, read(assembly(f)))]);
    for (const [f, n] of [['two', 1], ['three', 2]] as const) {
      const g = read(assembly(f));
      list.push([f, diff(ref, g, { tree: false })]);
      expect(g.tree, f).toEqual(['root//0', ...deep(n)]);
    }
    for (const f of ['map', 'operator', 'baked'] as const) {
      const g = read(flatAssembly(f));
      list.push([f, diff(ref, g, { tree: false, faces: f !== 'baked' })]);
      expect(g.tree, f).toEqual(['root//2']);
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);
});

// ───────────────────────── 다면체 · 색 ─────────────────────────

const CORNER = (i: number): P3 => [i & 1 ? 10 : 0, i & 2 ? 10 : 0, i & 4 ? 10 : 0];
const QUADS: [number[], P3][] = [[[0, 2, 3, 1], [0, 0, -1]], [[4, 5, 7, 6], [0, 0, 1]], [[0, 1, 5, 4], [0, -1, 0]], [[2, 6, 7, 3], [0, 1, 0]], [[0, 4, 6, 2], [-1, 0, 0]], [[1, 3, 7, 5], [1, 0, 0]]];
function box(kind: 'edges' | 'face' | 'facePlane' | 'triangles'): string {
  const w = new StepText();
  const c = w.context();
  if (kind === 'edges') w.product('part', [cube(w, 10).solid], c);
  else if (kind === 'triangles') {
    const list = w.add('COORDINATES_LIST', `'',8,(${Array.from({ length: 8 }, (_, i) => `(${CORNER(i).map(r).join(',')})`).join(',')})`);
    const faces = QUADS.map(([q, n]) => w.add('TRIANGULATED_FACE', `'',#${list},8,((${n.map(r).join(',')})),$,(),((${q[0]! + 1},${q[1]! + 1},${q[2]! + 1}),(${q[0]! + 1},${q[2]! + 1},${q[3]! + 1}))`));
    w.product('part', [w.add('TESSELLATED_SOLID', `'body',(${faces.map((f) => `#${f}`).join(',')}),$`)], c, 'TESSELLATED_SHAPE_REPRESENTATION');
  } else {
    const p = Array.from({ length: 8 }, (_, i) => w.pt(CORNER(i)));
    const faces = QUADS.map(([q, n]) => {
      const b = w.bound(w.add('POLY_LOOP', `'',(${q.map((i) => `#${p[i]}`).join(',')})`));
      return kind === 'face' ? w.add('FACE', `'',(#${b})`) : w.add('FACE_SURFACE', `'',(#${b}),#${w.plane(CORNER(q[0]!), n, n[0] ? [0, 1, 0] : [1, 0, 0])},.T.`);
    });
    w.product('part', [w.add('FACETED_BREP', `'body',#${w.add('CLOSED_SHELL', `'',(${faces.map((f) => `#${f}`).join(',')})`)}`)], c, 'FACETED_BREP_SHAPE_REPRESENTATION');
  }
  return w.toString();
}
/** 빨간 정육면체 — 색을 다는 자리와 적는 꼴 */
type Paint = 'solid' | 'shell' | 'faces' | 'mapped' | 'solidAndFaces' | 'predefined' | 'front' | 'extraStyle' | 'mdgpr' | 'overriding' | 'overridingFaces' | 'overChain' | 'rendering' | 'byContext';
function painted(at: Paint): string {
  const w = new StepText();
  const c = w.context();
  const RED: P3 = [1, 0, 0];
  const front = at === 'front' ? w.raw(`/* 색이 형상보다 먼저 */COLOUR_RGB('',1.,0.,0.)`) : 0;
  const { solid, faces } = cube(w, 10);
  const style = (item: number, colour: number, side: string): number => {
    const area = w.add('SURFACE_STYLE_FILL_AREA', `#${w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${colour}`)})`)}`);
    const usage = w.add('SURFACE_STYLE_USAGE', `${side},#${w.add('SURFACE_SIDE_STYLE', `'',(#${area})`)}`);
    const line = at === 'extraStyle' ? `,#${w.add('CURVE_STYLE', `'',#${w.add('DRAUGHTING_PRE_DEFINED_CURVE_FONT', `'continuous'`)},POSITIVE_LENGTH_MEASURE(0.1),#${w.add('COLOUR_RGB', `'',0.,0.,0.`)}`)}` : '';
    return w.add('STYLED_ITEM', `'color',(#${w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${usage}${line})`)}),#${item}`);
  };
  /** 518차: 면 양식 쓰임(w.color와 같은 사슬 — 채움 영역, 또는 그리기 양식 render) */
  const usage = (rgb: P3, render = false): number => {
    const c = w.add('COLOUR_RGB', `'',${rgb.map(r).join(',')}`);
    const el = render
      ? w.add('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', `.NORMAL_SHADING.,#${c},()`)
      : w.add('SURFACE_STYLE_FILL_AREA', `#${w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${c}`)})`)}`);
    return w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${el})`)}`);
  };
  const psa = (rgb: P3, render = false): number => w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${usage(rgb, render)})`);
  /** 518차: over를 덮어쓰는 OVER_RIDING_STYLED_ITEM(이름, 양식, 항목, 덮어쓴 양식 항목) */
  const over = (item: number, rgb: P3, overridden: number): number => w.add('OVER_RIDING_STYLED_ITEM', `'color',(#${psa(rgb)}),#${item},#${overridden}`);
  const GREEN: P3 = [0, 1, 0];
  if (at === 'solid') w.color(solid, RED);
  else if (at === 'mdgpr') w.add('MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', `'',(#${w.color(solid, RED)}),#${c}`);
  else if (at === 'overriding') over(solid, RED, w.color(solid, GREEN));
  else if (at === 'overridingFaces') {
    const g = w.color(solid, GREEN);
    for (const f of faces) over(f, RED, g);
  } else if (at === 'overChain') over(solid, RED, over(solid, [0, 0, 1], w.color(solid, GREEN)));
  // 채움 영역 없이 그리기 양식(SURFACE_STYLE_RENDERING_WITH_PROPERTIES)의 색만
  else if (at === 'rendering') w.add('STYLED_ITEM', `'color',(#${psa(RED, true)}),#${solid}`);
  // 양식 배정을 맥락(그 입체)이 있는 PRESENTATION_STYLE_BY_CONTEXT로
  else if (at === 'byContext') w.add('STYLED_ITEM', `'color',(#${w.add('PRESENTATION_STYLE_BY_CONTEXT', `(#${usage(RED)}),#${solid}`)}),#${solid}`);
  else if (at === 'shell') w.color(solid - 1, RED);
  else if (at === 'faces') for (const f of faces) w.color(f, RED);
  else if (at === 'solidAndFaces') {
    w.color(solid, [0, 1, 0]);
    for (const f of faces) w.color(f, RED);
  } else if (at === 'predefined') style(solid, w.add('DRAUGHTING_PRE_DEFINED_COLOUR', `'red'`), '.BOTH.');
  else if (at === 'front') style(solid, front, '.POSITIVE.');
  else if (at === 'extraStyle') style(solid, w.add('COLOUR_RGB', `'red',1.,0.,0.`), '.BOTH.');
  if (at === 'mapped') {
    const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'',(#${solid}),#${c}`)}`);
    const item = w.add('MAPPED_ITEM', `'',#${map},#${w.ax2([0, 0, 0])}`);
    w.color(item, RED);
    w.product('part', [item], c, 'SHAPE_REPRESENTATION');
  } else w.product('part', [solid], c);
  return w.toString();
}

describe('513차 ⑤ 다면체 · ⑥ 색 · ⑦ 원뿔 꼭짓점', () => {
  it('⑤ 정육면체를 모서리 · 다각 고리(평면 있음 · 없음) · 삼각형으로', () => {
    const ref = read(box('edges'));
    expect([ref.volume, ref.area, ref.faces]).toEqual([1000, 600, 6]);
    expect(differ((['face', 'facePlane', 'triangles'] as const).map((k) => [k, diff(ref, read(box(k)))]))).toEqual([]);
  });

  it('⑥ 색을 입체 · 껍질 · 면마다 · 사상 항목에, RGB · 미리 정한 색으로', () => {
    const ref = read(painted('solid'));
    expect(ref.colors).toBe('1 0 0 1: 600');
    expect(differ((['shell', 'faces', 'mapped', 'solidAndFaces', 'predefined', 'front', 'extraStyle'] as const).map((k) => [k, diff(ref, read(painted(k)))]))).toEqual([]);
  });

  it('⑦ 밑 원 하나로 닫힌 원뿔 면은 버릴 삼각형을 나누지 않는다(꼭짓점 고리 있음 · 없음 · 이음선)', () => {
    const spies = [vi.spyOn(ConeSurface.prototype, 'point'), vi.spyOn(ConeSurface.prototype, 'pointAt')];
    const count: Record<string, number> = {};
    for (const [rad, deg] of [[2.5, 59], [2.5, 60], [4, 70], [10, 59], [10, 60]] as const)
      for (const form of ['고리 하나', '꼭짓점 고리', '이음선'] as const) {
        const w = new StepText();
        const c = w.context();
        const half = (deg * Math.PI) / 180;
        const tip: P3 = [0, 0, rad / Math.tan(half)];
        const V = w.vertex([rad, 0, 0]);
        const B = w.edge(V, V, w.circle([0, 0, 0], rad));
        const seam = form === '이음선' ? w.edge(V, w.vertex(tip), w.line([rad, 0, 0], tip)) : 0;
        const bounds = [w.bound(w.loop([w.oe(B, true), ...(seam ? [w.oe(seam, true), w.oe(seam, false)] : [])]))];
        if (form === '꼭짓점 고리') bounds.push(w.bound(w.add('VERTEX_LOOP', `'',#${w.vertex(tip)}`), false));
        const side = w.face(bounds, w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0], [0, 0, -1])},${r(rad)},${r(half)}`));
        w.product('cone', [w.solid([w.face([w.bound(w.loop([w.oe(B, false)]))], w.plane([0, 0, 0], [0, 0, -1])), side])], c);
        for (const x of spies) x.mockClear();
        const s = stepToScene(w.bytes(), { props: false });
        expect([s.meshes[0]!.closed, s.warnings], `${rad} ${deg} ${form}`).toEqual([true, []]);
        count[`${rad} ${deg}° ${form}`] = spies.reduce((n, x) => n + x.mock.calls.length, 0);
      }
    for (const x of spies) x.mockRestore();
    expect(Object.entries(count).filter(([, n]) => !(n > 100 && n <= 40_000))).toEqual([]);
  }, 60_000);
});

// ───────────────────────── 514차 ─────────────────────────

describe('514차 ① 원뿔을 띄운 곡면 · ② 거꾸로 자른 곡선 · 한쪽만 거꾸로 자른 곡면', () => {
  const al = Math.atan2(3, 5);
  const top = 5 - Math.cos(al) / Math.tan(al);
  const CONE: Record<string, Seg[]> = {
    원뿔: [{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [0, 5] }],
    '거꾸로 선 원뿔': [{ a: [0, 0], b: [3, 5] }, { a: [3, 5], b: [0, 5] }],
    '꼭짓점 둘': [{ a: [0, 0], b: [3, 5] }, { a: [3, 5], b: [0, 8] }],
  };
  const h = Math.sqrt(8);
  const TURNED: Record<string, Seg[]> = {
    단면: PROFILE,
    ...CONE,
    '반쪽 구': [{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [0, 3], c: [0, 0] }],
    '구 띠(극점 없음)': [{ a: [0, -1], b: [h, -1] }, { a: [h, -1], b: [h, 1], c: [0, 0] }, { a: [h, 1], b: [0, 1] }],
  };
  const WRAPS = ['openShell', 'solid'] as const;

  // 전: 바탕 꼭짓점을 띄운 곡면의 극점으로 써 그 너머(축을 넘어 접힌 띠)까지 그렸다 — 원뿔 넓이 83.2 → 104.3 · 위 끝 5 → 6.43(이음선 꼴)
  it.each(Object.keys(CONE))('① %s: 큰 원뿔을 안으로 띄운 OFFSET_SURFACE', (name) => {
    const list: [string, string[]][] = [];
    for (const turn of TURNS) {
      const t = turnedText(CONE[name]!, { turn });
      const ref = read(t);
      const got = read(offsetInward(t));
      list.push([turn, [...diff(ref, got, { open: true }), ...(got.closed === ref.closed ? [] : [`닫힘 ${got.closed}`])]]);
      // 한쪽만 거꾸로 자른 원뿔(법선이 안쪽)을 +1 띄움 — 띄우는 쪽도 그 법선을 따른다
      for (const wrap of WRAPS) {
        const tr = reverseTrim(turnedText(CONE[name]!, { turn, surf: 'trimmed', wrap }), 'u');
        list.push([`${turn} ${wrap} 자른 곡면 u 거꾸로 +1`, diff(ref, read(offsetTrimmed(tr)), { open: true })]);
      }
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);

  it('① 밖으로 띄운 원뿔(바탕 꼭짓점이 반지름 cos α인 윗 원 — 극점 아님)과 꼭짓점이 없는 단면', () => {
    const cut: Seg[] = [{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [Math.cos(al), top] }, { a: [Math.cos(al), top], b: [0, top] }];
    const list: [string, string[]][] = [];
    for (const turn of TURNS)
      for (const [name, p, f] of [['자른 원뿔 +1', cut, offsetOutward], ['단면 −1', PROFILE, offsetInward], ['단면 +1', PROFILE, offsetOutward]] as const) {
        const t = turnedText(p, { turn });
        const ref = read(t);
        const got = read(f(t));
        list.push([`${name} ${turn}`, [...diff(ref, got, { open: true }), ...(got.closed === ref.closed ? [] : [`닫힘 ${got.closed}`])]]);
      }
    expect(differ(list)).toEqual([]);
  }, 60_000);

  // 전: 쓸린 곡선의 sense_agreement · 자른 곡면의 usense · vsense를 보지 않아 열린 껍질이 뒤집혀 그려지고(부피 부호 반대), 닫힌 껍질도
  // 구 · 꼭짓점 둘 등에서 면이 건너편으로 가거나 뒤집혔다(반쪽 구 넓이 84.7 → 197.7)
  // 감싸는 꼴 둘은 번갈아 준다(입체 · 둘레 나눔 · 감쌈의 어느 둘을 골라도 짝이 모두 나온다). 자른 곡면까지 보는 단면만 둘 다
  it.each(Object.keys(TURNED))('② %s: 쓸린 곡선을 거꾸로 자름', (name) => {
    const list: [string, string[]][] = [];
    for (const [n, turn] of TURNS.entries())
      for (const [k, wrap] of WRAPS.entries()) {
        if (name !== '단면' && (Object.keys(TURNED).indexOf(name) + n + k) % 2) continue;
        const t = turnedText(TURNED[name]!, { turn, surf: 'revolve', curve: 'trimParam', wrap });
        list.push([`${turn} ${wrap} 회전`, diff(read(t), read(reverseSwept(t, 'SURFACE_OF_REVOLUTION')), { open: true })]);
        if (name !== '단면') continue;
        const e = turnedText(TURNED[name]!, { turn, surf: 'extrude', wrap });
        list.push([`${turn} ${wrap} 돌출`, diff(read(e), read(reverseSwept(e, 'SURFACE_OF_LINEAR_EXTRUSION')), { open: true })]);
        const tr = turnedText(TURNED[name]!, { turn, surf: 'trimmed', wrap });
        const ref = read(tr);
        for (const k of ['u', 'v', 'uv'] as const) list.push([`${turn} ${wrap} 자른 곡면 ${k} 거꾸로`, diff(ref, read(reverseTrim(tr, k)), { open: true })]);
      }
    expect(differ(list)).toEqual([]);
  }, 60_000);
});

// ───────────────────────── 518차 ─────────────────────────

describe('518차 ⑧ 단위 · 자리 생략 · 색 지정의 아직 견주지 않은 꼴', () => {
  it.each(TURNS)('⑧ 단위: 접두 SI(데시 · 마이크로) · 미터로 적은 인치 · 인치로 적은 피트(환산의 환산) · 복합 꼴 환산 측정값 — %s', (turn) => {
    const ref = read(turnedText(PROFILE, { turn }));
    // 519차: 마이크로미터(um)를 다시 넣음 — 518차에는 삼각화가 수 크기에 기대 이음선 꼴 원뿔 면이 잘게 나뉘고(삼각형 671 → 17,735) 넓이 0.12%가 거꾸로 감겨 뺐다(아래 ⑩)
    const units = ['dm', 'um', 'inchM', 'footInch', 'inchComplex'] as const;
    expect(differ(units.map((unit) => [unit, diff(ref, read(turnedText(PROFILE, { turn, unit })))]))).toEqual([]);
  }, 60_000);

  it.each(TURNS)('⑧ 자리 생략: 기울인 축의 참조 방향을 `$`로(first_proj_axis) — %s', (turn) => {
    const list: [string, string[]][] = [];
    const dollars: Record<string, number> = {};
    for (const surf of ['analytic', 'trimmed', 'nurbs'] as const)
      for (const curve of ['basic', 'trimParam'] as const) {
        if (surf === 'nurbs' && curve === 'trimParam') continue;
        const o = { turn, surf, curve, bake: PROJ };
        const t = turnedText(PROFILE, { ...o, omit: true });
        // 생략한 참조 방향 수(축은 기울어 생략하지 않음) — 0이면 견준 것이 없다
        dollars[`${surf} ${curve}`] = (t.match(/AXIS2_PLACEMENT_3D\('',#\d+,#\d+,\$\)/g) ?? []).length;
        list.push([`${surf} ${curve}`, diff(read(turnedText(PROFILE, o)), read(t))]);
      }
    expect(differ(list)).toEqual([]);
    expect(Object.entries(dollars).filter(([, n]) => n < 2)).toEqual([]);
  }, 60_000);

  it('⑨ 색: MDGPR 안 · OVER_RIDING_STYLED_ITEM(입체 · 면마다 · 덮어쓴 것을 덮어씀) · 그리기 양식만 · 맥락 있는 양식 배정, 개체 번호 · 차례를 바꿔도', () => {
    const ref = read(painted('solid'));
    expect(ref.colors).toBe('1 0 0 1: 600');
    const list: [string, string[]][] = [];
    for (const k of ['mdgpr', 'overriding', 'overridingFaces', 'overChain', 'rendering', 'byContext'] as const) {
      const t = painted(k);
      list.push([k, diff(ref, read(t))]);
      // 덮어쓰기는 파일의 개체 차례 · 번호와 상관없이 덮어쓴 것 뒤에
      for (const n of ['번호를 뒤집음', '번호를 띄엄띄엄 뒤섞음', '개체 차례를 뒤집음(참조가 모두 앞을 가리킴)'] as const) list.push([`${k} ${n}`, diff(ref, read(TEXT[n]!(t)))]);
    }
    expect(differ(list)).toEqual([]);
  });
});

// ───────────────────────── 519차 ─────────────────────────

describe('519차 ⑩ 크기만 다른 같은 모형 · ⑪ 장면 단위는 파일 단위의 갈래', () => {
  /** 곡선 꼴 — 고치기 전 마이크로미터 파일에서 달랐던 꼴(basic · trimParam · composite · polyline)과 곡면 꼴 둘 */
  const FORMS: [string, Partial<Form>][] = [
    ['해석 곡면', {}],
    ['곡선 trimParam', { curve: 'trimParam' }],
    ['곡선 composite', { curve: 'composite' }],
    ['곡선 polyline', { curve: 'polyline' }],
    ['곡면 extrude', { surf: 'extrude' }],
    ['곡면 trimmed', { surf: 'trimmed' }],
  ];
  it.each(TURNS)('⑩ 마이크로미터 파일 · 1,000배 큰 mm 파일: 모양 · 감김이 mm 파일과 같고 삼각형 수가 1% 안 — %s', (turn) => {
    const list: [string, string[]][] = [];
    for (const [n, f] of FORMS) {
      const ref = read(turnedText(PROFILE, { turn, ...f }));
      const um = turnedText(PROFILE, { turn, ...f, unit: 'um' });
      const got = read(um);
      // 같은 수를 mm로 읽은 1,000배 큰 모형 — 모양은 mm로 견줄 수 없어 감김 · 삼각형 수만
      const big = read(um.replace('SI_UNIT(.MICRO.,.METRE.)', 'SI_UNIT(.MILLI.,.METRE.)'));
      const tris = (g: Got, k: string): string[] => (Math.abs(g.triangles / ref.triangles - 1) > 0.01 ? [`${k} 삼각형 ${ref.triangles} → ${g.triangles}`] : []);
      list.push([`${n} µm`, [...diff(ref, got), ...tris(got, 'µm')]]);
      list.push([`${n} 1,000배`, [...(big.agree < 1 - 1e-6 ? [`감김 ${big.agree.toFixed(4)}`] : []), ...tris(big, '1,000배')]]);
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);

  it('⑪ 장면 단위: 미터 갈래(접두 SI)는 mm · m, 인치 갈래(인치 · 피트 — 환산의 환산 · 복합 꼴 포함)는 inch', () => {
    const units = ['mm', 'cm', 'dm', 'um', 'm', 'inch', 'inchM', 'inchComplex', 'foot', 'footInch'] as const;
    const scene = Object.fromEntries(units.map((unit) => [unit, stepToScene(new TextEncoder().encode(turnedText(PROFILE, { unit }))).units]));
    expect(scene).toEqual({ mm: 'mm', cm: 'mm', dm: 'mm', um: 'mm', m: 'm', inch: 'inch', inchM: 'inch', inchComplex: 'inch', foot: 'inch', footInch: 'inch' });
  });
});

// ───────────────────────── 521차 ─────────────────────────

describe('521차 ⑫ 온 둘레로 자른 쓸린 원 · ⑬ 크기만 다른 B-스플라인 모형', () => {
  // 전: 자른 구간 가운데(π)로 구의 조각을 골라(geometry.ts sweptMid) 원 건너편 조각(법선 반대)이 되어 mm 파일도 모양이 틀렸고(반쪽 둘레 부피 1,206 → 982 ·
  // 넓이 799 → 911 · 삼각형 5,674 → 8,974, 이음선 꼴 부피 1,207 → 870), 0.001배 · 1,000배 글은 삼각형 21만 · 60만 개에 넓이 2.4~3%가 거꾸로 감겼다. 바로 자른 온 원(0 → 2π)도 같은 길
  it.each(TURNS)('⑫ 자르지 않은 원을 거꾸로(2π → 0, .F.) · 바로(0 → 2π, .T.) 온 둘레로 자른 회전 곡면이 같은 삼각형 · 감김 — %s', (turn) => {
    const list: [string, string[]][] = [];
    for (const flipSurf of [false, true])
      for (const unit of ['mm', 'm', 'um'] as const) {
        const t = turnedText(PROFILE, { turn, surf: 'revolve', unit, flipSurf });
        const ref = read(t);
        const back = reverseSwept(t, 'SURFACE_OF_REVOLUTION');
        for (const [n, x] of [['거꾸로', back], ['바로', reverseSwept(back, 'SURFACE_OF_REVOLUTION')]] as const) {
          const got = read(x);
          const more = [...(got.triangles === ref.triangles ? [] : [`삼각형 ${ref.triangles} → ${got.triangles}`]), ...(Math.abs(got.agree - ref.agree) < 1e-9 ? [] : [`감김 ${got.agree.toFixed(6)}`])];
          list.push([`${unit}${flipSurf ? ' 곡면 뒤집음' : ''} ${n}`, [...diff(ref, got), ...more]]);
        }
      }
    expect(differ(list)).toEqual([]);
  }, 60_000);

  /** 면마다 삼각형 수(글에 적은 면 차례) */
  const perFace = (text: string): number[] => {
    const meta = stepToScene(new TextEncoder().encode(text)).meta as unknown as StepMeta;
    return (meta.faceTables ?? []).flatMap((tb) => Array.from(tb.stepIds, (_, i) => tb.triStart[i + 1]! - tb.triStart[i]!));
  };
  const BSPLINE: [string, Partial<Form>][] = [
    // 522차: 해석 곡면도(반쪽 둘레의 같은 구 면 두 조각이 615 · 613개, 단위마다도 달랐다)
    ['해석 곡면', {}],
    ['B-스플라인 곡면', { surf: 'nurbs' }],
    ['B-스플라인 곡면 · 곡선', { surf: 'nurbs', curve: 'nurbs' }],
    ['B-스플라인 곡선을 돌린 곡면', { surf: 'revolve', curve: 'nurbs' }],
  ];
  // 전: 정의역 끝(0 · 1)을 반으로 나눈 모서리가 걸음 한도(maxStep 0.5)와 딱 같은데 투영한 경계 점의 1e-16 흔들림으로 어느 것은 한도를 넘은 것이 되어
  // (tessellate.ts refineMesh) 삼각형 수가 mm 글과 견줘 3.6%까지(B-스플라인 곡선을 돌린 곡면 4분의 1 둘레 6,562 → µm 6,324), 한 파일의 같은 원기둥 두 반쪽도 146 · 162개로 달랐다.
  // 522차 전: 극점에 닿는 구 면만 남았다 — 반 둘레(π)를 걸음 각 20°로 나눈 극선 점 수가 투영 흔들림으로 9 · 10걸음으로 갈리고(tessellate.ts angleSteps — B-스플라인 곡선을
  // 돌린 곡면 반쪽 둘이 654 · 702개), 다듬기가 나눌 가장 긴 모서리를 이등변 삼각형의 같은 두 변 가운데 흔들림으로 골랐다(refineMesh — 해석 곡면 반쪽 둘 615 · 613개,
  // B-스플라인 곡면 이음선 꼴 µm 3,041 → 3,037)
  it.each(TURNS)('⑬ 단위만 다른 글(m · µm · cm · inch)이 mm 글과 면마다 같은 삼각형 수, 한 파일의 같은 면 조각끼리도 같다(522차: 극점에 닿는 구 면 · 해석 곡면도) — %s', (turn) => {
    const N = turn === 'seam' ? 1 : turn === 'halves' ? 2 : 4;
    const list: [string, string[]][] = [];
    for (const [n, f] of BSPLINE) {
      const ref = perFace(turnedText(PROFILE, { turn, ...f }));
      // 한 파일의 같은 단면 줄을 돌린 조각(평면 줄은 면 하나) — 단면 끝(축에 닿는 구 면) 조각도
      const groups: number[][] = [];
      let k = 0;
      for (const s of PROFILE) {
        const m = s.a[1] === s.b[1] ? 1 : N;
        groups.push(ref.slice(k, k + m));
        k += m;
      }
      list.push([`${n} 조각`, [...(k === ref.length ? [] : [`면 ${ref.length}개(단면 조각 ${k}개여야)`]), ...groups.filter((g) => new Set(g).size > 1).map((g) => g.join(' · '))]]);
      for (const unit of ['m', 'um', 'cm', 'inch'] as const) {
        const got = perFace(turnedText(PROFILE, { turn, ...f, unit }));
        list.push([`${n} ${unit}`, got.join() === ref.join() ? [] : [`면마다 ${ref.join(' ')} → ${got.join(' ')}`]]);
      }
    }
    expect(differ(list)).toEqual([]);
  }, 60_000);
});
