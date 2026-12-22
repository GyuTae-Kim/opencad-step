// @vitest-environment jsdom
/**
 * STEP STL 변환 쪽 화면(src/convert/page.ts·tool.ts·queue.ts)을 쪽 HTML(step-stl-converter/index.html)의 정적 틀에 붙여 가짜 변환기로 돌린다:
 * 파일 넣기(고르기·끌어 놓기)·차례·결과 줄(삼각형 수·단위·크기)·내려받기·「모두 ZIP으로 받기」·설정 바꿔 다시 변환·목록 비우기(돌던 해석 멈춤)·
 * 다 돌면 워커 놓기·읽기 전 거르기(STEP이 아닌 파일)·빈 결과·변환 조각을 받지 못함(다음 파일에서 다시 받음)·큰 파일 안내.
 * 523차: STEP 여럿 든 ZIP의 알림(앱 열기가 정보 탭 경고로 알리는 글 — 고른 이름 · 나머지 이름 모두)을 결과 줄 밑에 자르지 않고 보인다.
 * 524차: 해석기 경고(끊긴 파일 · 삼각화하지 못한 면 등 — 앱 열기 정보 탭과 같은 줄)도 결과 줄 밑에 줄마다 하나, 까닭 목록은 정보 탭처럼 조각마다 마디(네 사전이 한국어 없이 옮긴다).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { formatBytes } from '../../src/app/format';
import { lazyWork, type MeshWork, mountStlConverter } from '../../src/convert/page';
import { BIG_FILE_BYTES, LOAD_FAILED_HINT, MeshEmpty, type MeshFile, type MeshTarget, NO_FACES, ONLY_STEP, outputName } from '../../src/convert/rules';
import { TRUNCATED_WARNING } from '../../src/messages';
import { translate } from '../../site/i18n.mjs';

const ROOT = join(__dirname, '../..');
const BODY = /<body>([\s\S]*)<\/body>/.exec(readFileSync(join(ROOT, 'step-stl-converter/index.html'), 'utf8'))![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');
const STEP_HEAD = new TextEncoder().encode('ISO-10303-21;\nHEADER;');

/** 바이트를 가진 파일 꼴(jsdom File에는 arrayBuffer가 없다) */
function fileOf(name: string, bytes: Uint8Array = STEP_HEAD, size = bytes.length): File {
  return { name, size, type: '', arrayBuffer: async () => bytes.slice().buffer, slice: (a?: number, b?: number) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }) } as unknown as File;
}
/** 결과 Blob 꼴(크기·바이트) */
const blobOf = (size: number): Blob => ({ size, type: 'model/stl', arrayBuffer: async () => new Uint8Array(size).buffer }) as unknown as Blob;

/** 523차: STEP 여럿 든 ZIP의 알림(src/archive.ts unpackStep — 이름은 가둠 글자 U+2068 · U+2069로 감싼다) */
const ZIP_NOTE = (n: number): string => {
  const q = (x: string) => `\u2068${x}\u2069`;
  const rest = Array.from({ length: n - 1 }, (_, i) => q(`부품-${i + 2}.stp`)).join(', ');
  return `ZIP 안 STEP 파일 ${n}개 가운데 가장 큰 ${q('부품-1.stp')}을(를) 열었습니다. 나머지: ${rest}`;
};

/** 524차: 삼각화하지 못한 면의 경고(src/scene.ts — 까닭 목록, 앱 정보 탭은 warnparts.ts warningNodes로 조각마다 옮긴다) */
const FACES_NOTE = '삼각화하지 못한 면 2개 / 8개 (경계 모서리를 읽지 못함(가리키는 개체가 없거나 값이 잘못됨) 1, 경계 없는 면(정의역이 무한) 1)';

/** 가짜 변환기: 이름이 empty로 시작하면 빈 결과, hold면 끝나지 않음, many면 ZIP 알림(STEP 이백 개), cut이면 해석기 경고 둘 */
class FakeWork implements MeshWork {
  calls: [string, MeshTarget][] = [];
  cancels = 0;
  releases = 0;
  async make(file: File, _data: ArrayBuffer, t: MeshTarget, progress: (f: number) => void): Promise<MeshFile> {
    this.calls.push([file.name, t]);
    progress(0.5);
    if (file.name.startsWith('empty')) throw new MeshEmpty({ geometry: true, reason: '' });
    if (file.name.startsWith('hold')) return new Promise<MeshFile>(() => {});
    return { blob: blobOf(1234), name: outputName(file.name, t.format), triangles: 1234, meshes: 2, units: t.quality === 'fine' ? 'inch' : 'mm', ...(file.name.startsWith('many') ? { notes: [ZIP_NOTE(200)] } : file.name.startsWith('cut') ? { notes: [TRUNCATED_WARNING, FACES_NOTE] } : {}) };
  }
  cancel(): void {
    this.cancels++;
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

function mount(work: MeshWork) {
  document.body.innerHTML = BODY;
  const root = document.getElementById('app')!;
  const page = mountStlConverter(root, work);
  const $ = <E extends Element>(s: string) => root.querySelector<E>(s)!;
  const add = (...files: File[]) => {
    const input = $<HTMLInputElement>('#cv-input');
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change'));
  };
  const rows = () => [...root.querySelectorAll('.cv-file')].map((li) => [li.querySelector('.cv-file-name')!.textContent, li.querySelector('.cv-file-meta')!.textContent, li.querySelector('.cv-file-state')!.textContent, li.querySelector('.cv-file-action')!.textContent, li.querySelector('.cv-file-extra')!.textContent]);
  return { root, page, $, add, rows, status: () => $('#cv-status').textContent };
}

const saved: string[] = [];
const blobs: Blob[] = [];
const U = URL as unknown as { createObjectURL?: (b: Blob) => string; revokeObjectURL?: (u: string) => void };
const before = { create: U.createObjectURL, revoke: U.revokeObjectURL };
beforeAll(() => {
  U.createObjectURL = (b: Blob) => (blobs.push(b), `blob:x/${blobs.length}`);
  U.revokeObjectURL = () => {};
});
afterAll(() => {
  U.createObjectURL = before.create;
  U.revokeObjectURL = before.revoke;
});
afterEach(() => {
  vi.restoreAllMocks();
  saved.length = 0;
  blobs.length = 0;
});
/** 단추 누르기(가로챈 click 메서드를 거치지 않게 사건으로) */
const press = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
/** 내려받기 링크의 click을 가로채 저장 이름을 모은다(jsdom은 내려받지 않는다) */
const catchSaves = () =>
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    if (this instanceof HTMLAnchorElement) saved.push(this.download);
  });

describe('STEP STL 변환 쪽 화면', () => {
  it('파일 둘: 차례로 변환해 줄마다 「삼각형 · 단위 · 크기」·완료·내려받기, 다 돌면 알리고 워커를 놓는다', async () => {
    const work = new FakeWork();
    const t = mount(work);
    expect(t.$<HTMLButtonElement>('#cv-pick').disabled).toBe(false);
    expect(t.$<HTMLElement>('#cv-results').hidden).toBe(true);
    t.add(fileOf('a.stp'), fileOf('b.STEP'));
    expect(t.status()).toBe('파일 2개를 변환합니다.');
    expect(t.$<HTMLElement>('#cv-results').hidden).toBe(false);
    expect(t.$('#cv-results-title').textContent).toBe('STL로 변환 · 곡면 품질 보통(빠름)');
    await until(() => work.releases === 1, '다 돎');
    expect(work.calls).toEqual([
      ['a.stp', { format: 'stl', quality: 'normal' }],
      ['b.STEP', { format: 'stl', quality: 'normal' }],
    ]);
    expect(t.rows()).toEqual([
      ['a.stp', `삼각형 1,234 · 단위 mm · ${formatBytes(1234)}`, '완료', '내려받기', ''],
      ['b.STEP', `삼각형 1,234 · 단위 mm · ${formatBytes(1234)}`, '완료', '내려받기', ''],
    ]);
    expect(t.status()).toBe('파일 2개를 모두 변환했습니다.');
    expect(t.$<HTMLButtonElement>('#cv-zip').disabled).toBe(false);
    // 내려받기: 저장 이름은 .stl
    catchSaves();
    press(t.root.querySelector('.cv-file-action button')!);
    expect(saved).toEqual(['a.stl']);
    t.page.dispose();
  });

  it('523차 STEP 여럿 든 ZIP: 결과 줄 밑에 앱 열기와 같은 알림 글(고른 이름 · 나머지 이름 모두 — 자르지 않음), 알림 없는 파일은 그대로', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('many.zip'), fileOf('one.zip'));
    await until(() => work.releases === 1, '다 돎');
    expect(t.rows()).toEqual([
      ['many.zip', `삼각형 1,234 · 단위 mm · ${formatBytes(1234)}`, '완료', '내려받기', ZIP_NOTE(200)],
      ['one.zip', `삼각형 1,234 · 단위 mm · ${formatBytes(1234)}`, '완료', '내려받기', ''],
    ]);
    // 알림은 결과 줄 밑 안내 마디 하나(옮기는 글 — 번역층이 「…열었습니다. 나머지: {2}」 틀로 옮긴다)
    const note = t.root.querySelector('.cv-file-extra p')!;
    expect([note.className, note.getAttribute('translate'), note.textContent!.length > 2000, (note.textContent!.match(/부품-\d+\.stp/g) ?? []).length]).toEqual(['cv-file-note', null, true, 200]);
    t.page.dispose();
  });

  it('524차 해석기 경고: 결과 줄 밑에 줄마다 안내 마디 하나(앱 정보 탭과 같은 글), 까닭 목록은 조각마다 마디라 네 사전이 한국어 없이 옮긴다', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('cut.stp'));
    await until(() => work.releases === 1, '다 돎');
    expect(t.rows()).toEqual([['cut.stp', `삼각형 1,234 · 단위 mm · ${formatBytes(1234)}`, '완료', '내려받기', TRUNCATED_WARNING + FACES_NOTE]]);
    const notes = [...t.root.querySelectorAll('.cv-file-extra p')];
    expect(notes.map((p) => [p.className, p.textContent])).toEqual([
      ['cv-file-note', TRUNCATED_WARNING],
      ['cv-file-note', FACES_NOTE],
    ]);
    // 글 마디마다(번역층이 옮기는 단위) 옮겼을 때 한국어가 남지 않는다 — 한 마디로 두면 틀 「…({2})」의 자리 값(까닭 목록)이 한국어로 남는다
    const pieces = notes.flatMap((p) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/[가-힣]/.test(n.nodeValue ?? '')) out.push(n.nodeValue!);
      return out;
    });
    expect(pieces.length).toBe(4);
    expect((['en', 'de', 'ja', 'zh-CN'] as const).flatMap((l) => pieces.filter((x) => /[가-힣]/.test(translate(x, l))).map((x) => `${l}: ${x}`))).toEqual([]);
    t.page.dispose();
  });

  it('「모두 ZIP으로 받기」: 형식·품질 이름의 ZIP 하나, 만드는 동안·뒤 상태 글', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('a.stp'), fileOf('a.stp'));
    await until(() => work.releases === 1, '다 돎');
    catchSaves();
    press(t.$('#cv-zip'));
    expect(t.status()).toBe('ZIP 파일을 만드는 중…');
    await until(() => saved.length === 1, 'ZIP 저장');
    expect(saved).toEqual(['STEP-STL.zip']);
    expect(blobs.at(-1)!.type).toBe('application/zip');
    expect(t.status()).toBe('ZIP 파일을 만들었습니다.');
    t.page.dispose();
  });

  it('설정을 바꾸면 「이 설정으로 다시 변환」이 보이고, 누르면 돌던 해석을 멈추고 목록 전체를 새 설정으로', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('a.stp'));
    await until(() => work.releases === 1, '다 돎');
    const box = t.$<HTMLElement>('#cv-rerun-box');
    expect(box.hidden).toBe(true);
    const obj = t.$<HTMLInputElement>('input[name="format"][value="obj"]');
    const fine = t.$<HTMLInputElement>('input[name="quality"][value="fine"]');
    obj.checked = true;
    obj.dispatchEvent(new Event('change'));
    fine.checked = true;
    fine.dispatchEvent(new Event('change'));
    expect(box.hidden).toBe(false);
    t.$<HTMLButtonElement>('#cv-rerun').click();
    expect(work.cancels).toBe(1);
    expect(document.activeElement).toBe(t.$('#cv-change'));
    expect(t.$('#cv-results-title').textContent).toBe('OBJ로 변환 · 곡면 품질 세밀(각 10°)');
    await until(() => work.releases === 2, '다시 다 돎');
    expect(work.calls.at(-1)).toEqual(['a.stp', { format: 'obj', quality: 'fine' }]);
    expect(t.rows()[0]![1]).toBe(`삼각형 1,234 · 단위 in · ${formatBytes(1234)}`);
    expect(box.hidden).toBe(true);
    // 「설정 바꾸기」는 고른 설정 단추로 초점
    t.$<HTMLButtonElement>('#cv-change').click();
    expect(document.activeElement).toBe(t.$('input[name="format"][value="obj"]'));
    // 552차: 「숨긴 형상도 넣기」도 설정이다 — 켜면 다시 변환, 제목에 이름, 끄면 앞 설정과 같아 단추가 숨는다
    const hidden = t.$<HTMLInputElement>('input[name="hidden"]');
    hidden.click();
    expect(box.hidden).toBe(false);
    hidden.click();
    expect(box.hidden).toBe(true);
    hidden.click();
    t.$<HTMLButtonElement>('#cv-rerun').click();
    expect(t.$('#cv-results-title').textContent).toBe('OBJ로 변환 · 곡면 품질 세밀(각 10°) · 숨긴 형상도 넣기');
    await until(() => work.releases === 3, '숨긴 것까지 다시');
    expect(work.calls.at(-1)).toEqual(['a.stp', { format: 'obj', quality: 'fine', hidden: true }]);
    t.page.dispose();
  });

  it('실패: STEP이 아닌 파일은 읽기 전에 거르고(변환기를 부르지 않음), 삼각형이 없는 파일은 「바꿀 면이 없습니다」 — 상태 글은 나눠 센다', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('photo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47])), fileOf('empty.stp'), fileOf('ok.stp'));
    await until(() => work.releases === 1, '다 돎');
    expect(work.calls.map(([n]) => n)).toEqual(['empty.stp', 'ok.stp']);
    const [png, empty, ok] = t.rows();
    expect(png!.slice(2)).toEqual(['변환하지 못함', '', `${ONLY_STEP}STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).`]);
    expect(empty![2]).toBe('변환하지 못함');
    expect(empty![4]!.startsWith(NO_FACES)).toBe(true);
    expect(ok![2]).toBe('완료');
    expect(t.status()).toBe('파일 3개 가운데 1개를 변환했고 2개는 변환하지 못했습니다.');
    t.page.dispose();
  });

  it('목록 비우기: 돌던 해석을 멈추고 목록을 숨기며 초점은 파일 고르기로, 큰 파일은 도는 동안 미리 알린다', async () => {
    const work = new FakeWork();
    const t = mount(work);
    t.add(fileOf('hold.stp', STEP_HEAD, BIG_FILE_BYTES + 1));
    await until(() => work.calls.length === 1, '변환 시작');
    expect(t.rows()[0]!.slice(2)).toEqual(['변환하는 중…', '', `큰 파일(${formatBytes(BIG_FILE_BYTES + 1)})이라 변환하는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`]);
    expect(t.root.querySelector('progress')!.getAttribute('aria-labelledby')).toBe(t.root.querySelector('.cv-file-name')!.id);
    t.$<HTMLButtonElement>('#cv-clear').click();
    expect([work.cancels, t.$<HTMLElement>('#cv-results').hidden, t.rows().length, t.status()]).toEqual([1, true, 0, '목록을 비웠습니다.']);
    expect(document.activeElement).toBe(t.$('#cv-pick'));
    t.page.dispose();
  });

  it('끌어 놓기: 쪽 어디에 놓아도 받고 칸을 강조했다 푼다', async () => {
    const work = new FakeWork();
    const t = mount(work);
    const drag = (type: string, files: File[] = []) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: 'none' } });
      document.body.dispatchEvent(ev);
      return ev;
    };
    expect(drag('dragenter').defaultPrevented).toBe(true);
    expect(t.$('#cv-drop').classList.contains('drag')).toBe(true);
    expect(drag('drop', [fileOf('d.stp')]).defaultPrevented).toBe(true);
    expect(t.$('#cv-drop').classList.contains('drag')).toBe(false);
    await until(() => work.releases === 1, '다 돎');
    expect(work.calls.map(([n]) => n)).toEqual(['d.stp']);
    t.page.dispose();
  });

  it('변환 조각을 받지 못하면 그 파일은 「변환 기능을 받지 못했습니다…」, 다음 파일에서 다시 받는다 — 받기 전 멈추기·놓기는 할 일 없음', async () => {
    const work = new FakeWork();
    let loads = 0;
    const lazy = lazyWork(async () => {
      if (++loads === 1) throw new TypeError('Failed to fetch dynamically imported module');
      return work;
    });
    lazy.cancel();
    lazy.release();
    const t = mount(lazy);
    t.add(fileOf('a.stp'));
    await until(() => t.rows()[0]?.[2] === '변환하지 못함', '첫 파일 실패');
    expect(t.rows()[0]![4]).toBe(`파일을 열지 못했습니다.${LOAD_FAILED_HINT}`);
    t.add(fileOf('b.stp'));
    await until(() => work.releases === 1, '둘째 다 돎');
    expect([loads, t.rows()[1]![2]]).toEqual([2, '완료']);
    t.page.dispose();
  });
});
