// @vitest-environment jsdom
/**
 * 463차(267차에 보고 둔 것 — 알림 틀림): 간섭 검사 워커가 말없이 죽으면(워커 쪽 messageerror → id 0 빈 오류, 이쪽 messageerror, 까닭 글 없는 ErrorEvent)
 * 해석 워커(client.ts broken — 「해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)」)와 같은 꼴로 「검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)」를 낸다.
 * 전에는 「검사 워커가 멈췄습니다」뿐이라 같은 꼴 두 워커의 알림이 달랐고, 사용자는 다시 눌러야 할지 다른 탭을 닫아야 할지 알 수 없었다.
 * - 1부 동작: StepApp.prototype.runInterference를 가짜 this(문서·뷰어·패널·알림·조각 알림)와 가짜 Worker로 부른다 — 말없이 죽는 길 셋은 새 글,
 *   대조: 까닭 글 있는 ErrorEvent·워커가 보낸 메모리 꼴 오류는 failReason 글 그대로, 까닭 글 없는 Event(워커 파일을 받지 못함 — 301차)는 받지 못한 조각 알림 그대로.
 * - 2부 사전: 새 원문은 네 사전에 있고 번역층이 옮겨 한글이 남지 않으며 같은 언어 다른 원문과 값이 겹치지 않는다. 옛 원문 열쇠는 뺐다(앱 쓰는 곳 0).
 * - 3부 소스 글: app.ts에 옛 원문 리터럴 0·새 원문 한 곳, 해석 워커 원문과 괄호 조각이 같다.
 * ci-guard 5번: 앱을 세우지 않아 기다리지 않는 조각 받기 0. 13번: 기다림 0(가짜 Worker 처리기를 바로 부름). 18·19번: 가짜 this는 시계를 걸지 않고
 * 전역 Worker는 파일 끝에 되돌린다. 15번: 숨은 방향 글자 0.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogs, translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { checkMeshes } from '../../src/app/viewerkit';

const ROOT = join(__dirname, '../..');
const APP = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');
const CLIENT = readFileSync(join(ROOT, 'src/app/client.ts'), 'utf8');
/** 463차 새 원문(해석 워커와 같은 꼴) */
const NEW = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
/** 옛 원문(까닭 짐작 없음) */
const OLD = '검사 워커가 멈췄습니다';
/** 해석 워커 원문(client.ts broken) */
const PARSE = '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
/** 단계를 가리지 않는 메모리 글(protocol.ts failReason) */
const MEMORY_ANY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';
/** 받지 못한 간섭 검사 조각 알림(301차 — app.ts fail) */
const GONE = '간섭 검사 기능을 받지 못했습니다.';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const CAT = catalogs as unknown as Record<string, Record<string, string>>;

/** 가짜 Worker: 앱이 단 처리기를 시험이 바로 부른다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: Event) => void) | null = null;
  posted: unknown[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: unknown): void {
    this.posted.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
}

beforeAll(() => {
  vi.stubGlobal('Worker', FakeWorker);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

type Kill = (w: FakeWorker, id: number) => void;

/** 검사를 시작하고 kill로 워커를 끝낸 뒤 간섭 상태·알림·조각 알림·워커 버림을 돌려준다 */
function run(kill: Kill): unknown[] {
  const toasts: string[] = [];
  const gone: string[] = [];
  const self = {
    doc: {
      scene: { meshes: [{ id: 'a463', positions: new Float32Array(9) }, { id: 'b463', positions: new Float32Array(9) }] },
      interference: undefined as unknown,
    },
    viewer: { isVisible: () => true },
    // 546차: 워커에 보낼 그물은 나눠 받는 조각(viewerkit)이 만든다 — 앱에서는 문서가 열려 있으면 늘 받아져 있다
    ent: { checkMeshes },
    panel: { onInterference: () => undefined },
    toast: (m: string) => void toasts.push(m),
    fail: (m: string) => () => void gone.push(m),
    checkWorker: null as FakeWorker | null,
    checkSeq: 0,
  };
  (StepApp.prototype.runInterference as unknown as (this: unknown) => void).call(self);
  const w = FakeWorker.made[FakeWorker.made.length - 1]!;
  kill(w, (w.posted[0] as { id: number }).id);
  return [self.doc.interference, toasts, gone, w.terminated, self.checkWorker];
}

const stopped = (error: string) => ({ running: false, done: 0, total: 0, error });

/** 죽는 길 — 이름 · 일으키기 · 간섭 상태(undefined = 거둠) · 받지 못한 조각 알림 */
const DEATHS: [string, Kill, unknown, string[]][] = [
  ['말없이: 워커 쪽 messageerror(id 0 빈 오류 — check.worker.ts)', (w) => w.onmessage!({ data: { id: 0, type: 'error', message: '' } }), stopped(NEW), []],
  ['말없이: 이쪽 messageerror(결과를 풀지 못함)', (w) => w.onmessageerror!(new Event('messageerror')), stopped(NEW), []],
  ['말없이: 까닭 글 없는 ErrorEvent', (w) => w.onerror!(new ErrorEvent('error', { message: '', cancelable: true })), stopped(NEW), []],
  ['대조: 까닭 글 있는 ErrorEvent(메모리 꼴)', (w) => w.onerror!(new ErrorEvent('error', { message: 'Uncaught RangeError: Array buffer allocation failed', cancelable: true })), stopped(MEMORY_ANY), []],
  ['대조: 워커가 보낸 메모리 꼴 오류(제 검사 번호)', (w, id) => w.onmessage!({ data: { id, type: 'error', message: 'Array buffer allocation failed' } }), stopped(MEMORY_ANY), []],
  ['대조: 까닭 글 없는 Event(워커 파일을 받지 못함 — 301차)', (w) => w.onerror!(new Event('error', { cancelable: true })), undefined, [GONE]],
];

describe('463차 1부: 간섭 검사 워커가 말없이 죽으면 해석 워커와 같은 꼴의 메모리 짐작 글(가짜 this·가짜 Worker)', () => {
  it.each(DEATHS)('%s', (_name, kill, state, gone) => {
    expect(run(kill)).toEqual([state, [], gone, true, null]);
  });
});

describe('463차 2부: 사전', () => {
  it('새 원문은 네 사전에 있고 번역층이 옮겨 한글이 남지 않으며, 같은 언어 다른 원문과 값이 겹치지 않고, 옛 원문 열쇠는 없다', () => {
    const bad: string[] = [];
    for (const l of LANGS) {
      const cat = CAT[l]!;
      const t = translate(NEW, l);
      if (!cat[NEW] || t !== cat[NEW] || /[가-힣]/.test(t)) bad.push(`${l}: ${NEW} → ${t}`);
      const twins = Object.keys(cat).filter((k) => k !== NEW && cat[NEW] !== undefined && cat[k] === cat[NEW]);
      if (twins.length) bad.push(`${l}: 값이 다른 원문과 같음 — ${twins.join(' / ')}`);
      if (OLD in cat) bad.push(`${l}: 옛 열쇠 「${OLD}」가 남음`);
    }
    expect(bad).toEqual([]);
  });
});

describe('463차 3부: 소스 글', () => {
  it('app.ts에 옛 원문 리터럴 0·새 원문 한 곳, client.ts 해석 워커 원문 한 곳 — 괄호 조각(까닭 짐작)이 같다', () => {
    const lit = (src: string, s: string): number => src.split(`'${s}'`).length - 1;
    expect([lit(APP, OLD), lit(APP, NEW), lit(CLIENT, PARSE), NEW.slice(NEW.indexOf('(')) === PARSE.slice(PARSE.indexOf('('))]).toEqual([0, 1, 1, true]);
  });
});
