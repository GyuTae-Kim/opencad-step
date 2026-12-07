/**
 * 396차 — 395차 펼침 인자 꼴의 나머지(해석 워커): 파일이 크기를 정하는 배열을 함수 인자로 펼쳐 넘기던 두 자리.
 *
 * - part21.ts `latin1`: 이진 글자(`"0FF…"`)·키워드·열거·이름 글을 `String.fromCharCode.apply(null, Array.from(…))`로 한 번에
 *   만들어, 글이 길면 인자 수가 엔진 한도(Safari 65,536 · V8은 호출 쌓기)를 넘어 RangeError — `get`이 오류를 잡아 그 개체가
 *   조용히 빠지고(이진 글자), 키워드는 색인(파일 열기) 때 읽혀 파일 열기가 멈췄다.
 * - tessellate.ts `triangulateBridged`: 폭 0 다리를 떼어 낸 뒤 구멍 고리의 점 번호를 `ids.push(...h)`로 모아, 면 경계 구멍의
 *   점이 많으면 같은 꼴로 그 면 삼각화가 멈췄다(같은 파일 `earcutSimplified`는 57차에 이미 고리로 바꿈). 실제 길
 *   (`triangulateRobust` → `triangulateBridged`)이 이 자리에 닿는 것은 고치기 전 첫 돌림으로 보았다 — 다만 다리 길 앞 여섯 번
 *   시도가 25만 점에서 15초라, 시험은 함수 단위로 `triangulateBridged`를 부른다.
 * 고친 뒤 `latin1`은 4096자 조각으로(같은 파일 문자열 해석 꼴), 구멍 고리는 고리로 하나씩 — 인자 수 한도가 없다.
 *
 * 두 갈래로 본다: (1) 25만 — 이 엔진(V8)의 쌓기 한도도 넘는 크기, (2) Safari 한도 흉내 — 시험 안에서만 `Array.prototype.push`와
 * `String.fromCharCode`가 인자 65,536개를 넘으면 RangeError를 던지게 걸고 7만으로 부른 뒤 되돌린다.
 * 합성 입력만 쓴다(큰 STEP 파일을 만들어 두거나 받지 않는다 — 가장 큰 것이 메모리 수 MB).
 */
import { describe, expect, it } from 'vitest';
import { StepBinary, StepFile } from '../src/index';
import { triangulateBridged } from '../src/tessellate';

/** Safari(JavaScriptCore)의 함수 인자 수 한도 */
const SAFARI_ARGS = 65_536;

const enc = (s: string) => new TextEncoder().encode(s);

/** 시험 안에서만 Safari처럼 인자 수가 한도를 넘는 push·fromCharCode를 거절한다(끝나면 되돌림) */
function withSafariArgs<T>(run: () => T): T {
  const proto = Array.prototype as unknown as { push: (...items: unknown[]) => number };
  const push = proto.push;
  const S = String as unknown as { fromCharCode: (...codes: number[]) => string };
  const fromCharCode = S.fromCharCode;
  proto.push = function (this: unknown[], ...items: unknown[]): number {
    if (items.length > SAFARI_ARGS) throw new RangeError('Maximum call stack size exceeded.');
    return push.apply(this, items);
  };
  S.fromCharCode = function (...codes: number[]): string {
    if (codes.length > SAFARI_ARGS) throw new RangeError('Maximum call stack size exceeded.');
    return fromCharCode.apply(String, codes);
  };
  try {
    return run();
  } finally {
    proto.push = push;
    S.fromCharCode = fromCharCode;
  }
}

const stepWith = (data: string) => enc(`ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${data}\nENDSEC;\nEND-ISO-10303-21;\n`);

/** 이진 글자 n자(첫 글자는 남는 비트 수)가 든 개체와 그 뒤 보통 개체 하나 */
function binaryFile(n: number): Uint8Array {
  return stepWith(`#1=BLOB_TEST('a',"0${'F'.repeat(n - 1)}");\n#2=CARTESIAN_POINT('',(0.,0.,0.));`);
}

/** 키워드가 n자인 개체(색인 때 개체 이름을 읽는다)와 그 뒤 보통 개체 하나 */
function keywordFile(n: number): Uint8Array {
  return stepWith(`#1=${'A'.repeat(n)}('');\n#2=CARTESIAN_POINT('',(0.,0.,0.));`);
}

function readBinary(bytes: Uint8Array) {
  const f = new StepFile(bytes);
  const v = f.get(1)?.args[1];
  const hex = v instanceof StepBinary ? v.hex : '';
  return { count: f.count, len: hex.length, head: hex.slice(0, 2), tail: hex.slice(-1), next: f.get(2)?.type };
}

function readKeyword(bytes: Uint8Array) {
  const f = new StepFile(bytes);
  const t = f.typeOf(1);
  return { count: f.count, len: t.length, head: t.slice(0, 1), next: f.typeOf(2) };
}

/** 평면 xy 점 목록 → 삼각형 넓이 합(|넓이|) */
function triArea(xy: number[], t: number[]): number {
  let a = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [p, q, r] = [t[i]!, t[i + 1]!, t[i + 2]!];
    a += Math.abs((xy[q * 2]! - xy[p * 2]!) * (xy[r * 2 + 1]! - xy[p * 2 + 1]!) - (xy[r * 2]! - xy[p * 2]!) * (xy[q * 2 + 1]! - xy[p * 2 + 1]!)) / 2;
  }
  return a;
}

/**
 * 60차 폭 0 다리 고리(위·아래 두 직사각형 — face-loops.test) + 위 직사각형 안 정사각형 구멍(0.5×2, 바깥과 반대로 돎).
 * 구멍 네 변을 일직선 점으로 잘게 나눠 점 n개(잘게 나눈 경계 꼴 — 점 수를 파일이 정한다). 면 넓이 = 7.8 − 구멍 1 = 6.8.
 * 축에 맞춘 일직선 점이라 묶음 삼각화의 첫 시도(단순화 — 꼭짓점 넷으로 줄여 earcut, 빠진 점은 부채로 되살림)가 곧 맞는다
 */
function bridgedWithHole(n: number) {
  const slit = [1, 2.1, 0, 2.1, 0, 6, 1, 6, 1, 2.1, 1, -2.1, 1, -6, 0, -6, 0, -2.1, 1, -2.1];
  const side = n / 4;
  const corners: [number, number][] = [
    [0.25, 3],
    [0.75, 3],
    [0.75, 5],
    [0.25, 5],
  ];
  const hole: number[] = [];
  for (let c = 0; c < 4; c++) {
    const [ax, ay] = corners[c]!;
    const [bx, by] = corners[(c + 1) % 4]!;
    for (let k = 0; k < side; k++) {
      const f = k / side;
      hole.push(ax === bx ? ax : ax + (bx - ax) * f, ay === by ? ay : ay + (by - ay) * f);
    }
  }
  const xy = slit.concat(hole);
  const at = slit.length / 2;
  const rings: [number, number][] = [
    [0, at],
    [at, xy.length / 2],
  ];
  return { xy, rings, at, area: 6.8 };
}

/** 다리를 떼어 낸 삼각화 — 넓이가 맞는지와 쓴 구멍 점 수 */
function bridged(input: ReturnType<typeof bridgedWithHole>) {
  const t = triangulateBridged(input.xy, input.rings);
  if (!t) return { ok: false, areaOk: false, holeUsed: 0 };
  const used = new Set<number>();
  for (const i of t) if (i >= input.at) used.add(i);
  return { ok: true, areaOk: Math.abs(triArea(input.xy, t) - input.area) < 1e-9, holeUsed: used.size };
}

describe('해석 워커의 펼침 인자 — 파일이 크기를 정하는 배열(396차)', () => {
  it('이진 글자 25만 자도 개체가 빠지지 않고 글자 수 그대로', () => {
    expect(readBinary(binaryFile(250_000))).toEqual({ count: 2, len: 250_000, head: '0F', tail: 'F', next: 'CARTESIAN_POINT' });
  });

  it('Safari 인자 한도(65,536)를 넘는 7만 자 이진 글자·키워드도 같은 값(한도 흉내)', () => {
    const bin = binaryFile(70_000);
    const kw = keywordFile(70_000);
    expect(withSafariArgs(() => readKeyword(kw))).toEqual({ count: 2, len: 70_000, head: 'A', next: 'CARTESIAN_POINT' });
    expect(withSafariArgs(() => readBinary(bin))).toEqual({ count: 2, len: 70_000, head: '0F', tail: 'F', next: 'CARTESIAN_POINT' });
  });

  it('다리 고리 안 구멍 고리 점이 25만이어도 다리를 떼어 삼각화한다(넓이 맞음, 구멍 점 모두 씀)', () => {
    const n = 250_000;
    expect(bridged(bridgedWithHole(n))).toEqual({ ok: true, areaOk: true, holeUsed: n });
  });

  it('Safari 인자 한도를 넘는 7만 점 구멍 고리도 같은 값(한도 흉내)', () => {
    const n = 70_000;
    const input = bridgedWithHole(n);
    expect(withSafariArgs(() => bridged(input))).toEqual({ ok: true, areaOk: true, holeUsed: n });
  });

  it('한도 흉내는 시험 밖으로 새지 않는다(되돌린 push·fromCharCode가 큰 인자도 받음)', () => {
    const out: number[] = [];
    out.push(...new Array<number>(SAFARI_ARGS + 1).fill(1));
    expect(out).toHaveLength(SAFARI_ARGS + 1);
    expect(String.fromCharCode(...new Array<number>(SAFARI_ARGS + 1).fill(0x41))).toHaveLength(SAFARI_ARGS + 1);
  });
});
