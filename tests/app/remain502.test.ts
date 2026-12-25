/**
 * 502차(README 남은 일 497차 「남음」 열셋째~열다섯째 — 근거로 풂, 가드):
 * ① 327차 줄 — 상태 줄 스키마 칸·정보 탭 형식 값의 AP 풀이가 시작 화면에만: 풀림 — 같음. 근거 WCAG 2.2 Understanding 3.1.4 Situation A
 *   (「If the abbreviation has only one meaning within the web page」 — G102를 「for the first occurrence of the abbreviation in a web page」).
 *   용어 일곱 풀이·손가락 기기에서 안 보이는 말풍선은 결정(12-11): WCAG 2.2 5.2.1 Note 2 「It is not recommended that Level AAA conformance be required
 *   as a general policy for entire sites」(3.1.3·3.1.4 둘 다 AAA) — 풀이는 지금처럼 title(접근 설명)로 둔다(abbr327이 닿는 자리를 지킴).
 * ② 329차 줄 — 휴대폰 단면 밀대·분해 갈래 묶음의 order(보이는 차례 ≠ Tab 차례): 풀림 — 어김 아님. 근거 WCAG 2.2 Understanding 2.4.3
 *   「Focus order does not necessarily need to follow the visual layout of the web page」, 실패는 F44(tabindex로 뜻을 깨는 차례)·F85뿐.
 *   지키는 것: 소스 차례 = 논리 차례(축 → 밀대 → 숫자 → 뒤집기 → 끄기 · 밀대 → 값 → 갈래 → 끄기), 양수 tabindex 0, 초점 받는 칸의 order는 좁은 화면 덩이 안에만.
 *   MDN 「Don't reorder items that receive keyboard focus」는 권고 — 맞추면 막대 모양이 바뀌어 결정(12-11 — 규범 어김이 아니면 모양 그대로).
 * ③ 330차 줄 — 40em 넘는 글 다섯·아래 시트 61em: 풀림 — 같음(Understanding 1.4.8 G204 「Not interfering with the user agent's reflow of text
 *   as the viewing window is narrowed」 — 글 칸 너비·nowrap은 readable330이 지킴). 앱 기본 줄 간격 1.45는 결정(12-11): 1.4.8 Note 1 「Content is not
 *   required to provide the mechanism」 + 1.4.12 글 간격 덮어쓰기(textspacing238). 지키는 것: 기본 줄 간격은 body 한 곳, 줄 간격에 !important 0(덮어쓰기가 이김).
 * src/app의 app.ts·panel.ts·infoview.ts·sectionbar.ts·styles.css와 .ts 파일 전체를 소스 글로 읽는다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('src/app/styles.css');

interface Decl {
  media: string;
  sel: string;
  prop: string;
  val: string;
}
/** 선언 목록(주석 뺌 — 감싼 @ 덩이는 「 | 」로, 덩이 밖은 「—」, 선택자는 빈칸 하나로 — navorder329와 같은 꼴) */
function decls(css: string): Decl[] {
  const out: Decl[] = [];
  const stack: string[] = [];
  let buf = '';
  const flush = (): void => {
    const m = /^([a-z-]+)\s*:\s*([\s\S]+)$/.exec(buf.trim());
    if (m && stack.length)
      out.push({ media: stack.filter((s) => s.startsWith('@')).join(' | ') || '—', sel: stack[stack.length - 1]!.replace(/\s+/g, ' '), prop: m[1]!, val: m[2]!.trim().replace(/\s+/g, ' ') });
    buf = '';
  };
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === ';') flush();
    else if (ch === '}') {
      flush();
      stack.pop();
    } else buf += ch;
  }
  return out;
}
const DECLS = decls(CSS);

const S1 = 'PMI(제품 제조 정보): 모형에 담은 치수·공차·데이텀·주석';
const S2 = 'AP203·AP214·AP242: STEP 응용 프로토콜 · B-rep: 경계 표현(면과 모서리로 나타낸 정확한 형상) · PMI: 제품 제조 정보(치수·공차·주석)';

/** ① 첫 나옴 풀이와 말풍선(title — 접근 설명) 자리: [무엇, 파일, 소스 글] */
const FIRST: [string, string, string][] = [
  ['시작 화면 지원 형식 줄 — AP·B-rep·PMI 첫 나옴 풀이', 'src/app/app.ts', `h('span', { title: '${S2}' }, '지원 형식: STEP AP203 · AP214 · AP242`],
  ['PMI 탭 단추 — 풀이는 title', 'src/app/panel.ts', `title: k === 'pmi' ? '${S1}' : null`],
  ['정보 탭 PMI 줄 이름 — <abbr title>', 'src/app/infoview.ts', `h('abbr', { title: '${S1}' }, 'PMI')`],
];

const NARROW_M = '@media (max-width: 759.98px)';
const PHONE_M = '@media (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)';
/** ② 스타일시트의 order 선언 전부: [미디어, 선택자, 값, 초점 받는 칸인지] — navorder329 ORDER 표와 같은 일곱 */
const ORDERS: [string, string, string, boolean][] = [
  [NARROW_M, '.measure-bar.measuring .mb-text', '3', false],
  [NARROW_M, '.section-slider', '9', true],
  // 543차: 끄기 단추는 DOM에서도 끝 — 밀대와 같은 줄 끝에(전에는 밀대 앞 줄에 혼자 섰다)
  // 559차: 「DXF」도 끄기 바로 앞(둘은 같은 10 — DOM 차례)
  [NARROW_M, '.section-dxf, .section-bar > .icon-btn:last-child', '10', true],
  // 546차: 「뒤집기」도 그 줄의 끄기 앞으로(둘은 같은 10 — DOM 차례) — 첫 줄을 위치 숫자 칸에 준다
  ['@media (min-width: 360px) and (max-width: 599.98px)', '.section-bar .icon-btn', '10', true],
  ['—', '.explode-bar > .icon-btn', '1', true],
  // 544차: 방향 · 손질 묶음의 서로 차례는 그대로 — 초점 칸이 아닌 단계 글만 방식 단추 옆으로 앞선다
  [PHONE_M, '.explode-axes, .explode-tweak, .explode-steps', '1', true],
  [PHONE_M, '.explode-opts', '2', true],
];
/** ② 막대의 소스 차례(= 논리 차례): [막대, 파일, 차례를 쥔 소스 글] */
const SOURCE_ORDER: [string, string, RegExp][] = [
  ['단면 막대 — 축 → 면 표 → 밀대 → 값(이름·숫자·단위) → 뒤집기 → 단면 성질(560차) → 도면에 더하기(574차) → DXF(559차) → 끄기', 'src/app/sectionbar.ts', /icon\('section', 16\), axes, this\.faceTag, this\.slider, value, this\.flipBtn, props, add, dxf, close\)/],
  ['단면 값 칸 — 이름 → 숫자 → 단위', 'src/app/sectionbar.ts', /h\('span', \{ class: 'section-val' \}, this\.label, this\.num, this\.unit\)/],
  ['분해 막대 — 밀대 → 값 → 갈래 묶음 → 끄기', 'src/app/app.ts', /this\.explodeSlider,\s*this\.explodeValue,\s*this\.explodeOpts,\s*explodeOff,\s*\)/],
];

describe('502차 ①: 약어 풀이는 첫 나옴(시작 화면)·말풍선은 title — 3.1.4 Situation A 같음 · 용어 일곱·손가락 말풍선은 결정(AAA)', () => {
  it.each(FIRST)('%s — %s', (_what, file, src) => {
    expect(read(file).split(src)).toHaveLength(2);
  });
});

describe('502차 ②: 보이는 차례 ≠ Tab 차례 둘은 2.4.3 어김 아님 — 소스 차례가 논리 차례 · 양수 tabindex 0 · order는 좁은 화면 덩이 안', () => {
  it('order 선언 = ORDERS 표 일곱, 초점 받는 칸에 덩이 밖 order는 끄기 하나(DOM에서도 끝) · *-reverse 0', () => {
    const found = DECLS.filter((d) => d.prop === 'order').map((d) => `${d.media} | ${d.sel} | ${d.val}`);
    expect(found.sort()).toEqual(ORDERS.map(([m, s, v]) => `${m} | ${s} | ${v}`).sort());
    expect(DECLS.filter((d) => /-reverse\b/.test(d.val))).toEqual([]);
    expect(ORDERS.filter(([m, , , focus]) => focus && m === '—').map(([, s]) => s)).toEqual(['.explode-bar > .icon-btn']);
  });

  it.each(SOURCE_ORDER)('%s', (_what, file, made) => {
    expect(read(file)).toMatch(made);
  });

  it('src/app .ts에 양수 tabindex 0(F44 꼴 없음)', () => {
    const files = readdirSync(join(ROOT, 'src/app')).filter((n) => n.endsWith('.ts'));
    const bad = files.filter((n) => /tabindex: '[1-9]|tabindex="[1-9]|tabIndex = [1-9]/.test(read(`src/app/${n}`)));
    expect(files.length).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });
});

describe('502차 ③: 기본 줄 간격 1.45는 body 한 곳 · 줄 간격 !important 0 — 1.4.12 덮어쓰기가 이김(결정 12-11)', () => {
  it('html, body font 13px/1.45 · 줄 간격을 정하는 선언(line-height·font 줄임)에 !important 0', () => {
    expect(DECLS.filter((d) => d.sel === 'html, body' && d.prop === 'font').map((d) => `${d.media} | ${d.val}`)).toEqual(['— | 13px/1.45 var(--font)']);
    const lh = DECLS.filter((d) => d.prop === 'line-height' || (d.prop === 'font' && d.val.includes('/')));
    expect(lh.length).toBeGreaterThan(5);
    expect(lh.filter((d) => d.val.includes('!important')).map((d) => `${d.sel} | ${d.prop}: ${d.val}`)).toEqual([]);
  });

  it('셈이 헛돌지 않는다 — 선언 목록이 차고, 없는 선택자는 빈 목록', () => {
    expect(DECLS.length).toBeGreaterThan(500);
    expect(DECLS.filter((d) => d.sel === '.no-such-bar')).toEqual([]);
  });
});
