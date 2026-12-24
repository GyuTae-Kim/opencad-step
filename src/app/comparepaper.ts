/**
 * 견준 결과를 종이로 만드는 일의 화면 쪽(570차 — 견주기 탭 「차이 보고서 PDF로 저장」을 누르면 받는 조각): 줄마다 달라진 면과 그림을 견주기 워커에서 받아, 화면과 같은 글과 함께 놓는다(comparepdf.ts).
 *
 * 그림을 기다리는 동안 화면은 그대로 쓸 수 있다. 그사이 바뀔 수 있는 것은 이렇게 정한다
 * - 적을 줄(「보일 것」)은 누른 때의 것이다
 * - 언어와 단위는 다 그린 뒤 글을 적을 때의 것이다. 그림에는 글이 없어 다시 그리지 않는다
 * - 견주기를 끄거나 다른 문서를 열면 그만둔다(파일을 만들지 않는다)
 */
import type { RowPicture } from './comparedraw';
import type { CompareDone, RowDetail } from './comparejob';
import type { RowKind } from '../compareparts';
import { type Figure, figure, type Key, paperPdf, type PaperRow, type PaperText } from './comparepdf';
import { specBits, specNotes } from './comparespec';
import { faceBits, faceNotes, KINDS, kindOf, METHODS, rowDetails, rowKinds } from './compareview';
import { type Fmt, screenLanguage } from './display';
import { fmtCount } from './format';
import { clipText } from './ftext';
import { uiTranslate } from './i18n';
import { inker } from './nameink';
import { type Bit, Type } from './pdftext';

/** 견주기 탭이 넘기는 것 */
export interface PaperSource {
  result: CompareDone;
  /** 적을 줄(화면의 차례) */
  rows: readonly number[];
  /** 끈 갈래 */
  off: ReadonlySet<RowKind>;
  names: readonly [string, string];
  when: Date;
  mm: number;
  fmt: () => Fmt;
  faces: ReadonlyMap<number, RowDetail | string>;
  /** 화면과 같은 요약과 알림 글 */
  summary: () => readonly string[];
  remarks: () => readonly string[];
  ask: (row: number) => Promise<void>;
  /** 글이면 그리지 못한 까닭 */
  picture: (row: number) => Promise<RowPicture | string | null>;
  /** 그만두었다 */
  gone: () => boolean;
  /** 그림은 더 넣지 않는다 */
  few: () => boolean;
  step: () => void;
}
/** 글꼴을 읽지 못하게 막는 브라우저 */
export const NO_GLYPHS = '이 브라우저가 글자를 그리지 못하게 막아 PDF를 만들 수 없습니다. 차이 목록은 CSV로 저장할 수 있습니다.';

const key: Key = (k) => {
  const { color, dash } = kindOf(k);
  return { tint: color ? [color[0], color[1], color[2]] : 0.45, dash: !!dash };
};

/** 그만두었으면 null */
export async function makePaper(s: PaperSource): Promise<{ text: string; pages: number } | null> {
  const figures: (Figure | string | undefined)[] = [];
  let [wanted, drawn] = [0, 0];
  for (const k of s.rows) {
    const x = s.result.rows[k]!;
    if (x.kind === 'changed') await s.ask(k);
    if (s.gone()) return null;
    let got: Figure | string | undefined;
    // 조립에 붙은 것의 차이에는 그릴 부품이 없다
    if (x.ids.length || x.old.length) {
      wanted++;
      if (!s.few()) {
        const p = await s.picture(k);
        if (s.gone()) return null;
        if (p && typeof p !== 'string') [got, drawn] = [figure(p, x.kind, key), drawn + 1];
        else if (!s.few()) [got, drawn] = [p ? `그림을 그리지 못했습니다: ${p}` : '그릴 선이 없어 그림을 넣지 않았습니다.', drawn + 1];
      }
    }
    figures.push(got);
    s.step();
  }
  let pen = null;
  try {
    pen = inker();
  } catch {
    // 라틴 글자만으로 적는다
  }
  const type = new Type(pen);
  const rest = (): Promise<void> => new Promise((ok) => setTimeout(ok));
  for (;;) {
    const lang = screenLanguage();
    const label = (ko: string): string => uiTranslate(ko, lang);
    const t = paperText(s, label, [wanted, drawn]);
    await type.warm(words(t), rest);
    if (s.gone()) return null;
    if (lang !== screenLanguage()) continue;
    if (!type.knows(t.title)) throw new Error(NO_GLYPHS);
    return paperPdf(t, figures.map((f) => (typeof f === 'string' ? label(f) : f)), type, key);
  }
}

/** 종이의 글. pictures는 그릴 것이 있는 줄의 수와 그 가운데 그림을 넣은(그려 본) 줄의 수 */
export function paperText(s: Omit<PaperSource, 'ask' | 'picture' | 'gone' | 'few' | 'step'>, label: (ko: string) => string, [wanted, drawn]: readonly [number, number]): PaperText {
  const f = s.fmt();
  const all = s.result.rows;
  const two = (v: number): string => String(v).padStart(2, '0');
  const w = s.when;
  const none = label('(이름 없음)');
  const skipped = all.length - s.rows.length;
  const row = (k: number, i: number): PaperRow => {
    const x = all[k]!;
    const details = rowDetails(x, f, s.mm).map(label);
    const spec = x.spec ?? [];
    const got = s.faces.get(k);
    const more = spec.length > 1 ? [' · ', label(`외 ${fmtCount(spec.length - 1)}개`)] : [];
    return {
      no: i + 1,
      kind: x.kind,
      kinds: rowKinds(x).map(label).join(' · '),
      name: x.name ? clipText(x.name) : none,
      brief: x.kind === 'spec' ? [...specBits(spec[0]!, f, label), ...more] : details.length ? [details.slice(0, 2).join(' · ')] : [],
      details,
      groups: [
        ...(spec.length ? [{ items: spec.map((l) => specBits(l, f, label)), notes: specNotes(spec).map(label) }] : []),
        ...(x.kind !== 'changed' || got === undefined
          ? []
          : [typeof got === 'string' ? { items: [], notes: [label(got)] } : { items: got.lines.map((l): Bit[] => [faceBits(l, f, s.mm).map(([ko, v]) => `${label(ko)}${v ? ` ${v}` : ''}`).join(' · ')]), notes: faceNotes(got, true).map(label) }]),
      ],
    };
  };
  return {
    title: label('앞 판과 견준 결과'),
    names: s.names.map((n) => clipText(n)).join(' → '),
    facts: [
      [label('앞 판'), clipText(s.names[0])],
      [label('지금 문서'), clipText(s.names[1])],
      [label('견준 때'), `${w.getFullYear()}-${two(w.getMonth() + 1)}-${two(w.getDate())} ${two(w.getHours())}:${two(w.getMinutes())}`],
    ],
    summary: s.summary().map(label).join(' '),
    kinds: KINDS.flatMap(({ kind, label: ko }) => {
      const n = all.filter((x) => x.kind === kind).length;
      return n ? [{ kind, label: label(ko), count: `${fmtCount(n)}${s.off.has(kind) ? ` · ${label('화면에서 꺼 두어 넣지 않음')}` : ''}` }] : [];
    }),
    notes: [
      ...s.remarks(),
      ...(skipped ? [`화면의 「보일 것」에서 끈 갈래의 ${fmtCount(skipped)}건은 넣지 않았습니다.`] : []),
      ...(drawn < wanted ? [drawn ? `그림은 ${fmtCount(wanted)}건 가운데 앞의 ${fmtCount(drawn)}건에만 넣었습니다.` : '그림은 넣지 않았습니다.'] : []),
    ].map(label),
    guide: [
      ...(drawn
        ? [
            [
              label('그림 보는 법'),
              [
                '앞·오른쪽·위에서 비스듬히 본 그림입니다. 달라진 면이 다른 쪽에서 더 잘 보이는 부품은 그쪽에서 봅니다.',
                '굵은 점선은 앞 판에서, 굵은 실선은 지금 문서에서 달라진 면의 테두리입니다. 번호는 그 부품의 목록에 있는 번호이고, 가는 점선은 가려져 보이지 않는 곳입니다.',
                '치수·색·속성 줄의 번호는 지금 문서의 그림에서 그것이 붙은 면을 가리킵니다. 부품 전체의 것에는 번호가 없습니다.',
                '모양이 바뀐 부품의 앞 판은 지금 자리로 옮겨 그립니다. 옮긴 부품은 지금 그림에 앞 자리를 가는 점선으로 겹쳐 그립니다.',
                '한 부품의 두 그림은 배율이 같습니다. 칸에 맞춘 크기이므로 자로 재지 마십시오. 같은 것이 여러 번 놓였으면 그 가운데 하나만 그립니다.',
              ].map(label),
            ] as const,
          ]
        : []),
      [label('견주는 방법'), METHODS.filter((m) => !m.screen).map((m) => label(m.ko))] as const,
    ],
    list: label('차이 목록'),
    empty: label(all.length ? '적을 차이가 없습니다.' : '달라진 것이 없습니다.'),
    each: label('달라진 부품마다'),
    old: label('앞 판'),
    now: label('지금 문서'),
    noOld: label('앞 판에는 없습니다.'),
    noNow: label('지금 문서에는 없습니다.'),
    missed: label('자리가 없어 그림에 적지 못한 번호:'),
    apart: label('부품 크기보다 훨씬 멀리 옮겨져, 두 그림을 저마다 칸 가운데에 놓았습니다.'),
    more: label('(이어서)'),
    rows: s.rows.map(row),
  };
}

/** 종이에 적을 글 모두 */
const words = (t: PaperText): (readonly Bit[])[] => [
  [t.title, t.names, t.summary, t.list, t.empty, t.each, t.old, t.now, t.noOld, t.noNow, t.missed, t.apart, t.more, '…'],
  ...t.facts,
  ...t.kinds.map((k) => [k.label, k.count]),
  t.notes,
  ...t.guide.map(([a, b]) => [a, ...b]),
  ...t.rows.flatMap((r) => [[r.kinds, r.name], r.brief, r.details, ...r.groups.flatMap((g) => [...g.items, g.notes])]),
];
