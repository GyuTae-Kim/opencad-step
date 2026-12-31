/**
 * 읽은 파일의 요약을 이 브라우저에 남기기(617차 — 사람이 켰을 때만): 다음에 같은 폴더에서 찾을 때 볼 것이 없는 파일을 읽지 않게. 남기는 것은 부품마다의 수(부피 · 면의 종류와 넓이)뿐이고, 형상과 파일 · 부품의 이름은 남기지 않는다.
 *
 * - 열쇠는 파일의 이름 · 크기 · 고친 때를 섞은 값이라 이름으로 되돌릴 수 없다. 파일이 바뀌면 열쇠가 달라져 다시 읽는다
 * - IndexedDB를 쓸 수 없거나 가득 차면 남기지 않고 그대로 찾는다
 */
import type { MadeSum } from './madejob';

export const MADE_DB = 'opencad-step-made';
const STORE = 'sums';

/** 이름 · 크기 · 때 → 열여섯 자리 열쇠(FNV-1a 둘) */
export function sumKey({ name, size, lastModified }: Pick<File, 'name' | 'size' | 'lastModified'>): string {
  let [a, b] = [0x811c9dc5, 0x01000193];
  for (const c of `${name}|${size}|${lastModified}`) {
    const n = c.codePointAt(0)!;
    a = Math.imul(a ^ n, 0x01000193);
    b = Math.imul(b ^ (n + 0x9e37), 0x5bd1e995) ^ (b >>> 15);
  }
  return [a, b].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function open(): Promise<IDBDatabase | null> {
  return new Promise<IDBDatabase | null>((ok) => {
    try {
      const r = indexedDB.open(MADE_DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore(STORE);
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  });
}
async function use<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>[], empty: T[]): Promise<T[]> {
  const db = await open();
  if (!db) return empty;
  return new Promise<T[]>((ok) => {
    try {
      const t = db.transaction(STORE, mode);
      const list = run(t.objectStore(STORE));
      const end = (x: T[]) => (): void => {
        db.close();
        ok(x);
      };
      t.oncomplete = () => end(list.map((r) => r.result))();
      t.onerror = t.onabort = end(empty);
    } catch {
      db.close();
      ok(empty);
    }
  });
}
const sound = (x: unknown): x is MadeSum => !!x && (x as MadeSum).v === 1 && Array.isArray((x as MadeSum).parts);

export async function readSums(keys: readonly string[]): Promise<(MadeSum | null)[]> {
  const got = await use<unknown>('readonly', (s) => keys.map((k) => s.get(k) as IDBRequest<unknown>), []);
  return keys.map((_, i) => (sound(got[i]) ? got[i] : null));
}
export async function saveSum(key: string, sum: MadeSum): Promise<void> {
  await use('readwrite', (s) => [s.put(sum, key)], []);
}
export async function countSums(): Promise<number> {
  return (await use('readonly', (s) => [s.count()], [] as number[]))[0] ?? 0;
}
export async function clearSums(): Promise<void> {
  await use('readwrite', (s) => [s.clear() as IDBRequest<unknown>], []);
}
