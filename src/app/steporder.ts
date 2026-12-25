/**
 * 문서 하나의 조립 차례(587차 — 분해 조각 안, 첫 화면 JS 밖): 사람이 고친 목록과 되돌리기, 그 차례를 셈하는 검사 워커, 최근 문서 항목에 남기기.
 * 목록(stepview.ts) · 분해 보기의 「조립한 방향으로」(explodebar.ts) · 조립 차례 PDF(projectrun.ts) · 부품표 CSV(bom.ts)가 이것 하나를 본다
 *
 * - 고치지 않았으면(steps가 null) 앱이 셈한 차례다. 조립 차례 PDF와 같은 셈이라 단계의 수와 차례가 그 쪽과 같다
 * - 떼는 셈은 한 번 하고 워커에 둔다. 고칠 때마다 단계만 다시 짓는다. 목록을 닫으면 워커를 끝내고, 다시 필요하면 처음부터
 * - 설계를 고친 파일: 이름이 같고 크기가 다른 최근 문서에 고친 차례가 있으면 이어 쓴다. 없어진 부품은 빼고, 새 부품은 앱이 넣은 단계를 말한다(news)
 */
import type { OrderRequest, OrderResponse, OrderSheet } from './assembly';
import type { PartAsk } from './bom';
import type { StepDoc } from './doc';
import { wayAsk, wayPlan, type ExplodePlan } from './explode';
import { errorText, failReason } from './protocol';
import { cleanEntries, type RecentBackend } from './recent';
import { askOf, type HandStep, pack, readable, same, seatWords, stepsOf, unpack } from './stepedit';

/** 앱이 넘기는 것 */
export interface OrderHost {
  /** 부품표의 번호와 이름. 문서를 바꿨으면 null */
  parts(d: StepDoc): Promise<PartAsk | null>;
  /** 최근 문서의 저장소 */
  store(): RecentBackend | null;
  /** 차례나 나아간 만큼이 바뀌었다 */
  changed(d: StepDoc): void;
  /** 워커 파일을 받지 못했다(앱의 「다시 시도」 알림) */
  lost(e: Event, again: () => void): void;
}
type Reply = OrderResponse | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string };
type Steps = readonly HandStep[] | null;

/** 저장소에 쓰는 차례: 읽고 고쳐 쓰는 일이 서로 앞지르지 않게 */
let writing: Promise<unknown> = Promise.resolve();

export class StepOrder {
  /** 고친 목록(null이면 앱의 차례)과 셈한 차례, 부품의 번호 */
  steps: Steps = null;
  sheet: OrderSheet | null = null;
  parts: PartAsk | null = null;
  /** 그물의 번호마다의 id(sheet의 수가 가리키는 것) */
  readonly ids: string[];
  readonly words: Map<string, string>;
  /** 셈하는 중이면 나아간 만큼(0 ~ 1) */
  busy: number | null = null;
  failed: string | null = null;
  /** 앞 파일에서 이어 쓴 것: 없어진 부품들의 이름. 새 부품은 added(번호는 셈한 뒤) */
  news: { lost: string[]; added: OrderSheet['added'] } | null = null;
  /** 최근 문서에 남기지 못했는지(고친 뒤에 안다) */
  loose = false;
  readonly back: Steps[] = [];
  readonly ahead: Steps[] = [];
  /** 목록이 열려 있는 동안은 워커를 둔다 */
  hold = false;
  private worker: Worker | null = null;
  private seq = 0;
  private plan_: { sheet: OrderSheet | null; plan: ExplodePlan } | null = null;

  constructor(
    private readonly host: OrderHost,
    readonly d: StepDoc,
  ) {
    const on = new Set(this.items().map((x) => x.id));
    this.ids = d.scene.meshes.filter((m) => on.has(m.id) && m.positions.length >= 9).map((m) => m.id);
    this.words = seatWords(d);
  }

  /** 움직일 묶음(표현 PMI는 제자리) */
  private items(): (StepDoc['scene']['meshes'][number] | StepDoc['scene']['lines'][number] | NonNullable<StepDoc['scene']['points']>[number])[] {
    const { d } = this;
    return [...d.scene.meshes, ...d.scene.lines, ...(d.scene.points ?? [])].filter((x) => !d.vis.pmiIds.has(x.id));
  }

  /** 분해 보기의 계획(아직 셈하지 않았으면 옮길 것이 없는 계획) */
  plan(): ExplodePlan {
    if (this.plan_?.sheet !== this.sheet || !this.plan_) this.plan_ = { sheet: this.sheet, plan: wayPlan(this.items(), this.d.scene.meshes, this.d.products, this.sheet?.way ?? null) };
    return this.plan_.plan;
  }
  /** 부품이 놓이는 단계(1부터. 하위 조립 안의 것은 그것을 짓는 단계). 고치지 않았으면 0 */
  stepOf(id: string): number {
    const w = this.words.get(id);
    return w && this.steps ? this.steps.findIndex((s) => s.parts.some((l) => l.includes(w))) + 1 : 0;
  }

  /** 셈한 것이 없으면 셈하기 시작한다 */
  need(): void {
    if (this.sheet || this.busy !== null || this.failed) return;
    void this.run();
  }
  /** 다시 셈한다(못 했을 때) */
  retry(): void {
    this.failed = null;
    void this.run();
  }
  /** 목록을 고친다. 앞의 것은 되돌리기에 */
  edit(next: Steps): void {
    if (same(next, this.steps)) return;
    this.back.push(this.steps);
    this.ahead.length = 0;
    this.put(next);
  }
  undo(): void {
    if (!this.back.length) return;
    this.ahead.push(this.steps);
    this.put(this.back.pop()!);
  }
  redo(): void {
    if (!this.ahead.length) return;
    this.back.push(this.steps);
    this.put(this.ahead.pop()!);
  }
  private put(next: Steps): void {
    this.steps = next;
    this.news = null;
    this.save();
    void this.run();
  }

  /** 다시 삼각화했거나 부품 파일을 더한 문서로 */
  carry(to: StepDoc): StepOrder {
    const out = new StepOrder(this.host, to);
    if (this.steps) out.steps = unpack(pack(this.steps, this.d), to, to.scene.meshes.length === this.d.scene.meshes.length).steps;
    return out;
  }

  /** 워커를 끝낸다(문서를 바꿀 때, 목록을 닫을 때) */
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = null;
    this.seq++;
  }
  /** 목록을 닫았다: 셈하는 중이면 끝난 뒤에 */
  release(): void {
    this.hold = false;
    if (this.busy === null) this.stop();
  }

  private async run(): Promise<void> {
    const id = ++this.seq;
    this.busy = 0;
    this.host.changed(this.d);
    this.parts ??= await this.host.parts(this.d);
    if (this.seq !== id) return;
    // 기다리는 동안 문서를 바꿨다
    if (!this.parts) return void (this.busy = null);
    const { d, ids } = this;
    const end = (go: () => void): void => {
      this.busy = null;
      go();
      if (!this.hold || this.failed) this.stop();
      this.host.changed(d);
    };
    const fail = (message?: string): void => end(() => (this.failed = message ? failReason(message) : '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'));
    try {
      let shape: OrderRequest['shape'];
      if (!this.worker) {
        const kind = new Map(this.parts.list.flatMap((x, i) => x.places.flatMap((l) => l.map((m) => [m, i] as const))));
        shape = { ...wayAsk(this.items(), d.scene.meshes, d.products, d.faces, (n) => n.name || n.productId), kinds: ids.map((m) => kind.get(m) ?? -1) };
        this.worker = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-order' });
      }
      const w = this.worker;
      w.onmessage = ({ data: m }: MessageEvent<Reply>) => {
        if (this.worker !== w || (m.id && m.id !== this.seq)) return;
        if (m.type === 'progress') {
          this.busy = m.done / m.total;
          this.host.changed(d);
        } else if (m.type === 'ordered') end(() => this.take(m.sheet));
        else fail(m.message);
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if (this.worker !== w) return;
        if ('message' in ev) fail(ev.message);
        else {
          fail();
          this.host.lost(ev, () => this.retry());
        }
      };
      w.onmessageerror = () => fail();
      w.postMessage({ id, type: 'order', ...(shape ? { shape } : {}), edit: this.steps && askOf(this.steps, ids, this.words) } satisfies OrderRequest);
    } catch (e) {
      fail(errorText(e));
    }
  }
  private take(sheet: OrderSheet): void {
    this.sheet = sheet;
    if (!this.steps) return;
    // 목록을 셈한 단계와 같게: 하위 조립을 짓는 단계는 그것을 끼우는 단계 앞으로 오고, 앱이 넣은 새 부품이 든다
    this.steps = stepsOf(sheet, this.ids, this.words);
    if (sheet.added.length) this.news = { lost: this.news?.lost ?? [], added: sheet.added };
    if (this.news) this.save();
  }

  /** 최근 문서 항목에 남긴다(고치지 않은 차례면 뺀다) */
  private save(): void {
    const { d, steps } = this;
    const b = this.host.store();
    const key = d.recentKey;
    const data = steps && pack(steps, d);
    writing = writing.then(async () => {
      let ok = false;
      try {
        const e = b && key ? cleanEntries(await b.entries()).find((x) => x.id === key) : undefined;
        if (e) {
          // 고치지 않은 차례로 되돌린 것도 적는다: 다시 열 때 이름이 같은 앞 파일의 것을 잇지 않게
          await b!.touch({ ...e, order: data } as typeof e);
          ok = true;
        }
      } catch {
        /* 저장소를 못 쓰는 환경 */
      }
      if (this.loose === (!ok && !!data)) return;
      this.loose = !ok && !!data;
      this.host.changed(d);
    });
  }
}

/** 최근 문서에 남은 고친 차례를 잇는다: 같은 파일의 것, 없으면 이름이 같은 파일의 가장 새것. 없으면 null */
export async function storedOrder(host: OrderHost, d: StepDoc): Promise<StepOrder | null> {
  const b = host.store();
  if (!b || !d.recentKey) return null;
  try {
    await writing;
    const list = cleanEntries(await b.entries()) as (ReturnType<typeof cleanEntries>[number] & { order?: unknown })[];
    const own = list.find((e) => e.id === d.recentKey);
    const from = own?.order !== undefined ? own : list.filter((e) => e.order && e.id !== d.recentKey && e.name === d.name).sort((a, c) => c.time - a.time)[0];
    if (!from || !readable(from.order)) return null;
    const { steps, lost } = unpack(from.order, d, from === own);
    if (!steps.length) return null;
    const out = new StepOrder(host, d);
    out.steps = steps;
    if (from !== own) out.news = { lost, added: [] };
    return out;
  } catch {
    return null;
  }
}
