/**
 * 590차: 부품 도면 한 벌의 시험 도우미 — 두 워커(투영도 · 검사)를 실제 코드로, 구조화 복제로 부르는 대역과, 저장한 PDF의 링크 · 책갈피를 되읽는 것
 */
import { vi } from 'vitest';
import type { Pdf } from './pdfread';

type Handler = ((e: unknown) => void) | null;
interface Scope {
  onmessage: Handler;
  postMessage: (m: unknown) => void;
}
/** trouble은 몇 번째 부품 물음에(1부터) 던질 말. 'crash'면 워커가 죽는다 */
export const desk = { live: 0, asked: 0, trouble: null as ((n: number) => string | null) | null };
/** Worker를 갈아 끼운다(되돌리기는 vi.unstubAllGlobals). compare면 견주기 워커도(595차 — 앞 판을 고르는 시험에서만) */
export async function installWorkers(compare = false, mill = false, print = false, wrench = false, torch = false, drain = false, pack = false, coat = false, pull = false, made = false): Promise<void> {
  const scopes: Record<string, Scope> = {};
  for (const [name, load] of [['project', () => import('../src/worker/project.worker')], ['check', () => import('../src/worker/check.worker')], ...(compare ? [['compare', () => import('../src/worker/compare.worker')] as const] : []), ...(mill ? [['mill', () => import('../src/worker/mill.worker')] as const] : []), ...(print ? [['print', () => import('../src/worker/print.worker')] as const] : []), ...(wrench ? [['wrench', () => import('../src/worker/wrench.worker')] as const] : []), ...(torch ? [['torch', () => import('../src/worker/torch.worker')] as const] : []), ...(drain ? [['drain', () => import('../src/worker/drain.worker')] as const] : []), ...(pack ? [['pack', () => import('../src/worker/pack.worker')] as const] : []), ...(coat ? [['coat', () => import('../src/worker/coat.worker')] as const] : []), ...(pull ? [['pull', () => import('../src/worker/pull.worker')] as const] : []), ...(made ? [['made', () => import('../src/worker/made.worker')] as const] : [])] as const) {
    scopes[name] = { onmessage: null, postMessage: () => {} };
    vi.stubGlobal('self', scopes[name]);
    await load();
  }
  vi.unstubAllGlobals();
  class Direct {
    onmessage: Handler = null;
    onerror: Handler = null;
    private off = false;
    private readonly scope: Scope;
    /** jsdom에서 구조화 복제한 형식 배열은 다른 세계의 것이라 장면을 읽지 못한다(docmake.ts의 instanceof): 견주기 워커의 답은 그대로 건넨다 */
    private readonly raw: boolean;
    private readonly plain: boolean;
    constructor(url: URL) {
      desk.live++;
      this.plain = String(url).includes('made');
      this.raw = this.plain || String(url).includes('compare');
      this.scope = scopes[['project', 'compare', 'mill', 'print', 'wrench', 'torch', 'drain', 'pack', 'coat', 'pull', 'made'].find((x) => String(url).includes(x)) ?? 'check']!;
    }
    postMessage(m: { id: number; type: string }): void {
      // 고른 파일(Blob)은 jsdom의 것이라 복제할 수 없다: 전에 만든 부품 찾기의 물음은 그대로 건넨다(617차)
      const sent: unknown = this.plain ? m : structuredClone(m);
      queueMicrotask(() => {
        if (this.off) return;
        const bad = m.type === 'part' ? desk.trouble?.(++desk.asked) : null;
        if (bad === 'crash') return this.onerror?.({ preventDefault: () => {}, message: 'worker died' });
        if (bad) return this.onmessage?.({ data: { id: m.id, type: 'error', message: bad } });
        this.scope.postMessage = (r) => void (this.off || this.onmessage?.({ data: this.raw ? r : structuredClone(r) }));
        this.scope.onmessage?.({ data: sent });
      });
    }
    terminate(): void {
      if (!this.off) desk.live--;
      this.off = true;
    }
  }
  vi.stubGlobal('Worker', Direct);
}

const MM = 25.4 / 72;
/** 링크(누르는 네모는 종이 mm)와 책갈피. 가리키는 것은 몇째 쪽인지(0부터) */
export function waysOf({ text, catalog, pages }: Pdf): { links: { page: number; box: number[]; to: number }[]; marks: { title: string; to: number }[] } {
  const object = (n: number): string => new RegExp(`\\n${n} 0 obj\\n([^]*?)\\nendobj`).exec(text)![1]!;
  const seat = new Map([.../\/Kids \[([^\]]*)\]/.exec(object(2))![1]!.matchAll(/(\d+) 0 R/g)].map((m, i) => [Number(m[1]), i]));
  const links = [...seat].flatMap(([n, page]) => [...object(n).matchAll(/\/Rect \[([\d. ]+)\][^>]*\/Dest \[(\d+) 0 R \/Fit\]/g)].map((m) => ({ page, box: m[1]!.split(' ').map((v) => Number(v) * MM), to: seat.get(Number(m[2]))! })));
  const marks: { title: string; to: number }[] = [];
  const root = /\/Outlines (\d+) 0 R/.exec(catalog)?.[1];
  for (let n = root ? Number(/\/First (\d+)/.exec(object(Number(root)))![1]) : 0; n && marks.length <= pages.length; n = Number(/\/Next (\d+)/.exec(object(n))?.[1] ?? 0)) marks.push({ title: String.fromCharCode(.../<feff([0-9a-f]*)>/.exec(object(n))![1]!.match(/.{4}/g)!.map((h) => parseInt(h, 16))), to: seat.get(Number(/\/Dest \[(\d+)/.exec(object(n))![1]))! });
  return { links, marks };
}
