/**
 * 투영도 워커(562차): 보이는 선과 숨은 선을 갈라(src/app/project.ts · projectdxf.ts) DXF · PDF(565차 — projectpdf.ts) 글로 돌려준다. 멈추기는 워커를 끝내는 것뿐이다.
 * 자유 곡면의 식까지 풀어야 해 검사 워커(간섭 · 구멍)보다 커서, 그쪽에 얹지 않고 투영도를 저장할 때만 받는다. 진행률은 100ms에 한 번 이하로 알린다
 * 584차: 조립 차례(steppdf.ts)는 차례부터 정하고, 쪽이 많으면 몇 쪽인지 알린 뒤 'go'를 받아야 그린다
 * 590차: 부품 도면 한 벌(partdraw.ts)은 곡면의 식을 먼저 한 번 받아 두고, 부품을 하나씩 물을 때마다 그 그림을 돌려준다
 */
/// <reference lib="webworker" />
import type { FaceSurfacePayload } from '../facesurf';
import { drawPart, type PartAnswer, type PartAsk, type ReadAnswer, type ReadAsk, readOne, type SurfaceAsk } from '../app/partdraw';
import type { ProjectDone, ProjectRequest, ProjectResponse } from '../app/projectdxf';
import { drawProjection } from '../app/projectpdf';
import { assembling } from '../app/steppdf';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
/** 단계가 이보다 많으면 그리기 전에 묻는다 */
const MANY = 30;

type Tell = (done: number, total: number) => void;
/** 물어 놓고 기다리는 일 */
let held: ((tell: Tell) => ProjectDone) | null = null;
/** 부품 도면 한 벌의 곡면의 식과, 견줄 앞 판의 것(595차) */
let surfaces: FaceSurfacePayload | null = null;
let before: FaceSurfacePayload | null = null;

ctx.onmessage = ({ data: req }: MessageEvent<ProjectRequest | PartAsk | ReadAsk | SurfaceAsk | { id: number; type: 'go' }>) => {
  if (!req) return;
  if (req.type === 'surfaces') {
    [surfaces, before] = [req.surfaces, req.was ?? null];
    return;
  }
  const { id } = req;
  let last = 0;
  const tell: Tell = (done, total) => {
    const now = performance.now();
    if (now - last < 100 && done < total) return;
    last = now;
    ctx.postMessage({ id, type: 'progress', done, total } satisfies ProjectResponse);
  };
  try {
    if (req.type === 'part') {
      ctx.postMessage({ id, type: 'part', result: drawPart(req.job, surfaces, tell, before, req.marks) } satisfies PartAnswer);
      return;
    }
    // 598차: 검사표에 적을 것을 부품에서 읽는다
    if (req.type === 'read') {
      ctx.postMessage({ id, type: 'read', result: readOne(req.job, surfaces, tell) } satisfies ReadAnswer);
      return;
    }
    let draw = held;
    held = null;
    if (req.type === 'project') {
      if (req.order && req.sheet) {
        // 차례를 정하는 데 나아간 것은 앞의 10분의 1로
        const job = assembling(req, req.sheet, (done, total) => tell(done / 10, total));
        const go = (then: Tell): ProjectDone => job.draw((done, total) => then(total + 9 * done, 10 * total));
        if (job.steps > MANY) {
          held = go;
          ctx.postMessage({ id, type: 'many', steps: job.steps, pages: job.pages } satisfies ProjectResponse);
          return;
        }
        draw = go;
      } else draw = (go) => drawProjection(req, go);
    }
    if (draw) ctx.postMessage({ id, type: 'project', result: draw(tell) } satisfies ProjectResponse);
  } catch (e) {
    ctx.postMessage({ id, type: 'error', message: e instanceof Error ? e.message : String(e) } satisfies ProjectResponse);
  }
};

// 받은 것을 풀지 못하면(어느 요청인지 모른다) id 0 오류로 알린다 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => ctx.postMessage({ id: 0, type: 'error', message: '' } satisfies ProjectResponse);
