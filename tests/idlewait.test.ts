/** 헛기다림 지킴이(tests/idle-wait.ts)가 모든 시험에 걸려 있고, 문턱에서 알리거나 실패하는지 */
import { expect, it } from 'vitest';
import config from '../vite.config';
import { checkIdle, IDLE_MAX } from './idle-wait';

it('모든 시험 파일 앞에서 읽힌다', () => {
  expect((config as { test: { setupFiles: string[] } }).test.setupFiles).toContain('./tests/idle-wait.ts');
});
it('1초부터 알리고, IDLE_MAX부터 실패한다', () => {
  const said: string[] = [];
  const say = (line: string): void => void said.push(line);
  checkIdle('a.test.ts', '짧음', 999, say);
  expect(said).toEqual([]);
  checkIdle('a.test.ts', '물음', IDLE_MAX - 1, say);
  expect(said).toEqual(['아무 일 없이 8.0초 기다림: a.test.ts > 물음']);
  expect(() => checkIdle('a.test.ts', '물음', IDLE_MAX, say)).toThrow('아무 일 없이 8.0초 기다림: a.test.ts > 물음');
});
