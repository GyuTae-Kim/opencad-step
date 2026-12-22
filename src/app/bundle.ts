/**
 * 555차: 함께 고른(끌어 놓은) 파일 여럿 → 조립과 그 부품 파일을 담은 ZIP 하나(해석 워커 안 — DOM 없음). 조립이 없으면 null(화면은 전처럼 하나만 연다).
 *
 * 파일 하나로 묶는 까닭: 그 뒤로는 ZIP 하나를 연 것과 같은 길이라 곡면 품질 바꾸기 · 숨긴 형상 보이기 · 최근 문서 · 공유용 HTML이 부품 파일까지 함께 다시 읽는다.
 * 이은 파일만 담는다 — 함께 골랐지만 쓰지 않은 파일은 이름만 알린다(공유용 HTML의 원본으로 새어 나가지 않게). 압축하지 않고 고른 파일을 그대로 가리킨다(바이트를 두 벌 쥐지 않게).
 */
import { kindName, stepEntries, unpackStep, zipEntryData, zipStep } from '../archive';
import { buildZip, ZIP_TOO_LARGE } from '../convert/zip';
import type { StepSource } from '../join';
import { joinFiles } from './job';
import type { BundleResult } from './protocol';

interface Item extends StepSource {
  /** ZIP에 담을 바이트(압축된 STEP은 그대로) */
  raw(): Promise<Uint8Array>;
  /** 고른 파일 그대로 담을 수 있으면 그 파일 */
  file?: Blob;
}

const bytesOf = async (f: Blob): Promise<Uint8Array> => new Uint8Array(await f.arrayBuffer());

export async function bundleStep(files: readonly File[], onProgress?: (fraction: number) => void): Promise<BundleResult | null> {
  const items: Item[] = [];
  const taken = new Set<string>();
  const add = (x: Item): void => {
    // 다른 폴더에서 끌어 온 이름 같은 파일(맞출 때는 끝 이름을 본다)
    while (taken.has(x.name.toLowerCase())) x.name = `${taken.size}/${x.name}`;
    taken.add(x.name.toLowerCase());
    items.push(x);
  };
  for (const f of files) {
    const name = f.webkitRelativePath || f.name;
    if (/\.zip$/i.test(kindName(f.name))) {
      try {
        const zip = await bytesOf(f);
        for (const e of stepEntries(zip)) add({ name: `${name.replace(/\.zip$/i, '')}/${e.name}`, size: e.size, read: () => zipStep(zip, e), raw: () => zipEntryData(zip, e) });
        continue;
      } catch {
        /* 깨진 ZIP은 아래에서 읽지 못한 파일로 */
      }
    }
    add({ name, size: f.size, read: async () => (await unpackStep(await bytesOf(f))).bytes, raw: () => bytesOf(f), file: f });
  }
  const got = await joinFiles(items, onProgress);
  if (!got) return null;
  const main = items[got.used[0]!]!;
  const blob = await buildZip(got.used.map((k) => ({ name: items[k]!.name, data: items[k]!.raw, store: items[k]!.file ?? true }))).catch((e: unknown) => {
    throw (e as Error).message === ZIP_TOO_LARGE ? new Error('조립과 부품 파일을 합친 크기가 4 GB를 넘어 이어 열 수 없습니다.') : e;
  });
  return { name: `${main.name.replace(/^.*[\\/]/, '').replace(/(\.(stp|step|p21|stpz))?(\.gz)?$/i, '')}.zip`, blob, notes: got.missing };
}
