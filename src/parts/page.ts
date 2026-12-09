/**
 * 규격 부품 CAD 생성기 쪽 화면: standard-parts/index.html의 정적 틀(부품·크기·길이 고르기, 단추 셋, 미리보기 칸, 상태 칸)에 붙는다.
 * 치수 표·안내·자주 묻는 질문은 빌드가 정적 HTML로 채운다(tools/parts-page.mjs — 검색에 잡히게). 이 스크립트는 고르기와 파일 만들기만 한다.
 * - 고르기: 부품을 바꾸면 크기(같은 호칭이 있으면 그대로)·길이(같은 길이가 그 크기에 있으면 그대로) 목록을 다시 채운다. 고를 때마다 도면 미리보기(SVG)와 제목(호칭)을 바꾼다.
 * - 「STEP 받기」(step.ts — AP214 mm 닫힌 입체 하나)·「DXF 받기」(dxf.ts — R12 정면도·측면도): 이 브라우저에서 만들어 내려받는다.
 * - 「3D 뷰어에서 보기」: 만든 STEP을 앱의 최근 문서 저장소(recent.ts — IndexedDB)에 넣고 앱을 ?recent=<id>로 연다(앱 공유 받기와 같은 길).
 *   저장소를 못 쓰면(비공개 창 등) 상태 칸에 알리고 「STEP 받기」를 권한다.
 * - 화면 글은 한국어 원문이고 번역층(app/i18n.ts)이 화면 언어로 옮긴다. 호칭·파일 이름은 옮기지 않는 글이다.
 * - 방문 통계는 STEP·DXF 내려받기를 형식으로 센다(trackExport — site-kit #41부터 공용 형식에 step이 있다). 「3D 뷰어에서 보기」는 내려받기가 아니라 세지 않는다.
 *   호칭·파일 이름은 보내지 않는다.
 */
import { trackExport } from 'opencad-site-kit/analytics';
import { RecentStore, recentId } from '../app/recent';
import { defaultChoice, designation, fileStem, hasLength, KINDS, lengthsOf, num, type PartChoice, type PartKind, rowOf, sizesOf } from './catalog';
import { partDrawing } from './drawing';
import { drawingToDxf } from './dxf';
import { partModel } from './step';
import { drawingSvg } from './svg';

/** 바깥 일(시험이 바꿔 낀다) */
export interface PartsDeps {
  /** 내려받기(기본: 숨은 링크) */
  save?(blob: Blob, name: string): void;
  /** 최근 문서에 넣기 — 넣었으면 그 id(기본: 앱의 최근 문서 저장소) */
  remember?(name: string, blob: Blob): Promise<string | null>;
  /** 주소로 옮기기(기본: location.assign) */
  go?(url: string): void;
}

export interface PartsPage {
  /** 지금 고른 부품 */
  choice(): PartChoice;
}

/** 상태 칸 글(번역 사전 열쇠와 같은 원문) */
export const MADE = (file: string): string => `${file} 파일을 만들었습니다.`;
export const OPENING = (name: string): string => `${name}을(를) STEP 뷰어에서 엽니다.`;
export const NOT_STORED = '이 브라우저에 파일을 담지 못해 STEP 뷰어로 넘기지 못했습니다. 「STEP 받기」로 내려받아 STEP 뷰어에서 여십시오.';

/** 크기 고르기 글(옮기지 않는 글 — 한글 없음): M10 · 6205 (25×52×15) · 8×7 (d 22~30) · 10 (M10) */
function sizeLabel(kind: PartKind, size: string): string {
  if (kind === 'bearing') {
    const r = rowOf('bearing', size);
    return `${size} (${num(r.d)}×${num(r.D)}×${num(r.B)})`;
  }
  if (kind === 'key') {
    const r = rowOf('key', size);
    return `${size.replace('x', '×')} (d ${num(r.over)}~${num(r.upTo)})`;
  }
  return kind === 'iso7089' ? `${size} (M${size})` : size;
}

/** 내려받기(숨은 링크 — STEP STL 변환 쪽 convert/tool.ts saveBlob과 같은 길) */
function saveBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** 앱의 최근 문서 저장소에 넣고 그 id(못 넣으면 null) */
async function rememberRecent(name: string, blob: Blob): Promise<string | null> {
  return (await new RecentStore().add(name, blob)) ? recentId(name, blob.size) : null;
}

/** 쪽 HTML의 칸(없으면 쪽 HTML과 어긋난 개발 오류 — 화면 글이 아니다) */
function need<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`standard-parts: missing ${selector}`);
  return el;
}

/** select의 항목을 바꾼다(값·글 — 옮기지 않는 글) */
function fillSelect(select: HTMLSelectElement, items: readonly (readonly [value: string, label: string])[], value: string): void {
  select.length = 0;
  for (const [v, label] of items) select.add(new Option(label, v));
  select.value = value;
}

export function mountStandardParts(root: HTMLElement, deps: PartsDeps = {}): PartsPage {
  const kindSel = need<HTMLSelectElement>(root, '#sp-kind');
  const sizeSel = need<HTMLSelectElement>(root, '#sp-size');
  const lengthSel = need<HTMLSelectElement>(root, '#sp-length');
  const lengthField = need<HTMLElement>(root, '#sp-length-field');
  const stepBtn = need<HTMLButtonElement>(root, '#sp-step');
  const dxfBtn = need<HTMLButtonElement>(root, '#sp-dxf');
  const viewBtn = need<HTMLButtonElement>(root, '#sp-view');
  const preview = need<HTMLElement>(root, '#sp-preview');
  const caption = need<HTMLElement>(root, '#sp-caption');
  const status = need<HTMLElement>(root, '#sp-status');
  // 앱 뿌리(빌드 번역기가 언어 쪽마다 그 언어 앱 주소로 바꾼 링크 — 인자·조각 없는 주소)
  const app = need<HTMLAnchorElement>(root, '.sp-viewer-link');
  const save = deps.save ?? saveBlob;
  const remember = deps.remember ?? rememberRecent;
  const go = deps.go ?? ((url: string) => location.assign(url));

  let current = defaultChoice('iso4762');
  /** 상태 칸(role=status, 처음부터 빈 채 붙어 있음): 만든 파일·뷰어로 넘기기·넘기지 못함, 고르기를 바꾸면 비운다 */
  const say = (text: string): void => {
    status.textContent = text;
  };

  /** 고르기 칸을 current에 맞게 채우고 미리보기를 그린다 */
  const show = (): void => {
    fillSelect(
      sizeSel,
      sizesOf(current.kind).map((s) => [s, sizeLabel(current.kind, s)]),
      current.size,
    );
    lengthField.hidden = !hasLength(current.kind);
    fillSelect(
      lengthSel,
      lengthsOf(current.kind, current.size).map((l) => [String(l), num(l)]),
      current.length === undefined ? '' : String(current.length),
    );
    kindSel.value = current.kind;
    preview.replaceChildren(drawingSvg(partDrawing(current), root.ownerDocument, caption.id));
    caption.textContent = designation(current);
  };

  const pick = (kind: PartKind, size?: string, length?: number): void => {
    current = defaultChoice(kind, size, length);
    say('');
    show();
  };
  // 고른 값은 목록의 차례로 읽는다(목록은 자료에서 채운 것 — 글을 수로 풀지 않는다)
  kindSel.addEventListener('change', () => pick(KINDS[kindSel.selectedIndex] ?? 'iso4762', current.size, current.length));
  sizeSel.addEventListener('change', () => pick(current.kind, sizesOf(current.kind)[sizeSel.selectedIndex], current.length));
  lengthSel.addEventListener('change', () => pick(current.kind, current.size, lengthsOf(current.kind, current.size)[lengthSel.selectedIndex]));

  const stepFile = () => {
    const m = partModel(current);
    return { m, blob: new Blob([m.text], { type: 'model/step' }) };
  };
  stepBtn.addEventListener('click', () => {
    const { m, blob } = stepFile();
    save(blob, m.fileName);
    trackExport('step');
    say(MADE(m.fileName));
  });
  dxfBtn.addEventListener('click', () => {
    const name = `${fileStem(current)}.dxf`;
    save(new Blob([drawingToDxf(partDrawing(current))], { type: 'application/dxf' }), name);
    trackExport('dxf');
    say(MADE(name));
  });
  /** 최근 문서에 넣고 앱으로(앱 공유 받기와 같은 ?recent= 길). 넣지 못하면(저장소 오류 포함) 옮기지 않고 알린다 */
  const openViewer = async (): Promise<void> => {
    const { m, blob } = stepFile();
    viewBtn.disabled = true;
    let id: string | null = null;
    try {
      id = await remember(m.fileName, blob);
    } catch {
      id = null;
    } finally {
      viewBtn.disabled = false;
    }
    if (!id) return say(NOT_STORED);
    say(OPENING(m.name));
    go(`${app.href}?recent=${encodeURIComponent(id)}`);
  };
  viewBtn.addEventListener('click', () => void openViewer());

  show();
  // 쪽 HTML은 스크립트가 붙기 전까지 고르기·단추를 꺼 둔다(스크립트 없이는 치수 표만)
  for (const el of [kindSel, sizeSel, lengthSel, stepBtn, dxfBtn, viewBtn]) el.disabled = false;
  return { choice: () => ({ ...current }) };
}
