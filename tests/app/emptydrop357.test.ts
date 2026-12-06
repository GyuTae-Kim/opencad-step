// @vitest-environment jsdom
/**
 * 357차(재발 막기): 끌어 놓기에서 Files 꼴인데 파일 목록이 빈 놓기 — 메일 첨부·사진 앱 같은 약속 파일(promise)이나 폴더를 브라우저가 빈 목록으로 건네면
 * 전에는 덮개만 걷히고 아무 일 없이 끝나 놓은 것이 왜 열리지 않는지 알 길이 없었다(290차 R4가 「아무 일 없음」을 그대로 굳혀 둠 — README 남은 일 290차 다음 후보).
 * 고침(app.ts bindWindow 놓기 한 갈래): 목록이 비면 까닭과 다른 길을 알린다 — 있는 「공유한 파일을 받지 못했습니다 — 파일 열기로 여십시오.」 꼴의 새 원문(warn).
 * - 1부 사전: 새 원문이 사전 넷(en·ja·zh-CN·de)에 있고 값에 한글이 없다.
 * - 2부 실제 앱(StepApp — jsdom, 문서·뷰어 없이 시작 화면): 빈 목록 놓기(항목 없음·약속 파일 항목 — getAsFile null)는 기본 동작을 막고 그 알림 하나·해석 0·문서 그대로,
 *   파일이 아닌 끌기(글·링크)는 전처럼 알림 0, 글 칸에 글을 놓는 기본 동작은 그대로.
 * 놓기 길은 동기라 기다림 없음(13번). 18·19번: 파일 끝에 바꾼 전역을 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogs } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';

const CAT = catalogs as unknown as Record<string, Record<string, string>>;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 앱 원문(app.ts bindWindow 놓기 — 코드에서 옮김) */
const EMPTY = '놓은 것에서 파일을 받지 못했습니다 — 파일 열기로 여십시오.';
const FILES = ['Files'];
const TEXT = ['text/plain'];
const LINK = ['text/uri-list', 'text/plain', 'text/html'];

describe('357차 1부 사전: 빈 목록 놓기 알림 원문', () => {
  it('새 원문이 사전 넷에 있고 값에 한글이 없다', () => {
    const got = LANGS.map((l) => [l, typeof CAT[l]?.[EMPTY] === 'string' && CAT[l][EMPTY].length > 0 && !/[가-힣]/.test(CAT[l][EMPTY])]);
    expect(got).toEqual(LANGS.map((l) => [l, true]));
  });
});

interface Item {
  kind: 'file' | 'string';
  type: string;
  getAsFile(): File | null;
  getAsString(cb: (s: string) => void): void;
}
/** 끌기 사건(거품·취소 가능, 앱이 읽는 dataTransfer만) — 파일 목록은 비고, 항목은 주는 대로(약속 파일은 kind file·getAsFile null) */
function dropEv(types: string[], items: Item[] = []): Event {
  const ev = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types, files: [], items, dropEffect: 'none', effectAllowed: 'all' } });
  return ev;
}
/** 약속 파일 항목(사파리 메일·사진 — 놓을 때는 아직 파일이 없음) */
const promised: Item = { kind: 'file', type: 'image/jpeg', getAsFile: () => null, getAsString: () => {} };

/** 해석 워커 대신 — 이 시험은 아무것도 열지 않아야 한다(보낸 수만 센다) */
class IdleWorker {
  static posts = 0;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {
    IdleWorker.posts++;
  }
  terminate(): void {}
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('357차 2부 실제 앱: Files 꼴 빈 목록 놓기는 까닭을 알린다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(() => {
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = IdleWorker;
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
  });

  afterAll(() => {
    root.remove();
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const texts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const view = (): HTMLElement => root.querySelector<HTMLElement>('.view')!;

  it('E1 항목 없는 빈 목록·E2 약속 파일 항목만 든 빈 목록: 기본 동작을 막고 알림 하나(warn)·해석 0·문서 없음 그대로', () => {
    const got: unknown[] = [];
    for (const [id, items] of [
      ['E1', []],
      ['E2', [promised]],
    ] as [string, Item[]][]) {
      toasts().replaceChildren();
      const posts = IdleWorker.posts;
      const ev = dropEv(FILES, items);
      view().dispatchEvent(ev);
      got.push([id, ev.defaultPrevented, texts().filter((t) => t.includes(EMPTY)).length, toasts().querySelectorAll('.toast.warn').length, IdleWorker.posts - posts, app.doc, !!app.loading]);
    }
    expect(got).toEqual([
      ['E1', true, 1, 1, 0, null, false],
      ['E2', true, 1, 1, 0, null, false],
    ]);
  });

  it('E3 파일이 아닌 끌기(글·링크)를 3D 보기에 놓으면 전처럼 막기만 하고 알림 0, 글 칸에 글을 놓는 기본 동작은 그대로', () => {
    toasts().replaceChildren();
    const text = dropEv(TEXT);
    view().dispatchEvent(text);
    const link = dropEv(LINK);
    view().dispatchEvent(link);
    const input = document.createElement('input');
    view().append(input);
    const inField = dropEv(TEXT);
    input.dispatchEvent(inField);
    input.remove();
    expect([text.defaultPrevented, link.defaultPrevented, inField.defaultPrevented, texts()]).toEqual([true, true, false, []]);
  });
});
