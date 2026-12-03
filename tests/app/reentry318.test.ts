// @vitest-environment jsdom
/**
 * 318차(재발 막기): 중복 입력 — 같은 흐름 안에서 앞서 넣거나 고른 값을 다시 넣게 하지 않는지(WCAG 3.3.7 — NC 307차와 같은 주제) + CI 뒤 설치 한도·다시 하기.
 * - 318차 감사(.runtime 표 R1~R18 — 277차 첫 3.3.7 감사 15자리 위에 흐름 다섯): 다시 삼각화(곡면 품질)·패널 탭 오가기·패널 접기·단위 바꿈·언어 바꿈 뒤에도
 *   모델 트리 거르기·펼친 줄·숨긴 부품·고른 것·밀도·분해·단면이 남는지. 어긴 것 셋을 고쳤다:
 *   (가) 다시 삼각화가 여러 개 고르기·레이어·PMI 목록에서 고른 묶음(doc.items)과 「더 보기」로 늘린 나무 줄 수(treeLimit)를 잇지 않아 다시 골라야 했다 → carryDocState가 잇는다
 *   (삼각형 범위로 칠한 묶음 — 의미 PMI 면·간섭 쌍 — 은 새 삼각형에서 범위가 달라 일부러 잇지 않는다: ranges 표),
 *   (나) 단면 위치 칸이 Enter로 거절한 친 글(인치 1e308·브라우저가 읽지 못한 글)을 보이던 위치로 되돌려 다시 쳐야 했다 → 칸에 머무는 동안 남긴다
 *   (빈 칸은 앞 값으로 채움, 떠날 때 change는 전처럼 되돌림 — 292차 (라) 떠난 뒤 칸 = 쓰는 값, 누르고 있는 Enter 되풀이는 다시 걸지 않음 — 270차 꼴).
 *   밀도 칸 Enter 거절은 둠(떠날 때 되돌릴 듣개가 새로 필요 — .runtime 표 R11).
 * - (A) 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — context316 꼴): 예제를 열고 값을 넣은 뒤 흐름마다 남는지, 어긴 것 목록 전체를 메시지로.
 * - (B) 워크플로 글: 뒤 설치 줄 셋(lighthouse 둘·playwright-cli 하나)이 한 번 60초·한 번 다시·rc 파일 꼴(NC 307차 꼴 — 307차 NC #351 실행 47129596732)이고 기다림 단계가
 *   그보다 길며 rc가 0이 아니면 실패로 알리는지. 설치 셸을 가짜 timeout·npm으로 갈래마다 돌린다(ci-guard 26번: 이 시험이 만든 임시 폴더 안 파일, 파일 끝에 지움).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 *   앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: .github/workflows 둘을 글로 읽는다(뒤 설치 줄·기다림 단계를 바꾸면 이 시험도).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { carryDocState, createDoc, selectionItemIds, type PanelTab, type StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions, ParseResult } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');

// ───────────────────────── (A) 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수, 검사 워커는 받기만 — context316 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, context316과 같음) */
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
const until = (what: string, ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(what);
    },
    { timeout: 10_000, interval: 10 },
  );
const enter = (el: HTMLElement, repeat = false): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat, bubbles: true, cancelable: true }));

describe('318차 실제 앱: 같은 흐름 안에서 넣은·고른 값이 남는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;
  const q = <T extends Element>(s: string): T | null => root.querySelector<T>(s);
  const toasts = (): HTMLElement => q<HTMLElement>('.toasts')!;
  const warned = (): number => [...toasts().children].filter((t) => (t.textContent ?? '').includes('단면 위치를 읽지 못했습니다')).length;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어를 바꿀 때 받는 사전을 먼저(context316·names313과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await import('../../site/locales/en.json');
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openSample()).toBe(true);
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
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

  it('(가)(라) 패널 탭 오가기·패널 접기·단위 바꿈·언어 바꿈·다시 삼각화(곡면 품질) 뒤에도 거르기·펼친 줄·줄 수·숨긴 부품·고른 것(여러 개)·밀도·분해·단면이 남는다', async () => {
    const d0 = app.doc!;
    const [m0, m1, m2] = d0.scene.meshes.map((m) => m.id);
    expect([m0, m1, m2].every(Boolean)).toBe(true);
    // 값 넣기: 모두 펼치기 → 거르기 글(칸에 쳐 넣음 — 늦춤 뒤 문서에) → 부품 하나 숨김 → 둘 여러 개 고르기 → 밀도 → 분해 → 단면 X 위치 1(칸에 쳐서 Enter) → 「더 보기」로 늘린 줄 수
    panel().setTab('tree');
    await settle();
    [...root.querySelectorAll<HTMLButtonElement>('.tree-tools button')].find((b) => b.textContent === '모두 펼치기')!.click();
    await settle();
    const TEXT = '블록';
    const filter = q<HTMLInputElement>('.tree-filter')!;
    filter.value = TEXT;
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    await until('거르기 글이 문서에', () => app.doc!.treeFilter === TEXT);
    app.toggleInSelection([m0!]);
    app.hideSelection();
    app.toggleInSelection([m1!]);
    app.toggleInSelection([m2!]);
    app.setDensity(2500);
    app.setExplode(0.3);
    app.setSectionAxis('x');
    await until('단면 막대', () => !!q('.section-num') && q<HTMLElement>('.section-bar')?.hidden === false);
    const num = q<HTMLInputElement>('.section-num')!;
    num.focus();
    num.value = '1';
    enter(num);
    num.blur();
    app.doc!.treeLimit = 100_000;
    await settle();

    /** 남아야 하는 값(문서·코어·보이는 칸) */
    const kept = () => {
      const d = app.doc!;
      const s = app.viewer?.section;
      return {
        거르기: d.treeFilter,
        거르기칸: q<HTMLInputElement>('.tree-filter')?.value ?? '(칸 없음)',
        펼침: [...d.expanded].sort().join(','),
        줄수: d.treeLimit,
        숨김: [...d.vis.userHidden].sort().join(','),
        고른것: selectionItemIds(d).join(','),
        고른이름: d.items?.label ?? '',
        밀도: d.density,
        분해: d.explode,
        단면: s ? `${s.axis}:${Math.round(s.position * 1e6) / 1e6}` : '꺼짐',
        단면칸: q<HTMLInputElement>('.section-num')?.value ?? '(칸 없음)',
        탭: d.panelTab,
      };
    };
    const base = kept();
    const bad: string[] = [];
    const check = (flow: string): void => {
      const now = kept();
      for (const k of Object.keys(base) as (keyof typeof base)[]) if (now[k] !== base[k]) bad.push(`${flow}: ${k} ${JSON.stringify(base[k])} → ${JSON.stringify(now[k])}`);
    };
    // 넣은 값이 들어갔는지(시험 바탕)
    expect([base.거르기칸, base.숨김, base.고른것, base.밀도, base.분해, base.단면, base.단면칸, base.줄수]).toEqual([TEXT, m0, `${m1},${m2}`, 2500, 0.3, 'x:1', '1', 100_000]);

    // ① 패널 탭 오가기(속성 탭의 밀도 칸도 남은 값)
    panel().setTab('props');
    await settle();
    const density = q<HTMLInputElement>('.panel-body input.dlg-input')?.value;
    if (density !== '2.5') bad.push(`탭: 속성 탭 밀도 칸 ${JSON.stringify(density)}`);
    panel().setTab('tree');
    await settle();
    check('탭');
    // ② 패널 접기·펼치기(휴대폰 시트 닫고 다시 열기와 같은 길)
    app.togglePanel(false, false);
    await settle();
    app.togglePanel(true, false);
    await settle();
    check('패널');
    // ③ 단위 바꿈(인치 → 파일 단위 — 같은 위치가 그 단위 글로)
    const unit = app.displaySettings.unit;
    app.setDisplay({ unit: 'in' });
    await settle();
    app.setDisplay({ unit });
    await settle();
    check('단위');
    // ④ 언어 바꿈(영어 → 한국어 — 언어 목록은 site-kit이 붙인다)
    for (const code of ['en', 'ko']) {
      document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
      await until(code, () => document.documentElement.lang === code);
      await settle();
    }
    check('언어');
    // ⑤ 다시 삼각화(곡면 품질 바꿈 — 같은 파일을 다시 읽어 새 문서)
    app.setDisplay({ quality: 'fine' });
    await until('다시 삼각화', () => app.doc !== d0 && !app.loading);
    await settle();
    check('다시 삼각화');
    // (마) 일부러 잇지 않는 것: 삼각형 범위로 칠한 묶음(의미 PMI 면·간섭 쌍 — ranges)은 새 삼각형에서 범위가 달라 다시 삼각화가 잇지 않는다
    const scene = { scene: app.doc!.scene, ms: 1 } as unknown as ParseResult;
    const from: StepDoc = createDoc('s.stp', 1, scene);
    const to: StepDoc = createDoc('s.stp', 1, scene);
    from.items = { ids: [m1!, m2!], label: 'PMI', ranges: true } as StepDoc['items'];
    carryDocState(from, to);
    if (to.items) bad.push(`삼각형 범위 묶음을 이음: ${JSON.stringify(to.items)}`);
    expect(bad, bad.join('\n')).toEqual([]);
  }, 30_000);

  it('(나) 단면 위치 칸: Enter로 거절한 친 글은 칸에 남고(위치 그대로·경고), 되풀이 Enter는 다시 걸지 않으며, 떠날 때 change는 보이던 위치로(292차 (라)), 빈 칸은 앞 값으로 채운다', async () => {
    const unit = app.displaySettings.unit;
    // mm 문서를 인치로 보이면 1e308 in은 장면 단위로 바꾸며 Infinity — 받지 않는 수(269차)
    app.setDisplay({ unit: 'in' });
    app.setSectionAxis('x');
    await until('단면 막대', () => !!q('.section-num') && q<HTMLElement>('.section-bar')?.hidden === false);
    await settle();
    const num = q<HTMLInputElement>('.section-num')!;
    const pos = (): number | undefined => app.viewer?.section?.position;
    const p0 = pos();
    const shown = num.value;
    const got: unknown[] = [];
    try {
      num.focus();
      toasts().replaceChildren();
      num.value = '1e308';
      enter(num);
      got.push([num.value, pos() === p0, warned()]);
      toasts().replaceChildren();
      enter(num, true);
      got.push([num.value, warned()]);
      // 떠남: 남긴 글은 바뀐 글이라 브라우저가 떠날 때 change를 낸다 → 보이던 위치로
      toasts().replaceChildren();
      num.blur();
      num.dispatchEvent(new Event('change', { bubbles: true }));
      got.push([num.value === shown, pos() === p0, warned()]);
      // 브라우저가 읽지 못한 글(칸에는 친 글이 보이고 value는 빈 글·badInput — jsdom은 세우지 않아 그 칸만 가짜): Enter면 칸을 건드리지 않는다
      num.focus();
      toasts().replaceChildren();
      num.value = '';
      Object.defineProperty(num, 'validity', { configurable: true, value: { badInput: true } });
      enter(num);
      Reflect.deleteProperty(num, 'validity');
      got.push([num.value, pos() === p0, warned()]);
      // 빈 칸(친 글 없음): 앞 값으로 채운다
      toasts().replaceChildren();
      num.value = '';
      enter(num);
      got.push([num.value === shown, warned()]);
    } finally {
      Reflect.deleteProperty(num, 'validity');
      num.blur();
      app.setSectionAxis(null);
      app.setDisplay({ unit });
      await settle();
    }
    expect(got).toEqual([['1e308', true, 1], ['1e308', 0], [true, true, 1], ['', true, 1], [true, 1]]);
  }, 20_000);
});

// ───────────────────────── (B) 뒤 설치 한도·다시 하기(워크플로 글) ─────────────────────────

const FLOWS = ['deploy.yml', 'mobile-validation.yml'] as const;
const wf = (f: string): string => readFileSync(join(ROOT, '.github/workflows', f), 'utf8');
/** 뒤 설치 셸(NC 307차 꼴): 한 번 60초(최근 설치 가장 긴 9초 × 6 안팎)·한 번 다시, 마지막 rc를 audit.rc에(124 = 끊김) */
const script = (pkg: string): string =>
  `for n in 1 2; do timeout -k 5 60 npm install --prefix "$RUNNER_TEMP/mobile-audit" --no-package-lock --no-audit --no-fund ${pkg}; rc=$?; [ "$rc" = 0 ] && break; echo "install attempt $n: exit $rc (124 = timed out after 60 s)"; done; echo $rc > "$RUNNER_TEMP/bg/audit.rc"`;
const temps: string[] = [];

describe('318차 뒤 설치 한도·다시 하기(워크플로 글)', () => {
  afterAll(() => {
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('뒤 설치 줄 셋은 한 번 60초·한 번 다시·rc 파일 꼴(근거 주석 — 307차 NC #351), 기다림 단계는 두 번 끊김보다 길고 rc가 0이 아니면 실패, 셸은 갈래마다 맞는 rc·기록을 남긴다', () => {
    const bad: string[] = [];
    const lines: [string, string][] = [];
    for (const f of FLOWS) {
      const t = wf(f);
      const ls = t.split('\n');
      ls.forEach((ln, i) => {
        if (!ln.includes('mobile-audit') || !/^\s*nohup sh -c '/.test(ln)) return;
        const m = /^ +nohup sh -c '(.+)' > "\$RUNNER_TEMP\/bg\/audit\.log" 2>&1 &$/.exec(ln);
        const pkg = /--no-fund (\S+?);/.exec(ln)?.[1] ?? '?';
        lines.push([`${f}: ${pkg}`, m?.[1] ?? '']);
        if (m?.[1] !== script(pkg)) bad.push(`${f}:${i + 1} 뒤 설치 셸이 꼴이 아님: ${ln.trim().slice(0, 160)}`);
        if (!ls.slice(Math.max(0, i - 8), i).join('\n').includes('307차 NC #351 — 실행 47129596732')) bad.push(`${f}:${i + 1} 근거 주석(307차 NC #351 — 실행 47129596732)이 바로 위에 없음`);
      });
      // 뒤 설치를 띄우는 작업마다 기다림 단계: 두 번 끊김(60 + 5초씩)보다 긴 한도, audit.rc가 0이 아니면 실패
      const jobs = t.split(/\njobs:\n/)[1] ?? '';
      for (const m of jobs.matchAll(/^ {2}([a-z][a-z0-9_-]*):\n([\s\S]*?)(?=^ {2}[a-z][a-z0-9_-]*:\n|(?![\s\S]))/gm)) {
        if (!m[2]!.includes('--prefix "$RUNNER_TEMP/mobile-audit"')) continue;
        const wait = m[2]!.split(/\n(?= {6}- )/).find((s) => s.includes('until [ -e "$RUNNER_TEMP/bg/fonts.rc" ] && [ -e "$RUNNER_TEMP/bg/audit.rc" ]')) ?? '';
        const min = Number(/^ {8}timeout-minutes: (\d+)$/m.exec(wait)?.[1] ?? 0);
        if (!(min * 60 > 2 * (60 + 5))) bad.push(`${f} ${m[1]}: 기다림 단계 한도 ${min}분이 두 번 끊김(130초)보다 짧음`);
        if (!wait.includes('[ "$(cat "$RUNNER_TEMP/bg/audit.rc")" = 0 ]')) bad.push(`${f} ${m[1]}: 기다림 단계가 audit.rc를 보지 않음`);
      }
    }
    expect(lines.map(([k]) => k)).toEqual(['deploy.yml: lighthouse@13.5.0', 'mobile-validation.yml: lighthouse@13.5.0', 'mobile-validation.yml: @playwright/cli@0.1.25']);
    expect(bad, bad.join('\n')).toEqual([]);

    // 셸 갈래(가짜 timeout — 인자를 적고 FAKE_RCS의 n번째 값으로 끝남, 가짜 npm은 부르면 99): 첫 번 성공·끊김 뒤 성공·두 번 끊김·두 번 실패
    const dir = mkdtempSync(join(tmpdir(), 'step-install318-'));
    temps.push(dir);
    mkdirSync(join(dir, 'bg'));
    writeFileSync(join(dir, 'timeout'), ['#!/bin/sh', 'n=$(($(cat "$FAKE_DIR/count") + 1))', 'echo "$n" > "$FAKE_DIR/count"', 'echo "$*" >> "$FAKE_DIR/calls"', 'set -- $FAKE_RCS', 'shift $((n - 1))', 'exit "$1"', ''].join('\n'), { mode: 0o755 });
    writeFileSync(join(dir, 'npm'), ['#!/bin/sh', 'exit 99', ''].join('\n'), { mode: 0o755 });
    const run = (sh: string, rcs: string): string => {
      writeFileSync(join(dir, 'count'), '0');
      writeFileSync(join(dir, 'calls'), '');
      rmSync(join(dir, 'bg/audit.rc'), { force: true });
      const r = spawnSync('sh', ['-c', sh], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH ?? ''}`, RUNNER_TEMP: dir, FAKE_DIR: dir, FAKE_RCS: rcs }, timeout: 20_000 });
      const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').filter(Boolean);
      const rc = readFileSync(join(dir, 'bg/audit.rc'), 'utf8').trim();
      return `${r.status} rc ${rc} · 부름 ${calls.length} · ${r.stdout.trim().split('\n').filter(Boolean).join(' / ')} · ${calls[0]?.replace(dir, '$T') ?? ''}`;
    };
    const A1 = 'install attempt 1: exit 124 (124 = timed out after 60 s)';
    const A2 = 'install attempt 2: exit 124 (124 = timed out after 60 s)';
    for (const [k, sh] of lines) {
      if (bad.length) break;
      const pkg = k.split(': ')[1];
      const call = `-k 5 60 npm install --prefix $T/mobile-audit --no-package-lock --no-audit --no-fund ${pkg}`;
      expect([run(sh, '0'), run(sh, '124 0'), run(sh, '124 124'), run(sh, '1 1')], k).toEqual([
        `0 rc 0 · 부름 1 ·  · ${call}`,
        `0 rc 0 · 부름 2 · ${A1} · ${call}`,
        `0 rc 124 · 부름 2 · ${A1} / ${A2} · ${call}`,
        `0 rc 1 · 부름 2 · install attempt 1: exit 1 (124 = timed out after 60 s) / install attempt 2: exit 1 (124 = timed out after 60 s) · ${call}`,
      ]);
    }
  });
});
