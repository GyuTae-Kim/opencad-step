/**
 * 360차: 해석기 개체 색인(src/part21.ts StepFile)은 다 읽기 전에 입력 48바이트마다 한 칸(적어도 1,024칸)을 미리 잡는다(늘리기 복사를 줄이는 몫).
 * 다 읽은 뒤에는 subarray로 잘라 두어 미리 잡은 버퍼 전체를 StepFile이 사는 동안(장면 만들기·질량 속성 적분 거리가 쥐는 동안) 그대로 쥐었다 —
 * 빈칸·주석이 대부분인 큰 STEP은 1.5 GiB면 네 배열 약 0.5 GB(README 남은 일 「견고성」 줄). 다 읽으면 실제 개체 수만큼으로 옮겨 놓는다.
 * 같은 모형을 빽빽한 글·문장 사이 빈칸·큰 주석·작은 개체가 많아 칸을 늘린 글로 읽어, 색인 버퍼가 개체 수만큼이고 읽은 개체·장면이 같은지 본다.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/index';
import { StepFile } from '../../src/part21';
import { cube, StepText } from '../stepText';

/** 다 읽기 전에 미리 잡는 칸 수(part21.ts와 같은 셈 — 견줄 값) */
const reserved = (bytes: number): number => Math.max(1024, Math.ceil(bytes / 48));

/** 정육면체 하나(짧은 개체 `#n=A();`가 more개 더 든 글이면 개체 수가 미리 잡은 칸을 넘어 칸을 늘린다 — 모르는 개체라 장면은 그대로) */
function model(more = 0): string {
  const w = new StepText();
  const c = cube(w, 10);
  for (let i = 0; i < more; i++) w.add('A', '');
  w.product('cube', [c.solid], w.context());
  return w.toString();
}

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

/** 문장 사이 빈칸(줄 바꿈 뒤에만 — 글 안은 그대로) */
const padded = (s: string, n: number): string => s.replace(/\n/g, `\n${' '.repeat(n)}`);

/** DATA 구역 첫머리에 큰 주석 */
const commented = (s: string, n: number): string => s.replace('DATA;', `DATA;\n/* ${'x'.repeat(n)} */`);

/** 색인 배열 넷(번호·시작·끝·형식)이 쥔 버퍼 바이트 */
function held(f: StepFile): number[] {
  const g = f as unknown as Record<'ids' | 'starts' | 'ends' | 'types', Uint32Array>;
  return [g.ids, g.starts, g.ends, g.types].map((a) => a.buffer.byteLength);
}

/** 개체마다 형식과 해석한 인자(번호 차례) */
function entities(f: StepFile): string[] {
  return Array.from(f.allIds(), (id) => `${id} ${f.typeOf(id)} ${JSON.stringify(f.get(id)?.args)}`);
}

describe('해석기 개체 색인은 다 읽으면 개체 수만큼만 쥔다(360차)', () => {
  const base = model();
  const plain = new StepFile(enc(base));
  const many = model(4000);
  const cases: [string, string, string, boolean][] = [
    ['빽빽한 글', base, base, false],
    ['문장 사이 빈칸 4,000자', padded(base, 4000), base, false],
    ['DATA 첫머리 주석 2 MB', commented(base, 2_000_000), base, false],
    ['짧은 개체가 많아 칸을 늘린 글', many, many, true],
  ];
  for (const [name, text, same, grow] of cases)
    it(`${name}: 색인 버퍼 넷이 개체 수 × 4바이트이고 읽은 개체는 빽빽한 글과 같다`, () => {
      const bytes = enc(text);
      const f = new StepFile(bytes);
      const g = same === base ? plain : new StepFile(enc(same));
      expect(f.count).toBe(g.count);
      expect(f.count).toBeGreaterThan(0);
      // 미리 잡는 칸과 개체 수가 다르다(빈칸 글은 미리 잡은 칸이 훨씬 많고, 짧은 개체 글은 개체가 미리 잡은 칸을 넘어 두 배로 늘렸다) — 맞는 크기로 옮겨야 같아진다
      expect(reserved(bytes.length)).not.toBe(f.count);
      expect(reserved(bytes.length) < f.count).toBe(grow);
      expect(held(f)).toEqual([f.count * 4, f.count * 4, f.count * 4, f.count * 4]);
      expect(entities(f)).toEqual(entities(g));
      expect([f.truncated, f.skipped]).toEqual([false, 0]);
    });

  it('빈칸·주석 글의 장면은 빽빽한 글과 같다(그물 수·삼각형·꼭짓점·경고)', () => {
    const want = stepToScene(enc(base));
    for (const text of [padded(base, 4000), commented(base, 2_000_000)]) {
      const sc = stepToScene(enc(text));
      expect(sc.warnings).toEqual(want.warnings);
      expect(sc.meshes.map((m) => [m.positions.length, m.indices?.length])).toEqual(want.meshes.map((m) => [m.positions.length, m.indices?.length]));
    }
  });

  it('미리 잡는 칸 셈: 1.5 GiB 글이면 네 배열 약 0.5 GB(고치기 전에 연 뒤까지 쥐던 몫)', () => {
    const bytes = 1.5 * 2 ** 30;
    expect(Math.round((reserved(bytes) * 4 * 4) / 1e6)).toBe(537);
  });
});
