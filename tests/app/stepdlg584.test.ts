// @vitest-environment jsdom
/**
 * 584차: 조립 차례 PDF를 워커에 맡기는 길(projectrun.ts) — 앱을 띄우지 않고 대역 워커로: 쪽이 많으면 그리기 전에 몇 쪽인지 묻고, 저장을 눌러야 그린다. 닫거나 멈추면 워커를 끝내고 저장하지 않는다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import type { ProjectDone } from '../../src/app/projectdxf';
import { runProjection } from '../../src/app/projectrun';
import { asked } from '../partcheck';
import { camera, load } from '../centercheck';
import { cube, StepText } from '../stepText';

interface Sent {
  id: number;
  type: string;
  order?: { tree: unknown };
  notes?: boolean;
}
class FakeWorker {
  static last: FakeWorker;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  readonly got: Sent[] = [];
  ended = 0;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(m: Sent): void {
    this.got.push(m);
  }
  terminate(): void {
    this.ended++;
  }
  say(m: object): void {
    this.onmessage!({ data: { id: this.got[0]!.id, ...m } });
  }
}
const DONE: ProjectDone = { text: '%PDF', size: [1, 1], lines: [1, 0, 0], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 }, items: [2, 1], sheet: { paper: 'A4', scale: 1, pages: 48 }, order: { steps: 46, groups: 2, hung: 3, alone: 4, turned: 5, unseen: 1 } };
const saved = globalThis.Worker;

describe('584차 조립 차례의 쪽이 많을 때', () => {
  const w = new StepText();
  w.product('p', [cube(w, 10).solid], w.context());
  const d = load(w);
  const start = async () => {
    const waits: string[] = [];
    const job = runProjection(d as never, d.scene.meshes, camera([1, -1, 1]), { how: 'view', steps: true, notes: true, parts: asked(d) }, null, (msg) => {
      waits.push(msg);
      return () => void waits.push('닫음');
    });
    await vi.waitFor(() => expect(FakeWorker.last.got).toHaveLength(1));
    return { job, waits, worker: FakeWorker.last };
  };
  const box = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog.dlg');
  beforeEach(() => {
    globalThis.Worker = FakeWorker as never;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    closeDialog();
    vi.useRealTimers();
    globalThis.Worker = saved;
  });

  it('몇 쪽인지 말하고 묻는 동안은 진행 알림을 걷고, 저장을 누르면 이어서 그린다', async () => {
    const { job, waits, worker } = await start();
    // 조립 차례에는 전체 치수를 넣지 않고, 떼는 나무를 함께 보낸다
    expect([worker.got[0]!.type, worker.got[0]!.notes, worker.got[0]!.order!.tree]).toEqual(['project', false, { own: [0] }]);
    vi.advanceTimersByTime(500);
    expect(waits).toEqual(['조립 차례를 찾아 단계마다 그리는 중입니다.']);
    worker.say({ type: 'many', steps: 46, pages: 47 });
    expect(waits.at(-1)).toBe('닫음');
    expect(box()!.querySelector('.dlg-title')!.textContent).toBe('조립 차례 PDF로 저장');
    const texts = [...box()!.querySelectorAll('.dlg-text')].map((p) => p.textContent!);
    expect(texts[0]).toBe('조립 단계가 46개라 PDF가 적어도 47쪽입니다. 부품이 많으면 오래 걸릴 수 있습니다.');
    box()!.querySelector<HTMLButtonElement>('.dlg-actions button')!.click();
    expect([box(), worker.got.map((m) => m.type), worker.ended]).toEqual([null, ['project', 'go'], 0]);
    vi.advanceTimersByTime(500);
    expect(waits.at(-1)).toBe('조립 차례를 찾아 단계마다 그리는 중입니다.');
    worker.say({ type: 'project', result: DONE });
    const r = (await job.done)!;
    expect([r.tail, worker.ended, waits.at(-1)]).toEqual(['-assembly-steps.pdf', 1, '닫음']);
    expect(r.notes[0]).toBe('조립 차례를 PDF로 저장했습니다: 용지 A4 · 단계 46개 · 모두 48쪽 · 부품 1개.');
    // 585차: 쪽마다 적은 것은 되풀이하지 않는다
    expect(r.notes).toHaveLength(3);
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) for (const t of [...r.notes, ...texts, ...waits.filter((x) => x !== '닫음'), '조립 차례 PDF로 저장', '조립 차례대로 한 단계씩']) expect.soft(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
  });

  it('묻는 창을 닫으면 그만두고, 묻는 동안 다른 저장이 멈추면 창도 닫힌다', async () => {
    const a = await start();
    a.worker.say({ type: 'many', steps: 46, pages: 47 });
    box()!.querySelector<HTMLButtonElement>('.dlg-close')!.click();
    expect([await a.job.done, a.worker.ended, a.worker.got.length, box()]).toEqual([null, 1, 1, null]);
    const b = await start();
    b.worker.say({ type: 'many', steps: 46, pages: 47 });
    b.job.stop();
    expect([await b.job.done, b.worker.ended, b.worker.got.length, box()]).toEqual([null, 1, 1, null]);
  });
});
