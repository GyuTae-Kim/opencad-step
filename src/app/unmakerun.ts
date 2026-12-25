/**
 * 582차: 조립한 방향으로 떼는 셈(unmake.ts)을 검사 워커에서 돌린다(분해 조각 안). 부품이 수백 개면 몇 초 걸릴 수 있어 그동안 화면은 멈추지 않고, 문서나 방식을 바꾸면 워커를 끝낸다
 */
import { errorText, failReason } from './protocol';
import type { UnmakeRequest, UnmakeResponse, Unmade } from './unmake';

type Reply = UnmakeResponse | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string };

let seq = 0;
/** 멈추는 함수를 돌려준다. fail에는 까닭 글이나, 워커 파일을 받지 못했으면 그 사건이 온다 */
export function runUnmake(ask: Pick<UnmakeRequest, 'pieces' | 'tree'>, on: { progress: (part: number) => void; done: (r: Unmade) => void; fail: (why: string | Event) => void }): () => void {
  const id = ++seq;
  let w: Worker | null = null;
  let off = false;
  const end = (go?: () => void): void => {
    if (off) return;
    off = true;
    w?.terminate();
    go?.();
  };
  const fail = (message?: string): void => end(() => on.fail(message ? failReason(message) : '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'));
  try {
    w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-unmake' });
    w.onmessage = ({ data: m }: MessageEvent<Reply>) => {
      if (off || (m.id && m.id !== id)) return;
      if (m.type === 'progress') on.progress(m.done / m.total);
      else if (m.type === 'unmade') end(() => on.done(m.result));
      else fail(m.message);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      if ('message' in ev) fail(ev.message);
      else end(() => on.fail(ev));
    };
    w.onmessageerror = () => fail();
    w.postMessage({ id, type: 'unmake', ...ask } satisfies UnmakeRequest);
  } catch (e) {
    fail(errorText(e));
  }
  return () => end();
}
