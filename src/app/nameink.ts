/**
 * PDF 표제란에 적을 파일 이름(565차 — 내보내기 조각). PDF의 기본 글꼴에는 아스키 글자뿐이라, 그 밖의 글자(한글 · 한자 · 가나 · 움라우트 …)가 들면 이름 한 줄을 통째로 브라우저 글꼴로 캔버스에 그리고
 * 윤곽선을 딴다(glyphtrace.ts — PMI 글자와 같은 셈). 한 줄로 그리므로 이어 쓰는 글자 · 결합 문자 · 오른쪽에서 쓰는 글자도 화면과 같은 꼴이다. 글꼴 파일은 내려받지도 PDF에 넣지도 않는다.
 * 571차: 딴 줄을 글자마다 나눠 건넨다. PDF가 그것을 유니코드 표가 달린 글자로 적어(pdftext.ts) 뷰어에서 이름을 글로 찾고 베낄 수 있다. 꼴과 자리는 통째로 그린 것 그대로다
 */
import { traceGlyph } from '../glyphtrace';
import type { P2 } from './outline';
import type { Ink, Letter } from './paper';
import { textWide } from './pdf';

/** 칸에 드는 가장 긴 이름(대문자 높이의 배수) */
const ROOM = 40;
const FONT_PX = 64;
const FONT = `${FONT_PX}px system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Hiragino Sans", "Microsoft YaHei", sans-serif`;

/** 이어 쓰거나 오른쪽에서 쓰는 글자 */
export const SHAPED = /[\u0590-\u08ff\u1800-\u18af\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
const HIDDEN = /\p{Cf}+$/u;
/** 눈에 보이는 글자마다 나눈다(바탕 글자에 붙는 기호 · 이은 그림 글자는 하나로) */
export const letters = (s: string): string[] => ('Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(s), (x) => x.segment) : [...s]);
/** 글로 찾을 글자: 자모를 나눠 적은 이름(macOS)도 모아 쓴 글자로, 보이지 않는 글자는 뺀다. 이은 그림 글자의 사이 글자는 남긴다 */
export const plainOf = (c: string): string => c.replace(HIDDEN, '').normalize('NFC');

/** 넘치면 가운데를 줄인다: 끝의 번호 · 확장자가 남는다 */
export function shorten(name: string, wide: (s: string) => number, dots: string): string {
  if (wide(name) <= ROOM) return name;
  const list = letters(name);
  const tail = list.slice(-12).join('');
  let n = list.length - 12;
  while (n > 0 && wide(list.slice(0, n).join('') + dots + tail) > ROOM) n--;
  return list.slice(0, n).join('') + dots + tail;
}

/** 이름을 적을 글과, 아스키가 아니면 그 윤곽선 */
export function nameInk(name: string): { name: string; ink?: Letter[]; coded?: boolean } {
  if ([...name].every((c) => c >= ' ' && c <= '~')) return { name: shorten(name, textWide, '...') };
  return trace(name) ?? { name: shorten([...name].map((c) => (c <= '~' ? c : `<${c.codePointAt(0)!.toString(16).toUpperCase()}>`)).join(''), textWide, '...'), coded: true };
}
/** 그리지 못하거나 그린 것을 읽지 못하게 막는 브라우저면 null — 그때는 글자의 유니코드 번호를 적는다 */
function trace(name: string): { name: string; ink: Letter[] } | null {
  try {
    const pen = inker();
    const text = shorten(name, pen.wide, '…');
    const ink = pen.ink(text);
    return ink?.lines.length ? { name: text, ink: apart(text, ink, pen.wide) } : null;
  } catch {
    return null;
  }
}

/**
 * 통째로 딴 줄을 글자마다 나눈다. 글자의 자리는 그 앞까지의 너비이고(글자 사이를 좁히는 글꼴도 맞는다), 고리는 그 자리와 가장 많이 겹치는 글자의 것이다. 속의 고리는 바깥 고리를 따라간다 —
 * 갈리면 속이 메워진다. 두 글자가 닿아 한 고리가 되었으면 앞이나 뒤 하나가 그것을 그리고 다른 글자는 그림 없이 글만 남는다. 이어 쓰는 글자는 나누지 않는다
 */
function apart(text: string, { lines, wide }: Ink, measure: (s: string) => number): Letter[] {
  if (SHAPED.test(text)) return [{ s: plainOf(text), lines, wide }];
  const out: (Letter & { x: number })[] = [];
  let before = '';
  for (const c of letters(text)) {
    const s = plainOf(c);
    if (s) out.push({ s, x: before ? measure(before) : 0, wide: 0, lines: [] });
    before += c;
  }
  const end = (i: number): number => out[i + 1]?.x ?? wide;
  out.forEach((l, i) => (l.wide = end(i) - l.x));
  const rings = lines.map((l) => ({ l, lo: l.reduce((m, p) => Math.min(m, p[0]), Infinity), hi: l.reduce((m, p) => Math.max(m, p[0]), -Infinity), of: -1 })).sort((a, b) => b.hi - b.lo - (a.hi - a.lo));
  rings.forEach((r, k) => {
    const around = rings.slice(0, k).find((q) => q.lo <= r.lo && q.hi >= r.hi && inside(r.l[0]!, q.l));
    const share = (i: number): number => Math.min(end(i), r.hi) - Math.max(out[i]!.x, r.lo);
    r.of = around ? around.of : out.reduce((best, _, i) => (share(i) > share(best) ? i : best), 0);
    const own = out[r.of]!;
    own.lines.push(r.l.map(([x, y]): P2 => [x - own.x, y]));
  });
  return out.map(({ s, lines: own, wide: w }) => ({ s, lines: own, wide: w }));
}
/** 점이 닫힌 꺾은선 안인지 */
function inside([x, y]: P2, ring: readonly P2[]): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[a, b], [c, d]] = [ring[i]!, ring[j]!];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on;
  }
  return on;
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
