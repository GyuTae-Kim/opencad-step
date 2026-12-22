// @vitest-environment jsdom
/**
 * 464차(267차에 보고 둔 것 — 글 틀림): 해석을 마치고 화면에 올리는 단계(3D 보기 만들기 ensureViewer · 문서 만들기 createDoc · 보이기 showDoc)에서
 * 메모리가 모자라면 열기 오류 알림의 까닭이 열기 단계 글 「메모리가 모자라 파일을 끝까지 읽지 못했습니다. …」였다 — 파일은 이미 끝까지 읽고 해석도 마쳤다(단계 틀림).
 * 이제 그 단계의 메모리 꼴 오류는 단계를 가리지 않는 글(failReason — 267차) 「메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.」(새 원문 0),
 * 앞 조각 「{이름}: 파일을 열지 못했습니다.」는 그대로(열기는 실패했다).
 * - 1부 동작: StepApp.prototype.load를 가짜 this(해석기·뷰어·알림)로 부른다 — 올리기 단계 메모리 꼴 셋은 새 글.
 *   대조: 끝까지 엶 · 파일 읽기·해석(워커) 단계의 메모리 꼴은 열기 단계 글 그대로 · 올리기 단계의 메모리 아닌 오류(그 밖 글·내부 꼴 빈 글·쌓기 넘침)는 friendlyError 그대로 ·
 *   받지 못한 3D 보기 조각(ChunkGone)은 받지 못한 조각 알림 그대로 · 올리는 동안 다른 열기·취소(차례 바뀜)와 끊김(AbortError)은 알림 없음.
 * - 2부 순수 함수: friendlyError(글, true)는 메모리 꼴만 failReason 글, 아니면 friendlyError(글)과 같다.
 * ci-guard 5번: 앱을 세우지 않아 기다리지 않는 조각 받기 0. 13번: 기다림은 load 약속 하나(가짜는 바로 풀림 — 그 안 nextPaint 그림 한 번).
 * 18·19번: 가짜 this는 시계를 걸지 않는다. 콘솔 가로채기는 파일 끝에 되돌린다. 15번: 숨은 방향 글자는 String.fromCharCode로만.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { ChunkGone } from '../../src/app/dom';
import { failReason, friendlyError } from '../../src/app/protocol';

/** 문서 만들기가 던질 것(vi.mock 공장은 맨 위로 끌려 올라가므로 vi.hoisted) */
const H = vi.hoisted(() => ({ create: undefined as unknown }));
// 문서 만들기(화면 쪽 — 해석은 끝난 뒤): 던질 것이 있으면 던지고, 아니면 가짜 문서(가짜 this는 문서를 읽지 않는다)
vi.mock('../../src/app/doc', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/doc')>();
  return {
    ...m,
    createDoc: (name: string) => {
      if (H.create) throw H.create;
      return { name } as unknown as ReturnType<typeof m.createDoc>;
    },
  };
});

/** 열기 단계의 메모리 글(protocol.ts friendlyError) — 파일 읽기·해석 단계에 맞음 */
const MEMORY_OPEN = '메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.';
/** 267차: 단계를 가리지 않는 메모리 글(protocol.ts failReason) — 464차부터 올리기 단계에도 */
const MEMORY_ANY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';
const DEEP = '파일 구조가 너무 깊어 읽지 못했습니다.';
/** 내부 꼴(errorText 빈 글)일 때 열기 글(friendlyError) — failReason은 「모름」이라 다르다 */
const UNKNOWN = '알 수 없는 오류로 파일을 열지 못했습니다.';
/** 메모리가 아닌 올리기 실패 글 */
const NO_CONTEXT = '3D 보기 문맥이 없어 그림을 만들 수 없습니다';
/** 받지 못한 3D 보기 조각(app.ts ensureViewer) */
const GONE = '3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.';
/** 파일 이름 방향 가둠(ftext.ts isolateText) */
const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
const NAME = 'big464.stp';
const OPEN = `${I(NAME)}: 파일을 열지 못했습니다.`;

/** 해석 결과(그릴 형상 있음 — 적분 거리·곡면 정의 없음) */
const RES = { scene: { meshes: [{ id: 'm464', positions: new Float32Array(9) }], lines: [], warnings: [] }, props: null, surfaces: null };

/** 어디서 던질지 · cancel: 3D 보기를 만드는 동안 다른 열기(차례가 바뀜) */
type Fail = { read?: unknown; parse?: unknown; ensure?: unknown; create?: unknown; show?: unknown; cancel?: boolean };
type Load = (this: unknown, ...a: unknown[]) => Promise<boolean>;
const LOAD = (StepApp.prototype as unknown as { load: Load }).load;

/** 가짜 this로 한 번 열고 [돌려준 값, 오류 알림([조각, 단추 글]), 열기 기록] */
async function run(f: Fail): Promise<unknown[]> {
  const errors: [string[], string | null][] = [];
  const kinds: string[] = [];
  const self = {
    loadSeq: 0,
    abort: null as AbortController | null,
    client: {
      cancel: () => undefined,
      dispose: () => undefined,
      parse: async () => {
        if (f.parse) throw f.parse;
        return RES;
      },
    },
    setLoading: () => undefined,
    // 뷰어가 이미 있음(코어 받기 0)
    viewer: {},
    display: { quality: 'standard' },
    ensureViewer: async () => {
      if (f.cancel) self.loadSeq++;
      if (f.ensure) throw f.ensure;
    },
    surfDocs: new Set(),
    showDoc: () => {
      if (f.show) throw f.show;
    },
    source: null,
    lastError: null,
    // 544차: 떠 있는 열기 실패 알림(없음)
    errorCloses: [],
    updateAll: () => undefined,
    say: () => undefined,
    startProps: () => undefined,
    ent: { openNotice: () => null },
    toast: () => undefined,
    keepDocQuality: () => undefined,
    showError: (parts: string[], act?: { label: string }) => {
      errors.push([parts, act?.label ?? null]);
      return () => undefined;
    },
    retessellate: async () => undefined,
    // 493차: 연 뒤 주소 줄 맞추기(fitAddress — 가짜 this는 주소를 다루지 않음)
    fitAddress: () => undefined,
  };
  const read = async (): Promise<ArrayBuffer> => {
    if (f.read) throw f.read;
    return new ArrayBuffer(8);
  };
  const attempt = { error: (k: string) => void kinds.push(k), success: () => void kinds.push('success') };
  H.create = f.create;
  try {
    const ok = await LOAD.call(self, NAME, read, 'local', attempt, null);
    return [ok, errors, kinds];
  } finally {
    H.create = undefined;
  }
}

const quiet = { error: undefined as unknown, warn: undefined as unknown };
beforeAll(() => {
  // 받지 못한 조각(loadFailed)·내부 꼴(errorText)은 콘솔에 남긴다 — 시험 출력에 쌓이지 않게
  quiet.error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  quiet.warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterAll(() => {
  vi.restoreAllMocks();
});

/** 이름 · 어디서 던질지 · [돌려준 값, 오류 알림, 열기 기록] */
const CASES: [string, Fail, unknown[]][] = [
  ['고침: 3D 보기 만들기(ensureViewer)가 메모리 꼴(V8 배열 버퍼)로 던짐 → 단계를 가리지 않는 메모리 글', { ensure: new RangeError('Array buffer allocation failed') }, [false, [[[OPEN, MEMORY_ANY], null]], ['parse_error']]],
  ['고침: 문서 만들기(createDoc)가 표 크기 넘침(V8 Map 한도)으로 던짐 → 단계를 가리지 않는 메모리 글', { create: new RangeError('Map maximum size exceeded') }, [false, [[[OPEN, MEMORY_ANY], null]], ['parse_error']]],
  ['고침: 보이기(showDoc)가 메모리 꼴(JavaScriptCore)로 던짐 → 단계를 가리지 않는 메모리 글', { show: new Error('Out of memory') }, [false, [[[OPEN, MEMORY_ANY], null]], ['parse_error']]],
  ['대조: 끝까지 엶 → 알림 없음', {}, [true, [], ['success']]],
  ['대조: 파일 읽기가 메모리 꼴로 던짐 → 열기 단계 글 그대로', { read: new RangeError('Array buffer allocation failed') }, [false, [[[OPEN, MEMORY_OPEN], null]], ['read_error']]],
  ['대조: 해석(워커)이 메모리 꼴로 실패 → 열기 단계 글 그대로', { parse: new Error('Invalid string length') }, [false, [[[OPEN, MEMORY_OPEN], null]], ['parse_error']]],
  ['대조: 올리기의 메모리 아닌 글 → 그 글 그대로', { show: new Error(NO_CONTEXT) }, [false, [[[OPEN, NO_CONTEXT], null]], ['parse_error']]],
  ['대조: 올리기의 내부 꼴(빈 글) → 열기 글 「알 수 없는 오류로…」 그대로(failReason 「모름」 아님)', { ensure: {} }, [false, [[[OPEN, UNKNOWN], null]], ['parse_error']]],
  ['대조: 올리기의 쌓기 넘침 → 구조 글 그대로', { show: new RangeError('Maximum call stack size exceeded') }, [false, [[[OPEN, DEEP], null]], ['parse_error']]],
  ['대조: 받지 못한 3D 보기 조각(ChunkGone) → 받지 못한 조각 알림(새로 고침) 그대로', { ensure: new ChunkGone(GONE) }, [false, [[[OPEN, GONE], '새로 고침']], ['parse_error']]],
  ['대조: 3D 보기를 만드는 동안 다른 열기·취소(차례 바뀜) 뒤 메모리 꼴 → 알림 없음', { cancel: true, ensure: new RangeError('Array buffer allocation failed') }, [false, [], []]],
  ['대조: 올리는 동안 끊김(AbortError) → 알림 없음', { show: new DOMException('aborted', 'AbortError') }, [false, [], []]],
];

describe('464차 1부: 해석 뒤 화면에 올리는 단계의 메모리 꼴 오류는 단계를 가리지 않는 글(가짜 this로 load)', () => {
  it.each(CASES)('%s', async (_name, f, want) => {
    expect(await run(f)).toEqual(want);
  });
});

/** 엔진마다 다른 메모리 꼴 글(lowmem267 표 가운데 넷) · 메모리가 아닌 글 */
const PURE: [string, string, string][] = [
  ['Array buffer allocation failed', MEMORY_OPEN, MEMORY_ANY],
  ['Map maximum size exceeded', MEMORY_OPEN, MEMORY_ANY],
  ['allocation size overflow', MEMORY_OPEN, MEMORY_ANY],
  ['Out of memory', MEMORY_OPEN, MEMORY_ANY],
  [NO_CONTEXT, NO_CONTEXT, NO_CONTEXT],
  ['Maximum call stack size exceeded', DEEP, DEEP],
  ['', UNKNOWN, UNKNOWN],
];

describe('464차 2부: friendlyError(글, 올리기 단계)', () => {
  it.each(PURE)('%j → 열기 단계 %j · 올리기 단계 %j', (m, open, shown) => {
    expect([friendlyError(m), friendlyError(m, true)]).toEqual([open, shown]);
  });
  it('올리기 단계의 메모리 글은 failReason 글과 같다(새 원문 0)', () => {
    expect(friendlyError('Out of memory', true)).toBe(failReason(new Error('Out of memory')));
  });
});
