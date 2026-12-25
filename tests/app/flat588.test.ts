// @vitest-environment jsdom
/**
 * 588차: 판금 전개도의 대화 상자(flatview.ts)와, 패널 아래 띠가 고른 것을 부품으로 세는지. 검사 워커는 실제 코드(check.worker.ts)를 구조화 복제로 부른다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { closeDialog } from '../../src/app/dialog';
import { type FlatHost, openFlat } from '../../src/app/flatview';
import { footView } from '../../src/app/panelview';
import { flatItem, showFlat } from '../../src/app/projectmenu';
import { load } from '../centercheck';
import { readDxf } from '../dxfread';
import { assemble } from '../partcheck';
import { foldSheet, type Panel, rectangle } from '../sheetText';
import { extrude, rect } from '../solids';
import { StepText } from '../stepText';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
/** 보낸 요청에 곧바로 답하는 워커 */
class Direct {
  static live = 0;
  onmessage: Handler = null;
  constructor() {
    Direct.live++;
  }
  postMessage(m: unknown): void {
    inner.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
    inner.onmessage?.({ data: structuredClone(m) });
  }
  terminate(): void {
    Direct.live--;
  }
}
const flange = (edge: number, high: number, r: number): NonNullable<Panel['bends']>[number] => ({ edge, at: 0, wide: 50, r, angle: Math.PI / 2, up: true, panel: { ring: rectangle(50, high) } });

describe('588차 판금 전개도의 대화 상자', () => {
  type Saved = { text?: string | Blob; tail?: string; type?: string; notes: string[] };
  const saved: Saved[] = [];
  let d: StepDoc;
  let host: FlatHost;
  const open = (): HTMLElement => (openFlat(host, d), document.querySelector<HTMLElement>('dialog.flat')!);
  const text = (el: Element | null): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
  const type = (el: HTMLInputElement, v: string): void => {
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const press = (el: HTMLElement, label: string): void => [...el.querySelectorAll('button')].find((b) => b.textContent === label)!.click();

  beforeAll(async () => {
    vi.stubGlobal('self', inner);
    await import('../../src/worker/check.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // 받침 둘(하나는 거울에 비친 자리) · 굽힘이 둘인 다른 판 · 깎은 덩이
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const angle = w.product('angle', [foldSheet(w, { ring: rectangle(100, 50), bends: [flange(1, 30, 2)] }, 2)], mm);
    const channel = w.product('channel', [foldSheet(w, { ring: rectangle(80, 50), bends: [flange(1, 20, 1), flange(3, 20, 1)] }, 1)], mm);
    const lump = w.product('lump', [extrude(w, [rect(0, 0, 30, 20)], 0, 10)], mm);
    [angle, angle, channel, lump].forEach((p, i) => w.place(asm, p, w.ax2([0, 0, i * 200]), `p${i}`));
    d = { ...load(w), name: 'cover.step', vis: { pmiIds: new Set() } } as unknown as StepDoc;
    host = { fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('판금만 고르고 나머지는 까닭을 적는다. K와 표의 두 칸이 그림 · 크기를 바꾸고, 저장한 DXF가 그 크기다', async () => {
    let el = open();
    expect([[...el.querySelectorAll('option')].slice(0, 2).map(text), text(el.querySelector('.flat-rest li')), Direct.live]).toEqual([['angle ×2', 'channel'], 'lump — 굽힌 곳이 없음', 0]);
    const facts = (): string => text(el.querySelector('.flat-facts'));
    const cells = (): string[] => [...el.querySelectorAll<HTMLInputElement>('tbody input')].map((x) => x.value);
    const own = (): boolean => !el.querySelector<HTMLElement>('.flat-own')!.hidden;
    // 90° · R2 · 두께 2: 펼친 길이 π/2 × (2 + 2K), 공제 8 − 그것
    const seen: unknown[] = [[facts(), cells(), own()]];
    const k = el.querySelector<HTMLInputElement>('.dlg-row > .flat-num')!;
    type(k, '1.5');
    seen.push([text(el.querySelector('.dlg-error[role=alert]')), k.value]);
    type(k, '0.5');
    seen.push([facts(), cells(), own(), text(el.querySelector('.dlg-error[role=alert]'))]);
    type(el.querySelectorAll<HTMLInputElement>('tbody input')[1]!, '3');
    seen.push([facts(), cells(), own()]);
    expect(seen).toEqual([
      ['두께 2 mm · 펼친 크기 134.545 × 50 mm · 굽힘 1곳', ['4.545', '3.455'], false],
      ['K 값은 0부터 1까지의 수입니다.', '0.4468'],
      ['두께 2 mm · 펼친 크기 134.712 × 50 mm · 굽힘 1곳', ['4.712', '3.288'], false, ''],
      ['두께 2 mm · 펼친 크기 135 × 50 mm · 굽힘 1곳', ['5', '3'], true],
    ]);
    press(el, 'DXF로 저장');
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const dxf = readDxf((saved[0]!.text as string).replace(/^999\r\n(.*)\r\n/, ''));
    expect([document.querySelector('dialog'), saved[0]!.tail, dxf.header.get('$EXTMAX'), (saved[0]!.text as string).split('\r\n')[1], saved[0]!.notes[1]]).toEqual([null, '-flat.dxf', '135.0', 'OpenCAD STEP flat pattern, K=0.5, thickness=2, bend 90 deg R2 length=5', '펼칠 때 쓴 K 값: 0.5. 길이를 직접 넣은 굽힘은 그 길이를 썼습니다.']);
    // 다시 열면 K와 넣은 길이가 그대로이고, 비우면 K로 돌아간다
    el = open();
    type(el.querySelector<HTMLInputElement>('tbody input')!, '');
    expect([facts(), own()]).toEqual(['두께 2 mm · 펼친 크기 134.712 × 50 mm · 굽힘 1곳', false]);
    // 고른 부품이 있으면 그것만
    d.selKey = '0/2';
    el = open();
    d.selKey = null;
    expect([text(el.querySelector('.flat-name')), facts(), el.querySelector('.flat-rest')]).toEqual(['channel', '두께 1 mm · 펼친 크기 124.712 × 50 mm · 굽힘 2곳', null]);
  });

  it('모두 저장하면 DXF는 부품마다 하나씩 ZIP에, PDF는 부품마다 한 쪽', async () => {
    saved.length = 0;
    press(open(), '모두 DXF로 저장(ZIP)');
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    press(open(), '모두 PDF로 저장');
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const zip = await new Promise<string>((done) => {
      const r = new FileReader();
      r.onload = () => done(r.result as string);
      r.readAsText(saved[0]!.text as Blob, 'latin1');
    });
    expect([saved.map((s) => s.tail), ['angle_x2.dxf', 'channel.dxf'].filter((n) => !zip.includes(n)), saved[0]!.notes[0], saved[1]!.notes[0]]).toEqual([['-flat.zip', '-flat.pdf'], [], '전개도 2개를 DXF로 저장해 ZIP 하나에 담았습니다.', '전개도 2개를 PDF로 저장했습니다: 모두 2쪽. 축척은 쪽마다 적었습니다.']);
  });

  it('내보내기 메뉴의 항목은 조각을 받아 상자를 열고, 받는 사이 다른 문서를 열었으면 열지 않는다', async () => {
    closeDialog();
    const app = { ...host, doc: d as StepDoc | null, fail: () => () => undefined };
    const gone = showFlat(app);
    app.doc = null;
    await gone;
    const none = document.querySelector('dialog');
    app.doc = d;
    const item = flatItem(app);
    item.run!();
    expect([item.label, none, await vi.waitFor(() => document.querySelector('dialog.flat .flat-facts') !== null || Promise.reject(new Error('아직')), { interval: 2 })]).toEqual(['판금 전개도…', null, true]);
  });

  it('대화 상자의 앱 글이 네 언어 사전에 있다', () => {
    const el = open();
    const said = new Set<string>();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/[가-힣]/.test(n.textContent!)) said.add(n.textContent!.trim());
    for (const e of el.querySelectorAll('*')) for (const a of ['aria-label', 'title']) if (/[가-힣]/.test(e.getAttribute(a) ?? '')) said.add(e.getAttribute(a)!);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((lang) => [...said].filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`));
    expect([said.size > 25, left]).toEqual([true, []]);
  });
});

describe('588차 패널 아래 띠의 수', () => {
  it('바디가 둘인 볼트 넷을 고르면 「부품 4개」이고, 이름표가 이미 그 수이면 다시 적지 않는다', () => {
    const doc = assemble([{ name: 'Bolt', lumps: [{ r: 3, z: [-20, 0] }, { r: 5, z: [0, 4] }], at: [[[0, 0, 0]], [[20, 0, 0]], [[40, 0, 0]], [[60, 0, 0]]] }]);
    const ids = doc.scene.meshes.map((m) => m.id);
    const foot = (items: StepDoc['items']): string => footView({ ...doc, items, selKey: null, pick: null, body: null, faceSel: [], pmi: { presentations: [] }, vis: { pmiIds: new Set() } } as unknown as StepDoc, { fmt: new Fmt() } as never)[0]!.querySelector('span')!.textContent!.replace(/[\u2066-\u2069]/g, '');
    expect([
      foot({ ids, label: '3단계' }),
      foot({ ids: ids.slice(0, 3), label: '레이어 나사' }),
      foot({ ids, label: '부품 4개' }),
      foot({ ids, label: '바디 8개', bodies: true }),
      foot({ ids: ids.slice(0, 4), label: '구멍 A · Ø3 ×4', ranges: true }),
    ]).toEqual(['고른 것 3단계 · 부품 4개', '고른 것 레이어 나사 · 부품 1개 · 바디 1개', '고른 것 부품 4개', '고른 것 바디 8개', '고른 것 구멍 A · Ø3 ×4 · 부품 2개']);
  });
});
