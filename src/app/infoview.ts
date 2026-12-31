/**
 * 패널 정보 탭 본문(59차 — 뷰어 조각 viewerkit.ts에 든다, 첫 화면 JS 밖. panel.ts renderInfo에서 옮김 — 정보 탭은 문서가 있어야 그린다):
 * 문서(파일·크기·압축·형식·읽은 시간·범위·삼각형), 파일 머리(FILE_NAME·만든 때·작성자·조직 … — 파일 글), 단위, 통계, 경고.
 * 파일 글 값(파일·압축 항목 이름·파일 머리)은 번역하지 않고 방향을 가두며 길이 한도(ftext.ts)
 */
import { ADD_PARTS } from '../messages';
import type { Fmt } from './display';
import { h } from './dom';
import { sceneCounts, schemaSummary, unitLabel, type StepDoc } from './doc';
import { joinedParts } from './entityid';
import { formatBytes, formatMs, fmtCount } from './format';
import { OPEN_ACCEPT } from './files';
import { clipText, fileSpan, isolateText } from './ftext';
import { fileValue, fullText } from './fulltext';
import { FILE_HIDDEN, FILE_SHOWN_NOTE, fileHidden, outsideFiles } from './looks';
import { growList } from './panelview';
import { warningNodes } from './warnparts';

/** 511차: 문서마다 「더 보기」로 늘린 경고 줄 수 */
const warnsShown = new WeakMap<StepDoc, number>();

/** 이름·값 줄: 이름 dt·값 dd(167차 — 묶음마다 줄들을 dl 하나에 넣어 화면 읽기가 짝으로 읽는다, 패널 속성 줄과 같은 꼴). more는 값 뒤 「전체 값 보기」(512차) */
const row = (k: string | Node, v: string, title?: string, more?: HTMLElement | null): HTMLElement =>
  h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, k), h('dd', { class: 'v', title: title ?? v }, v, more));

/** 앱 글에 파일 글이 섞이는 줄(스키마·길이 단위): 길이 한도와 「전체 값 보기」 */
const clipRow = (k: string, v: string): HTMLElement => row(k, clipText(v), undefined, fullText(v, k));

/** 값이 파일 글인 줄(잘리면 「전체 값 보기」 — 512차). 값 앞에 화면 글(압축 종류)이 붙으면 lead */
const fileRow = (k: string, v: string, lead = ''): HTMLElement =>
  h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, k), lead ? h('dd', { class: 'v', title: `${lead}${isolateText(v)}` }, lead, fileSpan(v), fullText(v, k)) : fileValue(v, k));

const section = (title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', {}, title), ...children.filter((c): c is HTMLElement => !!c));

/** 556차: 그 부품 파일을 골라 잇는 단추 줄(속성 탭 안내 · 정보 탭) */
export const partsButton = (pick: () => unknown): HTMLElement => {
  const b = h('button', { type: 'button', class: 'btn small' }, ADD_PARTS);
  b.addEventListener('click', () => pick());
  return h('div', { class: 'tree-tools' }, b);
};

/**
 * 566차: 견줄 앞 판 고르기. 고르기 상자를 누른 자리에 두고 고르거나 취소하면 거둔다. 손가락 기기는 「파일 열기」처럼 확장자로 거르지 않는다
 * (휴대폰 파일 앱이 .stp를 모르는 형식으로 보아 흐리게 막는다)
 */
export function pickFile(at: HTMLElement, touch: boolean, run: (f: File, all: File[]) => void, accept = OPEN_ACCEPT, many?: 'files' | 'folder'): void {
  const input = h('input', { type: 'file', accept: touch ? null : accept, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  // 617차: 여럿이나 폴더째(폴더는 확장자로 거르지 못한다 — 받는 쪽이 거른다)
  if (many) input.multiple = true;
  if (many === 'folder') {
    input.removeAttribute('accept');
    input.webkitdirectory = true;
  }
  input.addEventListener('change', () => {
    const all = [...(input.files ?? [])];
    input.remove();
    if (all[0]) run(all[0], all);
  });
  input.addEventListener('cancel', () => input.remove());
  at.append(input);
  input.click();
}

/** 정보 탭 묶음들(패널 본문에 차례로 붙인다). addParts: 모자란 부품 파일을 골라 잇기(556차), old: 앞 판과 견주기(566차 — touch는 손가락 기기) */
export function infoView(d: StepDoc, f: Fmt, addParts?: () => unknown, old?: { touch: boolean; compare(f: File): unknown }): HTMLElement[] {
  const out: HTMLElement[] = [];
  const s = d.scene;
  const info = d.info;
  const u = unitLabel(s.units);
  const c = sceneCounts(s);
  const b = s.bounds;
  const docRows: HTMLElement[] = [
    fileRow('파일', d.name),
    row('크기', `${formatBytes(d.size)} (${fmtCount(d.size)} 바이트)`),
    // 262차: 모르는 스키마 이름·길이 단위 이름·경고의 개체 이름은 파일 글 — 길이 한도·제어 문자 기호(clipText — 전에는 수만 자가 dd 글·말풍선에 그대로 들었다)
    clipRow('형식', `STEP ${schemaSummary(info.schema)}`.trim()),
    row('읽은 시간', formatMs(d.openMs)),
  ];
  if (d.source) {
    const kinds = d.source.containers.map((k) => (k === 'zip' ? 'ZIP' : 'gzip')).join(' → ');
    docRows.splice(2, 0, d.source.entry ? fileRow('압축', d.source.entry, `${kinds} · `) : row('압축', kinds), row('푼 크기', `${formatBytes(d.source.size)} (압축 ${formatBytes(d.source.packedSize)})`));
  }
  // 555차: 이은 부품 파일(조립 파일은 위 「압축」 줄)
  const parts = joinedParts(s)?.slice(1).map((x) => x.name);
  if (parts) docRows.push(fileRow('이은 부품 파일', parts.join(', ')));
  // 556차: 아직 없는 부품 파일과 그것을 더하는 단추(여는 알림이 닫힌 뒤에도)
  const lacking = outsideFiles(d.products);
  if (lacking.length) {
    const r = fileRow('모자란 부품 파일', lacking.join(', '));
    if (addParts) r.lastElementChild!.append(partsButton(addParts));
    docRows.push(r);
  }
  if (b) {
    docRows.push(row('범위 크기', `${f.lenNum(b.max[0] - b.min[0])} × ${f.lenNum(b.max[1] - b.min[1])} × ${f.lenNum(b.max[2] - b.min[2])} ${f.unit}`.trim()));
    docRows.push(row('최소', f.pt(b.min)), row('최대', f.pt(b.max)));
  }
  docRows.push(row('삼각형', fmtCount(c.triangles), '놓인 자리를 모두 센 삼각형 수'));
  let compare: HTMLElement | null = null;
  if (old && !d.compare) {
    const b = h('button', { type: 'button', class: 'btn small', title: '앞 판의 STEP 파일을 골라 더해지거나 빠진 부품, 모양이나 자리가 바뀐 부품을 찾습니다.' }, '앞 판과 견주기…');
    b.addEventListener('click', () => pickFile(compare!, old.touch, (x) => void old.compare(x)));
    compare = h('div', { class: 'tree-tools' }, b);
  }
  out.push(section('문서', h('dl', {}, ...docRows), compare));

  const hd = info.header;
  if (hd) {
    const join = (a: string[]) => a.filter(Boolean).join(', ');
    // 파일 머리 값은 모두 파일 글(번역하지 않음·방향 가둠·길이 한도)
    const r: (HTMLElement | null)[] = [
      hd.name ? fileRow('FILE_NAME', hd.name) : null,
      hd.timeStamp ? fileRow('만든 때', hd.timeStamp) : null,
      join(hd.author) ? fileRow('작성자', join(hd.author)) : null,
      join(hd.organization) ? fileRow('조직', join(hd.organization)) : null,
      hd.preprocessorVersion ? fileRow('전처리기', hd.preprocessorVersion) : null,
      hd.originatingSystem ? fileRow('만든 프로그램', hd.originatingSystem) : null,
      hd.authorization ? fileRow('승인', hd.authorization) : null,
      join(hd.description) ? fileRow('FILE_DESCRIPTION', join(hd.description)) : null,
      hd.implementationLevel ? fileRow('구현 수준', hd.implementationLevel) : null,
      hd.schemas.length ? fileRow('FILE_SCHEMA', hd.schemas.join(', ')) : null,
    ];
    if (r.some(Boolean)) out.push(section('파일 머리', h('dl', {}, ...r)));
  }

  out.push(section('단위', h('dl', {}, row('장면 단위', u || '모름'), clipRow('파일 길이 단위', info.lengthUnit || '모름'), row('표시 단위', f.unit || '—'), row('소수 자리', f.places > f.decimals ? `${f.decimals} (길이 · 좌표 ${f.places})` : String(f.decimals)))));

  const st = info.stats;
  const statRows: HTMLElement[] = [];
  if (st) {
    statRows.push(row('솔리드', fmtCount(st.solids)), row('면', fmtCount(st.faces)));
    statRows.push(row('삼각화 못 한 면', fmtCount(st.failedFaces)));
    statRows.push(row('고유 삼각형', fmtCount(st.triangles), '같은 형상을 여러 번 놓아도 한 번만 센 삼각형 수'), row('인스턴스', fmtCount(st.instances)));
  }
  const gone = fileHidden(d.products);
  if (gone) statRows.push(row(FILE_HIDDEN, fmtCount(gone), d.hiddenShown ? FILE_SHOWN_NOTE : '파일이 숨겨 두어 3D에 그리지 않은 입체 · 면 형상 수(놓인 자리마다)'));
  const pmiIds = new Set(d.pmi.presentations.map((p) => p.id));
  const curveSets = s.lines.filter((l) => !pmiIds.has(l.id)).length + (s.points?.length ?? 0);
  if (curveSets) statRows.push(row('선 형상 묶음', fmtCount(curveSets), '와이어프레임·곡선 형상(선·점 묶음)'));
  if (d.layers.length) statRows.push(row('레이어', fmtCount(d.layers.length)));
  // 327차(WCAG 3.1.4 약어 — H28): 이름 칸 「PMI」는 풀이를 단 abbr(PMI 탭 말풍선과 같은 원문)
  if (d.pmi.presentations.length || d.pmi.semantic.length) statRows.push(row(h('abbr', { title: 'PMI(제품 제조 정보): 모형에 담은 치수·공차·데이텀·주석' }, 'PMI'), `표현 ${fmtCount(d.pmi.presentations.length)} · 의미 ${fmtCount(d.pmi.semantic.length)}`));
  if (info.entityCount !== null) statRows.push(row('엔티티', fmtCount(info.entityCount)));
  if (st) statRows.push(row('구조 읽기', formatMs(st.parseMs)), row('삼각화', formatMs(st.meshMs)), row('해석 전체', formatMs(st.totalMs)));
  if (statRows.length) out.push(section('통계', h('dl', {}, ...statRows)));

  const warns = s.warnings ?? [];
  if (warns.length) {
    const LIMIT = 300;
    // 511차: 다 그리지 않았으면 「처음 N개만 보입니다.」와 「N줄 더 보기」로 끝까지(panelview.ts growList — 항목마다 전체 수·자리도, 349차)
    out.push(
      section(
        `경고 ${fmtCount(warns.length)}개`,
        ...growList(d, warnsShown, LIMIT, warns, h('ul', { class: 'warn-list' }), (w) => h('li', {}, ...warningNodes(clipText(w)), fullText(w, '경고')), (n) => `처음 ${fmtCount(n)}개만 보입니다.`),
      ),
    );
  } else out.push(section('경고', h('p', { class: 'hint' }, '해석기 경고가 없습니다.')));
  return out;
}
