/**
 * PDF 표제란에 적을 파일 이름(565차 — 내보내기 조각). PDF의 기본 글꼴에는 아스키 글자뿐이라, 그 밖의 글자(한글 · 한자 · 가나 · 움라우트 …)가 들면 이름 한 줄을 통째로 브라우저 글꼴로 캔버스에 그리고
 * 윤곽선을 딴다(glyphtrace.ts — PMI 글자와 같은 셈). 한 줄로 그리므로 이어 쓰는 글자 · 결합 문자 · 오른쪽에서 쓰는 글자도 화면과 같은 꼴이다. 글꼴 파일은 내려받지도 PDF에 넣지도 않는다
 */
import { traceGlyph } from '../glyphtrace';
import type { Ink } from './paper';
import { textWide } from './pdf';

/** 칸에 드는 가장 긴 이름(대문자 높이의 배수) */
const ROOM = 40;
const FONT_PX = 64;
const FONT = `${FONT_PX}px system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Hiragino Sans", "Microsoft YaHei", sans-serif`;

/** 넘치면 가운데를 줄인다: 끝의 번호 · 확장자가 남는다 */
export function shorten(name: string, wide: (s: string) => number, dots: string): string {
  if (wide(name) <= ROOM) return name;
  const list = 'Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(name), (x) => x.segment) : [...name];
  const tail = list.slice(-12).join('');
  let n = list.length - 12;
  while (n > 0 && wide(list.slice(0, n).join('') + dots + tail) > ROOM) n--;
  return list.slice(0, n).join('') + dots + tail;
}

/** 이름을 적을 글과, 아스키가 아니면 그 윤곽선 */
export function nameInk(name: string): { name: string; ink?: Ink } {
  if ([...name].every((c) => c >= ' ' && c <= '~')) return { name: shorten(name, textWide, '...') };
  return trace(name) ?? { name: shorten([...name].map((c) => (c <= '~' ? c : `<${c.codePointAt(0)!.toString(16).toUpperCase()}>`)).join(''), textWide, '...') };
}
/** 그리지 못하거나 그린 것을 읽지 못하게 막는 브라우저면 null — 그때는 글자의 유니코드 번호를 적는다 */
function trace(name: string): { name: string; ink: Ink } | null {
  try {
    const pen = inker();
    const text = shorten(name, pen.wide, '…');
    const ink = pen.ink(text);
    return ink?.lines.length ? { name: text, ink } : null;
  } catch {
    return null;
  }
}

/** 한 줄을 브라우저 글꼴로 그려 윤곽선을 따는 것(길이는 대문자 높이의 배수). 캔버스를 쓸 수 없으면 던진다 */
export interface Inker {
  wide(s: string): number;
  /** 빈칸이면 윤곽선이 없다. 그리지 못했거나 그린 것을 읽지 못하게 막으면 null */
  ink(s: string): Ink | null;
}
export function inker(): Inker {
  const canvas = document.createElement('canvas');
  const set = (): CanvasRenderingContext2D => {
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.font = FONT;
    c.textBaseline = 'alphabetic';
    return c;
  };
  let c = set();
  const cap = c.measureText('H').actualBoundingBoxAscent || FONT_PX * 0.7;
  const wide = (s: string): number => c.measureText(s).width / cap;
  return {
    wide,
    ink(text) {
      const w = c.measureText(text).width;
      // 글자가 칸 밖으로 나가는 만큼(기울인 글꼴 · 받침 기호)의 자리를 두른다. 크기를 바꾸면 글꼴 설정이 지워진다
      const [pad, base] = [Math.round(FONT_PX * 0.3), Math.round(FONT_PX * 1.4)];
      canvas.width = Math.ceil(w) + 2 * pad;
      canvas.height = Math.round(FONT_PX * 2);
      c = set();
      c.fillText(text, pad, base);
      const { data, width, height } = c.getImageData(0, 0, canvas.width, canvas.height);
      const alpha = new Uint8Array(width * height);
      for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!;
      // 그림 읽기를 막는 브라우저는 온통 칠한 그림이나 뒤섞은 값을 준다: 글자가 닿지 않는 위아래 끝줄이 비어 있어야 한다(값을 조금씩만 흔드는 브라우저의 것은 쓴다)
      let ink = 0;
      for (let x = 0; x < width; x++) if (alpha[x]! >= 128 || alpha[(height - 1) * width + x]! >= 128) return null;
      for (const v of alpha) if (v >= 128) ink++;
      if (!ink) return /^[\p{White_Space}\p{Cf}]*$/u.test(text) ? { lines: [], wide: w / cap } : null;
      return { lines: traceGlyph(alpha, width, height).map((l) => l.map(([x, y]): [number, number] => [(x + 0.5 - pad) / cap, (base - y - 0.5) / cap])), wide: w / cap };
    },
  };
}
