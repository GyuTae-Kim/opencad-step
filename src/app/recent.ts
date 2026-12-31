/**
 * 최근 문서: 파일 고르기·끌어다 놓기로 잘 연 STEP 파일을 이 브라우저의 IndexedDB(opencad-step)에만 둔다.
 * 서버로 보내지 않는다. 휴대폰 브라우저는 뒤로 간 탭(특히 WebGL 페이지)을 버렸다가 돌아오면 다시 불러오므로,
 * 시작 화면에서 파일 앱을 다시 거치지 않고 바로 연다.
 *
 * - 새것부터 8개, 60MB보다 큰 파일은 두지 않는다. 같은 이름·크기면 하나로 친다(다시 열면 맨 앞으로).
 * - 목록(이름·크기·시각, recent 저장소)과 파일 바이트(recent-data 저장소)를 따로 둔다 — 목록을 그리거나 개수를 줄일 때
 *   파일 바이트(최대 8 × 60MB)를 읽지 않고, 다시 열 때만 그 파일 하나를 읽는다. 바이트는 Blob 그대로 넣는다.
 * - IndexedDB를 못 쓰는 환경(비공개 창 등)에서는 조용히 아무것도 하지 않는다.
 * - 다시 열 때 "없음"(지워진 파일)과 "못 읽음"(잠깐의 저장소 오류 — iOS가 뒤에서 연결을 끊는 등)을 가린다:
 *   없으면 목록에서 지우고, 못 읽으면 항목을 남겨 다시 누를 수 있게 한다.
 * - 저장소는 RecentBackend로 바꿔 끼울 수 있다(시험은 메모리 저장소로 순서·개수·크기 한계를 본다).
 * - 항목에 그 파일의 분해 손질(끌어 옮긴 부품 — 꼴은 분해 조각 explodetweak.ts)을 함께 둔다(explode). 같은 파일을 다시 남겨도 지키고,
 *   항목이 목록에서 빠지면 함께 지워진다. 저장소 판은 그대로다(34차까지의 앱은 그 값을 모르고 건너뛴다 — 그 앱이 순서를 바꾸면 빠진다).
 */
import { screenLanguage } from './display';

/** 목록에 보일 한 줄(파일 바이트 없음) */
export interface RecentEntry {
  /** `이름:크기` */
  id: string;
  name: string;
  /** 바이트 수 */
  size: number;
  /** 마지막으로 연 때(ms) */
  time: number;
  /** 그 파일의 분해 손질(JSON 값 — 없으면 없음) */
  explode?: unknown;
}

/** 저장소(IndexedDB 또는 시험용 메모리): 목록과 파일 바이트를 따로 둔다. 오류는 던진다 */
export interface RecentBackend {
  /** 목록만(파일 바이트는 읽지 않는다) */
  entries(): Promise<RecentEntry[]>;
  /** 목록 항목과 파일 바이트를 함께 넣는다(같은 id는 바꾼다) */
  put(entry: RecentEntry, data: Blob): Promise<void>;
  /** 목록 항목만 바꾼다(시각 새로) */
  touch(entry: RecentEntry): Promise<void>;
  /** 파일 바이트(없으면 null) */
  data(id: string): Promise<Blob | null>;
  remove(ids: readonly string[]): Promise<void>;
  clear(): Promise<void>;
}

/** 다시 열기 결과: 파일, 없음(목록에서 지울 것), 못 읽음(잠깐의 오류 — 항목은 남긴다) */
export type RecentRead = { kind: 'ok'; file: File } | { kind: 'missing' } | { kind: 'error' };

export const RECENT_DB = 'opencad-step';
/** 목록(이름·크기·시각) */
export const RECENT_STORE = 'recent';
/** 파일 바이트(목록과 같은 id) */
export const RECENT_DATA_STORE = 'recent-data';
/** 남기는 개수 */
export const RECENT_MAX = 8;
/** 이보다 큰 파일은 남기지 않는다(바이트) */
export const RECENT_MAX_SIZE = 60 * 1024 * 1024;

/** 같은 파일로 칠 열쇠 */
export function recentId(name: string, size: number): string {
  return `${name}:${size}`;
}

/** 남길 만한 크기인지(빈 파일·60MB 넘는 파일은 빼고) */
export function canRemember(size: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= RECENT_MAX_SIZE;
}

/** 화면 언어마다 하나(숫자는 수로 — 「T2」 < 「T10」). 모르는 언어 꼬리표는 'ko', DOM 없는 곳은 screenLanguage가 'ko' */
const collators: Record<string, Intl.Collator> = {};
export function nameOrder(a: string, b: string): number {
  const lang = screenLanguage();
  let c = collators[lang];
  if (!c) {
    let tag = 'ko';
    try {
      if (Intl.Collator.supportedLocalesOf(lang).length) tag = lang;
    } catch {
      /* 틀린 꼬리표 */
    }
    c = collators[lang] = new Intl.Collator(tag, { numeric: true });
  }
  return c.compare(a, b);
}

/**
 * 새것부터(마지막으로 연 때가 늦은 것부터). 345차: 같은 시각(256차 깨진 기록의 0·같은 ms)은 이름 자연 순서(화면 언어) — 전에는 저장소가 돌려준 차례
 * (열쇠 「이름:크기」의 코드 단위 차례)라 「T10」이 「T2」 앞·「B」가 「a」 앞이었다
 */
export function newestFirst<T extends { time: number; name: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => b.time - a.time || nameOrder(a.name, b.name));
}

/** 개수 한계를 넘어 지울 것들(오래된 것부터 넘친 만큼) */
export function overflowIds(list: readonly RecentEntry[], max = RECENT_MAX): string[] {
  return newestFirst(list)
    .slice(Math.max(0, max))
    .map((e) => e.id);
}

/** 목록에 보일 때: 오늘이면 시각만, 올해면 월·일·시각, 그 전이면 연·월·일 */
export function recentTimeLabel(time: number, now: number, locale = 'ko'): string {
  const t = new Date(time);
  const n = new Date(now);
  const sameDay = t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
  const opts: Intl.DateTimeFormatOptions = sameDay
    ? { hour: 'numeric', minute: '2-digit' }
    : t.getFullYear() === n.getFullYear()
      ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { year: 'numeric', month: 'short', day: 'numeric' };
  try {
    return new Intl.DateTimeFormat(locale, opts).format(t);
  } catch {
    return new Intl.DateTimeFormat('ko', opts).format(t);
  }
}

/**
 * 374차: now(ms) 뒤 다음 0시(이 기기 시각 — 일광 절약 시간이 바뀌는 날도 Date가 맞춘다)까지 ms. 목록 때 글(recentTimeLabel)이 바뀌는 경계는 0시뿐이다
 * (오늘 → 어제는 날짜가, 1월 1일은 연도가 붙는다). 0시 바로이면 하루(0이 아님 — 그 자리에서 곧바로 다시 울리지 않게)
 */
export function untilNextDay(now: number): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - now;
}

/**
 * 모양이 맞는 항목만(분해 손질은 객체일 때만 남긴다 — 분해 조각 explodetool.ts가 같은 것으로 읽고 쓴다). 파일 바이트는 판 2부터 따로 저장소라 항목에 없다.
 * 256차(깨진 기록): 날짜로 바꿀 수 없는 시각(±8.64e15 ms 밖)은 0 — 전에는 목록 시각 표기(Intl)가 RangeError를 던져 목록째 그리지 못하고 잡히지 않은 거부가 됐다.
 * 0이면 가장 오래된 것이라 넘치면 먼저 빠지고, 다시 열면 지금 시각이 된다.
 * 498차(읽기 한 곳): 이 판이 모르는 칸(more — 새 판 앱이 더한 칸)도 지녀(restOf), 이 항목으로 다시 쓰는 길(다시 열기 touch·같은 파일 다시 남기기·지우기 되돌리기·
 * 분해 손질 남기기)이 그 칸을 그대로 낸다 — 전에는 아는 칸만 새 객체로 만들어 다른 판의 칸을 지웠다(497차 표시 설정과 같은 꼴)
 */
export function cleanEntries(list: readonly RecentEntry[]): RecentEntry[] {
  return list
    .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string' && Number.isFinite(e.size) && Number.isFinite(e.time))
    .map(({ id, name, size, time, explode, ...more }) => ({ ...restOf(more), id, name, size, time: Math.abs(time) <= 8.64e15 ? time : 0, ...(explode && typeof explode === 'object' ? { explode } : {}) }));
}

/**
 * 498차: 항목의 모르는 칸 — `__proto__`는 빼고(원형을 바꾸지 않게), 다시 담지 못하면(structuredClone이 던짐 — 함수 값·깊은 중첩; IndexedDB put도 같은 복제로 던진다)
 * 모르는 칸만 뺀다(쓰기가 막히지 않게). 497차 display.ts readStored·writable과 같은 꼴(Protocol Buffers 「Unknown Fields」 — SKP 486·488)
 */
function restOf(more: object): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(more).filter(([k]) => k !== '__proto__'));
  try {
    if (Object.keys(rest).length && typeof structuredClone === 'function') structuredClone(rest);
    return rest;
  } catch {
    return {};
  }
}

/**
 * 시작 화면 최근 문서 ✕·「모두 지우기」 뒤 키보드 초점(142차 — DWG 289차 꼴): 누를 때 불러 두고, 지우고 목록을 다시 그린 뒤 돌려준 함수를 부른다.
 * 누를 때 초점이 그 버튼에 있었고 지금 문서로 빠졌거나 숨은 그 버튼에 남았으면, 지운 줄 자리에 온 줄(끝 줄이었으면 앞 줄)의 첫 칸(열기 버튼),
 * 목록이 비면 open(「파일 열기」)으로 준다. 그 사이 다른 칸으로 옮겼으면 그대로. 전에는 줄을 모두 새로 만들거나 카드를 숨겨 초점이 문서로 빠졌다
 */
export function recentFocus(btn: HTMLElement, list: Element, open: HTMLElement | null): () => void {
  const held = document.activeElement === btn;
  const at = [...list.children].indexOf(btn.parentElement!);
  return () => {
    const a = document.activeElement;
    if (!held || (a !== btn && a !== document.body)) return;
    const rows = list.children;
    ((rows[Math.min(at, rows.length - 1)]?.firstElementChild as HTMLElement | null | undefined) ?? open)?.focus({ preventScroll: true });
  };
}

export class RecentStore {
  constructor(
    /** 저장소(분해 조각이 항목의 분해 손질을 읽고 쓴다) */
    readonly backend: RecentBackend | null = indexedDbBackend(),
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** 새것부터 최대 max개. 못 읽으면 빈 목록(파일 바이트는 읽지 않는다) */
  async list(max = RECENT_MAX): Promise<RecentEntry[]> {
    if (!this.backend) return [];
    try {
      return newestFirst(cleanEntries(await this.backend.entries())).slice(0, max);
    } catch {
      return [];
    }
  }

  /** 잘 연 파일 남기기(같은 파일의 분해 손질은 지킨다). 남겼으면 true(크기 한계·저장 실패는 false) */
  async add(name: string, data: Blob): Promise<boolean> {
    if (!this.backend || !canRemember(data.size)) return false;
    try {
      const id = recentId(name, data.size);
      const list = cleanEntries(await this.backend.entries());
      // 498차: 같은 파일의 앞 항목(분해 손질·모르는 칸 — cleanEntries가 지님)은 그대로, 아는 칸만 새로 — 전에는 손질만 옮겨 다른 판의 칸을 지웠다
      const entry = { ...list.find((e) => e.id === id), id, name, size: data.size, time: this.now() };
      // 492차: 저장 공간이 차 넣기가 QuotaExceededError로 거절되면 같은 파일 밖 가장 오래된 항목부터 하나씩 지우고 다시 넣는다(MDN Storage quotas and
      // eviction criteria — 「새것을 넣기 전에 지워 자리를 냄」 권고; 전에는 남기지 않고 옛 항목 그대로). 옛 항목을 다 지워도 새 파일 크기에 못 미치거나
      // 다른 오류면 지우지 않고 전처럼 남기지 않는다(지우고도 못 남기는 꼴 0)
      const old = newestFirst(list.filter((e) => e.id !== id));
      const room = old.reduce((n, e) => n + e.size, 0) >= data.size;
      for (;;) {
        try {
          await this.backend.put(entry, data);
          break;
        } catch (e) {
          if ((e as { name?: unknown } | null)?.name !== 'QuotaExceededError' || !room || !old.length) throw e;
          await this.backend.remove([old.pop()!.id]);
        }
      }
      // 264차: 넘친 만큼 지울 때 방금 남긴 것은 빼고 나머지에서 고른다 — 시계를 뒤로 돌렸거나 앞으로 돌린 동안 남긴 기록이 있으면 방금 연 파일이
      // 가장 오래된 시각이라 곧바로 지워져 목록에 남지 않았다(보통 시계면 전과 같은 것 — 남은 것 가운데 가장 오래된 것)
      const extra = overflowIds(cleanEntries(await this.backend.entries()).filter((e) => e.id !== id), RECENT_MAX - 1);
      if (extra.length) await this.backend.remove(extra);
      return true;
    } catch {
      return false;
    }
  }

  /** 남긴 파일 읽기(그 파일 하나만). 없음과 못 읽음을 가린다 */
  async read(id: string): Promise<RecentRead> {
    if (!this.backend) return { kind: 'error' };
    try {
      const entry = cleanEntries(await this.backend.entries()).find((e) => e.id === id);
      const data = entry ? await this.backend.data(id) : null;
      if (!entry || !data) return { kind: 'missing' };
      return { kind: 'ok', file: new File([data], entry.name, { type: data.type, lastModified: entry.time }) };
    } catch {
      return { kind: 'error' };
    }
  }

  /** 다시 열었으면 맨 앞으로(목록 항목만 바꾼다) */
  async touch(id: string): Promise<void> {
    if (!this.backend) return;
    try {
      const entry = cleanEntries(await this.backend.entries()).find((e) => e.id === id);
      if (entry) await this.backend.touch({ ...entry, time: this.now() });
    } catch {
      /* 순서만 못 바꾼다 */
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.backend?.remove([id]);
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
  }

  /** 556차: 서비스 워커가 함께 공유한 파일들을 앱에 넘기려고만 넣은 항목(연 적 없음 — time 0)을 뺀다. 전부터 있던 항목과 keep은 그대로 */
  async dropPassed(ids: readonly string[], keep?: string): Promise<void> {
    for (const e of await this.list(Infinity)) if (!e.time && e.id !== keep && ids.includes(e.id)) await this.remove(e.id);
  }

  async clear(): Promise<void> {
    try {
      await this.backend?.clear();
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
  }

  /**
   * 314차(잘못 누른 ✕·「모두 지우기」 — 다시 만들 수 없는 파일 바이트): 지우기 전에 그 항목(마지막 연 때·분해 손질 그대로)과 바이트를 읽어 두고
   * 다시 넣는 함수를 돌려준다(앱 알림 「되돌리기」). ids가 없으면 모두. 바이트 합(항목 크기 — 읽지 않고 셈)이 한 파일 한도를 넘거나 하나라도 읽지 못하면
   * null — 읽지 않고(여럿을 메모리에 쥐면 휴대폰 탭이 죽는다) 되돌리기 없이 지금처럼 지운다. 다시 넣을 때 그 사이 다른 탭이 같은 파일을 다시 남겼으면
   * 그 항목은 새것 그대로 둔다(266차 두 탭 — 옛것으로 덮지 않음). 지우기·저장 꼴은 그대로(되돌리기는 put 덧붙임)
   */
  async keep(ids?: readonly string[]): Promise<(() => Promise<void>) | null> {
    const b = this.backend;
    if (!b) return null;
    try {
      const list = cleanEntries(await b.entries()).filter((e) => !ids || ids.includes(e.id));
      if (!list.length || list.reduce((n, e) => n + e.size, 0) > RECENT_MAX_SIZE) return null;
      const kept: [RecentEntry, Blob][] = [];
      for (const e of list) {
        const d = (await b.data(e.id))!;
        kept.push([e, new Blob([await d.arrayBuffer()], { type: d.type })]);
      }
      return async () => {
        try {
          const now = new Set((await b.entries()).map((e) => e.id));
          for (const [e, data] of kept) if (!now.has(e.id)) await b.put(e, data);
        } catch {
          /* 다시 넣지 못하면 지운 그대로 */
        }
      };
    } catch {
      return null;
    }
  }
}

/**
 * 이 브라우저의 IndexedDB 저장소(없으면 null). 연결은 일마다 열고 닫는다(휴대폰이 뒤에서 끊은 연결을 다시 쓰지 않게).
 * 판 2: 목록(recent, keyPath id)과 바이트(recent-data, 바깥 열쇠 id). 판 1(목록에 바이트를 함께 넣던 꼴)은 비우고 새로 만든다.
 */
export function indexedDbBackend(): RecentBackend | null {
  let idb: IDBFactory;
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return null;
    idb = indexedDB;
  } catch {
    return null;
  }
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(RECENT_DB, 2);
      // 266차(같은 앱을 연 다른 탭): 다른 탭의 연결이 판 올리기를 막아(blocked) 거부한 뒤 늦게 열린 연결은 곧 닫는다 — 전에는 탭이 사는 동안 남아
      // (versionchange 처리기도 없이) 새 판 앱을 연 탭의 판 올리기를 끝없이 막았다. 다음 일은 다시 연다(쉬는 연결은 없다 — 거래마다 닫는다)
      let blocked = false;
      req.onupgradeneeded = (ev) => {
        const db = req.result;
        if (ev.oldVersion < 2 && db.objectStoreNames.contains(RECENT_STORE)) db.deleteObjectStore(RECENT_STORE);
        if (!db.objectStoreNames.contains(RECENT_STORE)) db.createObjectStore(RECENT_STORE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(RECENT_DATA_STORE)) db.createObjectStore(RECENT_DATA_STORE);
      };
      req.onsuccess = () => (blocked ? req.result.close() : resolve(req.result));
      req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
      req.onblocked = () => {
        blocked = true;
        reject(new Error('IndexedDB blocked'));
      };
    });
  /** 거래 하나: fn이 요청을 걸고, 거래가 끝나면(complete — 쓰기는 디스크에 남았을 때) 마지막 요청 결과를 돌려준다 */
  const run = async <T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    try {
      return await new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let result: T | undefined;
        let failed: DOMException | null = null;
        const r = fn(t);
        if (r) {
          r.onsuccess = () => (result = r.result);
          r.onerror = () => (failed = r.error);
        }
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error ?? failed ?? new Error('IndexedDB'));
        t.onabort = () => reject(t.error ?? failed ?? new Error('IndexedDB abort'));
      });
    } finally {
      db.close();
    }
  };
  const both = [RECENT_STORE, RECENT_DATA_STORE];
  return {
    async entries() {
      return ((await run([RECENT_STORE], 'readonly', (t) => t.objectStore(RECENT_STORE).getAll())) ?? []) as RecentEntry[];
    },
    async put(entry, data) {
      await run(both, 'readwrite', (t) => {
        t.objectStore(RECENT_DATA_STORE).put(data, entry.id);
        t.objectStore(RECENT_STORE).put(entry);
      });
    },
    async touch(entry) {
      await run([RECENT_STORE], 'readwrite', (t) => t.objectStore(RECENT_STORE).put(entry));
    },
    async data(id) {
      const v = (await run([RECENT_DATA_STORE], 'readonly', (t) => t.objectStore(RECENT_DATA_STORE).get(id))) as Blob | ArrayBuffer | undefined;
      return v instanceof Blob ? v : v ? new Blob([v]) : null;
    },
    async remove(ids) {
      await run(both, 'readwrite', (t) => {
        for (const id of ids) {
          t.objectStore(RECENT_STORE).delete(id);
          t.objectStore(RECENT_DATA_STORE).delete(id);
        }
      });
    },
    async clear() {
      await run(both, 'readwrite', (t) => {
        t.objectStore(RECENT_STORE).clear();
        t.objectStore(RECENT_DATA_STORE).clear();
      });
    },
  };
}
