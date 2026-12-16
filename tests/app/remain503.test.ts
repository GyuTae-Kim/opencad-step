/**
 * 503차(README 남은 일 497차 「남음」 열여섯째~열여덟째 — 근거로 풂, 가드 + 고침 하나):
 * ① 331차 줄(위치 — WCAG 2.4.8 AAA): 좁은 화면 제목 막대 파일 이름·휴대폰 그리기 모드·몸체 일부 고른 줄·저장된 보기 이름은 풀림 — 같음.
 *   근거 Understanding 2.4.8 「Information about the user's location within a set of web pages is available」 — 늘 보일 것을 요구하지 않고,
 *   충분 기법(G65 빵 부스러기·G63·G128·ARIA26·G127)은 여럿 가운데 하나. 지키는 것: 모델 트리 줄 깊이(aria-level)·속성 탭 「경로」 줄(location331이 나머지).
 *   카드·상태 줄 빵 부스러기 줄(새 칸)은 결정(12-11 — 2.4.8은 AAA, WCAG 2.2 5.2.1 Note 2 · 경로는 이미 위 두 자리로 닿음).
 * ② 332차 줄(시간 — 2.2.6 AAA로 감사했지만 같은 알림이 2.2.1 A에 걸림): 지운 최근 문서를 되살리는 길은 그 알림의 「되돌리기」뿐이다.
 *   Understanding 2.2.1 「If the user has no other means of discovering the same information (or performing the same function), then each message would need
 *   to meet this success criterion」 — 올림·초점·숨은 탭 멈춤(160·283차)은 끄기·고치기·늘이기(「warned before time expires」) 어느 것도 아니라 10초가 다름.
 *   고침(가장 작은 꼴): 되돌리기 알림 시간을 20시간 넘게(「20 Hour Exception: The time limit is longer than 20 hours」 — 문맥 잃음 안내 LOST_MS와 같은 24시간,
 *   setTimeout 한도 안). ✕·되돌리기·알림 칸 한도 셋(사건으로 닫힘)은 그대로 — 실제 앱 시간은 undo314 (나)·expiry332 (다)가 셈.
 *   persist()를 부르지 않는 것은 풀림 — 같음: web.dev 「Only request that critical site data is marked as persistent」 — 최근 문서는 사용자 디스크 파일의 사본.
 * ③ 333차 줄(도움 — 3.3.5 AAA): 「소수 자리」·모델 트리 거르기 칸은 풀림 — 같음(Understanding 3.3.5 「Context-sensitive help only needs to be provided when
 *   the label is not sufficient」 · 「Clear labels can act as context-sensitive help」 — 이름이 할 일을 다 말함). 분해 거리 성분 꼴·풍선 글뿐인 풀이는
 *   결정(12-11 — 3.3.5는 AAA, 5.2.1 Note 2 · title은 권고 기법 H89 — 502차 ① 결정과 같은 꼴).
 * src/app의 app.ts·recent.ts·treeview.ts·partinfo.ts·panel.ts를 소스 글로 읽는다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
/** 주석 줄(//·/*·*)을 뺀 코드 글 */
const code = (p: string): string => readFileSync(join(ROOT, p), 'utf8').replace(/^\s*(?:\/\/|\/?\*).*$/gm, '');
const count = (p: string, re: RegExp): number => [...code(p).matchAll(new RegExp(re.source, 'g'))].length;

const APP = 'src/app/app.ts';
const H = 60 * 60 * 1000;

/** 근거가 기대는 지금 동작(소스 글): [무엇, 파일, 꼴, 수] */
const GUARDS: [string, string, RegExp, number][] = [
  ['① 모델 트리 줄 깊이 — aria-level', 'src/app/treeview.ts', /'aria-level': String\(r\.depth \+ 1\)/, 1],
  ['① 속성 탭 「경로」 줄(조립 › 하위 조립 › 부품)', 'src/app/partinfo.ts', /if \(path\.length > 1\) rows\.push\(\{ k: '경로', v: pathText\(path, file\), vData: true, full: pathText\(path\) \}\);/, 1],
  ['② 되돌리기 알림 시간 상수 — 24시간', APP, /const RECENT_UNDO_MS = 24 \* 60 \* 60 \* 1000;/, 1],
  ['② 되돌리기 알림이 그 상수를 씀', APP, /'최근 문서를 모두 지웠습니다\.', 'info', RECENT_UNDO_MS, \{ label: '되돌리기', run: \(\) => void undo\(\)\.then\(\(\) => this\.refreshRecent\(\)\) \}\)/, 1],
  ['② 옛 10초 되돌리기 알림 0', APP, /10_000, \{ label: '되돌리기'/, 0],
  ['② 첫 화면 app.ts가 gpucontext LOST_MS를 끌어오지 않음', APP, /LOST_MS/, 0],
  ['② persist() 부름 0(app.ts)', APP, /\.persist\(/, 0],
  ['② persist() 부름 0(recent.ts)', 'src/app/recent.ts', /\.persist\(/, 0],
  ['③ 표시 설정 「소수 자리」 칸 이름', APP, /'소수 자리',/, 1],
  ['③ 모델 트리 거르기 칸 — 보이는 자리 글 = 이름', 'src/app/panel.ts', /placeholder: tip,\s*'aria-label': tip,/, 1],
];

describe('503차: 위치·시간·도움 남은 것 — 근거로 풂(가드)과 되돌리기 알림 20시간 넘음(2.2.1 20 Hour Exception)', () => {
  it.each(GUARDS)('%s', (_what, file, re, n) => {
    expect(count(file, re)).toBe(n);
  });

  it('② 되돌리기 알림 시간은 20시간보다 길고 setTimeout 한도(2^31 − 1 ms) 안', () => {
    const m = /const RECENT_UNDO_MS = ([\d ]+(?:\* [\d ]+)*);/.exec(code(APP));
    const ms = (m?.[1] ?? '0').split('*').reduce((a, b) => a * Number(b.trim()), 1);
    expect(ms).toBeGreaterThan(20 * H);
    expect(ms).toBeLessThanOrEqual(2 ** 31 - 1);
  });

  it('셈이 헛돌지 않는다 — 없는 꼴은 0', () => {
    expect(count(APP, /no-such-undo-toast/)).toBe(0);
    expect(code(APP).length).toBeGreaterThan(100_000);
  });
});
