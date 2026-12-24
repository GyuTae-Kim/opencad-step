/**
 * 견주기 워커(566차): 앞 판과 지금 문서를 읽어 달라진 부품과 겹쳐 그릴 앞 판의 형상(src/app/comparejob.ts)을 돌려준다. 정보 탭 「앞 판과 견주기…」에서 파일을 고른 뒤에만 받는다.
 * 견준 뒤에도 달라진 부품의 형상을 쥐고 남아, 화면이 고른 줄의 달라진 면(567차)과 종이에 넣을 그림(570차)을 셈한다(파일을 다시 읽지 않는다). 달라진 것이 없으면 화면이 끝낸다.
 * 멈추기는 워커를 끝내는 것뿐이다. 문서를 연 해석 워커는 질량 속성 적분과 곡면 정의를 쥐고 있어 같이 쓰지 않는다. 진행률은 단계가 바뀌거나 100ms에 한 번 알린다
 */
/// <reference lib="webworker" />
import type { RowPicture } from '../app/comparedraw';
import { compareFiles, type CompareRequest, type CompareResponse, type DetailRequest, ReadFailed, type RowDetail } from '../app/comparejob';
import { collectTransfers, errorText, TRANSFER_MAX } from '../app/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: CompareResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

let detail: ((row: number) => RowDetail) | null = null;
let picture: ((row: number) => RowPicture | null) | null = null;

ctx.onmessage = async ({ data: req }: MessageEvent<CompareRequest | DetailRequest>) => {
  if (!req) return;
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
  let last = 0;
  let was = '';
  try {
    const result = await compareFiles(
      req,
      (fraction, stage) => {
        const t = performance.now();
        if (stage === was && t - last < 100) return;
        last = t;
        was = stage;
        post({ id, type: 'progress', fraction, stage });
      },
      (...ways) => ([detail, picture] = ways),
    );
    post({ id, type: 'done', result }, collectTransfers(result, TRANSFER_MAX));
  } catch (e) {
    post({ id, type: 'error', message: errorText(e), ...(e instanceof ReadFailed ? { side: e.side, ...(e.detail ? { detail: e.detail } : {}) } : {}) });
  }
};

// 받은 것을 풀지 못하면 id 0 오류로 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => post({ id: 0, type: 'error', message: '' });
