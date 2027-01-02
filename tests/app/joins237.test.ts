// @vitest-environment jsdom
/**
 * 237차(WCAG 3.1.2 — 재발 막기, 235차 남은 일 「상태 막대 코드 조각 「: 」」): 코드가 화면 글 조각을 반각 문장부호로 이어 붙이는 자리의 감사 표(아래 JOINS — README 개발 절 237차 문단).
 * 번역층(site-kit translate·src/app/i18n.ts)은 한국어가 든 글만 옮긴다. 이은 글 하나가 통째 열쇠·틀에 맞으면 문장부호도 그 값의 꼴(사전 안 — 235차가 묶음마다 맞춤)이고,
 * 따로 넣은 글 조각(DOM 조각·join·push·삼항 조각)·템플릿 리터럴의 한글 없는 자리·` · `로 갈라 옮긴 글의 사이 글자는 코드가 쓴 꼴 그대로(사전 밖)다.
 * (가) 원문 셈: src의 .ts를 말 조각(문자열·템플릿 리터럴 — 주석·정규식 글 뺌)으로 읽어 이어 붙이는 자리를 파일·꼴·글자마다 세어 표와 같은지(새 자리가 생기면 표에 판정과 함께
 *     적어야 통과 — 236차 DRAGS 꼴). 코드 쌍점 조각(piece·join `': '`)은 0이다(중국어 쌍점은 모든 묶음에서 「：」 — 235차). 쉼표·괄호 조각은 고르지 않은 해석기 경고 까닭 목록(warnparts.ts)뿐.
 * (나) 고친 자리: 상태 막대의 이름 없는 PMI·고른 묶음은 있는 틀 「고른 PMI: {0}」·「고른 것: {0}」 하나로(새 열쇠 0 — 상태 막대는 앱 글 칸(211차)이라 잡은 종류·이름표도 옮김).
 *     다섯 언어에서 글이 그 틀 값 꼴이고 막대 말풍선(통째 글)과 같으며, 한국어 글은 조각을 이은 글과 바이트까지 같다(app.ts 원문을 잘라 돌림 — filecells209·latecells229 꼴).
 *     538차: 3D에서 누른 이름 없는 PMI도 「고른 것: {0}」 + 고른 PMI 이름표(selectionName → 537차 pickLabel 「PMI 종류」) — PMI 탭 길의 묶음 이름표와 같은 글(틀 「고른 PMI: {0}」은 뺌).
 * (다) 사전 값만 고친 것(일본어): 사전 안 틀 ` · ` 둘(PMI 표 이름 버튼 말풍선 「{0}・＃{1}{2}・…」·아래 띠 「・{0}個」 — 사전 다수 ` · `), 「距離{0}」 둘(같은 측정의
 *     3D 보기 위 글 「距離 …」과 상태 막대가 갈림 — 이름 + 빈칸 + 값 32 : 2), 가상 커서 도움말 「…をTabで…」(키 이름 앞뒤 빈칸 15 : 1).
 * src의 모든 .ts를 소스 글로 읽는다(ci-guard 12번 — 화면 글을 이어 붙이는 줄을 바꾸면 이 시험도). 상태 막대 조각은 app.ts selectionText·updateStatus 고른 것 칸 줄을 자른다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogs, translate } from '../../site/i18n.mjs';
import { productAt } from '../../src/app/doc';
import { Fmt } from '../../src/app/display';
import { h } from '../../src/app/dom';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { measureLabelLines } from '../../src/app/measure';
import { pmiTypeLabel } from '../../src/app/pmiview';

const ROOT = join(__dirname, '../..');
const SRC_DIR = join(ROOT, 'src');
const tsFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? tsFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []))
    .sort();
/** src의 .ts(src 기준 경로 — 'app/app.ts') */
const SRC: [file: string, text: string][] = tsFiles(SRC_DIR).map((p) => [relative(SRC_DIR, p), readFileSync(p, 'utf8')]);

// ───────────────────────── (가) 원문 셈: 말 조각 읽기 ─────────────────────────

/** 문자열·템플릿 리터럴 하나(parts — 템플릿은 자리 값 사이 글 조각들, 문자열은 하나) */
type Lit = { at: number; end: number; parts: string[]; tmpl: boolean };
const REGEX_WORD = /(?:^|[^\w$])(?:return|typeof|case|in|of|void|delete|throw|else|do|yield|await|new)$/;

/** 원문을 말 조각으로 읽는다: 주석·정규식 글은 건너뛰고, 템플릿 리터럴 자리 값(`${…}`) 안의 문자열·템플릿도 따로 모은다 */
function literals(src: string): Lit[] {
  const out: Lit[] = [];
  const n = src.length;
  const regexAt = (i: number): boolean => {
    let j = i - 1;
    while (j >= 0 && /\s/.test(src[j]!)) j--;
    const before = src.slice(Math.max(0, j - 7), j + 1);
    const c = before.slice(-1);
    // TS 아님 단언 뒤 나눗셈(`d.density! / 1000` — propsview.ts)은 정규식이 아니다
    if (c === '!' && /[\w$)\]]/.test(before.slice(-2, -1))) return false;
    return c === '' || '(,=:[!&|?{};+-*%<>~^}'.includes(c) || REGEX_WORD.test(before);
  };
  const skipRegex = (i: number): number => {
    let j = i + 1;
    let cls = false;
    for (; j < n; j++) {
      const c = src[j]!;
      if (c === '\\') j++;
      else if (c === '\n') return i + 1;
      else if (cls) cls = c !== ']';
      else if (c === '[') cls = true;
      else if (c === '/') break;
    }
    j++;
    while (j < n && /[a-z]/i.test(src[j]!)) j++;
    return j;
  };
  const template = (i: number): number => {
    const lit: Lit = { at: i, end: n, parts: [], tmpl: true };
    out.push(lit);
    let cur = '';
    let j = i + 1;
    while (j < n) {
      const c = src[j]!;
      if (c === '\\') {
        cur += src.slice(j, j + 2);
        j += 2;
      } else if (c === '`') {
        lit.parts.push(cur);
        lit.end = j + 1;
        return j + 1;
      } else if (c === '$' && src[j + 1] === '{') {
        lit.parts.push(cur);
        cur = '';
        j = code(j + 2, true);
      } else {
        cur += c;
        j++;
      }
    }
    lit.parts.push(cur);
    return n;
  };
  const code = (from: number, interp: boolean): number => {
    let i = from;
    let depth = 0;
    while (i < n) {
      const c = src[i]!;
      const d = src[i + 1];
      if (c === '/' && d === '/') {
        const e = src.indexOf('\n', i);
        i = e < 0 ? n : e;
      } else if (c === '/' && d === '*') {
        const e = src.indexOf('*/', i + 2);
        i = e < 0 ? n : e + 2;
      } else if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < n && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
        out.push({ at: i, end: j + 1, parts: [src.slice(i + 1, j)], tmpl: false });
        i = j + 1;
      } else if (c === '`') i = template(i);
      else if (c === '/' && regexAt(i)) i = skipRegex(i);
      else {
        if (interp && c === '{') depth++;
        else if (interp && c === '}') {
          if (!depth) return i + 1;
          depth--;
        }
        i++;
      }
    }
    return i;
  };
  code(0, false);
  return out;
}

/** 이어 붙이는 글자(빈칸까지 — 화면 글 사이에 쓰는 꼴). 「)」는 따로 넣는 조각만(템플릿 조각 끝의 「)」는 STEP 글·틀 끝이 많아 셈 밖) */
const GLYPHS = [': ', ', ', ' · ', ' → ', ' / ', ' — ', ' | ', ' › ', ' ('];
const PIECES = [...GLYPHS, ')'];
/** 비교·가르기 인자로 쓰는 부름(이어 붙이지 않음) */
const NOT_JOIN = /(?:split|includes|startsWith|endsWith|indexOf|lastIndexOf|replace|replaceAll|match|matchAll|test|search|has|get|delete|localeCompare)$/;

/**
 * 한 파일의 이어 붙이는 자리: piece(글자 하나뿐인 문자열을 배열·호출 인자·삼항 조각으로 — DOM 글 조각이면 번역층이 옮기지 않는다), join(그 글자로 잇기),
 * tmpl(자리 값이 있는 템플릿 리터럴의 한글 없는 조각이 그 글자로 시작하거나 끝남 — 한글이 든 조각은 통째 원문이라 사전 열쇠·틀이 꼴을 정함)
 */
function joinsOf(src: string): string[] {
  const out: string[] = [];
  for (const lit of literals(src)) {
    if (lit.parts.length === 1) {
      const s = lit.parts[0]!;
      if (!PIECES.includes(s)) continue;
      const before = src.slice(0, lit.at).trimEnd();
      const after = src.slice(lit.end).trimStart();
      const c = before.slice(-1);
      if (c === '(') {
        const name = /([\w$]+)\s*\($/.exec(before)?.[1] ?? '';
        if (name === 'join') {
          if (after[0] === ')') out.push(`join '${s}'`);
        } else if (!NOT_JOIN.test(name) && /^[,)]/.test(after)) out.push(`piece '${s}'`);
      } else if ((c === '[' || c === ',') && /^[,\])]/.test(after)) out.push(`piece '${s}'`);
      else if (c === '?' && !before.endsWith('??') && after[0] === ':') out.push(`piece '${s}'`);
      continue;
    }
    for (const q of lit.parts) {
      if (/[가-힣]/.test(q)) continue;
      const g = GLYPHS.find((x) => q.startsWith(x)) ?? GLYPHS.find((x) => q.endsWith(x));
      if (g) out.push(`tmpl '${g}'`);
    }
  }
  return out;
}

function joinCounts(files: [string, string][]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [f, t] of files) for (const j of joinsOf(t)) out[`${f} ${j}`] = (out[`${f} ${j}`] ?? 0) + 1;
  return out;
}

/**
 * 감사 표(.runtime/r237 표 — README 개발 절 237차 문단): 파일·꼴·글자 → 자리 수. 판정 — 둠(사전 밖이지만 그 글자가 zh·ja 묶음 다수 꼴: ` · `는 ja·zh 사전 다수,
 * 화살표는 전각 꼴이 없는 언어 없는 글자), 뺌(파일 이름·주소·코드 이름·숫자·CSS·파일 글·화면 밖), 사전 안(이은 글이 열쇠·틀에 맞음), 고르지 않음(갈리지만 틀로 옮길 길이 작지 않음).
 * 237차에 고친 것: app.ts 상태 막대 piece `': '` 둘(이름 없는 PMI·고른 묶음 — 중국어 화면에서 같은 칸·말풍선의 「：」과 갈림) → 있는 틀 하나로(아래 (나)).
 */
const JOINS: Record<string, number> = {
  // 뺌: ZIP 안 파일 이름 목록(열기 오류 알림·ZIP 안내의 자리 값). 520차: ZIP 안내가 나머지 이름을 모두 담아 그 끝 「, … +N」(tmpl ', ') 하나가 빠짐
  "archive.ts join ', '": 2,
  "join.ts join ', '": 2,
  "join.ts tmpl ' → '": 1,
  // 뺌: PMI 값 글(공차 | 데이텀 — 파일 자료)
  "pmi.ts join ' | '": 1,
  // 뺌(550차): 같은 PMI 값 글 — 공칭 뒤 한계 · 적힌 뜻(「25 mm (24.9 ~ 25.1)」 · 「25 mm (theoretical)」), 단위 길이마다(「0.05 mm / 25 mm」)
  "pmi.ts join ', '": 1,
  "pmi.ts tmpl ' ('": 2,
  "pmi.ts tmpl ' / '": 1,
  // 뺌: STEP 속성 값 목록(파일 글)
  "props.ts join ', '": 2,
  // 552차: 한 속성 정의의 여러 값 「정의 이름 · 값 이름」 — 두 쪽 모두 파일 글이라 뺌(가운뎃점은 다섯 언어 그대로)
  "props.ts tmpl ' · '": 1,
  // 고르지 않음(해석기 경고 까닭 목록을 잇는 자리 — warnparts.ts가 다시 가른다), 뺌(나무 이름 「이름 / 항목 이름」)
  "scene.ts join ', '": 1,
  "scene.ts tmpl ' / '": 1,
  // 뺌: CSS transform
  "app/aim.ts tmpl ', '": 1,
  // 둠: 번역층 앱 글 칸이 「A → B」를 화살표 조각마다 옮겨 다시 잇는 자리(536차 — 상태 막대 말풍선의 측정 짝: 원문의 화살표 그대로, 화살표는 언어 없는 글자)
  "app/i18n.ts join ' → '": 1,
  // 둠: 상태 막대 고른 것 칸 · 자세히 · 측정 짝 · 잠금 안내(셋)
  "app/app.ts piece ' · '": 3,
  // 둠: 측정 띠 면 정보 줄(app.ts에서 옮김)과 고른 면들의 종류별 수 · 넓이 합(558차)
  "app/facepick.ts piece ' · '": 2,
  // 둠: 스냅 짝 화살표(상태 막대·측정 띠)
  "app/app.ts piece ' → '": 2,
  // 뺌: 휴대폰 미디어 조건(CSS)
  "app/app.ts tmpl ', '": 1,
  // 둠: 최근 문서 「크기 · 때」, 뺌: 고른 것 「이름 · 자리 이름」(파일 이름 사이)
  "app/app.ts tmpl ' · '": 2,
  // 뺌: 받기 진행 「크기 / 크기」(숫자)
  "app/app.ts tmpl ' / '": 1,
  // 뺌: STEP 스키마 이름(코드 이름 — 상태 막대 칸·말풍선 「FILE_SCHEMA: …」), 나무 이름 「이름 / 항목」 둘. 둠: 「이름 · 선 형상 N」·상태 막대 시간 말풍선·여러 개 고르기 「부품 1개 · PMI 2개」(539차)
  "app/doc.ts join ', '": 2,
  "app/doc.ts tmpl ' / '": 2,
  "app/doc.ts tmpl ' · '": 3,
  "app/doc.ts tmpl ': '": 1,
  // 둠: 측정 띠 개체 측정 값 「이름 값 · 」
  "app/entpick.ts tmpl ' · '": 1,
  // 뺌: 개발 추적 글(화면 밖)
  "app/exactbound.ts tmpl ': '": 2,
  // 뺌: 분해 손질 JSON 파일 글
  "app/explodefile.ts tmpl ': '": 1,
  // 뺌: CSS transform
  "app/explodetool.ts tmpl ', '": 1,
  // 뺌: 측정 기록 CSV 파일 글(524차: 넓이 · 둘레 머리 칸 단위 「넓이 (mm²)」 · 「둘레 (mm)」, 원환 줄 단위 「mm (R)」 — 지름 줄 「mm (Ø)」 꼴)
  // 559차: 고른 두 면 사이 값 줄 「두께 (평면 #12 ↔ 평면 #15)」(개체 측정 줄과 같은 꼴) 6 → 7
  "app/export.ts tmpl ' ('": 7,
  "app/app.ts tmpl ' ('": 1,
  "app/entityid.ts tmpl ' ('": 1,
  // 553차: 부품표 CSV의 머리 줄 「이름 (단위)」 — 이름만 번역기로 옮기고 단위는 그대로(측정 기록 CSV 머리와 같은 꼴)
  "app/bom.ts tmpl ' ('": 4,
  // 566차: 견주기 — 둠: 갈래 이름 사이(줄 · 세부 · CSV — 번역층이 「 · 」 조각마다 옮김)와 목록 줄 세부 둘 사이, 사전 안: 「부피 {0} → {1}」 · 「이름 {0} → {1}」(통째 열쇠),
  // 뺌: CSV 머리 줄의 단위 「이름 (mm)」(부품표 CSV와 같은 꼴) · 세는 글 「1 / 5」
  "app/compareview.ts join ' · '": 4,
  "app/compareview.ts piece ' · '": 2,
  "app/compareview.ts tmpl ' ('": 2,
  // 570차: 차이 보고서의 나아간 수 「3 / 12」 1 → 2
  "app/compareview.ts tmpl ' / '": 2,
  "app/compareview.ts tmpl ' → '": 3,
  // 570차: 차이 보고서 — 뺌: 옮긴 이름 · 갈래 · 값을 저마다 옮긴 뒤 잇는 글(화면의 줄과 같은 꼴), 파일 이름 둘 사이의 화살표, 쪽 번호 「1 / 5」, 자리 없는 번호 「3, 4」, PDF 제목 「앞 판과 견준 결과: 파일 → 파일」
  "app/comparepaper.ts join ' · '": 3,
  "app/comparepaper.ts join ' → '": 1,
  "app/comparepaper.ts piece ' · '": 1,
  "app/comparepaper.ts tmpl ' · '": 1,
  "app/comparepdf.ts join ', '": 1,
  "app/comparepdf.ts piece ' · '": 1,
  "app/comparepdf.ts tmpl ' / '": 1,
  "app/comparepdf.ts tmpl ': '": 1,
  // 566차: 바디 이름(「부품 / 형상」)이 부품 이름으로 시작하는지의 견줌 글 — 화면 글이 아니다
  "compareparts.ts tmpl ' / '": 1,
  // 568차: 견주기의 달라진 치수 · 색 · 속성 — 뺌: 파일이 적은 값들 사이(치수 값 여럿 · 표현 PMI 이름들 · 속성 값들 — 파일 글)와 앞뒤 값의 화살표 · 「×2 → ×3」(언어 없는 글자), CSS.
  // 둠: CSV 비고의 조각 사이(조각마다 번역기로 옮긴 뒤 잇는다 — 달라진 면의 비고와 같은 꼴), 목록 줄에서 저마다 옮긴 마디 사이(「×2 → ×3 · 앞뒤 값 · 외 2개」 — compareview.ts의 둘째 piece도)
  "attrdiff.ts join ', '": 4,
  "app/comparespec.ts join ' · '": 1,
  // 570차: 종이의 줄(specBits)도 같은 자리에서 잇는다
  "app/comparespec.ts piece ' · '": 2,
  "app/comparespec.ts piece ' → '": 2,
  "app/comparespec.ts tmpl ' → '": 1,
  "app/comparespec.ts tmpl ': '": 1,
  // 뺌: 554차 부품표 CSV 비고 「형상이 다른 파일에 있음: 파일 이름 · 파일 이름」(파일 글 — 앞은 번역기로, 뒤는 파일 이름 그대로)
  "app/bom.ts join ' · '": 1,
  "app/bom.ts tmpl ': '": 1,
  // 594차: 도면의 상세 그림 제목 「DETAIL C (2:1)」(영어로만 적는 도면의 글)
  "app/closeup.ts tmpl ' ('": 1,
  // 뺌: 554차 형상이 다른 파일에 있는 부품의 파일 이름들(파일 이름 사이)과 「부품 → 파일」 화살표(언어 없는 글자)
  "app/treeview.ts piece ' → '": 1,
  "extfiles.ts join ' · '": 1,
  "extfiles.ts join ', '": 1,
  "extfiles.ts tmpl ' → '": 1,
  // 사전 안: 먼 모형의 STL 옮김 알림 틀 「…(X {0} · Y {1} · Z {2}만큼)…」(통째 열쇠 — 515차)
  "app/export.ts tmpl ' · '": 2,
  // 뺌: 압축 꼴 「ZIP → gzip」(코드 이름)·파일 머리 값(파일 글), 사전 안: 크기 「{0} ({1} 바이트)」(zh·ja 「（」), 둠: 압축 칸 「ZIP · 항목 이름」
  "app/infoview.ts join ' → '": 1,
  // 556차: 모자란 부품 파일 이름 나열 하나 더(3 → 4)
  "app/infoview.ts join ', '": 4,
  // 556차: 장면 그물 이름(「부품 / 형상」)에서 부품 이름을 떼는 견줌 글 — 화면 글이 아니다
  "app/glb.ts tmpl ' / '": 1,
  "app/infoview.ts tmpl ' ('": 1,
  "app/infoview.ts tmpl ' · '": 1,
  // 사전 안: 말풍선 「전체 보기 (F)」·「격리 풀기 (I)」(통째 열쇠 — 키 글 「 (…)」 227·228차 꼴)
  "app/keys.ts tmpl ' ('": 1,
  // 둠: 키보드 도움말 키 칸
  "app/keysnap.ts join ' · '": 3,
  "app/keysnap.ts tmpl ' · '": 1,
  // 둠: 측정 결과 축 길이 「dx … · dy … · dz …」
  "app/measure.ts tmpl ' · '": 2,
  // 둠: 패널 아래 띠·간섭 요약·레이어 이름 버튼 말풍선(사전 안 틀 셋 — 「 · #번호 · 선분 N」·「 · #번호 · 삼각형 N」·「 · N개」, 아래 (다) ` · ` 꼴), 스냅 짝 화살표. 뺌: 간섭 검사 진행 「N / M」
  // 564차: 투영도의 구멍 표 — 표 머리의 단위와 카운터보어의 단 각(DXF의 영어 글 — 화면 글이 아니다)
  "app/holesheet.ts tmpl ' ('": 4,
  "app/holesview.ts piece ' · '": 2,
  // 560차: 자리 CSV 머리 줄의 「X (mm)」 4 → 5. 571차: 구멍 표 CSV 머리 줄의 「피치원 간격 (°)」 5 → 6
  "app/holesview.ts tmpl ' ('": 6,
  "app/holesview.ts tmpl ' / '": 1,
  // 571차: 피치원의 글 둘(사전에 틀 하나로 든 것 — 옮긴 글의 차례는 사전이 정한다) 1 → 3. 572차: 줄 · 격자의 글(같은 꼴) 3 → 5
  "app/holesview.ts tmpl ' · '": 5,
  // 558차: 고른 면들의 종류별 수 · 넓이 합과 원뿔의 전체 각 · 양 끝 지름 8 → 10
  "app/panelview.ts piece ' · '": 11,
  "app/panelview.ts piece ' → '": 1,
  "app/panelview.ts tmpl ' · '": 8,
  // 둠: 이름이 같은 간섭 쌍의 자리 「윗조립 › 부품 · 자리」(549차 — partinfo.ts 경로와 같은 꼴, 파일 이름 사이), 가를 이름이 없을 때 차례 「이름 (2)」
  "app/panelview.ts join ' › '": 1,
  "app/panelview.ts tmpl ' ('": 1,
  "app/panelview.ts tmpl ' / '": 1,
  // 뺌: 조립 경로 「›」·「이름 · 자리 이름」·밀도 「값 (파일 밀도 글)」(파일 글 칸)
  "app/partinfo.ts join ' › '": 1,
  "app/partinfo.ts tmpl ' · '": 1,
  "app/partinfo.ts tmpl ' ('": 1,
  // 579차: 도면의 부품표 — 이름이 같은 부품을 가르는 제품 번호(파일의 글 둘. 도면의 글이라 옮기지 않는다)
  "app/partnames.ts tmpl ' ('": 1,
  // 608차: 다 놓지 못한 조립에서 저장하는 종이의 파일 이름 뒤(옮긴 말을 넣은 뒤에 잇는다. 도면의 글이라 화면 사전을 타지 않는다)
  "app/placed.ts tmpl ' ('": 1,
  // 둠: 겹친 것 고르기 목록 「#번호 · 이름」·「이름 · 자리 이름」
  "app/picklist.ts tmpl ' · '": 3,
  // 사전 안: PMI 표 이름 버튼 말풍선 둘(틀 「{0} · #{1}{2} · 누르면 강조(…)」 — 아래 (다)), 둠: 의미 PMI 칸 말풍선 「형식 이름 · #번호」·저장된 보기 말풍선
  "app/pmiview.ts tmpl ' · '": 4,
  // 둠: 물리 속성 관성 값·대화 상자 제목 「물리 속성 · 이름표」·닫힌/열린 수·재질 · 밀도
  "app/propsview.ts join ' · '": 2,
  "app/propsview.ts piece ' · '": 1,
  "app/propsview.ts tmpl ' · '": 2,
  // 뺌: CSS transform
  "app/sectionbar.ts tmpl ', '": 1,
  // 둠: 단면 성질(560차) — 부품 고르기 칸 「이름 · 바디 2 · 넓이」와 축 「x = +X · y = +Z」, CSV 이름 칸(파일 이름 사이), 뺌: CSV 머리 줄의 단위 「 (mm²)」
  "app/sectionview.ts join ' · '": 1,
  "app/sectionview.ts piece ' · '": 1,
  "app/sectionview.ts tmpl ' ('": 2,
  "app/sectionview.ts tmpl ' · '": 5,
  // 둠: 스냅 이름 「잠근 X축 · 모서리 위」·「… · 잠금」
  "app/snap.ts tmpl ' · '": 3,
  // 셈 밖 꼴: 단면 윤곽 DXF 파일 안의 영어 설명 줄 「OpenCAD STEP section: …」(파일 글 — 화면 글이 아니다, 559차)
  "app/sectiondxf.ts tmpl ': '": 1,
  // 셈 밖 꼴: 투영도 DXF 파일 안의 영어 설명 줄 「OpenCAD STEP projection: …」(파일 글 — 화면 글이 아니다, 562차)
  // 574차: 그 줄의 단면 이름 나열 「sections A-A, B-B」와 도면에 적는 평면의 방향 「PLANE NORMAL 0.6, 0, 0.8」(파일 글). 뺌: 저장 알림의 단면 이름 나열(「A–A, B–B」 — 언어 없는 글자)
  "app/projectdxf.ts join ', '": 1,
  // 575차: 거기 꺾는 자리 나열 「OFFSET ALONG 1, 0, 0 AT 35, 65」 하나 더, 이은 단면의 자리 「Y = 20 → 58 mm」(수와 화살표 — 언어 없는 글자)
  "app/cutsheet.ts join ', '": 2,
  "app/cutlist.ts join ' → '": 1,
  // 575차: 꺾는 자리 칸의 이름표 「꺾는 자리 1: X =」 — 통째 글이 사전 열쇠라 언어마다 제 부호로(중국어 「：」)
  "app/cutlist.ts tmpl ': '": 1,
  // 588차: 판금 전개도 — 칸 이름 「펼친 길이: 1」(통째 글이 사전 열쇠), 크기 · 굽힘 · 구멍 조각, 부품 이름과 까닭 사이, 단위 「 (mm)」, DXF의 주석 줄(아스키 — 화면 아님), PDF 머리 「판금 전개도 — 이름」(옮긴 글과 파일 글)
  // 590차: 그 가운데 종이와 DXF에 적는 것은 flatjob.ts로 옮겼다
  "app/flatjob.ts join ' · '": 1,
  "app/flatjob.ts tmpl ' ('": 1,
  "app/flatjob.ts tmpl ' — '": 1,
  "app/flatjob.ts tmpl ', '": 2,
  "app/flatview.ts piece ' · '": 3,
  "app/flatview.ts piece ' — '": 1,
  "app/flatview.ts tmpl ' ('": 1,
  "app/flatview.ts tmpl ' / '": 2,
  // 590차: 부품 도면 한 벌 — 켠 부품 · 쪽수 · 시간의 조각과 부품 번호의 나열 · 그린 수 「3 / 12」(수), 표제란의 재질 · 질량과 부품표의 셈(조각마다 옮긴 글), 부품 번호의 나열, 이름과 제품 번호 「이름 (번호)」(파일 글), CSV 머리의 단위, PDF 제목 「부품 도면 — 파일」(옮긴 글과 파일 글)
  "app/drawset.ts join ', '": 1,
  "app/drawset.ts piece ' · '": 3,
  "app/drawset.ts tmpl ' / '": 1,
  // 593차: 체결 부품 표 — 볼트와 조인 부품 사이의 화살표, 부품 번호의 나열(수), 한계 칸의 단위, 고른 것의 이름 「조인 볼트 2 → 1, 1 · …」(통째 글이 사전 열쇠), 와셔의 규격과 치수 · 두 지름(수)
  "app/fastview.ts join ', '": 5,
  "app/fastview.ts piece ' → '": 1,
  "app/fastview.ts tmpl ' ('": 1,
  "app/fastview.ts tmpl ' · '": 1,
  "app/fastview.ts tmpl ' → '": 1,
  "app/fastwords.ts tmpl ' / '": 1,
  "app/fastwords.ts tmpl ' · '": 1,
  // 593차: 그 PDF와 CSV(조각마다 옮긴 뒤 잇는다) — 까닭의 사이, 부품 번호와 이름의 나열(수 · 파일 글), 머리의 단위, 제목과 한계의 이름
  // 609차: 조일 공구의 표 — 옮긴 조각들(쓴 치수 · 까닭)과 볼트 번호의 나열, 조이는 차례
  "app/fastpaper.ts join ' → '": 1,
  "app/fastpaper.ts tmpl ', '": 1,
  "app/fastpaper.ts join ' · '": 3,
  "app/fastpaper.ts join ', '": 14,
  "app/fastpaper.ts tmpl ' ('": 4,
  "app/fastpaper.ts tmpl ' — '": 2,
  "app/fastpaper.ts tmpl ' / '": 1,
  "app/fastpaper.ts tmpl ': '": 5,
  // 609차: 조일 공구의 칸 — 볼트 번호와 부품 이름(파일의 글)의 나열, 조이는 차례, 옮긴 조각들 사이, 공구와 그 답, 단위, 진행
  // 611차: 용접 토치 — 부품의 이름과 이음의 번호를 잇는 쉼표, 차례의 화살표, 조각 사이의 가운뎃점(화면 · 종이)
  "app/torchask.ts join ', '": 2,
  "app/torchask.ts tmpl ' / '": 1,
  "app/torchask.ts tmpl ' ('": 1,
  "app/torchpaper.ts join ' · '": 3,
  "app/torchpaper.ts join ' → '": 1,
  "app/torchpaper.ts join ', '": 4,
  "app/torchpaper.ts tmpl ' ('": 3,
  "app/torchpaper.ts tmpl ' — '": 1,
  "app/torchview.ts join ' → '": 1,
  "app/torchview.ts join ', '": 3,
  "app/torchview.ts piece ' · '": 4,
  "app/torchview.ts piece ' — '": 1,
  "app/torchview.ts tmpl ' ('": 1,
  "app/wrenchask.ts join ', '": 4,
  // 613차: 여러 공구를 견주기 — 볼트의 번호들, 번호와 까닭 사이, 되는 수 / 모두
  "app/wrenchtries.ts join ', '": 2,
  "app/wrenchtries.ts piece ' — '": 1,
  "app/wrenchtries.ts tmpl ' / '": 1,
  "app/wrenchview.ts join ' → '": 1,
  "app/wrenchview.ts piece ' · '": 3,
  "app/wrenchview.ts piece ' — '": 1,
  "app/wrenchview.ts tmpl ' ('": 1,
  "app/wrenchview.ts tmpl ' / '": 1,
  // 618차: 볼트 종류 줄이기 — 번호들, 지금 → 바꿀 길이, 그대로 두는 두 길이, 까닭 사이, 단위의 괄호, 살 수 있는 길이의 칸, 잰 수 / 모두
  "app/boltlenask.ts join ', '": 1,
  "app/boltlenask.ts tmpl ' → '": 1,
  "app/boltlenask.ts tmpl ', '": 1,
  "app/boltlenpaper.ts join ' · '": 2,
  "app/boltlenpaper.ts join ', '": 3,
  "app/boltlenpaper.ts tmpl ' ('": 2,
  "app/boltlenpaper.ts tmpl ' · '": 2,
  "app/boltlenpaper.ts tmpl ': '": 2,
  "app/boltlenview.ts join ', '": 2,
  // 620차: 공구까지 본 답의 말 둘(5 → 7)
  "app/boltlenview.ts piece ' · '": 7,
  // 619차: 지금의 답 → 바꾼 뒤의 답, 파일의 길이 → 살 길이
  "app/boltlenview.ts piece ' → '": 1,
  "app/boltswap.ts tmpl ' → '": 1,
  "app/fastpaper.ts tmpl ' → '": 1,
  // 619차: 손이 끼일 데 — 말 사이, 굵기마다의 칸, 단위의 괄호, 제목과 파일 이름, 이름 붙인 값
  // 620차: 이어 움직이기 — 이음의 번호들, 단위의 괄호, 부품 이름과 값, 제목과 파일 이름, 핀 → 함께 움직이는 부품
  "app/linkask.ts join ' · '": 2,
  // 622차: 좁은 범위들의 나열
  "app/linkask.ts join ', '": 1,
  // 625차: 「가장 빠르게 돌 때 53바퀴/분, 246°에서」(온 글이 사전의 한 열쇠)
  "app/linkpace.ts tmpl ', '": 1,
  // 625차: 지우지 못한 글의 보기 셋(오류 글의 끝), 남은 글의 줄 끝에 덧붙는 말
  // 627차: 자리마다 담는 바디가 다른 같은 부품의 둘째 이름부터 「 (2)」
  "app/scrubask.ts tmpl ' ('": 2,
  "app/scrubjob.ts join ', '": 1,
  "app/scrubview.ts piece ' · '": 1,
  "app/linkpaper.ts join ' · '": 1,
  "app/linkpaper.ts join ', '": 2,
  // 625차: 부품마다의 빠르기 — 「빠르기 (단위)」와 「그 자세 (단위)」 둘, 「끄는 빠르기: 60바퀴/분」과 칸의 이름 둘
  "app/linkpaper.ts tmpl ' ('": 15,
  "app/linkpaper.ts tmpl ' · '": 5,
  "app/linkpaper.ts tmpl ' — '": 1,
  "app/linkpaper.ts tmpl ' → '": 1,
  "app/linkpaper.ts tmpl ': '": 10,
  // 622차: 찾은 틈을 읽어 줄 글, 모형에서 센 두 잇수
  "app/linkview.ts join ' · '": 4,
  "app/linkview.ts tmpl ' · '": 1,
  "app/linkview.ts piece ' · '": 8,
  "app/linkview.ts piece ' → '": 1,
  // 625차: 끄는 빠르기 칸의 단위 「 (mm)」
  "app/linkview.ts tmpl ' ('": 4,
  "app/linkview.ts tmpl ', '": 2,
  "app/pinchask.ts join ' · '": 1,
  "app/pinchpaper.ts join ' · '": 3,
  "app/pinchpaper.ts tmpl ' ('": 3,
  "app/pinchpaper.ts tmpl ' · '": 5,
  "app/pinchpaper.ts tmpl ' — '": 1,
  "app/pinchpaper.ts tmpl ': '": 4,
  "app/pinchview.ts piece ' · '": 5,
  "app/pinchview.ts tmpl ' ('": 1,
  "app/boltlenview.ts tmpl ' ('": 2,
  "app/boltlenview.ts tmpl ' / '": 1,
  // 614차: 상자에 담기 — 옮긴 조각들 사이, 부품 번호의 목록, 단위, 상자의 번호와 수
  "app/packpaper.ts join ' · '": 6,
  "app/packpaper.ts join ', '": 6,
  "app/packpaper.ts tmpl ' ('": 11,
  "app/packpaper.ts tmpl ' / '": 2,
  "app/packpaper.ts tmpl ' · '": 7,
  "app/packpaper.ts tmpl ' — '": 2,
  "app/packpaper.ts tmpl ': '": 5,
  "app/packview.ts join ', '": 2,
  "app/packview.ts piece ' · '": 13,
  "app/packview.ts tmpl ' ('": 1,
  "app/packview.ts tmpl ' / '": 1,
  // 616차: 빼는 차례 — 부품 이름의 목록, 옮긴 조각들 사이(방향 · 거리 · 무게), 끝마다의 공구, 무게의 괄호, 단위
  "app/pullask.ts join ', '": 1,
  "app/pullpaper.ts join ' / '": 1,
  "app/pullpaper.ts join ' · '": 2,
  "app/pullpaper.ts join ', '": 1,
  "app/pullpaper.ts tmpl ' ('": 3,
  "app/pullpaper.ts tmpl ' · '": 6,
  "app/pullpaper.ts tmpl ' — '": 2,
  "app/pullview.ts join ', '": 2,
  "app/pullview.ts piece ' · '": 7,
  "app/pullview.ts piece ' — '": 1,
  "app/pullview.ts tmpl ' ('": 1,
  "app/pullview.ts tmpl ' / '": 1,
  // 617차: 전에 만든 부품 찾기 — 다른 것의 조각들 사이, 갈래와 부품 이름, 읽지 못한 파일과 까닭, 이름의 목록, 단위와 바디의 괄호, 부품표 칸의 파일과 갈래
  "app/madepaper.ts join ' · '": 1,
  "app/madepaper.ts join ', '": 1,
  "app/madepaper.ts tmpl ' ('": 3,
  "app/madepaper.ts tmpl ' · '": 2,
  "app/madepaper.ts tmpl ' — '": 1,
  "app/madepaper.ts tmpl ': '": 2,
  "app/madeview.ts join ', '": 3,
  "app/madeview.ts piece ' · '": 5,
  "app/madeview.ts piece ' — '": 1,
  "app/madeview.ts tmpl ' ('": 1,
  "app/madeview.ts tmpl ' / '": 1,
  "app/madeview.ts tmpl ' · '": 1,
  // 615차: 칠할 넓이 — 옮긴 조각들 사이, 가릴 것의 목록과 번호의 목록, 단위, 이론 값의 풀이
  "app/coatpaper.ts join ' · '": 2,
  "app/coatpaper.ts join ', '": 2,
  "app/coatpaper.ts tmpl ' ('": 2,
  "app/coatpaper.ts tmpl ' · '": 6,
  "app/coatpaper.ts tmpl ' — '": 2,
  "app/coatpaper.ts tmpl ': '": 2,
  "app/coatview.ts piece ' / '": 1,
  "app/coatview.ts piece ' · '": 19,
  "app/coatview.ts tmpl ' ('": 1,
  // 612차: 액이 고이는 데 — 자세와 부피, 겹친 두 부품, 옮긴 조각들 사이, 단위와 진행
  "app/drainask.ts tmpl ' · '": 1,
  // 613차: 까닭이 같은 고임의 번호들
  "app/drainpaper.ts join ', '": 1,
  "app/drainpaper.ts join ' / '": 1,
  "app/drainpaper.ts join ' · '": 1,
  "app/drainpaper.ts tmpl ' ('": 1,
  "app/drainpaper.ts tmpl ' · '": 1,
  "app/drainpaper.ts tmpl ' — '": 2,
  "app/drainview.ts piece ' / '": 1,
  "app/drainview.ts piece ' → '": 1,
  "app/drainview.ts piece ' · '": 4,
  "app/drainview.ts tmpl ' ('": 1,
  "app/drainview.ts tmpl ' · '": 2,
  // 610차: 들어 올릴 때 — 줄의 번호와 좌표의 나열, 나사 호칭의 갈래, 옮긴 조각들 사이, 단위와 진행
  // 626차: 호스와 케이블 — 좌표 셋, 끝과 이름, 단위의 괄호
  // 627차: 움직일 때의 호스 — 모자라는 자세들, 붙잡은 데와 이름, 자세와 길이, 단위의 괄호
  "app/hosemoveask.ts join ', '": 1,
  "app/hosemoveview.ts piece ' · '": 15,
  "app/hosemoveview.ts piece ' → '": 1,
  "app/hosemoveview.ts tmpl ' ('": 1,
  "app/hosemoveview.ts tmpl ' · '": 2,
  // 630차: 기어의 이 — 기초 피치 둘과 축 사이 둘, 부품의 이름들, 잇수의 비(18 : 45), 단위의 괄호, 비고의 나열(세미콜론)
  "app/gearask.ts tmpl ', '": 2,
  "app/gearpane.ts join ' · '": 1,
  "app/gearpane.ts piece ' · '": 7,
  "app/gearpane.ts tmpl ' · '": 5,
  "app/gearpane.ts tmpl ': '": 1,
  "app/gearpaper.ts join ' · '": 2,
  "app/gearpaper.ts tmpl ' ('": 6,
  "app/gearpaper.ts tmpl ' · '": 16,
  "app/gearpaper.ts tmpl ' — '": 1,
  "app/gearpaper.ts tmpl ': '": 4,
  "app/gearview.ts piece ' · '": 1,
  // 629차: O링 자리 — 넣지 않은 것의 이름들, 부품의 이름들, 지름 둘, 단위의 괄호, 비고의 나열(세미콜론), 범위의 이름과 값
  // 630차에 치수의 글을 oringask.ts로 옮기고, 압력이 오는 쪽(쌍점)과 지난번과 달라진 것의 나열을 더함
  "app/oringask.ts join ' · '": 1,
  "app/oringask.ts tmpl ' / '": 1,
  "app/oringask.ts tmpl ', '": 1,
  "app/oringpane.ts join ' · '": 1,
  "app/oringpane.ts piece ' · '": 12,
  "app/oringpane.ts tmpl ' ('": 1,
  "app/oringpane.ts tmpl ' → '": 2,
  "app/oringpane.ts tmpl ' · '": 1,
  "app/oringpaper.ts join ' · '": 3,
  "app/oringpaper.ts tmpl ' ('": 5,
  "app/oringpaper.ts tmpl ' · '": 8,
  "app/oringpaper.ts tmpl ' — '": 1,
  "app/oringpaper.ts tmpl ' → '": 1,
  "app/oringpaper.ts tmpl ': '": 8,
  "app/oringview.ts piece ' · '": 1,
  // 628차: 여러 가닥의 배선 — 지나는 길과 토막(→), 지나는 가닥 · 모이는 가닥의 이름들, 붙은 줄과 자리, 단위의 괄호, 줄의 번호와 까닭. 되돌아가는 구간의 번호들, 끝의 이름들, 읽지 못한 줄의 번호들
  "app/hoseask.ts join ', '": 1,
  "app/hoseview.ts tmpl ': '": 1,
  "app/wiresask.ts join ' · '": 1,
  "app/wiresview.ts join ', '": 1,
  "app/wiresview.ts piece ' · '": 10,
  "app/wiresview.ts piece ' → '": 1,
  "app/hosepaper.ts join ' → '": 3,
  "app/hosepaper.ts join ', '": 2,
  "app/hosepaper.ts join ' · '": 6,
  "app/hosepaper.ts tmpl ' → '": 2,
  "app/hosepaper.ts tmpl ' ('": 10,
  "app/hosepaper.ts tmpl ' · '": 6,
  "app/hosepaper.ts tmpl ' — '": 1,
  "app/hosepaper.ts tmpl ', '": 1,
  "app/hosepaper.ts tmpl ': '": 8,
  "app/hoseview.ts join ', '": 1,
  "app/hoseview.ts piece ' · '": 11,
  "app/hoseview.ts tmpl ' ('": 1,
  "app/liftask.ts join ' / '": 1,
  "app/liftask.ts join ', '": 1,
  "app/liftask.ts tmpl ' · '": 2,
  "app/liftpaper.ts join ' · '": 3,
  "app/liftpaper.ts join ', '": 1,
  "app/liftpaper.ts tmpl ' ('": 8,
  "app/liftpaper.ts tmpl ' · '": 1,
  "app/liftpaper.ts tmpl ' — '": 1,
  "app/liftview.ts join ' / '": 1,
  "app/liftview.ts join ', '": 2,
  "app/liftview.ts piece ' · '": 11,
  "app/liftview.ts tmpl ' ('": 1,
  "app/liftview.ts tmpl ' / '": 2,
  // 593차: 끼움 표와 체결 부품 표의 틀 — 줄 밑 조각의 사이, 찾는 수 「3 / 12」와 지금 자리 「2 / 4」(수)
  "app/findgroup.ts piece ' · '": 1,
  "app/findgroup.ts tmpl ' / '": 2,
  // 591차: 끼움 표 — 줄 밑 치수 조각과 까닭의 사이, 두 부품 사이의 화살표, 한계 칸의 단위, 찾는 수 「3 / 12」 · 지금 자리 「2 / 4」 · 두 지름 「Ø8 / Ø9」(수), 고른 것의 이름(통째 글이 사전 열쇠)
  // 602차: 벤딩 표 — 끝의 각과 반지름의 나열(수), 줄 밑의 조각 사이, 이름 「벤딩 3 · Ø16 × 1.5 · 574」, 머리의 단위. 파일(bendpaper.ts)은 조각마다 옮긴 뒤 잇는다
  // 603차: 앞 판과 견준 것의 비고(조각마다 옮긴 뒤 「, 」로), 줄 밑의 「60° → 45°」(수)
  "app/bendpaper.ts join ', '": 1,
  "app/bendpaper.ts join ' · '": 3,
  "app/bendpaper.ts tmpl ' ('": 6,
  "app/bendpaper.ts tmpl ' — '": 1,
  "app/bendview.ts join ' · '": 1,
  "app/bendview.ts join ', '": 1,
  "app/bendview.ts piece ' · '": 3,
  "app/bendview.ts tmpl ' → '": 2,
  "app/bendview.ts tmpl ' ('": 1,
  "app/bendview.ts tmpl ' · '": 2,
  // 603차: 움직여 보기 · 간섭의 CSV 머리(단위), 용접 표 — 쪽마다의 길이와 두께(수)의 나열, 줄 밑의 조각 사이, 칸의 단위. 파일(weldpaper.ts)은 조각마다 옮긴 뒤 잇는다
  "app/hitcsv.ts tmpl ' ('": 2,
  "app/weldpaper.ts join ' / '": 2,
  // 604차: 줄 밑의 비고, 앞 판에서 달라진 것과 앞 판에만 있는 이음의 나열(1 → 4), 앞 판의 이름과 그 셈의 글 사이. 조각마다 옮긴 뒤 잇는다
  "app/weldpaper.ts join ' · '": 4,
  "app/weldpaper.ts tmpl ' · '": 1,
  "app/weldpaper.ts tmpl ' ('": 4,
  "app/weldpaper.ts tmpl ' / '": 1,
  "app/weldpaper.ts tmpl ' — '": 1,
  "app/weldview.ts join ' / '": 2,
  // 604차: 앞 판에서 달라진 것의 나열(수와 옮긴 글)과 「필릿 → 귀」 · 「100 / 90 → 120 / 90」
  "app/weldview.ts piece ' · '": 5,
  "app/weldview.ts piece ' → '": 1,
  "app/weldview.ts tmpl ' → '": 1,
  // 604차: 깎기 표 — 방향의 세 성분(수), 부품과 치수 조각의 나열, 칸의 단위. 파일(millpaper.ts)은 조각마다 옮긴 뒤 잇는다
  "app/milltable.ts join ', '": 1,
  // 605차: 앞 판에서 달라진 것의 나열(수와 옮긴 글)과 「반지름 5 → 3」, 앞 판에만 있는 치수의 나열(치수마다 빗금)
  "app/millview.ts piece ' · '": 7,
  "app/millview.ts piece ' / '": 1,
  "app/millview.ts tmpl ' → '": 1,
  "app/millview.ts tmpl ' ('": 1,
  "app/millview.ts tmpl ' · '": 2,
  "app/millpaper.ts join ' · '": 3,
  "app/millpaper.ts piece ' / '": 1,
  "app/millpaper.ts tmpl ' · '": 1,
  // 605차: 3D 프린트 표 — 줄 밑의 조각 사이, 부품의 이름과 단위. 파일(printpaper.ts)은 조각마다 옮긴 뒤 잇는다
  "app/printview.ts piece ' · '": 2,
  "app/printview.ts tmpl ' ('": 1,
  "app/printview.ts tmpl ' · '": 6,
  "app/printpaper.ts join ' · '": 2,
  "app/printpaper.ts join ', '": 5,
  "app/printpaper.ts tmpl ' ('": 10,
  "app/printpaper.ts tmpl ' — '": 1,
  "app/printpaper.ts tmpl ': '": 1,
  // 606차: 원판에 앉히기 — 줄 밑의 조각 사이, 배치의 부품(이름과 자리는 수와 파일 글), 진행. 파일(nestpaper.ts)은 조각마다 옮긴 뒤 잇는다. 원판 번호의 나열과 DXF 맨 앞의 주석(아스키)은 옮기지 않는 글
  "app/nestask.ts join ', '": 1,
  "app/nestpaper.ts join ' · '": 5,
  "app/nestpaper.ts join ', '": 1,
  "app/nestpaper.ts tmpl ' ('": 4,
  "app/nestpaper.ts tmpl ' — '": 1,
  "app/nestpaper.ts tmpl ', '": 6,
  "app/nestpaper.ts tmpl ': '": 9,
  "app/nestview.ts piece ' · '": 2,
  "app/nestview.ts tmpl ' ('": 2,
  "app/nestview.ts tmpl ' / '": 2,
  "app/nestview.ts tmpl ' · '": 2,
  "app/nestview.ts tmpl ', '": 1,
  "app/nestview.ts tmpl ': '": 3,
  // 607차: 접는 차례 — 걸음 밑의 조각 사이와 번호의 나열, 진행. 파일(foldpaper.ts)은 조각마다 옮긴 뒤 잇는다. DXF 맨 앞의 주석(아스키)은 옮기지 않는 글
  "app/foldask.ts tmpl ' ('": 1,
  "app/foldpaper.ts join ' · '": 4,
  "app/foldpaper.ts join ', '": 1,
  "app/foldpaper.ts tmpl ' ('": 4,
  "app/foldpaper.ts tmpl ' — '": 3,
  "app/foldpaper.ts tmpl ', '": 1,
  "app/foldpaper.ts tmpl ': '": 1,
  "app/foldview.ts join ', '": 1,
  "app/foldview.ts piece ' · '": 1,
  "app/foldview.ts piece ' — '": 1,
  "app/foldview.ts tmpl ' ('": 1,
  "app/foldview.ts tmpl ' / '": 2,
  // 608차: 드릴 프로그램 — 기계의 글(주석과 G코드)은 옮기지 않는 아스키. 화면은 조각마다 옮긴 뒤 잇는다: 구멍 번호의 나열, 규격의 설명, 없는 값
  "app/drill.ts tmpl ' ('": 2,
  "app/drill.ts tmpl ', '": 1,
  "app/drillask.ts join ' · '": 1,
  "app/drillask.ts tmpl ', '": 3,
  // 609차: 놓기마다의 카드 — 구멍 번호의 나열, 옮긴 조각들 사이, 원점의 세 좌표, 프로그램 번호와 쪽. 표의 단위
  "app/drillsheet.ts tmpl ' ('": 1,
  "app/drillview.ts join ', '": 4,
  "app/drillview.ts piece ' · '": 2,
  "app/drillview.ts tmpl ' · '": 2,
  "app/drillview.ts tmpl ' — '": 1,
  "app/drillview.ts piece ' — '": 1,
  "app/drillview.ts tmpl ' ('": 3,
  "app/drillview.ts tmpl ' / '": 2,
  "app/drillview.ts tmpl ': '": 2,
  "app/millpaper.ts join ', '": 5,
  "app/millpaper.ts tmpl ' ('": 5,
  "app/millpaper.ts tmpl ' — '": 1,
  "app/millpaper.ts tmpl ': '": 1,
  "app/weldview.ts tmpl ' ('": 1,
  "app/weldview.ts tmpl ' / '": 1,
  "app/weldview.ts tmpl ' · '": 2,
  "app/fitsview.ts piece ' → '": 1,
  "app/fitsview.ts tmpl ' ('": 1,
  "app/fitsview.ts tmpl ' / '": 2,
  "app/fitsview.ts tmpl ' · '": 1,
  // 591차: 그 PDF(조각마다 옮긴 뒤 잇는다)와 CSV 머리의 단위, 부품 이름과 제품 번호 「이름 (번호)」(파일 글)
  "app/fitspaper.ts join ' · '": 2,
  "app/fitspaper.ts tmpl ' ('": 1,
  "app/fitspaper.ts tmpl ' · '": 1,
  "app/fitspaper.ts tmpl ' — '": 2,
  "app/fitspaper.ts tmpl ': '": 1,
  "app/fittable.ts tmpl ' ('": 5,
  // 592차: 가공 견적 — 소재 · 무게 · 금액의 조각 사이, 까닭의 나열, 이름과 제품 번호(파일 글). 종이와 CSV는 조각마다 옮긴 뒤 잇고(값의 이름: 값, 구멍 규격의 나열), 머리의 단위와 값은 괄호로
  // 593차: 비스듬히 자른 두 끝의 각 「45° / 30°」(수)
  "app/quote.ts join ' / '": 1,
  "app/quote.ts tmpl ' ('": 2,
  "app/quote.ts tmpl ' / '": 1,
  // 606차: 원판의 줄도(6 → 7)
  "app/quotepaper.ts join ' · '": 7,
  "app/quotepaper.ts join ', '": 1,
  "app/quotepaper.ts tmpl ' ('": 9,
  "app/quotepaper.ts tmpl ' — '": 1,
  "app/quotepaper.ts tmpl ': '": 4,
  // 596차: 두께와 구배 — CSV 머리의 단위, 부품 이름과 바디 수 · 줄 밑의 조각, 한계 칸의 단위와 고른 방향
  "app/moldpaper.ts tmpl ' ('": 11,
  "app/moldview.ts piece ' · '": 2,
  "app/moldview.ts tmpl ' ('": 2,
  // 597차: 움직여 보기 — 움직이는 부품 · 겹쳐 있던 짝의 이름들과 두 쪽의 알림, 줄 밑의 조각과 걸린 부품, 칸의 단위, 끼움 축의 지름과 부품
  // 622차: 빗금을 오리는 CSS 꼴의 점들(글이 아님)
  "app/moveview.ts join ', '": 1,
  "app/moveview.ts join ' · '": 3,
  // 600차: 셈하는 동안의 몫과 남은 시간
  "app/moveview.ts piece ' · '": 3,
  "app/moveview.ts tmpl ' ('": 2,
  "app/moveview.ts tmpl ' · '": 1,
  // 599차: 공차 쌓기 — 지나는 두 면의 차례 「1 → 2」와 이어지는 두 면 「부품 #12 → 부품 #45」(수와 화살표), 줄 밑의 조각들, 범위와 그 밑의 말, 몫의 「0.2 mm · 50%」
  // 600차: 읽어 줄 범위와 그 밑의 말, 요구하는 틈의 두 한계, 새로 알릴 말들, 찾지 못한 면과 치수의 번호들(수), 화살표의 이름 「1 → 2  30 ±0.1」
  // 624차: 두 면 사이의 길의 부품들 「A → B」, 이은 뒤에 읽어 줄 말들, 달라진 치수 「1 → 2: 50 mm → 51 mm」(온 글이 사전의 한 열쇠)
  "app/stackview.ts join ' · '": 4,
  "app/stackview.ts join ' → '": 5,
  "app/stackview.ts join ', '": 3,
  "app/stackview.ts piece ' · '": 5,
  "app/stackview.ts piece ' → '": 2,
  "app/stackview.ts tmpl ' · '": 1,
  "app/stackview.ts tmpl ' → '": 3,
  "app/stackview.ts tmpl ': '": 2,
  // 600차: 공차 쌓기의 표와 그림 — 제목과 사슬의 이름, 부품 이름들, 면의 차례, 지나지 않는 면의 번호들, 범위와 그 밑의 말 · 한계가 온 데와 몫, 비스듬한 치수의 각, 한계 치수의 괄호
  "app/stackpaper.ts join ' · '": 1,
  "app/stackpaper.ts join ' — '": 1,
  "app/stackpaper.ts join ', '": 2,
  "app/stackpaper.ts tmpl ' ('": 1,
  // 624차: 막대 옆의 양 · 몫 · 조일 폭(2 → 4). 면의 차례는 화면과 함께 쓰는 stacksay로
  "app/stackpaper.ts tmpl ' · '": 4,
  "app/stacksay.ts join ' → '": 1,
  "app/stacksay.ts join ', '": 2,
  "app/stacksay.ts tmpl ' → '": 1,
  "app/stacksay.ts tmpl ' ('": 1,
  // 598차: 검사표 — 구멍의 꼬리표들과 데이텀 차례(기계 글자), PDF의 셈 · 머리 · 일반 공차의 줄, 줄 밑의 조각들, 비고(CSV는 쌍반점). 두께와 구배의 PDF — 머리의 줄과 견본의 뜻
  // 598차 검토: 시료마다 더한 여유의 수를 「0.02 0.05 / 0.1」로 가른다. 수만 잇는다
  "app/inspect.ts join ' / '": 1,
  "app/inspect.ts join ', '": 1,
  "app/inspect.ts piece ' | '": 1,
  "app/inspectfind.ts join ', '": 1,
  "app/inspectpaper.ts join ' | '": 1,
  "app/inspectpaper.ts join ' · '": 5,
  "app/inspectpaper.ts join ', '": 2,
  "app/inspectpaper.ts piece ' | '": 1,
  "app/inspectpaper.ts tmpl ' — '": 1,
  "app/inspectpaper.ts tmpl ': '": 1,
  "app/inspectview.ts join ', '": 1,
  "app/inspectview.ts piece ' · '": 3,
  "app/inspectview.ts tmpl ' ('": 1,
  "app/moldpaper.ts join ' · '": 1,
  "app/moldpaper.ts join ', '": 3,
  "app/moldpaper.ts tmpl ' · '": 3,
  "app/moldpaper.ts tmpl ' — '": 1,
  "app/moldpaper.ts tmpl ': '": 3,
  "app/quoteview.ts piece ' · '": 1,
  "app/quoteview.ts tmpl ' ('": 2,
  "app/setjob.ts join ' · '": 4,
  // 594차: 단면이 지나는 구멍의 꼬리표들(A1, B2 — 기호)
  "app/setjob.ts join ', '": 3,
  "app/setjob.ts tmpl ' ('": 2,
  "app/setjob.ts tmpl ' — '": 2,
  // 595차: 부품표의 앞 판 개수 「2 → 4」(수)와, 옮긴 조각들을 잇는 달라진 것의 칸
  "app/setjob.ts tmpl ' → '": 2,
  // 595차: 앞 판의 값 — 견적의 줄과 합 「개수 2 → 3 (+1)」(조각마다 옮긴 뒤 수와 잇는다)
  "app/quote.ts tmpl ' → '": 1,
  "app/quotepaper.ts tmpl ' · '": 2,
  // 595차: 달라진 부품 종류의 수를 잇는 조각과, 재질 · 질량의 앞뒤 「SS400 → SUS304」(파일의 글)
  "app/revise.ts tmpl ' → '": 4,
  "app/revisefield.ts piece ' · '": 1,
  // 595차: 도면 안의 영어 글 「Hole %%c12 (was %%c10), depth 18」 — 구멍 표처럼 옮기지 않는 CAD 글자
  "app/changewords.ts join ', '": 2,
  "app/changewords.ts tmpl ' ('": 2,
  "app/changewords.ts tmpl ': '": 1,
  "app/dims.ts tmpl ' ('": 1,
  "app/holesheet.ts tmpl ': '": 1,
  "app/projectrun.ts join ', '": 1,
  "app/projectdxf.ts tmpl ' ('": 1,
  "app/projectdxf.ts tmpl ', '": 1,
  "app/projectdxf.ts tmpl ': '": 1,
  // 셈 밖 꼴: 조립 차례 PDF의 말에 끼우는 부품 번호 「1, 2」(파일 글 — 말은 585차부터 사전에서 옮긴 틀이다)
  // 587차: 길이 닿는 부품의 번호와 하위 조립의 글자 「3, A」 하나 더
  "app/steppdf.ts join ', '": 3,
  // 587차: 부품표 CSV의 「끼우는 단계」 칸 「2, 5」와 조립 차례의 부품 번호 「3, 4」(수와 글자 — 언어 없는 글자), 고른 부품들의 이름(파일 글), 합친 단계의 사람이 적은 말 「a / b」
  "app/bom.ts join ', '": 1,
  "app/stepview.ts join ', '": 3,
  "app/stepedit.ts join ' / '": 1,
  // 587차: 버튼 이름 「앞으로: 3단계」 · 「할 일: 3단계」 — 통째 글이 사전 열쇠라 언어마다 제 부호로. 이름 마디 사이(파일 글)
  "app/stepview.ts tmpl ': '": 2,
  "app/stepview.ts piece ' · '": 2,
  // 셈 밖 꼴: PDF 쪽 내용의 글 명령 「… Tm (글) Tj」(파일 글 — 화면 글이 아니다, 565차)
  "app/pdf.ts tmpl ' ('": 1,
  // 둠: 표준 뷰 말풍선 키 목록(틀 「표준 뷰 ({0})」의 자리 값)
  "app/toolbar.ts join ' · '": 1,
  // 둠: 스냅 이름 · 만남 자리
  "app/trackdir.ts tmpl ' · '": 1,
  // 둠: 나무 줄 말풍선 줄·「이름 · 바디 N」, 뺌: 나무 이름 · 자리 이름·「몸체 이름 / 항목 이름」(파일 이름 사이)
  "app/treeview.ts join ' · '": 2,
  "app/treeview.ts piece ' · '": 1,
  "app/treeview.ts tmpl ' / '": 1,
  "app/treeview.ts tmpl ' · '": 2,
  // 고르지 않음: 해석기 경고 까닭 목록 「… (까닭 2, 까닭 1)」 — 중국어·일본어 화면에서 반각 괄호·쉼표(사전은 「（」·zh 「，」·ja 「、」)지만 까닭 수·종류가 바뀌어
  // 한글 든 틀 하나로 못 옮긴다(한글 없는 목록 틀 「{0}, {1}」은 모든 쉼표 글을 잡는 짧은 앞머리 — ci-guard 9번 기호 열쇠와 같은 위험; README 남은 일 237차 줄)
  "app/warnparts.ts piece ' ('": 1,
  "app/warnparts.ts piece ', '": 1,
  "app/warnparts.ts piece ')'": 1,
  // STEP STL 변환 쪽(src/convert): 결과 칸 제목 「STL로 변환 · 곡면 품질 보통(빠름)」의 옮긴 마디 사이·결과 줄 「삼각형 n · 단위 mm」(번역기가 「 · 」 조각마다 옮긴다 —
  // 앱 treeview 「· #n · 삼각형 n」 꼴)·옮긴 요약과 옮기지 않는 크기 사이 — 가운뎃점은 다섯 언어 그대로
  // 515차: 결과 줄 끝 「 · 원점 가까이로 옮김(…)」(같은 「 · 」 조각 — 그 조각은 아래 rules.ts 틀)
  // 552차: 결과 칸 제목 끝의 「 · 숨긴 형상도 넣기」(앞 형식 · 품질 조각과 같은 꼴 — 마디를 나눠 저마다 옮김)
  "convert/page.ts piece ' · '": 2,
  "convert/page.ts tmpl ' · '": 2,
  // 사전 안: 결과 줄 조각 틀 「원점 가까이로 옮김(X {0}, Y {1}, Z {2})」(통째 열쇠 — 결과 줄이 「 · 」로 갈리니 성분 사이는 쉼표, 515차)
  "convert/rules.ts tmpl ', '": 2,
  "convert/tool.ts piece ' · '": 1,
  // 셈 밖 꼴: 쪽 HTML과 어긋난 개발 오류 글(「step-stl-converter: missing #cv-…」 — 화면 글이 아니다)
  "convert/tool.ts tmpl ': '": 1,
  // 규격 부품 CAD 쪽(src/parts): 크기 고르기 글 「6205 (25×52×15)」·「8×7 (d 22~30)」·「10 (M10)」 — 한글 없는 옮기지 않는 글(호칭과 치수)이라 다섯 언어 그대로
  "parts/page.ts tmpl ' ('": 3,
  // 셈 밖 꼴: STEP 파일 머리 설명 「호칭 — 모형 설명」(파일 글 — 화면 글이 아니다)
  "parts/step.ts tmpl ' — '": 1,
};

describe('237차: 코드가 이어 붙이는 문장부호 자리(원문 셈)', () => {
  // STEP STL 변환 쪽: 결과 칸 제목·결과 줄 조각 넷(piece 2·tmpl 2)을 더해 92 → 96. 규격 부품 CAD 쪽: 크기 고르기 글 셋·STEP 파일 설명 하나(tmpl 4) 96 → 100
  // 515차: 먼 모형의 STL 옮김 알림 틀 둘 · 변환 쪽 결과 줄 하나 · 그 조각 틀 둘(tmpl 5) 100 → 105
  // 520차: ZIP 안내의 「, … +N」 틀 하나를 뺌(나머지 이름을 모두 담음 — tmpl 1) 105 → 104
  // 536차: 번역층이 화살표 조각마다 옮겨 다시 잇는 자리 하나(join 1) 107 → 108
  // 539차: 여러 개 고르기 이름표가 표현 PMI를 따로 세는 자리 하나(doc.ts multiLabel 「부품 1개 · PMI 2개」 — 「부품 2개 · 바디 1개」와 같은 꼴, 번역층이 「 · 」 조각마다 옮김) 108 → 109
  // 549차: 이름이 같은 간섭 쌍에 붙이는 자리 셋(panelview.ts partPlaces — 「부품 · 자리」 · 「윗조립 › 부품」 · 「이름 (2)」, join 1 · tmpl 2) 109 → 112
  // 550차: PMI 값 글(한계 · 적힌 뜻 · 단위 길이마다 — join 1 · tmpl 3) 112 → 116
  // 552차: 변환 쪽 제목의 숨긴 형상 조각 하나(piece 1) · 속성 이름 「정의 · 값 이름」(tmpl 1) 116 → 118
  // 553차: 부품표 CSV의 머리 줄 단위 괄호(bom.ts — tmpl 4) 118 → 122
  // 554차: 형상이 다른 파일에 있는 부품의 파일 이름 — 경고 · ZIP 조립 이름 · 나무 줄 · 부품표 비고(piece 1 · join 5 · tmpl 2) 122 → 130
  // 555차: 이은 조립의 파일 이름 나열(알림 · 정보 탭 — join.ts 2 · infoview 1, archive −1)과 번호 뒤 파일 이름 「#12 (bolt.stp)」(화면 · 측정 기록 · PMI CSV — tmpl 3), 맴도는 참조 「A → B」(tmpl 1) 130 → 136
  // 556차: 정보 탭의 모자란 부품 파일 나열(join 1) · GLB가 그물 이름에서 부품 이름을 떼는 자리(tmpl 1) 136 → 138
  // 557차: 구멍 표 — 줄 밑 낱말 사이(piece 2), CSV 머리 단위 · 단의 각(tmpl 「 (」 4), 찾는 수(「 / 」 1), 이름표(「 · 」 1) 138 → 146
  // 558차: 고른 면들의 값(piece 3) 146 → 149
  // 559차: 측정 기록의 두 면 사이 값과 단면 윤곽 DXF의 설명 줄(tmpl 2) 149 → 151
  // 560차: 단면 성질(piece 1·join 1·tmpl 7)과 구멍 자리 CSV(tmpl 1) 151 → 161. 562차: 투영도 DXF의 설명 줄(tmpl 3) 161 → 164. 564차: 투영도의 구멍 표(tmpl 2) 164 → 166. 565차: PDF의 글 명령(tmpl 1) 166 → 167. 566차: 앞 판과 견주기(piece 1·join 3·tmpl 6) 167 → 177. 567차: 달라진 면의 CSV 비고(join 1 — 조각마다 옮긴 뒤 잇는다)와 앞뒤 값 「8 → 9 mm」(tmpl 1 — 수뿐) 177 → 179. 568차: 달라진 치수 · 색 · 속성(piece 3·join 5·tmpl 2) 179 → 189. 570차: 차이 보고서(piece 4·join 5·tmpl 4) 189 → 202. 571차: 피치원(tmpl 3) 202 → 205. 572차: 줄 · 격자(tmpl 2) 205 → 207. 574차: 단면 이름과 평면의 방향(join 3) 207 → 210. 575차: 꺾는 자리와 이은 평면들의 자리(join 2) · 꺾는 자리 칸의 이름표(tmpl 1) 210 → 213. 579차: 도면의 부품표(tmpl 1) 213 → 214. 584차: 조립 차례 PDF에 적는 영어 말(join 2·tmpl 3) 214 → 219. 585차: 그 말을 사전에서 옮긴 틀로(tmpl −3) 219 → 216
  it('src의 이어 붙이는 자리가 감사 표와 같다 — 새 자리는 판정과 함께 표에', () => {
    expect(joinCounts(SRC)).toEqual(JOINS);
  });

  it('코드 쌍점 조각은 0이고(중국어 쌍점은 모든 묶음 「：」), 쉼표·괄호 조각은 고르지 않은 해석기 경고 까닭 목록뿐', () => {
    const got = Object.keys(joinCounts(SRC));
    expect(got.filter((k) => / (piece|join) ': '$/.test(k))).toEqual([]);
    expect(got.filter((k) => / piece '(, | \(|\))'$/.test(k))).toEqual(["app/warnparts.ts piece ' ('", "app/warnparts.ts piece ', '", "app/warnparts.ts piece ')'"]);
  });

  it('셈이 헛돌지 않는다: 조각 쌍점·템플릿 쌍점·join은 잡고, 가르기 인자·주석·객체 열쇠·한글 든 원문·정규식 글은 셈 밖', () => {
    expect(joinsOf("t.replaceChildren(...[h('span', {}, '고른 것'), ': ', h('span', {}, x)]);")).toEqual(["piece ': '"]);
    expect(joinsOf('const s = `${tr(a)}: ${b}`;')).toEqual(["tmpl ': '"]);
    expect(joinsOf("a.join(', '); a.split(', '); x.includes(' · ');")).toEqual(["join ', '"]);
    expect(joinsOf("// [a, ': ', b]\n/* [a, ' · ', b] */ const o = { ': ': 1 }; const t = `고른 것: ${x}`;")).toEqual([]);
    expect(joinsOf("const r = /'/g; const p = [x, ' · ', y]; const q = c ? ' — ' : '';")).toEqual(["piece ' · '", "piece ' — '"]);
    // 아님 단언 뒤 나눗셈을 정규식으로 읽으면 뒤 글이 어긋난다(고치기 전 셈에서 propsview.ts 조각 하나를 놓침)
    expect(joinsOf("const a = `${f.num(d.x! / 1000, 3)} g/cm³`; const p = [x, ' · ', y];")).toEqual(["piece ' · '"]);
  });
});

// ───────────────────────── (나) 고친 자리: 상태 막대 ─────────────────────────

const APP = readFileSync(join(SRC_DIR, 'app/app.ts'), 'utf8');
const cut = (re: RegExp): string => {
  const m = re.exec(APP)?.[1];
  if (!m) throw new Error(`app.ts에서 찾지 못함: ${re}`);
  return m;
};
const SEL_TEXT = cut(/\n {2}private selectionText\(d: StepDoc\): \(Node \| string\)\[\] \{\n([\s\S]*?)\n {2}\}\n/).replace(/(\w)!\./g, '$1.');
const STATUS_MAKE = cut(/\n\s*(this\.statusSel = h\('div', [^\n]*\);)\n/);
const STATUS_FILL = cut(/\n(\s*this\.statusSel\.replaceChildren\(\n[\s\S]*?\n\s*\);)\n/);
const STATUS_TITLE = cut(/\n\s*(this\.statusSel\.title = this\.statusSel\.textContent \?\? '';)\n/);

/** 상태 막대 고른 것 칸(앱이 만드는 칸 — data-i18n-ui·selectionText 조각·막대 말풍선) */
function status(d: object): HTMLElement {
  // 538차: 3D에서 누른 PMI는 selectionName(537차 pickLabel — 이름 없으면 「PMI 종류」)으로 — 아래 첫 칸만 부른다
  const self = { fmt: new Fmt('mm'), entMeasuring: false, measuring: false, ent: { pmiTypeLabel }, selectionName: () => `PMI ${pmiTypeLabel(PMI_KIND)}` };
  const sel = new Function('d', 'h', 'productAt', 'isolateText', SEL_TEXT).call(self, d, h, productAt, isolateText) as (Node | string)[];
  const bar: { statusSel?: HTMLElement } = {};
  new Function('h', STATUS_MAKE).call(bar, h);
  new Function('sel', 'detail', 'sp', 'lock', 'h', STATUS_FILL).call(bar, sel, [], null, null, h);
  new Function(STATUS_TITLE).call(bar);
  return bar.statusSel!;
}
const fill = (t: string, ...v: string[]): string => t.replace(/\{(\d+)\}/g, (_, i: string) => v[Number(i)] ?? '');

const PMI_KIND = 'ANNOTATION_CURVE_OCCURRENCE';
/** 고른 묶음 이름표(여러 개 고르기·이름 없는 PMI 묶음·레이어 — 이름은 FSI로 갇힘) */
const GROUPS = ['부품 2개', 'PMI 곡선 주석', `레이어 ${isolateText('L1')}`];
const doc = (o: object) => ({ measure: null, selKey: null, products: [], pick: null, pmi: { presentations: [] }, items: null, body: null, ...o });

describe('237차: 상태 막대 이름 없는 PMI·고른 묶음은 있는 틀 하나로(다섯 언어) — 538차: 3D에서 누른 PMI도 「고른 것: {0}」', () => {
  it.each(['ko', 'en', 'ja', 'zh-CN', 'de'])('%s: 글은 틀 값 꼴이고 막대 말풍선과 같다(한국어 글은 그대로)', async (code) => {
    const cells = [
      status(doc({ pick: { id: 'p1', kind: 'line', point: [0, 0, 0] }, pmi: { presentations: [{ id: 'p1', name: '', type: PMI_KIND }] } })),
      ...GROUPS.map((label) => status(doc({ items: { ids: ['a', 'b'], label } }))),
    ];
    const root = h('div', {}, ...cells);
    document.body.append(root);
    history.replaceState(null, '', `/?lang=${code}`);
    const dispose = await installLocalization(root);
    try {
      const kind = pmiTypeLabel(PMI_KIND);
      expect(kind).toBe('곡선 주석');
      // 538차: 첫 칸(3D에서 누른 이름 없는 PMI)은 PMI 탭 길의 묶음 이름표(GROUPS[1] 「PMI 곡선 주석」)와 같은 글
      const want = [`PMI ${kind}`, ...GROUPS].map((g) => (code === 'ko' ? `고른 것: ${g}` : fill(catalogs[code]!['고른 것: {0}']!, translate(g, code))));
      expect(want[0]).toBe(want[2]);
      expect(cells.map((c) => c.textContent)).toEqual(want);
      // 막대 말풍선(번역 전 글 통째 — 211차)과 같은 꼴: 전에는 중국어 글만 조각 사이 반각 「: 」, 말풍선은 틀 값 「：」
      expect(cells.map((c) => c.title)).toEqual(want);
      if (code === 'zh-CN') for (const t of want) expect(t).toMatch(/：/);
      if (code !== 'ko') for (const t of want) expect(t).not.toMatch(/[가-힣]/);
    } finally {
      dispose();
      root.remove();
    }
  });
});

// ───────────────────────── (다) 사전 값만 고친 것(일본어) ─────────────────────────

describe('237차: 사전 안 틀·남은 일 둘의 일본어 꼴', () => {
  it('` · `가 든 틀의 일본어·중국어 값은 반각 ` · `(사전 다수) — PMI 표 이름 버튼 말풍선·아래 띠 「 · N개」, 일본어 「＃」 없음', () => {
    // 둔 것: 작성자 이름(값은 영문 이름 하나), 일본어 `· 무늬 {0}/{1}`·`· 법선 {0}`(앱이 그리지 않는 코어 개발 화면 글·쓰는 곳 없음 — 이번 감사는 src 이어 붙임)
    const KNOWN: Record<string, string[]> = { ja: ['김규태 · Sean Kim', '· 무늬 {0}/{1}', '· 법선 {0}'], 'zh-CN': ['김규태 · Sean Kim'] };
    for (const code of ['ja', 'zh-CN']) {
      const bad = Object.entries(catalogs[code]!)
        .filter(([k]) => (k.includes(' · ') || k.startsWith('· ')) && !KNOWN[code]!.includes(k))
        .filter(([, v]) => !(v.includes(' · ') || v.startsWith('· ')))
        .map(([k]) => k);
      expect(bad, code).toEqual([]);
      for (const k of KNOWN[code]!) expect(catalogs[code]![k], `${code} ${k}`).toBeTruthy();
    }
    expect(Object.entries(catalogs.ja!).filter(([, v]) => v.includes('＃')).map(([k]) => k)).toEqual([]);
    expect(catalogs.ja!['{0} · #{1}{2} · 누르면 강조(두 번 누르면 맞춰 보기)']).toBe('{0} · #{1}{2} · 押すと強調表示（ダブルクリックで合わせて表示）');
    expect(catalogs.ja!['· {0}개']).toBe('· {0}個');
  });

  it('같은 측정 거리는 상태 막대 틀(「거리 {0} {1}」)과 3D 보기 위 글(「거리」 + 빈칸 + 길이)이 네 언어에서 같다 — 일본어 「距離 …」', () => {
    const fm = new Fmt('mm');
    const m = { distance: 12.3456, dx: 1, dy: 2, dz: 3 };
    for (const code of ['en', 'ja', 'zh-CN', 'de']) {
      const bar = translate(`거리 ${fm.len(m.distance)}`.trim(), code);
      expect(bar, code).toBe(measureLabelLines(m, fm, (k) => translate(k, code))[0]);
    }
    expect([catalogs.ja!['거리 {0} {1}'], catalogs.ja!['거리 {0}{1}']]).toEqual(['距離 {0} {1}', '距離 {0}{1}']);
  });

  it('일본어 값의 키 이름(Tab·Enter·Esc·Shift·Alt/⌥·Ctrl/⌘+…)은 가나·한자와 빈칸으로 떨어진다(사전 15 : 1 — 가상 커서 도움말 「…を Tab で…」)', () => {
    const kana = '[\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Han}ー]';
    const glued = new RegExp(`${kana}(?:Tab|Enter|Esc|Shift|Alt|Ctrl|Home|End|F7)|(?:Tab|Enter|Esc|Shift|Alt/⌥|⌥|Ctrl|Home|End|F7|\\+[A-Z])${kana}`, 'u');
    expect(Object.entries(catalogs.ja!).filter(([, v]) => glued.test(v)).map(([k]) => k)).toEqual([]);
    expect(catalogs.ja!['3D 보기를 Tab으로 고른 뒤 화살표를 누르면 가상 커서가 켜집니다. 마우스처럼 측정 점에 스냅하고 면·모서리를 고르며, 바뀔 때마다 화면 읽기 프로그램에 알립니다.']).toMatch(
      /^3Dビューを Tab で選んでから/,
    );
  });
});
