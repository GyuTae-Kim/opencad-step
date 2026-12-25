/**
 * 투영도의 부품표에 적을 이름(579차 — 내보내기 조각): 파일의 이름을 표의 칸에 맞춰 줄로 나누고, 도면의 기본 글꼴에 없는 글자가 들었으면 PDF에 쓸 윤곽선(nameink.ts)을 딴다. 글자마다 한 번만 딴다.
 * DXF에는 글자를 유니코드 번호로 적고 그 글자가 든 윈도우 기본 글꼴을 고른다(글꼴 파일의 이름은 스스로 정한 것 — txt.shx에는 아스키밖에 없어 네모나 물음표가 된다). 이름은 자르지 않는다
 */
import type { PartAsk } from './bom';
import { inker, letters, SHAPED } from './nameink';
import type { Letter } from './paper';
import type { ProjectRequest } from './projectdxf';
import { isEast, PLAIN_TEXT, type StepWords, wideOf } from './stepwords';

/** 한 줄의 가장 긴 폭(글자 높이의 배수) */
const MOST = 32;
/** 줄을 바꿀 수 있는 글자(그 뒤에서) */
const JOINT = /^[\s\-_./\\,;:+)]$/;
const FONTS = [[/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/, 'malgun.ttf'], [/[\u3040-\u30ff]/, 'msgothic.ttc'], [/\p{Script=Han}/u, 'simsun.ttc']] as const;

/** 이름 → 줄들. 이어 쓰는 글자는 나누지 않는다(PDF는 칸에 맞춰 좁힌다) */
export function nameLines(name: string): { text: string; wide: number; face?: true }[] {
  const all = letters(name);
  const out: string[][] = [[]];
  if (SHAPED.test(name)) out[0] = all;
  else {
    let [w, cut] = [0, 0];
    for (const c of all) {
      let row = out[out.length - 1]!;
      if (w + wideOf(c) > MOST && c !== ' ' && row.length) {
        // 마지막으로 바꿀 수 있던 데부터 다음 줄로. 없으면 여기서
        const rest = row.splice(cut || row.length);
        out.push((row = rest));
        w = rest.reduce((n, x) => n + wideOf(x), 0);
        cut = 0;
      }
      row.push(c);
      w += wideOf(c);
      if (JOINT.test(c) || isEast(c)) cut = row.length;
    }
  }
  return out.map((l) => {
    const text = l.join('').trim();
    return { text, wide: Math.min(MOST, letters(text).reduce((n, c) => n + wideOf(c), 0)), ...(PLAIN_TEXT.test(text) ? {} : { face: true as const }) };
  });
}

/** 부품 종류들을 워커에 넘길 꼴로. meshes는 그릴 그물의 차례, pdf면 윤곽선도(more는 함께 적을 다른 이름 — 584차 하위 조립, say는 화면 언어로 옮긴 말 — 585차, said는 단계에 사람이 적은 말 — 587차) */
export function itemsOf({ list }: PartAsk, meshes: readonly { id: string }[], pdf: boolean, more: readonly string[] = [], say?: StepWords | null, said: readonly string[] = []): NonNullable<ProjectRequest['items']> {
  const at = new Map(meshes.map((m, i) => [m.id, i]));
  // 이름이 같은 다른 부품은 제품 번호까지
  const same = new Map<string, number>();
  for (const { name } of list) same.set(name, (same.get(name) ?? 0) + 1);
  const items = list.map(({ no, name, id, places }) => ({ no, name: nameLines(same.get(name)! > 1 && id && id !== name ? `${name} (${id})`.trim() : name || id || (say?.noname ?? '(no name)')), places: places.map((l) => l.map((x) => at.get(x)!)) }));
  const faces = [...[...items.map((x) => x.name), ...more.map(nameLines)].flatMap((x) => x.filter((l) => l.face).map((l) => l.text)), ...[...Object.values(say ?? {}), ...said].filter((t) => !PLAIN_TEXT.test(t))];
  if (!faces.length) return { list: items };
  const all = faces.join('');
  if (!pdf) return { list: items, font: FONTS.find(([is]) => is.test(all))?.[1] ?? 'arial.ttf' };
  const inks: Record<string, Letter> = Object.create(null) as Record<string, Letter>;
  try {
    const pen = inker();
    for (const s of new Set(faces.flatMap((t) => (SHAPED.test(t) ? [t] : letters(t).filter((c) => c > '~'))))) {
      const ink = pen.ink(s);
      if (ink) inks[s] = { s, ...ink };
    }
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  return { list: items, inks: { ...inks } };
}
