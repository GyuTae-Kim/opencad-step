// @vitest-environment jsdom
/**
 * 486차 ②: 변환 쪽(src/convert/tool.ts announce)·규격 부품 쪽(src/parts/page.ts say)의 상태 칸(role=status)이 같은 글을 다시 써서
 * 화면 읽기 프로그램이 같은 알림을 또 읽는지(NC 493 꼴 — 입력 글자마다 같은 결과 수를 다시 씀). 상태 칸에 쓴 글을 MutationObserver 기록으로
 * 차례대로 센다(기록마다 [지운 글, 넣은 글] — 같은 글을 다시 쓰면 둘이 같다).
 * 리드 원칙(12-10 decisions-1210 ⑴⑵): 사용자 동작의 결과로 한 번 생기는 상태는 알리고, 계속 바뀌는 값(진행·고르기 칸 바꿈)은 알리지 않는다 —
 *  - 변환 진행·고르기 칸 바꿈은 상태 칸을 다시 쓰지 않는다(같은 글 다시 씀 0 — NC 493이 고친 꼴이 이 두 쪽에는 없음)
 *  - 같은 동작을 다시 하면(도는 동안 파일 하나씩 더 넣기·「STEP 받기」 두 번·뷰어로 넘기지 못함 두 번) 동작마다 한 번 알린다
 *    (같은 글이어도 새 동작의 결과 — 막으면 두 번째 동작이 말없이 지나간다)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type MeshWork, mountStlConverter } from '../../src/convert/page';
import { type MeshFile, type MeshTarget, outputName } from '../../src/convert/rules';
import { MADE, mountStandardParts, NOT_STORED, type PartsDeps } from '../../src/parts/page';
import { partsData } from '../../site/parts.mjs';
import { renderPartsPage } from '../../tools/parts-page.mjs';

const ROOT = join(__dirname, '../..');
const bodyOf = (html: string) => /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');
const CV_BODY = bodyOf(readFileSync(join(ROOT, 'step-stl-converter/index.html'), 'utf8'));
const SP_BODY = bodyOf(renderPartsPage(readFileSync(join(ROOT, 'standard-parts/index.html'), 'utf8'), partsData));
const STEP_HEAD = new TextEncoder().encode('ISO-10303-21;\nHEADER;');

/** 바이트를 가진 파일 꼴(jsdom File에는 arrayBuffer가 없다) */
function fileOf(name: string): File {
  return { name, size: STEP_HEAD.length, type: '', arrayBuffer: async () => STEP_HEAD.slice().buffer, slice: (a?: number, b?: number) => ({ arrayBuffer: async () => STEP_HEAD.slice(a, b).buffer }) } as unknown as File;
}
const blobOf = (size: number): Blob => ({ size, type: 'model/stl', arrayBuffer: async () => new Uint8Array(size).buffer }) as unknown as Blob;

/** 가짜 변환기: 진행을 한 번 알리고, 이름이 hold로 시작하면 끝나지 않음 */
class FakeWork implements MeshWork {
  calls: string[] = [];
  releases = 0;
  async make(file: File, _data: ArrayBuffer, t: MeshTarget, progress: (f: number) => void): Promise<MeshFile> {
    this.calls.push(file.name);
    progress(0.5);
    if (file.name.startsWith('hold')) return new Promise<MeshFile>(() => {});
    return { blob: blobOf(1234), name: outputName(file.name, t.format), triangles: 1234, meshes: 2, units: 'mm' };
  }
  cancel(): void {}
  release(): void {
    this.releases++;
  }
}

const until = async (ok: () => boolean, what: string) => {
  const end = Date.now() + 5_000;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 2));
  if (!ok()) throw new Error(`기다림 끝: ${what}`);
};

/** 상태 칸에 쓴 글 기록 — [지운 글, 넣은 글] 차례(같은 차례 안에서 여러 번 써도 기록은 따로). 빈 칸에 빈 글(기록 없음 꼴)은 뺀다 */
function writes(el: Element) {
  const log: [string, string][] = [];
  const text = (ns: NodeList) => [...ns].map((n) => n.textContent ?? '').join('');
  const take = (recs: MutationRecord[]) => {
    for (const r of recs) log.push(r.type === 'characterData' ? [r.oldValue ?? '', r.target.textContent ?? ''] : [text(r.removedNodes), text(r.addedNodes)]);
  };
  const obs = new MutationObserver(take);
  obs.observe(el, { childList: true, characterData: true, characterDataOldValue: true, subtree: true });
  return {
    all: (): [string, string][] => (take(obs.takeRecords()), log.filter(([a, b]) => a !== '' || b !== '')),
    stop: () => obs.disconnect(),
  };
}
/** 같은 글 다시 씀: 지운 글과 넣은 글이 같은 기록 */
const repeats = (log: [string, string][]) => log.filter(([a, b]) => b !== '' && a === b).map(([, b]) => b);

const saved: string[] = [];
const U = URL as unknown as { createObjectURL?: (b: Blob) => string; revokeObjectURL?: (u: string) => void };
const before = { create: U.createObjectURL, revoke: U.revokeObjectURL };
beforeAll(() => {
  U.createObjectURL = () => 'blob:x/1';
  U.revokeObjectURL = () => {};
});
afterAll(() => {
  U.createObjectURL = before.create;
  U.revokeObjectURL = before.revoke;
});
afterEach(() => {
  vi.restoreAllMocks();
  saved.length = 0;
});
const press = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

function mountConverter(work: MeshWork) {
  document.body.innerHTML = CV_BODY;
  const root = document.getElementById('app')!;
  const page = mountStlConverter(root, work);
  const $ = <E extends Element>(s: string) => root.querySelector<E>(s)!;
  const add = (...files: File[]) => {
    const input = $<HTMLInputElement>('#cv-input');
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change'));
  };
  return { page, $, add, w: writes($('#cv-status')) };
}

describe('486차 ② 변환 쪽 상태 칸 — 같은 글 다시 씀', () => {
  it('파일 둘 변환: 시작과 끝만 쓰고 진행으로 다시 쓰지 않는다(같은 글 다시 씀 0)', async () => {
    const work = new FakeWork();
    const t = mountConverter(work);
    t.add(fileOf('a.stp'), fileOf('b.stp'));
    await until(() => work.releases === 1, '다 돎');
    expect(t.w.all()).toEqual([
      ['', '파일 2개를 변환합니다.'],
      ['파일 2개를 변환합니다.', '파일 2개를 모두 변환했습니다.'],
    ]);
    expect(repeats(t.w.all())).toEqual([]);
    t.w.stop();
    t.page.dispose();
  });

  it('도는 동안 파일을 하나씩 두 번 더 넣으면 동작마다 한 번 알린다(같은 글이어도 새 동작)', async () => {
    const work = new FakeWork();
    const t = mountConverter(work);
    t.add(fileOf('hold.stp'));
    await until(() => work.calls.length === 1, '변환 시작');
    t.add(fileOf('b.stp'));
    t.add(fileOf('c.stp'));
    expect(t.w.all()).toEqual([
      ['', '파일 1개를 변환합니다.'],
      ['파일 1개를 변환합니다.', '파일 1개를 더 넣었습니다.'],
      ['파일 1개를 더 넣었습니다.', '파일 1개를 더 넣었습니다.'],
    ]);
    expect(repeats(t.w.all())).toEqual(['파일 1개를 더 넣었습니다.']);
    t.$<HTMLButtonElement>('#cv-clear').click();
    t.w.stop();
    t.page.dispose();
  });

  it('ZIP 두 번·목록 비우기: 동작마다 시작·끝 한 번씩, 같은 글 다시 씀 0', async () => {
    const work = new FakeWork();
    const t = mountConverter(work);
    t.add(fileOf('a.stp'));
    await until(() => work.releases === 1, '다 돎');
    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
      if (this instanceof HTMLAnchorElement) saved.push(this.download);
    });
    press(t.$('#cv-zip'));
    await until(() => saved.length === 1, '첫 ZIP');
    press(t.$('#cv-zip'));
    await until(() => saved.length === 2, '둘째 ZIP');
    vi.restoreAllMocks();
    t.$<HTMLButtonElement>('#cv-clear').click();
    expect(t.w.all()).toEqual([
      ['', '파일 1개를 변환합니다.'],
      ['파일 1개를 변환합니다.', '파일 1개를 모두 변환했습니다.'],
      ['파일 1개를 모두 변환했습니다.', 'ZIP 파일을 만드는 중…'],
      ['ZIP 파일을 만드는 중…', 'ZIP 파일을 만들었습니다.'],
      ['ZIP 파일을 만들었습니다.', 'ZIP 파일을 만드는 중…'],
      ['ZIP 파일을 만드는 중…', 'ZIP 파일을 만들었습니다.'],
      ['ZIP 파일을 만들었습니다.', '목록을 비웠습니다.'],
    ]);
    expect(repeats(t.w.all())).toEqual([]);
    t.w.stop();
    t.page.dispose();
  });
});

/** 규격 부품 쪽을 그리고 붙인다(앱 뿌리 링크 ../가 풀리게 쪽 주소로) */
function mountParts(stored: string | null = 'iso4762-m10x30.step:1234') {
  history.replaceState(null, '', '/opencad-step/standard-parts/');
  document.body.innerHTML = SP_BODY;
  const files: string[] = [];
  const deps: PartsDeps = { save: (_blob, name) => files.push(name), remember: async () => stored, go: () => {} };
  mountStandardParts(document.getElementById('app')!, deps);
  const el = <E extends Element>(id: string) => document.getElementById(id) as unknown as E;
  const set = (id: string, v: string) => {
    const s = el<HTMLSelectElement>(id);
    s.value = v;
    s.dispatchEvent(new Event('change'));
  };
  return { files, el, set, status: el<HTMLElement>('sp-status'), w: writes(el('sp-status')) };
}

describe('486차 ② 규격 부품 쪽 상태 칸 — 같은 글 다시 씀', () => {
  it('파일을 만들기 전 고르기 칸을 여러 번 바꿔도 상태 칸을 쓰지 않는다(기록 0)', () => {
    const p = mountParts();
    p.set('sp-size', 'M12');
    p.set('sp-length', '40');
    p.set('sp-kind', 'iso4017');
    expect(p.w.all()).toEqual([]);
    p.w.stop();
  });

  it('「STEP 받기」 두 번은 동작마다 한 번 알리고, 고르기를 바꾸면 한 번 비운 뒤 「DXF 받기」를 알린다', () => {
    const p = mountParts();
    p.el<HTMLButtonElement>('sp-step').click();
    p.el<HTMLButtonElement>('sp-step').click();
    p.set('sp-size', 'M12');
    p.set('sp-length', '40');
    p.el<HTMLButtonElement>('sp-dxf').click();
    const step = MADE('iso4762-m10x30.step');
    expect(p.w.all()).toEqual([
      ['', step],
      [step, step],
      [step, ''],
      ['', MADE(p.files.at(-1)!)],
    ]);
    expect(repeats(p.w.all())).toEqual([step]);
    p.w.stop();
  });

  it('「3D 뷰어에서 보기」를 넣지 못함 두 번은 동작마다 한 번 알린다', async () => {
    const p = mountParts(null);
    p.el<HTMLButtonElement>('sp-view').click();
    await until(() => p.status.textContent === NOT_STORED, '첫 넘기지 못함');
    p.el<HTMLButtonElement>('sp-view').click();
    await until(() => p.w.all().length === 2, '둘째 넘기지 못함');
    expect(p.w.all()).toEqual([
      ['', NOT_STORED],
      [NOT_STORED, NOT_STORED],
    ]);
    p.w.stop();
  });
});
