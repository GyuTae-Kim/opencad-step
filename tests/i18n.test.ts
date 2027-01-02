import { metadataForLanguage } from '../site/i18n.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const { JSDOM } = createRequire(import.meta.url)('jsdom');
import { installLocalization } from '../src/app/i18n';
import { catalogs, currentLanguage, languageUrl, languages, translate } from '../site/i18n.mjs';

// 사전의 글마다 expect를 부르면 그것이 시험 시간의 대부분이다: 어긋난 것만 말하고, 멈추지 않아 걸린 글이 한꺼번에 보인다
const must = (value: string, re: RegExp, why: string): void => void (re.test(value) || expect.soft(value, why).toMatch(re));
const never = (value: string, re: RegExp, why: string): void => void (!re.test(value) || expect.soft(value, why).not.toMatch(re));
const contains = (value: string, part: string, why: string): void => void (value.includes(part) || expect.soft(value, why).toContain(part));
const same = (a: unknown, b: unknown, why: string): void => void (Object.is(a, b) || expect.soft(a, why).toBe(b));

let dispose: (() => void) | undefined;
afterEach(() => { dispose?.(); vi.unstubAllGlobals(); });
describe('language URLs and UI presentation', () => {
  it.each([
    ['en', 'Hide 열기', 'Show 열기', 'Reading file…'],
    ['ja', '열기を非表示', '열기 表示', 'ファイルを読み込み中…'],
    ['zh-CN', '隐藏 열기', '显示 열기', '正在读取文件…'],
    ['de', '열기 ausblenden', '열기 anzeigen', 'Datei wird gelesen…'],
  ])('localizes visibility actions and loading notices while preserving model names in %s', async (code, hide, show, reading) => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div class="tree"><span class="name">열기</span><button class="eye" title="숨기기" aria-label="열기 숨기기"></button></div><p id="busy"></p></div></body></html>', {url:languageUrl(metadataForLanguage('ko').url,code)});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    const busy = document.getElementById('busy')!;
    busy.append(document.createTextNode('파일 읽는 중'), document.createTextNode('…'));
    dispose = await installLocalization(root);
    const eye = root.querySelector<HTMLButtonElement>('.eye')!;
    expect(eye.getAttribute('aria-label')).toBe(hide);
    expect(root.querySelector('.tree .name')!.textContent).toBe('열기');
    expect(busy.textContent).toBe(reading);
    busy.replaceChildren(document.createTextNode('화면에 올리는 중'), document.createTextNode('…'));
    eye.setAttribute('aria-label', '열기 보이기');
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(eye.getAttribute('aria-label')).toBe(show);
    expect(busy.textContent).toBe(translate('화면에 올리는 중',code)+'…');
    expect(busy.textContent).not.toMatch(/[가-힣]/);
    expect(root.querySelector('.tree .name')!.textContent).toBe('열기');
    dispose(); dispose=undefined; dom.window.close();
  });
  it('keeps launch parameters and fragments, with explicit language URLs', () => {
    expect(currentLanguage('https://example.test/opencad-skp/ja/?sample#view')).toBe('ja');
    expect(currentLanguage('https://example.test/opencad-skp/?lang=de')).toBe('de');
    const url = new URL(languageUrl('https://gyutae-kim.github.io/opencad-skp/?sample&open=a.skp#view','en'));
    expect(url.pathname).toBe('/opencad-skp/en/'); expect(url.searchParams.has('sample')).toBe(true);
    expect(url.searchParams.get('open')).toBe('a.skp'); expect(url.hash).toBe('#view');
  });
  it('ships matching catalogs and preserves numbered parameters', () => {
    const keys = Object.keys(catalogs['en']).sort();
    for (const {code} of languages.filter(item => item.code !== 'ko')) {
      expect(Object.keys(catalogs[code]).sort()).toEqual(keys);
      for (const key of keys) expect((catalogs[code][key].match(/\{\d+\}/g) ?? []).sort()).toEqual((key.match(/\{\d+\}/g) ?? []).sort());
    }
    expect(translate('열기 ▾','en')).toBe('Open ▾');
    const template = Object.keys(catalogs.en).find(key => key.includes('{0}') && /[가-힣]/.test(key))!;
    const example = template.replace(/\{\d+\}/g, 'FILE_A.skp');
    expect(translate(example,'en')).toContain('FILE_A.skp');
    expect(translate(example,'en')).not.toBe(example);
  });
  it('has no machine-translation leftovers: stray extra lines or wrong-sense words', () => {
    for (const {code} of languages.filter(item => item.code !== 'ko'))
      for (const [key, value] of Object.entries(catalogs[code])) {
        same(value.split('\n').length, key.split('\n').length, `${code}: ${key}`);
        // 해석기(parser)를 통역사로, 그릴(draw)을 석쇠로, 자리(placement)를 맞춤으로 옮긴 말
        never(value, /译员|Dolmetsch|Grill|grill|グリル|烤架|Justification/, `${code}: ${key}`);
        // 재다(measure)를 재고(stock)로, 나무(tree)를 목재로, 머리(header)를 머리(head)로 옮긴 말
        never(value, /ストック|製品木|頭の情報/, `${code}: ${key}`);
        // 34차: 면(face)을 솜·얼굴로, 고른(selected)을 고른(even)으로, 단면(section)을 한 면(single-sided)으로, 머리(header)를 머리(head)로,
        // 평면도(flatness)를 평면도(plan view)로, 흔들림(runout)을 떨림으로, 데이텀(datum)을 날짜로, 나무(tree)를 나무(trees)로, "다룹니다"를 1인칭으로 옮긴 말
        // 규격 부품 CAD 쪽: 볼트 머리(머리 지름·머리 높이·육각 머리 — 나사 부품의 head)는 업계 용어 그대로(head·頭部·头部). 머리(header)를 head로 옮긴 말은 그 밖 열쇠에서 그대로 막는다
        const screwHead = /볼트|머리 지름|머리 높이|원통 머리|육각 머리|머리 밑/.test(key);
        never(value, screwHead ? /綿|面部|Gesicht|偶数|相等 PMI|Single-sided|Einseitig|頭がありません|Plan view|平面视图|平面図|Jitter|Wackeln|摆动|符文|树木|\bI work\b|Ich arbeite/ : /綿|面部|Gesicht|偶数|相等 PMI|Single-sided|Einseitig|頭がありません|頭部|头部|\bhead\b|Plan view|平面视图|平面図|Jitter|Wackeln|摆动|符文|树木|\bI work\b|Ich arbeite/, `${code}: ${key}`);
        // 독일어 Datum은 날짜다(데이텀은 Bezug), Draufsicht(위에서 본 모습)는 윗면 보기에만, Abschnitt(토막)는 구간에만(단면은 Schnitt)
        // 585차: 조립 차례 PDF의 표제란(날짜 칸)만은 정말 날짜다
        if (code === 'de' && !key.startsWith('쪽 | 날짜 | ')) never(value, /\bDatum\b/, `${code}: ${key}`);
        if (code === 'de' && /Draufsicht/.test(value)) expect(key, value).toBe('윗면 보기');
        if (code === 'de' && /Abschnitt/.test(value)) expect(key, value).toMatch(/구간/);
      }
    // 기하 공차 이름(PMI 표·말풍선) — 표준 용어
    const gdt: [string, string[]][] = [
      ['평면도 ⏥', ['Flatness ⏥', '平面度 ⏥', '平面度 ⏥', 'Ebenheit ⏥']],
      ['원통도 ⌭', ['Cylindricity ⌭', '円筒度 ⌭', '圆柱度 ⌭', 'Zylinderform ⌭']],
      ['선의 윤곽도 ⌒', ['Profile of a line ⌒', '線の輪郭度 ⌒', '线轮廓度 ⌒', 'Linienform ⌒']],
      ['면의 윤곽도 ⌓', ['Profile of a surface ⌓', '面の輪郭度 ⌓', '面轮廓度 ⌓', 'Flächenform ⌓']],
      ['직각도 ⟂', ['Perpendicularity ⟂', '直角度 ⟂', '垂直度 ⟂', 'Rechtwinkligkeit ⟂']],
      ['경사도 ∠', ['Angularity ∠', '傾斜度 ∠', '倾斜度 ∠', 'Neigung ∠']],
      ['위치도 ⌖', ['Position ⌖', '位置度 ⌖', '位置度 ⌖', 'Position ⌖']],
      ['대칭도 ⌯', ['Symmetry ⌯', '対称度 ⌯', '对称度 ⌯', 'Symmetrie ⌯']],
      ['원주 흔들림 ↗', ['Circular runout ↗', '円周振れ ↗', '圆跳动 ↗', 'Rundlauf ↗']],
      ['온 흔들림 ⌰', ['Total runout ⌰', '全振れ ⌰', '全跳动 ⌰', 'Gesamtrundlauf ⌰']],
      ['데이텀', ['Datum', 'データム', '基准', 'Bezug']],
    ];
    for (const [ko, want] of gdt) expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate(ko, code)), ko).toEqual(want);
    // 207차: 아래 띠 머리 「고른 면」은 면 하나(doc.face — 패널 faceLines)라 영어·독일어도 단수 — 같은 띠 머리 고른 모서리 Selected edge·Ausgewählte Kante, 고른 바디 Selected body·Ausgewählter Körper 꼴
    expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate('고른 면', code))).toEqual(['Selected face', '選択した面', '所选面', 'Ausgewählte Fläche']);
    // 거리(distance)를 거리(street)로 옮긴 말 — 측정 거리 글상자·CSV·개체 측정 이름에 쓰인다(206차: 독일어는 측정 낱말 Abstand — 분해 거리 칸 이름표는 옮긴·옮길 거리)
    expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate('거리', code))).toEqual(['Distance', '距離', '距离', 'Abstand']);
    // 도구 모음(OpenCAD 도구를 모은 쪽)을 도구 막대(toolbar)로 옮긴 말 — 첫 화면 링크·제목 줄 단추 설명에 쓰인다(다른 OpenCAD 앱과 같은 말)
    expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate('OpenCAD 도구 모음', code))).toEqual(['OpenCAD Tool List', 'OpenCADツールのリスト', 'OpenCAD 工具列表', 'OpenCAD-Toolliste']);
    expect(translate('삼각화 못 한 면', 'en')).toBe('Faces that could not be triangulated');
    expect(translate('삼각형 1,234', 'en')).toBe('Triangles 1,234');
  });
  it('keeps CAD homonyms, negations and one term per concept in every catalog (56th review)', () => {
    const codes = ['en', 'ja', 'zh-CN', 'de'];
    // [한국어 열쇠에 든 말, 언어(*는 넷 다), 있어야 할 말(없으면 null), 없어야 할 말] — 56차 점검에서 찾은 오역·들쭉날쭉한 용어
    const rules: [string, string, RegExp | null, RegExp | null][] = [
      // 동음이의: 고름(고른 것)→고름(膿), 풀다(압축)→풀(草·Zellstoff·泵), 쪽(side)→쪽(page), 정의역→正義駅, 세다(count)→세다(強い),
      // 외(그 밖)→바깥, 맞는(matching)→옳은, 자리 이름(instance)→자리 표시(placeholder)·레이아웃, 무늬(texture)→무늬(pattern), 법선→보통,
      // 핀(pin)→압정·전자 핀, 원환→Tron, 엔티티→기업, 그물(mesh)→그물(net)·격자, 넘기다(hand over)→합격·책장 넘기기, 합성(synthetic)→작곡·복합,
      // 반각(원뿔)→반각(半角 글자), 표현 PMI→식(expression)·라벨, 구간(range)→section·部分
      ['고름:', '*', null, /Pus|Eiter|膿|脓|更正/],
      ['푼 크기', '*', null, /Unfold|Zellstoff|草|泵/],
      ['쪽을', '*', null, /\bpage\b|Seite ausschneiden|Umblätter|页面|翻页|ページ/],
      ['정의역', '*', null, /正義|Domäne/],
      ['센 삼각형', 'ja', null, /強い|三角数/],
      ['외 {', '*', null, /Außerhalb|外部|Outside/],
      ['맞는 마디', '*', null, /correct|korrekt|正确|尺寸/],
      ['자리 이름', '*', null, /Platzhalter|占位|レイアウト|layout/i],
      ['무늬', '*', null, /Pattern|Muster|柄|图案|パターン|模様/],
      ['법선', '*', null, /普通|正常/],
      ['법선', 'de', /Normale/, /Normal\b/],
      ['핀', '*', null, /图钉|引脚|Anheften|Bundle/],
      ['원환', '*', null, /Tron/],
      ['엔티티', 'de', null, /Unternehmen/],
      ['메시', '*', null, /\bnets?\b|网络|グリッド/],
      ['결과 넘기는', '*', null, /Passing|Bestanden|めくる|翻转/],
      ['합성 장면', '*', null, /Composite|Komposition|複合/],
      ['반각', '*', null, /^半角|[^頂]半角/],
      ['표현', '*', null, /Ausdruck|表达式|ラベル|Annotations?:/],
      ['구간', '*', null, /\bsection\b|部分/],
      ['상자', '*', null, /\bFeld\b|Quadrat|方框|框$/],
      // 부정·조건 뒤집힘: "끝이 없는"을 非无限(끝이 있는)으로, "허용"을 容差(공차)로
      ['끝이 없는', 'zh-CN', null, /非无限/],
      ['허용', 'zh-CN', null, /容差/],
      // 같은 개념은 한 말로(Autodesk·SOLIDWORKS·Siemens NX 해당 언어 도움말의 말): 독일어 Ebene는 평면(YZ-Ebene)이라 레이어는 Layer,
      // 독일어 Linienform은 선의 윤곽도(⌒)라 선 형상은 Liniengeometrie, 중국어 线型은 선 종류(linetype)라 线形状
      ['선 형상', 'de', /geometrie/i, /Linienform/],
      ['선 형상', 'zh-CN', /线形状/, /线型/],
      ['레이어', 'de', /Layer/, /Ebene|Schicht/],
      ['단면', 'en', /[Ss]ection/, /Cross/],
      // 578차: 온단면 · 반단면은 한 낱말이다(Vollschnitt · Halbschnitt)
      ['단면', 'de', /Schnitt|(?:Voll|Halb)schnitt/, /Querschnitt/],
      ['단면', 'zh-CN', /剖/, /截面/],
      // 560차: 단면 성질(자른 자리의 넓이 · 모멘트)은 재료 역학의 단면이라 독일어 Querschnitt · 중국어 截面이다(위 셋은 보기를 자르는 단면 — STRENGTH 열쇠는 뺀다)
      ['단면 성질', 'en', /section properties/i, /Cross/],
      ['단면 성질', 'ja', /断面特性/, null],
      ['단면 성질', 'de', /Querschnittswerte/, null],
      ['단면 성질', 'zh-CN', /截面特性/, null],
      ['단면적', 'en', /[Cc]ross-section/, null],
      ['단면적', 'ja', /断面積/, null],
      ['단면적', 'de', /Querschnitt/, null],
      ['단면적', 'zh-CN', /截面积/, null],
      ['단면 2차 모멘트', 'en', /[Ss]econd moments? of area/, null],
      ['단면 2차 모멘트', 'ja', /断面二次モーメント/, null],
      ['단면 2차 모멘트', 'de', /trägheitsmoment/, /Massenträgheit/],
      ['단면 2차 모멘트', 'zh-CN', /惯性矩/, /转动惯量/],
      // 561차: 소성 단면 계수 · 비틀림 상수
      ['소성 단면 계수', 'en', /[Pp]lastic section modulus/, null],
      ['소성 단면 계수', 'ja', /塑性断面係数/, null],
      ['소성 단면 계수', 'de', /[Pp]lastische Widerstandsmoment|Plastisches Widerstandsmoment/, null],
      ['소성 단면 계수', 'zh-CN', /塑性截面模量/, null],
      ['비틀림 상수', 'en', /[Tt]orsion constant/, null],
      ['비틀림 상수', 'ja', /ねじり定数/, null],
      ['비틀림 상수', 'de', /Torsionsträgheitsmoment/, null],
      ['비틀림 상수', 'zh-CN', /扭转常数/, null],
      ['조립', 'ja', /アセンブリ/, /組立|組み立て/],
      ['조립', 'de', /[Bb]augruppe/, /Assembly|Montage/],
      ['ZIP 항목', 'en', /entry/, /\bitem\b/],
      ['ZIP 항목', 'de', /Eintrag/, /Element|ZIP-Datei/],
      ['ZIP 항목', 'ja', /エントリ/, /項目/],
      ['ZIP 항목', 'zh-CN', /条目/, /项目|文件 \(/],
      ['그리기 모드', 'en', /Display mode/, /Drawing/],
      ['뷰 큐브', 'de', /Ansichtswürfel/, /Würfel anzeigen/],
      ['뷰 큐브', 'zh-CN', /视图立方体/, /查看立方体|立方体视图/],
      // 227차: 부품이 주어인 글은 영어도 part(「부품」 든 열쇠 53의 영어 part 48 : component 4 — component는 기능·분류 이름 「Component colors」·「Fastening components」와
      // 나무 ×n 칩 말풍선 「This component has been placed …」뿐이었다). 541차: 기능·분류 이름 둘도 Part colors·Fasteners로(아래 541차 표)
      ['부품이', 'en', /\b[Pp]arts?\b/, /component/i],
      // 228차 (ㄱ): 일본어 「지금 …」(지금 보기·지금 화면·지금 방향·지금 카메라 등 명사 앞)은 現在 하나로 — 「지금」 든 열쇠의 명사 앞 14에서 現在 8(現在の 6·現在： 2) : 今の 6
      // (지금 방향 今の 2 : 現在の 2, 지금 화면 今の 2 : 現在の 2로도 갈림). 이웃 글도 現在(도구 막대 투영 전환·표준 뷰 메뉴 말풍선, 도움말 대화 상자 지금 방향 둘).
      // 「지금 읽지 못했습니다」의 今は(때 부사)는 「今の」가 아니라 걸리지 않는다
      ['지금', 'ja', null, /今の/],
      // 228차 (ㅂ): 삼각화는 영어도 triangulate 하나로(10 : 2 — 곡면 품질을 바꿔 다시 삼각화하는 것도 같은 삼각화 단계를 다시 돈다: 그동안 덮개 단계 글
      // 「Triangulating curved surfaces」, 끝 알림만 「Re-tessellated」였다)
      ['삼각화', 'en', /[Tt]riangul/, /[Tt]essellat/],
    ];
    // 592차: 형재의 단면적도 재료의 단면이다
    const STRENGTH = /^단면적|단면 (?:성질|계수|(?:2차|상승) 모멘트)|단면의 축|^도심\(단면|축은 단면에서|^비틀림 상수/;
    for (const [term, lang, need, ban] of rules)
      for (const code of lang === '*' ? codes : [lang])
        for (const [key, value] of Object.entries(catalogs[code])) {
          // 582차: 「조립한 방향으로」의 조립은 조립품이 아니라 끼운 쪽이다(ja 組み立て方向 · de Montagerichtung). 584차: 「조립 차례」와 그 「조립 단계 {0}개」도 끼우는 일이다(ja 組み立て順 · 手順 / de Montagereihenfolge · Montageschritte). 585차: 그 PDF의 쪽 제목과, 표제란의 「분해도 | 조립도」(ja 分解図 · 組立図)
          if (!key.includes(term) || (term === '단면' && STRENGTH.test(key)) || (term === '조립' && /^조립한 방향으로|조립 차례|^조립 단계가 |^조립 \{0\}단계|\| 조립도$/.test(key))) continue;
          if (need) must(value, need, `${code}: ${key}`);
          if (ban) never(value, ban, `${code}: ${key}`);
        }
    expect(['ja', 'de'].map((c) => catalogs[c]!['조립한 방향으로'])).toEqual(['組み立て方向', 'In Montagerichtung']);
    // 열쇠와 상관없이 나오면 안 되는 말: 구(球)를 구역으로, 칸을 커널·거르다를 여과로, 초(second)를 둘째(第二)로, 보이지 않는 글자
    for (const code of codes)
      for (const [key, value] of Object.entries(catalogs[code]))
        never(value, /District|Bezirk|正義駅|カーネル|ろ過|第二$|[​-‍﻿]/, `${code}: ${key}`);
    expect(codes.map((code) => translate('구', code))).toEqual(['Sphere', '球', '球体', 'Kugel']);
    expect(codes.map((code) => translate('허용', code))).toEqual(['Allow', '許可', '允许', 'Zulassen']);
    // 228차: 일본어 풀이 괄호는 전각(아래 괄호 시험 — 그 언어 다수 꼴, 중국어와 같은 꼴)
    expect(codes.map((code) => translate('(원점)', code))).toEqual(['(origin)', '（原点）', '（原点）', '(Ursprung)']);
    // 228차 (ㄴ): 예제(번들 예제 STEP 문서 열기) 기능 글은 영어도 보이는 버튼 글 「Open sample」의 sample 하나로 — 머리 줄 버튼의 말풍선만
    // 「Open example assembly model」이라 버튼 이름과 낱말이 달랐다(WCAG 2.5.3 이름 안의 글·3.2.4). 「OpenCAD 예제 조립(·모형)」은 sample.ts가 STEP 글에 적는
    // 예제 문서 자체의 제품 이름·설명(자료)이라 이 규칙 밖(「예제」로 시작하지 않음)
    const sampleKeys = Object.keys(catalogs.en).filter((key) => key.startsWith('예제'));
    expect(sampleKeys.length).toBeGreaterThanOrEqual(3);
    for (const key of sampleKeys) {
      expect(catalogs.en[key], key).toMatch(/\bsample\b/);
      expect(catalogs.en[key], key).not.toMatch(/example/i);
    }
    expect(codes.map((code) => translate('X축에 수직인 평면', code))).toEqual(['Plane perpendicular to the X axis', 'X軸に垂直な平面', '垂直于 X 轴的平面', 'Ebene senkrecht zur X-Achse']);
  });
  it('keeps the CAD sense of section-flip, drag and bar words on the measure, section and explode screens (127th review)', () => {
    // 127차: 측정·단면·분해 화면 글을 네 언어로 대조해 고친 것 — 뒤집기(잘라 내는 쪽을 반대로)를 거울 대칭(spiegeln — CAD 대칭 명령)으로,
    // 끌기(drag)를 Zug(인장·기차)로, 단면 막대 안내를 없는 「位置·翻转」 버튼을 끄라는 말로 옮긴 것이 다시 들어오지 않게(고친 글은 같은 사전의 말)
    const rules: [string, string, RegExp, RegExp][] = [
      ['뒤집', 'de', /[Uu]mdreh|umgekehrt/, /[Ss]piegel/],
      ['끌기', 'de', /[Zz]iehen/, /\bZug\b/],
      ['막대', 'zh-CN', /栏/, /按钮|“位置·翻转”/],
    ];
    for (const [term, code, need, ban] of rules)
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (!key.includes(term)) continue;
        must(value, need, `${code}: ${key}`);
        never(value, ban, `${code}: ${key}`);
      }
    expect(translate('잘라 내는 쪽 뒤집기', 'de')).toBe('Schnittseite umdrehen');
    for (const tail of ['(음수는 반대쪽)', '(가로; 세로 두 수도 됩니다)', '(ΔX; ΔY; ΔZ 세 수도 됩니다)'])
      expect(translate(`옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다${tail}`, 'de')).toContain('um dieses Ziehen auf diese Strecke zu setzen');
    expect(translate('단면 보기: 축(X·Y·Z)에 수직인 평면으로 잘라 봅니다 — 위치 끌기·뒤집기는 3D 보기 위 막대에서', 'zh-CN'))
      .toBe('剖面视图：沿垂直于轴线 (X·Y·Z) 的平面剖切 — 拖动位置、翻转请在 3D 视图顶部的栏中操作');
  });
  it('keeps the CAD sense of location dimensions, sizes and layer words on the panel, PMI and info screens (129th review)', () => {
    // 129차: 패널(모델 트리·속성·물리 속성·간섭 검사·레이어)·PMI·정보 화면 글을 네 언어로 대조해 고친 것 — 위치 치수(location — 같은 사전의 경로·방향 위치 치수)를
    // 기하 공차 위치도(Position ⌖)와 같은 말로, 레이어 탭을 없는 레이어 패널로, 파일·그림 크기를 치수(尺寸 — 같은 사전은 文件大小·解压后大小)로,
    // 레이어 이름 뒤의 层(「显示 0 层」 — 층 수로 읽힘)으로 옮긴 것이 다시 들어오지 않게(고친 글은 같은 사전의 말)
    // 212차: 이름 없는 의미 PMI 이름표 통째 열쇠(「PMI 각도 위치」 — 앞머리 뒤 소문자, 210차 「PMI curve annotation」 꼴)도 같은 낱말이라 첫 글자 대소문자는 둘 다
    const rules: [string, string, RegExp, RegExp][] = [
      ['위치 치수', 'en', /[Ll]ocation dimension/, /Position/],
      ['각도 위치', 'en', /[Aa]ngular location/, /[Pp]osition/],
      ['레이어 탭', 'ja', /レイヤータブ/, /レイヤーパネル/],
    ];
    for (const [term, code, need, ban] of rules)
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (!key.includes(term)) continue;
        must(value, need, `${code}: ${key}`);
        never(value, ban, `${code}: ${key}`);
      }
    expect(translate('레이어가 꺼져 있어 보이지 않는 형상이 있습니다 — 레이어 탭에서 켜십시오.', 'ja')).toBe('レイヤーがオフになっているため表示されない形状があります。レイヤータブでオンにしてください。');
    expect(translate('크기', 'zh-CN')).toBe('大小');
    expect(translate('\u{2068}0\u{2069} 레이어 보이기', 'zh-CN')).toBe('显示图层 \u{2068}0\u{2069}');
    // 빠진 번역: 화면 글 이름(「(레이어 없음)」·「(이름 없음)」)이 틀 자리 값으로 잡혀 네 언어 모두 한국어로 남던 레이어 상자 이름·고른 것 이름표·나무 눈 단추 이름
    for (const {code} of languages.filter(item => item.code !== 'ko'))
      for (const text of ['(레이어 없음) 레이어 보이기', '레이어 (레이어 없음)', '(이름 없음) 숨기기', '(이름 없음) 보이기'])
        expect(translate(text, code), `${code}: ${text}`).not.toMatch(/[가-힣]/);
    expect(translate('(이름 없음) 숨기기', 'en')).toBe('Hide (no name)');
    expect(translate('레이어 (레이어 없음)', 'de')).toBe('Layer (keine Layer)');
  });
  it('names PMI types in the singular and in the same case as the other type names of the same table (208th)', () => {
    // 208차: PMI 종류 이름(pmiview.ts PMI_TYPE — 226차에 panel.ts에서 옮김, 이름 없는 PMI의 표현 PMI 표 줄 이름·평면 칸·말풍선·상태 막대·아래 띠)과 표 머리 칸 「주석」은 한 줄에 하나라
    // 독일어도 단수(같은 표 Kurvenanmerkung·Textanmerkung·머리 칸 Ebene · Typ 꼴 — Anmerkungen·Zeichnungsbeschriftungen이던 것),
    // 영어는 같은 표의 다른 종류 이름(Curve annotation·Text annotation …) 꼴로 뒤 낱말 소문자(Triangle Annotation·Drafting Annotation이던 것)
    const src = readFileSync(join(process.cwd(), 'src/app/pmiview.ts'), 'utf8');
    const names = [...(/const PMI_TYPE: Record<string, string> = \{([\s\S]*?)\n\};/.exec(src)?.[1] ?? '').matchAll(/: '([^']+)',/g)].map((m) => m[1]!);
    expect(names).toHaveLength(9);
    expect(readFileSync(join(process.cwd(), 'src/app/pmiview.ts'), 'utf8')).toContain("['주석', '평면·종류']");
    for (const ko of names) {
      expect(translate(ko, 'en'), ko).toMatch(/^[A-Z][a-z]*(?: [a-z]+)*$/);
      expect(translate(ko, 'de'), ko).not.toMatch(/(?:anmerkung|beschriftung|annotation)en\b/i);
    }
    expect(['주석', '제도 주석', '삼각형 주석'].map((ko) => translate(ko, 'de'))).toEqual(['Anmerkung', 'Zeichnungsanmerkung', 'Dreieck-Anmerkung']);
    expect(['주석', '제도 주석', '삼각형 주석'].map((ko) => translate(ko, 'en'))).toEqual(['Annotation', 'Drafting annotation', 'Triangle annotation']);
  });
  it('keeps the CAD sense of fit-all, display-mode and assembly words on the toolbar, menu, help and start screens (131st review)', () => {
    // 131차: 도구 막대·메뉴·문맥 메뉴·대화 상자·내보내기·그림 저장·도움말·시작 화면·보기 설정 글을 네 언어로 대조해 고친 것 — 전체 보기(F — 모두 맞춰 보기)를
    // 같은 문맥 메뉴에 함께 나오는 모두 보이기(숨긴 것 다시 보이기)와 같은 말(全部显示)·한 글자 다른 말(Alles/Alle anzeigen)로, 그리기 모드(표시 방식)를
    // 그림 그리기(绘图·描画)로, 조립(装配)을 조립하는 일(组装)로 옮긴 것이 다시 들어오지 않게(고친 글은 같은 사전의 말 — 맞춰 보기 缩放到所选·Einpassen,
    // 그리기 모드 显示模式·表示モード, 조립 모델 트리 装配模型树 — 541차 전에는 装配产品树)
    const rules: [string, string, RegExp, RegExp][] = [
      ['전체 보기', 'zh-CN', /缩放到全部/, /全部显示/],
      ['전체 보기', 'de', /Alles einpassen/, /Alles anzeigen/],
      ['그리기 모드', 'zh-CN', /显示模式/, /绘图/],
      ['그리기 모드', 'ja', /表示モード/, /描画/],
      ['조립 모델 트리', 'zh-CN', /装配模型树/, /组装/],
    ];
    for (const [term, code, need, ban] of rules)
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (!key.includes(term)) continue;
        must(value, need, `${code}: ${key}`);
        never(value, ban, `${code}: ${key}`);
      }
    // 빈 고르기의 문맥 메뉴에 함께 나오는 두 항목(전체 보기 F · 모두 보이기)은 네 언어 모두 다른 말
    for (const {code} of languages.filter(item => item.code !== 'ko'))
      expect(translate('전체 보기', code), code).not.toBe(translate('모두 보이기', code));
    // 321차(WCAG 3.2.4): 일본어 말풍선도 단추·메뉴 「全体を表示」와 같은 말(전에는 「全体表示 (F)」 — consistent321)
    expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate('전체 보기 (F)', code))).toEqual(['View all (F)', '全体を表示 (F)', '缩放到全部 (F)', 'Alles einpassen (F)']);
    expect(translate('그리기 모드: 음영 · 음영+모서리 · 와이어프레임 · X-ray · 숨은선 제거 · 단색, 외곽선·부품 색 구분·분해 보기', 'de')).toMatch(/^Darstellungsmodus: Schattiert · /);
  });
  // 541차: 같은 원문 낱말이 자리마다 다르게, 또는 다른 뜻의 말로 옮겨진 곳을 사전 1,395열쇠 × 네 언어에서 낱말별로 세어 맞춘 표 — [원문에 든 낱말, 있어야 할 말(없으면 null), 없어야 할 말].
  // 다른 뜻이던 것: 중국어 격자 网格(메시와 같은 말)·주석 标注(치수 기입)·숨은선 제거 消隐线, 네 언어 모델 트리(제품 나무 — 같은 패널에 「제품」 탭이 따로 있음),
  // 영어 맞춰 보기 Zoom to fit(모두 맞춰 보기로 읽힘 — 고른 것에 맞추는 명령)·해석 전체 Full analysis(시간 합계 줄), 일본어 레이어의 형상 図形.
  // 나머지는 같은 사전 안에서 갈린 것이라 다수 꼴로. 중국어 모델 트리 模型树·주석 注释·스냅 捕捉는 PTC Creo 중국어 도움말의 말이기도 하다(README 541차)
  const TERMS_541: Record<string, [RegExp, RegExp | null, RegExp][]> = {
    en: [
      [/모델 트리/, /(?:[Mm]odel|assembly) [Tt]ree/, /[Pp]roduct [Tt]ree/],
      [/부품/, null, /\b[Cc]omponents?\b/],
      [/^맞춰 보기$/, /^Zoom to selection$/, /fit/],
      [/^해석 전체$/, /^Total analysis$/, /Full/],
      [/레이어 없음/, /\(no layer\)/, /no layers/],
      [/압축을 (?:푼|풀)/, null, /[Uu]ncompressed|decompressed/],
      [/하위 조립/, /[Ss]ubassembl/, /[Ss]ub-assembl/],
      [/주석/, null, /\bnotes?\b/],
      [/무게중심/, /[Cc]enter of mass/, /[Cc]entre/],
      [/받침판/, /[Bb]ase plate/, /[Ss]upport plate/],
    ],
    ja: [
      [/모델 트리/, /(?:モデル|アセンブリ)ツリー/, /製品ツリー/],
      [/주석/, /注釈/, /注記/],
      [/레이어/, null, /図形/],
      [/부품/, null, /パーツ/],
      [/모서리/, null, /稜線/],
      [/원근/, /透視/, /遠近/],
      [/삼각화/, /三角形分割/, /再分割/],
      [/스냅/, null, /吸着/],
      [/측정/, /測定/, /計測/],
      // 561차: 저장 알림의 「3차 스플라인」은 B-스플라인 곡면이 아니라 DXF 도형이라 「3 次スプライン」
      // 562차: 투영도 알림의 「식을 읽지 못했거나 스플라인으로 맞추지 못해」도 같은 DXF 도형
      // 630차: 기어로 보지 않은 것에 든 스플라인은 축의 이(スプライン軸)
      [/(?<!3차 |못했거나 |않은 것\()스플라인/, /B スプライン/, /B-スプライン|Bスプライン/],
      [/원뿔/, /円錐/, /円すい/],
      [/속성/, /プロパティ/, /属性/],
      [/브라우저/, null, /ブラウザー/],
      [/압축을 푼|압축 풀기|푼 크기/, /解凍/, /展開/],
      [/받침판/, /ベースプレート/, /支持板/],
      [/개체/, null, /オブジェクト/],
      // 542차: 選択する · 選択解除 · 選択単位와 같은 낱말로(PTC Creo 일본어 도움말 「選択について」 — 選択したアイテム)
      [/고른/, null, /選んだ/],
    ],
    'zh-CN': [
      [/모델 트리/, /模型树/, /产品树|所有模型树/],
      // 572차: 격자로 늘어선 구멍은 孔阵列(바닥 · 스냅의 격자는 栅格 그대로)
      [/(?<!구멍 |줄·)격자(?! \{)/, /栅格/, /网格/],
      [/주석/, /注释/, /标注|绘图注释/],
      [/숨은선 제거/, /消除隐藏线/, /消隐/],
      [/삼각화/, /三角剖分/, /三角化/],
      [/스냅/, /捕捉/, /吸附/],
      [/자른 면|단면 보기: 축/, /剖切/, /切割/],
      [/레이어/, null, /无层|该层/],
      [/무게중심/, /质心/, /重心/],
      [/오프셋/, /偏移/, /偏置/],
      [/공유/, /分享/, /共享/],
      // 562차: 투영도의 「세 그림을」·「…에서 본 그림을」은 도면의 视图라 뺀다
      [/(?:PNG|화면) 그림|(?<!세 |본 )그림(?:을| 저장)/, /图片/, /图像/],
      [/압축을 (?:푼|풀)/, null, /提取/],
      [/누르십시오/, null, /轻点/],
      [/시작 화면/, /起始界面/, /开始画面/],
      [/체결 부품/, /紧固件/, /部件/],
      [/받침판/, /底板/, /支撑板/],
      // 542차: 바디 主体 · 솔리드 实体主体 — 엔티티(STEP 개체)도 实体라 정보 탭 통계 표에 같은 이름 두 줄이 섰다(PTC Creo 중국어 도움말 「关于零件中的主体」)
      [/바디/, /主体/, /(?:选择|此|所选|按|显示|隐藏) ?实体/],
      [/^솔리드$/, /^实体主体$/, /^实体$/],
    ],
    de: [
      [/모델 트리/, /Modellbaum/, /Produktbaum/],
      [/주석/, null, /[Aa]nnotation(?!sebene)|beschriftung/],
      [/부품/, null, /Bauteil/],
      [/"정보" 탭|「(?:제품|속성|PMI|레이어)」 탭|레이어 탭|PMI 탭/, /Registerkarte/, /Reiter|-Tab\b/],
      [/압축을 (?:푼|풀)/, null, /extrahiert/],
      [/^삼각화/, /Triangulierung|[Nn]icht triangulierte/, /Triangulation/],
      [/^그리기 모드:|^와이어프레임$/, /Drahtgittermodell/, /Drahtgitter(?!modell)/],
      [/구멍 지름/, /Bohrungsdurchmesser/, /Lochdurchmesser/],
      [/닫힌 입체/, /Volumenkörper/, /geschlossenen? Körper/i],
      [/받침판/, /Grundplatte/, /Stützplatte/],
      // 542차: 치수(잰 값)는 Maß(DIN EN ISO 14405-1 「Lineare Größenmaße」) — Bemaßung(치수 넣기)은 PMI 표 종류 칸에서 끝이 잘렸다
      [/^(?:PMI )?(?:(?:경로|방향) )?(?:크기|위치) 치수$/, /maß$/, /bemaßung/],
    ],
  };
  it.each(['en', 'ja', 'zh-CN', 'de'])('541차: %s 사전은 같은 원문 낱말을 한 말로 옮긴다(낱말 → 옮긴 말 표)', (code) => {
    const miss: string[] = [];
    for (const [term, need, ban] of TERMS_541[code]) {
      const keys = Object.keys(catalogs[code]).filter((key) => term.test(key));
      expect(keys.length, `${code}: ${term}`).toBeGreaterThan(0);
      for (const key of keys) {
        const value = catalogs[code][key];
        if ((need && !need.test(value)) || ban.test(value)) miss.push(`${key} → ${value}`);
      }
    }
    expect(miss).toEqual([]);
  });
  it('keeps parameters, code names, numbers and brackets where the Korean source has them', () => {
    // 코드·STEP 낱말(ANNOTATION_TEXT·INVISIBILITY·createImageBitmap 등)은 옮기지 않는다(createImageBitmap을 "创建图像位图"으로, INVISIBILITY를 UNSICHTBAR로 옮긴 것)
    const identifier = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b|\b[A-Z]{6,}\b|\b[a-z]+[A-Z][A-Za-z0-9]+\b|\b[A-Z][a-z]+(?:[A-Z][a-z]+)+\b/g;
    const depth = (text: string) => [...text].reduce((n, ch) => n + Number('(（'.includes(ch)) - Number(')）'.includes(ch)), 0);
    // 227차: 원문이 마침표 없이 「다」로 끝나면(말풍선·알림 글) 값 끝에도 . 。 없이 — 같은 꼴 en·ja·de 45 : 3, zh-CN 47 : 1(나무 ×n 칩 말풍선이 마침표를 달았던 것).
    // 228차: 뷰 큐브 말풍선(코어 cube.title)은 말풍선이라 규칙대로 마침표를 뺐다. 아래 하나만 둔다 — 코어가 던지는 오류 글을 앱 load가 열기 오류 알림의
    // 둘째 문장으로 붙이고(「{이름}: 파일을 열지 못했습니다.」 뒤 — app.ts parts·friendlyError), 같은 알림 묶음의 글(파일을 열지 못했습니다.·메모리가 모자라 …
    // 해 보십시오.·파일 구조가 너무 깊어 읽지 못했습니다.·알 수 없는 오류로 파일을 열지 못했습니다.)이 모두 마침표로 끝나는 여러 문장 알림이라 네 언어 값도 마침표
    const tailDotKnown = new Set(['이 브라우저는 WebGL2를 지원하지 않아 3D 보기를 열 수 없습니다']);
    // 228차 (ㄹ): 일본어·중국어 괄호 — 말풍선 키 글(끝의 「 (키)」 — 227차 꼴 반각 + 빈칸: F·F7·I·Ctrl·⌘+…·Esc = …·표준 뷰 1~7)은 키 글 꼴 그대로,
    // 키 글이 아닌 풀이 괄호(안에 한자·가나)는 그 언어 다수 꼴 전각(풀이 괄호 마디 ja 전각 115 : 반각 39, zh-CN 130 : 25 — 3D 보기 알림 묶음 셋·해석기 경고·말풍선이
    // 반각이었다), 전각 괄호 앞에는 빈칸 없음(ja·zh-CN 0). 라틴 글만 든 괄호(단위 mm·g/cm³, 파일 형식, 수 자리)는 종류마다 다수 꼴이 달라 보지 않는다(228차 README)
    const keyTip = (key: string) => key.startsWith('표준 뷰 (') || / \((?:F7?|I|Ctrl·⌘\+[^()]+|Esc = [^()]+)\)$/.test(key);
    const cjkHalf = /\([^()]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー][^()]*\)/u;
    for (const code of ['ja', 'zh-CN'])
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (keyTip(key)) must(value, / \([^()（）]+\)$/, `${code}: ${key}`);
        never(keyTip(key) ? value.replace(/ \([^()（）]+\)$/, '') : value, cjkHalf, `${code}: ${key}`);
        never(value, / （/, `${code}: ${key}`);
      }
    // 거르개가 말풍선 키 글 열쇠를 잡는지(228차 9 — 227차 여섯·표준 뷰 둘·측정 버튼)
    expect(Object.keys(catalogs.ja).filter(keyTip).length).toBeGreaterThanOrEqual(9);
    // 228차 (ㄷ): 독일어 띄어 쓴 줄표(Gedankenstrich)는 반각 줄표 「 – 」 하나로(원문 「 — 」 든 열쇠 80에서 「 — 」 34 : 「 – 」 36으로 갈렸다 — 독일어 조판 꼴)
    for (const [key, value] of Object.entries(catalogs.de)) never(value, / — /, `de: ${key}`);
    for (const code of ['en', 'ja', 'zh-CN', 'de'])
      for (const [key, value] of Object.entries(catalogs[code])) {
        never(value, /[가-힣]/, `${code}: ${key}`);
        for (const name of key.match(identifier) ?? []) contains(value, name, `${code}: ${key}`);
        // 문장 끝에 덧붙는 {0}(" 빈 ZIP입니다." 같은 설명)은 옮긴 글에서도 끝에 둔다("ZIP.{0} 中没有…"처럼 가운데로 간 것)
        const tail = key.match(/[.。](\{\d+\})$/);
        if (tail) must(value, new RegExp(`\\${tail[1].slice(0, -1)}\\}$`), `${code}: ${key}`);
        // 괄호 짝(독일어 "Doppelklicken) Grundlagen)"·중국어 "双击“基本”）"처럼 깨진 글)
        if (depth(key) === 0) same(depth(value), 0, `${code}: ${key}`);
        if (/다$/.test(key) && !tailDotKnown.has(key)) never(value, /[.。]$/, `${code}: ${key}`);
        // 원문의 수(60MB·4096·20배 등)는 그대로(검색 제목의 "3D"만 뺀다)
        if (key !== 'OpenCAD 무료 STEP 뷰어 | STP·STEP 3D 모델 열기')
          // 「단면 2차 모멘트」의 2는 이름의 일부(560차 — second moment of area · 断面二次モーメント · 惯性矩). 「1차 모멘트」(first moment · 静矩)와 「3차 스플라인」(cubic spline)도(561차). 「제3각법」·「제1각법」(third-angle · 第三角法)도(562차)
          for (const n of key.replace(/\{\d+\}|[12]차(?= 모멘트)|3차(?= 스플라인)|[13](?=각법)/g, '').match(/\d+/g) ?? []) contains(value.replace(/\{\d+\}/g, '').replace('三维', '3D'), n, `${code}: ${key}`);
      }
  });
  it('keeps one colon, comma and key-text bracket form per UI bundle in Chinese and Japanese (235th)', () => {
    // 235차: 사전 문장부호를 묶음(값이 쓰이는 화면 칸 — 상태 막대·말풍선·알림·측정 띠·시작 화면·화면 읽기 알림 등)마다 세어, 묶음 다수가 3분의 2 이상이고
    // 사전 전체 다수와 같은 꼴일 때만 그 꼴로 맞췄다(NC 220차·SKP 231·232차와 같은 기준 — README 개발 절 235차 문단).
    const noUrl = (v: string) => v.replace(/https:\/\//g, '');
    // (ㄱ) 중국어 쌍점은 모든 묶음에서 「：」(사전 64 : 반각 3 — 반각이던 셋이 든 알림 묶음도 13 : 3): 열기 오류 알림 「{0}: 读取文件失败。」·잠글 방향 없음 알림 둘 「…方向:…」
    const zhColon = Object.entries(catalogs['zh-CN']).filter(([, v]) => noUrl(v).includes(':')).map(([k]) => k);
    // (ㄴ) 중국어 쉼표는 「，」(사전 100 : 반각 3 — 잠글 방향 없음 알림·물리 속성 계산 중 말풍선·곡면 적분 멈춤 안내의 한자 사이 반각 쉼표)
    const zhComma = Object.entries(catalogs['zh-CN']).filter(([, v]) => /\p{Script=Han},|,\s*\p{Script=Han}/u.test(v)).map(([k]) => k);
    // (ㄷ) 일본어 쌍점은 반각 「: 」(사전 56 : 「：」 14). 묶음마다 측정 띠 안내 16 : 0, 상태 막대 4 : 1(고른 PMI — 같은 칸의 이름 없는 PMI는 코드 조각 「: 」), 말풍선 17 : 5
    // (도구 막대 3 : 3 · 분해 막대 11 : 2 · 그 밖 3 : 0), 시작 화면 2 : 0, 화면 읽기 알림 3 : 0, 코어 개발 화면 글 3 : 1 → 「: 」로 맞췄다. 아래 일곱만 「：」로 둔다 —
    // 알림 묶음(떠 있는 알림 6 : 0 · 열기 오류 알림 5 : 2 · 해석기 경고와 코어 셰이더 오류 0 : 4 — 칸 전체 11 : 6, 3분의 2 아래)의 여섯과
    // 정적 소개(index.html 링크 글 하나 — 묶음 꼴 「：」 1 : 0이 사전 다수와 반대)
    const jaFullColonKnown = [
      '3D 셰이더 연결 실패: {0}',
      '3D 셰이더 컴파일 실패: {0}',
      'ZIP 안 STEP 파일 {0}개 가운데 가장 큰 {1}을(를) 열었습니다. 나머지: {2}',
      '앞 판과 견주기:',
      '{0}: STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.',
      '{0}: 파일을 열지 못했습니다.',
      '문법 오류로 건너뛴 문장 {0}개',
      '무료 온라인 뷰어로 STEP·STP 파일 열고 치수 재기',
    ];
    const jaFull = Object.entries(catalogs.ja).filter(([, v]) => v.includes('：')).map(([k]) => k);
    // 반각 쌍점 뒤에는 빈칸(값 끝 「チェックできませんでした:」 — 뒤에 오류 글 조각이 붙음 — 만 끝)
    const jaHalf = Object.entries(catalogs.ja).filter(([, v]) => /:(?! |$)/.test(noUrl(v))).map(([k]) => k);
    // 전각 쌍점·쉼표 앞뒤에는 빈칸 없음(ja·zh-CN 0)
    const spaced = ['ja', 'zh-CN'].flatMap((code) => Object.entries(catalogs[code]).filter(([, v]) => /\s[：，]|[：，]\s/.test(v)).map(([k]) => `${code}: ${k}`));
    // (ㄹ) 키 글 괄호(안이 키 이름뿐 — Ctrl·⌘·Shift·Esc = …·F7·한 글자. 축 글자 X·Y·Z만인 「（X・Y・Z）」는 키가 아님)는 네 언어 모두 227·228차 꼴 「 (…)」(반각 + 빈칸).
    // 앱 설정 메뉴 항목 「3D 보기 밖에서도 한 글자 단축키(H·I·F·1~7)」의 일본어·중국어 전각 하나는 둔다 — 메뉴 묶음의 키 글 괄호가 이것 하나(전각 1 : 0)라 묶음 꼴이
    // 사전 키 글 다수(9 : 1)와 반대이고, 원문도 빈칸 없는 풀이 괄호 꼴(말풍선 끝 키 글 「 (F)」과 다름)·안이 라틴 글만(228차가 둔 괄호 종류)
    const keyName = /^(?:Ctrl|Strg|⌘|Shift|Umschalt|Alt|⌥|Esc|Tab|Enter|Delete|Entf|F\d{0,2}|[A-Z]|\d+(?:~\d+)?)$/;
    const keyText = (inner: string) => {
      if (/^Esc = [^()（）]+$/.test(inner)) return true;
      const parts = inner.split(/\s*[+/·・]\s*|\s+(?:或|or|oder)\s+/);
      return parts.every((t) => keyName.test(t)) && parts.some((t) => !/^[XYZ]$/.test(t));
    };
    const menuKeyList = '3D 보기 밖에서도 한 글자 단축키(H·I·F·1~7)';
    const keyBad: string[] = [];
    let keyFound = 0;
    for (const code of ['en', 'ja', 'zh-CN', 'de'])
      for (const [key, value] of Object.entries(catalogs[code]))
        for (const m of value.matchAll(/(^|.)([(（])([^()（）]+)[)）]/gu)) {
          if (!keyText(m[3]!) || (key === menuKeyList && (code === 'ja' || code === 'zh-CN'))) continue;
          keyFound++;
          if (m[1] !== ' ' || m[2] !== '(') keyBad.push(`${code}: ${key}`);
        }
    expect.soft(zhColon, 'zh-CN 반각 쌍점').toEqual([]);
    expect.soft(zhComma, 'zh-CN 한자 옆 반각 쉼표').toEqual([]);
    expect.soft(jaFull.sort(), 'ja 「：」 — 알림·정적 소개 묶음만').toEqual([...jaFullColonKnown].sort());
    expect.soft(jaHalf, 'ja 반각 쌍점 뒤 빈칸').toEqual([]);
    expect.soft(spaced, '전각 쌍점·쉼표 앞뒤 빈칸').toEqual([]);
    expect.soft(keyBad, '키 글 괄호 「 (…)」').toEqual([]);
    // 거르개가 키 글 괄호를 잡는지(en·de 8 — 메뉴 키 목록 포함, ja·zh-CN 7)
    expect(keyFound).toBeGreaterThanOrEqual(30);
  });
  it('leaves no Korean in messages the app builds from Korean pieces, and uses singular forms for one', () => {
    const hangul = /[가-힣]/;
    // 상태 막대 "읽기 1.25초", 말풍선 "해석 … · 워커 전체 …"(초·분이 틀 자리에 잡혀 한국어로 남던 것), ZIP 설명 꼬리, 내보내기 알림, 정보 탭
    const built = ['읽기 1.25초', '읽기 2분 5초', '읽기 850 ms', '해석 1.25초 · 삼각화 850 ms · 워커 전체 2.5초 · 화면까지 3분 9초', '워커 전체 1분 · 화면까지 1분 2초',
      'ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 빈 ZIP입니다.', 'ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: a.txt, b.pdf',
      'ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: a, b, c, d, e, f, g, h, i', 'ZIP 압축 방식 99(AES 암호)은(는) 지원하지 않습니다(저장·deflate만). 압축을 푼 .stp 파일을 여십시오.',
      'STL로 내보냈습니다: 메시 3개 · 삼각형 1,234개 · 단위 모름.', '정보 (경고 3)', '정보', '1분 5초', '2.5초'];
    for (const code of ['en', 'ja', 'zh-CN', 'de'])
      for (const text of built) expect(translate(text, code), `${code}: ${text}`).not.toMatch(hangul);
    expect(translate('해석 1.25초 · 삼각화 850 ms · 워커 전체 2.5초 · 화면까지 3분 9초', 'en')).toBe('Parse 1.25 s · Triangulation 850 ms · Worker total 2.5 s · To screen 3 min 9 s');
    expect(translate('읽기 2분 5초', 'de')).toBe('Gelesen 2 min 5 s');
    expect(translate('정보', 'en')).toBe('Info');
    // 522차: 이름을 모두 담고(「외 N개」 틀을 걷음) 오류 칸은 1,000자에서 자르고 「…」 — 잘린 줄도 같은 틀(목록이 끝 자리)
    expect(translate('ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: a, b, c…', 'zh-CN')).toBe('ZIP 中没有 STEP 文件（.stp·.step·.p21）。包含的文件：a, b, c…');
    // 1개일 때 영어·독일어 단수(1 warnings·1 minutes처럼 복수로 남던 것)
    const one: [string, string, string][] = [['경고 1개', '1 warning', '1 Warnung'], ['메시 1개', '1 mesh', '1 Netz'], ['레이어 1개', '1 layer', '1 Layer'],
      ['간섭 1쌍을 찾았습니다.', 'Found 1 interfering pair.', '1 kollidierendes Paar gefunden.'], ['1줄 더 보기', '1 more line', '1 weitere Zeile'],
      ['저장된 보기 1개', '1 saved view', '1 gespeicherte Ansicht'], ['1분 1초', '1 min 1 s', '1 min 1 s']];
    for (const [ko, en, de] of one) expect([translate(ko, 'en'), translate(ko, 'de')], ko).toEqual([en, de]);
    expect(translate('경고 2개', 'en')).toBe('2 warnings');
    expect(translate('OBJ로 내보냈습니다: 메시 1개 · 삼각형 12개 · 단위 mm.', 'en')).toBe('Exported as OBJ: meshes 1 · triangles 12 · unit mm.');
  });
  it('translates the core Error text that fills the image-save failure notice (115th, 230th)', () => {
    // 그림 저장 실패 알림(app.ts imageSaveFailed): 코어 Error 글은 틀 「그림을 저장하지 못했습니다: {0}」의 자리 값이다. 115차는 앱이 끼우기 전에 화면 언어로 옮겼고,
    // 230차부터는 원문 그대로 끼워 오류 알림의 앱 글 칸(212차 data-i18n-ui — 번역층이 uiParameters로 틀 값도 옮김)이 옮긴다(미리 옮긴 까닭은 언어를 바꾸면 앞 언어로 남았다).
    // 글은 설치한 코어 viewer.ts의 throw에서 읽는다(코어가 새 글을 던지면 사전에 없다고 알린다)
    const core = readFileSync(join(process.cwd(), 'node_modules/opencad-viewer3d/src/viewer.ts'), 'utf8');
    const constant = (name: string) => core.match(new RegExp(`const ${name} = '([^']*)'`))?.[1] ?? name;
    const thrown = [...new Set([...core.matchAll(/new Error\((?:'([^']*)'|`([^`]*)`|([A-Z][A-Z0-9_]*))\)/g)]
      .map((m) => m[1] ?? m[2]?.replace(/\$\{[^}]*\}/g, '512') ?? constant(m[3]!)))];
    expect(thrown).toContain('3D 보기 문맥이 없어 그림을 만들 수 없습니다');
    expect(thrown).toContain('그림을 만들지 못했습니다(512×512)');
    const notice = (reason: string, code: string) => translate(`그림을 저장하지 못했습니다: ${reason}`, code, true);
    for (const {code} of languages.filter(item => item.code !== 'ko'))
      for (const reason of thrown) {
        expect(translate(reason, code), `${code}: ${reason}`).not.toMatch(/[가-힣]/);
        expect(notice(reason, code), `${code}: ${reason}`).not.toMatch(/[가-힣]/);
      }
    expect(notice('3D 보기 문맥이 없어 그림을 만들 수 없습니다', 'en')).toBe('Failed to save the image: Cannot create the image because the 3D view has no graphics context');
    expect(notice('그림을 만들지 못했습니다(1024×768)', 'de')).toBe('Bild konnte nicht gespeichert werden: Bild konnte nicht erstellt werden (1024×768)');
  });
  it('translates each line of a multi-line message, even when a trailing {0} would swallow the next line', () => {
    // 줄바꿈으로 이은 글: "…: {0}"의 {0}이 다음 줄까지 잡아 둘째 줄이 한국어로 남던 것(공용 번역기 맞춤)
    const tip = '그림을 저장하지 못했습니다: part.png\n최근 문서에서 지우기: part.step';
    for (const {code} of languages.filter(item => item.code !== 'ko')) expect(translate(tip, code), code).not.toMatch(/[가-힣]/);
    expect(translate(tip, 'en')).toBe(`${translate('그림을 저장하지 못했습니다: part.png', 'en')}\n${translate('최근 문서에서 지우기: part.step', 'en')}`);
  });
  it('translates every piece of a " · "-joined sentence, even when a short pattern would swallow the rest', () => {
    const hangul = /[가-힣]/;
    // "제품 번호 {0}"·"중심 {0}"·"시작 {0}"·"축 {0}"이 문장 끝까지 잡아 나머지가 한국어로 남던 줄(제품 나무 말풍선·고른 면 설명)
    const lines = ['제품 번호 P-100 · 형상 3개 · 선 형상 2개 · 두 번 누르면 이 부품으로 맞춰 봅니다', '중심 1, 2, 3 · 법선 0, 0, 1', '시작 0, 0, 0 · 끝 10, 0, 0',
      '반지름 5 mm · 축 0, 0, 1', '축 0, 0, 1 · 반지름 5 mm · 길이 30 mm'];
    for (const {code} of languages.filter(item => item.code !== 'ko'))
      for (const line of lines) expect(translate(line, code), `${code}: ${line}`).not.toMatch(hangul);
    expect(translate('중심 1, 2, 3 · 법선 0, 0, 1', 'en')).toBe('Center 1, 2, 3 · Normal 0, 0, 1');
    expect(translate('시작 0, 0, 0 · 끝 10, 0, 0', 'de')).toBe('Anfang 0, 0, 0 · Ende 10, 0, 0');
    expect(translate('제품 번호 P-100 · 형상 3개 · 두 번 누르면 이 부품으로 맞춰 봅니다', 'en')).toMatch(/^Product Number P-100 · /);
    // 잡은 값(파일의 이름)은 그대로: 이름에 " · "가 들어도 바꾸지 않는다
    expect(translate('부품 가나 · 다라', 'en')).toBe('Part 가나 · 다라');
    expect(translate('부품 가나 · 축 0, 0, 1', 'en')).toBe('Part 가나 · Axis 0, 0, 1');
    expect(translate('부품 Bracket · Rev 2', 'en')).toBe('Part Bracket · Rev 2');
  });
  it('updates dynamic UI and switches languages without changing document data or listeners', async () => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"><button>열기</button><span class="docname">열기</span></header><canvas></canvas><div class="anno-layer">열기</div><input value="열기" placeholder="열기"><div contenteditable="true">열기</div><div translate="no">열기</div><p id="status">열기</p></div></body></html>', {url:'https://gyutae-kim.github.io/opencad-skp/en/?sample#view'});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    const existing=document.createElement('p');existing.id='pretranslated';existing.textContent=translate('열기','en');root.append(existing);
    const canvas = root.querySelector('canvas');
    const button = root.querySelector('button')!; const clicked = vi.fn(); button.addEventListener('click',clicked);
    dispose=await installLocalization(root);
    expect(button.textContent).toBe(translate('열기','en'));
    expect(root.querySelector('.docname')!.textContent).toBe('열기'); expect(root.querySelector('input')!.value).toBe('열기');
    expect(root.querySelector('input')!.placeholder).toBe(translate('열기','en'));
    expect(root.querySelector('[contenteditable]')!.textContent).toBe('열기');
    expect(root.querySelector('.anno-layer')!.textContent).toBe('열기');
    const status = document.getElementById('status')!; status.textContent='닫기';
    await new Promise(resolve=>setTimeout(resolve,0)); expect(status.textContent).toBe(translate('닫기','en'));
    const dialog=document.createElement('div');dialog.textContent='닫기';document.body.append(dialog);
    await new Promise(resolve=>setTimeout(resolve,0));expect(dialog.textContent).toBe(translate('닫기','en'));
    const trigger=root.querySelector<HTMLButtonElement>('.language-trigger')!;
    trigger.click();expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu=document.querySelector<HTMLElement>('.language-list')!;
    expect(menu.hidden).toBe(false);expect(menu.querySelectorAll('[role=menuitemradio]')).toHaveLength(5);
    (menu.querySelector('[data-language=de]') as HTMLButtonElement).click();
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(document.getElementById('pretranslated')!.textContent).toBe(translate('열기','de'));
    expect(document.documentElement.lang).toBe('de');expect(button.textContent).toBe(translate('열기','de'));
    expect(dialog.textContent).toBe(translate('닫기','de'));
    expect(location.search).toBe('?sample');expect(location.hash).toBe('#view');
    expect(menu.hidden).toBe(true);
    expect(menu.querySelector('[data-language=de]')!.getAttribute('aria-checked')).toBe('true');
    trigger.click();
    document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(menu.hidden).toBe(true);expect(document.activeElement).toBe(trigger);
    trigger.click();(menu.querySelector('[data-language=ko]') as HTMLButtonElement).click();
    await new Promise(resolve=>setTimeout(resolve,0));expect(button.textContent).toBe('열기');
    expect(root.querySelector('canvas')).toBe(canvas);button.click();expect(clicked).toHaveBeenCalledOnce();
    expect(root.querySelector('[translate="no"]:not(.language-control):not(.language-list)')!.textContent).toBe('열기');
    dispose();dispose=undefined;dom.window.close();
  });
  it.each(['en', 'ja', 'zh-CN', 'de'])('localizes toolbar and status refreshed by the initial languagechange event in %s', async code => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><button id="projection">원근</button><p id="status"></p><span class="docname">원근.step</span></div></body></html>', {url:languageUrl(metadataForLanguage('ko').url,code)});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    const projection = document.getElementById('projection')!;
    const status = document.getElementById('status')!;
    // App.onLanguageChange refreshes these after the first presentation pass.
    root.addEventListener('languagechange', () => {
      projection.textContent = '원근';
      projection.title = '지금 원근 투영 — 눌러서 평행 투영으로';
      status.replaceChildren(Object.assign(document.createElement('span'), {textContent:'STEP 파일을 열거나 끌어다 놓으세요'}));
    });
    dispose=await installLocalization(root);
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(projection.textContent).toBe(translate('원근',code));
    expect(projection.title).toBe(translate('지금 원근 투영 — 눌러서 평행 투영으로',code));
    expect(status.textContent).toBe(translate('STEP 파일을 열거나 끌어다 놓으세요',code));
    expect(root.querySelector('.docname')!.textContent).toBe('원근.step');
    dispose();dispose=undefined;dom.window.close();
  });
  it('switches actual sharing image URLs and native control names while preserving source data', async () => {
    const korean = metadataForLanguage('ko');
    const dom = new JSDOM(`<!doctype html><html><head><title>OpenCAD</title><meta property="og:image"><meta property="og:image:secure_url"><meta name="twitter:image"><script type="application/ld+json">{"@graph":[{"@type":"WebApplication"}]}</script></head><body><div id="app"><header class="titlebar"><button>열기</button></header><span class="docname">열기.skp</span></div></body></html>`, {url:languageUrl(korean.url,'en')+'?sample#view'});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    dispose=await installLocalization(root);
    const labels = {en:'Choose language', de:'Sprache wählen', ko:'언어 선택'};
    for (const code of ['en','de','ko'] as const) {
      if (code!=='en') {
        (document.querySelector(`.language-list [data-language="${code}"]`) as HTMLButtonElement).click();
        for (let i=0;i<4;i++) await new Promise(resolve=>setTimeout(resolve,0));
      }
      const image = code==='ko' ? korean.image.url : `https://gyutae-kim.github.io/assets/i18n/${code}/og/opencad.jpg`;
      for (const selector of ['meta[property="og:image"]','meta[property="og:image:secure_url"]','meta[name="twitter:image"]']) expect(document.querySelector(selector)!.getAttribute('content')).toBe(image);
      expect(JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'][0].image).toBe(image);
      expect(root.querySelector('.language-trigger')!.getAttribute('aria-label')).toBe(labels[code]);
      expect(root.querySelector('.docname')!.textContent).toBe('열기.skp');

    }
    dispose();dispose=undefined;dom.window.close();
  });
  it('walks a large inserted subtree once, still honouring skipped regions at any depth and later attribute changes', async () => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="body"></div></div></body></html>', {url:languageUrl(metadataForLanguage('ko').url,'en')});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    dispose = await installLocalization(root);
    // Like the product tree: one section with many rows appended at once (the observer sees a single added node)
    const section = document.createElement('section');
    section.innerHTML = '<h3>모델 트리</h3><div class="tree">'
      + Array.from({length:40},(_,i)=>`<div class="tree-row" title="숨기기" data-key="${i}"><button class="eye" aria-label="열기"><svg><title>닫기</title></svg></button><span class="tree-name">열기 ${i}</span><span class="tree-name-gen">닫기</span></div>`).join('')
      + '</div><div data-i18n-skip><p title="닫기">닫기<input placeholder="열기"></p></div>'
      + '<div><div translate="no"><span title="열기">열기</span></div><span title="닫기">닫기</span><input placeholder="열기"><input translate="no" placeholder="열기"></div>';
    document.getElementById('body')!.append(section);
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(section.querySelector('h3')!.textContent).toBe('Model Tree');
    const rows = section.querySelectorAll('.tree-row');
    expect(rows).toHaveLength(40);
    for (const row of rows) {
      expect(row.getAttribute('title')).toBe('Hide');
      expect(row.querySelector('.eye')!.getAttribute('aria-label')).toBe('Open');
      expect(row.querySelector('svg title')!.textContent).toBe('닫기');
      expect(row.querySelector('.tree-name')!.textContent).toMatch(/^열기 \d+$/);
      expect(row.querySelector('.tree-name-gen')!.textContent).toBe('Close');
    }
    const skipped = section.querySelector('[data-i18n-skip] p')!;
    expect([skipped.getAttribute('title'), skipped.firstChild!.nodeValue, skipped.querySelector('input')!.placeholder]).toEqual(['닫기','닫기','열기']);
    const keep = section.querySelector('[translate="no"] span')!;
    expect([keep.getAttribute('title'), keep.textContent]).toEqual(['열기','열기']);
    const free = section.querySelector('[translate="no"] + span')!;
    expect([free.getAttribute('title'), free.textContent]).toEqual(['Close','Close']);
    const inputs = section.querySelectorAll<HTMLInputElement>(':scope > div:last-child > input');
    expect([inputs[0]!.placeholder, inputs[1]!.placeholder]).toEqual(['Open','열기']);
    // Later attribute and text changes deep inside walked and skipped regions
    rows[3]!.setAttribute('title','보이기');
    skipped.setAttribute('title','보이기');
    keep.textContent='보이기';
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(rows[3]!.getAttribute('title')).toBe('Show');
    expect(skipped.getAttribute('title')).toBe('보이기');
    expect(keep.textContent).toBe('보이기');
    dispose();dispose=undefined;dom.window.close();
  });
  it('names each language menu item by its visible language name only, so the stylesheet ✓ of the chosen one stays out of the name (181st, WCAG 1.1.1)', async () => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header></div></body></html>', {url:languageUrl(metadataForLanguage('ko').url,'en')});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    // The chosen item draws ✓ as ::after generated text — a name computed from content would read "English✓" (accname 2F); aria-checked already says it is chosen
    expect(readFileSync(join(process.cwd(), 'src/app/styles.css'), 'utf8')).toContain(`.language-list button[aria-checked="true"]::after { content: '✓'; }`);
    const root = document.getElementById('app')!;
    dispose = await installLocalization(root);
    const menu = document.querySelector<HTMLElement>('.language-list')!;
    const items = [...menu.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')];
    expect(items).toHaveLength(languages.length);
    const names = () => items.map((b) => [b.getAttribute('aria-label'), b.textContent]);
    for (const [label, text] of names()) { expect(text).toBeTruthy(); expect(label).toBe(text); }
    expect(menu.querySelector('[aria-checked=true]')!.getAttribute('aria-label')).toBe(menu.querySelector('[aria-checked=true]')!.textContent);
    // Switching the UI language keeps the native names (translate="no") and the checked state on aria-checked
    const before = names();
    (menu.querySelector('[data-language=de]') as HTMLButtonElement).click();
    for (let i=0;i<4;i++) await new Promise(resolve=>setTimeout(resolve,0));
    expect(document.documentElement.lang).toBe('de');
    expect(names()).toEqual(before);
    expect(menu.querySelector('[data-language=de]')!.getAttribute('aria-checked')).toBe('true');
    expect(menu.querySelector('[data-language=de]')!.getAttribute('aria-label')).toBe('Deutsch');
    expect(root.querySelector('.language-trigger')!.getAttribute('aria-label')).toBe('Sprache wählen');
    dispose();dispose=undefined;dom.window.close();
  });

});
