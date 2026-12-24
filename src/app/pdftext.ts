/**
 * 여러 언어의 글을 PDF에 적는다(570차 — 견준 결과의 종이 comparepdf.ts, 571차 — 투영도 PDF의 표제란 projectpdf.ts). 글꼴 파일을 넣지도 내려받지도 않는다.
 * - 라틴 글자는 뷰어가 늘 가진 Helvetica(WinAnsi)로, 그 밖(한글 · 한자 · 가나 · 기호 …)은 브라우저 글꼴로 한 글자씩 그려 딴 윤곽선(nameink.ts)을 글자마다 한 번만 담는 글꼴(Type 3)로 적는다
 * - 그 글꼴에 유니코드 표를 달아, 뷰어에서 글로 찾고 베낄 수 있다. 자모를 나눠 적은 이름(macOS)도 모아 쓴 글자로 찾는다
 * - 이어 쓰거나 오른쪽에서 쓰는 글자(아랍 · 히브리 …)가 든 줄은 그 줄을 통째로 그린다: 글자의 차례와 이어진 꼴이 화면과 같다
 */
import type { P2 } from './outline';
import { type Inker, letters, plainOf, SHAPED } from './nameink';
import type { Letter } from './paper';
import { CAP, hex16, type MoreFonts, num, type Page, stream, textWide, type Tint } from './pdf';

/** 줄에 섞는 것: 글이나 색 견본 */
export type Bit = string | { rgb: readonly [number, number, number] };

/** WinAnsi 0xA0 ~ 0xFF의 너비(Helvetica, 크기 1000) */
const HIGH = [
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278,
  278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556,
  556, 556, 500, 556, 500,
];
/** WinAnsi 0x80 ~ 0x9F에 놓인 문장 부호: 번호와 너비 */
const SIGNS = new Map<string, readonly [number, number]>([['€', [0x80, 556]], ['‚', [0x82, 222]], ['„', [0x84, 333]], ['…', [0x85, 1000]], ['‘', [0x91, 222]], ['’', [0x92, 222]], ['“', [0x93, 333]], ['”', [0x94, 333]], ['•', [0x95, 350]], ['–', [0x96, 556]], ['—', [0x97, 1000]], ['™', [0x99, 1000]]]);
/** 글꼴 하나에 담는 글자 수 */
const FULL = 200;
/** 이만큼 그릴 때마다 한 번 쉰다 */
const REST = 25;
/** 색 견본의 너비 */
const CHIP = 820;

/** 낱말 사이가 아니어도 줄을 바꿀 수 있는 글자. 한글은 낱말 사이에서 바꾼다 */
const IDEOGRAPH = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]/u;
const NO_START = /^[、。，．・：；？！）」』】〉》〕］｝ーヽヾゝゞ々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ)\]}.,:;!?%°²³…”’»→]/;
const NO_END = /^[（「『【〈《〔［｛([{“‘«]/;
/** 낱말 하나가 줄보다 길 때 먼저 바꿔 보는 자리 */
const JOINT = /^[-_./\\,;:+]/;
const SPACES = /\s+/g;

interface Unit {
  /** 글로 찾을 글자(NFC) */
  s: string;
  /** 크기 1000에서의 너비 */
  w: number;
  /** 0은 Helvetica, 그 밖은 딴 글자의 차례 + 1 */
  glyph: number;
  /** Helvetica의 글자 번호들 */
  code: string;
  rgb?: readonly [number, number, number];
}
/** 한 줄: 토막들과 너비(크기 1000) */
export interface Line {
  units: readonly Unit[];
  w: number;
}

const octal = (n: number): string => `\\${n.toString(8).padStart(3, '0')}`;
const EMPTY: Unit = { s: '', w: 0, glyph: 0, code: '' };

export class Type {
  private readonly units = new Map<string, Unit>();
  private readonly glyphs: { s: string; w: number; lines: readonly (readonly P2[])[] }[] = [];
  /** pen이 null이면 브라우저 글꼴로 그릴 수 없다 */
  constructor(private readonly pen: Inker | null) {}

  /** 글자를 그대로 적을 수 있는지(그리지 못하면 유니코드 번호로 적힌다) */
  knows(s: string): boolean {
    return letters(s).every((c) => {
      const u = this.unit(c);
      return u.s !== u.code || u.s.length < 2;
    });
  }

  /** 아직 그리지 않은 글자를 미리 그린다. pause는 화면이 멈추지 않게 이따금 쉬는 길 */
  async warm(list: readonly (readonly Bit[])[], pause: () => Promise<void>): Promise<void> {
    let n = 0;
    for (const bits of list)
      for (const b of bits) {
        if (typeof b !== 'string' || SHAPED.test(b)) continue;
        for (const c of letters(b)) {
          if (this.units.has(c)) continue;
          this.unit(c);
          if (++n % REST === 0) await pause();
        }
      }
  }

  /** 대문자 높이 h(mm)로 적어 너비 room(mm)을 넘지 않게 나눈 줄들. 빈 글이면 빈 줄 하나 */
  fold(text: string | readonly Bit[], h: number, room = Infinity): Line[] {
    const bits = typeof text === 'string' ? [text] : text;
    const most = (room / h) * CAP;
    if (this.pen && bits.some((b) => typeof b === 'string' && SHAPED.test(b))) return this.whole(bits, most);
    const all = bits.flatMap((b): Unit[] => (typeof b === 'string' ? letters(b.replace(SPACES, ' ')).map((c) => this.unit(c)) : [{ ...EMPTY, w: CHIP, rgb: b.rgb }]));
    const out: Line[] = [];
    let [from, w, cut, joint] = [0, 0, 0, 0];
    for (let i = 0; i < all.length; i++) {
      const u = all[i]!;
      if (w + u.w > most && i > from && u.s !== ' ') {
        const to = cut > from ? cut : joint > from ? joint : i;
        out.push(line(all.slice(from, to)));
        for (from = to; from < i && all[from]!.s === ' '; from++);
        w = all.slice(from, i).reduce((n, x) => n + x.w, 0);
      }
      w += u.w;
      const next = all[i + 1];
      if (!next || next.s === ' ') continue;
      if (u.s === ' ' || ((IDEOGRAPH.test(u.s) || IDEOGRAPH.test(next.s)) && !NO_START.test(next.s) && !NO_END.test(u.s))) cut = i + 1;
      else if (JOINT.test(u.s)) joint = i + 1;
    }
    out.push(line(all.slice(from)));
    return out;
  }
  /** 이어 쓰는 글자가 든 줄: 낱말마다 재어 나누고, 나눈 줄을 통째로 그린다. 색 견본은 앞에 따로 둔다 */
  private whole(bits: readonly Bit[], most: number): Line[] {
    const chips = bits.flatMap((b): Unit[] => (typeof b === 'string' ? [] : [{ ...EMPTY, w: CHIP, rgb: b.rgb }]));
    const words = bits.filter((b) => typeof b === 'string').join('').trim().split(SPACES);
    const wide = (s: string): number => this.pen!.wide(s) * CAP;
    const rows: string[] = [];
    let row = '';
    for (const x of words) {
      const more = row ? `${row} ${x}` : x;
      if (row && wide(more) > most) {
        rows.push(row);
        row = x;
      } else row = more;
    }
    rows.push(row);
    return rows.map((s, i) => line([...(i ? [] : chips), this.unit(s)]));
  }

  /** 이미 딴 글자들(nameink.ts)의 한 줄. 글자의 자리는 앞에서부터 잰 것을 맞춰, 끝자리를 줄인 차이가 쌓이지 않는다 */
  given(list: readonly Letter[]): Line {
    let [x, from] = [0, 0];
    return line(list.map(({ s, lines, wide }) => {
      const [move, to] = [x - from / CAP, Math.round((x += wide) * CAP)];
      const w = to - from;
      from = to;
      return { s, w, glyph: this.glyphs.push({ s, w, lines: lines.map((l) => l.map(([p, q]): P2 => [p + move, q])) }), code: '' };
    }));
  }

  /** 한 줄로 적었을 때의 너비(mm) */
  wide(text: string, h: number): number {
    return (this.fold(text, h)[0]!.w * h) / CAP;
  }

  /** 줄 하나를 적는다. at은 기준선의 왼쪽(right면 오른쪽 끝), most(mm)를 넘으면 글자를 좁힌다 */
  draw(page: Page, { units, w }: Line, at: P2, h: number, { tint = 0, right = false, most = Infinity }: { tint?: Tint; right?: boolean; most?: number } = {}): void {
    if (!w) return;
    const size = h / CAP;
    const thin = Math.min(1, most / (w * size));
    const x = right ? at[0] - w * size * thin : at[0];
    const chips: [number, readonly [number, number, number]][] = [];
    const out: string[] = [];
    let [font, run, go] = [0, '', 0];
    const end = (): void => {
      if (run) out.push(font ? `<${run}> Tj` : `(${run}) Tj`);
      run = '';
    };
    const use = (f: number): void => {
      if (f === font && out.length) return;
      end();
      font = f;
      out.push(`/F${f + 1} ${num(size * 1000)} Tf`);
    };
    for (const u of units) {
      if (u.rgb) {
        end();
        chips.push([x + go * size * thin, u.rgb]);
        // 견본의 자리만큼 비운다(글자 자리는 크기의 1000분의 1로 되민다)
        use(0);
        out.push(`[${-u.w}] TJ`);
      } else if (u.glyph) {
        use(Math.ceil(u.glyph / FULL));
        run += (((u.glyph - 1) % FULL) + 1).toString(16).padStart(2, '0');
      } else if (u.code) {
        use(0);
        run += u.code;
      }
      go += u.w;
    }
    end();
    page.pen(0.1, [], 0, tint);
    page.put(`BT ${num(100 * thin)} Tz 1 0 0 1 ${num(x)} ${num(at[1])} Tm ${out.join(' ')} ET`);
    for (const [left, rgb] of chips) {
      const [a, b, c, d] = [left + 0.1 * h, at[1], left + (CHIP * size - 0.25 * h) * thin, at[1] + h];
      const box: P2[] = [[a, b], [c, b], [c, d], [a, d], [a, b]];
      page.pen(0.1, [], 0, rgb);
      page.fill([box]);
      page.pen(0.1, [], 0, 0.4);
      page.stroke([{ kind: 'poly', pts: box }], true);
    }
  }

  private unit(c: string): Unit {
    let u = this.units.get(c);
    if (!u) this.units.set(c, (u = this.make(c)));
    return u;
  }
  private make(c: string): Unit {
    const s = plainOf(c);
    if (!s) return EMPTY;
    if (s.length === 1) {
      const n = s.charCodeAt(0);
      if (n >= 32 && n < 127) return { s, w: Math.round(textWide(s) * CAP), glyph: 0, code: '()\\'.includes(s) ? `\\${s}` : s };
      const [code, w] = SIGNS.get(s) ?? [n, n >= 0xa0 && n <= 0xff ? HIGH[n - 0xa0] : undefined];
      if (w !== undefined) return { s, w, glyph: 0, code: octal(code) };
    }
    const ink = this.pen?.ink(c);
    if (ink) {
      const w = Math.round(ink.wide * CAP);
      return ink.lines.length || w ? { s, w, glyph: this.glyphs.push({ s, w, lines: ink.lines }), code: '' } : EMPTY;
    }
    const code = [...s].map((x) => `<${x.codePointAt(0)!.toString(16).toUpperCase()}>`).join('');
    return { s: code, w: Math.round(textWide(code) * CAP), glyph: 0, code };
  }

  /** 딴 글자들의 글꼴 */
  readonly fonts: MoreFonts = (first) => {
    const objects: string[] = [];
    const names: string[] = [];
    for (let i = 0; i < this.glyphs.length; i += FULL) {
      const set = this.glyphs.slice(i, i + FULL);
      const at = first + objects.length;
      const box = [0, 0, 0, 0];
      const drawn = set.map(({ w, lines }) => {
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        const rings = lines.map((l) =>
          l.map(([x, y], k) => {
            const [p, q] = [Math.round(x * CAP), Math.round(y * CAP)];
            [b[0], b[1], b[2], b[3]] = [Math.min(b[0]!, p), Math.min(b[1]!, q), Math.max(b[2]!, p), Math.max(b[3]!, q)];
            return `${p} ${q} ${k ? 'l' : 'm'}`;
          }).join(' '),
        );
        const own = lines.length ? b : [0, 0, 0, 0];
        [box[0], box[1], box[2], box[3]] = [Math.min(box[0]!, own[0]!), Math.min(box[1]!, own[1]!), Math.max(box[2]!, own[2]!), Math.max(box[3]!, own[3]!)];
        return stream(`${w} 0 ${own.join(' ')} d1${rings.length ? `\n${rings.join('\n')}\nf*` : ''}`);
      });
      names.push(`/F${Math.ceil((i + 1) / FULL) + 1} ${at} 0 R`);
      const each = <T>(run: (x: (typeof set)[number], n: number) => T): T[] => set.map((x, k) => run(x, k + 1));
      objects.push(
        `<< /Type /Font /Subtype /Type3 /FontBBox [${box.join(' ')}] /FontMatrix [0.001 0 0 0.001 0 0] /Resources << >> /FirstChar 1 /LastChar ${set.length} /Widths [${set.map((x) => x.w).join(' ')}] /Encoding << /Type /Encoding /Differences [1 ${each((_, n) => `/g${n}`).join(' ')}] >> /CharProcs << ${each((_, n) => `/g${n} ${at + 1 + n} 0 R`).join(' ')} >> /ToUnicode ${at + 1} 0 R >>`,
        stream(unicode(each(({ s }, n) => `<${n.toString(16).padStart(2, '0')}> <${hex16(s)}>`))),
        ...drawn,
      );
    }
    return { names: names.join(' '), objects };
  };
}

const line = (units: readonly Unit[]): Line => {
  let n = units.length;
  for (; n && units[n - 1]!.s === ' '; n--);
  const kept = units.slice(0, n);
  return { units: kept, w: kept.reduce((v, u) => v + u.w, 0) };
};

/** 글자 번호 → 유니코드 표. 한 묶음에 100줄까지 */
function unicode(rows: readonly string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < rows.length; i += 100) parts.push(`${Math.min(100, rows.length - i)} beginbfchar\n${rows.slice(i, i + 100).join('\n')}\nendbfchar`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n${parts.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}
