/**
 * 275차(CI 시간): 시험 파일 동안만 Element.prototype.closest를 DOM 규칙 그대로의 matches 오르기로 바꾼다(:scope가 든 선택자는 원래 것).
 * jsdom closest는 부를 때마다 선택자 엔진(nwsapi)이 선택자를 다시 푼다(정리 정규식·나누기·해석기 만들기 — 다른 선택자와 번갈아 부르면 앞 것을 되쓰지 못한다).
 * 번역층(i18n.ts — 바뀐 글 마디마다 긴 SKIP 선택자로 closest)을 많이 돌리는 시험에서 CPU 표본의 30%였다(latecells229). matches는 선택자마다 만든 해석기를
 * 기억해 되쓰므로, 같은 규칙(closest = 자기부터 조상 칸으로 오르며 matches가 처음 맞는 칸, 없으면 null — 잘못된 선택자는 matches가 같은 SyntaxError)으로 오른다.
 * :scope는 closest에서 그 칸 자신이라 오르기로는 뜻이 달라져 원래 것으로 넘긴다. 되돌리는 함수를 돌려준다(afterAll에서 부른다)
 */
export function matchesClosest(): () => void {
  const proto = Element.prototype;
  const own = Object.getOwnPropertyDescriptor(proto, 'closest');
  const orig = proto.closest;
  proto.closest = function (this: Element, selectors: string): Element | null {
    const s = String(selectors);
    if (s.includes(':scope')) return orig.call(this, s);
    for (let e: Element | null = this; e; e = e.parentElement) if (e.matches(s)) return e;
    return null;
  } as typeof proto.closest;
  return () => {
    if (own) Object.defineProperty(proto, 'closest', own);
    else Reflect.deleteProperty(proto, 'closest');
  };
}
