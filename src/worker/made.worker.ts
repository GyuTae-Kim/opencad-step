/**
 * 전에 만든 부품 찾기 워커(617차): 고른 파일들을 하나씩 읽어 찾을 부품과 견주고(src/app/madejob.ts), 파일 하나를 볼 때마다 그 줄을 넘긴다. 제품 탭에서 「찾기」를 누를 때 받는다.
 * 다 찾은 뒤에도 지금 문서를 쥐고 남아 고른 줄을 겹쳐 그릴 재료를 셈한다. 멈추기는 워커를 끝내는 것뿐이고, 그 뒤에 겹쳐 보면 새 워커가 다시 읽는다. 파일은 이 브라우저 밖으로 나가지 않는다
 */
/// <reference lib="webworker" />
import { Finder, type MadeFind, type MadeResponse, type MadeShow } from '../app/madejob';
import { errorText } from '../app/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: MadeResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);
const finder = new Finder();
/** 찾는 동안 물은 겹쳐 보기. 파일 하나를 다 볼 때마다 먼저 답한다(파일의 바이트를 기다리는 사이에 메시지가 들어온다) */
const waiting: MadeShow[] = [];
let busy = false;

async function run(req: MadeFind | MadeShow): Promise<void> {
  const { id } = req;
  let last = 0;
  const step = (m: { fraction: number; stage: string; file?: number }): void => {
    const t = performance.now();
    if (t - last < 100) return;
    last = t;
    say({ id, type: 'progress', ...m });
  };
  try {
    if (req.type === 'show') {
      const overlay = await finder.show(req, (fraction) => step({ fraction, stage: '파일 읽는 중' }));
      return say({ id, type: 'shown', overlay }, overlay ? [overlay.edges.buffer, overlay.now.buffer, overlay.old.buffer] : []);
    }
    await finder.find(req, (m) => (m.type === 'progress' ? step(m) : say({ id, ...m })), async () => {
      for (let q = waiting.shift(); q; q = waiting.shift()) await run(q);
    });
  } catch (e) {
    say({ id, type: 'error', message: errorText(e) });
  }
}
ctx.onmessage = async ({ data }: MessageEvent<MadeFind | MadeShow>) => {
  if (!data) return;
  if (busy) return void (data.type === 'show' && waiting.push(data));
  busy = true;
  await run(data);
  for (let q = waiting.shift(); q; q = waiting.shift()) await run(q);
  busy = false;
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
