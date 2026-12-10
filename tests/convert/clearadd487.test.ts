// @vitest-environment jsdom
/**
 * 487차: 변환 쪽 「목록 비우기」 바로 뒤에 넣은 파일의 상태 글(src/convert/tool.ts addFiles — 「더 넣었습니다」 판단)과 비운 뒤 늦게 끝난
 * 앞 파일(src/convert/queue.ts 차례 번호 round)을 진짜 쪽 모듈(mountStlConverter)과 가짜 변환기로 센다. 앞 파일이 멈춘 단계마다 따로 —
 *  - 해석 단계: 진짜 변환기의 cancel(app/client.ts ParseClient.cancel)은 기다리는 해석을 곧바로 거절한다 → 차례가 다음 사용자 동작 전에 풀린다
 *  - 변환기 조각을 받는 중(page.ts lazyWork — 첫 파일): 받은 변환기가 없어 cancel이 닿지 않는다 → 앞 파일 해석이 끝날 때까지 차례가 돈다
 *  - 읽기 전 거르기(queue.ts admit — 앞부분 읽기)·바이트 읽기(file.arrayBuffer): 해석을 아직 보내지 않아 cancel이 닿지 않는다
 * 비우기와 넣기는 사용자 동작 둘이라 사이에 매크로태스크 하나를 둔다.
 * 지킬 것: 빈 목록에 넣은 파일은 「파일 N개를 변환합니다.」(「더 넣었습니다」는 돌고 있는 목록에 더할 때만 — 대조), 늦게 끝난 앞 파일의
 * 결과·실패·진행은 새 목록 줄·상태·경고 칸에 섞이지 않는다(차례 번호가 버린다 — 가드).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type MeshWork, mountStlConverter } from '../../src/convert/page';
import { type MeshFile, type MeshTarget, outputName } from '../../src/convert/rules';

const ROOT = join(__dirname, '../..');
const bodyOf = (html: string) => /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');
const CV_BODY = bodyOf(readFileSync(join(ROOT, 'step-stl-converter/index.html'), 'utf8'));
const STEP_HEAD = new TextEncoder().encode('ISO-10303-21;\nHEADER;');

type Stage = 'admit' | 'read';
type Hold = Stage | 'parse';

/** 바이트를 가진 파일 꼴(jsdom File에는 arrayBuffer가 없다). hold 단계(admit — 앞부분 읽기, read — 통째 읽기)는 open()까지 붙잡는다 */
function fileOf(name: string, hold?: Stage) {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  const f = { held: false, open: () => open() };
  const bytes = async (stage: Stage, a?: number, b?: number): Promise<ArrayBuffer> => {
    if (stage === hold) {
      f.held = true;
      await gate;
    }
    return STEP_HEAD.slice(a, b).buffer;
  };
  const file = { name, size: STEP_HEAD.length, type: '', arrayBuffer: () => bytes('read'), slice: (a?: number, b?: number) => ({ arrayBuffer: () => bytes('admit', a, b) }) } as unknown as File;
  return Object.assign(f, { file });
}
const blobOf = (size: number): Blob => ({ size, type: 'model/stl', arrayBuffer: async () => new Uint8Array(size).buffer }) as unknown as Blob;
const meshOf = (name: string, t: MeshTarget): MeshFile => ({ blob: blobOf(1234), name: outputName(name, t.format), triangles: 1234, meshes: 2, units: 'mm' });

/**
 * 가짜 변환기: 이름이 hold로 시작하면 late()까지 끝나지 않는다. reach가 참이면 cancel이 진짜(ParseClient.cancel)처럼 기다리는 해석을 곧바로
 * 거절하고, 거짓이면 닿지 않는다(lazyWork가 변환기 조각을 받는 중 — 앞 파일 해석은 끝까지 돈다)
 */
class FakeWork implements MeshWork {
  calls: string[] = [];
  releases = 0;
  private held: { done: (r: MeshFile) => void; fail: (e: unknown) => void; progress: (f: number) => void; mesh: MeshFile }[] = [];
  constructor(private readonly reach: boolean) {}
  async make(file: File, _data: ArrayBuffer, t: MeshTarget, progress: (f: number) => void): Promise<MeshFile> {
    this.calls.push(file.name);
    progress(0.5);
    if (!file.name.startsWith('hold')) return meshOf(file.name, t);
    return new Promise<MeshFile>((done, fail) => this.held.push({ done, fail, progress, mesh: meshOf(file.name, t) }));
  }
  /** 붙잡은 해석이 늦게 끝남 — 진행을 한 번 알리고 결과(ok) 또는 실패로 */
  late(ok: boolean): void {
    for (const h of this.held.splice(0)) {
      h.progress(0.9);
      if (ok) h.done(h.mesh);
      else h.fail(new Error('늦은 실패'));
    }
  }
  cancel(): void {
    if (this.reach) for (const h of this.held.splice(0)) h.fail(new Error('멈춤'));
  }
  release(): void {
    this.releases++;
  }
}

const until = async (ok: () => boolean, what: string) => {
  const end = Date.now() + 5_000;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 2));
  if (!ok()) throw new Error(`기다림 끝: ${what}`);
};
/** 사용자 동작 둘 사이(앞 동작의 마이크로태스크가 다 돈 뒤) */
const nextTask = () => new Promise((r) => setTimeout(r, 0));

function mount(work: FakeWork) {
  document.body.innerHTML = CV_BODY;
  const root = document.getElementById('app')!;
  const page = mountStlConverter(root, work);
  const $ = <E extends Element>(s: string) => root.querySelector<E>(s)!;
  const add = (...files: File[]) => {
    const input = $<HTMLInputElement>('#cv-input');
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change'));
  };
  const status = () => $('#cv-status').textContent;
  const rows = () => [...root.querySelectorAll('.cv-file-name')].map((e) => e.textContent);
  return { page, $, add, status, rows, clear: () => $<HTMLButtonElement>('#cv-clear').click() };
}

/** 앞 파일(hold.stp — admit 단계는 hold.dat: rules.ts admitFile은 STEP 확장자가 아닌 이름만 앞부분을 읽는다)을 넣어 그 단계에서 멈출 때까지 */
async function startHeld(t: ReturnType<typeof mount>, work: FakeWork, hold: Hold) {
  const a = fileOf(hold === 'admit' ? 'hold.dat' : 'hold.stp', hold === 'parse' ? undefined : hold);
  t.add(a.file);
  await until(() => (hold === 'parse' ? work.calls.length === 1 : a.held), `앞 파일이 ${hold} 단계에서 멈춤`);
  return a;
}

/** 앞 파일이 멈춘 단계 · cancel이 닿는지 → 비운 뒤 다음 동작으로 넣은 파일 하나(빈 목록 — 「변환합니다」) */
const STATUS: [what: string, hold: Hold, reach: boolean][] = [
  ['해석 단계(cancel이 곧바로 끊음 — 진짜 ParseClient 꼴)', 'parse', true],
  ['변환기 조각을 받는 중(lazyWork — cancel이 닿지 않음)', 'parse', false],
  ['읽기 전 거르기(admit — STEP 확장자가 아닌 이름의 앞부분 읽기)', 'admit', true],
  ['바이트 읽기(file.arrayBuffer)', 'read', true],
];

/** 비운 뒤 늦게 끝난 앞 파일 → 새 목록(b.stp 하나)에 섞이지 않음 · 가짜 변환기를 부른 차례 */
const LATE: [what: string, hold: Hold, ok: boolean, calls: string[]][] = [
  ['해석 결과가 늦게 옴(cancel이 닿지 않은 꼴)', 'parse', true, ['hold.stp', 'b.stp']],
  ['해석 실패가 늦게 옴(cancel이 닿지 않은 꼴)', 'parse', false, ['hold.stp', 'b.stp']],
  ['바이트 읽기가 늦게 끝남(앞 파일 해석은 시작하지 않음)', 'read', true, ['b.stp']],
];

describe('487차 변환 쪽 「목록 비우기」 바로 뒤 넣기 — 상태 글', () => {
  it.each(STATUS)('%s에서 비움 → 다음 동작으로 파일 하나 넣기: 「파일 1개를 변환합니다.」(빈 목록에 「더」 0)', async (_what, hold, reach) => {
    const work = new FakeWork(reach);
    const t = mount(work);
    const a = await startHeld(t, work, hold);
    t.clear();
    expect(t.status()).toBe('목록을 비웠습니다.');
    await nextTask();
    t.add(fileOf('b.stp').file);
    expect(t.status()).toBe('파일 1개를 변환합니다.');
    expect(t.rows()).toEqual(['b.stp']);
    // 앞 파일을 풀어 새 목록이 끝까지 돈다
    a.open();
    work.late(true);
    await until(() => t.status() === '파일 1개를 모두 변환했습니다.', '새 목록 끝');
    t.page.dispose();
  });

  it('대조: 비운 뒤 앞 파일이 다 멈춘 다음 넣기 — 「파일 1개를 변환합니다.」', async () => {
    const work = new FakeWork(false);
    const t = mount(work);
    await startHeld(t, work, 'parse');
    t.clear();
    work.late(true);
    await until(() => work.releases === 1, '앞 차례 풀림');
    t.add(fileOf('b.stp').file);
    expect(t.status()).toBe('파일 1개를 변환합니다.');
    await until(() => t.status() === '파일 1개를 모두 변환했습니다.', '새 목록 끝');
    t.page.dispose();
  });

  it('대조: 비우지 않고 도는 동안 더 넣기 — 「파일 1개를 더 넣었습니다.」(돌고 있는 목록)', async () => {
    const work = new FakeWork(true);
    const t = mount(work);
    await startHeld(t, work, 'parse');
    t.add(fileOf('b.stp').file);
    expect(t.status()).toBe('파일 1개를 더 넣었습니다.');
    expect(t.rows()).toEqual(['hold.stp', 'b.stp']);
    t.clear();
    t.page.dispose();
  });
});

describe('487차 변환 쪽 「목록 비우기」 뒤 늦게 끝난 앞 파일 — 새 목록에 섞이지 않음(가드)', () => {
  it.each(LATE)('%s: 새 목록 줄은 b.stp 하나·끝 알림은 새 수·경고 칸 빔', async (_what, hold, ok, calls) => {
    const work = new FakeWork(false);
    const t = mount(work);
    const a = await startHeld(t, work, hold);
    t.clear();
    await nextTask();
    t.add(fileOf('b.stp').file);
    a.open();
    work.late(ok);
    await until(() => work.releases === 1, '새 목록 끝');
    expect(t.rows()).toEqual(['b.stp']);
    expect(t.status()).toBe('파일 1개를 모두 변환했습니다.');
    expect(t.$('#cv-alert').textContent).toBe('');
    expect([document.querySelectorAll('.cv-ok').length, document.querySelectorAll('.cv-err, .cv-file-error').length]).toEqual([1, 0]);
    expect(work.calls).toEqual(calls);
    t.page.dispose();
  });
});
