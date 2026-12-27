/** 워커 하나에 한 번 묻는 일(606차 원판에 앉히기에서 — 607차에 접는 차례와 나눠 쓰려 떼었다. 누를 때 받는 조각) */
import { errorText, failReason } from './protocol';

const GONE = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
let seq = 0;

/** 묻고, 멈추는 함수를 돌려준다. on은 워커가 보낸 것마다(end를 부르면 끝), fail은 끝까지 가지 못한 까닭을 한 번. missing은 워커의 파일을 받지 못했을 때의 말 */
export function work<M extends { id: number; type: string }>(make: () => Worker, ask: (id: number) => object, on: (m: M, end: () => void) => void, fail: (why: string) => void, missing: string): () => void {
  const id = ++seq;
  let w: Worker | null = null;
  let off = false;
  const end = (): void => {
    if (off) return;
    off = true;
    w?.terminate();
  };
  const lose = (why: string): void => {
    if (off) return;
    end();
    fail(why);
  };
  try {
    w = make();
    w.onmessage = ({ data: m }: MessageEvent<M>) => {
      if (off || (m.id && m.id !== id)) return;
      const { message } = m as { message?: string };
      if (m.type === 'error') lose(message ? failReason(message) : GONE);
      else on(m, end);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE) : missing);
    };
    w.onmessageerror = () => lose(GONE);
    w.postMessage(ask(id));
  } catch (e) {
    lose(failReason(errorText(e)));
  }
  return end;
}
