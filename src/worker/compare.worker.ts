/**
 * 견주기 워커(566차): 앞 판과 지금 문서를 읽어 달라진 부품과 겹쳐 그릴 앞 판의 형상(src/app/comparejob.ts)을 돌려준다. 정보 탭 「앞 판과 견주기…」에서 파일을 고른 뒤에만 받는다.
 * 견준 뒤에도 달라진 부품의 형상을 쥐고 남아, 화면이 고른 줄의 달라진 면(567차)과 종이에 넣을 그림(570차)을 셈한다(파일을 다시 읽지 않는다). 달라진 것이 없으면 화면이 끝낸다.
 * 589차: 고른 부품을 STEP으로 저장하는 일(src/app/stepjob.ts)도 — 파일을 다시 읽어 색인하는 코드가 여기에 다 있다. 한 번 답하고 끝난다.
 * 625차: 부품을 빼고 정보를 지운 STEP(src/app/scrubjob.ts)도 — 만든 파일을 다시 열어 확인한 뒤 한 번 답하고 끝난다.
 * 626차: 그 파일에서 뺄 만한, 밖에서 보이지 않는 부품 찾기(src/app/unseen.ts)도.
 * 595차: 부품 도면과 견적에 쓸 앞 판의 문서와 부품 짝(src/app/revisejob.ts)도 — 한 번 답하고 끝난다.
 * 멈추기는 워커를 끝내는 것뿐이다. 문서를 연 해석 워커는 질량 속성 적분과 곡면 정의를 쥐고 있어 같이 쓰지 않는다. 진행률은 단계가 바뀌거나 100ms에 한 번 알린다
 */
/// <reference lib="webworker" />
import type { RowPicture } from '../app/comparedraw';
import { compareFiles, type CompareRequest, type CompareResponse, type DetailRequest, ReadFailed, type RowDetail } from '../app/comparejob';
import { collectTransfers, errorText, TRANSFER_MAX } from '../app/protocol';
import { reviseFiles, type ReviseRequest, type ReviseResponse } from '../app/revisejob';
import { type ScrubAnswer, type ScrubAsk, scrubParts } from '../app/scrubjob';
import { findUnseen, type UnseenAnswer, type UnseenAsk } from '../app/unseen';
import { extractParts, type StepAnswer, type StepAsk } from '../app/stepjob';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: CompareResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

let detail: ((row: number) => RowDetail) | null = null;
let picture: ((row: number) => RowPicture | null) | null = null;

async function extract(req: StepAsk | ScrubAsk | UnseenAsk): Promise<void> {
  const { id } = req;
  const tell = (m: StepAnswer | ScrubAnswer | UnseenAnswer): void => ctx.postMessage(m);
  let last = 0;
  // 백분율이 바뀔 때만 알린다
  const step = (fraction: number): void => {
    if (Math.round(fraction * 100) > last) tell({ id, type: 'progress', fraction: (last = Math.round(fraction * 100)) / 100 });
  };
  try {
    if (req.type === 'unseen') return tell({ id, type: 'unseen', sights: findUnseen(req, step) });
    tell(req.type === 'scrub' ? { id, type: 'scrubbed', result: await scrubParts(req, step) } : { id, type: 'extracted', result: await extractParts(req, step) });
  } catch (e) {
    tell({ id, type: 'error', message: errorText(e) });
  }
}

async function revise(req: ReviseRequest): Promise<void> {
  const { id } = req;
  const tell = (m: ReviseResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);
  try {
    const result = await reviseFiles(req, throttled((fraction, stage) => tell({ id, type: 'progress', fraction, stage })));
    tell({ id, type: 'revised', result }, collectTransfers(result, TRANSFER_MAX));
  } catch (e) {
    tell({ id, type: 'error', message: errorText(e), ...(e instanceof ReadFailed ? { side: e.side, ...(e.detail ? { detail: e.detail } : {}) } : {}) });
  }
}
/** 진행률을 단계가 바뀌거나 100ms에 한 번 */
function throttled(tell: (fraction: number, stage: string) => void): (fraction: number, stage: string) => void {
  let [last, was] = [0, ''];
  return (fraction, stage) => {
    const t = performance.now();
    if (stage === was && t - last < 100) return;
    [last, was] = [t, stage];
    tell(fraction, stage);
  };
}

ctx.onmessage = async ({ data: req }: MessageEvent<CompareRequest | DetailRequest | StepAsk | ScrubAsk | UnseenAsk | ReviseRequest>) => {
  if (!req) return;
  if ('type' in req) return req.type === 'revise' ? revise(req) : extract(req);
  const { id } = req;
  if ('row' in req) {
    const { row, draw } = req;
    try {
      if (draw) return post({ id, type: 'picture', row, picture: picture!(row) });
      const r = detail!(row);
      post({ id, type: 'detail', row, detail: r }, [r.edges.buffer as ArrayBuffer]);
    } catch (e) {
      post({ id, type: draw ? 'picture' : 'detail', row, fail: errorText(e) });
    }
    return;
  }
  try {
    const result = await compareFiles(
      req,
      throttled((fraction, stage) => post({ id, type: 'progress', fraction, stage })),
      (...ways) => ([detail, picture] = ways),
    );
    post({ id, type: 'done', result }, collectTransfers(result, TRANSFER_MAX));
  } catch (e) {
    post({ id, type: 'error', message: errorText(e), ...(e instanceof ReadFailed ? { side: e.side, ...(e.detail ? { detail: e.detail } : {}) } : {}) });
  }
};

// 받은 것을 풀지 못하면 id 0 오류로 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => post({ id: 0, type: 'error', message: '' });
