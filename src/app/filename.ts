/**
 * 279차: 내려받기·공유 파일 이름 만들기(순수 함수). 뷰어 조각(viewerkit — 앱은 this.ent로)·내보내기 조각(export)·분해 손질 파일(explodefile)이 가져온다.
 * 첫 화면 JS에 두지 않는다 — 이름을 만드는 때(그림 저장·STL/OBJ·CSV·분해 손질 파일)는 문서가 열려 뷰어 조각을 이미 받은 뒤다.
 */

/** `_`로 바꿀 글자 — Windows 금지 글자·제어 글자·짝 없는 서로게이트·방향 바꿈 글자(보이는 확장자 속이기) */
const UNSAFE_FILE_CHAR = /[<>:"/\\|?*\p{Cc}\p{Cs}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;
/** Windows 예약 이름(첫 점 앞 — CON.png·nul.tar.gz도) */
const RESERVED_FILE_NAME = /^(con|prn|aux|nul|(com|lpt)[\d\u00b9\u00b2\u00b3]) *(\.|$)/i;

/**
 * 파일 이름 = 다듬은 줄기 + 꼴(tail — 앱이 붙이는 꼬리·확장자: `.png`·`@2x-transparent.png`·`-selection.stl`·`-measure.csv`·`-explode.json`).
 * 줄기는 문서 이름(고른 파일·?open= 주소 끝 마디·넣은 쪽이 넘긴 파일 — 사용자가 고를 수 없는 글)인데 `<a download>`는 브라우저마다 다르게 거르고 공유 시트
 * (new File 이름)는 그대로 넘긴다. 그래서 바꿀 글자는 `_`로, 앞뒤 점·빈칸은 지우고(숨은 파일·끝 점), 예약 이름이면 앞에 `_`, UTF-8 255바이트에서 꼴 몫을 뺀 만큼
 * 글자 묶음(서로게이트 쌍·결합 문자 — Intl.Segmenter, 없는 브라우저는 코드 포인트) 경계에서 줄이고, 비면 `model`(주소 열기의 기본 이름 model.stp와 같은 줄기)
 */
export function safeFileName(stem: string, tail: string): string {
  let t = stem.replace(UNSAFE_FILE_CHAR, '_').replace(/^[\s.]+|[\s.]+$/g, '');
  if (RESERVED_FILE_NAME.test(t + tail)) t = `_${t}`;
  const enc = new TextEncoder();
  let room = 255 - enc.encode(tail).length;
  let s = '';
  for (const g of 'Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(t), (x) => x.segment) : t) {
    if ((room -= enc.encode(g).length) < 0) break;
    s += g;
  }
  return (s || 'model') + tail;
}

/** 그림 파일 이름: 이름@2x-transparent.png(줄기는 safeFileName이 다듬는다 — 꼴은 그대로. 279차에 format.ts에서 옮김) */
export function imageFileName(stem: string, o: { scale: number; transparent: boolean }): string {
  return safeFileName(stem, `${o.scale > 1 ? `@${o.scale}x` : ''}${o.transparent ? '-transparent' : ''}.png`);
}
