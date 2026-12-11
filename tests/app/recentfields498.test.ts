/**
 * 498차: 다른 앱과 판단 맞춤 + 497차 「남음」 앞 둘.
 * ① 최근 문서 기록(IndexedDB recent 저장소)의 모르는 칸 보존(497차 표시 설정과 같은 꼴 — Protocol Buffers 「Unknown Fields」: 이 판이 모르는 칸은 다시 쓸 때 그대로 둔다).
 *   전에는 읽기 한 곳 cleanEntries가 아는 칸(id·name·size·time·explode)만 새 객체로 만들어, 다시 열기(touch)·같은 파일 다시 남기기(add)·지우기 되돌리기(keep)·
 *   분해 손질 남기기(storeTweaks)가 다른 판 앱이 더한 칸을 지웠다. `__proto__` 칸은 빼고(원형을 바꾸지 않게), 다시 담지 못하는 모르는 칸(structuredClone이 던짐 —
 *   함수 값·깊은 중첩)은 모르는 칸만 뺀다(쓰기가 막히지 않게).
 * ③-나 60 MB가 넘어 최근 문서에 남기지 않는 파일은 그 열기에 한 번 알린다(NN/g 「Visibility of system status」 — 결과가 있는 일을 알리지 않고 하지 않음; 전에는 말없이 빠짐):
 *   소스 글 가드 + 사전 넷.
 * ② 재생·자동 진행을 「아무 키」로 멈추는 판정은 STEP에 없다(해당 없음 — 시험 0). ③-가 한도 값은 그대로(README 결정 덧말 — lowmem267 한도 표가 지킴).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { storeTweaks } from '../../src/app/explodetool';
import { RECENT_MAX_SIZE, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';

const ROOT = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

/** 메모리 저장소(recent.test 꼴 — 얕은 사본): 넣은 항목으로 시작, 바이트는 항목 크기만큼 */
function mem(seed: Record<string, unknown>) {
  const meta = new Map<string, Record<string, unknown>>([[seed.id as string, seed]]);
  const bytes = new Map<string, Blob>([[seed.id as string, new Blob([new Uint8Array(seed.size as number)])]]);
  const backend: RecentBackend = {
    async entries() {
      return [...meta.values()].map((e) => ({ ...e }) as unknown as RecentEntry);
    },
    async put(entry, data) {
      meta.set(entry.id, { ...entry });
      bytes.set(entry.id, data);
    },
    async touch(entry) {
      meta.set(entry.id, { ...entry });
    },
    async data(id) {
      return bytes.get(id) ?? null;
    },
    async remove(ids) {
      for (const id of ids) {
        meta.delete(id);
        bytes.delete(id);
      }
    },
    async clear() {
      meta.clear();
      bytes.clear();
    },
  };
  return { meta, backend };
}

const NOW = 1_800_000_000_000;
const BASE = { id: 'a.stp:10', name: 'a.stp', size: 10, time: 1_700_000_000_000 };
/** 깊게 겹친 배열(JSON.parse는 받고 structuredClone은 던지는 깊이 — 497차 DEEP과 같은 깊이) */
const DEEP: unknown = JSON.parse(`${'['.repeat(100_000)}${']'.repeat(100_000)}`);

type Run = (s: RecentStore, b: RecentBackend) => Promise<unknown>;
const touch: Run = (s) => s.touch(BASE.id);
const touchTwice: Run = async (s) => {
  await s.touch(BASE.id);
  await s.touch(BASE.id);
};
const readd: Run = (s) => s.add(BASE.name, new Blob([new Uint8Array(BASE.size)]));
const undo: Run = async (s) => {
  const u = await s.keep([BASE.id]);
  await s.remove(BASE.id);
  await u?.();
};
const tweak: Run = (_s, b) => storeTweaks(b, BASE.id, { x: [1, 0, 0] });
const untweak: Run = (_s, b) => storeTweaks(b, BASE.id, null);

/** 한 꼴 돌림: 넣은 항목 → 일 → 저장소에 남은 그 항목 */
async function run(extra: Record<string, unknown>, act: Run): Promise<Record<string, unknown> | undefined> {
  const { meta, backend } = mem({ ...BASE, ...extra });
  await act(new RecentStore(backend, () => NOW), backend);
  return meta.get(BASE.id);
}

// ───────────────────────── ① 모르는 칸 보존 ─────────────────────────

/** [꼴, 더한 칸, 일, 일 뒤 저장 값] — 모르는 칸이 남아야 함(전에는 지움) */
const KEEP: [string, Record<string, unknown>, Run, Record<string, unknown>][] = [
  ['다시 열기(touch) — 새 판 칸 하나', { pinned: true }, touch, { ...BASE, pinned: true, time: NOW }],
  ['두 번 다시 열기 — 칸 하나 그대로', { pinned: true }, touchTwice, { ...BASE, pinned: true, time: NOW }],
  ['같은 파일 다시 남기기(add) — 객체 칸', { thumb: { w: 64, h: [1, 2] } }, readd, { ...BASE, thumb: { w: 64, h: [1, 2] }, time: NOW }],
  ['지우기 되돌리기(keep) — 글 칸', { tag: 'x' }, undo, { ...BASE, tag: 'x' }],
  ['분해 손질 남기기(storeTweaks) — 손질과 함께', { pinned: 1 }, tweak, { ...BASE, pinned: 1, explode: { x: [1, 0, 0] } }],
  ['분해 손질 빼기(storeTweaks null)', { pinned: 1, explode: { old: 1 } }, untweak, { ...BASE, pinned: 1 }],
];

/** [꼴, 더한 칸, 일, 일 뒤 저장 값] — 아는 칸만(전과 같음) */
const ONLY_KNOWN: [string, Record<string, unknown>, Run, Record<string, unknown>][] = [
  ['아는 칸뿐 — 다시 열기', {}, touch, { ...BASE, time: NOW }],
  ['아는 칸뿐 — 같은 파일 다시 남기기(손질 지킴)', { explode: { k: 1 } }, readd, { ...BASE, explode: { k: 1 }, time: NOW }],
  ['꼴이 틀린 손질(글)은 아는 칸 검사대로 뺌', { explode: 'bad' }, touch, { ...BASE, time: NOW }],
  ['다시 담지 못하는 모르는 칸(함수 값)', { fn: () => 1 }, touch, { ...BASE, time: NOW }],
  ['다시 담지 못하는 모르는 칸(깊은 중첩)', { deep: DEEP }, touch, { ...BASE, time: NOW }],
  ['__proto__ 칸', JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, unknown>, touch, { ...BASE, time: NOW }],
];

describe('498차 ① 최근 문서 기록: 이 판이 모르는 칸은 다시 쓸 때 그대로', () => {
  it.each(KEEP)('남김 — %s', async (_n, extra, act, want) => {
    expect(await run(extra, act)).toEqual(want);
  });

  it.each(ONLY_KNOWN)('아는 칸만 — %s', async (_n, extra, act, want) => {
    const got = (await run(extra, act)) ?? {};
    expect([got, Object.keys(got).sort()]).toEqual([want, Object.keys(want).sort()]);
  });

  it('__proto__ 칸은 원형을 바꾸지 않음(쓴 뒤 빈 객체에 polluted 없음)', async () => {
    const got = await run(JSON.parse('{"__proto__":{"polluted":1},"pinned":2}') as Record<string, unknown>, touch);
    expect([({} as Record<string, unknown>).polluted, Object.getPrototypeOf(got) === Object.prototype, Object.prototype.hasOwnProperty.call(got ?? {}, '__proto__')]).toEqual([undefined, true, false]);
  });
});

// ───────────────────────── ③-나 크기 한도 알림 ─────────────────────────

const TOO_BIG = '60 MB가 넘는 파일은 최근 문서에 남기지 않습니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'];

describe('498차 ③-나 60 MB가 넘어 최근 문서에 남기지 않는 파일은 그 열기에 한 번 알림', () => {
  it('글의 60 MB가 한도와 같고, 고르기·끌어 놓기로 잘 연 파일이 한도를 넘으면(저장소가 있을 때) 그 글을 알림 — 소스 글 한 자리', () => {
    expect(RECENT_MAX_SIZE / 2 ** 20).toBe(60);
    const app = read('src/app/app.ts');
    expect(app.split(`this.toast('${TOO_BIG}')`).length - 1).toBe(1);
    expect(app).toMatch(/if \(ok && remember && this\.recent\.backend && file\.size > RECENT_MAX_SIZE\) this\.toast\('60 MB가 넘는 파일은 최근 문서에 남기지 않습니다\.'\);\s*if \(ok && remember\)\s*void this\.recent\.add\(file\.name, file\)/);
  });

  it.each(LANGS)('사전 %s에 그 글 — 값에 60 MB', (lang) => {
    const cat = JSON.parse(read(`site/locales/${lang}.json`)) as Record<string, string>;
    expect(cat[TOO_BIG]).toMatch(/60 MB/);
  });
});
