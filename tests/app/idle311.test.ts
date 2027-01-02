// @vitest-environment jsdom
/**
 * 311차(재발 막기): 가만히 있을 때 일 감사(배터리·발열) — 휴대폰 사용자는 모델을 연 채 휴대폰을 내려놓거나 회의 중 화면을 켜 둔다. 그동안 입력이 없는데도
 * 앱이 화면을 다시 그리거나 시계를 돌리면 배터리가 닳고 기기가 뜨거워진다(리드가 적어 둔 기준). (가) 모델이 열린 채 입력이 없을 때 앱의 그리기 고리(rAF 되풀이)·
 * setInterval·되풀이 setTimeout이 멈추는지, (나) 앱이 코어에 다시 그리기를 거듭 요청하는 자리(코어 Viewer3d의 private invalidate — 앱은 set 계열·flyTo·알림 안에서만)가
 * 일이 끝난 뒤 남지 않는지, (다) 일이 끝난 뒤·알림이 닫힌 뒤 고리·시계가 남지 않는지와 움직이는 동안 보이지 않는 것을 그림마다 건드리지 않는지,
 * (라) 가만히 있을 때 해석 워커가 일하지 않는지(주기 메시지·폴링 0). (마) 탭 숨김은 283차 규칙(hiddentab283이 덮음 — 다시 판정하지 않음). 코어 안 그리기 고리는
 * 셈 밖(아래 2부가 코어 그리기 요청 수도 세어 코어 몫을 가린다), site-kit은 새 판 확인이 탭이 다시 보일 때만이라 시계 0.
 * - 1부 소스 글: 고리·시계 자리 표(SITES — rAF 12·setTimeout 16·requestIdleCallback 1, setInterval 0)가 파일마다 셈과 같고 자리마다 멈춤 길(한 번·지움·끝 조건)
 *   근거 원문이 있는지, 코어 카메라 알림 안의 앱 일은 단면 손잡이 자리 하나이고 311차 고침(F1 — 손잡이 점이 없으면 캔버스 크기를 읽지 않고 이미 숨은 손잡이에
 *   쓰지 않음)이 있는지.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — contextlost297 꼴): 예제를 연 뒤 가짜 시계
 *   (setTimeout·setInterval·rAF·performance)로 분해·단면·측정·카메라(flyTo)·알림을 한 번씩 하고 끝내거나(가)~(라), 켠 채 두고 가만히 60초를 흘려 새로 거는
 *   rAF·시계(건 자리 — 앱·코어·그 밖)·워커 메시지·코어 그리기 요청(invalidate)·남은 시계를 센다. 카메라가 움직이는 동안(단면 없음) 숨은 요소에 생긴 DOM 바뀜과
 *   단면 막대가 읽은 캔버스 크기도 센다(다). 시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 가짜 시계·마감 안 DOM 조용함(settle). 18·19번: 가짜 시계·바꾼 전역·
 *   코어 원형 감쌈·캔버스 크기 엿보기·localStorage는 시험마다 finally와 파일 끝에서 되돌린다. 12·17번: src를 소스 글로 읽는다(아래 파일을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(hiddentab283·clockjump264와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 파일마다 맞는 수(0은 뺌) */
const count = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`))?.length ?? 0]).filter(([, n]) => n > 0));

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const SECT = 'src/app/sectionbar.ts';

/** 고리·시계 자리 하나: 종류마다 그 파일의 부름 수(n), 언제 걸고(start) 무엇으로 멈추는지(stop), 가만히 있을 때(idle), 멈춤 길 근거 원문(proof — 그 파일 코드에) */
interface Site {
  id: string;
  file: string;
  kind: 'requestAnimationFrame' | 'setTimeout' | 'requestIdleCallback';
  n: number;
  start: string;
  stop: string;
  /** 374차: 하루 한 번 — 문서 없이 시작 화면을 켜 둔 동안만 다음 0시에 다시 건다(최근 문서 때 글) */
  idle: '한 번' | '일 중 되풀이' | '사건마다 다시 셈' | '하루 한 번';
  proof: RegExp[];
}
const SITES: Site[] = [
  { id: 'R1', file: APP, kind: 'requestAnimationFrame', n: 1, start: '질량 속성 맡기 — 화면에 올리는 중이면 다음 그림 뒤 100 ms에 다시 봄', stop: '올리기 끝(upload null)·다른 문서·적분 끝', idle: '일 중 되풀이', proof: [/if \(this\.doc !== doc \|\| doc\.props\.state !== 'running'\) return;\s*if \(this\.upload !== null\) \{\s*requestAnimationFrame\(\(\) => setTimeout\(go, 100\)\);\s*return;/] },
  { id: 'T1', file: APP, kind: 'setTimeout', n: 1, start: 'R1과 같은 줄', stop: 'R1과 같음', idle: '일 중 되풀이', proof: [/requestAnimationFrame\(\(\) => setTimeout\(go, 100\)\);/] },
  { id: 'R2', file: APP, kind: 'requestAnimationFrame', n: 1, start: '문서를 보인 뒤 질량 속성 맡기 시작', stop: '한 번', idle: '한 번', proof: [/requestAnimationFrame\(\(\) => setTimeout\(go, 0\)\);/] },
  { id: 'T2', file: APP, kind: 'setTimeout', n: 1, start: 'R2와 같은 줄', stop: '한 번', idle: '한 번', proof: [/requestAnimationFrame\(\(\) => setTimeout\(go, 0\)\);/] },
  { id: 'R3', file: APP, kind: 'requestAnimationFrame', n: 2, start: '새 문서 — 두 그림 뒤 맞춰 보기·홈 뷰·보기 링크', stop: '한 번', idle: '한 번', proof: [/requestAnimationFrame\(\(\) =>\s*requestAnimationFrame\(\(\) => \{\s*this\.viewer\?\.fit\(false\);/] },
  { id: 'R4', file: APP, kind: 'requestAnimationFrame', n: 1, start: '측정 잠금 상태 열쇠가 바뀔 때만', stop: '한 번(→ nextFrame)', idle: '한 번', proof: [/if \(key === this\.lockKey\) return;[\s\S]{0,200}?if \(on\) requestAnimationFrame\(\(\) => this\.scheduleHoverSnap\(\)\);/] },
  { id: 'R5', file: APP, kind: 'requestAnimationFrame', n: 2, start: '좁은 화면 패널 여닫기 뒤 맞춰 보기', stop: '한 번', idle: '한 번', proof: [/if \(fit && this\.narrow\?\.matches && this\.viewer\) requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => this\.viewer\?\.fit\(false\)\)\);/] },
  { id: 'R6', file: APP, kind: 'requestAnimationFrame', n: 1, start: '덮개 글 그릴 틈(nextPaint)', stop: '한 번', idle: '한 번', proof: [/return new Promise\(\(r\) => requestAnimationFrame\(\(\) => setTimeout\(r, 0\)\)\);/] },
  { id: 'T3', file: APP, kind: 'setTimeout', n: 1, start: 'R6과 같은 줄', stop: '한 번', idle: '한 번', proof: [/return new Promise\(\(r\) => requestAnimationFrame\(\(\) => setTimeout\(r, 0\)\)\);/] },
  { id: 'T4', file: APP, kind: 'setTimeout', n: 1, start: '내려받기 주소 거두기', stop: '한 번', idle: '한 번', proof: [/setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/] },
  { id: 'T5', file: APP, kind: 'setTimeout', n: 1, start: '시작 — 해석 워커 미리 띄우기(requestIdleCallback 없을 때)', stop: '한 번', idle: '한 번', proof: [/if \(idle\) idle\(warm, \{ timeout: 2000 \}\);\s*else setTimeout\(warm, 500\);/] },
  { id: 'I1', file: APP, kind: 'requestIdleCallback', n: 1, start: 'T5와 같은 일', stop: '한 번', idle: '한 번', proof: [/if \(idle\) idle\(warm, \{ timeout: 2000 \}\);/] },
  { id: 'T16', file: APP, kind: 'setTimeout', n: 1, start: '374차 — 최근 문서 목록을 그릴 때 다음 0시 1초 뒤(그 자리 때 글 다시 쓰기)', stop: '다시 그리면 앞 것을 지움·빈 목록은 걸지 않음·울릴 때 시작 화면이 숨었으면(문서를 연 뒤) 다시 걸지 않음', idle: '하루 한 번', proof: [/clearTimeout\(this\.recentDay\);\s*if \(!rows\.length\) return;\s*this\.recentDay = setTimeout\(\(\) => \{\s*if \(this\.startEl\.hidden\) return;/, /this\.recentDayTurn\(rows, at\);\s*\}, untilNextDay\(now\) \+ 1000\);/] },
  { id: 'T6', file: DOM, kind: 'setTimeout', n: 1, start: '알림 띄움 — 올림·초점·탭 숨김이면 멈추고 그 사건 뒤 처음 시간', stop: '닫힘·한도·떼기(offVisible — 시계와 숨김 듣개를 함께)', idle: '사건마다 다시 셈', proof: [/timer = over \|\| inside \|\| document\.hidden \? undefined : setTimeout\(close, ms\);/, /offVisible\.set\(t, \(\) => \(clearTimeout\(timer\), document\.removeEventListener\('visibilitychange', arm\)\)\);/] },
  { id: 'R7', file: DOM, kind: 'requestAnimationFrame', n: 1, start: '다음 그림에 한 번(nextFrame — 앞 예약을 지움)', stop: '한 번', idle: '한 번', proof: [/if \(prev\) cancelAnimationFrame\(prev\);\s*return requestAnimationFrame\(cb\);/] },
  { id: 'R8', file: DOM, kind: 'requestAnimationFrame', n: 1, start: '알림 칸 마디를 한 번 그린 뒤 알림(hearLate)', stop: '한 번(이미 aria-hidden이면 걸지 않음)', idle: '한 번', proof: [/if \(!e\.hasAttribute\('aria-hidden'\)\) \{\s*e\.setAttribute\('aria-hidden', 'true'\);\s*requestAnimationFrame\(\(\) => setTimeout\(\(\) => e\.removeAttribute\('aria-hidden'\)\)\);/] },
  { id: 'T7', file: DOM, kind: 'setTimeout', n: 1, start: 'R8과 같은 줄', stop: '한 번', idle: '한 번', proof: [/requestAnimationFrame\(\(\) => setTimeout\(\(\) => e\.removeAttribute\('aria-hidden'\)\)\);/] },
  { id: 'R9', file: 'src/app/keysnap.ts', kind: 'requestAnimationFrame', n: 1, start: '화살표 잠금 키(되풀이 키는 건너뜀)', stop: '한 번', idle: '한 번', proof: [/if \(e\.repeat\) return true;[\s\S]{0,200}?requestAnimationFrame\(\(\) => \{\s*if \(lead\) live\.textContent = lead;\s*lead = '';\s*\}\);/] },
  { id: 'R10', file: 'src/app/treeview.ts', kind: 'requestAnimationFrame', n: 1, start: '모델 트리 굴림(그림마다 하나로 묶음)', stop: '한 번·dispose가 지움', idle: '한 번', proof: [/this\.raf \|\|= requestAnimationFrame\(\(\) => \{\s*this\.raf = 0;/, /cancelAnimationFrame\(this\.raf\);/] },
  { id: 'T8', file: 'src/app/treeview.ts', kind: 'setTimeout', n: 1, start: '나무 줄 길게 누름', stop: '떼기·움직임·다른 누름(dropHold)', idle: '한 번', proof: [/p\.timer = setTimeout\(\(\) => \{/, /clearTimeout\(hold\.timer\);/] },
  { id: 'T9', file: 'src/app/aim.ts', kind: 'setTimeout', n: 2, start: '3D 보기 길게 누름(정밀 조준·작업 메뉴)', stop: '떼기·둘째 손가락(stopTimer)', idle: '한 번', proof: [/this\.timer = setTimeout\(\(\) => this\.start\(id\), AIM_HOLD_MS\);/, /this\.timer = setTimeout\(\(\) => this\.hold\(id\), HOLD_MENU_MS\);/, /clearTimeout\(this\.timer\);\s*this\.timer = null;/] },
  { id: 'T10', file: 'src/app/entpick.ts', kind: 'setTimeout', n: 1, start: '개체 측정 나눠 돌리기 쉼(MessageChannel 없을 때)', stop: '일 끝·취소', idle: '일 중 되풀이', proof: [/if \(typeof MessageChannel !== 'function'\) return void setTimeout\(res, 0\);/] },
  { id: 'T11', file: 'src/app/exactbound.ts', kind: 'setTimeout', n: 1, start: '시간 조각(정확 경계·오목 판정)', stop: '끝(r.done)·cancel(stopped·clearTimeout)', idle: '일 중 되풀이', proof: [/if \(r\.done\) \{\s*note\(t0\);\s*resolve\(r\.value\);\s*return;/, /timer = setTimeout\(step, 0\);/, /stopped = true;\s*clearTimeout\(timer\);/] },
  { id: 'T12', file: 'src/app/keynav.ts', kind: 'setTimeout', n: 1, start: '초점 잃음 되찾기(다음 차례)', stop: '한 번', idle: '한 번', proof: [/if \(!bar\) return;\s*setTimeout\(\(\) => \{/] },
  { id: 'T13', file: 'src/app/panel.ts', kind: 'setTimeout', n: 1, start: '나무 거르기 칸 입력(늦춤)', stop: '한 번(앞 것을 지움)', idle: '한 번', proof: [/clearTimeout\(this\.filterTimer\);\s*this\.filterTimer = window\.setTimeout\(\(\) => \{/] },
  { id: 'T14', file: 'src/app/resize.ts', kind: 'setTimeout', n: 1, start: '패널 손잡이 한 번·두 번 누르기 가르기', stop: '한 번·stopTap', idle: '한 번', proof: [/this\.tap = setTimeout\(\(\) => \{\s*this\.tap = null;/, /if \(t !== null\) clearTimeout\(t\);/] },
  { id: 'T15', file: 'src/worker/parse.worker.ts', kind: 'setTimeout', n: 1, start: '해석·질량 속성 적분 조각 사이 쉼(워커 안)', stop: '적분 끝(finished — props 비움)·새 해석', idle: '일 중 되풀이', proof: [/const pause = \(\) => new Promise<void>\(\(r\) => setTimeout\(r, 0\)\);/, /if \(finished\) \{\s*if \(props === entry\) props = null;/] },
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 내려받기·ZIP 저장마다 임시 주소 거두기 한 번(앱 내려받기와 같은 꼴)
  // 622차: 이어 움직이는 동안의 틈을 쉬어 가며 찾음
  { id: 'T25', file: 'src/worker/move.worker.ts', kind: 'setTimeout', n: 1, start: '이어 움직이는 동안 가까워지는 틈 — 100 ms마다 쉼(워커 안)', stop: '다 찾음(r.done) · 틈이나 기구가 바뀜(turn)', idle: '일 중 되풀이', proof: [/await new Promise\(\(ok\) => setTimeout\(ok, 0\)\);\s*if \(mine !== turn\) return;/] },
  { id: 'T17', file: 'src/convert/tool.ts', kind: 'setTimeout', n: 1, start: 'STEP STL 변환 쪽 내려받기 임시 주소 거두기', stop: '한 번(4초 뒤 거둠)', idle: '한 번', proof: [/setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/] },
  // 규격 부품 CAD 쪽(앱 밖 다른 쪽): STEP·DXF 받기마다 임시 주소 거두기 한 번(STEP STL 변환 쪽 T17과 같은 꼴)
  { id: 'T20', file: 'src/parts/page.ts', kind: 'setTimeout', n: 1, start: '규격 부품 CAD 쪽 내려받기 임시 주소 거두기', stop: '한 번(4초 뒤 거둠)', idle: '한 번', proof: [/setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/] },
  // 491차: 그래픽 문맥을 잃을 때마다 10초 시계 하나(되찾지 못했으면 할 일 안내) — 되찾음·다음 잃음·듣기 풂이 지운다(dropHint, stuckcontext491)
  { id: 'T21', file: 'src/app/gpucontext.ts', kind: 'setTimeout', n: 1, start: '문맥 잃음 — 10초 뒤 할 일 안내', stop: '한 번(울림)·되찾음·다음 잃음·풂(dropHint의 clearTimeout)', idle: '한 번', proof: [/hintTimer = setTimeout\(\(\) => \{/, /const dropHint = \(\): void => \{\s*clearTimeout\(hintTimer\);/] },
  // 560차: 3D 구멍 번호를 켠 동안 카메라가 바뀔 때마다 앞 것을 지우고 다시 — 멈추고 160 ms 뒤 한 번. 다시 그려도 카메라는 그대로라 되풀이하지 않는다
  { id: 'T22', file: 'src/app/holesview.ts', kind: 'setTimeout', n: 1, start: '구멍 번호를 켠 동안 카메라 바뀜', stop: '한 번(앞 것을 지움)·번호 끄기·결과 지우기', idle: '한 번', proof: [/if \(!states\.get\(d\)\?\.tags && !d\.inspect\?\.tagged && !d\.stack\?\.tagged && !d\.bend\?\.tagged && !d\.weld\?\.tagged && !d\.mill\?\.tagged && !d\.wrench\?\.tagged && !d\.lens\?\.tagged && !d\.torch\?\.tagged && !d\.lift\?\.tagged && !d\.drain\?\.tagged && !d\.pack\?\.tagged && !d\.coat\?\.tagged && !d\.hose\?\.tagged\) return;\s*clearTimeout\(settle\);\s*settle = window\.setTimeout\(redraw, 160\);/] },
  // 562차: 투영도 저장마다 0.4초 시계 하나(오래 걸리면 진행 알림) — 끝나거나 멈추면 지운다
  { id: 'T23', file: 'src/app/projectrun.ts', kind: 'setTimeout', n: 1, start: '투영도 저장 — 0.4초 뒤 진행 알림(584차: 조립 차례의 쪽이 많아 물었으면 답한 뒤 다시)', stop: '한 번(울림)·셈 끝·멈추기·묻기(hush의 clearTimeout)', idle: '한 번', proof: [/timer = setTimeout\(\(\) => \{/, /const hush = \(\): void => \{\s*clearTimeout\(timer\);/, /off = true;\s*hush\(\);/] },
  // 570차: 차이 보고서의 글자를 25개 그릴 때마다 한 번 쉼 — 저장할 때만 돌고 글자가 끝나면 그친다
  { id: 'T24', file: 'src/app/comparepaper.ts', kind: 'setTimeout', n: 1, start: '차이 보고서 — 글자를 그리는 사이 쉼', stop: '한 번(글자가 끝나면 그침)', idle: '한 번', proof: [/new Promise\(\(ok\) => setTimeout\(ok\)\);/] },
];

/** 311차 고침 줄(F1 — sectionbar.ts place) */
const F1_NEW = /if \(!hd \|\| hd\.x < 0 \|\| hd\.y < 0 \|\| hd\.x > v!\.canvas\.clientWidth \|\| hd\.y > v!\.canvas\.clientHeight\) \{\s*if \(!this\.handle\.hidden\) this\.handle\.hidden = true;\s*return;\s*\}/;
const F1_OLD = /const w = v\?\.canvas\.clientWidth \?\? 0;/;

// ───────────────────────── 1부: 소스 글 ─────────────────────────

describe('311차 감사 표(소스 글): 고리·시계 자리마다 멈춤 길', () => {
  it('rAF 12·setTimeout 23(STEP STL 변환 쪽·규격 부품 CAD 쪽 하나씩 더함, 491차 문맥 10초 안내 하나, 560차 구멍 번호 하나, 562차 투영도 하나, 570차 차이 보고서 하나)·requestIdleCallback 1이 표(SITES)와 파일마다 같고 setInterval 0, 자리마다 멈춤 길 근거가 있으며 가만히 있을 때 스스로 다시 거는 자리는 「일 중 되풀이」 넷과 「하루 한 번」(374차 — 시작 화면 최근 문서 0시) 하나뿐', () => {
    const off: string[] = [];
    for (const kind of ['requestAnimationFrame', 'setTimeout', 'requestIdleCallback'] as const) {
      const want: Record<string, number> = {};
      for (const s of SITES.filter((x) => x.kind === kind)) want[s.file] = (want[s.file] ?? 0) + s.n;
      // requestIdleCallback은 꺼내 읽는 자리로 센다 — 앱은 window를 형으로 좁혀 `(…).requestIdleCallback`을 꺼내 부른다(형 글의 이름은 셈 밖)
      const got = count(kind === 'requestIdleCallback' ? /\)\.requestIdleCallback\b/g : new RegExp(`\\b${kind}\\(`, 'g'));
      const sorted = (r: Record<string, number>): string => JSON.stringify(Object.fromEntries(Object.entries(r).sort()));
      if (sorted(got) !== sorted(want)) off.push(`${kind}: ${sorted(got)} — 표 ${sorted(want)}`);
    }
    for (const [name, re] of [['setInterval(', /\bsetInterval\(/g], ['requestAnimationFrame 콜백이 그림 시각을 받음(시각 차로 도는 앱 일)', /\brequestAnimationFrame\(\s*\(?\s*[A-Za-z_$][\w$]*\s*\)?\s*=>/g]] as const) {
      const got = count(re);
      if (Object.keys(got).length) off.push(`${name}: ${JSON.stringify(got)} — 0이어야`);
    }
    for (const s of SITES) for (const re of s.proof) if (!re.test(codeAt(s.file))) off.push(`${s.id} ${s.file}: 멈춤 길 근거 없음 ${re}`);
    const again = SITES.filter((s) => s.idle === '일 중 되풀이').map((s) => s.id);
    if (again.join() !== 'R1,T1,T10,T11,T15,T25') off.push(`일 중 되풀이 자리: ${again.join()} — R1·T1(같은 줄)·T10·T11·T15·T25여야`);
    // 374차: 하루 한 번 다시 거는 자리는 최근 문서 때 글 0시 시계 하나 — 문서를 연 뒤(시작 화면 숨김)에는 다시 걸지 않아 모델을 연 채 가만히 있을 때는 0(아래 2부)
    const daily = SITES.filter((s) => s.idle === '하루 한 번').map((s) => s.id);
    if (daily.join() !== 'T16') off.push(`하루 한 번 자리: ${daily.join()} — T16(최근 문서 0시)이어야`);
    expect(off).toEqual([]);
  });

  it('(나)(다) 코어 카메라 알림(그림마다) 안의 앱 일은 단면 손잡이 자리와 구멍 번호 시계(560차 — 켰을 때만) 둘 — 고침 F1: 손잡이 점이 없으면 캔버스 크기를 읽지 않고 이미 숨은 손잡이에 쓰지 않는다(새 듣개 0)', () => {
    const off: string[] = [];
    const cam = count(/\.onCameraChange\(/g);
    if (JSON.stringify(cam) !== JSON.stringify({ [APP]: 1 })) off.push(`onCameraChange 자리 ${JSON.stringify(cam)} — 앱 하나여야`);
    if (!codeAt(APP).includes('v.onCameraChange(() => {\n      this.sectionBar?.place();\n      if (this.doc) this.ent?.holesFollow(this.doc, () => this.drawMarks());\n    });')) off.push('카메라 알림 안의 일이 단면 손잡이 자리와 구멍 번호 시계 둘이 아님');
    // 560차: 번호를 켜지 않았으면 시계를 걸지 않고, 걸 때는 앞의 것을 지운다(카메라가 멈춘 뒤 한 번)
    if (!codeAt('src/app/holesview.ts').includes('if (!states.get(d)?.tags && !d.inspect?.tagged && !d.stack?.tagged && !d.bend?.tagged && !d.weld?.tagged && !d.mill?.tagged && !d.wrench?.tagged && !d.lens?.tagged && !d.torch?.tagged && !d.lift?.tagged && !d.drain?.tagged && !d.pack?.tagged && !d.coat?.tagged && !d.hose?.tagged) return;\n  clearTimeout(settle);\n  settle = window.setTimeout(redraw, 160);')) off.push('구멍 번호 시계: 켰을 때만 · 하나만 줄 없음');
    const sect = codeAt(SECT);
    if (!F1_NEW.test(sect)) off.push(`F1: ${SECT} place에 「손잡이 점이 있을 때만 크기를 읽고 숨은 손잡이에 쓰지 않음」 줄 없음`);
    if (F1_OLD.test(sect)) off.push(`F1: ${SECT} place가 아직 손잡이 점 전에 캔버스 크기를 읽음`);
    // place 안에서 코어 set 계열을 부르지 않는다(카메라 알림 → 다시 그리기 → 카메라 알림 되먹임 0)
    const place = sect.slice(sect.indexOf('  place(): void {'), sect.indexOf('\n  }\n', sect.indexOf('  place(): void {')));
    if (!place || /\bv\.set[A-Z]|\.invalidate\(|requestAnimationFrame\(/.test(place)) off.push('place 안에서 코어 set·그리기 요청을 부름');
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;
/** 가만히 두는 시간(가짜 시계) */
const IDLE_MS = 60_000;

/** 이 기기의 최근 문서 저장(메모리 — jsdom에는 IndexedDB가 없다) */
const disk = new Map<string, { e: RecentEntry; d: Blob }>();
const mem: RecentBackend = {
  entries: async () => [...disk.values()].map((x) => ({ ...x.e })),
  put: async (e, d) => void disk.set(e.id, { e: { ...e }, d }),
  touch: async (e) => {
    const x = disk.get(e.id);
    if (x) x.e = { ...e };
  },
  data: async (id) => disk.get(id)?.d ?? null,
  remove: async (ids) => {
    for (const id of ids) disk.delete(id);
  },
  clear: async () => disk.clear(),
};

/** 해석 워커 대신(화면 쪽 — contextlost297 꼴: 같은 해석 함수). 받은 메시지를 모두 세고, 질량 속성 적분은 곧바로 끝을 알린다 */
class FakeWorker {
  static posts: string[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    FakeWorker.posts.push(m.type);
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
      else if (m.type === 'props') this.onmessage?.({ data: { id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  recent: RecentStore;
  upload: number | null;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 건 자리: 바로 부른 곳(이 파일의 감쌈 다음 틀)이 코어·앱·그 밖 가운데 어디인지와 파일:줄 */
function callerOf(): string {
  const at = (new Error().stack ?? '').split('\n').slice(3)[0] ?? '';
  const where = /\(?((?:\/|[A-Za-z]:)[^():]+):(\d+):\d+\)?\s*$/.exec(at);
  const file = where?.[1] ?? at.trim();
  const rel = file.includes('/node_modules/opencad-viewer3d/') ? `core ${file.slice(file.indexOf('opencad-viewer3d/'))}` : file.includes('/src/') ? `app ${file.slice(file.lastIndexOf('/src/') + 1)}` : `other ${file.slice(file.lastIndexOf('/') + 1)}`;
  return `${rel}:${where?.[2] ?? '?'}`;
}

describe('311차 실제 앱: 일을 끝낸 뒤·도구를 켠 채 가만히 있으면 그리기·시계·워커 일이 멈추고, 움직이는 동안 숨은 것을 건드리지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  /** 이 파일 앞의 localStorage(파일 끝에 그대로 되돌린다 — 18번) */
  const before = new Map<string, string>();
  const raw = { set: Storage.prototype.setItem, clear: Storage.prototype.clear };
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(contextlost297과 같은 목록)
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
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      before.set(k, localStorage.getItem(k)!);
    }
    raw.clear.call(localStorage);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.Worker = FakeWorker;
    // 화면 질의는 바뀌지 않는 꼴(넓은 화면·밝음·움직임 줄이기 없음 — 코어 flyTo가 움직인다)
    g.matchMedia = (q: string): unknown => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    });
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await vi.waitFor(
      () => {
        if (!root.querySelector('.toasts')) throw new Error('알림 칸 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    if (!(await app.openSample())) throw new Error('예제를 열지 못함(시험 차림)');
    await settle();
  });

  afterAll(() => {
    vi.useRealTimers();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    FakeWorker.posts = [];
    disk.clear();
    raw.clear.call(localStorage);
    for (const [k, v] of before) raw.set.call(localStorage, k, v);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  const closeToasts = (): void => {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
  };

  /**
   * 가짜 시계(setTimeout·setInterval·rAF·performance) 안에서 run을 돌린다. 그 안에서 watch()를 부르면 그때부터 새로 거는 rAF·시계(건 자리)·워커 메시지·
   * 코어 그리기 요청(Viewer3d 원형의 private invalidate)을 센다. 끝에 모두 되돌린다(18·19번)
   */
  async function faked(run: (watch: () => { take(): Seen }) => Promise<void>): Promise<void> {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const fake = { raf: g.requestAnimationFrame, st: g.setTimeout, si: g.setInterval };
    const proto = Object.getPrototypeOf(app.viewer!) as { invalidate(this: unknown): void };
    const inv = proto.invalidate;
    let seen: Seen | null = null;
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => (seen?.raf.push(callerOf()), (fake.raf as (cb: FrameRequestCallback) => number)(cb));
    g.setTimeout = (fn: () => void, ms?: number, ...a: unknown[]): unknown => (seen?.timers.push(`${callerOf()} setTimeout ${ms ?? 0}`), (fake.st as (...x: unknown[]) => unknown)(fn, ms, ...a));
    g.setInterval = (fn: () => void, ms?: number, ...a: unknown[]): unknown => (seen?.timers.push(`${callerOf()} setInterval ${ms ?? 0}`), (fake.si as (...x: unknown[]) => unknown)(fn, ms, ...a));
    proto.invalidate = function (this: unknown): void {
      if (seen) seen.redraws++;
      inv.call(this);
    };
    try {
      await run(() => {
        const s: Seen = { raf: [], timers: [], posts: FakeWorker.posts.length, redraws: 0 };
        seen = s;
        return { take: () => ({ ...s, posts: FakeWorker.posts.length - s.posts }) };
      });
    } finally {
      seen = null;
      proto.invalidate = inv;
      g.requestAnimationFrame = fake.raf;
      g.setTimeout = fake.st;
      g.setInterval = fake.si;
      vi.useRealTimers();
    }
  }
  interface Seen {
    raf: string[];
    timers: string[];
    posts: number;
    redraws: number;
  }
  const step = async (ms: number): Promise<void> => void (await vi.advanceTimersByTimeAsync(ms));
  /** 가만히 ms(1초씩 — 마이크로태스크도 비운다) */
  async function idle(ms: number): Promise<void> {
    for (let t = 0; t < ms; t += 1000) await step(1000);
  }
  /** 가만히 있던 동안의 셈을 어긴 것 목록으로(앱·코어·그 밖 — 시험 쪽 가짜 워커 시계는 워커 메시지로 셈) */
  function judge(name: string, s: Seen, bad: string[]): void {
    const tally = (list: string[]): string => [...list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].map(([k, n]) => `${k} ×${n}`).join(', ');
    process.stderr.write(`[r311] ${name}: rAF ${s.raf.length} · 시계 ${s.timers.length} · 워커 메시지 ${s.posts} · 코어 그리기 요청 ${s.redraws} · 남은 시계 ${vi.getTimerCount()}\n`);
    if (s.raf.length) bad.push(`${name}: 가만히 ${IDLE_MS / 1000}초 동안 rAF ${s.raf.length}번 — ${tally(s.raf)}`);
    if (s.timers.length) bad.push(`${name}: 가만히 ${IDLE_MS / 1000}초 동안 시계 ${s.timers.length}번 — ${tally(s.timers)}`);
    if (s.posts) bad.push(`${name}: 가만히 있는 동안 워커 메시지 ${s.posts}번 — ${FakeWorker.posts.slice(-s.posts).join(', ')}`);
    if (s.redraws) bad.push(`${name}: 가만히 있는 동안 코어 그리기 요청(invalidate) ${s.redraws}번`);
    if (vi.getTimerCount()) bad.push(`${name}: 가만히 ${IDLE_MS / 1000}초 뒤에도 걸린 시계·rAF ${vi.getTimerCount()}개`);
  }

  it('(가)(나)(다)(라) 분해·단면·측정·카메라·알림을 한 번씩 하고 끝낸 뒤 가만히 60초(가짜 시계): 새 rAF·시계 0(앱·코어), 워커 메시지 0, 코어 그리기 요청 0, 남은 시계 0', async () => {
    const bad: string[] = [];
    if (!app.hasDoc || !app.viewer) throw new Error('문서 없음(시험 차림)');
    if (inner.upload !== null) bad.push(`차림: 화면에 올리는 중 ${inner.upload}`);
    closeToasts();
    await faked(async (watch) => {
      // 분해: 막대 열기(0.5) → 밀대 0.8 → 닫기(0)
      app.toggleExplode(true);
      await step(500);
      app.setExplode(0.8);
      await step(500);
      app.toggleExplode(false);
      await step(500);
      // 단면: Y 축 → 위치 0.4 → 끄기
      app.setSectionAxis('y');
      app.setSectionPosition(0.4);
      await step(500);
      app.setSectionAxis(null);
      await step(500);
      // 측정: 켜기 → 끄기
      app.toggleMeasure(true);
      await step(500);
      app.toggleMeasure(false);
      await step(500);
      // 카메라: 표준 뷰(정면 — 코어 flyTo 0.32초)·전체 보기
      app.setView('front');
      await step(1000);
      app.fit();
      await step(1000);
      // 알림: 안내(3.5초)·오류(「다시 시도」 9초) — 시간이 지나 스스로 닫힌다
      app.toast('311차 시험 — 안내', 'info', 3500);
      app.toast(['311차 시험 — 오류'], 'error', 9000, { label: '다시 시도', run: () => {} });
      await step(10_000);
      const left = [...root.querySelectorAll('.toasts > *')].map((t) => t.textContent ?? '');
      if (left.length) bad.push(`알림이 제 시간 뒤에도 남음: ${JSON.stringify(left)}`);
      if (app.viewer!.section || app.viewer!.measureMode || app.doc?.explode) bad.push(`차림: 끝내지 못함(단면 ${!!app.viewer!.section}·측정 ${app.viewer!.measureMode}·분해 ${app.doc?.explode})`);
      // 끝난 일의 뒤 그림·한 번 시계가 다 돈 뒤부터 센다
      await step(2000);
      const w = watch();
      await idle(IDLE_MS);
      judge('일을 끝낸 뒤', w.take(), bad);
    });
    expect(bad).toEqual([]);
  });

  it('(가)(나) 도구를 켠 채 둔다 — 단면·측정을 켠 채, 분해 막대를 연 채 각각 가만히 60초: 새 rAF·시계 0, 워커 메시지 0, 코어 그리기 요청 0', async () => {
    const bad: string[] = [];
    closeToasts();
    await faked(async (watch) => {
      app.setSectionAxis('x');
      app.setSectionPosition(0.6);
      app.toggleMeasure(true);
      await step(3000);
      let w = watch();
      await idle(IDLE_MS);
      judge('단면·측정을 켠 채', w.take(), bad);
      app.toggleMeasure(false);
      app.setSectionAxis(null);
      app.toggleExplode(true);
      await step(3000);
      w = watch();
      await idle(IDLE_MS);
      judge('분해 막대를 연 채', w.take(), bad);
      app.toggleExplode(false);
      // 분해를 접으며 낸 알림(있으면)이 닫히도록
      await step(10_000);
    });
    closeToasts();
    expect(bad).toEqual([]);
  });

  it('(다) 고침 F1 — 단면 없이 카메라가 움직이는 동안(flyTo 그림마다 코어 카메라 알림) 숨은 요소에 생긴 DOM 바뀜 0, 단면 막대가 읽은 캔버스 크기 0 · 단면을 켜면 손잡이는 그대로 따라온다', async () => {
    const bad: string[] = [];
    closeToasts();
    // 캔버스 크기: jsdom은 0이라 손잡이가 늘 3D 보기 밖 — 이 시험 동안 이 파일의 상자 크기(800 × 600)로 읽히게 하고 단면 막대가 읽은 수를 센다
    // (코어는 캔버스 clientWidth를 읽지 않는다 — 앱은 단면 막대와 면 정면 보기만)
    const canvas = app.viewer!.canvas;
    let reads = 0;
    for (const [k, px] of [['clientWidth', 800], ['clientHeight', 600]] as const)
      Object.defineProperty(canvas, k, {
        configurable: true,
        get(): number {
          if ((new Error().stack ?? '').includes('sectionbar')) reads++;
          return px;
        },
      });
    // 바뀜 기록은 알림(마이크로태스크)으로 건네지면 takeRecords에서 빠진다 — 알림에서 모은다
    const records: MutationRecord[] = [];
    const mo = new MutationObserver((rs) => void records.push(...rs));
    const hiddenHit = (r: MutationRecord): string | null => {
      const el = (r.target.nodeType === 1 ? r.target : r.target.parentElement) as Element | null;
      const at = el?.closest('[hidden]');
      return at ? `${r.type}${r.attributeName ? ` ${r.attributeName}` : ''} · ${el!.className || el!.tagName}${at !== el ? ` (숨은 ${at.className || at.tagName} 안)` : ''}` : null;
    };
    try {
      await faked(async (watch) => {
        if (app.viewer!.section) bad.push('차림: 단면이 켜져 있음');
        mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
        const w = watch();
        app.setView('back');
        await step(1000);
        records.push(...mo.takeRecords());
        const s = w.take();
        process.stderr.write(`[r311] 카메라 움직임(단면 없음): 코어 rAF ${s.raf.filter((x) => x.startsWith('core')).length} · DOM 바뀜 ${records.length} · 단면 막대 크기 읽기 ${reads}\n`);
        if (s.raf.filter((x) => x.startsWith('core')).length < 5) bad.push(`차림: 카메라 움직임 그림 ${s.raf.length}번 — flyTo가 움직이지 않음`);
        const hits = records.map(hiddenHit).filter((x): x is string => !!x);
        if (hits.length) bad.push(`숨은 요소 DOM 바뀜 ${hits.length}번 — ${[...new Set(hits)].join(' / ')}`);
        if (reads) bad.push(`단면이 없는데 단면 막대가 캔버스 크기를 ${reads}번 읽음(그림마다)`);
        // 단면을 켜면 손잡이는 카메라를 따라 바뀐다(고침이 보이는 동작을 바꾸지 않음 — 바): X 단면을 정면에서(법선이 화면 가로 — 화살표 90°) 보다가
        // 오른쪽 뷰로 돌면(법선이 눈 쪽) 화살표 각이 바뀐다. 손잡이 점은 장면 가운데라 궤도 돌기로는 자리가 그대로다
        mo.disconnect();
        app.setSectionAxis('x');
        app.setView('front');
        await step(1000);
        const handle = root.querySelector<HTMLElement>('.section-handle');
        const at0 = handle?.style.transform;
        app.setView('right');
        await step(1000);
        if (!handle || handle.hidden || !at0 || handle.style.transform === at0) bad.push(`단면을 켠 채 카메라를 돌린 뒤 손잡이: ${handle ? `숨김 ${handle.hidden} · ${at0} → ${handle.style.transform}` : '없음'}`);
        app.setSectionAxis(null);
        await step(500);
        if (!handle?.hidden) bad.push('단면을 끈 뒤 손잡이가 보임');
      });
    } finally {
      mo.disconnect();
      Reflect.deleteProperty(canvas, 'clientWidth');
      Reflect.deleteProperty(canvas, 'clientHeight');
    }
    expect(bad).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
