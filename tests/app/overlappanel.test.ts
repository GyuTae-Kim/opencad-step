// @vitest-environment jsdom
/**
 * 간섭 검사 묶음의 겹친 부피(검사 워커 — src/app/overlap.ts): 쌍을 찾으면 목록부터 보이고 "겹친 부피 계산 중…", 다 구하면 쌍 이름 줄 아래에
 * "겹친 부피 ≈ 부피 ±오차%"(어림 오차가 0이면 ± 없음, 전체 값은 title), 시간 한도로 못 구한 쌍 수·멈춤 안내, 네 언어 사전.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { createDoc, resetSelection, type StepDoc } from '../../src/app/doc';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as TV from '../../src/app/treeview';
// 223차: 간섭 검사 묶음(과 아래 띠)은 나무 조각(panelview.ts — panel.ts에서 옮김)이 그린다 — 앱처럼 패널 kit에 넣는다(나무 줄은 넣지 않은 시험은 전처럼 그리지 않는다)
import * as PV from '../../src/app/panelview';
import { Fmt } from '../../src/app/display';
import { findInterference, type InterferencePair } from '../../src/app/interference';
import { overlapVolumes } from '../../src/app/overlap';
import { extrude, rect } from '../solids';
import { cube, sphere, StepText } from '../stepText';
import { translate } from '../../site/i18n.mjs';

function host(extra: Record<string, unknown> = {}): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [], ...extra } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => {}),
  }) as unknown as PanelHost;
}

/** 겹친 두 정육면체(125 mm³ — 어림 오차 0)와 큰 상자 안의 구(곡면 — 어림 오차가 있다) */
function doc(): StepDoc {
  const w = new StepText();
  const mm = w.context('mm');
  const g = [w.ax2([0, 0, 0]), w.ax2([5, 5, 5]), w.ax2([100, 0, 0]), w.ax2([120, 20, 20])];
  const root = w.product('asm', g, mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('a', [cube(w, 10).solid], mm), g[0]!, 'a');
  w.place(root, w.product('b', [cube(w, 10).solid], mm), g[1]!, 'b');
  w.place(root, w.product('box', [cube(w, 40).solid], mm), g[2]!, 'box');
  w.place(root, w.product('ball', [sphere(w, 4)], mm), g[3]!, 'ball');
  return createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp' }), ms: 1 });
}

/** 쌍 이름 줄 아래 겹친 부피 줄: 값 글과 title(앞 줄이 그 쌍 — has-vol) */
const chips = (el: HTMLElement) =>
  [...el.querySelectorAll('.vol-line')].map((c) => ({ text: c.querySelector('.vol-val')?.textContent, title: c.getAttribute('title'), label: c.firstElementChild?.textContent, after: c.previousElementSibling?.classList.contains('has-vol') }));
/** 파일 글을 가둔 글자(FSI · PDI)를 뺀 글 */
const plain = (s: string | null) => s!.replace(/[\u2068\u2069]/g, '');
const hints = (el: HTMLElement) => [...el.querySelectorAll('.prop-group .hint')].map((p) => p.textContent);

describe('간섭 검사: 겹친 부피', () => {
  it('쌍을 찾으면 목록부터 "겹친 부피 계산 중…", 다 구하면 쌍마다 "≈ 부피 ±오차%"(오차 0이면 ± 없음)와 안내', () => {
    const d = doc();
    const meshes = d.scene.meshes;
    const result = findInterference(meshes);
    expect(result.pairs).toHaveLength(2);
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    // 워커가 쌍을 보낸 뒤(pairs) 겹친 부피를 구하는 동안
    d.interference = { running: true, done: 1, total: 2, result: structuredClone(result), phase: 'volume' };
    panel.onInterference();
    expect(panel.el.querySelectorAll('.prop-group .link-btn')).toHaveLength(2);
    expect(hints(panel.el)).toContain('겹친 부피 계산 중… 1 / 2');
    expect(chips(panel.el)).toEqual([]);
    expect([...panel.el.querySelectorAll('.prop-group .btn.small')].map((b) => b.textContent)).toContain('멈추기');
    // 다 구함(done)
    result.volumes = overlapVolumes(meshes, result.pairs);
    d.interference = { running: false, done: 0, total: 0, result };
    panel.onInterference();
    const c = chips(panel.el);
    expect(c).toHaveLength(2);
    // 안에 든 쌍(구)이 앞, 그다음 겹친 정육면체: 125 mm³ 그대로(어림 오차 0 — ± 없음)
    expect(c[1]).toEqual({ text: '≈ 125 mm³', title: '겹친 부피 ≈ 125 mm³ ± 0 mm³', label: '겹친 부피', after: true });
    expect(c[0]!.after).toBe(true);
    expect(c[0]!.text).toMatch(/^≈ 26\d\.\d+ mm³ ±0\.0*[1-9]\d?%$/);
    expect(c[0]!.title).toMatch(/^겹친 부피 ≈ 26\d\.\d+ mm³ ± 0\.\d+ mm³$/);
    const hs = hints(panel.el);
    // 546차: ±에 곡면을 삼각형으로 나눈 오차가 들지 않는다는 것을 알린다(전에는 그냥 「어림 오차」 — 구 · 원기둥은 참값이 ± 밖이다), 네 언어도
    const about = hs.find((t) => t?.startsWith('겹친 부피(≈)는'))!;
    expect(about).toContain('곡면을 삼각형으로 나눈 오차는 들지 않습니다');
    for (const code of ['en', 'ja', 'zh-CN', 'de']) expect(translate(about, code), code).not.toMatch(/[가-힣]/);
    expect(hs.some((t) => t?.includes('계산 중'))).toBe(false);
    // 시간 한도로 못 구한 쌍, 멈춤
    d.interference = { running: false, done: 0, total: 0, result: { ...result, volumes: { done: 1, left: 1, ms: 4000 } }, stopped: true };
    panel.onInterference();
    expect(hints(panel.el)).toEqual(expect.arrayContaining(['시간 한도로 1쌍은 겹친 부피를 구하지 못했습니다.', '겹친 부피 계산을 멈췄습니다.']));
    // 네 언어 사전(틀 글의 {0}·{1} 자리 그대로)
    for (const code of ['en', 'ja', 'zh-CN', 'de'])
      for (const t of ['겹친 부피', '겹친 부피 계산 중…', '겹친 부피 ≈ 125 mm³ ± 0 mm³', hs.find((x) => x?.startsWith('겹친 부피(≈)는'))!, '시간 한도로 1쌍은 겹친 부피를 구하지 못했습니다.', '겹친 부피 계산을 멈췄습니다.'])
        expect(translate(t, code), `${code}: ${t}`).not.toMatch(/[가-힣]/);
    expect(translate('겹친 부피 ≈ 125 mm³ ± 0 mm³', 'en')).toBe('Overlap volume ≈ 125 mm³ ± 0 mm³');
    // 215차: 위 줄처럼 남은 쌍이 1이면 「für 1 Paare」로 읽혀 수를 끝에 둔 꼴로(같은 묶음 「그 밖 {0}쌍」 Nicht in die Liste aufgenommene Paare: {0}. 꼴 — tests/i18n-plural215.test.ts)
    expect(translate('시간 한도로 3쌍은 겹친 부피를 구하지 못했습니다.', 'de')).toBe('Paare, für die wegen des Zeitlimits kein Überlappungsvolumen berechnet wurde: 3.');
    expect(translate('시간 한도로 1쌍은 겹친 부피를 구하지 못했습니다.', 'de')).toBe('Paare, für die wegen des Zeitlimits kein Überlappungsvolumen berechnet wurde: 1.');
  });

  it('진행·쌍·겹친 부피·멈춤으로 묶음을 갈아 끼워도 그 안 초점은 새 묶음의 같은 칸으로(멈추기·쌍 단추 — 139차)', () => {
    const d = doc();
    const result = findInterference(d.scene.meshes);
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const sec = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사')!;
    // 멈추기·결과 지우기는 묶음의 맨 끝 단추, 쌍 이름 단추는 그 앞
    const stop = () => [...sec().querySelectorAll<HTMLElement>('button')].at(-1)!;
    const pairs = () => [...sec().querySelectorAll<HTMLElement>('.link-btn')];
    // 검사 중(쌍 전): 멈추기에 초점 → 진행(100 ms마다)은 진행 수 글만 고쳐 같은 멈추기에(319차 — 전에는 묶음을 갈아 끼워 새 멈추기로 초점을 옮겼다)
    d.interference = { running: true, done: 0, total: 0 };
    panel.onInterference();
    const first = stop();
    first.focus();
    d.interference = { running: true, done: 3, total: 10 };
    panel.onInterference();
    expect(stop()).toBe(first);
    expect(document.activeElement).toBe(stop());
    expect(stop().textContent).toBe('멈추기');
    // 쌍이 옴(앞에 쌍 단추 둘이 붙음): 멈추기 그대로
    const found = structuredClone(result);
    d.interference = { running: true, done: 0, total: 0, result: found, phase: 'volume' };
    panel.onInterference();
    expect(pairs()).toHaveLength(2);
    expect(document.activeElement).toBe(stop());
    // 둘째 쌍 단추에 초점 → 겹친 부피 진행에도 그 쌍 단추에(같은 결과의 진행은 글만 고친다 — 319차)
    const second = pairs()[1]!;
    second.focus();
    d.interference = { running: true, done: 1, total: 2, result: found, phase: 'volume' };
    panel.onInterference();
    expect(pairs()[1]).toBe(second);
    expect(document.activeElement).toBe(pairs()[1]);
    expect(pairs()[1]!.textContent).toBe(second.textContent);
    // 겹친 부피 계산 중 멈추기 → 쌍 목록은 남고 같은 단추(이제 결과 지우기)에
    stop().focus();
    d.interference = { running: false, done: 0, total: 0, result: structuredClone(result), stopped: true };
    panel.onInterference();
    expect(document.activeElement).toBe(stop());
    expect(stop().textContent).toBe('결과 지우기');
    // 초점이 묶음 밖(고른 탭)이면 그대로 둔다
    const tab = panel.el.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    tab.focus();
    d.interference = { running: false, done: 0, total: 0, result };
    panel.onInterference();
    expect(document.activeElement).toBe(tab);
    panel.el.remove();
  });

  it('「결과 지우기」·쌍 전 「멈추기」로 묶음째 빠지면 그 안 초점은 같은 일을 다시 하는 나무 도구 「간섭 검사」 버튼으로, 묶음 밖 초점은 그대로(142차)', () => {
    const d = doc();
    const result = findInterference(d.scene.meshes);
    // 앱 clearInterference 꼴: 쌍 전·결과 뒤에는 묶음을 지운다(겹친 부피 계산 중 멈추기는 쌍 목록을 남김 — 위 139차 시험)
    const panel: Panel = new Panel(
      host({
        clearInterference: () => {
          d.interference = undefined;
          panel.onInterference();
        },
      }),
    );
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const sec = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사');
    const last = () => [...sec()!.querySelectorAll<HTMLElement>('button')].at(-1)!;
    const check = () => [...panel.el.querySelectorAll<HTMLElement>('.tree-tools .btn')].find((b) => b.textContent === '간섭 검사')!;
    // 결과 뒤 「결과 지우기」: 묶음이 빠지고 초점은 그 위 나무 도구 줄의 「간섭 검사」로(전에는 53차 차례가 빠진 묶음 뒤 칸으로 — 여기서는 칸이 없어 body)
    d.interference = { running: false, done: 0, total: 0, result };
    panel.onInterference();
    last().focus();
    expect(last().textContent).toBe('결과 지우기');
    last().click();
    expect(sec()).toBeUndefined();
    expect(document.activeElement).toBe(check());
    // 검사 중 쌍이 오기 전 「멈추기」도 같다
    d.interference = { running: true, done: 3, total: 10 };
    panel.onInterference();
    expect(last().textContent).toBe('멈추기');
    last().focus();
    last().click();
    expect(sec()).toBeUndefined();
    expect(document.activeElement).toBe(check());
    // 초점이 묶음 밖이면(고른 탭 — 마우스로 눌러 그 버튼에 초점을 두지 않는 브라우저 등) 그대로
    d.interference = { running: false, done: 0, total: 0, result };
    panel.onInterference();
    const tab = panel.el.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    tab.focus();
    last().click();
    expect(sec()).toBeUndefined();
    expect(document.activeElement).toBe(tab);
    panel.el.remove();
  });

  it('검사하지 못한 오류 줄은 워커 알림으로 묶음을 갈아 끼울 때만 role=alert(화면 읽기 프로그램이 읽음), 탭을 다시 그리면 같은 오류를 다시 읽히지 않음(143차)', () => {
    const d = doc();
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    // 앱처럼 패널을 연 채 검사(156차부터 닫힌 패널·다른 탭이면 알림 상자가 알린다 — 아래 156차 시험)
    panel.setOpen(true);
    const err = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group .hint')].find((p) => p.textContent?.startsWith('검사하지 못했습니다'));
    const alerts = () => panel.el.querySelectorAll('.prop-group [role=alert]').length;
    // 앱 runInterference 꼴: 검사 중(처음은 탭째 그림) → 워커 오류(갈아 끼움 — 전에는 role·aria-live 없는 새 줄이라 읽히지 않았다)
    d.interference = { running: true, done: 0, total: 0 };
    panel.onInterference();
    expect(err()).toBeUndefined();
    expect(alerts()).toBe(0);
    // 463차: 워커가 말없이 죽은 글은 해석 워커와 같은 꼴(메모리 짐작 — app.ts runInterference fail)
    d.interference = { running: false, done: 0, total: 0, error: '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)' };
    panel.onInterference();
    expect(err()!.textContent).toBe('검사하지 못했습니다: 검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
    expect(err()!.getAttribute('role')).toBe('alert');
    expect(alerts()).toBe(1);
    // 탭을 다시 그리면(표시 단위·나무 펼치기·보이기 등) 같은 글, 다시 읽히지 않게 role 없음
    panel.redraw();
    expect(err()!.textContent).toBe('검사하지 못했습니다: 검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
    expect(err()!.getAttribute('role')).toBeNull();
    // 다시 검사: 진행 줄은 알림이 아님(쌍 수는 앱 알림 상자가 알림)
    d.interference = { running: true, done: 3, total: 10 };
    panel.onInterference();
    expect(err()).toBeUndefined();
    expect(alerts()).toBe(0);
    panel.el.remove();
  });

  it('쌍이 200을 넘으면 목록은 200쌍까지, 머리 줄 「간섭」은 온 수, 목록 밑에 「그 밖 N쌍은 목록에 넣지 않았습니다.」(140차)', () => {
    const d = doc();
    const found = findInterference(d.scene.meshes);
    const cubes = found.pairs.find((p) => !p.inside)!;
    // 겹친 정육면체 쌍을 n개로 불린 결과(겹친 부피 없음 — 쌍마다 이름 줄 하나)
    const many = (n: number) => ({ ...found, tested: n, pairs: Array.from({ length: n }, (_, i) => ({ ...cubes, count: i + 1 })) });
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const sec = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사')!;
    // 200쌍: 모두 보이고 안내 없음
    d.interference = { running: false, done: 0, total: 0, result: many(200) };
    panel.onInterference();
    expect(sec().querySelectorAll('.prop-row')).toHaveLength(200);
    expect(hints(panel.el).some((t) => t?.startsWith('그 밖'))).toBe(false);
    // 1,234쌍(겹친 부피 계산 중): 줄은 200, 머리 줄은 온 수, 200째 쌍 줄(쌍 목록의 끝 항목 — 151차) 바로 밑에 남은 수
    d.interference = { running: true, done: 3, total: 1234, result: many(1234), phase: 'volume' };
    panel.onInterference();
    const rows = sec().querySelectorAll('.prop-row');
    expect(rows).toHaveLength(200);
    expect(sec().querySelector('.hint')!.textContent).toContain('간섭 1,234');
    const list = rows[199]!.closest('[role=list]')!;
    expect(list.children).toHaveLength(200);
    expect(list.lastElementChild).toBe(rows[199]);
    // 511차: 안내는 「200줄 더 보기」와 한 칸(모델 트리 .tree-more 꼴)에
    const tail = list.nextElementSibling!;
    expect([tail.className, tail.lastElementChild!.textContent]).toEqual(['tree-more', '200줄 더 보기']);
    const note = tail.firstElementChild!;
    expect(note.classList.contains('hint')).toBe(true);
    expect(note.textContent).toBe('그 밖 1,034쌍은 목록에 넣지 않았습니다.');
    // 네 언어 사전(수 자리 그대로, 영어·독일어는 1쌍도 단수·복수 없는 꼴)
    expect(['en', 'ja', 'zh-CN', 'de'].map((code) => translate(note.textContent!, code))).toEqual([
      'Pairs not listed: 1,034.',
      'ほかの 1,034 組は一覧に追加していません。',
      '其余 1,034 对未列入列表。',
      'Nicht in die Liste aufgenommene Paare: 1,034.',
    ]);
    expect([translate('그 밖 1쌍은 목록에 넣지 않았습니다.', 'en'), translate('그 밖 1쌍은 목록에 넣지 않았습니다.', 'de')]).toEqual(['Pairs not listed: 1.', 'Nicht in die Liste aufgenommene Paare: 1.']);
    panel.el.remove();
  });

  it('쌍 줄은 목록(role=list)으로 — 쌍마다 항목 하나(겹친 부피 줄이 없으면 이름 줄 자신, 있으면 두 줄을 담은 칸), 머리·안내·단추 줄은 목록 밖, 스타일시트는 목록 꼴과 무관(151차)', () => {
    const d = doc();
    const meshes = d.scene.meshes;
    const result = findInterference(meshes);
    const labels = result.pairs.map((p) => PV.interferenceLabel(d, p));
    expect(labels).toHaveLength(2);
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const sec = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사')!;
    const lists = () => [...sec().querySelectorAll<HTMLElement>('[role=list]')];
    const names = (el: Element) => [...el.querySelectorAll('.link-btn')].map((b) => b.textContent);
    // 겹친 부피 계산 중: 이름 줄 자신이 항목(감싸지 않음)
    d.interference = { running: true, done: 1, total: 2, result: structuredClone(result), phase: 'volume' };
    panel.onInterference();
    expect(lists()).toHaveLength(1);
    let list = lists()[0]!;
    expect([...list.children].map((c) => [c.getAttribute('role'), c.className])).toEqual([
      ['listitem', 'prop-row'],
      ['listitem', 'prop-row'],
    ]);
    expect(names(list)).toEqual(labels);
    expect(names(sec())).toEqual(labels);
    expect(list.querySelector('.hint, .btn, [role=list]')).toBeNull();
    expect(list.previousElementSibling!.textContent).toBe('겹친 부피 계산 중… 1 / 2');
    expect(list.nextElementSibling!.textContent).toMatch(/^안에 든 부품은/);
    // 겹친 부피를 다 구함: 쌍마다 이름 줄과 그 부피 줄을 담은 항목 칸(class 없음 — 부피 줄은 이름 줄 바로 뒤 형제 그대로)
    result.volumes = overlapVolumes(meshes, result.pairs);
    d.interference = { running: false, done: 0, total: 0, result };
    panel.onInterference();
    expect(lists()).toHaveLength(1);
    list = lists()[0]!;
    expect([...list.children].map((c) => [c.getAttribute('role'), c.getAttribute('class'), [...c.children].map((x) => x.className)])).toEqual([
      ['listitem', null, ['prop-row has-vol', 'vol-line']],
      ['listitem', null, ['prop-row has-vol', 'vol-line']],
    ]);
    expect(list.querySelectorAll('[role=listitem]')).toHaveLength(2);
    expect(names(list)).toEqual(labels);
    expect(chips(panel.el).map((c) => c.after)).toEqual([true, true]);
    expect(list.nextElementSibling!.textContent).toMatch(/^안에 든 부품은/);
    // 쌍이 없으면 목록도 없다
    d.interference = { running: false, done: 0, total: 0, result: { ...result, pairs: [] } };
    panel.onInterference();
    expect(lists()).toHaveLength(0);
    expect(hints(panel.el).some((t) => t?.startsWith('간섭을 찾지 못했습니다'))).toBe(true);
    panel.el.remove();
    // 스타일시트: 쌍 줄을 고르는 선택자는 클래스·자손뿐(자식·형제 결합자·차례 가상 클래스 없음), role로 꾸미는 규칙 없음, 묶음은 블록 — 감싼 칸이 모양을 바꾸지 않는다
    const css = readFileSync(join(__dirname, '../../src/app/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const sels = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => /prop-row|vol-line/.test(s));
    expect(sels.length).toBeGreaterThanOrEqual(7);
    for (const s of sels) expect(s).not.toMatch(/[>+~]|:(first|last|nth|only)-/);
    expect(css).not.toMatch(/\[role/);
    expect(/(?:^|\})\s*\.prop-group \{([^}]*)\}/.exec(css)![1]).not.toMatch(/display/);
  });

  it('검사하지 못한 오류는 패널이 열린 제품 탭이면 그 줄(role=alert)만, 패널이 닫혔거나 다른 탭이면 같은 글을 알림 상자 오류로(숨은 줄은 role 없음 — 156차, NC 144차 꼴)', () => {
    const d = doc();
    const toasts: unknown[][] = [];
    const panel = new Panel(host({ toast: (...a: unknown[]) => toasts.push(a) }));
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const err = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group .hint')].find((p) => p.textContent?.startsWith('검사하지 못했습니다'));
    const alerts = () => panel.el.querySelectorAll('.prop-group [role=alert]').length;
    // 앱 runInterference 꼴: 검사 중 → 워커 오류(오류 알림·워커 멈춤)
    const run = () => {
      d.interference = { running: true, done: 0, total: 0 };
      panel.onInterference();
    };
    const fail = (error: string) => {
      d.interference = { running: false, done: 0, total: 0, error };
      panel.onInterference();
    };
    // 패널이 열린 제품 탭: 줄만 알린다(143차), 알림 상자는 없음
    panel.setOpen(true);
    run();
    fail('검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
    expect(err()!.getAttribute('role')).toBe('alert');
    expect(toasts).toEqual([]);
    // 검사 중 패널을 닫음(휴대폰은 아래 시트): 알림 상자 오류 한 번(글 조각 둘 — 번역층이 조각마다 옮김), 숨은 줄은 글 그대로·role 없음 — 다시 열어도 한 번 더 읽히지 않음
    run();
    panel.setOpen(false);
    fail('검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
    expect(toasts).toEqual([[['검사하지 못했습니다:', '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'], 'error', 9000]]);
    expect(err()!.textContent).toBe('검사하지 못했습니다: 검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
    expect(err()!.getAttribute('role')).toBeNull();
    panel.setOpen(true);
    expect(alerts()).toBe(0);
    // 검사 중 다른 탭(속성): 알림 상자 오류 한 번, 제품 탭으로 돌아오면 줄은 role 없이 보임
    run();
    panel.setTab('props');
    fail('x');
    expect(toasts).toHaveLength(2);
    expect(toasts[1]).toEqual([['검사하지 못했습니다:', 'x'], 'error', 9000]);
    panel.setTab('tree');
    expect(err()!.textContent).toBe('검사하지 못했습니다: x');
    expect(alerts()).toBe(0);
    // 오류가 아닌 진행·결과는 패널이 닫혀 있어도 알림 상자로 보내지 않음(쌍 수는 앱이 따로 알림)
    panel.setOpen(false);
    run();
    d.interference = { running: false, done: 0, total: 0, result: findInterference(d.scene.meshes) };
    panel.onInterference();
    expect(toasts).toHaveLength(2);
    // 알림 상자의 두 조각은 사전에 있는 글(463차: 워커가 말없이 죽은 글은 메모리 짐작을 함께 — 열쇠를 바꿈)
    expect(['검사하지 못했습니다:', '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'].map((m) => translate(m, 'en'))).toEqual(['Could not check:', 'The check worker stopped (possibly due to insufficient memory)']);
    panel.el.remove();
  });

  it('548차: 같은 부품을 여러 자리에 놓아 이름이 같은 쌍이 여럿이면 누른 쌍만 강조한다(전에는 이름이 같은 쌍이 모두 「지금 쌍」이었다)', () => {
    const w = new StepText();
    const mm = w.context('mm');
    const at = [0, 5, 100, 105].map((x) => w.ax2([x, 0, 0]));
    const parts = [w.product('판', [cube(w, 10).solid], mm), w.product('토막', [cube(w, 10).solid], mm)];
    const root = w.product('asm', at, mm, 'SHAPE_REPRESENTATION');
    at.forEach((g, i) => w.place(root, parts[i % 2]!, g, `자리 ${i + 1}`));
    const d = createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp' }), ms: 1 });
    const result = findInterference(d.scene.meshes);
    d.interference = { running: false, done: 0, total: 0, result };
    const panel: Panel = new Panel(
      host({
        showInterference: (p: InterferencePair) => {
          resetSelection(d);
          d.items = { ids: [p.a, p.b], label: PV.interferenceLabel(d, p), ranges: true };
          panel.onSelection();
        },
      }),
    );
    panel.kit = { ...TV, ...PV };
    document.body.append(panel.el);
    panel.show(d);
    const pairs = () => [...panel.el.querySelectorAll<HTMLElement>('[data-pair]')];
    const current = () => pairs().map((b) => [b.classList.contains('sel'), b.getAttribute('aria-current')]);
    // 549차: 이름 뒤에 모델 트리 줄과 같은 자리 이름을 붙여 고르기 전에도 어느 쌍인지 안다(전에는 두 줄 다 「판 ↔ 토막」)
    expect(pairs().map((b) => plain(b.textContent))).toEqual(['판 / cube · 자리 1 ↔ 토막 / cube · 자리 2', '판 / cube · 자리 3 ↔ 토막 / cube · 자리 4']);
    pairs()[1]!.click();
    expect(current()).toEqual([[false, null], [true, 'true']]);
    pairs()[0]!.click();
    expect(current()).toEqual([[true, 'true'], [false, null]]);
    // 다시 그려도 그 쌍만
    panel.redraw();
    expect(current()).toEqual([[true, 'true'], [false, null]]);
    // ↑↓·Home·End는 초점만 앞뒤·처음·끝 쌍으로(끝에서는 머묾), 고르기는 그대로. 조합 글쇠는 브라우저 몫
    const press = (key: string, more: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
      document.activeElement!.dispatchEvent(e);
      return [pairs().indexOf(document.activeElement as HTMLElement), e.defaultPrevented];
    };
    pairs()[0]!.focus();
    expect(['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'End', 'Home'].map((k) => press(k))).toEqual([1, 1, 0, 0, 1, 0].map((i) => [i, true]));
    expect(press('ArrowRight')).toEqual([0, false]);
    expect(press('Home', { altKey: true })).toEqual([0, false]);
    expect(current()).toEqual([[true, 'true'], [false, null]]);
    panel.el.remove();
  });

  it('549차: 쌍 이름 — 겹치지 않는 이름은 그대로, 여러 자리에 놓은 부품은 자리 이름 · 바디 차례, 그래도 같으면 윗조립까지, 가를 이름이 없으면 차례 (1) · (2)', () => {
    const slab = (w: StepText, z: number) => extrude(w, [rect(0, 0, 10, 10)], z, z + 10);
    /** 겹친 판과 토막을 담은 조립을 places 자리에 놓은 문서 */
    const labels = (build: (w: StepText, mm: number, root: (parts: [{ pd: number; rep: number; origin: number }, string, number][]) => void) => void) => {
      const w = new StepText();
      const mm = w.context('mm');
      build(w, mm, (parts) => {
        const at = parts.map(([, , x]) => w.ax2([x, 0, 0]));
        const top = w.product('asm', at, mm, 'SHAPE_REPRESENTATION');
        parts.forEach(([p, name], i) => w.place(top, p, at[i]!, name));
      });
      const d = createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp' }), ms: 1 });
      return { d, all: findInterference(d.scene.meshes).pairs.map((p) => plain(PV.interferenceLabel(d, p))).sort() };
    };
    // 부품마다 한 자리
    expect(labels((w, mm, root) => root([[w.product('판', [slab(w, 0)], mm), '판-1', 0], [w.product('토막', [slab(w, 5)], mm), '토막-1', 5]])).all).toEqual(['판 ↔ 토막']);
    // 토막만 두 자리(판 이름은 그대로)
    const long = (w: StepText) => extrude(w, [rect(0, 0, 100, 10)], 0, 10);
    expect(
      labels((w, mm, root) => {
        const pin = w.product('토막', [slab(w, 5)], mm);
        root([[w.product('판', [long(w)], mm), '판-1', 0], [pin, '왼쪽', 5], [pin, '오른쪽', 50]]);
      }).all,
    ).toEqual(['판 ↔ 토막 · 오른쪽', '판 ↔ 토막 · 왼쪽']);
    /** 판과 토막이 든 하위 조립 */
    const sub = (w: StepText, mm: number, names: [string, string]) => {
      const at = [w.ax2([0, 0, 0]), w.ax2([5, 0, 0])];
      const s = w.product('클램프', at, mm, 'SHAPE_REPRESENTATION');
      w.place(s, w.product('판', [slab(w, 0)], mm), at[0]!, names[0]);
      w.place(s, w.product('토막', [slab(w, 5)], mm), at[1]!, names[1]);
      return s;
    };
    expect(
      labels((w, mm, root) => {
        const s = sub(w, mm, ['판-1', '토막-1']);
        root([[s, '앞', 0], [s, '뒤', 100]]);
      }).all,
    ).toEqual(['클램프 · 뒤 › 판 · 판-1 ↔ 클램프 · 뒤 › 토막 · 토막-1', '클램프 · 앞 › 판 · 판-1 ↔ 클램프 · 앞 › 토막 · 토막-1']);
    // 자리 이름이 없는 파일: 트리에서 위부터 센 차례
    expect(
      labels((w, mm, root) => {
        const s = sub(w, mm, ['', '']);
        root([[s, '', 0], [s, '', 100]]);
      }).all,
    ).toEqual(['판 (1) ↔ 토막 (1)', '판 (2) ↔ 토막 (2)']);
    // 이름 없는 바디가 여럿인 부품: 바디 차례(앱 글이라 번역층이 옮기는 칸), 이름뿐인 줄은 번역하지 않는 칸 그대로
    const two = (w: StepText, mm: number) => w.product('용접물', [slab(w, 0), slab(w, 5)], mm);
    expect(
      labels((w, mm, root) => {
        const p = two(w, mm);
        root([[p, '앞', 0], [p, '뒤', 100]]);
      }).all,
    ).toEqual(['용접물 · 뒤 · 바디 1 ↔ 용접물 · 뒤 · 바디 2', '용접물 · 앞 · 바디 1 ↔ 용접물 · 앞 · 바디 2']);
    const { d, all } = labels((w, mm, root) => root([[two(w, mm), '용접물-1', 0], [w.product('못', [extrude(w, [rect(2, 2, 3, 3)], 14, 30)], mm), '못-1', 0]]));
    expect(all).toEqual(['용접물 · 바디 1 ↔ 용접물 · 바디 2', '용접물 · 바디 2 ↔ 못']);
    const panel = new Panel(host());
    panel.kit = PV;
    d.interference = { running: false, done: 0, total: 0, result: findInterference(d.scene.meshes) };
    panel.show(d);
    expect([...panel.el.querySelectorAll('[data-pair] > span')].map((e) => e.hasAttribute('data-i18n-ui'))).toEqual([true, true]);
    panel.el.remove();
  });

  it('549차: 겹친 부피 안내는 값을 적은 쌍이 있을 때만(전에는 모두 얕아 하나도 적지 않은 목록에도), 자유 곡면의 현 안에서만 겹친 쌍은 「꼭 맞음?」과 그 뜻', () => {
    const d = doc();
    const ABOUT = '겹친 부피(≈)는 화면 메시를 광선으로 훑은 어림값입니다. ±는 광선 어림의 오차이고, 곡면을 삼각형으로 나눈 오차는 들지 않습니다.';
    const SHALLOW = '겹침이 곡면을 삼각형으로 나눈 오차에 묻힐 만큼 얕은 쌍은 겹친 부피를 적지 않았습니다.';
    const SNUG = '「꼭 맞음?」은 자유 곡면(회전·밀기·B-스플라인)을 삼각형으로 나눈 오차 안에서만 겹친 쌍입니다. 꼭 맞은 끼움인지 그만큼 얕은 간섭인지 가르지 못합니다.';
    const panel = new Panel(host());
    panel.kit = PV;
    document.body.append(panel.el);
    panel.show(d);
    const found = findInterference(d.scene.meshes);
    const show = (each: (p: InterferencePair, i: number) => InterferencePair, volumes: { done: number; left: number; ms: number; thin?: number }) => {
      d.interference = { running: false, done: 0, total: 0, result: { ...found, pairs: found.pairs.map(each), volumes } };
      panel.onInterference();
      return [ABOUT, SHALLOW, SNUG].map((t) => hints(panel.el).includes(t));
    };
    const chipTexts = () => [...panel.el.querySelectorAll('.prop-group .chip')].map((c) => c.textContent);
    // 모두 얕아 셈한 쌍은 둘이어도 실은 값이 없음
    expect(show((p) => ({ ...p }), { done: 2, left: 0, ms: 1, thin: 2 })).toEqual([false, true, false]);
    // 하나만 값이 있음
    expect(show((p, i) => (i ? { ...p } : { ...p, volume: 125, volumeErr: 0 }), { done: 2, left: 0, ms: 1, thin: 1 })).toEqual([true, true, false]);
    // 꼭 맞음일 수 있는 쌍
    expect(show((p) => (p.inside ? { ...p, volume: 268, volumeErr: 1 } : { ...p, faceted: true, snug: true }), { done: 2, left: 0, ms: 1, thin: 1 })).toEqual([true, true, true]);
    expect(chipTexts().sort()).toEqual(['꼭 맞음?', '안에 듦']);
    for (const language of ['en', 'de', 'ja', 'zh-CN'] as const) for (const t of [SNUG, '꼭 맞음?', '자유 곡면을 삼각형으로 나눈 오차 안에서만 겹쳤습니다']) expect(translate(t, language), `${language} ${t}`).not.toMatch(/[가-힣]/);
    panel.el.remove();
  });

  it('548차: 「간섭 검사」가 「⋯」 메뉴로 접혀 숨은 시트에서 「결과 지우기」 뒤 초점은 그 메뉴 단추로(전에는 숨은 단추라 초점을 잃고 「제품」 탭으로 갔다)', () => {
    const d = doc();
    const panel: Panel = new Panel(
      host({
        clearInterference: () => {
          d.interference = undefined;
          panel.onInterference();
        },
      }),
    );
    panel.kit = { ...TV, ...PV };
    document.body.append(panel.el);
    d.interference = { running: false, done: 0, total: 0, result: findInterference(d.scene.meshes) };
    panel.show(d);
    // jsdom에는 checkVisibility가 없다 — 시트의 스타일(styles.css — 「⋯」만 남기고 나무 도구를 숨김)처럼
    const sheet = function (this: Element) {
      return !this.matches('.tree-tools:has(> .tree-more-btn) > .btn:not(.tree-more-btn)');
    };
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', { value: sheet, configurable: true });
    try {
      const clear = [...panel.el.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === '결과 지우기')!;
      clear.focus();
      clear.click();
      expect(document.activeElement?.className).toContain('tree-more-btn');
    } finally {
      delete (HTMLElement.prototype as { checkVisibility?: unknown }).checkVisibility;
      panel.el.remove();
    }
  });

  it('나무 탭에서 고르기가 바뀌면(쌍·다른 쌍·나무 줄·3D 보기·Esc·고르기 풀기) 쌍 버튼 강조(.sel·aria-current)가 지금 고름을 따르고, 쌍 묶음은 다시 그리지 않는다(184차)', () => {
    const d = doc();
    const result = findInterference(d.scene.meshes);
    const labels = result.pairs.map((p) => PV.interferenceLabel(d, p));
    // 앱 꼴: 고름을 모두 풀고 새로 고른 뒤 패널에 알린다(showInterference·selectKey·onPick·clearSelection — 펼침이 그대로라 나무는 줄 표시만 고치는 길)
    const pick = (set: () => void) => {
      resetSelection(d);
      set();
      panel.onSelection();
    };
    const panel: Panel = new Panel(
      host({
        multiPick: false,
        showInterference: (p: InterferencePair) => pick(() => (d.items = { ids: [p.a, p.b], label: PV.interferenceLabel(d, p) })),
        selectKey: (k: string | null) => pick(() => (d.selKey = k)),
      }),
    );
    panel.kit = { ...TV, ...PV };
    document.body.append(panel.el);
    d.interference = { running: false, done: 0, total: 0, result };
    panel.show(d);
    const sec = () => [...panel.el.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사')!;
    const pairs = () => [...sec().querySelectorAll<HTMLElement>('.link-btn')];
    const marks = () => pairs().map((b) => [b.classList.contains('sel'), b.getAttribute('aria-current')]);
    const none = [
      [false, null],
      [false, null],
    ];
    const drawn = sec();
    const btns = pairs();
    expect(labels).toHaveLength(2);
    expect(btns.map((b) => b.textContent)).toEqual(labels);
    expect(marks()).toEqual(none);
    // 쌍 누르기: 그 쌍만 강조(전에는 묶음을 다시 그리지 않아 누른 쌍이 강조되지 않았다)
    btns[0]!.focus();
    btns[0]!.click();
    expect(d.items?.label).toBe(labels[0]);
    expect(marks()).toEqual([
      [true, 'true'],
      [false, null],
    ]);
    // 다른 쌍: 앞 강조가 풀리고 누른 쌍(전에는 앞 강조가 남았다)
    btns[1]!.focus();
    btns[1]!.click();
    expect(marks()).toEqual([
      [false, null],
      [true, 'true'],
    ]);
    // 같은 묶음·같은 버튼(다시 그리지 않음 — 초점 그대로)
    expect(sec()).toBe(drawn);
    expect(pairs().map((b, i) => b === btns[i])).toEqual([true, true]);
    expect(document.activeElement).toBe(btns[1]);
    // 나무 줄 누르기(마디 고르기 — 그린 줄이라 줄 표시만 고치는 길): 쌍 강조 풂
    panel.el.querySelector<HTMLElement>('.tree-row[data-key="0/0"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(d.selKey).toBe('0/0');
    expect(marks()).toEqual(none);
    // 3D 보기에서 누름(조상이 이미 펼쳐져 펼침 그대로): 쌍을 누른 뒤 부품을 누르면 쌍 강조 풂
    btns[0]!.click();
    expect(marks()[0]).toEqual([true, 'true']);
    pick(() => {
      d.pick = { kind: 'mesh', id: d.scene.meshes[0]!.id, index: 0, point: [0, 0, 0] } as unknown as StepDoc['pick'];
      d.selKey = '0/0';
    });
    expect(marks()).toEqual(none);
    // Esc·「고르기 풀기」·3D 빈 곳(clearSelection·onPick(null) — 고름 없음)
    btns[1]!.click();
    expect(marks()[1]).toEqual([true, 'true']);
    pick(() => {});
    expect(marks()).toEqual(none);
    expect(sec()).toBe(drawn);
    expect(pairs().map((b, i) => b === btns[i])).toEqual([true, true]);
    // 다시 그려도(표시 단위·펼치기 등 renderBody) .sel과 aria-current는 같은 자리에서, 보이는 글은 이름표 그대로
    btns[1]!.click();
    panel.redraw();
    expect(sec()).not.toBe(drawn);
    expect(marks()).toEqual([
      [false, null],
      [true, 'true'],
    ]);
    expect(pairs().map((b) => b.textContent)).toEqual(labels);
    panel.el.remove();
  });

  it('546차: 쌍 줄의 칩(교차 수 · 「안에 듦」)은 줄 높이로 늘어나지 않는다 — 손가락 화면에서 이름 단추가 44px이라 칩도 44px 상자가 되고 글이 위에 붙었다', () => {
    const css = readFileSync(join(__dirname, '../../src/app/styles.css'), 'utf8');
    expect(css).toMatch(/\.prop-row \.chip \{\s*align-self: center;\s*\}/);
    const d = doc();
    d.interference = { running: false, done: 0, total: 0, result: findInterference(d.scene.meshes) };
    const panel = new Panel(host());
    panel.kit = PV;
    panel.show(d);
    expect(panel.el.querySelectorAll('.prop-row > .link-btn + .chip')).toHaveLength(2);
  });
});
