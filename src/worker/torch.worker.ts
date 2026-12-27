/**
 * 용접 토치 워커(611차): 이음마다 토치를 댈 수 있는 구간을 화면 밖에서 셈한다(src/app/torch.ts). 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findTorch } from '../app/torch';
import type { TorchRequest, TorchResponse } from '../app/torchask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: TorchResponse): void => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<TorchRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id } = req;
  let last = 0;
  try {
    const result = findTorch(req, (done, total) => {
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      say({ id, type: 'progress', done, total });
    });
    say({ id, type: 'torch', result });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
