/** 두께와 구배의 CSV(596차 — 저장할 때 받는 조각): 두께는 자리마다, 구배는 잰 면마다 한 줄. 값과 판정은 화면의 줄과 같고 글은 화면 언어로 적는다 */
import { translate } from '../../site/i18n-core.mjs';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import { faceKindLabel } from './faces';
import { fmtCount } from './format';
import { type MoldAsked, type MoldFile, type MoldPart, VERDICT, verdictOf } from './moldview';
import { placeName } from './panelview';
import type { Spot } from './wall';

export function moldCsv(d: StepDoc, asked: MoldAsked, parts: readonly MoldPart[], f: Fmt, tr: (ko: string) => string = (ko) => translate(ko, screenLanguage())): MoldFile {
  // 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다
  const name = (id: string): string => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, '');
  const table = (id: string): NonNullable<StepDoc['faces']>['tables'][number] => d.faces!.tables[d.faces!.tableOf.get(id)!]!;
  const no = (id: string, g: number): string => `#${table(id).stepIds[g] ?? 0}`;
  // 그물의 좌표는 float32라 그 자리까지
  const n = (v: number, pow = 1): number => Number((v * f.factor ** pow).toPrecision(7));
  const unit = f.unit ? ` (${f.unit})` : '';
  const area = f.unit ? ` (${f.unit}²)` : '';
  const rows: (string | number)[][] = [];
  if (asked.what === 'wall') {
    rows.push([tr('부품'), tr('바디'), tr('종류'), `${tr('두께')}${unit}`, tr('면'), tr('맞은편 면'), `X${unit}`, `Y${unit}`, `Z${unit}`, `${tr('맞은편')} X${unit}`, `${tr('맞은편')} Y${unit}`, `${tr('맞은편')} Z${unit}`, `${tr('넓이')}${area}`]);
    parts.forEach(({ id, got }, i) => {
      const w = got?.wall;
      const put = (what: string, s: Spot | null): void => void (s && rows.push([name(id), i + 1, tr(what), n(s.d), no(id, s.f), no(id, s.g), ...s.p.map((v) => n(v)), ...s.q.map((v) => n(v)), s.area === undefined ? '' : n(s.area, 2)]));
      if (!w) return;
      put('가장 얇은 자리', w.thinnest);
      put('가장 두꺼운 자리', w.thickest);
      for (const s of w.thin) put('얇은 자리', s);
      for (const s of w.thick) put('두꺼운 자리', s);
    });
  } else {
    rows.push([tr('부품'), tr('바디'), tr('면'), tr('면 종류'), tr('판정'), `${tr('가장 작은 각')} (°)`, `${tr('가장 큰 각')} (°)`, `${tr('넓이')}${area}`, `${tr('모자란 넓이')}${area}`, `${tr('걸린 넓이')}${area}`, tr('재는 데 쓴 것')]);
    parts.forEach(({ id, got }, i) => {
      for (const x of got?.draft?.faces ?? []) rows.push([name(id), i + 1, no(id, x.f), tr(faceKindLabel(d.faces!.kinds[table(id).kinds[x.f]!] ?? 'unknown')), tr(VERDICT[verdictOf(x)]), Number(x.lo.toFixed(4)) + 0, Number(x.hi.toFixed(4)) + 0, n(x.area, 2), n(x.lack, 2), n(x.hook, 2), tr(x.approx ? '삼각형' : '면의 식')]);
    });
  }
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: asked.what === 'wall' ? '-thickness.csv' : '-draft.csv', notes: [asked.what === 'wall' ? `두께를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.` : `구배를 CSV로 저장했습니다: 면마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}
