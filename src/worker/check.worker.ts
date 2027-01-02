/**
 * 검사 워커: 간섭 검사(src/app/interference.ts)를 화면 밖에서 돌린다. 그물(형상 좌표·자리 변환)을 받아 결과를 돌려준다.
 * 간섭 쌍을 찾으면 먼저 보내고(pairs), 두 그물이 모두 닫힌 입체인 쌍의 겹친 부피를 광선 격자로 어림해 다시 보낸다(done — 강조 삼각형 번호는 빼고(351차),
 * src/app/overlap.ts, 쌍 차례대로 4초 한도). 진행률은 100ms에 한 번 이하로 알린다(겹친 부피를 구하는 동안은 phase 'volume').
 * 587차: 조립 차례를 고치는 동안(src/app/assembly.ts)은 떼는 셈을 한 번 해 두고, 고칠 때마다 그 답에서 단계를 다시 짓는다 — 이 요청을 받은 워커는 끝내지 않고 둔다.
 * 591차: 끼움 찾기(src/app/fits.ts)는 놓인 자리까지 받아 축과 구멍의 짝을 한 번에. 593차: 체결 부품 찾기(src/app/fasten.ts)도
 * 602차: 굽힌 관과 봉 알아보기(src/app/tubes.ts)도 형상마다 한 번씩. 603차: 용접 이음 찾기(src/app/weld.ts)는 볼트로 죈 짝을 가리려고 체결 부품을 먼저 찾는다
 * 629차: O링 자리 찾기(src/app/gland.ts)도 놓인 자리까지 받아 한 번에. 630차: 기어의 이와 맞물림(src/app/gearmesh.ts)도
 * 588차: 판금 알아보기(src/app/sheetmetal.ts)도 형상마다 한 번씩. 592차: 가공 견적은 판금 · 소재의 꼴(src/app/stock.ts) · 구멍을 한 번에
 * 557차: 구멍 찾기(src/app/holes.ts)도 여기서 — 서로 다른 형상마다 한 번씩 찾아 형상 차례대로 결과를 돌려준다. 571차: 구멍이 고르게 놓인 피치원(src/app/pitch.ts)까지. 572차: 고른 간격으로 늘어선 줄과 격자(src/app/lattice.ts)까지. 582차: 분해 보기 「조립한 방향으로」의 떼는 차례(src/app/unmake.ts)도
 */
/// <reference lib="webworker" />
import { orderDesk, type OrderDesk, type OrderRequest, type OrderResponse, sheetOf } from '../app/assembly';
import { type FastenRequest, type FastenResponse, findFasteners } from '../app/fasten';
import { findFits, type FitRequest, type FitResponse } from '../app/fits';
import { findGears, type GearRequest, type GearResponse } from '../app/gearmesh';
import { findGlands, type GlandRequest, type GlandResponse } from '../app/gland';
import type { HoleRequest, HoleResponse } from '../app/holes';
import { findInterference, volumePair, type CheckRequest, type CheckResponse } from '../app/interference';
import { overlapVolumes } from '../app/overlap';
import { readHoles } from '../app/pitch';
import { readSheet, type SheetRequest, type SheetResponse } from '../app/sheetmetal';
import { readStock, type StockRequest, type StockResponse } from '../app/stock';
import { bentStock, readTube, type TubeRequest, type TubeResponse } from '../app/tubes';
import { unmake, type UnmakeRequest, type UnmakeResponse } from '../app/unmake';
import { findWelds, type WeldRequest, type WeldResponse } from '../app/weld';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

/** 587차: 고치는 중인 조립의 떼는 셈 */
let desk: OrderDesk | null = null;

ctx.onmessage = (ev: MessageEvent<CheckRequest | HoleRequest | SheetRequest | StockRequest | FitRequest | FastenRequest | GlandRequest | GearRequest | TubeRequest | WeldRequest | UnmakeRequest | OrderRequest>) => {
  const req = ev.data;
  if (!req) return;
  let last = 0;
  const progress = (done: number, total: number, phase?: 'volume') => {
    const now = performance.now();
    if (now - last < 100 && done < total) return;
    last = now;
    ctx.postMessage({ id: req.id, type: 'progress', done, total, ...(phase ? { phase } : {}) } satisfies CheckResponse);
  };
  try {
    if (req.type === 'holes') {
      const holes = req.shapes.map((x, i) => {
        progress(i, req.shapes.length);
        return readHoles(x);
      });
      ctx.postMessage({ id: req.id, type: 'holes', holes } satisfies HoleResponse);
      return;
    }
    if (req.type === 'sheets') {
      const sheets = req.shapes.map((x, i) => {
        progress(i, req.shapes.length);
        return readSheet(x, req.level);
      });
      ctx.postMessage({ id: req.id, type: 'sheets', sheets } satisfies SheetResponse);
      return;
    }
    if (req.type === 'stocks') {
      const list = req.shapes.map((x, i) => {
        progress(i, req.shapes.length);
        const sheet = readSheet(x, true);
        // 603차: 굽힌 관과 봉은 펴서 자를 길이의 소재로. 609차: 판금으로 읽힌 것도 — 두 쪽으로 굽힌 각봉은 판금으로도 읽히지만 펴면 겹쳐, 전에는 덩어리로 적었다(펴지는 판금은 견적이 이 답을 쓰지 않는다)
        return { sheet, stock: bentStock(x, readStock(x)), holes: readHoles(x) };
      });
      ctx.postMessage({ id: req.id, type: 'stocks', list } satisfies StockResponse);
      return;
    }
    if (req.type === 'tubes') {
      const result = req.shapes.map((x, i) => {
        progress(i, req.shapes.length);
        return readTube(x);
      });
      ctx.postMessage({ id: req.id, type: 'tubes', result } satisfies TubeResponse);
      return;
    }
    if (req.type === 'welds') {
      const result = findWelds(req.shapes, req.seats, req, findFasteners(req.shapes, req.seats), (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'welds', result } satisfies WeldResponse);
      return;
    }
    if (req.type === 'fits') {
      const result = findFits(req.shapes, req.seats, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'fits', result } satisfies FitResponse);
      return;
    }
    if (req.type === 'glands') {
      const result = findGlands(req.shapes, req.seats, req.mm, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'glands', result } satisfies GlandResponse);
      return;
    }
    if (req.type === 'gears') {
      const result = findGears(req.shapes, req.seats, req.mm, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'gears', result } satisfies GearResponse);
      return;
    }
    if (req.type === 'fasteners') {
      const result = findFasteners(req.shapes, req.seats, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'fasteners', result } satisfies FastenResponse);
      return;
    }
    if (req.type === 'order') {
      const { shape } = req;
      if (shape) desk = orderDesk(shape.pieces, shape.tree, ([i]) => shape.kinds[i!]!, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'ordered', sheet: sheetOf(desk!, req.edit) } satisfies OrderResponse);
      return;
    }
    if (req.type === 'unmake') {
      const result = unmake(req.pieces, req.tree, (done, total) => progress(done, total));
      ctx.postMessage({ id: req.id, type: 'unmade', result } satisfies UnmakeResponse);
      return;
    }
    const result = findInterference(req.meshes, { onProgress: (done, total) => progress(done, total) });
    // 찾은 쌍을 먼저 보낸다(겹친 부피는 몇 초 걸릴 수 있다 — 화면은 쌍 목록부터 보인다)
    ctx.postMessage({ id: req.id, type: 'pairs', result } satisfies CheckResponse);
    last = 0;
    result.volumes = overlapVolumes(req.meshes, result.pairs, { onProgress: (done, total) => progress(done, total, 'volume') });
    // 351차(옮김 감사 ③): 겹친 부피 결과에는 강조 삼각형 번호를 다시 싣지 않는다 — 화면은 먼저 받은 쌍 목록(pairs)의 것을 잇는다(app.ts withTris)
    ctx.postMessage({ id: req.id, type: 'done', result: { ...result, pairs: result.pairs.map(volumePair) } } satisfies CheckResponse);
  } catch (e) {
    ctx.postMessage({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) } satisfies CheckResponse);
  }
};

// 254차: 화면이 보낸 것을 풀지 못하면(messageerror — 어느 요청인지 모른다) id 0 오류로 알린다(검사 번호는 1부터).
// 화면(app.ts runInterference)은 이것을 워커가 멈춘 것과 같은 길로 받아 「검사 중」을 끝낸다
ctx.onmessageerror = () => ctx.postMessage({ id: 0, type: 'error', message: '' } satisfies CheckResponse);
