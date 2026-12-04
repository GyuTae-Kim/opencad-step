/**
 * 해석기 경고 한 줄 → 화면 조각. 다국어 층은 문장 틀("삼각화하지 못한 면 {0}개 / {1}개 ({2})")의 자리 값을 문서 자료로 보고
 * 그대로 두므로, 자리 안에 든 까닭 목록("경계 고리 없음 2, 평면 삼각화 실패 1")이 다른 언어에서도 한국어로 남았다.
 * 까닭을 조각으로 떼어 각각 따로 감싸면 다국어 층이 조각마다(사전 열쇠로) 옮긴다. 개수·쉼표·괄호는 그대로 둔다.
 */
import { h } from './dom';
import { fileSpan } from './ftext';

const FAILED_FACES = /^(삼각화하지 못한 면 \d+개 \/ \d+개) \((.*)\)$/;
/**
 * 336차: 날 오류 글 — 한글·가둔 파일 글(FSI…PDI) 없이 라틴 글자가 든 글(브라우저·엔진의 영어 예외 문구 err.message). 통째이거나, 한국어 글 뒤
 * 「: 」·「. 」 다음 끝 조각(틀 「…: {0}」·「…). {0}」의 끝 자리 — 사전 넷 모두 자리가 끝)
 */
const RAW = /^(.*[가-힣][^가-힣\u2066-\u2069]*?[:.] )?([^가-힣\u2066-\u2069]*[A-Za-z][^가-힣\u2066-\u2069]*)$/s;

/** 경고 한 줄 → 조각들(이어 붙이면 원래 글). 까닭 목록이 없는 경고는 그대로 한 조각 */
export function warningPieces(w: string): string[] {
  const m = FAILED_FACES.exec(w);
  if (!m) return [w];
  const out = [m[1]!, ' ('];
  m[2]!.split(', ').forEach((part, i) => {
    if (i) out.push(', ');
    // "까닭 개수": 까닭과 개수를 떼어 까닭만 옮긴다
    const k = /^(.*\S) (\d+)$/.exec(part);
    if (k) out.push(k[1]!, ` ${k[2]}`);
    else out.push(part);
  });
  out.push(')');
  return out;
}

/**
 * 경고 한 줄 → 화면 노드들: 한국어가 든 조각은 따로 감싼다(다국어 층이 조각마다 옮기게).
 * raw(336차 WCAG 3.1.2 — 오류 알림·시작 화면 오류 칸·간섭 검사 실패 줄): 날 오류 글은 진단에 쓰여 지우지 않고 lang="en" 파일 글 마디(번역하지 않음·방향 가둠 — ftext.ts)로
 * 감싼다(전에는 화면 언어 글 마디에 lang 없이 섞여 화면 낭독기가 영어를 화면 언어 발음으로 읽었다). 끝 조각이면 앞 글을 FSI로 끝내 번역층이 그 자리를 갇힌 값으로
 * 끼우고(i18n.ts uiTranslate — 닫지 않은 가둠은 끝까지 값) 마디 뒤에 PDI
 */
export function warningNodes(w: string, raw = false): (string | HTMLElement)[] {
  const r = raw && RAW.exec(w);
  if (r) {
    const en = fileSpan(r[2]!);
    en.lang = 'en';
    return r[1] ? [`${r[1]}\u2068`, en, '\u2069'] : [en];
  }
  const pieces = warningPieces(w);
  if (pieces.length === 1) return [w];
  return pieces.map((p) => (/[가-힣]/.test(p) ? h('span', {}, p) : p));
}
