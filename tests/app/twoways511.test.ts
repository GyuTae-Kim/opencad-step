// @vitest-environment jsdom
/**
 * 511차(리드가 정한 주제 — 「같은 일을 하는 길이 둘인데 한 길만 맞음」): 실제 앱(jsdom)에서 같은 결과여야 하는 길을 견준다.
 * ① 고른 부품의 강조: 3D에서 부품 단위로 누른 것 · 모델 트리에서 고른 것 · 면 고르기로 누른 뒤 면 고르기를 끈 것(고르기 메뉴 「부품」·여러 개 고르기로 꺼도)은
 *    모두 같은 부품을 고른 것(selectionItemIds)이라 3D 강조도 그 부품의 바디 모두 — 전에는 면 고르기를 끈 길만 누른 바디 하나를 칠해, 숨기기·격리가 쓰는 것과 달랐다.
 * ② 표현 PMI 숨기기: PMI 탭 상자 · 「숨기기」(H·작업 메뉴). 어느 길로 숨겨도 상자는 꺼짐·「표현 PMI 보이기」는 섞임이고, 상자 · 「표현 PMI 보이기」 · 저장된 보기로
 *    되돌아온다 — 전에는 H로 숨기면 상자가 켜진 채였고 세 길 모두 되돌리지 못했다(모델 트리 「모두 보이기」만).
 * 512차(같은 물음을 보이기·격리·보기 링크로):
 * ③ 보이기를 켜는 길 아홉(눈 · 부품별 보이기 · 레이어 상자 · 레이어 모두 켜기 · 모두 보이기 · 이것만 보기 · 나머지 흐리게 · 격리 링크 · 간섭 쌍 격리) × 숨긴 까닭 여덟과
 *    PMI(상자 · 모두 · 저장된 보기 · 레이어) × 까닭 넷: 켜면 보이거나 까닭을 알린다(말없이 아무 일도 없는 짝 0).
 * ④ 눈은 격리 중이면 그 부품을 격리에 더하고, 부품별로 끈 이름은 그 자리만 켠다 — 조립 줄의 눈을 껐다 켜도 격리는 그대로. 부품별로 끈 것은 다시 삼각화해도 꺼짐.
 * ⑤ 보기 링크: 격리한 것이 고른 것과 달라도 받는 쪽이 같은 격리 · 같은 고른 것, 접힌 조립 안의 마디도 나무에 보인다(3D에서 누른 것과 같게).
 * 513차 ⑦ 레이어 둘에 든 형상은 어느 레이어 상자를 꺼도 숨고 든 레이어가 모두 켜져야 보인다(전에는 먼저 적힌 레이어 상자만 들었다).
 * ⑥ 1,000자에서 잘리는 파일 글: 자리마다 「전체 값 보기」가 원래 글 전체를 읽기 전용 글 칸으로.
 * 515차 ⑧ 보기 링크: 숨긴 부품(눈 · 숨기기 · 부품별)과 켜고 끈 레이어(파일이 숨긴 레이어 · 레이어 없음까지)를 받는 쪽이 같은 상태로 — 막 연 쪽 · 다른 것을 숨긴 쪽 모두
 *    (전에는 링크에 담기지 않아 스무 짝 가운데 열아홉이 달랐다).
 * 516차 ⑨ 보기 링크: 표현 PMI 켜고 끄기(상자 · 「표현 PMI 보이기」 · PMI 「숨기기」)도 받는 쪽이 같은 상태로(전에는 열네 짝 가운데 열셋이 달랐다).
 * 517차 ⑩ 보기 링크: 고르거나 격리한 표현 PMI(나무에 없어 sel · iso 낱말에 들지 않음)도 받는 쪽이 같은 상태로 — 전에는 PMI만 격리하면 격리가 빠져 받는 쪽이 모두 봤고,
 *    부품과 함께면 받는 쪽이 그 PMI를 숨겼다(여덟 길 × 받는 쪽 둘이 모두 달랐다).
 * 518차 ⑪ 보기 링크: 고른 것이 없는 링크(여섯 길)와 이 문서에 없는 고른 것은 받는 쪽이 앞서 고른 것(부품 · PMI · 여러 개 · 면)을 푼다 — 전에는 격리 · 숨김 · PMI는 링크대로
 *    바뀌는데 고른 것만 남아 스물여섯 짝이 모두 달랐다(보낸 쪽은 고른 것이 없는데 받는 쪽은 강조된 부품을 봄 — 격리 밖 숨은 부품을 고른 채인 짝도).
 * 523차 ⑫ STL · OBJ 변환 쪽(step-stl-converter — 워커 안 일 stepToMeshFile)과 앱(열기 → 「내보내기」 보이는 것): 같은 파일에서 같은 바이트(삼각형 · 단위 · 파일이 숨긴 레이어 ·
 *    숨긴 형상)와 같은 저장 이름, STEP 여럿 든 ZIP은 같은 알림 글(고른 이름 · 나머지 이름 모두) — 전에는 앱 이름만 「#」 · 「?」 뒤를 떼고 %를 풀고 「.stp.gz」의 「.stp」를 남겼고
 *    (「Bracket#2.stp.gz」 → 「Bracket.stl」), 변환 쪽은 ZIP 알림을 버렸다.
 * 524차 ⑬ 해석기 경고: 앱 열기(정보 탭 경고)와 변환 쪽(변환기 MeshMaker 결과 notes — 결과 줄 밑 알림)이 같은 파일에서 같은 줄 — 전에는 변환 쪽이 ZIP 알림만 넘겨
 *    끊긴 파일(앞 80 %만 — 정육면체 둘 가운데 하나만 든 STL) · 조립 자리 상한 · 문법 오류 · 삼각화하지 못한 면을 「완료」로만 보였다(경고 열 줄 가운데 한 줄만).
 * 524차 ⑭ 측정 기록 CSV를 다시 읽어(RFC 4180) 고른 면 줄을 측정 띠와 견준다: 값 · 단위 칸은 띠의 주요 치수(원기둥 · 구 Ø, 원환 R과 작은 반지름, 원뿔 반각), 넓이 · 둘레는
 *    머리 칸의 단위로 — 전에는 원뿔(띠에 없는 놓인 자리 반지름의 「Ø」) · 원환(큰 반지름 두 배의 「Ø」)이 띠와 달랐고 넓이 · 둘레 단위가 CSV 어디에도 없었다.
 * 525차 ⑮ 측정 기록 CSV의 모서리 줄을 같은 꼴로 측정 띠와 견준다(한 바퀴 원 · 원호 · 타원 · 직선 · B-스플라인 × mm · in): 반지름 · 짧은 반지름 · 호 각 · 길이 —
 *    전에는 종류 칸에 반지름 하나뿐이라 타원은 띠의 짧은 반지름이, 원호는 띠의 호 각이 CSV 어디에도 없었다(원호는 한 바퀴 원과 가를 수도 없었다).
 * 525차 ⑯ 같은 파일(이름에 한글 · 빈칸 · 「#」 · %)을 여는 길 아홉(고르기 · 끌어 놓기 · 최근 문서 · 공유용 HTML 받는 쪽 · 주소 셋 · ZIP · gzip)이 같은 문서
 *    (부품 · 레이어 · PMI · 경고 · 단위 · 처음 카메라 · 이름)를 열고, 앞 문서를 숨김 · 격리 · 고른 면 · 단면 · 분해로 바꾼 뒤 어느 길로 다시 열어도 그 상태가 남지 않는다
 *    (셈만 — 고치기 전에도 다른 것 0).
 * 529차 ⑭ · ⑮ 종류 칸 이름도 띠 머리의 이름(「원기둥 면」 · 「원 모서리」)과 견준다 — 전에는 「면 cylinder #12」 · 「모서리 circle #9」(해석기 낱말)라 띠 · 같은 CSV의
 *    개체 측정 줄(「축 사이 거리 (원기둥 면 ↔ 원기둥 면)」)과 이름이 달랐다.
 * 537차 ⑩ · ⑱ 표현 PMI의 이름표: 3D에서 누른 것 · PMI 탭에서 누른 것 · 받은 보기 링크가 같은 「PMI 이름」(이름 없는 PMI는 「PMI 종류」 — 격리 띠 · 고른 것 카드) —
 *    전에는 3D에서 누른 길만 선 형상 이름(「폭 20」 · 이름 없으면 「PMI」)이라 격리한 보기 링크의 보낸 쪽 · 받는 쪽 격리 띠 이름이 달랐다(518차 남은 것).
 * 538차 ⑲ 표현 PMI를 고른 상태 막대: 세 길이 같은 「고른 것: PMI 이름」 — 전에는 3D에서 누른 길만 틀 「고른 PMI: {0}」(「고른 PMI: 폭 20」)이라 여섯 PMI 모두 달랐다(537차 남은 것).
 *    ⑳ 셈만: 간섭 쌍의 한쪽 · 둘 다를 검사 뒤 숨기고 쌍을 누르기 — 여러 개 고르기와 같은 512차 규칙(고르기는 숨김 그대로, 이것만 보기는 하나도 보이지 않을 때만 보임). 어긋남 0.
 * 539차 ㉑ 패널 아래 띠 첫 줄: 같은 것을 고른 길이 같은 줄(「고른 제품」 · 「고른 바디」 · 「고른 PMI」 — 머리는 종류, 누른 자리 줄만 3D 길에 더) — 전에는 3D 길이 「고른 것 …」,
 *    PMI 탭 · 받은 링크가 「고른 것 PMI 폭 20 · 1개」로 여덟 대상 모두 길마다 갈렸다(538차 남은 것).
 *    ㉒ 여러 개 고르기에 든 표현 PMI는 PMI로 센다 — 전에는 PMI 하나 · 둘이 「부품 1개」 · 「부품 2개」(받은 링크는 「PMI 폭 20」).
 *    ㉓ 셈만: 숨긴 쪽이 있는 간섭 쌍을 누른 카메라 — 여러 개로 골라 「맞춰 보기」한 것과 같음(보이는 쪽, 없으면 전체 보기). 어긋남 0.
 * 540차 ㉑에 여러 개 고르기로 하나만 고른 길과 바디가 하나뿐인 부품의 바디를 더함 — 전에는 하나만 골라도 묶음 「부품 1개」(속성 탭은 「여러 개를 골랐습니다」)이고,
 *    하나뿐인 부품의 바디를 받은 링크는 부품을 골랐다(539차 남은 것).
 * 541차 ㉒에 조립 하나의 부품을 모두 고른 것 · 바디 단위로 바디 둘을 더함 — 전에는 링크 낱말이 조립까지 묶여 받은 쪽이 「부품 2개」 대신 그 조립을 골랐고, PMI와 함께 고른
 *    하나뿐인 바디는 「부품 1개 · PMI 1개」였다(540차 남은 것). 이제 낱말은 이름표가 센 단위(부품 · 바디)까지만 묶는다.
 * 543차 ㉒에 격리한 뒤 같은 형상을 다른 길로 다시 고른 보기 링크를 더함 — 전에는 iso:1(고른 것)이라 받는 쪽 격리 띠가 「부품 2개」 대신 고른 것의 이름(「핀 묶음 · 핀 묶음-1」)이었다.
 *    고르기 단위 알림은 지금 단위 것 하나만 — 전에는 앞 단위 알림이 면 고르기 안내와 함께 남거나 셋까지 쌓였다.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다.
 */
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pick3d } from 'opencad-viewer3d';
import { StepApp } from '../../src/app/app';
import { QUALITY_OPTIONS, type DisplaySettings } from '../../src/app/display';
import { selectionItemIds } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { decodeViewLink, encodeViewLink } from '../../src/app/viewlink';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { PanelTab } from '../../src/app/doc';
import type { MeshFormat, ParseOptions } from '../../src/app/protocol';
import { MeshMaker } from '../../src/convert/make';
import { stepToMeshFile } from '../../src/convert/meshjob';
import { outputName } from '../../src/convert/rules';
import { RecentStore, type RecentEntry } from '../../src/app/recent';
import { cone, cube, cylinder, sphere, StepText, torus } from '../stepText';
import { makeZip } from '../zipText';
import { bsplinePlate, ellipsePlate } from './curvescene';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 해석 함수 — menukeys474 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions; format?: MeshFormat }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    // 524차: 변환 쪽 요청(워커 'mesh' — parse.worker.ts와 같은 함수)
    else if (m.type === 'mesh')
      setTimeout(
        () =>
          void stepToMeshFile(m.name!, m.bytes!, m.format!, m.options).then(
            (result) => say({ id: m.id, type: 'mesh', result }),
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, menukeys474와 같음) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}

/** RFC 4180 읽기(따옴표 · 쉼표 · 줄바꿈 든 칸 — ⑭ · ⑮) */
function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\r' && text[i + 1] === '\n') row.push(cell), rows.push(row), (row = []), (cell = ''), i++;
    else cell += c;
  }
  return rows;
}

describe('511차 실제 앱: 같은 일을 하는 길은 같은 결과', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  let narrowOn = false;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 폭 조건(max-width)만 바꿀 수 있게 — 손가락(pointer: coarse)은 늘 아님(마우스)
    g.matchMedia = (q: string) => ({
      media: q,
      get matches(): boolean {
        return narrowOn && q.includes('max-width');
      },
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 30_000);

  afterAll(() => {
    narrowOn = false;
    closeMenu();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });


  /** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — progress350과 같음) */
  const fileOf = (name: string, bytes: Uint8Array): File =>
    ({ name, size: bytes.length, type: '', lastModified: 0, arrayBuffer: async () => bytes.slice().buffer, slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }) }) as unknown as File;
  const inner = (): { hi: { ids?: readonly string[] | null; face?: unknown }; panel: { setTab(t: PanelTab): void } } => app as unknown as { hi: { ids?: readonly string[] | null; face?: unknown }; panel: { setTab(t: PanelTab): void } };

  it('① 바디가 둘인 부품: 면 고르기를 끈 뒤 강조도 3D 부품 고르기·모델 트리와 같이 부품 통째(숨기기·격리가 쓰는 것과 같음)', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(asm, w.product('two', [cube(w, 10).solid, cube(w, 5).solid], mm), w.ax2([0, 0, 0]), 't');
    w.place(asm, w.product('one', [cube(w, 10).solid], mm), w.ax2([40, 0, 0]), 'o');
    expect(await app.openFile(fileOf('two.stp', w.bytes()), false)).toBe(true);
    await settle();
    const d = app.doc!;
    const two = d.products[0]!.children[0]!.meshIds;
    expect(two).toHaveLength(2);
    const hit = { kind: 'mesh', id: two[0]!, index: 0, point: [0, 0, 0] } as unknown as Pick3d;
    const face = (): void => {
      app.toggleFaceMode(true);
      app.onPick(hit);
      expect([!!d.face, !!inner().hi.face], '면을 고름').toEqual([true, true]);
    };
    const ways: [string, () => void][] = [
      ['3D 부품 고르기', () => app.onPick(hit)],
      ['모델 트리', () => app.selectKey('0/0')],
      ['면 고르기를 끔', () => (face(), app.toggleFaceMode(false))],
      ['고르기 메뉴 「부품」', () => (face(), app.setPickUnit('part'))],
      ['여러 개 고르기를 켬', () => (face(), app.toggleMultiPick(true), app.toggleMultiPick(false))],
    ];
    const got = ways.map(([name, run]) => {
      app.selectKey(null);
      run();
      return [name, d.selKey, selectionItemIds(d), [...(inner().hi.ids ?? [])]];
    });
    expect(got).toEqual(ways.map(([name]) => [name, '0/0', two, two]));
  }, 30_000);

  it('② 표현 PMI를 「숨기기」(H)로 숨겨도 PMI 탭 상자가 따르고, 상자 · 「표현 PMI 보이기」 · 저장된 보기 · 「모두 보이기」로 되돌아온다', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const d = app.doc!;
    const v = app.viewer!;
    const ids = d.pmi.presentations.map((p) => p.id);
    expect(ids.length).toBeGreaterThan(1);
    inner().panel.setTab('pmi');
    await settle();
    const all = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.all-check input')!;
    const boxes = (): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>('.pmi-grid .vgrid-row input[type=checkbox]')];
    /** [3D에 보임, 상자, 「표현 PMI 보이기」(켜짐·섞임)] */
    const state = (): unknown[] => [ids.map((id) => v.isVisible(id)), boxes().map((b) => b.checked), [all().checked, all().indeterminate]];
    const on = [ids.map(() => true), ids.map(() => true), [true, false]];
    const off = [ids.map((_, i) => i > 0), ids.map((_, i) => i > 0), [false, true]];
    const byH = (): void => {
      app.selectItems([ids[0]!], 'PMI');
      expect(app.hideSelection()).toBe(true);
    };
    expect(state()).toEqual(on);
    const backs: [string, () => void][] = [
      ['상자', () => boxes()[0]!.click()],
      ['표현 PMI 보이기', () => all().click()],
      ['저장된 보기', () => app.applySavedView(d.pmi.views[0]!)],
      ['모두 보이기', () => app.showAll()],
    ];
    const got: unknown[] = [];
    for (const [name, back] of backs) {
      byH();
      await settle();
      const hidden = state();
      back();
      await settle();
      got.push([name, hidden, state()]);
      app.showAll();
      await settle();
    }
    expect(got).toEqual(backs.map(([name]) => [name, off, on]));
    // 대조: 상자로 숨긴 것도 같은 상태
    boxes()[0]!.click();
    await settle();
    expect(state()).toEqual(off);
    boxes()[0]!.click();
    await settle();
    expect(state()).toEqual(on);
  }, 60_000);

  const tab = async (t: PanelTab): Promise<void> => {
    inner().panel.setTab(t);
    await settle();
  };
  const press = async (el: HTMLElement): Promise<void> => {
    el.click();
    await settle();
  };
  /** 파일 글을 가둔 방향 글자(FSI · PDI)를 뗀 화면 글(㉑ · ㉒) */
  const bare = (s: string): string => s.replace(/[\u2068\u2069]/g, '');
  const eye = (k: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.tree-row[data-key="${k}"] .eye`)!;
  const group = (n: string): HTMLInputElement => [...root.querySelectorAll<HTMLInputElement>('.vgrid[aria-label="부품별 보이기"] input')].find((i) => i.closest('label')!.textContent === n)!;
  const layer = (n: string): HTMLInputElement => [...root.querySelectorAll<HTMLInputElement>('table.grid input')].find((i) => i.closest('tr')!.textContent!.includes(n))!;
  const toasts = (): string[] => [...root.querySelectorAll('.toast')].map((t) => t.textContent ?? '');
  /** 모두 켜고 격리·고르기를 푼다 */
  const clear = (): void => {
    app.selectKey(null);
    app.showAll();
    app.setAllLayersVisible(true);
    for (const id of app.doc!.vis.pmiIds) app.setPmiVisible(id, true);
    app.setPmiVisible(null, true);
  };
  const reset = async (): Promise<void> => {
    clear();
    await settle();
    root.querySelectorAll('.toast').forEach((t) => t.remove());
  };
  const isolate = async (k: string): Promise<void> => {
    app.selectKey(k);
    expect(app.isolateSelection()).toBe(true);
    app.selectKey(null);
    await settle();
  };

  it('③ 보이기를 켜면 보이거나 까닭을 알린다(켜는 길 × 숨긴 까닭 — 말없이 아무 일도 없는 짝 0)', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const d = app.doc!;
    const v = app.viewer!;
    const go = (t: PanelTab): void => inner().panel.setTab(t);
    /** 상자를 켠다(이미 켜졌으면 껐다 켠다). 칸은 누를 때마다 새로 찾는다(패널이 다시 그린다) */
    const on = (get: () => HTMLInputElement): void => {
      if (get().checked) get().click();
      get().click();
    };
    const iso = (): void => (app.selectKey('0/0'), void app.isolateSelection(), app.selectKey(null));
    const start = (): void => {
      clear();
      root.querySelectorAll('.toast').forEach((t) => t.remove());
    };
    const [B1, B2, P] = ['step-2', 'step-3', 'step-pmi-1'];
    const off: Record<string, () => void> = {
      눈: () => (go('tree'), eye('0/1').click()),
      숨기기: () => (app.selectKey('0/1'), void app.hideSelection()),
      부품별: () => (go('tree'), group('블록').click()),
      레이어: () => (go('layers'), layer('본체').click()),
      격리: iso,
      '눈 + 격리': () => (off.눈!(), iso()),
      '레이어 + 격리': () => (off.레이어!(), iso()),
      '부품별 + 격리': () => (off.부품별!(), iso()),
    };
    /** 고른 것을 격리한다(I는 격리 중이면 풀기라 먼저 푼다) */
    const only = (pick: () => void, mode: 'hide' | 'dim' = 'hide'): void => (app.unisolate(), pick(), void app.isolateSelection(mode));
    const pair = { a: B1, b: B2, count: 1, trisA: [0], trisB: [0] } as unknown as Parameters<StepApp['showInterference']>[0];
    /** 켜는 길 → [그 길이 켠 것(하나라도 보여야), 켜기] */
    const ways: Record<string, [readonly string[], () => unknown]> = {
      눈: [[B1], () => (go('tree'), eye('0/1').click())],
      '부품별 보이기': [[B1], () => (go('tree'), on(() => group('블록')))],
      '레이어 상자': [d.layers[0]!.itemIds, () => (go('layers'), on(() => layer('본체')))],
      '레이어 모두 켜기': [d.layers[0]!.itemIds, () => app.setAllLayersVisible(true)],
      '모두 보이기': [[B1], () => app.showAll()],
      '이것만 보기': [[B1], () => only(() => app.selectKey('0/1'))],
      '나머지 흐리게': [[B1], () => only(() => app.selectKey('0/1'), 'dim')],
      '격리 링크': [[B1], () => app.applyViewLink({ sel: ['0/1'], iso: true })],
      // 고른 것이 여럿이면 하나라도 보이면 그대로(조립 안에 일부러 숨긴 것을 되살리지 않는다)
      '간섭 쌍 격리': [[B1, B2], () => only(() => app.showInterference(pair))],
    };
    const box = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.pmi-grid .vgrid-row input[type=checkbox]')!;
    const pmiOff: Record<string, () => void> = {
      'PMI 상자': () => (go('pmi'), box().click()),
      'PMI 숨기기': () => (app.selectItems([P], 'PMI'), void app.hideSelection()),
      'PMI 레이어': () => (go('layers'), layer('PMI 주석').click()),
      'PMI 격리': iso,
    };
    const pmiWays: typeof ways = {
      상자: [[P], () => (go('pmi'), on(box))],
      '표현 PMI 보이기': [[P], () => (go('pmi'), on(() => root.querySelector<HTMLInputElement>('.all-check input')!))],
      '저장된 보기': [[P], () => app.applySavedView(d.pmi.views[0]!)],
    };
    // 레이어를 켰는데 그 레이어의 것이 모두 숨김·격리 밖·PMI 끔
    const layerOff: Record<string, () => void> = {
      '숨김 → 체결 부품': () => (app.selectKey('0/3'), app.hideSelection(), go('layers')),
      '격리 → 체결 부품': () => (iso(), go('layers')),
      'PMI 끔 → PMI 주석': () => (app.setPmiVisible(null, false), go('layers')),
    };
    const silent: string[] = [];
    const none = (ids: readonly string[]): boolean => !ids.some((id) => v.isVisible(id));
    for (const [id, hides, shows] of [[B1, off, ways], [P, pmiOff, pmiWays]] as const)
      for (const [why, hide] of Object.entries(hides))
        for (const [way, [ids, show]] of Object.entries(shows)) {
          start();
          hide();
          expect(none([id]), why).toBe(true);
          await show();
          if (none(ids) && !toasts().length) silent.push(`${why} → ${way}`);
        }
    for (const [why, hide] of Object.entries(layerOff)) {
      start();
      hide();
      on(() => layer(why.split('→ ')[1]!));
      if (!toasts().some((t) => t.includes('모두 보이기'))) silent.push(why);
    }
    expect(silent).toEqual([]);
    // 대조: 보이는 것을 껐다 켠 길은 알리지 않는다
    start();
    for (const t of [() => (go('tree'), eye('0/1').click(), eye('0/1').click()), () => (go('layers'), layer('본체').click(), layer('본체').click()), () => (go('pmi'), box().click(), box().click()), () => app.showAll()]) t();
    expect([toasts(), none([B1]), none([P])]).toEqual([[], false, false]);
    await reset();
  }, 60_000);

  it('④ 눈은 격리 중이면 그 부품을 격리에 더하고, 부품별로 끈 이름은 그 자리만 — 부품별 상자는 섞임, 다시 삼각화해도 그대로', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const v = app.viewer!;
    const shown = (): string[] => app.doc!.scene.meshes.map((m) => m.id).filter((id) => v.isVisible(id));
    const bar = (): string => [root.querySelector('.iso-bar')!.hasAttribute('hidden') ? '숨음' : '보임', root.querySelector('.iso-text')!.textContent].join(' ');
    await tab('tree');
    await isolate('0/0');
    expect([shown(), bar()]).toEqual([['step-1'], '보임 \u2068받침판\u2069 · \u2068받침판-1\u2069']);
    await press(eye('0/1'));
    expect([shown(), bar(), eye('0/1').getAttribute('aria-pressed')]).toEqual([['step-1', 'step-2'], '보임 부품 2개', 'false']);
    // 조립 줄의 눈: 껐다 켜면 격리한 것만 돌아온다(격리 밖까지 켜지 않음)
    await press(eye('0'));
    expect(shown()).toEqual([]);
    await press(eye('0'));
    expect([shown(), bar()]).toEqual([['step-1', 'step-2'], '보임 부품 2개']);
    app.unisolate();
    await settle();
    expect([shown().length, bar().slice(0, 2)]).toEqual([5, '숨음']);
    // 부품별로 끄고 눈 하나만: 그 자리만 보이고 상자는 섞임, 상자를 누르면 모두
    const box = (): [boolean, boolean] => [group('블록').checked, group('블록').indeterminate];
    await press(group('블록'));
    expect([shown(), box()]).toEqual([['step-1', 'step-4', 'step-5'], [false, false]]);
    await press(eye('0/1'));
    expect([shown(), box()]).toEqual([['step-1', 'step-2', 'step-4', 'step-5'], [false, true]]);
    await press(group('블록'));
    expect([shown().length, box()]).toEqual([5, [true, false]]);
    // 곡면 품질을 바꿔 다시 삼각화해도 부품별로 끈 것은 꺼진 채(전에는 뷰어의 묶음 보이기라 새 장면에서 풀렸다)
    await press(group('블록'));
    const was = app.doc;
    app.setDisplay({ quality: 'fine' });
    for (const end = Date.now() + 15_000; (app.doc === was || app.loading) && Date.now() < end; ) await settle();
    await settle();
    expect(app.doc).not.toBe(was);
    expect([shown(), box()]).toEqual([['step-1', 'step-4', 'step-5'], [false, false]]);
    app.setDisplay({ quality: 'normal' });
    await settle();
    await reset();
  }, 60_000);

  it('⑤ 보기 링크: 격리한 것이 고른 것과 달라도 받는 쪽이 같은 격리·고른 것, 접힌 조립 안의 마디도 나무에 보인다', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const d = app.doc!;
    const selink = await import('../../src/app/selink');
    const state = (): unknown[] => [d.vis.isolated && [...d.vis.isolated], selectionItemIds(d)];
    const round = async (make: () => void): Promise<[string, unknown[], unknown[]]> => {
      await reset();
      make();
      const sent = state();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      await reset();
      await app.applyViewLink(decodeViewLink(hash)!);
      await settle();
      return [decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, ''), sent, state()];
    };
    const iso = (then: string | null): void => {
      app.selectKey('0/0');
      app.isolateSelection();
      app.selectKey(then);
    };
    const A = ['step-1'];
    expect(await round(() => iso('0/0')), '고른 것을 격리').toEqual(['sel:0/0;iso:1', [A, A], [A, A]]);
    expect(await round(() => iso('0/1')), '격리한 뒤 다른 것을 고름').toEqual(['sel:0/1;iso:0/0', [A, ['step-2']], [A, ['step-2']]]);
    expect(await round(() => iso(null)), '격리한 뒤 고르기를 풂').toEqual(['iso:0/0', [A, []], [A, []]]);
    expect(root.querySelector('.iso-text')!.textContent).toContain('받침판');
    // 513차: 나머지 흐리게도 같은 꼴로(dim:) — 전에는 링크에 담기지 않아 받는 쪽이 모두 불투명하게 봤다
    const dim = async (then: string | null): Promise<[string, string[] | null, boolean, string]> => {
      await reset();
      app.selectKey('0/0');
      app.isolateSelection('dim');
      app.selectKey(then);
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      await reset();
      expect(d.dim).toBeNull();
      await app.applyViewLink(decodeViewLink(hash)!);
      await settle();
      return [decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, ''), d.dim && [...d.dim], d.vis.isolated === null, root.querySelector('.iso-label')?.textContent ?? ''];
    };
    expect(await dim('0/0')).toEqual(['sel:0/0;dim:1', A, true, '나머지 흐리게']);
    expect(await dim('0/1')).toEqual(['sel:0/1;dim:0/0', A, true, '나머지 흐리게']);
    expect(await dim(null)).toEqual(['dim:0/0', A, true, '나머지 흐리게']);
    // 흐리게 보던 문서에 격리 링크 · 격리 없는 링크가 오면 링크대로
    await app.applyViewLink({ sel: ['0/1'], iso: true });
    expect([d.dim, d.vis.isolated && [...d.vis.isolated]]).toEqual([null, ['step-2']]);
    await app.applyViewLink({ sel: ['0/1'], dim: true });
    expect([d.dim && [...d.dim], d.vis.isolated]).toEqual([['step-2'], null]);
    await app.applyViewLink({ sel: ['0/1'] });
    expect([d.dim, d.vis.isolated]).toEqual([null, null]);
    // 일부만 담으면 받는 쪽이 다른 그림을 보므로 다 들지 않으면 담지 않는다
    expect([selink.isoTokens(d.products, ['step-1', 'step-3'], 7), selink.isoTokens(d.products, ['step-1', 'step-3'], 6)]).toEqual([['0/0', '0/2'], null]);
    // 뿌리 마디 하나는 iso:1과 헷갈리지 않게, 511차까지의 글은 그대로
    expect(encodeViewLink({ iso: ['1'] })).toBe('view=iso:1-1');
    expect([decodeViewLink('view=iso:1-1'), decodeViewLink('view=iso:1'), decodeViewLink('view=sel:0;iso:0')]).toEqual([{ iso: ['1-1'] }, null, { sel: ['0'], iso: false }]);
    // 접힌 하위 조립 안의 핀
    await reset();
    await tab('tree');
    const row = (): (string | null)[] => [root.querySelector('.tree-row[aria-selected=true]')?.getAttribute('data-key') ?? null, d.selKey];
    const ways: [string, () => unknown][] = [
      ['3D', () => app.onPick({ kind: 'mesh', id: 'step-4', index: 0, point: [0, 0, 0] } as unknown as Pick3d)],
      ['링크', () => app.applyViewLink({ sel: ['0/3/0'] })],
    ];
    for (const [name, run] of ways) {
      app.selectKey(null);
      d.expanded = new Set(['0']);
      await run();
      await settle();
      expect(row(), name).toEqual(['0/3/0', '0/3/0']);
    }
    await reset();
  }, 60_000);

  it('⑦ 레이어 둘에 든 형상: 든 레이어가 모두 켜져야 보이고, 표의 수·안내 줄·알림·모두 켜기·모두 보이기가 같은 규칙', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const [a, b, c] = [cube(w, 10).solid, cube(w, 5, [20, 0, 0]).solid, cube(w, 5, [40, 0, 0]).solid];
    w.product('three', [a, b, c], mm);
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','',(#${a},#${b})`);
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L2','',(#${b},#${c})`);
    const hidden = w.add('PRESENTATION_LAYER_ASSIGNMENT', `'HIDE','',(#${c})`);
    w.add('INVISIBILITY', `(#${hidden})`);
    expect(await app.openFile(fileOf('layers.stp', w.bytes()), false)).toBe(true);
    await settle();
    const d = app.doc!;
    const [A, B, C] = d.scene.meshes.map((m) => m.id) as [string, string, string];
    const shown = (): string => [A, B, C].map((id) => (app.viewer!.isVisible(id) ? '●' : '○')).join('');
    const RULE = '여러 레이어에 든 형상은 그 레이어가 모두 켜져 있어야 보입니다.';
    await tab('layers');
    const rows = (): string[] => [...root.querySelectorAll('table.grid tbody tr')].map((r) => `${r.querySelector('.link-btn')!.textContent} ${r.querySelector('.num')!.textContent}`.replace(/[\u2068\u2069]/g, ''));
    expect(rows()).toEqual(['L1 2', 'L2 2', 'HIDE 1']);
    expect([...root.querySelectorAll('.hint')].map((x) => x.textContent)).toContain(RULE);
    const seen = [`처음 ${shown()}`];
    const press1 = async (name: string): Promise<void> => {
      root.querySelectorAll('.toast').forEach((t) => t.remove());
      await press(layer(name));
      seen.push(`${name} ${layer(name).checked ? '켬' : '끔'} ${shown()}${toasts().some((t) => t.includes(RULE)) ? ' 알림' : ''}`);
    };
    for (const n of ['L2', 'L1', 'L2', 'L1', 'HIDE', 'L2', 'L2']) await press1(n);
    // 파일이 숨긴 레이어에도 든 C는 그 레이어까지 켜야 보인다. 켠 레이어의 것이 꺼진 다른 레이어 때문에 숨은 채면 규칙을 알린다
    expect(seen).toEqual(['처음 ●●○', 'L2 끔 ●○○', 'L1 끔 ○○○', 'L2 켬 ○○○ 알림', 'L1 켬 ●●○', 'HIDE 켬 ●●●', 'L2 끔 ●○○', 'L2 켬 ●●●']);
    // 모두 보이기는 레이어를 건드리지 않고 까닭을 알리며, 모두 켜기는 모두 보인다
    await press(layer('L2'));
    app.showAll();
    await settle();
    expect([shown(), toasts().some((t) => t.includes('레이어가 꺼져 있어'))]).toEqual(['●○○', true]);
    app.setAllLayersVisible(true);
    await settle();
    expect(shown()).toBe('●●●');
    // 어느 레이어 이름을 눌러도 그 형상을 강조한다
    for (const n of ['L1', 'L2']) {
      [...root.querySelectorAll<HTMLButtonElement>('table.grid .link-btn')].find((x) => x.textContent!.includes(n))!.click();
      await settle();
      expect(selectionItemIds(d), n).toContain(B);
    }
    // 레이어 하나에만 든 파일에는 안내 줄이 없다
    expect(await app.openSample()).toBe(true);
    await settle();
    await tab('layers');
    expect([...root.querySelectorAll('.hint')].map((x) => x.textContent)).not.toContain(RULE);
    await reset();
  }, 60_000);

  it('⑥ 1,000자에서 잘리는 파일 글: 자리마다 「전체 값 보기」가 원래 글 전체를 읽기 전용 글 칸으로, 짧은 글에는 없다', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const d = app.doc!;
    const full = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.full-btn')];
    for (const t of ['tree', 'props', 'layers', 'pmi', 'info'] as const) {
      await tab(t);
      expect(full().length, t).toBe(0);
    }
    /** 자리마다 다른 2,500자 글 */
    const long = (tag: string): string => `${tag} `.repeat(1250).slice(0, 2498) + '끝';
    const L = (tag: string): string => (long(tag) + '.').slice(0, 2500).padEnd(2500, '.');
    const plate = d.products[0]!.children[0]!;
    Object.assign(plate, { name: L('이'), instance: L('자') });
    plate.props = { ...plate.props, description: L('설'), densityText: L('밀'), items: [['Finish', L('속')], [L('열'), '짧은 값']] };
    Object.assign(d.scene.meshes[0]!, { name: `${plate.name} / ${L('바')}` });
    Object.assign(d, { name: L('파'), source: { containers: ['zip'], entry: L('압'), size: 1, packedSize: 1 } });
    d.info.header!.author = [L('작')];
    d.info.header!.originatingSystem = L('프');
    (d.info as { lengthUnit: string }).lengthUnit = L('단');
    d.info.schema.splice(0, d.info.schema.length, L('S'));
    d.scene.warnings = ['짧은 경고', L('경')];
    Object.assign(d.pmi.presentations[0]!, { name: L('표'), plane: L('평'), model: L('모') });
    Object.assign(d.pmi.semantic[0]!, { name: L('의'), value: L('값') });
    Object.assign(d.pmi.views[0]!, { name: L('보') });
    Object.assign(d.layers[0]!, { name: L('레'), description: L('층') });
    const want: [PanelTab, string[]][] = [
      ['props', ['이', '자', '설', '밀', '속', '열']],
      ['layers', ['레', '층']],
      ['pmi', ['표', '평', '모', '의', '값', '보']],
      ['info', ['파', '압', 'S', '작', '프', '단', '경']],
    ];
    inner().panel.setTab('tree');
    app.selectKey('0/0');
    for (const [t, tags] of want) {
      await tab(t);
      const btns = full();
      const got: string[] = [];
      for (const b of btns) {
        expect(b.closest('[translate=no]'), `${t} 단추 글은 번역한다`).toBeNull();
        expect(b.textContent).toMatch(/^전체 값 보기\([\d,]+자\)$/);
        b.click();
        const box = document.activeElement as HTMLTextAreaElement;
        expect([box.localName, box.readOnly, /전체 값$/.test(box.getAttribute('aria-label')!)], t).toEqual(['textarea', true, true]);
        got.push(box.value);
      }
      for (const tag of tags) expect(got.filter((x) => x.includes(L(tag))).length, `${t} ${tag}`).toBeGreaterThan(0);
      // 경로(이름 · 자리 이름을 이은 글)까지 — 더 없다
      expect(got.length, t).toBe(tags.length + (t === 'props' ? 1 : 0));
      expect(full().length, t).toBe(0);
    }
    // 바디 줄을 고르면 그 이름 전체(나무 줄은 한 줄 칸)
    app.selectBody('step-1');
    await tab('props');
    const b = full().find((x) => x.closest('section')!.querySelector('h2')!.textContent === '바디')!;
    b.click();
    expect((document.activeElement as HTMLTextAreaElement).value).toBe(L('바'));
    // 받기 전 확인 상자의 주소는 자르지 않는다
    const url = `https://example.com/${'a'.repeat(2000)}.stp`;
    const answer = app.confirmSite('example.com', url);
    expect(document.querySelector('.dlg-url')!.textContent).toBe(url);
    document.querySelector<HTMLButtonElement>('.dlg-close')!.click();
    expect(await answer).toBe(false);
  }, 60_000);

  it('⑧ 보기 링크: 숨긴 부품(눈 · 숨기기 · 부품별)과 켜고 끈 레이어(파일이 숨긴 레이어 · 레이어 없음까지)를 받는 쪽이 같게 본다 — 막 연 쪽 · 다른 것을 숨긴 쪽 모두', async () => {
    // 부품 다섯 자리(Q는 두 번 놓음): P·Q·Q는 L1, R은 L2, S는 레이어 없음, T는 파일이 숨긴 레이어 HIDE
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const s = [10, 6, 6, 6, 6].map((a) => cube(w, a).solid) as [number, number, number, number, number];
    const parts = ['P', 'Q', 'R', 'S', 'T'].map((n, i) => w.product(n, [s[i]!], mm));
    [0, 1, 1, 2, 3, 4].forEach((p, i) => w.place(asm, parts[p]!, w.ax2([i * 30, 0, 0]), `n${i}`));
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','',(#${s[0]},#${s[1]})`);
    w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L2','',(#${s[2]})`);
    w.add('INVISIBILITY', `(#${w.add('PRESENTATION_LAYER_ASSIGNMENT', `'HIDE','',(#${s[4]})`)})`);
    const file = fileOf('link515.stp', w.bytes());
    const selink = await import('../../src/app/selink');
    /** [3D 보임, 숨긴 것(눈), 끈 레이어, 격리] */
    const state = (): string => {
      const d = app.doc!;
      const sorted = (x: Iterable<unknown>): string => [...x].map(String).sort().join(',');
      return [d.scene.meshes.map((m) => (app.viewer!.isVisible(m.id) ? '●' : '○')).join(''), sorted(d.vis.userHidden), sorted(d.vis.layerHidden), d.vis.isolated ? sorted(d.vis.isolated) : '-'].join(' ');
    };
    const open = async (): Promise<void> => {
      expect(await app.openFile(file, false)).toBe(true);
      await settle();
    };
    const ways: [string, () => Promise<unknown> | unknown][] = [
      ['그대로', () => {}],
      ['눈', async () => (await tab('tree'), await press(eye('0/0')))],
      ['숨기기', () => (app.selectKey('0/3'), app.hideSelection())],
      ['부품별', async () => (await tab('tree'), await press(group('Q')))],
      ['레이어 끔', async () => (await tab('layers'), await press(layer('L1')))],
      ['파일이 숨긴 레이어 켬', async () => (await tab('layers'), await press(layer('HIDE')))],
      ['레이어 없음 끔', async () => (await tab('layers'), await press(layer('(레이어 없음)')))],
      ['레이어 모두 끔', () => app.setAllLayersVisible(false)],
      ['숨기고 격리', () => (app.selectKey('0/3'), app.hideSelection(), app.selectKey('0/0'), app.isolateSelection(), app.selectKey(null))],
      ['격리한 것을 숨김', () => (app.selectKey('0/1'), app.isolateSelection(), app.hideSelection())],
    ];
    /** 받는 쪽이 이미 다른 것을 숨기고 레이어를 바꾼 채(열린 문서에서 해시만 바뀜) */
    const dirty = async (): Promise<void> => {
      app.selectKey('0/4');
      app.hideSelection();
      app.setLayerVisible(1, false);
      app.setLayerVisible(2, true);
      await settle();
    };
    const got: string[] = [];
    const want: string[] = [];
    const links: Record<string, string> = {};
    for (const [name, make] of ways) {
      await open();
      await make();
      await settle();
      const sent = state();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      links[name] = decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, '');
      for (const before of [null, dirty]) {
        await open();
        await before?.();
        await app.applyViewLink(decodeViewLink(hash)!);
        await settle();
        got.push(`${name}${before ? '(다른 것을 숨긴 쪽)' : ''}: ${state()}`);
        want.push(`${name}${before ? '(다른 것을 숨긴 쪽)' : ''}: ${sent}`);
      }
    }
    expect(got).toEqual(want);
    // 링크 글: 숨긴 것은 고른 것과 같은 나무 자리 낱말, 레이어는 파일 처음과 다를 때만 끈 레이어 번호(레이어 없음은 -1, 모두 켜면 빈 값)
    expect(links).toEqual({
      그대로: '',
      눈: 'hid:0/0',
      숨기기: 'hid:0/3',
      부품별: 'hid:0/1-2',
      '레이어 끔': 'lay:0,2',
      '파일이 숨긴 레이어 켬': 'lay:',
      '레이어 없음 끔': 'lay:-1,2',
      '레이어 모두 끔': 'lay:-1,0,1,2',
      '숨기고 격리': 'iso:0/0;hid:0/3',
      '격리한 것을 숨김': 'iso:0/1;hid:0/1',
    });
    await reset();
  }, 120_000);

  it('⑨ 보기 링크: 표현 PMI 켜고 끄기(상자 · 「표현 PMI 보이기」 · PMI 「숨기기」)를 받는 쪽이 같게 본다 — 막 연 쪽 · 다른 PMI를 끈 쪽 모두', async () => {
    const selink = await import('../../src/app/selink');
    const open = async (): Promise<void> => {
      expect(await app.openSample()).toBe(true);
      await settle();
    };
    await open();
    const ids = app.doc!.pmi.presentations.map((p) => p.id);
    expect(ids).toHaveLength(3);
    const box = (i: number): HTMLInputElement => root.querySelectorAll<HTMLInputElement>('.pmi-grid .vgrid-row input[type=checkbox]')[i]!;
    const all = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.all-check input')!;
    /** [3D 보임, PMI 탭 상자, 「표현 PMI 보이기」, 숨긴 부품] */
    const state = (): string => {
      const d = app.doc!;
      return [
        ids.map((id) => (app.viewer!.isVisible(id) ? '●' : '○')).join(''),
        ids.map((id) => (d.vis.on(id) ? '■' : '□')).join(''),
        d.vis.pmiOff ? '모두 끔' : '켬',
        d.scene.meshes.map((m) => (app.viewer!.isVisible(m.id) ? '●' : '○')).join(''),
      ].join(' ');
    };
    const ways: [string, () => Promise<unknown> | unknown][] = [
      ['그대로', () => {}],
      ['상자', async () => (await tab('pmi'), await press(box(0)))],
      ['상자 둘', async () => (await tab('pmi'), await press(box(0)), await press(box(1)))],
      ['표현 PMI 보이기', async () => (await tab('pmi'), await press(all()))],
      ['숨기기', () => (app.selectItems([ids[2]!], 'PMI'), app.hideSelection())],
      // 「표현 PMI 보이기」를 끈 뒤 PMI 탭 이름으로 골라 숨김(섞임에서 상자를 누르면 모두 켜기라 이 길로만 「모두 끔 + 하나 끔」)
      ['모두 끄고 숨기기', async () => (await tab('pmi'), await press(all()), app.selectItems([ids[1]!], 'PMI'), app.hideSelection())],
      ['PMI와 부품을 숨김', () => (app.selectItems([ids[1]!], 'PMI'), app.hideSelection(), app.selectKey('0/0'), app.hideSelection())],
    ];
    /** 받는 쪽이 이미 다른 PMI를 끄고 숨긴 채(열린 문서에서 해시만 바뀜) */
    const dirty = async (): Promise<void> => {
      app.setPmiVisible(ids[0]!, false);
      app.selectItems([ids[1]!], 'PMI');
      app.hideSelection();
      app.setPmiVisible(null, false);
      await settle();
    };
    const got: string[] = [];
    const want: string[] = [];
    const links: Record<string, string> = {};
    for (const [name, make] of ways) {
      await open();
      await make();
      await settle();
      const sent = state();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      links[name] = decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, '');
      for (const before of [null, dirty]) {
        await open();
        await before?.();
        await app.applyViewLink(decodeViewLink(hash)!);
        await settle();
        got.push(`${name}${before ? '(다른 PMI를 끈 쪽)' : ''}: ${state()}`);
        want.push(`${name}${before ? '(다른 PMI를 끈 쪽)' : ''}: ${sent}`);
      }
    }
    expect(got).toEqual(want);
    // 링크 글: 끈 PMI는 PMI 탭 차례 번호(0부터, 이웃은 범위), 「표현 PMI 보이기」를 껐으면 앞에 off — 모두 켜져 있으면 담지 않는다
    expect(links).toEqual({
      그대로: '',
      상자: 'pmi:0',
      '상자 둘': 'pmi:0-1',
      '표현 PMI 보이기': 'pmi:off',
      숨기기: 'pmi:2',
      '모두 끄고 숨기기': 'pmi:off,1',
      'PMI와 부품을 숨김': 'hid:0/0;pmi:1',
    });
    // 링크 2,000자에 들지 않으면(끈 PMI가 흩어져 아주 많음) 담지 않고 알린다 — 일부만 담으면 받는 쪽이 다른 그림(숨김 · 격리와 같음)
    await open();
    const d = app.doc!;
    const many = Array.from({ length: 1200 }, (_, i) => ({ id: `many-pmi-${i}`, name: '', type: 'ANNOTATION_CURVE_OCCURRENCE', stepId: 9000 + i })) as typeof d.pmi.presentations;
    d.pmi.presentations.push(...many);
    many.forEach((p, i) => i % 2 && d.vis.pmiHidden.add(p.id));
    const cut = app.viewLinkUrl(selink);
    d.vis.pmiHidden.clear();
    d.pmi.presentations.splice(ids.length);
    expect([cut.pmiCut, decodeURIComponent(cut.url).includes('pmi:'), cut.url.length < 2000]).toEqual([true, false, true]);
    await reset();
  }, 120_000);
  it('⑩ 보기 링크: 고르거나 격리한 표현 PMI(PMI만 · 부품과 함께, 이것만 보기 · 나머지 흐리게)를 받는 쪽이 같게 본다 — 막 연 쪽 · 다른 것을 격리한 쪽 모두', async () => {
    const selink = await import('../../src/app/selink');
    const open = async (): Promise<void> => {
      expect(await app.openSample()).toBe(true);
      await settle();
    };
    await open();
    const ids = app.doc!.pmi.presentations.map((p) => p.id);
    expect(ids).toHaveLength(3);
    const name = (x: string): string => (ids.includes(x) ? `P${ids.indexOf(x)}` : x);
    /** [3D 보임(PMI · 부품), 흐리게 둔 것, 격리한 것, 고른 것, 격리 띠 이름] */
    const state = (): string => {
      const d = app.doc!;
      return [
        ids.map((id) => (app.viewer!.isVisible(id) ? '●' : '○')).join(''),
        d.scene.meshes.map((m) => (app.viewer!.isVisible(m.id) ? '●' : '○')).join(''),
        `흐리게 ${d.dim ? [...d.dim].map(name).join(',') : '-'}`,
        `격리 ${d.vis.isolated ? [...d.vis.isolated].map(name).join(',') : '-'}`,
        `고름 ${selectionItemIds(d).map(name).join(',') || '-'}`,
        root.querySelector('.iso-text')?.textContent ?? '',
      ].join(' ');
    };
    /** PMI 탭에서 이름을 눌러 고름(PMI 탭 꼴 이름표 「PMI 이름」) */
    const pmiRow = async (i: number): Promise<void> => {
      await tab('pmi');
      await press(root.querySelectorAll<HTMLButtonElement>('.pmi-grid .vgrid-row .link-btn')[i]!);
    };
    const ways: [string, () => Promise<unknown> | unknown][] = [
      ['PMI 하나 격리', async () => (await pmiRow(0), app.isolateSelection())],
      ['PMI 하나 격리 뒤 고르기 풂', async () => (await pmiRow(0), app.isolateSelection(), app.selectKey(null))],
      ['PMI 둘 격리', async () => (await pmiRow(0), app.toggleInSelection([ids[1]!]), app.isolateSelection())],
      ['PMI 하나 흐리게', async () => (await pmiRow(2), app.isolateSelection('dim'))],
      ['부품과 PMI 격리', () => (app.selectKey('0/0'), app.toggleInSelection([ids[0]!]), app.isolateSelection())],
      ['부품과 PMI 흐리게', () => (app.selectKey('0/0'), app.toggleInSelection([ids[0]!]), app.isolateSelection('dim'))],
      ['PMI 격리 뒤 부품을 고름', async () => (await pmiRow(1), app.isolateSelection(), app.selectKey('0/1'))],
      ['부품 격리 뒤 PMI를 고름', async () => (app.selectKey('0/0'), app.isolateSelection(), await pmiRow(1))],
      // 537차: 3D에서 누른 PMI(전에는 보낸 쪽 격리 띠가 선 형상 이름 「폭 20」, 받는 쪽은 「PMI 폭 20」)
      ['3D에서 누른 PMI 격리', () => (app.onPick({ kind: 'line', id: ids[0]!, index: 0, point: [0, 0, 0] } as unknown as Pick3d), app.isolateSelection())],
      ['3D에서 누른 PMI 흐리게', () => (app.onPick({ kind: 'line', id: ids[2]!, index: 0, point: [0, 0, 0] } as unknown as Pick3d), app.isolateSelection('dim'))],
    ];
    /** 받는 쪽이 이미 다른 부품을 흐리게 보던 채(열린 문서에서 해시만 바뀜 — 앞서 고른 것을 남긴 받는 쪽은 518차 ⑪이 따로 봄) */
    const dirty = async (): Promise<void> => {
      app.selectKey('0/2');
      app.isolateSelection('dim');
      app.selectKey(null);
      await settle();
    };
    const got: string[] = [];
    const want: string[] = [];
    const links: Record<string, string> = {};
    for (const [way, make] of ways) {
      await open();
      await make();
      await settle();
      const sent = state();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      links[way] = decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, '');
      for (const before of [null, dirty]) {
        await open();
        await before?.();
        await app.applyViewLink(decodeViewLink(hash)!);
        await settle();
        got.push(`${way}${before ? '(다른 것을 흐리게 본 쪽)' : ''}: ${state()}`);
        want.push(`${way}${before ? '(다른 것을 흐리게 본 쪽)' : ''}: ${sent}`);
      }
    }
    expect(got).toEqual(want);
    // 링크 글: 고른 · 격리한 PMI는 PMI 탭 차례 번호(516차 pmi:와 같은 꼴), 격리가 고른 것과 같으면 iso:1 · dim:1
    expect(links).toEqual({
      'PMI 하나 격리': 'iso:1;psel:0',
      'PMI 하나 격리 뒤 고르기 풂': 'piso:0',
      'PMI 둘 격리': 'iso:1;psel:0-1',
      'PMI 하나 흐리게': 'dim:1;psel:2',
      '부품과 PMI 격리': 'sel:0/0;iso:1;psel:0',
      '부품과 PMI 흐리게': 'sel:0/0;dim:1;psel:0',
      'PMI 격리 뒤 부품을 고름': 'sel:0/1;piso:1',
      '부품 격리 뒤 PMI를 고름': 'iso:0/0;psel:1',
      '3D에서 누른 PMI 격리': 'iso:1;psel:0',
      '3D에서 누른 PMI 흐리게': 'dim:1;psel:2',
    });
    // 이 문서에 없는 PMI 번호: 하나도 없으면 「고른 것은 이 문서에 없습니다」, 일부면 「일부」(446차 · 445차 안내와 같은 규칙)
    await open();
    expect([await app.applyViewLink(decodeViewLink('#view=psel:7')!), await app.applyViewLink(decodeViewLink('#view=psel:0,7')!), await app.applyViewLink(decodeViewLink('#view=piso:5-9')!), await app.applyViewLink(decodeViewLink('#view=psel:2;iso:1')!)]).toEqual([
      'missing',
      'partial',
      'missing',
      true,
    ]);
    await reset();
  }, 120_000);

  it('⑪ 보기 링크: 고른 것이 없는 링크(그대로 · 숨김 · 격리 · PMI 격리 · PMI 끔)와 이 문서에 없는 고른 것은 받는 쪽이 앞서 고른 것(부품 · PMI · 여러 개 · 면)을 푼다', async () => {
    const selink = await import('../../src/app/selink');
    const open = async (): Promise<void> => {
      expect(await app.openSample()).toBe(true);
      await settle();
    };
    await open();
    const ids = app.doc!.pmi.presentations.map((p) => p.id);
    const name = (x: string): string => (ids.includes(x) ? `P${ids.indexOf(x)}` : x);
    /** [고른 것, 면 · 모서리, 3D 강조, 3D 보임(PMI · 부품), 격리, 흐리게] */
    const state = (): string => {
      const d = app.doc!;
      const hi = inner().hi as { ids?: readonly string[] | null; face?: unknown; edge?: unknown };
      return [
        `고름 ${selectionItemIds(d).map(name).join(',') || '-'}`,
        `면 ${d.face || d.edge ? '있음' : '-'}`,
        `강조 ${hi.ids?.length ?? 0}${hi.face || hi.edge ? '+면' : ''}`,
        ids.map((id) => (app.viewer!.isVisible(id) ? '●' : '○')).join(''),
        d.scene.meshes.map((m) => (app.viewer!.isVisible(m.id) ? '●' : '○')).join(''),
        `격리 ${d.vis.isolated ? [...d.vis.isolated].map(name).join(',') : '-'}`,
        `흐리게 ${d.dim ? [...d.dim].map(name).join(',') : '-'}`,
      ].join(' ');
    };
    const pmiRow = async (i: number): Promise<void> => {
      await tab('pmi');
      await press(root.querySelectorAll<HTMLButtonElement>('.pmi-grid .vgrid-row .link-btn')[i]!);
    };
    // 보낸 쪽: 모두 고른 것 없이 링크를 복사
    const ways: [string, () => Promise<unknown> | unknown][] = [
      ['그대로', () => {}],
      ['숨김', () => (app.selectKey('0/1'), app.hideSelection())],
      ['격리 뒤 고르기 풂', () => (app.selectKey('0/0'), app.isolateSelection(), app.selectKey(null))],
      ['흐리게 뒤 고르기 풂', () => (app.selectKey('0/2'), app.isolateSelection('dim'), app.selectKey(null))],
      ['PMI 격리 뒤 고르기 풂', async () => (await pmiRow(0), app.isolateSelection(), app.selectKey(null))],
      ['PMI 끔', () => app.setPmiVisible(ids[1]!, false)],
    ];
    // 받는 쪽: 열린 문서에서 무엇을 고른 채 해시만 바뀜
    const mesh = (): string => app.doc!.scene.meshes[0]!.id;
    const pickers: [string, () => Promise<unknown> | unknown][] = [
      ['부품을 고른 쪽', () => app.selectKey('0/1')],
      ['PMI를 고른 쪽', () => pmiRow(2)],
      ['여러 개를 고른 쪽', () => (app.selectKey('0/0'), app.toggleInSelection([ids[1]!]))],
      ['면을 고른 쪽', () => (app.toggleFaceMode(true), app.onPick({ kind: 'mesh', id: mesh(), index: 0, point: [0, 0, 0] } as unknown as Pick3d))],
    ];
    const got: string[] = [];
    const want: string[] = [];
    const links: Record<string, string> = {};
    for (const [way, make] of ways) {
      await open();
      await make();
      await settle();
      expect(selectionItemIds(app.doc!), way).toEqual([]);
      const sent = state();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      links[way] = decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, '');
      for (const [who, pick] of pickers) {
        await open();
        await pick();
        await settle();
        expect(selectionItemIds(app.doc!).length, `${way} · ${who}`).toBeGreaterThan(0);
        await app.applyViewLink(decodeViewLink(hash)!);
        await settle();
        got.push(`${way}(${who}): ${state()}`);
        want.push(`${way}(${who}): ${sent}`);
        app.toggleFaceMode(false);
      }
    }
    expect(links).toEqual({ 그대로: '', 숨김: 'hid:0/1', '격리 뒤 고르기 풂': 'iso:0/0', '흐리게 뒤 고르기 풂': 'dim:0/2', 'PMI 격리 뒤 고르기 풂': 'piso:0', 'PMI 끔': 'pmi:1' });
    // 이 문서에 없는 고른 것(다른 파일의 링크): 안내는 「이 문서에 없습니다」 · 「일부」(445 · 446차) — 받는 쪽은 앞서 고른 것이 아니라 링크의 고른 것 가운데 풀린 것만
    const missing: string[] = [];
    for (const h of ['#view=sel:9/9', '#view=psel:7', '#view=sel:9/9;psel:1']) {
      await open();
      app.selectKey('0/1');
      await settle();
      const r = await app.applyViewLink(decodeViewLink(h)!);
      await settle();
      missing.push(`${h} ${String(r)} 고름 ${selectionItemIds(app.doc!).map(name).join(',') || '-'}`);
    }
    expect([got, missing]).toEqual([want, ['#view=sel:9/9 missing 고름 -', '#view=psel:7 missing 고름 -', '#view=sel:9/9;psel:1 partial 고름 P1']]);
    await reset();
  }, 180_000);
  it('⑫ 523차 STL · OBJ 변환 쪽과 앱 「내보내기」(보이는 것): 같은 파일에서 같은 바이트 · 같은 저장 이름, STEP 여럿 든 ZIP은 같은 알림 글(고른 이름 · 나머지 이름 모두)', async () => {
    /** 정육면체 둘(둘째는 X로 20) — hide: 둘째를 파일이 숨긴 레이어에(layer) · 숨긴 형상으로(item) */
    const pair = (name: string, hide?: 'layer' | 'item'): Uint8Array => {
      const w = new StepText();
      const mm = w.context('mm');
      const a = cube(w, 10, [0, 0, 0], 'a').solid;
      const b = cube(w, 10, [20, 0, 0], 'b').solid;
      w.product(name, [a, b], mm);
      if (hide === 'layer') w.add('INVISIBILITY', `(#${w.add('PRESENTATION_LAYER_ASSIGNMENT', `'off','',(#${b})`)})`);
      if (hide === 'item') w.add('INVISIBILITY', `(#${w.color(b, [1, 0, 0])})`);
      return w.bytes(`${name}.stp`);
    };
    const one = (name: string, size: number): Uint8Array => {
      const w = new StepText();
      w.product(name, [cube(w, size).solid], w.context('inch'));
      return w.bytes(`${name}.stp`);
    };
    // ZIP 안 STEP 아홉(가장 큰 것은 이름이 가장 긴 것 — 나머지 여덟 이름이 모두 알림에)
    const many = Array.from({ length: 9 }, (_, i) => ({ name: `part-${'x'.repeat(i)}${i}.stp`, data: one(`p${'x'.repeat(i * 40)}`, 1 + i) }));
    const files: [string, Uint8Array][] = [
      ['layers.stp', pair('layers', 'layer')],
      ['hidden.step', pair('hidden', 'item')],
      ['Bracket#2.stp.gz', new Uint8Array(gzipSync(pair('bracket')))],
      ['My%20Part 50%25?.p21', pair('part')],
      ['parts.zip', makeZip(many)],
    ];
    const got: { name: string; blob: Blob }[] = [];
    const own = app as unknown as { deliver?: (b: Blob, name: string) => Promise<string> };
    own.deliver = async (blob, name) => (got.push({ name, blob }), 'saved');
    const read = (b: Blob): Promise<Uint8Array> =>
      new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
        r.onerror = () => no(r.error);
        r.readAsArrayBuffer(b);
      });
    const same: string[] = [];
    const diff: string[] = [];
    try {
      for (const [name, bytes] of files) {
        expect(await app.openFile(fileOf(name, bytes), false), name).toBe(true);
        await settle();
        for (const format of ['stl', 'obj'] as const) {
          got.length = 0;
          await app.exportMesh(format, 'visible');
          // 변환 쪽은 처음 고른 곡면 품질 「보통」 — 앱 표시 설정의 처음 값과 같다
          const conv = await stepToMeshFile(name, bytes.slice(), format, QUALITY_OPTIONS.normal);
          const mine = await read(got[0]!.blob);
          const tris = format === 'stl' ? new DataView(mine.buffer, mine.byteOffset).getUint32(80, true) : -1;
          if (Buffer.from(mine).equals(Buffer.from(conv.data))) same.push(`${name} ${format}${format === 'stl' ? ` ${tris}` : ''}`);
          else diff.push(`${name} ${format}: 바이트 앱 ${mine.length} · 변환 ${conv.data.byteLength}`);
          if (got[0]!.name !== outputName(name, format)) diff.push(`${name} ${format}: 이름 앱 ${got[0]!.name} · 변환 ${outputName(name, format)}`);
          // 앱이 정보 탭 경고에 든 압축 풀기 알림(ZIP 안 STEP 여럿) = 변환 결과의 알림(결과 줄에 보인다 — tests/convert/page.test.ts 523차)
          const zipNotes = (app.doc!.scene.warnings ?? []).filter((x) => x.startsWith('ZIP 안 STEP 파일'));
          if (JSON.stringify(conv.source?.notes ?? []) !== JSON.stringify(zipNotes)) diff.push(`${name} ${format}: 알림 앱 ${JSON.stringify(zipNotes)} · 변환 ${JSON.stringify(conv.source?.notes)}`);
        }
      }
    } finally {
      delete own.deliver;
    }
    // 숨긴 레이어 · 숨긴 형상은 둘 다 빼고(삼각형 12), 나머지는 둘 다(24 — ZIP은 가장 큰 정육면체 하나)
    expect([diff, same]).toEqual([[], files.flatMap(([n]) => [`${n} stl ${/^(layers|hidden|parts)/.test(n) ? 12 : 24}`, `${n} obj`])]);
    // 알림 글에는 고른 이름과 나머지 여덟 이름이 모두(자르지 않음)
    const note = app.doc!.scene.warnings!.find((x) => x.startsWith('ZIP 안 STEP 파일'))!;
    expect(many.every((f) => note.includes(f.name))).toBe(true);
  }, 60_000);
  it('⑬ 524차 해석기 경고: 앱 열기 정보 탭 경고와 변환 쪽 결과 줄 밑 알림(MeshMaker notes)이 같은 파일에서 같은 줄 — 끊긴 파일 · 조립 자리 상한 · 문법 오류 · 삼각화하지 못한 면 · ZIP', async () => {
    const enc = (x: string): Uint8Array => new TextEncoder().encode(x);
    /** 정육면체 둘(둘째는 X로 20) — 글 */
    const two = (): string => {
      const w = new StepText();
      const mm = w.context('mm');
      w.product('pair', [cube(w, 10, [0, 0, 0], 'a').solid, cube(w, 10, [20, 0, 0], 'b').solid], mm);
      return w.toString('pair.stp');
    };
    const full = two();
    const endless = full.replace(/ENDSEC;\nEND-ISO-10303-21;\n$/, '');
    // 면 둘을 읽지 못하는 입체(없는 경계 고리 · 지원하지 않는 곡면) — 삼각화하지 못한 면의 까닭 목록
    const broken = (() => {
      const w = new StepText();
      const c = cube(w, 10, [0, 0, 0], 'a');
      const f1 = w.face([w.bound(99999)], w.plane([0, 0, 0]));
      const f2 = w.face([w.bound(c.faces[0]!)], w.add('OFFSET_SURFACE', `'',#${w.plane([0, 0, 0])},1.,.F.`));
      w.product('bad', [w.solid([...c.faces, f1, f2])], w.context('mm'));
      return w.bytes('bad.stp');
    })();
    // 조립 자리 상한: 형상 없는 하위 조립을 층마다 8벌씩 6층(약 30만 자리 — capped430 꼴) + 앞에 부품 하나
    const capped = (() => {
      const w = new StepText();
      const ctx = w.context();
      const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
      w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), w.ax2([-3, 0, 0]), 'b');
      let sub = w.product('e', [], ctx, 'SHAPE_REPRESENTATION');
      for (let d = 0; d < 6; d++) {
        const p = w.product(`p${d}`, [], ctx, 'SHAPE_REPRESENTATION');
        for (let j = 0; j < 8; j++) w.place(p, sub, w.ax2([0, 0, 0]), `u${d}_${j}`);
        sub = p;
      }
      w.place(root, sub, w.ax2([0, 0, 0]), 'big');
      return w.bytes('asm.stp');
    })();
    const files: [string, Uint8Array][] = [
      ['clean.stp', enc(full)],
      ['mid.stp', enc(full.slice(0, Math.floor(full.length * 0.8)))],
      ['cut.stp.gz', new Uint8Array(gzipSync(enc(endless)))],
      ['syntax.stp', enc(full.replace('ENDSEC;\nEND-ISO-10303-21;', '#99999 FOO(1);\nENDSEC;\nEND-ISO-10303-21;'))],
      ['bad.stp', broken],
      ['asm.stp', capped],
      ['cut.zip', makeZip([{ name: 'a.stp', data: enc(endless) }, { name: 'b.stp', data: enc(full.slice(0, 900)) }])],
    ];
    const maker = new MeshMaker();
    const counts: string[] = [];
    const diff: string[] = [];
    try {
      for (const [name, bytes] of files) {
        expect(await app.openFile(fileOf(name, bytes), false), name).toBe(true);
        await settle();
        // 앱: 정보 탭 경고 줄(infoview.ts — 장면 경고 모두, 압축 풀기 알림이 맨 앞)
        const shown = app.doc!.scene.warnings ?? [];
        // 변환 쪽: 변환기(MeshMaker — 해석 워커 'mesh')가 결과 줄 몫으로 넘기는 알림
        const out = await maker.make(fileOf(name, bytes), bytes.slice().buffer, { format: 'stl', quality: 'normal' }, () => {});
        counts.push(`${name} 삼각형 ${out.triangles} 경고 ${shown.length}`);
        if (JSON.stringify(out.notes ?? []) !== JSON.stringify(shown)) diff.push(`${name}: 앱 ${JSON.stringify(shown)} · 변환 ${JSON.stringify(out.notes ?? [])}`);
      }
    } finally {
      maker.release();
    }
    expect(diff).toEqual([]);
    // 끊긴 파일(앞 80 %)은 정육면체 하나만(삼각형 12) — 결과 줄 밑 경고가 그것을 알린다
    expect(counts).toEqual(['clean.stp 삼각형 24 경고 0', 'mid.stp 삼각형 12 경고 1', 'cut.stp.gz 삼각형 24 경고 1', 'syntax.stp 삼각형 24 경고 1', 'bad.stp 삼각형 12 경고 2', 'asm.stp 삼각형 12 경고 1', 'cut.zip 삼각형 24 경고 2']);
  }, 60_000);
  it('⑭ 524차 측정 기록 CSV를 다시 읽으면 고른 면 줄이 측정 띠와 같다: 값 · 단위 칸은 띠의 주요 치수(Ø · R과 작은 반지름 · 반각), 넓이 · 둘레는 머리 칸 단위로(mm · in), 529차 종류 칸 이름은 띠의 면 이름', async () => {
    const w = new StepText();
    // 원뿔 반각 30°(밑면 반지름 4, 높이 4√3), 정육면체는 옆에(X 40)
    w.product('faces', [cylinder(w, 6, 10), cone(w, 4, 4 * Math.sqrt(3)), sphere(w, 5), torus(w, 20, 3), cube(w, 10, [40, 0, 0], 'box').solid], w.context('mm'));
    const bytes = w.bytes('faces.stp');
    const kinds = ['cylinder', 'cone', 'sphere', 'torus', 'plane'];
    const got: string[] = [];
    const own = app as unknown as { deliver?: (b: Blob, name: string) => Promise<string>; fmt: { num(v: number): string } };
    const csvs: string[] = [];
    // jsdom Blob에는 text()가 없다 — FileReader로(⑫ read와 같은 꼴)
    own.deliver = (blob) =>
      new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => (csvs.push(r.result as string), ok('saved'));
        r.onerror = () => no(r.error);
        r.readAsText(blob);
      });
    try {
      for (const unit of ['mm', 'in'] as const) {
        expect(await app.openFile(fileOf('faces.stp', bytes), false)).toBe(true);
        await settle();
        app.setDisplay({ unit });
        await settle();
        app.toggleFaceMode(true);
        // 종류마다 그 면의 삼각형 하나(앱이 누른 삼각형에서 면을 찾는 findFace로 — 누르기는 아래에서 종류마다 한 번)
        const at = new Map<string, [string, number]>();
        for (const m of app.doc!.scene.meshes)
          for (let t = 0; t < (m.indices?.length ?? 0) / 3; ) {
            const fp = app.findFace(app.doc!, { kind: 'mesh', id: m.id, index: t, point: [0, 0, 0] } as unknown as Pick3d);
            if (fp && !at.has(fp.kind)) at.set(fp.kind, [m.id, t]);
            // 면의 삼각형은 이어진 범위(triStart부터 triangles개) — 다음 면으로 건너뛴다
            t = Math.max(t + 1, fp ? fp.triStart + fp.triangles : 0);
          }
        expect([...at.keys()].sort()).toEqual([...kinds].sort());
        const band: string[] = [];
        // 529차: 띠 머리의 종류 이름(measure.ts faceSummary kind — 「원기둥 면」)
        const names: string[] = [];
        for (const k of kinds) {
          const [id, t] = at.get(k)!;
          app.onPick({ kind: 'mesh', id, index: t, point: [0, 0, 0] } as unknown as Pick3d);
          await settle();
          band.push(root.querySelector('.mb-text')!.textContent!);
          names.push(root.querySelector('.mb-text .mb-value > span')!.textContent!);
        }
        csvs.length = 0;
        await app.copyMeasureCsv();
        const rows = readCsv(csvs[0]!.replace(/^\ufeff/, ''));
        const head = rows[0]!;
        if (rows.length !== kinds.length + 1 || rows.some((r) => r.length !== head.length)) got.push(`${unit}: 줄 ${rows.length} · 칸 ${rows.map((r) => r.length).join(',')}`);
        const unitOf = (i: number): string => /\(([^)]*)\)$/.exec(head[i]!)?.[1] ?? '';
        // 띠에 보이는 치수(주요 치수 Ø · R, 반각, 작은 반지름, 넓이, 둘레 — 없으면 「-」)와 CSV 줄을 같은 꼴로 옮긴 것
        // 558차: 원뿔의 양 끝 지름(「Ø0 – Ø16 mm」)은 주요 치수가 아니다
        const facts = (s: string): string[] =>
          [/(?<!지름 |– )(Ø|R)[\d.,]+ (mm|in)/, /반각 [\d.,]+°/, /작은 반지름 [\d.,]+ (mm|in)/, /넓이 (≈ )?[\d.,]+ (mm|in)²/, /둘레 (≈ )?[\d.,]+ (mm|in)/].map((re) => re.exec(s)?.[0] ?? '-');
        const n = (cell: string): string => `${cell.startsWith('≈') ? '≈ ' : ''}${own.fmt.num(Number(cell.replace('≈', '')))}`;
        rows.slice(1).forEach((r, i) => {
          const shown = facts(band[i]!);
          const [value, u] = [r[2]!, r[3]!];
          const mark = /^(.*) \((Ø|R)\)$/.exec(u);
          const minor = / r(\S+)$/.exec(r[1]!)?.[1];
          const csv = [
            mark && value ? `${mark[2]}${n(value)} ${mark[1]}` : '-',
            u === '°' ? `반각 ${n(value)}°` : '-',
            minor ? `작은 반지름 ${n(minor)} ${unit}` : '-',
            `넓이 ${n(r[9]!)} ${unitOf(9)}`,
            // 띠는 주요 치수가 없는 면(평면 · 곡면)만 둘레를 보인다 — CSV 둘레 칸은 늘
            shown[4] === '-' ? '-' : `둘레 ${n(r[10]!)} ${unitOf(10)}`,
          ];
          if (JSON.stringify(csv) !== JSON.stringify(shown)) got.push(`${unit} ${kinds[i]}: 띠 ${shown.join(' | ')} · CSV ${csv.join(' | ')}`);
          // 529차: 종류 칸은 「띠 이름 #STEP 번호…」(전에는 「면 cylinder #12」 — 해석기 낱말)
          const name = r[1]!.replace(/ #\d+( .*)?$/, '');
          if (name !== names[i]) got.push(`${unit} ${kinds[i]}: 띠 이름 ${names[i]} · CSV 종류 ${r[1]}`);
        });
        app.toggleFaceMode(false);
      }
    } finally {
      delete own.deliver;
    }
    expect(got).toEqual([]);
  }, 60_000);

  it('⑮ 525차 측정 기록 CSV를 다시 읽으면 모서리 줄이 측정 띠와 같다: 반지름 · 짧은 반지름(타원) · 호 각(원호) · 길이(한 바퀴 원 · 원호 · 타원 · 직선 · B-스플라인 × mm · in), 529차 종류 칸 이름은 띠의 모서리 이름', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    // 원호 판: 중심 (0, -30, 0), 반지름 5, 0° → 100° 원호와 중심을 잇는 직선 둘
    const C: [number, number, number] = [0, -30, 0];
    const A0: [number, number, number] = [C[0] + 5, C[1], 0];
    const A1: [number, number, number] = [C[0] + 5 * Math.cos((100 * Math.PI) / 180), C[1] + 5 * Math.sin((100 * Math.PI) / 180), 0];
    const [v0, v1, vc] = [w.vertex(A0), w.vertex(A1), w.vertex(C)];
    const arc = w.edge(v0, v1, w.circle(C, 5));
    const arcFace = w.face([w.bound(w.loop([w.oe(arc, true), w.oe(w.edge(v1, vc, w.line(A1, C)), true), w.oe(w.edge(vc, v0, w.line(C, A0)), true)]))], w.plane(C));
    const shell = w.add('FACE_BASED_SURFACE_MODEL', `'',(#${w.add('CONNECTED_FACE_SET', `'',(#${arcFace})`)})`);
    const top = w.product('edges', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(top, w.product('cylinder', [cylinder(w, 6, 10)], mm), w.ax2([0, 0, 0]), 'c-1');
    w.place(top, w.product('ellipse-plate', [ellipsePlate(w)], mm, 'SHAPE_REPRESENTATION'), w.ax2([0, 0, 0]), 'e-1');
    w.place(top, w.product('bspline-plate', [bsplinePlate(w)], mm, 'SHAPE_REPRESENTATION'), w.ax2([0, 0, 0]), 'b-1');
    w.place(top, w.product('arc-plate', [shell], mm, 'SHAPE_REPRESENTATION'), w.ax2([0, 0, 0]), 'a-1');
    const bytes = w.bytes('edges.stp');
    const kinds = ['full', 'arc', 'ellipse', 'line', 'bspline'];
    const got: string[] = [];
    const own = app as unknown as { deliver?: (b: Blob, name: string) => Promise<string>; fmt: { num(v: number): string } };
    const csvs: string[] = [];
    own.deliver = (blob) =>
      new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => (csvs.push(r.result as string), ok('saved'));
        r.onerror = () => no(r.error);
        r.readAsText(blob);
      });
    try {
      for (const unit of ['mm', 'in'] as const) {
        expect(await app.openFile(fileOf('edges.stp', bytes), false)).toBe(true);
        await settle();
        app.setDisplay({ unit });
        await settle();
        app.toggleFaceMode(true);
        // 갈래마다 그 모서리의 첫 선분(앱이 누른 선분에서 모서리를 찾는 길 — 누르기는 아래에서 갈래마다 한 번)
        const d = app.doc!;
        const at = new Map<string, [string, number]>();
        for (const m of d.scene.meshes) {
          const ti = d.edges?.tableOf.get(m.id);
          const t = ti === undefined ? undefined : d.edges!.tables[ti];
          for (let e = 0; t && e + 1 < t.segStart.length; e++) {
            if (t.segStart[e + 1]! <= t.segStart[e]!) continue;
            app.onPick({ kind: 'edge', id: m.id, index: t.segStart[e]!, point: [0, 0, 0] } as unknown as Pick3d);
            const ep = app.doc!.edge;
            const k = ep && (ep.kind === 'circle' ? ((ep.sweepDeg ?? 0) >= 359.9 ? 'full' : 'arc') : ep.kind);
            if (k && !at.has(k)) at.set(k, [m.id, t.segStart[e]!]);
          }
        }
        expect([...at.keys()].sort()).toEqual([...kinds].sort());
        d.measureLog.length = 0;
        const band: [string, string][] = [];
        // 529차: 띠 머리의 모서리 이름(measure.ts edgeTitle — 「원 모서리」 · 「원호 모서리」)
        const names: string[] = [];
        for (const k of kinds) {
          const [id, seg] = at.get(k)!;
          app.onPick({ kind: 'edge', id, index: seg, point: [0, 0, 0] } as unknown as Pick3d);
          await settle();
          band.push([root.querySelector('.mb-text .mb-value')!.textContent!, root.querySelector('.mb-text .mb-sub')?.textContent ?? '']);
          names.push(root.querySelector('.mb-text .mb-value > span')!.textContent!);
        }
        csvs.length = 0;
        await app.copyMeasureCsv();
        const rows = readCsv(csvs[0]!.replace(/^\ufeff/, ''));
        if (rows.length !== kinds.length + 1) got.push(`${unit}: 줄 ${rows.length}`);
        const n = (cell: string): string => own.fmt.num(Number(cell));
        // 띠에 보이는 것(반지름 · 짧은 반지름 · 호 각 · 길이 — 없으면 「-」): 반지름은 원의 「반지름」 · 원호의 「R」 · 타원의 「긴 반지름」, 길이는 둘레 · 호 길이 · 길이(직선 · 곡선은 주요 치수)
        const shown = ([value, sub]: [string, string]): string[] => [
          /(?:^|· )(?:긴 )?반지름 ([\d.,]+ \S+)/.exec(sub)?.[1] ?? / R([\d.,]+ \S+)$/.exec(value)?.[1] ?? '-',
          /짧은 반지름 ([\d.,]+ \S+)/.exec(sub)?.[1] ?? '-',
          /호 각 ([\d.,]+°)/.exec(sub)?.[1] ?? '-',
          /(?:둘레|호 길이|길이) ([\d.,]+ \S+)/.exec(sub)?.[1] ?? (/[ØR]/.test(value) ? '-' : (/([\d.,]+ \S+)$/.exec(value)?.[1] ?? '-')),
        ];
        rows.slice(1).forEach((r, i) => {
          const [kind, value, u] = [r[1]!, r[2]!, r[3]!];
          const csv = [/ R(\S+)/.exec(kind), / r(\S+)/.exec(kind), / (\S+)°/.exec(kind)].map((m, j) => (m ? (j === 2 ? `${n(m[1]!)}°` : `${n(m[1]!)} ${u}`) : '-'));
          csv.push(`${n(value)} ${u}`);
          const b = shown(band[i]!);
          if (JSON.stringify(csv) !== JSON.stringify(b)) got.push(`${unit} ${kinds[i]}: 띠 ${b.join(' | ')} · CSV ${csv.join(' | ')}`);
          const name = kind.replace(/ #\d+( .*)?$/, '');
          if (name !== names[i]) got.push(`${unit} ${kinds[i]}: 띠 이름 ${names[i]} · CSV 종류 ${kind}`);
        });
        app.toggleFaceMode(false);
      }
    } finally {
      delete own.deliver;
    }
    expect(got).toEqual([]);
  }, 60_000);

  it('⑰ 532차 큰 값(1 m² 넘는 면 넓이 · 1,000 mm 넘는 길이 · 2×10⁹ mm² 면)은 측정 띠 · 상태 막대 · 질량 속성 패널과 측정 기록 CSV(다시 읽어 화면 수 꼴로)가 같은 자리 수(소수 3 · 6자리)', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    // 한 변 1234.567891 mm(면 넓이 1,524,157.… mm² — 정수 일곱 자리)와 45678.912345 mm(면 넓이 2,086,…,… mm² — 정수 열 자리) 정육면체
    const S = [1234.567891, 45678.912345];
    const top = w.product('big', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(top, w.product('a', [cube(w, S[0]!).solid], mm), w.ax2([0, 0, 0]), 'a-1');
    w.place(top, w.product('b', [cube(w, S[1]!, [5000, 0, 0]).solid], mm), w.ax2([0, 0, 0]), 'b-1');
    const bytes = w.bytes('big.stp');
    const own = app as unknown as { deliver?: (b: Blob, name: string) => Promise<string>; fmt: { num(v: number): string }; onMeasure(m: unknown): void; display: DisplaySettings };
    // 앞 시험의 표시 설정 · 패널을 끝에 되돌린다
    const was = { display: { ...own.display }, panel: app.snapshot().panelOpen };
    const csvs: string[] = [];
    own.deliver = (blob) =>
      new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => (csvs.push(r.result as string), ok('saved'));
        r.onerror = () => no(r.error);
        r.readAsText(blob);
      });
    const got: string[] = [];
    const text = (sel: string): string => root.querySelector(sel)?.textContent ?? '';
    try {
      for (const decimals of [3, 6]) {
        expect(await app.openFile(fileOf('big.stp', bytes), false)).toBe(true);
        await settle();
        app.setDisplay({ unit: 'mm', decimals });
        await settle();
        const d = app.doc!;
        d.measureLog.length = 0;
        const n = (cell: string): string => own.fmt.num(Number(cell.replace('≈', '')));
        // 고른 면(평면 — 띠의 넓이 · 둘레)과 모서리(직선 — 띠 · 상태 막대의 길이): 정육면체마다 하나
        const shown: { band: string; status: string }[] = [];
        app.toggleFaceMode(true);
        for (const [k, kind] of [0, 1].flatMap((i) => [[i, 'mesh'] as const, [i, 'edge'] as const])) {
          const m = d.scene.meshes.find((x) => d.products[0]!.children[k]!.meshIds.includes(x.id))!;
          const index = kind === 'mesh' ? 0 : d.edges!.tables[d.edges!.tableOf.get(m.id)!]!.segStart[0]!;
          app.onPick({ kind, id: m.id, index, point: [0, 0, 0] } as unknown as Pick3d);
          await settle();
          shown.push({ band: text('.mb-text'), status: text('.status-sel') });
        }
        app.toggleFaceMode(false);
        // 두 점 거리(코어 측정 결과 — liveregion288 꼴): 1,000 mm 넘는 거리 · dx · dy · dz
        app.toggleMeasure(true);
        await settle();
        own.onMeasure({ a: [0, 0, 0], b: [98765.4321987, 54321.98765432, -12345.678901234], distance: Math.hypot(98765.4321987, 54321.98765432, 12345.678901234), dx: 98765.4321987, dy: 54321.98765432, dz: -12345.678901234, snapA: 'vertex', snapB: 'vertex' });
        await settle();
        const dist = { value: text('.mb-text .mb-value'), axes: text('.mb-text .mb-sub') };
        app.toggleMeasure(false);
        await settle();
        csvs.length = 0;
        await app.copyMeasureCsv();
        const rows = readCsv(csvs[0]!.replace(/^\ufeff/, '')).slice(1);
        expect(rows).toHaveLength(5);
        rows.slice(0, 4).forEach((r, i) => {
          const { band, status } = shown[i]!;
          // 면 줄: 넓이 · 둘레 칸, 모서리 줄: 값 칸(길이)
          const want = i % 2 === 0 ? [`넓이 ${n(r[9]!)} mm²`, `둘레 ${n(r[10]!)} mm`] : [` ${n(r[2]!)} mm`];
          for (const x of want) if (!band.includes(x)) got.push(`${decimals}자리 ${r[1]}: 띠 「${band}」에 CSV 「${x.trim()}」 없음`);
          if (i % 2 === 1 && !status.includes(want[0]!)) got.push(`${decimals}자리 ${r[1]}: 상태 막대 「${status}」에 CSV 「${want[0]!.trim()}」 없음`);
        });
        const r = rows[4]!;
        const csv = { value: `${n(r[2]!)} mm`, axes: `dx ${n(r[4]!)} · dy ${n(r[5]!)} · dz ${n(r[6]!)}` };
        if (JSON.stringify(csv) !== JSON.stringify(dist)) got.push(`${decimals}자리 거리: 띠 ${dist.value} | ${dist.axes} · CSV ${csv.value} | ${csv.axes}`);
        // 질량 속성 패널의 외형 크기와 고른 부품 카드(패널을 닫은 띠)의 외형 크기 — 같은 값
        app.selectKey('0/1');
        app.togglePanel(true);
        inner().panel.setTab('props');
        await settle();
        const row = [...root.querySelectorAll('.prop-row')].find((x) => x.querySelector('dt')?.textContent === '외형 크기');
        const panel = row?.querySelector('dd')?.textContent ?? '';
        app.togglePanel(false);
        await settle();
        const card = [...root.querySelectorAll('.mb-text .mb-sub')].map((x) => x.textContent ?? '').find((x) => x.startsWith('외형 크기')) ?? '';
        if (!panel || card.replace('외형 크기 ', '') !== panel) got.push(`${decimals}자리 외형 크기: 패널 「${panel}」 · 카드 「${card}」`);
        app.selectKey(null);
      }
    } finally {
      delete own.deliver;
      app.setDisplay(was.display);
      app.togglePanel(was.panel);
    }
    expect(got).toEqual([]);
  }, 60_000);

  it('⑱ 537차 표현 PMI의 이름표: 3D에서 누른 것 · PMI 탭에서 누른 것 · 받은 보기 링크가 같은 「PMI 이름」(격리 띠 · 고른 것 카드), 이름 없는 PMI는 「PMI 종류」', async () => {
    const { sampleStepText } = await import('../../src/app/sample');
    const selink = await import('../../src/app/selink');
    // 예제와 글 주석 이름을 비운 예제(이름 없는 PMI — 해석기는 선 형상 이름을 「PMI」로 둔다)
    const files = [sampleStepText(), sampleStepText().replace(/ANNOTATION_TEXT_OCCURRENCE\('[^']*'/, "ANNOTATION_TEXT_OCCURRENCE(''")];
    const was = app.snapshot().panelOpen;
    /** 고른 것 카드 제목(패널을 닫으면 띠에 — 147차 넓은 화면은 띠 글 칸이 숨지만 글은 같다) · 이것만 보기 격리 띠 이름 · 그 보기 링크 */
    const labels = async (pick: () => Promise<unknown> | unknown): Promise<string[]> => {
      app.togglePanel(true);
      app.selectKey(null);
      await settle();
      await pick();
      await settle();
      app.togglePanel(false);
      await settle();
      const card = root.querySelector('.measure-bar .mb-name')?.textContent ?? '';
      app.togglePanel(true);
      expect(app.isolateSelection()).toBe(true);
      await settle();
      const iso = root.querySelector('.iso-text')?.textContent ?? '';
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      app.unisolate();
      app.selectKey(null);
      await settle();
      return [card, iso, decodeURIComponent(hash).replace(/^#view=cam:[^;]*;?/, '')];
    };
    const rows: string[] = [];
    for (const [f, text] of files.entries()) {
      expect(await app.openFile(fileOf(f ? 'noname.stp' : 'sample.stp', new TextEncoder().encode(text)), false)).toBe(true);
      await settle();
      const pres = app.doc!.pmi.presentations;
      expect(pres.map((p) => !!p.name)).toEqual(f ? [true, true, false] : [true, true, true]);
      for (const [i, p] of pres.entries()) {
        const three = await labels(() => app.onPick({ kind: 'line', id: p.id, index: 0, point: [0, 0, 0] } as unknown as Pick3d));
        const tabbed = await labels(async () => (await tab('pmi'), await press(root.querySelectorAll<HTMLButtonElement>('.pmi-grid .vgrid-row .link-btn')[i]!)));
        // 받는 쪽: 3D 길의 링크를 열린 문서에 건다
        await app.applyViewLink(decodeViewLink(`#view=${three[2]}`)!);
        await settle();
        const got = root.querySelector('.iso-text')?.textContent ?? '';
        app.unisolate();
        app.selectKey(null);
        await settle();
        rows.push(`${f ? '이름 없는 파일' : '예제'} PMI ${i}: 3D ${three.join(' | ')} / 탭 ${tabbed.join(' | ')} / 받은 링크 ${got}`);
      }
    }
    app.togglePanel(was);
    await settle();
    const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
    const same = (label: string, link: string): string => `${label} | ${label} | ${link}`;
    expect(rows).toEqual([
      `예제 PMI 0: 3D ${same(`PMI ${I('폭 20')}`, 'iso:1;psel:0')} / 탭 ${same(`PMI ${I('폭 20')}`, 'iso:1;psel:0')} / 받은 링크 PMI ${I('폭 20')}`,
      `예제 PMI 1: 3D ${same(`PMI ${I('구멍 지름 4')}`, 'iso:1;psel:1')} / 탭 ${same(`PMI ${I('구멍 지름 4')}`, 'iso:1;psel:1')} / 받은 링크 PMI ${I('구멍 지름 4')}`,
      `예제 PMI 2: 3D ${same(`PMI ${I('메모')}`, 'iso:1;psel:2')} / 탭 ${same(`PMI ${I('메모')}`, 'iso:1;psel:2')} / 받은 링크 PMI ${I('메모')}`,
      `이름 없는 파일 PMI 0: 3D ${same(`PMI ${I('폭 20')}`, 'iso:1;psel:0')} / 탭 ${same(`PMI ${I('폭 20')}`, 'iso:1;psel:0')} / 받은 링크 PMI ${I('폭 20')}`,
      `이름 없는 파일 PMI 1: 3D ${same(`PMI ${I('구멍 지름 4')}`, 'iso:1;psel:1')} / 탭 ${same(`PMI ${I('구멍 지름 4')}`, 'iso:1;psel:1')} / 받은 링크 PMI ${I('구멍 지름 4')}`,
      `이름 없는 파일 PMI 2: 3D ${same('PMI 글 주석', 'iso:1;psel:2')} / 탭 ${same('PMI 글 주석', 'iso:1;psel:2')} / 받은 링크 PMI 글 주석`,
    ]);
    await reset();
  }, 60_000);

  it('⑲ 538차 표현 PMI를 고른 상태 막대: 3D에서 누른 것 · PMI 탭에서 누른 것 · 받은 보기 링크(psel)가 같은 글 「고른 것: PMI 이름」(이름 없는 PMI는 「PMI 종류」), 막대 말풍선도 같음', async () => {
    const { sampleStepText } = await import('../../src/app/sample');
    // ⑱과 같은 두 파일(예제 · 글 주석 이름을 비운 예제)
    const files = [sampleStepText(), sampleStepText().replace(/ANNOTATION_TEXT_OCCURRENCE\('[^']*'/, "ANNOTATION_TEXT_OCCURRENCE(''")];
    /** 상태 막대 고른 것 칸(말풍선이 글과 다르면 함께 적는다) */
    const bar = (): string => {
      const s = root.querySelector<HTMLElement>('.status-sel')!;
      return s.title === s.textContent ? s.textContent! : `${s.textContent} (말풍선 ${s.title})`;
    };
    const after = async (pick: () => Promise<unknown> | unknown): Promise<string> => {
      app.selectKey(null);
      await settle();
      await pick();
      await settle();
      return bar();
    };
    const rows: string[] = [];
    for (const [f, text] of files.entries()) {
      expect(await app.openFile(fileOf(f ? 'noname.stp' : 'sample.stp', new TextEncoder().encode(text)), false)).toBe(true);
      await settle();
      for (const [i, p] of app.doc!.pmi.presentations.entries()) {
        const three = await after(() => app.onPick({ kind: 'line', id: p.id, index: 0, point: [0, 0, 0] } as unknown as Pick3d));
        const tabbed = await after(async () => (await tab('pmi'), await press(root.querySelectorAll<HTMLButtonElement>('.pmi-grid .vgrid-row .link-btn')[i]!)));
        const linked = await after(() => app.applyViewLink(decodeViewLink(`#view=psel:${i}`)!));
        rows.push(`${f ? '이름 없는 파일' : '예제'} PMI ${i}: ${[three, tabbed, linked].join(' | ')}`);
      }
    }
    const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
    const all = (s: string): string => [s, s, s].join(' | ');
    // 고치기 전: 3D 길만 「고른 PMI: 폭 20」(이름은 FSI · PDI로 갇힘) · 이름 없는 PMI는 「고른 PMI: 글 주석」(210 · 237차 틀) — 여섯 줄 모두 달랐다
    expect(rows).toEqual([
      `예제 PMI 0: ${all(`고른 것: PMI ${I('폭 20')}`)}`,
      `예제 PMI 1: ${all(`고른 것: PMI ${I('구멍 지름 4')}`)}`,
      `예제 PMI 2: ${all(`고른 것: PMI ${I('메모')}`)}`,
      `이름 없는 파일 PMI 0: ${all(`고른 것: PMI ${I('폭 20')}`)}`,
      `이름 없는 파일 PMI 1: ${all(`고른 것: PMI ${I('구멍 지름 4')}`)}`,
      `이름 없는 파일 PMI 2: ${all('고른 것: PMI 글 주석')}`,
    ]);
    await reset();
  }, 60_000);

  it('⑳ 538차 셈만: 간섭 쌍의 한쪽 · 둘 다를 검사 뒤 숨기고 쌍을 누르면 여러 개 고르기와 같은 규칙 — 고르기는 숨김을 그대로, 이것만 보기는 하나도 보이지 않을 때만 보인다(512차)', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const v = app.viewer!;
    const [B1, B2] = ['step-2', 'step-3'];
    const pair = { a: B1, b: B2, count: 1, trisA: [0], trisB: [0] } as unknown as Parameters<StepApp['showInterference']>[0];
    const shown = (): string => [B1, B2].map((id) => (v.isVisible(id) ? '●' : '○')).join('');
    /** 숨긴 것(모델 트리 마디 — B1 0/1 · B2 0/2) → 고르는 길 */
    const hides: Record<string, string[]> = { '한쪽(B2)': ['0/2'], '둘 다': ['0/1', '0/2'] };
    const ways: Record<string, () => void> = { '간섭 쌍': () => app.showInterference(pair), '여러 개 고르기': () => app.toggleInSelection([B1, B2]) };
    const rows: string[] = [];
    for (const [why, keys] of Object.entries(hides))
      for (const [way, pick] of Object.entries(ways)) {
        await reset();
        for (const k of keys) {
          app.selectKey(k);
          expect(app.hideSelection()).toBe(true);
        }
        app.selectKey(null);
        await settle();
        const before = shown();
        pick();
        await settle();
        const picked = shown();
        expect(app.isolateSelection()).toBe(true);
        await settle();
        rows.push(`${why} ${way}: ${before} → 고름 ${picked} → 이것만 보기 ${shown()}`);
        app.unisolate();
      }
    // 두 길이 같은 줄(어긋남 0): 한쪽만 숨겼으면 숨긴 쪽은 그대로(조립 안에 일부러 숨긴 것을 되살리지 않음), 둘 다면 이것만 보기가 둘을 보인다
    expect(rows).toEqual([
      '한쪽(B2) 간섭 쌍: ●○ → 고름 ●○ → 이것만 보기 ●○',
      '한쪽(B2) 여러 개 고르기: ●○ → 고름 ●○ → 이것만 보기 ●○',
      '둘 다 간섭 쌍: ○○ → 고름 ○○ → 이것만 보기 ●●',
      '둘 다 여러 개 고르기: ○○ → 고름 ○○ → 이것만 보기 ●●',
    ]);
    await reset();
  }, 60_000);

  it('㉑ 539차 패널 아래 띠 머리: 같은 것을 고른 길(3D · 면 고르기 · 모델 트리 · PMI 탭 · 받은 보기 링크)이 같은 첫 줄 — 머리는 고른 길이 아니라 종류(제품 · 바디 · PMI), 누른 자리 줄만 3D 길에 더', async () => {
    const { sampleStepText } = await import('../../src/app/sample');
    const selink = await import('../../src/app/selink');
    /** 아래 띠 첫 줄(고른 것) · 그 밑의 줄 수(누른 자리 · 면) */
    const foot = (): [string, number] => {
      const el = root.querySelector<HTMLElement>('.panel-foot')!;
      return [bare(el.querySelector('.foot-sel > span')?.textContent ?? '(없음)'), el.children.length - 1];
    };
    const hit = (id: string, kind = 'mesh'): Pick3d => ({ kind, id, index: 0, point: [0, 0, 0], normal: [0, 0, 1] }) as unknown as Pick3d;
    const unit = (u: 'part' | 'body' | 'face', id: string, kind?: string): void => (app.setPickUnit(u), app.onPick(hit(id, kind)));
    const rows: string[] = [];
    /**
     * 길마다 첫 줄과 밑 줄 수를 적고, 마지막 길로 고른 것을 담은 링크를 받은 쪽도 적는다. 길 사이에는 조립을 골라 둔다 — 띠가 보이는 채면 줄이 그 자리에서 바뀌어
     * (처음 나타날 때만 한 번 그린 뒤 — 289차) 길마다 기다리지 않는다
     */
    const target = async (name: string, ways: Record<string, () => Promise<unknown> | unknown>): Promise<void> => {
      const got = new Map<string, string[]>();
      const put = (way: string): void => {
        const [line, more] = foot();
        got.set(line, [...(got.get(line) ?? []), more ? `${way}(+${more})` : way]);
      };
      let hash = '';
      for (const [way, pick] of Object.entries(ways)) {
        app.setPickUnit('part');
        app.selectKey('0');
        await pick();
        put(way);
        hash = new URL(app.viewLinkUrl(selink).url).hash;
      }
      app.setPickUnit('part');
      app.selectKey('0');
      await app.applyViewLink(decodeViewLink(hash)!);
      put('받은 링크');
      for (const [line, from] of got) rows.push(`${name}: ${line} ← ${from.join(' · ')}`);
    };
    for (const [f, text] of [sampleStepText(), sampleStepText().replace(/ANNOTATION_TEXT_OCCURRENCE\('[^']*'/, "ANNOTATION_TEXT_OCCURRENCE(''")].entries()) {
      expect(await app.openFile(fileOf(f ? 'noname.stp' : 'sample.stp', new TextEncoder().encode(text)), false)).toBe(true);
      await tab('pmi');
      app.selectKey('0');
      await settle();
      const P = app.doc!.pmi.presentations;
      for (const [i, p] of P.entries())
        if (!f || !p.name)
          await target(`${f ? '이름 없는 ' : ''}PMI ${i}`, {
            '3D': () => app.onPick(hit(p.id, 'line')),
            '여러 개로 하나': () => (app.selectKey(null), app.toggleInSelection([p.id]), settle()),
            'PMI 탭': () => root.querySelectorAll<HTMLButtonElement>('.pmi-grid .vgrid-row .link-btn')[i]!.click(),
          });
      // PMI 하나만 든 레이어는 그 레이어 그대로(레이어 탭 이름 버튼이 넘기는 이름표)
      if (!f) {
        app.selectItems([P[0]!.id], '레이어 주석');
        rows.push(`레이어: ${foot()[0]}`);
      }
    }
    // 바디 셋(입체 둘 · 이름 없는 선 형상)인 부품과 하나뿐인 부품
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(asm, w.product('bracket', [cube(w, 10, [0, 0, 0], 'A').solid, cube(w, 4, [0, 0, 20], 'B').solid, w.add('GEOMETRIC_CURVE_SET', `'',(#${w.circle([5, 5, 12], 3)})`)], mm), w.ax2([0, 0, 0]), 'bracket-1');
    w.place(asm, w.product('other', [cube(w, 8, [0, 40, 0], 'C').solid], mm), w.ax2([0, 0, 0]), 'other-1');
    expect(await app.openFile(fileOf('bodies.stp', w.bytes()), false)).toBe(true);
    app.selectKey('0');
    await settle();
    const [bracket, other] = app.doc!.products[0]!.children;
    const [solid, wire, only] = [bracket!.meshIds[1]!, bracket!.lineIds![0]!, other!.meshIds[0]!];
    // 540차: 여러 개 고르기로 하나만 고른 길(빈 채에서 하나 더함 · 둘 가운데 하나 뺌)과 바디가 하나뿐인 부품의 바디
    const many = (u: 'part' | 'body', ...toggles: string[][]): void => (app.setPickUnit(u), app.selectKey(null), toggles.forEach((ids) => app.toggleInSelection(ids)));
    const all = [...bracket!.meshIds, ...bracket!.lineIds!];
    await target('부품(바디 셋)', { '3D': () => unit('part', solid), '면 고르기': () => unit('face', solid), '여러 개로 하나': async () => (many('part', all), settle()), '하나만 남김': async () => (many('part', all, [only], [only]), settle()), 나무: () => app.selectKey('0/0') });
    await target('부품(바디 하나)', { '3D': () => unit('part', only), '면 고르기': () => unit('face', only), 나무: () => app.selectKey('0/1'), '여러 개로 하나': async () => (many('part', [only]), settle()) });
    await target('입체', { '3D 바디 단위': () => unit('body', solid), '나무 바디 줄': () => app.selectBody(solid), '여러 개로 하나': async () => (many('body', [solid]), settle()), '부품 단위로 바디 줄 하나 더함': async () => (many('part', [solid]), settle()) });
    await target('입체(하나뿐인 부품)', { '3D 바디 단위': () => unit('body', only), '여러 개로 하나': async () => (many('body', [only]), settle()) });
    await target('선 형상', { '3D 바디 단위': () => unit('body', wire, 'line'), '나무 바디 줄': () => app.selectBody(wire) });
    // 540차: 여러 개로 하나만 고른 부품도 속성 탭이 그 부품의 속성을(전에는 「여러 개를 골랐습니다 — … 고른 것의 합입니다」 안내뿐), 둘이면 그 안내 그대로
    await tab('props');
    for (const ids of [[only], [only, ...all]]) {
      many('part', ids);
      await settle();
      rows.push(`속성 탭(${ids.length > 1 ? '둘' : '하나'}): ${root.querySelector('.prop-group')!.textContent!.slice(0, 11)}`);
    }
    // 고치기 전: 3D 길은 부품 · 바디 모두 「고른 것 …」, PMI 탭 · 링크는 「고른 것 PMI 폭 20 · 1개」, 여러 개로 고른 PMI 하나는 「고른 것 부품 1개 · 1개」, 이름 없는 PMI의 3D 길은 「고른 PMI 글 주석 · 글 주석」
    expect(rows).toEqual([
      'PMI 0: 고른 PMI 폭 20 · 곡선 주석 ← 3D(+1) · 여러 개로 하나 · PMI 탭 · 받은 링크',
      'PMI 1: 고른 PMI 구멍 지름 4 · 곡선 주석 ← 3D(+1) · 여러 개로 하나 · PMI 탭 · 받은 링크',
      'PMI 2: 고른 PMI 메모 · 글 주석 ← 3D(+1) · 여러 개로 하나 · PMI 탭 · 받은 링크',
      '레이어: 고른 것 레이어 주석 · 1개',
      '이름 없는 PMI 2: 고른 PMI 글 주석 ← 3D(+1) · 여러 개로 하나 · PMI 탭 · 받은 링크',
      // 540차 고치기 전: 여러 개로 하나 · 하나만 남김은 「고른 것 부품 1개 · 1개」(부품) · 「고른 것 바디 1개 · 1개」(바디), 하나뿐인 부품의 바디를 받은 링크는 「고른 제품 other · other-1」
      '부품(바디 셋): 고른 제품 bracket · bracket-1 ← 3D(+1) · 면 고르기(+4) · 여러 개로 하나 · 하나만 남김 · 나무 · 받은 링크',
      '부품(바디 하나): 고른 제품 other · other-1 ← 3D(+1) · 면 고르기(+4) · 나무 · 여러 개로 하나 · 받은 링크',
      '입체: 고른 바디 bracket / B ← 3D 바디 단위(+1) · 나무 바디 줄 · 여러 개로 하나 · 부품 단위로 바디 줄 하나 더함 · 받은 링크',
      '입체(하나뿐인 부품): 고른 바디 other / C ← 3D 바디 단위(+1) · 여러 개로 하나 · 받은 링크',
      '선 형상: 고른 바디 bracket · 선 형상 1 ← 3D 바디 단위(+1) · 나무 바디 줄 · 받은 링크',
      '속성 탭(하나): 부품 속성이름othe',
      '속성 탭(둘): 속성여러 개를 골랐습',
    ]);
    await reset();
  }, 90_000);

  it('㉒ 539차 표현 PMI가 든 여러 개 고르기: PMI는 부품 · 바디가 아니라 PMI로 센다(상태 막대 · 아래 띠 · 격리 띠), 받은 보기 링크도 같은 이름', async () => {
    const selink = await import('../../src/app/selink');
    expect(await app.openSample()).toBe(true);
    await settle();
    const [p0, p1] = app.doc!.pmi.presentations.map((p) => p.id);
    const all = app.doc!.scene.meshes.map((m) => m.id);
    const pins = selectionItemIds({ products: app.doc!.products, selKey: '0/3', pick: null, items: null });
    /** [상태 막대, 아래 띠 첫 줄, 이것만 보기 격리 띠](격리 띠는 처음 나타나는 띠라 한 번 그린 뒤 — 289차) */
    const read = async (): Promise<string> => {
      const st = bare(root.querySelector('.status-sel')!.textContent!);
      const line = bare(root.querySelector('.panel-foot .foot-sel > span')!.textContent!);
      if (app.doc!.vis.isolated) app.unisolate();
      expect(app.isolateSelection()).toBe(true);
      await settle();
      return [st, line, bare(root.querySelector('.iso-text')!.textContent!)].join(' | ');
    };
    const rows: string[] = [];
    const mixes: Record<string, () => void> = {
      'PMI 하나': () => app.toggleInSelection([p0!]),
      'PMI 둘': () => (app.toggleInSelection([p0!]), app.toggleInSelection([p1!])),
      '부품 하나 + PMI 둘': () => (app.selectKey('0/0'), app.toggleInSelection([p0!]), app.toggleInSelection([p1!])),
      '바디 단위로 바디 하나 + PMI 하나': () => (app.setPickUnit('body'), app.selectBody('step-2'), app.toggleInSelection([p0!])),
      // 541차: 조립 하나의 부품을 모두 고른 것(하위 조립 0/3 · 뿌리) · 바디 단위로 바디 둘
      '하위 조립의 부품 모두': () => (app.setPickUnit('part'), pins.forEach((id) => app.toggleInSelection([id]))),
      '모든 부품': () => (app.setPickUnit('part'), all.forEach((id) => app.toggleInSelection([id]))),
      '바디 단위로 바디 둘': () => (app.setPickUnit('body'), pins.forEach((id) => app.toggleInSelection([id]))),
    };
    for (const [name, pick] of Object.entries(mixes)) {
      await reset();
      pick();
      await settle();
      const sent = await read();
      const hash = new URL(app.viewLinkUrl(selink).url).hash;
      app.setPickUnit('part');
      await reset();
      await app.applyViewLink(decodeViewLink(hash)!);
      await settle();
      const got = await read();
      // 541차: 받은 쪽이 다시 만든 링크도 같은 낱말
      const again = decodeViewLink(new URL(app.viewLinkUrl(selink).url).hash)!.sel;
      rows.push(`${name}: ${sent}${got === sent ? '' : ` ↔ 받은 링크 ${got}`}${String(again) === String(decodeViewLink(hash)!.sel) ? '' : ` ↔ 다시 만든 링크 ${again}`}`);
    }
    // 격리한 채 눈으로 부품을 더 켜면 격리 띠가 더한 것까지(512차), PMI도 그대로 센다
    await reset();
    mixes['부품 하나 + PMI 둘']!();
    app.isolateSelection();
    app.selectKey(null);
    await tab('tree');
    await press(eye('0/1'));
    rows.push(`격리 중 눈: ${bare(root.querySelector('.iso-text')!.textContent!)}`);
    // 고치기 전: 「부품 1개」 · 「부품 2개」 · 「부품 3개」 · 「바디 2개」, 격리 중 눈은 「부품 2개」(PMI를 뺌)
    expect(rows).toEqual([
      'PMI 하나: 고른 것: PMI 폭 20 | 고른 PMI 폭 20 · 곡선 주석 | PMI 폭 20',
      'PMI 둘: 고른 것: PMI 2개 | 고른 것 PMI 2개 · 2개 | PMI 2개',
      '부품 하나 + PMI 둘: 고른 것: 부품 1개 · PMI 2개 | 고른 것 부품 1개 · PMI 2개 · 3개 | 부품 1개 · PMI 2개',
      // 541차 고치기 전: 받은 링크가 「부품 1개 · PMI 1개」, 아래 셋은 그 조립 이름(「핀 묶음 · 핀 묶음-1」 · 「OpenCAD 예제 조립」 · 「핀 묶음 · 핀 묶음-1」)
      '바디 단위로 바디 하나 + PMI 하나: 고른 것: 바디 1개 · PMI 1개 | 고른 것 바디 1개 · PMI 1개 · 2개 | 바디 1개 · PMI 1개',
      '하위 조립의 부품 모두: 고른 것: 부품 2개 | 고른 것 부품 2개 · 2개 | 부품 2개',
      '모든 부품: 고른 것: 부품 5개 | 고른 것 부품 5개 · 5개 | 부품 5개',
      '바디 단위로 바디 둘: 고른 것: 바디 2개 | 고른 것 바디 2개 · 2개 | 바디 2개',
      '격리 중 눈: 부품 2개 · PMI 2개',
    ]);
    // 542차: 격리만 담은 링크(격리한 뒤 고르기를 풂) — 받는 쪽 격리 띠도 보낸 쪽과 같은 이름, 받은 쪽이 다시 만든 링크도 같은 낱말
    const isoRows: string[] = [];
    const isoMixes: Record<string, () => void> = {
      ...mixes,
      '바디 단위로 하나뿐인 바디': () => (app.setPickUnit('body'), app.selectBody('step-2')),
      '하위 조립 마디': () => (app.setPickUnit('part'), app.selectKey('0/3')),
    };
    for (const mode of ['hide', 'dim'] as const)
      for (const [name, pick] of Object.entries(isoMixes)) {
        await reset();
        app.setPickUnit('part');
        pick();
        expect(app.isolateSelection(mode)).toBe(true);
        app.selectKey(null);
        await settle();
        const band = (): string => bare(root.querySelector('.iso-text')!.textContent!);
        const words = (): string => new URL(app.viewLinkUrl(selink).url).hash.replace(/^#view=cam:[^;]*;?/, '');
        const sent = [band(), decodeURIComponent(words())];
        const link = decodeViewLink(new URL(app.viewLinkUrl(selink).url).hash)!;
        app.setPickUnit('part');
        await reset();
        await app.applyViewLink(link);
        await settle();
        const got = [band(), decodeURIComponent(words())];
        isoRows.push(`${mode} ${name}: ${sent.join(' ')}${String(got) === String(sent) ? '' : ` ↔ 받은 쪽 ${got.join(' ')}`}`);
      }
    // 고치기 전: 받은 쪽이 「부품 1개 · PMI 1개」, 하위 조립의 부품 모두 · 바디 둘은 「핀 묶음 · 핀 묶음-1」, 모든 부품은 「OpenCAD 예제 조립」, 하나뿐인 바디는 부품 이름
    expect(isoRows).toEqual(
      [
        ['hide', 'iso', 'piso'],
        ['dim', 'dim', 'pdim'],
      ].flatMap(([mode, i, p]) => [
        `${mode} PMI 하나: PMI 폭 20 ${p}:0`,
        `${mode} PMI 둘: PMI 2개 ${p}:0-1`,
        `${mode} 부품 하나 + PMI 둘: 부품 1개 · PMI 2개 ${i}:0/0;${p}:0-1`,
        `${mode} 바디 단위로 바디 하나 + PMI 하나: 바디 1개 · PMI 1개 ${i}:0/1.1;${p}:0`,
        `${mode} 하위 조립의 부품 모두: 부품 2개 ${i}:0/3/0-1`,
        `${mode} 모든 부품: 부품 5개 ${i}:0/0-2,0/3/0-1`,
        `${mode} 바디 단위로 바디 둘: 바디 2개 ${i}:0/3/0.1,0/3/1.1`,
        `${mode} 바디 단위로 하나뿐인 바디: 블록 ${i}:0/1.1`,
        `${mode} 하위 조립 마디: 핀 묶음 · 핀 묶음-1 ${i}:0/3`,
      ]),
    );
    // 541차까지 만든 격리 링크의 뜻은 그대로: 조립 낱말은 그 조립, 마디 하나뿐인 바디 낱말은 그 바디, 다 들지 않으면 전처럼 조립까지 묶는다
    const old: string[] = [];
    for (const iso of [['0/3'], ['0'], ['0/1'], ['0/0-1']]) {
      await reset();
      await app.applyViewLink({ iso });
      await settle();
      old.push(bare(root.querySelector('.iso-text')!.textContent!));
    }
    expect(old).toEqual(['핀 묶음 · 핀 묶음-1', 'OpenCAD 예제 조립', '블록 · 블록-1', '부품 2개']);
    // 543차: 격리한 뒤 같은 형상을 다른 길로 다시 고른 링크 — 받는 쪽도 [격리 띠, 고른 것]이 보낸 쪽과 같다. 길이 같으면 전과 같은 iso:1, 낱말 모듈이 없으면(조각 받기 전) iso:1로 물러난다
    const re: string[] = [];
    const two = (): void => pins.forEach((id) => app.toggleInSelection([id]));
    const reMixes: [string, 'hide' | 'dim', () => void, () => void][] = [
      ['부품 둘 → 조립 줄', 'hide', two, () => app.selectKey('0/3')],
      ['조립 줄 → 부품 둘', 'hide', () => app.selectKey('0/3'), () => (app.clearSelection(), two())],
      ['바디 → 부품 줄', 'dim', () => (app.setPickUnit('body'), app.selectBody('step-2')), () => app.selectKey('0/1')],
      ['부품 줄 → 바디', 'hide', () => app.selectKey('0/1'), () => (app.setPickUnit('body'), app.selectBody('step-2'))],
      ['부품 줄 → 그 줄 다시', 'hide', () => app.selectKey('0/1'), () => (app.selectKey(null), app.selectKey('0/1'))],
    ];
    for (const [name, mode, first, then] of reMixes) {
      await reset();
      app.setPickUnit('part');
      first();
      expect(app.isolateSelection(mode)).toBe(true);
      then();
      await settle();
      const band = (): string => [bare(root.querySelector('.iso-text')!.textContent!), bare(root.querySelector('.status-sel')!.textContent!)].join(' | ');
      const words = (sel: typeof selink | null): string => decodeURIComponent(new URL(app.viewLinkUrl(sel).url).hash.replace(/^#view=cam:[^;]*;?/, ''));
      const sent = band();
      const [full, bareWords] = [words(selink), words(null)];
      const link = decodeViewLink(new URL(app.viewLinkUrl(selink).url).hash)!;
      app.setPickUnit('part');
      await reset();
      await app.applyViewLink(link);
      await settle();
      const got = band();
      re.push(`${name}: ${sent} ${full}${/(iso|dim):1$/.test(bareWords) || !bareWords.includes('sel:') ? '' : ` ↔ 낱말 없이 ${bareWords}`}${got === sent ? '' : ` ↔ 받은 쪽 ${got}`}`);
    }
    // 고치기 전: 앞 넷이 iso:1·dim:1이고 받은 쪽 격리 띠가 고른 것의 이름
    expect(re).toEqual([
      '부품 둘 → 조립 줄: 부품 2개 | 고른 것: 핀 묶음 · 핀 묶음-1 sel:0/3;iso:0/3/0-1',
      '조립 줄 → 부품 둘: 핀 묶음 · 핀 묶음-1 | 고른 것: 부품 2개 sel:0/3/0-1;iso:0/3',
      '바디 → 부품 줄: 블록 | 고른 것: 블록 · 블록-1 sel:0/1;dim:0/1.1',
      '부품 줄 → 바디: 블록 · 블록-1 | 고른 것: 블록 sel:0/1.1;iso:0/1',
      '부품 줄 → 그 줄 다시: 블록 · 블록-1 | 고른 것: 블록 · 블록-1 sel:0/1;iso:1',
    ]);
    // 543차: 고르기 단위 알림은 지금 단위 것 하나만 — 고치기 전에는 바디 → 면 뒤에도 「바디 단위로 …」가 남고, 거푸 바꾸면 셋이 쌓였다
    await reset();
    app.setPickUnit('part');
    const units = (): string[] => [...root.querySelectorAll('.toasts .toast span')].map((e) => e.textContent!.slice(0, 5)).filter((t) => t.endsWith('단위'));
    const said: string[] = [];
    for (const u of ['body', 'face', 'part', 'body', 'part'] as const) {
      app.setPickUnit(u);
      said.push(`${u}: ${units().join(', ')}`);
    }
    expect(said).toEqual(['body: 바디 단위', 'face: ', 'part: 부품 단위', 'body: 바디 단위', 'part: 부품 단위']);
    const roots = app.doc!.products;
    expect([selink.isoTokens(roots, pins, 7, 'part'), selink.isoTokens(roots, pins, 6, 'part'), selink.isoTokens(roots, pins, 2, 'part'), selink.isoTokens(roots, pins, 3, '0/3')]).toEqual([['0/3/0-1'], ['0/3'], null, ['0/3']]);
    await reset();
  }, 60_000);

  it('㉓ 539차 셈만: 간섭 쌍의 한쪽 · 둘 다를 검사 뒤 숨기고 쌍을 누르면 카메라가 같은 둘을 여러 개로 골라 「맞춰 보기」한 것과 같다 — 보이는 쪽, 하나도 보이지 않으면 전체 보기(빈 화면 0)', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const v = app.viewer!;
    const [B1, B2] = ['step-2', 'step-3'];
    const pair = { a: B1, b: B2, count: 1, trisA: [0], trisB: [0] } as unknown as Parameters<StepApp['showInterference']>[0];
    // 코어 맞춰 보기를 움직임 없이(곧 끝 카메라)
    const fitItems = v.fitItems.bind(v);
    const own = v as unknown as { fitItems?: unknown };
    own.fitItems = (ids: readonly string[]) => fitItems(ids, false);
    const at = (): string => {
      const c = v.getCamera();
      return [...c.target, c.distance].map((x) => x.toFixed(3)).join(',');
    };
    try {
      const rows: string[] = [];
      for (const [why, keys] of Object.entries({ '숨김 없음': [], '한쪽(B2)': ['0/2'], '한쪽(B1)': ['0/1'], '둘 다': ['0/1', '0/2'] } as Record<string, string[]>)) {
        clear();
        for (const k of keys) {
          app.selectKey(k);
          expect(app.hideSelection()).toBe(true);
        }
        app.selectKey(null);
        const cams: Record<string, string> = {};
        const go = (name: string, run: () => void): void => {
          void v.fit(false);
          run();
          cams[name] = at();
        };
        go('전체 보기', () => {});
        go('B1만', () => fitItems([B1], false));
        go('B2만', () => fitItems([B2], false));
        go('간섭 쌍', () => app.showInterference(pair));
        app.selectKey(null);
        go('여러 개 + 맞춰 보기', () => (app.toggleInSelection([B1, B2]), app.fitSelection()));
        const same = (n: string): string => ['전체 보기', ...(keys.includes('0/1') ? [] : ['B1만']), ...(keys.includes('0/2') ? [] : ['B2만'])].find((k) => cams[k] === cams[n]) ?? '둘';
        rows.push(`${why}: 간섭 쌍 ${same('간섭 쌍')} · 여러 개 ${same('여러 개 + 맞춰 보기')}${cams['간섭 쌍'] === cams['여러 개 + 맞춰 보기'] ? '' : ' (카메라 다름)'}`);
      }
      expect(rows).toEqual(['숨김 없음: 간섭 쌍 둘 · 여러 개 둘', '한쪽(B2): 간섭 쌍 B1만 · 여러 개 B1만', '한쪽(B1): 간섭 쌍 B2만 · 여러 개 B2만', '둘 다: 간섭 쌍 전체 보기 · 여러 개 전체 보기']);
    } finally {
      delete own.fitItems;
    }
    await reset();
  }, 60_000);

  it('⑯ 525차 같은 파일을 여는 길 아홉이 같은 문서를 열고, 앞 문서의 숨김 · 격리 · 고른 면 · 단면 · 분해를 다시 열기에 남기지 않는다(이름에 한글 · 빈칸 · 「#」 · %)', async () => {
    const { sampleStepBytes } = await import('../../src/app/sample');
    const bytes = new Uint8Array(sampleStepBytes());
    const NAME = '한글 부품 #2 100%.stp';
    const own = app as unknown as Record<string, unknown> & { viewer: { isVisible(id: string): boolean; getCamera(): unknown; section: unknown }; fmt: { unit: string } };
    const mem = new Map<string, { e: RecentEntry; data: Blob }>();
    const savedRecent = own.recent;
    own.recent = new RecentStore({
      entries: async () => [...mem.values()].map((x) => ({ ...x.e })),
      put: async (e, data) => void mem.set(e.id, { e: { ...e }, data }),
      touch: async (e) => void (mem.has(e.id) && (mem.get(e.id)!.e = { ...e })),
      data: async (id) => mem.get(id)?.data ?? null,
      remove: async (ids) => ids.forEach((i) => mem.delete(i)),
      clear: async () => mem.clear(),
    });
    // jsdom Blob에 없는 arrayBuffer(앱이 파일을 읽는 길 — bfcache274 꼴), 주소 열기의 가짜 fetch(주소 → 바이트 · Content-Disposition)
    const savedAB = Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer');
    if (!savedAB)
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        writable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((ok, no) => {
            const fr = new FileReader();
            fr.onload = () => ok(fr.result as ArrayBuffer);
            fr.onerror = () => no(fr.error);
            fr.readAsArrayBuffer(this);
          });
        },
      });
    const savedFetch = g.fetch;
    const served = new Map<string, string | null>([
      [`https://files.test/m/${encodeURIComponent(NAME)}`, null],
      [`/models/${encodeURIComponent(NAME)}`, null],
      ['https://files.test/dl?id=7', `attachment; filename*=UTF-8''${encodeURIComponent(NAME)}`],
    ]);
    g.fetch = (input: unknown) => {
      const key = [...served.keys()].find((k) => String(input).endsWith(k));
      const data = key ? bytes : new Uint8Array();
      return Promise.resolve({
        ok: !!key,
        status: key ? 200 : 404,
        url: '',
        headers: { get: (h: string) => (h === 'content-length' ? String(data.length) : h === 'content-disposition' && key ? served.get(key)! : null) },
        body: new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(data.slice());
            c.close();
          },
        }),
      });
    };
    // 사건으로 여는 길(고르기 · 끌어 놓기 · 최근 문서 줄)의 열기 약속을 받아 둔다(그 일이 끝날 때까지 — 고정 대기 없이)
    let opening: Promise<unknown> = Promise.resolve();
    const openFile = app.openFile.bind(app);
    const openRecent = (own.openRecent as (...a: unknown[]) => Promise<boolean>).bind(app);
    own.openFile = (...a: Parameters<StepApp['openFile']>) => (opening = openFile(...a));
    own.openRecent = (...a: unknown[]) => (opening = openRecent(...a));
    const fileInput = own.fileInput as HTMLInputElement;
    const pickFile = (f: File): void => {
      Object.defineProperty(fileInput, 'files', { value: [f], configurable: true });
      fileInput.dispatchEvent(new Event('change'));
    };
    const drop = (f: File): void => {
      const ev = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [f], dropEffect: 'copy', effectAllowed: 'all' } });
      window.dispatchEvent(ev);
    };
    const stem = NAME.replace(/\.stp$/, '');
    const ways: [string, () => unknown, string][] = [
      ['고르기', () => pickFile(new File([bytes], NAME)), NAME],
      ['끌어 놓기', () => drop(new File([bytes], NAME)), NAME],
      ['최근 문서', () => root.querySelector<HTMLButtonElement>('.recent-open')!.click(), NAME],
      // 공유용 HTML 받는 쪽: 넣은 화면(iframe)이 부모(<opencad-viewer>.open)에게서 받은 그 이름의 파일을 여는 길(acceptEmbeddedFiles → firstFile → openFile(f, false))
      ['공유용 HTML 받는 쪽', () => (opening = openFile(new File([bytes], NAME, { type: 'application/octet-stream' }), false)), NAME],
      ['주소(다른 사이트)', () => (opening = app.openUrl(`https://files.test/m/${encodeURIComponent(NAME)}`)), NAME],
      ['주소(같은 사이트)', () => (opening = app.openUrl(`models/${encodeURIComponent(NAME)}`)), NAME],
      ['주소(Content-Disposition 이름)', () => (opening = app.openUrl('https://files.test/dl?id=7')), NAME],
      // 압축은 문서 이름이 연 파일(압축) 이름 — 정보 탭이 든 항목 이름을 보인다
      ['ZIP', () => pickFile(new File([new Uint8Array(makeZip([{ name: NAME, data: bytes }]))], `${stem}.zip`)), `${stem}.zip`],
      ['gzip', () => pickFile(new File([gzipSync(bytes)], `${NAME}.gz`)), `${NAME}.gz`],
    ];
    const r6 = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'number' ? Number(x.toPrecision(6)) : x));
    const count = (ns: readonly { children: readonly unknown[] }[]): number => ns.reduce((k, c) => k + 1 + count(c.children as never), 0);
    /** 연 문서(이름 · 부품 · 레이어 · PMI · 경고 · 단위 · 처음 카메라 · 홈 뷰) */
    const look = (): Record<string, unknown> => {
      const d = app.doc!;
      return {
        name: d.name,
        title: document.title.includes(d.name),
        entry: d.source?.entry ?? NAME,
        nodes: count(d.products as never),
        items: `${d.scene.meshes.length}/${d.scene.lines.length}`,
        layers: d.layers.map((l) => `${l.name}${l.visible ? '' : '(꺼짐)'}`).join(','),
        pmi: `${d.pmi.presentations.length}/${d.pmi.semantic.length}/${d.pmi.views.length}`,
        warnings: (d.scene.warnings ?? []).join(' / '),
        unit: own.fmt.unit,
        camera: r6(own.viewer.getCamera()),
        home: r6(d.home),
      };
    };
    /** 화면에 남는 문서 상태(숨김 · 고른 것 · 격리 · 단면 · 분해 · 띠 글 — 숨은 띠의 글은 보이지 않아 뺀다) */
    const state = (): Record<string, unknown> => {
      const d = app.doc!;
      return {
        hidden: d.scene.meshes.filter((m) => !own.viewer.isVisible(m.id)).length,
        hi: JSON.stringify(own.hi),
        section: r6(own.viewer.section),
        explode: `${d.explode}|${own.explodeOpen}|${root.querySelector<HTMLElement>('.explode-bar')?.hidden}`,
        iso: `${!!d.dim}|${root.querySelector<HTMLElement>('.iso-bar')?.hidden}`,
        band: root.querySelector<HTMLElement>('.measure-bar')!.hidden ? '' : root.querySelector('.mb-text')?.textContent,
        status: root.querySelector('.status-sel')?.textContent,
        sel: `${d.selKey}|${!!d.pick}|${!!d.face}|${!!d.edge}|${d.body}|${!!d.items}|${d.measureLog.length}`,
      };
    };
    const got: string[] = [];
    try {
      let first: Record<string, unknown> | null = null;
      let fresh: Record<string, unknown> | null = null;
      for (const [way, go, name] of ways) {
        go();
        await opening;
        await settle();
        const l = look();
        expect(l.name, way).toBe(name);
        first ??= l;
        fresh ??= state();
        for (const k of Object.keys(first)) if (k !== 'name' && r6(l[k]) !== r6(first[k])) got.push(`${way} ${k}: ${String(l[k])} ≠ ${String(first[k])}`);
      }
      // 다시 열기: 앞 문서를 바꾼 뒤(부품 숨김 · 다른 부품 나머지 흐리게 · 면 고르기로 고른 면 · X 단면 · 분해 — 분해는 면 고르기를 끈다) 길마다 다시 연다
      for (const [way, go] of ways) {
        app.selectKey('0/0');
        app.hideSelection();
        app.selectKey('0/1');
        app.isolateSelection('dim');
        await settle();
        app.toggleFaceMode(true);
        const d = app.doc!;
        const m = d.scene.meshes.find((x) => own.viewer.isVisible(x.id) && d.faces?.tableOf.has(x.id))!;
        app.onPick({ kind: 'mesh', id: m.id, index: 0, point: [0, 0, 0] } as unknown as Pick3d);
        app.setSectionAxis('x');
        app.toggleExplode(true);
        await settle();
        const dirty = state();
        const changed = Object.keys(fresh!).filter((k) => dirty[k] !== fresh![k]);
        if (changed.length < 7) got.push(`${way}: 바꾼 상태가 ${changed.join(',')}뿐`);
        go();
        await opening;
        await settle();
        const now = state();
        for (const k of Object.keys(fresh!)) if (now[k] !== fresh![k]) got.push(`다시 ${way} ${k}: ${String(now[k])} ≠ ${String(fresh![k])}`);
      }
    } finally {
      delete own.openFile;
      delete own.openRecent;
      own.recent = savedRecent;
      g.fetch = savedFetch;
      if (!savedAB) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    }
    expect(got).toEqual([]);
  }, 90_000);
});
