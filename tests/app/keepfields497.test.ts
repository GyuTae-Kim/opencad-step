/**
 * 497차: 다른 앱과 판단 맞춤 셋.
 * ③ 표시 설정 저장의 모르는 칸 보존(SKP 486·488 꼴 — Protocol Buffers 「Unknown Fields」: 이 판이 모르는 칸은 다시 쓸 때 그대로 둔다).
 *   전에는 writeDisplaySettings가 아는 칸 셋(unit·decimals·quality)만 골라 써, 다른 판 탭이 더한 칸을 이 탭이 설정을 바꿀 때마다 지웠다.
 *   `__proto__` 칸은 빼고(원형을 바꾸지 않게), 다시 쓸 수 없을 만큼 깊은 모르는 칸(JSON.stringify RangeError)이면 모르는 칸만 빼고 쓴다.
 * ② 독일어 단축키 칩 Home → Pos1(496차 Strg·Umschalt·Eingabe와 한 갈래 — 칩에 든 키만; 다른 언어는 Home 그대로).
 * ① 분해 거리 칸의 뜻 있는 끝(496차 꼴): 이미 있음 — 조립 대각선의 20배(끌기 한도)를 넘으면 'far', 비유한 글은 받지 않음. 빠진 꼴만 가드.
 */
import { describe, expect, it } from 'vitest';
import { chipText, DISPLAY_KEY, readDisplaySettings, writeDisplaySettings } from '../../src/app/display';
import { parseTypedLengths, typedDelta, type DragConstraint } from '../../src/app/explodetweak';

/** Map 저장소(localStorage를 쓰지 않음) — 넣은 표시 설정 글로 시작 */
function mem(init?: string): Pick<Storage, 'getItem' | 'setItem'> & { m: Map<string, string> } {
  const m = new Map<string, string>();
  if (init !== undefined) m.set(DISPLAY_KEY, init);
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/** 깊게 겹친 배열(JSON.parse는 받고 JSON.stringify는 RangeError를 던지는 깊이) */
const DEEP = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;

// ───────────────────────── ③ 모르는 칸 보존 ─────────────────────────

/** [꼴, 넣은 글, 바꾼 칸, 쓴 뒤 저장 값] — 모르는 칸이 남아야 함(전에는 지움) */
const KEEP: [string, string, Parameters<typeof writeDisplaySettings>[1], Record<string, unknown>][] = [
  ['새 판 칸 하나', '{"unit":"mm","decimals":2,"quality":"fine","grid":"dots"}', { unit: 'in' }, { grid: 'dots', unit: 'in', decimals: 2, quality: 'fine' }],
  ['깊지 않은 객체 칸', '{"unit":"mm","decimals":3,"quality":"normal","extra":{"a":[1,2,{"b":true}]}}', { decimals: 5 }, { extra: { a: [1, 2, { b: true }] }, unit: 'mm', decimals: 5, quality: 'normal' }],
  ['옛 판 꼴 칸(아는 칸 없음)', '{"units":"mm","digits":2}', { decimals: 4 }, { units: 'mm', digits: 2, unit: 'file', decimals: 4, quality: 'normal' }],
  ['틀린 아는 칸 + 모르는 칸', '{"unit":"km","decimals":null,"x":1}', { quality: 'fine' }, { x: 1, unit: 'file', decimals: 3, quality: 'fine' }],
];

/** [꼴, 넣은 글, 바꾼 칸, 쓴 뒤 저장 값] — 아는 칸만(전과 같음) */
const ONLY_KNOWN: [string, string | undefined, Parameters<typeof writeDisplaySettings>[1], Record<string, unknown>][] = [
  ['저장 없음', undefined, { unit: 'mm' }, { unit: 'mm', decimals: 3, quality: 'normal' }],
  ['아는 칸뿐', '{"unit":"in","decimals":1,"quality":"finest"}', { decimals: 2 }, { unit: 'in', decimals: 2, quality: 'finest' }],
  ['깨진 JSON', '{not json', { quality: 'fine' }, { unit: 'file', decimals: 3, quality: 'fine' }],
  ['배열 꼴', '[1,2,3]', { quality: 'fine' }, { unit: 'file', decimals: 3, quality: 'fine' }],
  ['null', 'null', { unit: 'in' }, { unit: 'in', decimals: 3, quality: 'normal' }],
  ['__proto__ 칸', '{"__proto__":{"polluted":1},"unit":"mm","decimals":3,"quality":"normal"}', { decimals: 1 }, { unit: 'mm', decimals: 1, quality: 'normal' }],
  ['다시 쓸 수 없을 만큼 깊은 모르는 칸', `{"unit":"in","decimals":3,"quality":"normal","deep":${DEEP}}`, { decimals: 2 }, { unit: 'in', decimals: 2, quality: 'normal' }],
];

describe('497차 ③ 표시 설정 저장: 이 판이 모르는 칸은 다시 쓸 때 그대로', () => {
  it.each(KEEP)('남김 — %s', (_n, init, patch, want) => {
    const s = mem(init);
    writeDisplaySettings(s, patch);
    expect(JSON.parse(s.m.get(DISPLAY_KEY) ?? 'null')).toEqual(want);
  });

  it.each(ONLY_KNOWN)('아는 칸만 — %s', (_n, init, patch, want) => {
    const s = mem(init);
    writeDisplaySettings(s, patch);
    const got = JSON.parse(s.m.get(DISPLAY_KEY) ?? 'null') as Record<string, unknown>;
    expect([got, Object.keys(got).sort()]).toEqual([want, Object.keys(want).sort()]);
  });

  it('__proto__ 칸은 원형을 바꾸지 않음(쓴 뒤 빈 객체에 polluted 없음)', () => {
    const s = mem('{"__proto__":{"polluted":1},"unit":"mm","decimals":3,"quality":"normal"}');
    writeDisplaySettings(s, { unit: 'in' });
    expect([({} as Record<string, unknown>).polluted, Object.getPrototypeOf(JSON.parse(s.m.get(DISPLAY_KEY)!)) === Object.prototype]).toEqual([undefined, true]);
  });

  it('읽기는 전과 같음 — 모르는 칸은 화면 설정에 들지 않음', () => {
    expect(readDisplaySettings(mem('{"unit":"mm","decimals":2,"quality":"fine","grid":"dots"}'))).toEqual({ unit: 'mm', decimals: 2, quality: 'fine' });
  });

  it('두 번 써도 모르는 칸은 하나 그대로(쌓이거나 겹치지 않음)', () => {
    const s = mem('{"unit":"mm","decimals":2,"quality":"fine","grid":"dots"}');
    writeDisplaySettings(s, { unit: 'in' });
    writeDisplaySettings(s, { decimals: 4 });
    expect(JSON.parse(s.m.get(DISPLAY_KEY)!)).toEqual({ grid: 'dots', unit: 'in', decimals: 4, quality: 'fine' });
  });
});

// ───────────────────────── ② 독일어 칩 Pos1 ─────────────────────────

/** [화면 언어, 칩 원문, 칩 글] */
const CHIPS: [string, string, string][] = [
  ['de', 'Home', 'Pos1'],
  ['de-AT', 'Home', 'Pos1'],
  ['de', 'Ctrl+Home', 'Strg+Pos1'],
  ['de', 'Shift+Home', 'Umschalt+Pos1'],
  ['de', 'Homepage', 'Homepage'],
  ['en', 'Home', 'Home'],
  ['ja', 'Home', 'Home'],
  ['zh-CN', 'Home', 'Home'],
  ['ko', 'Home', 'Home'],
];

describe('497차 ② 단축키 칩: 독일어 Home → Pos1(다른 언어 그대로)', () => {
  it.each(CHIPS)('%s 「%s」 → 「%s」', (lang, k, want) => {
    expect(chipText(k, lang)).toBe(want);
  });
});

// ───────────────────────── ① 거리 칸 끝(가드) ─────────────────────────

const X: DragConstraint = { line: [1, 0, 0] };
const PLANE: DragConstraint = { plane: [0, 0, 1] };

/** [꼴, 결과, 바람] — 끌기 한도 100(조립 대각선의 20배) */
const LIMITS: [string, () => unknown, unknown][] = [
  ['축 하나 음수 먼 거리 −101', () => typedDelta('x', null, X, [1, 0, 0], [-101], 100), 'far'],
  ['축 하나 음수 끝 −100', () => typedDelta('x', null, X, [1, 0, 0], [-100], 100), [-100, 0, 0]],
  ['사방 대각 (60, 80, 0) = 100', () => typedDelta('free', null, PLANE, [1, 0, 0], [60, 80, 0], 100), [60, 80, 0]],
  ['사방 대각 (60, 80, 1) > 100', () => typedDelta('free', null, PLANE, [1, 0, 0], [60, 80, 1], 100), 'far'],
  ['400자리 수 글(Infinity)', () => parseTypedLengths('9'.repeat(400), { comma: false, factor: 1, sceneMm: 1 }), null],
  ['지수 글 1e400', () => parseTypedLengths('1e400', { comma: false, factor: 1, sceneMm: 1 }), null],
];

describe('497차 ① 분해 거리 칸: 뜻 있는 끝은 이미 있음(가드)', () => {
  it.each(LIMITS)('%s', (_n, run, want) => {
    expect(run()).toEqual(want);
  });
});
