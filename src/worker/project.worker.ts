/**
 * 투영도 워커(562차): 보이는 선과 숨은 선을 갈라(src/app/project.ts · projectdxf.ts) DXF · PDF(565차 — projectpdf.ts) 글로 돌려준다. 멈추기는 워커를 끝내는 것뿐이다.
 * 자유 곡면의 식까지 풀어야 해 검사 워커(간섭 · 구멍)보다 커서, 그쪽에 얹지 않고 투영도를 저장할 때만 받는다. 진행률은 100ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import type { ProjectRequest, ProjectResponse } from '../app/projectdxf';
import { drawProjection } from '../app/projectpdf';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = ({ data: req }: MessageEvent<ProjectRequest>) => {
  if (!req) return;
  let last = 0;
  try {
    const result = drawProjection(req, (done, total) => {
      const now = performance.now();
      if (now - last < 100 && done < total) return;
      last = now;
      ctx.postMessage({ id: req.id, type: 'progress', done, total } satisfies ProjectResponse);
    });
    ctx.postMessage({ id: req.id, type: 'project', result } satisfies ProjectResponse);
  } catch (e) {
    ctx.postMessage({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) } satisfies ProjectResponse);
  }
};

// 받은 것을 풀지 못하면(어느 요청인지 모른다) id 0 오류로 알린다 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => ctx.postMessage({ id: 0, type: 'error', message: '' } satisfies ProjectResponse);
