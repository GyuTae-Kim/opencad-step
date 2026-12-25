import { createLanguageMenu } from 'opencad-site-kit/i18n/language-menu';
// 66차: 코어 0.54.0 작은 모듈의 표(뷰어 조각의 코어 입구·camera와 같은 객체 — 코어는 이 표를 개발 화면에만 쓴다)
import { VIEW_LABELS } from 'opencad-viewer3d/viewkeys';
/** Localize only presentation DOM. CAD data, input values and command keys stay intact. */
import { catalogs, currentLanguage, languages, languageUrl, metadataForLanguage, registerCatalog, sourceMessage, translate } from '../../site/i18n-core.mjs';
import { setScreenLanguage } from './display';

const loaders: Record<string, () => Promise<{default: Record<string,string>}>> = {
  en: () => import('../../site/locales/en.json'), ja: () => import('../../site/locales/ja.json'),
  'zh-CN': () => import('../../site/locales/zh-CN.json'), de: () => import('../../site/locales/de.json'),
};
async function loadLanguage(language: string): Promise<void> { if (loaders[language]) registerCatalog(language,(await loaders[language]()).default); }

type RecordValue = { source: string; rendered: string };
const hangulCount = (s: string): number => s.match(/[가-힣]/g)?.length ?? 0;
/**
 * 211차(WCAG 3.1.2): 앱 글 칸(data-i18n-ui — 상태 막대 고른 것·묶음 이름표 칸·PMI 표 이름 버튼)은 틀이 잡은 값도 옮긴다(「고른 것: {0}」이 끼운 「부품 2개」·PMI 종류는
 * 앱 글인데 그대로 끼워 다른 언어에서 한국어로 남았다). 그 칸의 파일 글은 FSI…PDI로 갇혀 있으니(ftext.ts isolateText) 바깥 가둠 하나째(겹쳐 가둔 경로 글도 하나로)를
 * 사적 영역 글자 하나로 바꿔 번역이 한글 없는 값으로 그대로 끼우게 하고, 옮긴 뒤 되돌린다(NC 199차 mixSpan ui 꼴 — 파일 글 조각은 그대로)
 */
export function uiTranslate(source: string, language: string): string {
  const kept: string[] = [];
  let masked = '';
  let depth = 0;
  let from = 0;
  const keep = (end: number): void => {
    masked += String.fromCharCode(0xe000 + kept.push(source.slice(from, end)) - 1);
    from = end;
  };
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i);
    // LRI·RLI·FSI 열기, PDI 닫기(UAX #9)
    if (c > 0x2065 && c < 0x2069) {
      if (!depth++) {
        masked += source.slice(from, i);
        from = i;
      }
    } else if (c === 0x2069 && depth && !--depth) keep(i + 1);
  }
  // 닫지 않은 가둠은 끝까지 파일 글로
  if (depth) keep(source.length);
  else masked += source.slice(from);
  let out = translate(masked, language, true);
  // 536차: 「A → B」(상태 막대 고른 것 칸의 말풍선 — 두 점 측정의 붙잡은 종류 짝 「꼭짓점 → 끝점」을 칸 글 통째로 가진다)는 공용 번역기가 가르는 조각(「 · 」·「 | 」·「 — 」·
  // 줄바꿈)이 아니라 사전 열쇠·틀에 맞지 않아 짝이 한국어로 남았다(칸의 글 마디는 짝 이름이 마디마다라 옮겨짐). 통째로 옮기고도 한글이 남으면 화살표 조각마다 옮겨
  // 다시 잇는다(한글이 덜 남을 때만 — 공용 번역기의 줄마다 옮기기 꼴)
  if (hangulCount(out) && masked.includes(' → ')) {
    const parts = masked
      .split(' → ')
      .map((p) => translate(p, language, true))
      .join(' → ');
    if (hangulCount(parts) < hangulCount(out)) out = parts;
  }
  kept.forEach((run, i) => (out = out.split(String.fromCharCode(0xe000 + i)).join(run)));
  return out;
}
// 276차: font는 브라우저 쪽 번역(Chrome·Edge)이 글 마디 대신 넣는 칸(앱은 만들지 않는다) — 그 안 번역 글을 다시 옮기면 영어 화면을 한국어로 번역할 때
// 번역 글(사전 원문과 같음)을 영어로 되돌리고 번역기가 다시 옮기며 끝없이 돌았다. 앱이 그 칸의 글을 갈면(textContent) 새 글 마디라 다시 옮긴다
const SKIP = '[data-static-languages], [translate="no"], [data-i18n-skip], script, style, [contenteditable]:not([contenteditable="false"]), textarea, input, code, pre, canvas, svg, .anno-layer, .pmi-layer, .docname, .doc-name, .code-list, .cmd-input, .file-name, .tree .name, .tree-name, .boot-recent-list button, .plist .name, .def-cell, .scene-tabs, .scene-cap, .group-item:not(.opt) .name, font';
/**
 * 365차(번역층 걷기 — 언어 바꾸기·다시 그리기·CI): 갈래마다 맨 오른쪽 칸(건너뛰는 그 칸)이 꼭 가진 표지 — 태그 이름·[속성]·.class — 를 SKIP 글에서 뽑아 두고,
 * 요소에 그 하나도 없으면 matches(SKIP)는 늘 거짓이라 부르지 않는다(긴 선택자를 부분 나무 마디·조상마다 풀던 것 — jsdom 표본에서 그 부름의 83%가 표지 없는 요소, 참 0).
 * 넉넉한 쪽으로만 거른다(:not() 안 표지는 더 부를 뿐; 태그·속성·class 이름 비교는 표준 모드 문서의 선택자 맞춤과 같음 — index.html·언어 쪽 모두 doctype)
 * — 건너뛰는 칸은 matches(SKIP) 그대로(i18nwalk365 — 갈래마다 결합자는 빈칸뿐·표지 하나 이상)
 */
const MARKS = new Set(SKIP.split(',').flatMap((s) => s.split(/\s+/).pop()!.match(/^[a-z][\w-]*|[[.][\w-]+/g) ?? []));
const skipped = (el: Element): boolean =>
  (MARKS.has(el.localName) || el.getAttributeNames().some((a) => MARKS.has('[' + a)) || [...el.classList].some((c) => MARKS.has('.' + c))) && el.matches(SKIP);
/**
 * 224차(WCAG 3.3.1·4.1.3): 사전 조각을 받지 못하면(오프라인에서 새 판과 옛 캐시가 엇갈림·네트워크 끊김) failed로 알린다(앱 — 바꾸기 전 화면 언어의 경고 알림과
 * 「다시 시도」 = 그 언어로 바꾸기, 까닭은 콘솔에만). 처음 받기에 실패하면 원문(한국어)으로 세운다(lang·언어 메뉴도 한국어 — 전에는 거절로 끝나 번역층·언어 메뉴가 서지 않았다).
 * 언어 메뉴로 바꾸다 실패하면 지금 언어 그대로(전에는 아무 알림 없이 끝났다)
 * options.page: 앱 안 도구 쪽(opencad-site-kit 「도구 쪽」 — resolvePages가 다듬은 쪽, step-stl-converter/). 언어를 바꿀 때 머리 정보(설명·대표 주소·og·구조화 자료)를
 * 앱 뿌리가 아니라 그 쪽의 것으로 쓰고, 개발 서버에서도 주소를 그 쪽 언어 주소(languageUrl — 번역기가 개발 서버의 /step-stl-converter/en/도 안다)로 둔다
 */
export async function installLocalization(root: HTMLElement, failed?: (e: unknown, retry: () => void, code: string) => void, options: { page?: { metadata: { url: string } } } = {}): Promise<() => void> {
  let language = currentLanguage(location.href);
  // 338차(겹친 일): 마지막으로 고른 언어 — 사전을 기다리는 사이 다른 언어를 고르면(받지 못함 알림의 「다시 시도」는 언어 단추를 끄지 않아 메뉴와 겹친다)
  // 늦게 받은 앞 언어는 화면을 그 언어로 되돌리지 않고, 늦게 실패한 앞 언어는 받지 못함 알림을 띄우지 않는다(전에는 늦게 끝난 쪽이 이겼다)
  let want = language;
  // 448차: 받지 못한 언어 코드도 넘긴다(main.ts — 「다시 시도」를 누른 기억을 언어마다: 한 언어를 다시 시도로 받은 뒤 다른 언어의 첫 실패가 「새로 고침」이던 것)
  const fail = (e: unknown, code: string): void => {
    if (code === want) failed?.(e, () => void changeLanguage(code), code);
  };
  try { await loadLanguage(language); } catch (e) { fail(e, language); language = 'ko'; }
  const originalViews = Object.entries(VIEW_LABELS);
  // View cube face labels (core viewcube module) are relabeled by the app once the viewer chunk is loaded (app.ts relabelCube — 61st round:
  // keeps the core viewcube module out of the first-screen bundle)
  function canvasLabels(): void {
    for (const [view,label] of originalViews) VIEW_LABELS[view as keyof typeof VIEW_LABELS] = translate(label,language);
  }
  canvasLabels();
  const presentationRoot = document.body;
  const texts = new WeakMap<Node, RecordValue>();
  const attributes = new WeakMap<Element, Map<string, RecordValue>>();
  const control = createLanguageMenu(languages, language, changeLanguage);
  /**
   * 한국어(원문) 화면이고 받은 사전이 없는 동안: 옮길 글도 되찾을 원문도 없다(sourceMessage와 translate가 받은 글을 그대로 준다). 링크의 주소만 본다 — 전에는 바뀐 요소마다
   * 속성 여섯과 글 마디를 모두 훑어, 큰 목록을 다시 그릴 때마다 그 시간이 들었다. 처음 다른 언어로 바꾸는 훑기(changeLanguage)에서는 화면의 글이 모두 원문이다
   */
  let plain = language === 'ko' && !Object.keys(catalogs).length;
  function value(current: string, record?: RecordValue, ui?: boolean): RecordValue {
    const source = record && current === record.rendered ? record.source : plain ? current : sourceMessage(current);
    const rendered = ui ? uiTranslate(source, language) : translate(source, language);
    // Keep spacing around split text nodes and inline elements.
    return { source, rendered: rendered === source ? source : (source.match(/^\s*/)?.[0] ?? '') + rendered + (source.match(/\s*$/)?.[0] ?? '') };
  }
  // Callers (update) have already checked that el and its ancestors are outside SKIP or el is a skipped form field outside translate="no"
  function element(el: Element, ui?: boolean): void {
    const records = attributes.get(el) ?? new Map<string, RecordValue>(); attributes.set(el, records);
    for (const name of ['title','aria-label','aria-description','placeholder','alt']) {
      if (!el.hasAttribute(name)) continue;
      const record = value(el.getAttribute(name)!, records.get(name), ui); records.set(name, record);
      if (el.getAttribute(name) !== record.rendered) el.setAttribute(name, record.rendered);
    }
    if (el instanceof HTMLAnchorElement && el.hasAttribute('href')) {
      const current = el.getAttribute('href')!; const old = records.get('href');
      const source = old && current === old.rendered ? old.source : current;
      const rendered = languageUrl(new URL(source, document.baseURI).href, language);
      records.set('href',{source,rendered}); if (el.getAttribute('href') !== rendered) el.setAttribute('href',rendered);
    }
  }
  // inside: the parent was walked here and is outside SKIP, so the ancestor lookup (closest per node — slow for a 3,000-row tree) is skipped.
  // ui: inside an app-text cell (data-i18n-ui — uiTranslate), handed down the same way
  function update(node: Node, inside?: boolean, ui?: boolean): void {
    if (!inside) {
      // 365차: 조상 찾기 둘(SKIP·앱 글 칸) 대신 앞거르개로 한 번 오른다(같은 뜻 — 어버이부터 오르며 건너뛸 칸이 있으면 끝, 없으면 앱 글 칸 안인지;
      // 이 길의 ui는 늘 비어 들어오고 비면 거짓과 같다)
      for (let up = node.parentElement; up; up = up.parentElement) {
        if (skipped(up)) return;
        ui ||= up.hasAttribute('data-i18n-ui');
      }
    }
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement) return;
      const record = value(node.nodeValue ?? '', texts.get(node), ui); texts.set(node, record);
      if (node.nodeValue !== record.rendered) node.nodeValue = record.rendered;
      return;
    }
    if (!(node instanceof Element)) return;
    ui ||= node.hasAttribute('data-i18n-ui');
    if (skipped(node)) { if (node.matches('input, textarea, canvas, [contenteditable]') && !node.closest('[translate="no"], [data-i18n-skip]')) element(node, ui); return; }
    element(node, ui);
    for (const child of [...node.childNodes]) update(child, true, ui);
  }
  /** 원문 화면에서 바뀐 것(plain). deep이 아니면 그 요소만(속성이나 글이 바뀐 것) */
  function links(node: Node, deep = true): void {
    if (!(node instanceof Element)) return;
    if (node.localName === 'a') update(node);
    else if (deep) for (const a of node.querySelectorAll('a')) update(a);
  }
  function mountSelector(): void {
    // The shared widget preserves native language names with translate="no".
    // Its own accessible name still follows the selected UI language.
    const label = translate('언어 선택', language);
    const trigger = control.element.querySelector('button');
    const menu = document.getElementById(trigger?.getAttribute('aria-controls') ?? '');
    for (const el of [trigger, menu]) if (el && el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    // 181차(WCAG 1.1.1): 고른 언어의 ✓는 styles.css ::after 생성 글이라 내용에서 센 항목 이름에 섞였다(고름은 aria-checked가 이미 알림 — 앱 메뉴 ✓는 aria-hidden 칸, menu.ts).
    // 이름은 보이는 언어 이름 그대로
    for (const item of menu?.querySelectorAll('button') ?? []) if (item.getAttribute('aria-label') !== item.textContent) item.setAttribute('aria-label', item.textContent ?? '');
    if (trigger && trigger.title !== label) trigger.title = label;
    const host = root.querySelector('.titlebar, .topbar, header');
    if (host) { control.element.classList.remove('language-control-floating'); if (control.element.parentNode !== host) host.append(control.element); }
    if (!control.element.isConnected) { control.element.classList.add('language-control-floating'); root.append(control.element); }
  }
  let titleSource = sourceMessage(document.title);
  function metadata(): void {
    const data = metadataForLanguage(language, options.page?.metadata);
    // 276차: 앱이 읽는 화면 언어는 따로 둔다(브라우저 쪽 번역이 `<html lang>`을 대상 언어로 바꾼다 — display.ts screenLanguage)
    document.documentElement.lang = language;
    setScreenLanguage(language);
    const previous = titleSource;
    document.title = translate(previous,language);
    const originalName = metadataForLanguage('ko').siteName;
    if (previous.endsWith(originalName)) document.title = previous.slice(0,-originalName.length) + translate(originalName,language);
    const fields: [string,string][] = [
      ['meta[name="description"]',data.description],['meta[name="author"]',data.author.name],['meta[property="og:locale"]',data.locale],
      ['meta[property="og:title"]',data.title],['meta[property="og:description"]',data.description],['meta[property="og:url"]',data.url],
      ['meta[property="og:site_name"]',data.siteName],['meta[property="og:image"]',data.image.url],['meta[property="og:image:secure_url"]',data.image.url],['meta[property="og:image:alt"]',data.image.alt],
      ['meta[name="twitter:title"]',data.title],['meta[name="twitter:description"]',data.description],['meta[name="twitter:image"]',data.image.url],['meta[name="twitter:image:alt"]',data.image.alt],
    ];
    for (const [query,content] of fields) document.querySelector(query)?.setAttribute('content',content);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href',data.url);
    const graph = document.querySelector('script[type="application/ld+json"]');
    if (graph?.textContent) {
      const existing = JSON.parse(graph.textContent);
      for (const item of existing['@graph'] ?? []) {
        if (item['@type'] === 'WebApplication') Object.assign(item,{...data.application,'@id':data.url+'#app',url:data.url,description:data.description,inLanguage:language,image:data.image.url,author:data.author});
        if (item['@type'] === 'BreadcrumbList') item.itemListElement=data.breadcrumbs;
      }
      graph.textContent=JSON.stringify(existing).replace(/</g,'\\u003c');
    }
  }
  async function changeLanguage(next: string): Promise<void> {
    want = next;
    try { await loadLanguage(next); } catch (e) { fail(e, next); return; }
    if (next !== want) return;
    const url = new URL(languageUrl(location.href,next));
    // Dev servers use /en/; published apps use /opencad-<format>/en/. 도구 쪽은 번역기가 개발 서버 주소(/step-stl-converter/en/)도 알아 languageUrl 그대로
    if (!options.page && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      const base = location.pathname.match(/^\/(?:2dcad-viewer|opencad-(?:dwgdxf|skp|step|nc))\//)?.[0] ?? '/';
      url.pathname = base + (next === 'ko' ? '' : next + '/');
    }
    language = next;
    control.setLanguage(language);
    // 303차: 출처 없는 틀(다른 사이트에 넣은 화면 — sandbox)은 경로를 바꾸는 replaceState가 SecurityError(쿼리·해시만 됨) — 전에는 여기서 던져 화면 언어가 절반만 바뀌고
    // 잡히지 않은 거부였다. 주소만 그대로 둔다(화면은 고른 언어, 새로 고치면 처음 언어)
    try { history.replaceState(history.state,'',url.pathname+url.search+url.hash); } catch { /* 주소는 그대로 */ }
    metadata(); canvasLabels(); update(presentationRoot); plain &&= next === 'ko';
    mountSelector();
    root.dispatchEvent(new CustomEvent('languagechange',{detail:language}));
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') for (const node of Array.from(record.addedNodes)) plain ? links(node) : update(node);
      else if (plain) links(record.target, false);
      else update(record.target);
    }
    mountSelector();
  });
  metadata(); if (plain) links(presentationRoot); else update(presentationRoot); mountSelector();
  const title = document.querySelector('title');
  const titleObserver = new MutationObserver(() => {
    const current = document.title;
    const originalName = metadataForLanguage('ko').siteName;
    const translatedName = translate(originalName,language);
    if (current === translate(titleSource,language) || (titleSource.endsWith(originalName) && current === titleSource.slice(0,-originalName.length)+translatedName)) return;
    titleSource=sourceMessage(current);
    if (current.endsWith(originalName)) document.title=current.slice(0,-originalName.length)+translatedName;
    // 249차(WCAG 2.4.2): 원문으로 옮긴다 — 다른 언어 쪽에서 연 처음 제목(앱 APP_TITLE)은 한글이 없어 그대로 남아, 바꾼 언어와 달라 같은 제목을 끝없이 다시 썼다
    else document.title=translate(titleSource,language);
  });
  if (title) titleObserver.observe(title,{childList:true,subtree:true,characterData:true});
  observer.observe(presentationRoot,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','aria-description','placeholder','alt','href']});
  // App listeners redraw toolbar labels and status during this initial event.
  // Observe first so those new source strings receive the selected language too.
  root.dispatchEvent(new CustomEvent('languagechange',{detail:language}));
  return () => {
    observer.disconnect(); titleObserver.disconnect(); control.dispose(); setScreenLanguage('');
    for (const [view,label] of originalViews) VIEW_LABELS[view as keyof typeof VIEW_LABELS]=label;
  };
}
