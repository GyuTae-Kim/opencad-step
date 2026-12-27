// @vitest-environment jsdom
/**
 * 359차(DWG 469차에서 온 꼴 — 기다림 뒤 「지금도 같은 문서인가」): 그림 저장(지금 화면 PNG·큰 그림)은 뷰어 그림(toBlob)을, STL·OBJ 내보내기·측정 기록 CSV·
 * PMI 표 CSV는 내보내기 조각 받기를 기다린 뒤 건넨다. 그 사이 다른 파일을 열어(또는 곡면 품질을 바꿔 다시 읽어) 문서가 바뀌면 떠난 문서의 결과를
 * 내려받기·공유 시트·클립보드로 건네지 않고 「저장했습니다」·「내보냈습니다」 알림과 내보내기 기록도 남기지 않는다(346차 「늦게 온 결과 버림」과 같은 꼴 — 새 원문 0).
 * - 1부 소스 글: 기다림 다섯 바로 뒤(조각을 받지 못함 확인 뒤)에 같은 문서 확인 한 줄, 문서가 바뀌는 자리는 showDoc의 `this.doc = doc;` 하나뿐.
 * - 2부 동작: StepApp.prototype의 다섯 메서드를 가짜 this(뷰어·문서·건네기·알림·조각·복사)로 부른다 — 기다림을 붙잡아 둔 채 문서를 바꾸고 놓으면
 *   건넴·복사·알림·기록 0, 바꾸지 않으면 앞 문서 이름으로 하나씩(대조).
 * - ci-guard 13번: 기다림은 붙잡은 약속을 놓는 것뿐(횟수 고리 0). 18·19번: 가짜 this는 시계를 걸지 않는다(건네기 가짜 — 임시 주소 거두기 시계 0). 5번: 앱을 세우지 않아 기다리지 않는 조각 받기 0.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';

/** 가짜가 함께 쓰는 값(vi.mock 공장은 맨 위로 끌려 올라가므로 vi.hoisted) */
const H = vi.hoisted(() => ({ tracked: [] as string[] }));
// 분석 기록: 보낸 형식만 센다(export257 꼴)
vi.mock('opencad-site-kit/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('opencad-site-kit/analytics')>()),
  trackExport: (format: string) => void H.tracked.push(format),
}));

const APP = readFileSync(join(__dirname, '../../src/app/app.ts'), 'utf8');
/** 같은 문서 확인 한 줄(보기 링크 적용 길에 하나 있던 꼴 그대로) */
const SAME = 'if (this.doc !== d) return;';
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Name = 'savePng' | 'saveImage' | 'exportMesh' | 'copyMeasureCsv' | 'copyPmiCsv';
/** 기다림 다섯 — 그림 둘은 뷰어 그림, 셋은 내보내기 조각 받기와 받지 못함 확인(줄은 \n으로 나눔 — 사이 빈칸은 들여쓰기) */
const WAITS: [Name, string][] = [
  ['savePng', "const b = await v.toBlob('image/png');"],
  ['saveImage', "const b = await v.toBlob({ type: 'image/png', scale: o.scale, transparent: o.transparent, overlays: o.overlays });"],
  ['exportMesh', 'const x = await this.exporter(() => this.exportMesh(format, which));\nif (!x) return;'],
  ['copyMeasureCsv', 'const x = await this.exporter(() => this.copyMeasureCsv());\nif (!x) return;'],
  ['copyPmiCsv', 'const x = await this.exporter(() => this.copyPmiCsv());\nif (!x) return;'],
];

describe('359차 1부: 기다림 뒤 같은 문서 확인(소스 글)', () => {
  it('그림 둘·STL/OBJ·CSV 둘 — 기다림 다섯 바로 뒤(주석 줄은 건넘)에 같은 문서 확인 한 줄', () => {
    const missing = WAITS.filter(([, w]) => !new RegExp(`${w.split('\n').map(esc).join('\\s*')}\\s*(?:\\/\\/[^\\n]*\\n\\s*)*${esc(SAME)}`).test(APP)).map(([n]) => n);
    expect(missing, `같은 문서 확인이 없는 기다림: ${missing.join(' · ')}`).toEqual([]);
  });

  it('같은 문서 확인 줄은 일곱(보기 링크 하나 + 359차 다섯 + 공유용 HTML 하나. 부피 적분을 기다리는 둘은 measured가 확인해 돌려준다), 문서가 바뀌는 자리는 showDoc의 한 줄뿐(그 밖에 this.doc에 넣는 코드 줄 0)', () => {
    const sets = APP.split('\n').filter((l) => l.includes('this.doc = ') && !l.trim().startsWith('//'));
    // 공유용 HTML로 저장(sharehtml): HTML을 만든 뒤 같은 문서 확인 한 줄 더(6 → 7 — 공유 모듈 받기 뒤는 「!share ||」와 한 줄). 553차 부품표: 부피 적분을 기다린 뒤 한 줄 더(7 → 8 — 조각 받기 뒤는 「!x ||」와 한 줄). 579차: 투영도도 기다리게 되어 그 확인을 measured의 끝(return this.doc === d)으로 옮김(8 → 7)
    expect([APP.split(SAME).length - 1, sets.map((l) => l.trim())]).toEqual([7, ['this.doc = doc;']]);
    expect(APP).toMatch(/await new Promise<void>\(\(ok\) => \(d\.props\.ended = [^\n]*\n\s*close\(\);\s*\}\s*return this\.doc === d;/);
  });
});

// ───────────────────────── 2부: 동작(가짜 this) ─────────────────────────

/** 붙잡아 둔 약속과 놓는 함수 */
function held<T>(): { p: Promise<T>; give: (v: T) => void } {
  let give!: (v: T) => void;
  const p = new Promise<T>((r) => (give = r));
  return { p, give };
}

/** 가짜 문서(이름·그물 하나·측정 기록 하나·의미 PMI 하나) */
const doc = (name: string) => ({
  name,
  scene: { meshes: [{ id: `${name}-m`, positions: new Float32Array(9) }], units: 'mm' },
  measureLog: [{ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 }],
  pmi: { semantic: [{ type: 'dimension', name: 'D1', value: '10', faces: [1], stepId: 7 }] },
  products: [],
  vis: { isolated: null },
});

/** 가짜 내보내기 조각(앱이 부르는 일곱 — 515차 먼 모형의 STL 옮김 둘, 547차 단면·분해 덧글 더함) */
const XMOD = {
  farShift: (): [number, number, number] => [0, 0, 0],
  farNote: (): null => null,
  viewNotes: (): string[] => [],
  meshesToStl: (): ArrayBuffer => new ArrayBuffer(84),
  meshesToObj: (): string => '# obj',
  measureRows: (): string[][] => [['a', 'b']],
  toCsv: (rows: string[][]): string => rows.map((r) => r.join(',')).join('\n'),
};

interface Seen {
  /** 건넨 파일 이름(내려받기·공유 시트) */
  delivered: string[];
  /** 클립보드로 넘긴 파일 이름(안 되면 파일로 건넬 이름) */
  copied: string[];
  toasts: string[];
  tracked: string[];
}

/** 가짜 this로 메서드를 부른다 — 기다림(뷰어 그림·조각 받기)을 붙잡은 채 switchDoc이면 문서를 바꾸고(showDoc의 `this.doc = doc;`) 놓는다 */
async function press(name: Name, args: unknown[], switchDoc: boolean): Promise<Seen> {
  const seen: Seen = { delivered: [], copied: [], toasts: [], tracked: [] };
  H.tracked.length = 0;
  const png = held<Blob>();
  const mod = held<typeof XMOD>();
  const self = {
    doc: doc('a359.stp'),
    fmt: {},
    viewer: { toBlob: () => png.p, snapshotSize: () => ({ width: 1600, height: 1200 }), isVisible: () => true },
    ent: { safeFileName: (s: string, t: string) => s + t, imageFileName: (s: string) => `${s}-image.png`, semanticLabel: (t: string) => t, leftOut: () => [], partialNote: () => null, partialTail: () => '' },
    deliver: (_b: Blob, n: string) => (seen.delivered.push(n), Promise.resolve('saved')),
    copyText: (_t: string, n: string) => (seen.copied.push(n), Promise.resolve(true)),
    toast: (msg: string) => void seen.toasts.push(msg),
    exporter: () => mod.p,
  };
  const proto = StepApp.prototype as unknown as Record<Name, (this: unknown, ...a: unknown[]) => Promise<void>>;
  // 비동기 함수는 첫 await까지 바로 돈다 — 돌아온 때 뷰어 그림·조각 받기는 이미 불렸다
  const run = proto[name].call(self, ...args);
  if (switchDoc) self.doc = doc('b359.stp');
  png.give(new Blob(['png'], { type: 'image/png' }));
  mod.give(XMOD);
  await run;
  seen.tracked = [...H.tracked];
  return seen;
}

/** 메서드 → 인자·내보내기 기록 꼴·알림을 앱이 내는지(CSV는 복사 길 안에서 알림 — 가짜 copyText) */
const RUNS: [Name, unknown[], string, number][] = [
  ['savePng', [], 'png', 1],
  ['saveImage', [{ scale: 2, transparent: true, overlays: false }], 'png', 1],
  ['exportMesh', ['stl', 'visible'], 'stl', 1],
  ['copyMeasureCsv', [], 'csv', 0],
  ['copyPmiCsv', [], 'csv', 0],
];

describe('359차 2부: 기다리는 사이 문서가 바뀌면 건네지 않는다(가짜 this)', () => {
  for (const [name, args, format, toasts] of RUNS) {
    it(`${name}: 바뀌면 건넴·복사·알림·기록 0, 그대로면 앞 문서 이름으로 하나씩`, async () => {
      const stale = await press(name, args, true);
      const same = await press(name, args, false);
      const out = [...same.delivered, ...same.copied];
      expect([stale, out.length, out.every((n) => n.startsWith('a359')), same.toasts.length, same.tracked]).toEqual([
        { delivered: [], copied: [], toasts: [], tracked: [] },
        1,
        true,
        toasts,
        [format],
      ]);
    });
  }
});
