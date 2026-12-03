// @vitest-environment jsdom
/**
 * 307차: 파일 글자 인코딩 견딤 — STEP 글(따옴표 '…')이 어떤 꼴로 적혀도 부품 이름·자리 이름·파일 머리·모델 트리 글·찾기·파일 정보에 바른 글자로 나오는지.
 * 표준은 ASCII 안 이스케이프(\X2\·\X4\·\X\·\S\·\P?\·''·\\)지만, 국내·일본·중국 CAD 도구와 변환기는 이스케이프 없이 날 바이트(UTF-8·CP949·Latin-1)를 흔히 쓴다.
 * 풀기는 src/part21.ts decodeStepString 한 곳 — 날 바이트는 UTF-8 먼저, 아니면 파일 전체 보수적 추정(cp949Guess)이 참일 때만 CP949, 그 밖은 예전대로 Latin-1.
 * 바이트 표본은 시험 안에서 바이트 배열로 만든다(CP949 「거실」 B0C5 BDC7 — Latin-1로 읽으면 「°Å½Ç」). 어긴 것은 목록 전체를 메시지로 낸다.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { decodeStepString } from '../../src/part21';
import { stepToScene } from '../../src/scene';
import { createDoc, type StepDoc } from '../../src/app/doc';
import { filterRows, visibleRows } from '../../src/app/tree';
import { infoView } from '../../src/app/infoview';
import { Fmt } from '../../src/app/display';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as TV from '../../src/app/treeview';
import * as PV from '../../src/app/panelview';
import { cube, StepText, stepString } from '../stepText';

const enc = new TextEncoder();
const ascii = (s: string): number[] => Array.from(enc.encode(s));
/** Latin-1 바이트(글자 번호 그대로 — 0xFF 밑 글자만) */
const latin1 = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
/** CP949 바이트(macOS iconv -t CP949로 뜬 값) */
const CP = {
  거실: [0xb0, 0xc5, 0xbd, 0xc7],
  벽체: [0xba, 0xae, 0xc3, 0xbc],
  부품: [0xba, 0xce, 0xc7, 0xb0],
  평면도: [0xc6, 0xf2, 0xb8, 0xe9, 0xb5, 0xb5],
};
const cp949 = (...parts: (keyof typeof CP | string)[]): number[] => parts.flatMap((p) => (p in CP ? CP[p as keyof typeof CP] : ascii(p)));

/** 글 안의 ~이름~ 자리를 바이트로 바꾼 파일 바이트 */
function bytesOf(text: string, subs: Record<string, readonly number[]>): Uint8Array {
  const out: number[] = [];
  for (const piece of text.split(/(~\w+~)/)) for (const x of subs[piece] ?? enc.encode(piece)) out.push(x);
  return Uint8Array.from(out);
}

/**
 * 조립 하나: 뿌리 ~R~ 아래 부품 ~P1~·~P2~·~P3~(자리 이름 ~I1~·~I2~·~I3~), 파일 머리 FILE_NAME ~F~·FILE_DESCRIPTION ~D~·작성자 ~A~.
 * 이름은 PRODUCT 번호·이름과 표현 이름에 함께 든다(StepText.product)
 */
function assembly(subs: Record<string, readonly number[]>): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const p1 = w.product('~P1~', [cube(w, 10).solid], ctx);
  const p2 = w.product('~P2~', [cube(w, 10, [20, 0, 0]).solid], ctx);
  const p3 = w.product('~P3~', [cube(w, 10, [40, 0, 0]).solid], ctx);
  const root = w.product('~R~', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, p1, w.ax2([0, 0, 0]), '~I1~');
  w.place(root, p2, w.ax2([0, 0, 0]), '~I2~');
  w.place(root, p3, w.ax2([0, 0, 0]), '~I3~');
  return bytesOf(w.toString('~F~', undefined, { description: '~D~', author: '~A~' }), subs);
}

/** 같은 이름을 표준 이스케이프(\X2\)로 쓴 짝 — 견줌 기준 */
const escaped = (names: Record<string, string>): Record<string, number[]> => Object.fromEntries(Object.entries(names).map(([k, v]) => [k, ascii(stepString(v))]));

/** 한국어 파일: 날 CP949 부품·자리 이름·파일 머리, 날 UTF-8 뿌리 이름, \X2\ 부품 이름 */
const KOREAN_NAMES = { '~R~': '거실 평면도', '~P1~': '거실', '~P2~': '벽체', '~P3~': '거실', '~I1~': '부품-1', '~I2~': '벽체-2', '~I3~': 'B-3', '~F~': '거실.stp', '~D~': '벽체 평면도', '~A~': '부품' };
const KOREAN: Record<string, number[]> = {
  '~R~': Array.from(enc.encode('거실 평면도')),
  '~P1~': cp949('거실'),
  '~P2~': cp949('벽체'),
  '~P3~': ascii('\\X2\\AC70C2E4\\X0\\'),
  '~I1~': cp949('부품', '-1'),
  '~I2~': cp949('벽체', '-2'),
  '~I3~': ascii('B-3'),
  '~F~': cp949('거실', '.stp'),
  '~D~': cp949('벽체', ' ', '평면도'),
  '~A~': cp949('부품'),
};
/** Latin-1 파일: 날 Latin-1(Ø·±·ö·ß·Ç·Ã·°·µ)과 \X\·\S\ */
const LATIN_NAMES = { '~R~': 'Ø50 ±0.1 Größe', '~P1~': 'INSTALAÇÃO', '~P2~': '90°C', '~P3~': 'CAFÉ É', '~I1~': '5µm', '~I2~': 'AÇÃO', '~I3~': 'x', '~F~': 'Größe.stp', '~D~': 'Ø50 ±0.1', '~A~': 'Müller' };
const LATIN: Record<string, number[]> = {
  ...Object.fromEntries(Object.entries(LATIN_NAMES).map(([k, v]) => [k, latin1(v)])),
  '~P3~': ascii('CAF\\X\\C9 \\S\\I'),
};
/** 짝은 모두 CP949로도 맞고 한글 칸이지만(°C=B0 43·µm=B5 6D·ÇÃ=C7 C3) 홀로 나오는 Latin-1만 든 파일 */
const LONE_NAMES = { '~R~': 'AÇÃO', '~P1~': 'INSTALAÇÃO', '~P2~': '90°C', '~P3~': '5µm', '~I1~': 'a', '~I2~': 'b', '~I3~': 'c', '~F~': '90°C.stp', '~D~': 'x', '~A~': 'y' };
const LONE = Object.fromEntries(Object.entries(LONE_NAMES).map(([k, v]) => [k, latin1(v)]));
/** 섞인 파일: 날 CP949 한국어 + 날 Latin-1 Ø(Ø5 — CP949 짝이 아님) — 보수적으로 파일 전체 Latin-1(한국어는 예전처럼 깨진 채) */
const MIXED = { ...KOREAN, '~P2~': latin1('Ø50 ±0.1') };

const docOf = (bytes: Uint8Array, name: string): StepDoc => createDoc(name, bytes.length, { scene: stepToScene(bytes, { name }), ms: 1 });
/** 나무(뿌리 아래 차례대로) 이름·자리 이름·제품 번호 */
const treeNames = (d: StepDoc) => {
  const root = d.products[0]!;
  return [root.name, ...root.children.flatMap((c) => [c.name, c.instance ?? '', c.productId])];
};
const want = (n: Record<string, string>) => [n['~R~'], n['~P1~'], n['~I1~'], n['~P1~'], n['~P2~'], n['~I2~'], n['~P2~'], n['~P3~'], n['~I3~'], n['~P3~']];
/** 파일 정보 탭 「파일 머리」 줄(이름 → 값) */
function headRows(d: StepDoc): Record<string, string> {
  const sec = infoView(d, new Fmt('mm')).find((s) => s.querySelector('h3')?.textContent === '파일 머리');
  return Object.fromEntries([...(sec?.querySelectorAll('.prop-row') ?? [])].map((r) => [r.querySelector('dt')!.textContent!, r.querySelector('dd')!.textContent!]));
}
const diff = (bad: string[], what: string, got: unknown, exp: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${what}: ${JSON.stringify(got)} ≠ ${JSON.stringify(exp)}`);
};

/** 나무 동작만 보는 패널 손님(그 밖의 부름은 기록만 — wirebody 꼴) */
function panelHost(d: StepDoc): PanelHost {
  return new Proxy(
    { measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), multiPick: false, isVisible: () => true, groups: () => [], selectKey: (k: string | null) => (d.selKey = k) } as Record<string, unknown>,
    { get: (t, k) => (k in t ? t[k as string] : () => undefined) },
  ) as unknown as PanelHost;
}
/** 실제 패널 나무: 줄마다 [열쇠, 이름 글, 눈 단추 접근 이름, 찾기에 맞음] */
function panelRows(d: StepDoc): [string, string, string, boolean][] {
  const panel = new Panel(panelHost(d));
  panel.kit = { ...TV, ...PV };
  document.body.append(panel.el);
  panel.show(d);
  const rows = [...panel.el.querySelectorAll<HTMLElement>('.tree-row')].map((r): [string, string, string, boolean] => [
    r.dataset.key!,
    r.querySelector('.tree-name')?.textContent ?? '',
    r.querySelector('.eye')?.getAttribute('aria-label') ?? '',
    r.classList.contains('match'),
  ]);
  panel.el.remove();
  return rows;
}

afterAll(() => {
  document.body.replaceChildren();
});

describe('307차 (가) 표준 이스케이프 — decodeStepString', () => {
  it('\\X2\\(서로게이트 짝·여러 묶음·닫기 빠짐·홀수 자리·소문자)·\\X4\\·\\X\\·\\S\\·\\P?\\·\'\'·\\\\ 가 모두 풀리고, 소문자 지시는 온전히 닫힌 묶음만(경로 글은 그대로)', () => {
    const cases: [label: string, input: string, expected: string][] = [
      ['\\X2\\ 거실', '\\X2\\AC70C2E4\\X0\\', '거실'],
      ['서로게이트 짝', '\\X2\\D83DDE00\\X0\\', String.fromCodePoint(0x1f600)],
      ['여러 묶음 잇달아', '\\X2\\AC70\\X0\\\\X2\\C2E4\\X0\\', '거실'],
      ['닫기 빠짐', 'a\\X2\\AC70C2E4', 'a거실'],
      ['닫기 빠짐 + 뒤 글', '\\X2\\AC70 b', '거 b'],
      ['홀수 자리(덜 찬 묶음) + 닫기', '\\X2\\AC70C2E\\X0\\ b', '거 b'],
      ['소문자 16진', '\\X2\\ac70c2e4\\X0\\', '거실'],
      ['소문자 지시', '\\x2\\AC70C2E4\\x0\\', '거실'],
      ['대문자 여는·소문자 닫기', '\\X2\\AC70\\x0\\b', '거b'],
      ['소문자 \\x4\\', '\\x4\\0001F600\\x0\\', String.fromCodePoint(0x1f600)],
      ['\\X4\\', '\\X4\\0001F600\\X0\\', String.fromCodePoint(0x1f600)],
      ['\\X\\hh', 'CAF\\X\\C9', 'CAFÉ'],
      ['\\S\\', '\\S\\I', 'É'],
      ['\\P?\\ 쪽 바꾸기(8859-5)', '\\PE\\\\S\\0', 'А'],
      ["''", "it''s", "it's"],
      ['\\\\', 'a\\\\b', 'a\\b'],
      // 소문자 지시는 닫힌 온전한 묶음만 — Windows 경로 글을 풀지 않는다
      ['경로 글 \\x2\\(닫기 없음)', 'C:\\x2\\AB', 'C:\\x2\\AB'],
      ['경로 글 \\x\\', 'D:\\x\\ab', 'D:\\x\\ab'],
      ['경로 글 \\s\\', 'E:\\s\\part', 'E:\\s\\part'],
      // 빈 소문자 묶음은 지시가 아니다 — 가운데 \\ 는 역빗금 하나(예전과 같음)
      ['빈 소문자 묶음', '\\x2\\\\x0\\', '\\x2\\x0\\'],
      // 262차 표 그대로(닫기 없는 덜 찬 묶음은 날 글자)
      ['닫기 없는 덜 찬 묶음', '\\X2\\00', '00'],
    ];
    const bad: string[] = [];
    for (const [label, input, expected] of cases) {
      const b = enc.encode(input);
      diff(bad, label, decodeStepString(b, 0, b.length), expected);
    }
    expect(bad).toEqual([]);
  });

  it('파일 없이 부른 decodeStepString(라이브러리 API)은 예전 그대로 — 날 UTF-8은 UTF-8, 그 밖은 Latin-1(파일 전체 추정은 StepFile 안에서만)', () => {
    const dec = (bytes: number[]) => decodeStepString(Uint8Array.from(bytes), 0, bytes.length);
    expect([dec(Array.from(enc.encode('거실 평면도'))), dec(cp949('거실')), dec(latin1('Größe'))]).toEqual(['거실 평면도', '°Å½Ç', 'Größe']);
  });
});

describe('307차 (나)(다)(라)(마) 날 바이트 파일 — 부품 이름·자리 이름·파일 머리·모델 트리 글·찾기·파일 정보', () => {
  it('날 CP949 한국어 파일: 같은 이름을 \\X2\\로 쓴 짝과 나무·파일 머리·실제 패널 줄·찾기가 모두 같다(날 UTF-8·\\X2\\도 함께)', () => {
    const bad: string[] = [];
    const k = docOf(assembly(KOREAN), 'k.stp');
    const x = docOf(assembly(escaped(KOREAN_NAMES)), 'k.stp');
    diff(bad, '나무 이름(날 바이트)', treeNames(k), want(KOREAN_NAMES));
    diff(bad, '나무 이름(\\X2\\ 짝)', treeNames(x), want(KOREAN_NAMES));
    // (마) 풀기 꼴이 달라도 나무 차례·자리 낱말이 같다
    const keys = (d: StepDoc) => visibleRows(d.products, d.expanded).rows.map((r) => `${r.key}=${r.node.name}`);
    diff(bad, '보이는 줄 열쇠', keys(k), keys(x));
    // (다) 파일 머리(파일 정보 탭)
    const head = { FILE_NAME: '거실.stp', 작성자: '부품', FILE_DESCRIPTION: '벽체 평면도' };
    for (const [name, d] of [['날 바이트', k], ['\\X2\\ 짝', x]] as const) {
      const rows = headRows(d);
      diff(bad, `파일 머리(${name})`, { FILE_NAME: rows.FILE_NAME, 작성자: rows['작성자'], FILE_DESCRIPTION: rows.FILE_DESCRIPTION }, head);
    }
    // (라) 찾기(모델 트리 거르기)
    for (const [q, n] of [['거실', 3], ['벽체', 1], ['부품', 1], ['평면도', 1]] as const) diff(bad, `찾기 「${q}」 맞은 수`, filterRows(k.products, q, k.expanded).matches, n);
    // (라) 실제 패널 나무 줄: 이름 글·눈 단추 접근 이름(화면 낭독기)·찾기 표시
    const rows = panelRows(k);
    diff(bad, '패널 줄 이름', rows.map((r) => r[1]), ['거실 평면도', '거실 · 부품-1', '벽체 · 벽체-2', '거실 · B-3']);
    diff(bad, '눈 단추 접근 이름에 이름', rows.map((r) => r[2].includes(r[1].split(' · ')[0]!)), [true, true, true, true]);
    diff(bad, '패널 줄(\\X2\\ 짝과 같음)', rows, panelRows(x));
    k.treeFilter = '거실';
    diff(bad, '패널 찾기 「거실」 맞은 줄', panelRows(k).filter((r) => r[3]).map((r) => r[0]), ['0', '0/0', '0/2']);
    expect(bad).toEqual([]);
  });

  it('날 Latin-1 파일(Ø·±·ö·ß·Ç·Ã·°·µ)과 \\X\\·\\S\\는 고친 뒤에도 그대로(오판 견줌)', () => {
    const bad: string[] = [];
    const d = docOf(assembly(LATIN), 'l.stp');
    diff(bad, '나무 이름', treeNames(d), want({ ...LATIN_NAMES, '~P3~': 'CAFÉ É' }));
    const rows = headRows(d);
    diff(bad, '파일 머리', [rows.FILE_NAME, rows['작성자'], rows.FILE_DESCRIPTION], ['Größe.stp', 'Müller', 'Ø50 ±0.1']);
    diff(bad, '찾기 「größe」', filterRows(d.products, 'größe', d.expanded).matches, 1);
    expect(bad).toEqual([]);
  });

  it('짝이 모두 CP949로 맞고 한글 칸이어도 홀로 나오는 Latin-1(°C·µm·ÇÃ)뿐이면 Latin-1 그대로(「둘 넘게 잇달아」 문턱)', () => {
    const d = docOf(assembly(LONE), 'p.stp');
    const bad: string[] = [];
    diff(bad, '나무 이름', treeNames(d), want(LONE_NAMES));
    diff(bad, 'FILE_NAME', headRows(d).FILE_NAME, '90°C.stp');
    expect(bad).toEqual([]);
  });

  it('날 CP949와 CP949 짝이 아닌 날 Latin-1이 섞인 파일은 보수적으로 예전 Latin-1(Latin-1 글을 깨지 않는다)', () => {
    const d = docOf(assembly(MIXED), 'm.stp');
    const asLatin1 = (b: number[]) => String.fromCharCode(...b);
    const bad: string[] = [];
    diff(bad, 'Latin-1 부품 이름', d.products[0]!.children[1]!.name, 'Ø50 ±0.1');
    diff(bad, '한국어는 예전 Latin-1 글', d.products[0]!.children[0]!.name, asLatin1(CP['거실']));
    diff(bad, '날 UTF-8 뿌리 이름은 UTF-8', d.products[0]!.name, '거실 평면도');
    expect(bad).toEqual([]);
  });
});
