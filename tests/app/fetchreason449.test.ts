// @vitest-environment jsdom
/**
 * 449차(리드 후보 C — README 258차 「고르지 않음」 줄): 주소로 연 파일(?open=·자동화 API·「다시 시도」 — app.ts openUrl)을 받지 못했을 때
 * 열기 오류 알림의 까닭에 브라우저 영어 글(받기 거절 — Chrome 「Failed to fetch」·Firefox 「NetworkError when attempting to fetch resource.」·
 * Safari 「Load failed」, 몸 끊김 — 「network error」·「Error in body stream」)이 그대로 들어가는지 센다.
 * 302차가 받기 거절·몸 읽기 거절을 이미 있는 원문 하나로 바꿨고(브라우저 까닭은 Error cause에만), 352차가 HTTP 번호를 「(HTTP {0})」 꼴로 냈다 —
 * 449차 첫 셈 0(가드로 굳힘, src 바꿈 0). 앞 시험(address258·response352·rawerror356)은 Chrome 글만 보았다.
 * 알림 까닭은 load의 catch가 friendlyError(errorText(e))로 만든다(app.ts load) — 여기서도 같은 두 함수로 만든다.
 * openUrl을 가짜 this(load가 받기 함수를 붙잡음)로 불러 받기 함수만 돌린다 — 앱·워커·WebGL 0, 진짜 Response(시험 안 바이트 — 파일 픽스처 0).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { errorText, friendlyError } from '../../src/app/protocol';

/** 이미 있는 원문(새 원문 0 — app.ts openUrl) */
const NET = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
const HTTP_KEY = '주소에서 파일을 받지 못했습니다(HTTP {0}).';
const http = (n: number): string => HTTP_KEY.replace('{0}', String(n));
/** 브라우저·엔진 영어 글 조각(알림 까닭에 하나라도 있으면 어김) */
const BROWSER = /Failed to fetch|NetworkError|Load failed|network error|body stream|TypeError|AbortError|aborted/i;

type Kind = 'reject' | 'status' | 'cut' | 'nobody';
type Loader = (signal: AbortSignal, progress: (f: number, s: string) => void, rename: (n: string) => void) => Promise<ArrayBuffer>;
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** [갈래, 받는 꼴, 브라우저 글(status면 번호), 알림 까닭] */
const CASES: [label: string, kind: Kind, browser: string, want: string][] = [
  ['Chrome 받기 거절', 'reject', 'Failed to fetch', NET],
  ['Firefox 받기 거절', 'reject', 'NetworkError when attempting to fetch resource.', NET],
  ['Safari 받기 거절', 'reject', 'Load failed', NET],
  ['HTTP 404', 'status', '404', http(404)],
  ['HTTP 500', 'status', '500', http(500)],
  ['HTTP 503', 'status', '503', http(503)],
  ['Chrome 몸 끊김', 'cut', 'network error', NET],
  ['Firefox 몸 끊김', 'cut', 'Error in body stream', NET],
  ['Safari 몸 끊김', 'cut', 'Load failed', NET],
  ['몸 없는 응답의 arrayBuffer 거절', 'nobody', 'Failed to fetch', NET],
];

/** 가짜 fetch: 신호가 끊겼으면 AbortError, 아니면 받는 꼴대로 */
function fetcher(kind: Kind, msg: string): (input: unknown, init?: { signal?: AbortSignal }) => Promise<unknown> {
  return (_input, init) => {
    if (init?.signal?.aborted) return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    if (kind === 'reject') return Promise.reject(new TypeError(msg));
    if (kind === 'status') return Promise.resolve(new Response('<html>Not Found</html>', { status: Number(msg) }));
    if (kind === 'nobody') return Promise.resolve({ ok: true, status: 200, url: '', headers: new Headers(), body: null, arrayBuffer: () => Promise.reject(new TypeError(msg)) });
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent) c.error(new TypeError(msg));
        else {
          sent = true;
          c.enqueue(new TextEncoder().encode('ISO-10303-21;'));
        }
      },
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  };
}

/** openUrl의 받기 함수를 돌려 던진 값과 알림 까닭(load catch와 같은 두 함수)을 돌려준다 */
async function attempt(kind: Kind, msg: string, aborted = false): Promise<{ thrown: unknown; shown: string }> {
  let loader: Loader | undefined;
  const self = {
    openSeq: 0,
    load: (_name: string, l: Loader): Promise<boolean> => {
      loader = l;
      return Promise.resolve(false);
    },
  };
  g.fetch = fetcher(kind, msg);
  void StepApp.prototype.openUrl.call(self as unknown as StepApp, `${location.origin}/m/part.stp`);
  const ac = new AbortController();
  if (aborted) ac.abort();
  const thrown = await loader!(ac.signal, () => {}, () => {}).then(
    () => null,
    (e: unknown) => e,
  );
  return { thrown, shown: friendlyError(errorText(thrown)) };
}

describe('449차 주소로 연 파일을 받지 못한 알림 까닭 — 브라우저 영어 글 0(302·352차 그대로, 가드)', () => {
  const saved = g.fetch;
  afterAll(() => {
    g.fetch = saved;
  });

  it.each(CASES)('%s: 알림 까닭은 있는 원문, 브라우저 글은 cause에만', async (_label, kind, browser, want) => {
    const { thrown, shown } = await attempt(kind, browser);
    expect(shown).toBe(want);
    expect(BROWSER.test(shown), shown).toBe(false);
    if (kind !== 'status') expect(((thrown as Error).cause as Error).message).toBe(browser);
  });

  it('대조: 취소·다른 열기(신호 끊김)는 원래 AbortError를 그대로 던진다(load가 조용히 거둠 — 알림 없음)', async () => {
    const { thrown } = await attempt('reject', 'Failed to fetch', true);
    expect(thrown).toBeInstanceOf(DOMException);
    expect((thrown as DOMException).name).toBe('AbortError');
  });

  it('두 원문은 사전 넷(en·ja·zh-CN·de)에 모두 있고, 옮긴 글에도 브라우저 글이 없으며 HTTP 틀은 {0}을 지닌다', async () => {
    const dicts = await Promise.all([
      import('../../site/locales/en.json'),
      import('../../site/locales/ja.json'),
      import('../../site/locales/zh-CN.json'),
      import('../../site/locales/de.json'),
    ]);
    const bad: string[] = [];
    for (const [i, mod] of dicts.entries()) {
      const d = mod.default as Record<string, string>;
      for (const key of [NET, HTTP_KEY]) {
        const v = d[key];
        if (typeof v !== 'string' || !v || BROWSER.test(v)) bad.push(`${i}: ${key} → ${String(v)}`);
      }
      if (!d[HTTP_KEY]?.includes('{0}')) bad.push(`${i}: HTTP 틀에 {0} 없음`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
