// @vitest-environment jsdom
/**
 * 305차(재발 막기): 치수·숫자 표시 일관성 — 같은 값이 화면마다 같은 자릿수·반올림·단위·부호로 보이는지(2026-10-20 사용자 목표 — 휴대폰에서 치수 확인).
 * 리드가 적어 둔 기준: (가) 같은 값이 자리마다 다른 자릿수·반올림·천 단위 글자·단위 글로 보여 다른 값으로 읽힐 수 있으면 어김(299차 「소수 자리」 설정을 따르는 자리와
 * 따르지 않는 자리가 섞이는지 특히), (나) 「-0」·지수 꼴(1e+21)·NaN·Infinity가 화면 글에 나오면 어김, (다) 모형·표시 단위에 따라 단위 글·자릿수가 자리마다 같은지,
 * (라) 화면 언어에 따라 소수점이 바뀌어도 칸 값을 다시 읽으면 같은 값, (마) 화면 낭독기 글이 화면 글과 다른 값을 읽으면 어김, (바) 고침은 보이는 글만.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수 — extremes265·nofeature304 꼴)에
 *   12.34549 mm 정육면체를 열고, 같은 값(12.34549·-0.0004·0·1e21·-1e-9, 인치 표시 1.23456 in)을 자리마다 보이게 해 글을 모아 견준다:
 *   측정 띠 값·dx(DOM)·상태 막대(DOM)·3D 보기 측정 글(코어에 넘기는 앱 글 꼴)·가상 커서 알림 수(코어가 부르는 앱 수 꼴 — 없으면 코어 기본 글: 장면 크기 자릿수·
 *   점 소수·장면 단위)·단면 값 글(DOM 화면 읽기 값)·단면 숫자 칸(DOM)·분해 거리 칸·분해 끌기 거리 글, 독일어 화면 꼴, 표시 설정 소수 자리에 따른 밀도 글(속성 탭 DOM).
 *   가상 커서는 실제로 켜서(3D 보기에 초점 — ↑) 알림 영역 글의 좌표가 화면 꼴인지도 본다.
 * - 시험은 어긴 것 목록 전체를 메시지로 낸다. ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐.
 *   18·19번: 파일 끝에 바꾼 전역·저장소를 되돌린다.
 */
import { measureDigits, measureNumber, type KeySnapNumberKind } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DISPLAY_KEY, Fmt } from '../../src/app/display';
import { dragDistanceLines, parseTypedLengths, plainLength } from '../../src/app/explodetweak';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { measureLabelLines } from '../../src/app/measure';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { densityText } from '../../src/app/partinfo';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 정육면체 한 변(mm) — 장면 대각선 약 21.4라 코어 기본 측정 글은 소수 넷째 자리(measureDigits) */
const A = 12.34549;
/** 견줄 값(장면 단위 mm) */
const VALUES = [12.34549, -0.0004, 0, 1e21, -1e-9];
/** (나) 화면 글에 나오면 안 되는 꼴: NaN·Infinity·지수, 음의 0(「-0」·「-0.000」·「−0,0」) */
const BAD = /NaN|Infinity|\d[eE][+-]?\d/;
const NEG0 = /(^|[^\d.,])[-−]0(?:[.,]0+)?(?![\d.,]*[1-9])/;

/** 해석 워커 대신(253·262·265차 꼴 — 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
  keySnap: { live: HTMLElement } | null;
  sectionBar: { sync(st: unknown): void } | null;
  updateStatus(): void;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('305차 실제 앱: 같은 값이 자리마다 같은 꼴(자릿수·반올림·단위·부호)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  const uncaught: string[] = [];
  const onRejection = (x: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(x)}`);
  const onException = (x: unknown): void => void uncaught.push(`uncaughtException: ${errorText(x)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(265·304차와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    const w = new StepText();
    const ctx = w.context('mm');
    const p = w.product('box', [cube(w, A, [0, 0, 0], 'body').solid], ctx);
    w.density(p.pd, 7850, ctx);
    // jsdom Blob에는 arrayBuffer가 없다 — 앱이 읽는 칸만 가진 파일(265차 fileOf 꼴)
    const bytes = w.bytes('box305.stp');
    const file = { name: 'box305.stp', size: bytes.length, type: '', lastModified: 0, arrayBuffer: async () => bytes.slice().buffer, slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }) };
    const ok = await app.openFile(file as unknown as File, false);
    await settle();
    if (!ok || !app.doc) throw new Error('(시험 차림) 정육면체를 열지 못함');
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    // 표시 설정을 바꾸며 쓴 저장 값(같은 조각의 다른 파일에 새지 않게)
    try {
      localStorage.removeItem(DISPLAY_KEY);
    } catch {
      /* 저장소 없음 */
    }
  });

  const frame = (): Promise<void> => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 265차와 같음) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((res) => setTimeout(res, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }

  /**
   * 가상 커서 알림의 수 글 — 코어 keyNum(viewer.ts)과 같은 길: 앱이 준 수 꼴(keyboardSnap.formatNumber)이 글을 돌려주면 그 글, 아니면 코어 기본 글
   * (장면 범위 대각선 자릿수 measureDigits·점 소수 measureNumber·장면 단위 — 거리만 단위를 붙임)
   */
  function said(v: number, kind: KeySnapNumberKind): string {
    const units = app.doc!.scene.units;
    const unit = units === 'mm' ? 'mm' : units === 'inch' ? 'in' : units === 'm' ? 'm' : '';
    const digits = measureDigits(app.doc!.scene.bounds!);
    const base = measureNumber(v, digits);
    const text = kind === 'distance' && unit ? `${base} ${unit}` : base;
    const fn = app.viewerRef?.keyboardSnap?.formatNumber;
    const s = fn ? fn(v, { kind, text, digits, unit }) : null;
    return typeof s === 'string' && s.trim() ? s : text;
  }

  /** 지금 앱 수 꼴로 값 v(장면 단위)를 자리마다 보이게 해 [자리, 받은 글, 바란 글 또는 null(꼴만 봄)]을 모은다 */
  async function places(v: number, label: string): Promise<[string, string, string | null][]> {
    const f = app.fmt;
    const len = f.len(v);
    const num = f.lenNum(v);
    const out: [string, string, string | null][] = [];
    const d = app.doc!;
    // 측정 띠·상태 막대: 측정 결과(거리·dx·dy·dz가 모두 v)
    d.measure = { distance: v, dx: v, dy: v, dz: v } as typeof d.measure;
    inner.updateStatus();
    out.push(['측정 띠 값', root.querySelector('.mb-value')?.textContent ?? '(없음)', len]);
    out.push(['측정 띠 dx·dy·dz', root.querySelector('.mb-value + .mb-sub')?.textContent ?? '(없음)', `dx ${num} · dy ${num} · dz ${num}`]);
    out.push(['상태 막대', (root.querySelector('.status-sel')?.textContent ?? '(없음)').split(' · ')[0]!, `거리 ${len}`]);
    // 3D 보기 측정 글(앱이 코어 setMeasureFormat에 넘기는 글 꼴)
    const tip = measureLabelLines({ distance: v, dx: v, dy: v, dz: v }, f);
    out.push(['3D 보기 측정 글', tip.join(' / '), `거리 ${len} / ΔX ${num}  ΔY ${num}  ΔZ ${num}`]);
    // 가상 커서 알림(화면 낭독기 — 코어가 앱 수 꼴로 쓰는 수)
    out.push(['가상 커서 알림 거리', said(v, 'distance'), len]);
    out.push(['가상 커서 알림 X 차', said(v, 'dx'), num]);
    out.push(['가상 커서 알림 좌표 X', said(v, 'x'), num]);
    // 단면 막대: 화면 읽기 값 글(막대)과 숫자 칸(점 소수 — 다시 읽는 칸)
    inner.sectionBar!.sync({ axis: 'x', position: v, t: 0.5, flip: false, normal: [1, 0, 0], offset: v, min: -1, max: 1 });
    const slider = root.querySelector<HTMLInputElement>('.section-slider');
    const field = root.querySelector<HTMLInputElement>('#section-pos');
    out.push(['단면 값 글(화면 읽기)', slider?.getAttribute('aria-valuetext') ?? '(없음)', `X = ${len}`]);
    out.push(['단면 숫자 칸', field?.value ?? '(없음)', null]);
    // 550차: 길이 자리는 Fmt.places(인치로 보면 이 정육면체는 1보다 작아 한 자리 더)
    const rounded = Number((v * f.factor).toFixed(f.places)) + 0;
    if (field && Number(field.value) !== rounded) out.push(['단면 숫자 칸 다시 읽기', field.value, String(rounded)]);
    // 분해: 거리 칸(점 소수 — 다시 읽는 칸, 거리는 0 이상)·끄는 동안 거리 글
    const dist = Math.abs(v);
    const cell = plainLength(dist, f);
    out.push(['분해 거리 칸', cell, null]);
    const back = parseTypedLengths(cell, { comma: f.sep === '; ', factor: f.factor, sceneMm: 1 });
    const want = Number((dist * f.factor).toFixed(f.places)) + 0;
    const got = Array.isArray(back) ? Number(((back[0] ?? NaN) * f.factor).toFixed(f.places)) + 0 : NaN;
    if (got !== want) out.push(['분해 거리 칸 다시 읽기', `${cell} → ${JSON.stringify(back)}`, String(want)]);
    out.push(['분해 끌기 거리 글', dragDistanceLines('x', null, [v, 0, 0], f)[0]![0]![1], len]);
    void label;
    return out;
  }

  /** 모은 글에서 어긴 것: 바란 글과 다름(가·다·라·마) · 금지 꼴(나) */
  function check(label: string, rows: [string, string, string | null][]): string[] {
    const bad: string[] = [];
    for (const [place, got, want] of rows) {
      if (want !== null && got !== want) bad.push(`${label} ${place}: 「${got}」 — 바람 「${want}」`);
      if (BAD.test(got) || NEG0.test(got)) bad.push(`${label} ${place}: 금지 꼴(-0·지수·NaN·Infinity) 「${got}」`);
    }
    return bad;
  }

  it('(가)·(나)·(마) 표시 단위 mm(파일 단위)·소수 셋째 자리: 12.34549·-0.0004·0·1e21·-1e-9가 측정 띠·상태 막대·3D 보기 측정 글·가상 커서 알림·단면 값 글·단면 칸·분해 칸·끌기 글에서 같은 꼴', async () => {
    app.toggleMeasure(true);
    await settle();
    const bad: string[] = [];
    try {
      if (app.fmt.unit !== 'mm' || app.fmt.decimals !== 3) bad.push(`(시험 차림) 수 꼴 ${app.fmt.unit} ${app.fmt.decimals}`);
      for (const v of VALUES) bad.push(...check(`mm ${v}`, await places(v, String(v))));
    } finally {
      app.doc!.measure = null;
      app.toggleMeasure(false);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다) 인치 표시(장면 mm — 1.23456 in)·소수 여섯째 자리·소수 0자리에서도 자리마다 같은 단위 글·자릿수', async () => {
    app.toggleMeasure(true);
    const bad: string[] = [];
    try {
      app.setDisplay({ unit: 'in' });
      await settle();
      if (app.fmt.unit !== 'in') bad.push(`(시험 차림) 인치 표시가 아님: ${app.fmt.unit}`);
      bad.push(...check('in 1.23456', await places(1.23456 * 25.4, 'in')));
      for (const decimals of [6, 0]) {
        app.setDisplay({ unit: 'file', decimals });
        await settle();
        for (const v of [12.34549, -0.0004]) bad.push(...check(`소수 ${decimals} ${v}`, await places(v, String(v))));
      }
    } finally {
      app.setDisplay({ unit: 'file', decimals: 3 });
      app.doc!.measure = null;
      app.toggleMeasure(false);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(라) 독일어 화면 꼴(소수점 「,」 — 언어 알림의 refreshFmt가 앱 수 꼴을 바꾼 꼴): 측정 띠·가상 커서 알림이 같은 「12,345 mm」, 단면·분해 칸은 점 소수로 다시 읽어 같은 값', async () => {
    app.toggleMeasure(true);
    const bad: string[] = [];
    const de = new Fmt('mm', { unit: 'file', decimals: 3, quality: 'normal' }, 'de');
    try {
      app.fmt = de;
      for (const v of [12.34549, 1234.5678, -0.0004]) bad.push(...check(`de ${v}`, await places(v, String(v))));
      if (de.len(1234.5678) !== '1.234,568 mm') bad.push(`(시험 차림) 독일어 꼴 ${de.len(1234.5678)}`);
    } finally {
      app.refreshFmt();
      app.doc!.measure = null;
      app.toggleMeasure(false);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(마) 가상 커서를 실제로 켜면(3D 보기 초점 — ↑) 알림 영역 글의 후보 좌표가 화면 꼴(앱 수 꼴 — 소수 셋째 자리)', async () => {
    const v = app.viewerRef!;
    app.toggleMeasure(true);
    const bad: string[] = [];
    try {
      v.setView('front', false);
      v.fit(false);
      v.renderNow();
      await settle();
      v.canvas.focus();
      v.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
      await settle();
      const live = inner.keySnap?.live.textContent ?? '';
      const p = v.measureHoverSnap?.point;
      if (!v.keyboardCursor) bad.push('(시험 차림) 가상 커서가 켜지지 않음');
      if (!p) bad.push(`(시험 차림) 후보 점 없음 — 알림 「${live}」`);
      else {
        const f = app.fmt;
        const want = `X ${f.lenNum(p[0])}, Y ${f.lenNum(p[1])}, Z ${f.lenNum(p[2])}`;
        if (!live.includes(want)) bad.push(`알림 좌표가 화면 꼴이 아님: 「${live}」 — 바람 「${want}」 포함`);
      }
      if (BAD.test(live) || NEG0.test(live)) bad.push(`알림 금지 꼴: 「${live}」`);
    } finally {
      v.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      app.toggleMeasure(false);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 속성 탭 재질 고르기의 「직접 넣은 밀도」 글이 부품 속성 밀도 글(densityText — 표시 설정 소수 자리, 둘째 자리 밑으로 내리지 않음)과 같은 자릿수', async () => {
    const bad: string[] = [];
    const rho = 7851.2345;
    try {
      app.setDensity(rho);
      inner.panel.setTab('props');
      for (const decimals of [3, 6, 0]) {
        app.setDisplay({ decimals });
        await settle();
        const opt = root.querySelector<HTMLOptionElement>('#panel-body select option[value="custom"]');
        const want = densityText(rho, app.fmt);
        if (!opt) bad.push(`소수 ${decimals}: (시험 차림) 직접 넣은 밀도 고르기 항목 없음`);
        else if (opt.textContent !== want) bad.push(`소수 ${decimals}: 고르기 항목 「${opt.textContent}」 — 바람 「${want}」`);
      }
    } finally {
      app.setDisplay({ decimals: 3 });
      app.setDensity(null);
      await settle();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
