/**
 * 해석기와 앱이 함께 쓰는 짧은 글(의존 없음 — 앱 주 묶음이 해석기를 끌어오지 않게).
 */

/** 끊긴 파일 경고(해석기 경고 목록의 맨 앞) */
export const TRUNCATED_WARNING = '파일이 끝(END-ISO-10303-21)까지 있지 않습니다 — 내려받기나 복사가 덜 끝나 중간에 끊긴 파일일 수 있습니다';

/** 549차: 형상이 있는데 파일이 모두 숨긴(INVISIBILITY) 장면의 경고. 551차: 앱 · 변환 쪽은 이 파일을 숨긴 형상까지 그려 다시 해석한다(app/job.ts) */
export const ALL_HIDDEN = '파일이 형상을 모두 숨겨 두어 그릴 것이 없다(INVISIBILITY)';

/** 551차: 그렇게 그려 연 파일의 경고(정보 탭 · 여는 알림 · 변환 쪽 결과 줄) */
export const ALL_SHOWN = '파일이 형상을 모두 숨겨 두어(INVISIBILITY) 숨긴 형상까지 읽었습니다';

/** 551차: 변환 쪽 결과 줄 — 파일이 숨긴 형상(그리지 않음)이나 숨긴 레이어의 그물을 STL · OBJ에 넣지 않았다(convert/meshjob.ts) */
export const HIDDEN_LEFT_OUT = '파일이 숨긴 형상 · 레이어(INVISIBILITY)는 넣지 않았습니다';

/** 554차: 형상이 다른 파일에 있는 부품 경고(extfiles.ts outsideWarning)의 앞부분 — 여는 알림 · 열지 못한 까닭이 이것으로 알아본다 */
export const OUTSIDE = '형상이 다른 파일에 있는 부품 ';

/** 555차: 조립과 부품 파일을 이으며 남긴 알림(join.ts)의 앞부분 — 여는 알림이 이것으로 알아본다 */
export const UNUSED = '이 조립이 쓰지 않은 파일 ';
export const UNREAD = 'STEP 형상을 읽지 못해 잇지 않은 파일 ';

/** 555차: 형상이 다른 파일에 있는 부품을 놓는 길(여는 알림 · 열지 못한 까닭 · 속성 탭 안내의 뒤) */
export const TOGETHER = '조립과 부품 파일을 함께 골라 열면(또는 한 ZIP으로) 제자리에 놓습니다.';
