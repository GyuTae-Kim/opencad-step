/**
 * 555차: 함께 고른(끌어 놓은) 파일 여럿 → 조립과 그 부품 파일을 담은 ZIP 하나(해석 워커 안 — DOM 없음). 조립이 없으면 null(화면은 전처럼 하나만 연다).
 *
 * 파일 하나로 묶는 까닭: 그 뒤로는 ZIP 하나를 연 것과 같은 길이라 곡면 품질 바꾸기 · 숨긴 형상 보이기 · 최근 문서 · 공유용 HTML이 부품 파일까지 함께 다시 읽는다.
 * 556차: add면 첫 파일이 이미 연 조립(파일 하나 또는 묶은 ZIP) — 나머지에서 그 조립에 모자란 부품 파일을 찾아 잇고, 이을 것이 없으면 null.
 * 이은 파일만 담는다 — 함께 골랐지만 쓰지 않은 파일은 이름만 알린다(공유용 HTML의 원본으로 새어 나가지 않게). 압축하지 않고 고른 파일을 그대로 가리킨다(바이트를 두 벌 쥐지 않게).
 */
import { kindName, sniffContainer, stepEntries, unpackStep, zipEntryData, zipStep } from '../archive';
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

export async function bundleStep(files: readonly File[], onProgress?: (fraction: number) => void, add = false): Promise<BundleResult | null> {
  const items: Item[] = [];
  const taken = new Set<string>();
  const put = (x: Item): void => {
    // 다른 폴더에서 끌어 온 이름 같은 파일(맞출 때는 끝 이름을 본다)
    while (taken.has(x.name.toLowerCase())) x.name = `${taken.size}/${x.name}`;
    taken.add(x.name.toLowerCase());
    items.push(x);
  };
  /** 이미 연 조립의 파일 수 */
  let own: number | undefined;
  for (const f of files) {
    if (add && f !== files[0]) own ??= items.length;
    const name = f.webkitRelativePath || f.name;
    const base = add && f === files[0];
    // 연 조립의 이름은 .zip이 아니어도(주소로 연 것) 앱이 ZIP으로 열었으면 ZIP
    if (/\.zip$/i.test(kindName(f.name)) || (base && sniffContainer(await bytesOf(f.slice(0, 64))) === 'zip')) {
      try {
        const zip = await bytesOf(f);
        for (const e of stepEntries(zip)) put({ name: base ? e.name : `${name.replace(/\.zip$/i, '')}/${e.name}`, size: e.size, read: () => zipStep(zip, e), raw: () => zipEntryData(zip, e) });
        continue;
      } catch {
        /* 깨진 ZIP은 아래에서 읽지 못한 파일로 */
      }
    }
    put({ name, size: f.size, read: async () => (await unpackStep(await bytesOf(f))).bytes, raw: () => bytesOf(f), file: f });
  }
  const got = await joinFiles(items, onProgress, own);
  if (!got) return null;
  const main = items[got.used[0]!]!;
  const blob = await buildZip(got.used.map((k) => ({ name: items[k]!.name, data: items[k]!.raw, store: items[k]!.file ?? true }))).catch((e: unknown) => {
    throw (e as Error).message === ZIP_TOO_LARGE ? new Error('조립과 부품 파일을 합친 크기가 4 GB를 넘어 이어 열 수 없습니다.') : e;
  });
  return { name: `${main.name.replace(/^.*[\\/]/, '').replace(/(\.(stp|step|p21|stpz))?(\.gz)?$/i, '')}.zip`, blob, notes: got.missing };
}
