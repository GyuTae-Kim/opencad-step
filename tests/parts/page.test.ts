// @vitest-environment jsdom
/**
 * 규격 부품 CAD 생성기 쪽(standard-parts/index.html + 빌드가 채우는 표 — tools/parts-page.mjs, 화면 src/parts/page.ts):
 *  가) 정적 쪽: 빌드 자리 셋을 채웠고, 크기마다 표 줄 하나(id — #iso4762-m10·#bearing-6205·#key-8x7), 부품 목록의 쪽 안 링크(./#id — 그 절이 있다),
 *      표 이름(aria-labelledby)·출처·표준 길이, 고르기 칸(라벨 연결 — 스크립트가 붙기 전에는 꺼짐)·상태 칸·미리보기·광고 자리 하나·앱 뿌리 링크(../)
 *  나) 화면: 붙으면 고르기·단추가 켜지고, 부품을 바꾸면 크기·길이 목록을 다시 채우며(같은 호칭·길이는 잇는다) 미리보기(SVG)와 제목(호칭)이 바뀐다.
 *      「STEP 받기」·「DXF 받기」는 그 이름·형식으로 내려받고 상태 칸에 알린다. 「3D 뷰어에서 보기」는 최근 문서에 넣고 앱 뿌리(그 쪽의 뷰어 링크) + ?recent=<id>로 옮긴다 —
 *      넣지 못하면 옮기지 않고 상태 칸에 알린다
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { partsData } from '../../site/parts.mjs';
import { renderPartsPage, rowId, sizeCount } from '../../tools/parts-page.mjs';
import { KINDS, sizesOf } from '../../src/parts/catalog';
import { MADE, mountStandardParts, NOT_STORED, OPENING, type PartsDeps } from '../../src/parts/page';

const ROOT = join(__dirname, '../..');
const TEMPLATE = readFileSync(join(ROOT, 'standard-parts/index.html'), 'utf8');
const HTML = renderPartsPage(TEMPLATE, partsData);
const BODY = /<body>([\s\S]*)<\/body>/.exec(HTML)![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');

/** 쪽 body를 이 문서에 그린다(앱 뿌리 링크 ../가 풀리게 쪽 주소로) */
function draw(): HTMLElement {
  history.replaceState(null, '', '/opencad-step/standard-parts/');
  document.body.innerHTML = BODY;
  return document.getElementById('app')!;
}

describe('가) 정적 쪽', () => {
  it('빌드 자리 셋을 채웠고 크기마다 표 줄 하나(id 겹침 없음), 소개의 크기 수 94', () => {
    expect(TEMPLATE.match(/<!-- standard-parts:(?:count|pick|tables) -->/g)).toHaveLength(3);
    expect(HTML).not.toContain('<!-- standard-parts:');
    const root = draw();
    const rows = [...root.querySelectorAll<HTMLTableRowElement>('.sp-table tbody tr')];
    const want = KINDS.flatMap((k) => sizesOf(k).map((s) => rowId(k, s)));
    expect(rows.map((r) => r.id)).toEqual(want);
    expect(new Set(want).size).toBe(94);
    expect(sizeCount(partsData)).toBe(94);
    expect(root.querySelector('.sp-intro')!.textContent).toContain('크기 94가지');
    // 대표 줄: 「M10 볼트 치수」·「6205 베어링 치수」·「8×7 키」
    const cells = (id: string) => [...document.getElementById(id)!.children].map((c) => c.textContent);
    expect(cells('iso4762-m10')).toEqual(['M10', '1.5', '16', '10', '8', '5', '32', '16~100']);
    expect(cells('iso4017-m10')).toEqual(['M10', '1.5', '16', '6.4', '17.77', '20~100']);
    expect(cells('iso4032-m10')).toEqual(['M10', '1.5', '16', '8.4', '17.77']);
    expect(cells('iso7089-10')).toEqual(['10', '10.5', '20', '2']);
    expect(cells('bearing-6205')).toEqual(['6205', '25', '52', '15', '1']);
    expect(cells('key-8x7')).toEqual(['8×7', '22~30', '4', '3.3', '18~90']);
    // 줄 머리 칸은 행 머리(scope=row), 표는 절 제목(또는 계열 제목)을 이름으로
    for (const t of root.querySelectorAll('.sp-table')) {
      expect(document.getElementById(t.getAttribute('aria-labelledby')!)).not.toBeNull();
      expect(t.querySelectorAll('tbody th[scope="row"]').length).toBe(t.querySelectorAll('tbody tr').length);
      expect(t.parentElement!.classList.contains('sp-scroll')).toBe(true);
    }
  });

  it('부품 목록은 ./#id 쪽 안 링크(그 절이 있다), 절마다 출처 한 줄과 길이 있는 부품은 표준 길이', () => {
    const root = draw();
    const links = [...root.querySelectorAll<HTMLAnchorElement>('.sp-nav a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(KINDS.map((k) => `./#${k}`));
    for (const k of KINDS) {
      const s = document.getElementById(k)!;
      expect(s.getAttribute('aria-labelledby')).toBe(`${k}-title`);
      expect(s.querySelectorAll('.sp-source').length).toBe(1);
      expect(s.querySelector('.sp-source')!.textContent).toMatch(/^출처: /);
      expect(!!s.querySelector('.sp-lengths'), k).toBe(['iso4762', 'iso4017', 'key'].includes(k));
    }
    expect(document.querySelectorAll('#bearing h3').length).toBe(3);
  });

  it('고르기 칸(라벨 연결)은 기본 ISO 4762 M10×30으로 꺼진 채 그려지고, 상태 칸·미리보기·광고 자리 하나·앱 뿌리 링크(../)', () => {
    const root = draw();
    for (const id of ['sp-kind', 'sp-size', 'sp-length']) {
      const sel = document.getElementById(id) as HTMLSelectElement;
      expect(sel.disabled, id).toBe(true);
      expect(root.querySelector(`label[for="${id}"]`), id).not.toBeNull();
    }
    expect((document.getElementById('sp-kind') as HTMLSelectElement).value).toBe('iso4762');
    expect([...(document.getElementById('sp-kind') as HTMLSelectElement).options].map((o) => o.value)).toEqual([...KINDS]);
    expect((document.getElementById('sp-size') as HTMLSelectElement).value).toBe('M10');
    expect((document.getElementById('sp-length') as HTMLSelectElement).value).toBe('30');
    for (const id of ['sp-step', 'sp-dxf', 'sp-view']) expect((document.getElementById(id) as HTMLButtonElement).disabled, id).toBe(true);
    expect(document.getElementById('sp-status')!.getAttribute('role')).toBe('status');
    expect(document.getElementById('sp-caption')!.textContent).toBe('ISO 4762 M10×30');
    expect(document.querySelectorAll('#sp-ad').length).toBe(1);
    expect([...root.querySelectorAll('.cv-brand, .sp-viewer-link, footer nav a:first-child')].map((a) => a.getAttribute('href'))).toEqual(['../', '../', '../']);
    expect(TEMPLATE.match(/<!-- site-metadata -->/g)).toHaveLength(1);
    expect(TEMPLATE).toContain('href="../favicon.svg"');
    expect(TEMPLATE).toContain('<script type="module" src="/src/parts/main.ts"></script>');
    // 자주 묻는 질문 여덟
    expect(root.querySelectorAll('.cv-guide details').length).toBe(8);
  });
});

/** 가짜 바깥 일: 내려받은 것·최근 문서에 넣은 것·옮긴 주소 */
function fakes(stored: string | null = 'iso4762-m10x30.step:1234') {
  const saved: [string, string, number][] = [];
  const remembered: string[] = [];
  const went: string[] = [];
  const deps: PartsDeps = {
    save: (blob, name) => saved.push([name, blob.type, blob.size]),
    remember: async (name) => (remembered.push(name), stored),
    go: (url) => went.push(url),
  };
  return { deps, saved, remembered, went };
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 1));
};

describe('나) 화면', () => {
  it('붙으면 고르기·단추가 켜지고, 미리보기 SVG(role=img·이름은 제목 칸)와 제목(호칭)을 그린다', () => {
    const root = draw();
    const page = mountStandardParts(root, fakes().deps);
    for (const id of ['sp-kind', 'sp-size', 'sp-length', 'sp-step', 'sp-dxf', 'sp-view']) expect((document.getElementById(id) as HTMLSelectElement).disabled, id).toBe(false);
    const svg = root.querySelector('#sp-preview svg')!;
    expect([svg.getAttribute('role'), svg.getAttribute('aria-labelledby')]).toEqual(['img', 'sp-caption']);
    expect(svg.querySelectorAll('.sp-OUTLINE').length).toBeGreaterThan(10);
    expect([...svg.querySelectorAll('text')].map((t) => t.textContent)).toContain('Ø16');
    expect(page.choice()).toEqual({ kind: 'iso4762', size: 'M10', length: 30 });
    page.dispose();
  });

  it('부품을 바꾸면 크기·길이 목록을 다시 채우고(같은 호칭·길이는 잇는다, 길이 없는 부품은 길이 칸을 숨김), 미리보기·제목이 바뀐다', () => {
    const root = draw();
    const page = mountStandardParts(root, fakes().deps);
    const kind = document.getElementById('sp-kind') as HTMLSelectElement;
    const size = document.getElementById('sp-size') as HTMLSelectElement;
    const length = document.getElementById('sp-length') as HTMLSelectElement;
    const caption = document.getElementById('sp-caption')!;
    const set = (el: HTMLSelectElement, v: string) => {
      el.value = v;
      el.dispatchEvent(new Event('change'));
    };
    set(size, 'M12');
    set(length, '40');
    set(kind, 'iso4017');
    expect([caption.textContent, size.value, length.value]).toEqual(['ISO 4017 M12×40', 'M12', '40']);
    expect([...length.options].map((o) => o.value)).toEqual(['25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '80', '90', '100', '110', '120']);
    set(kind, 'iso4032');
    expect([caption.textContent, document.getElementById('sp-length-field')!.hidden]).toEqual(['ISO 4032 M12', true]);
    set(kind, 'bearing');
    expect([caption.textContent, size.options.length, size.options[0]!.textContent]).toEqual(['6205', 39, '6000 (10×26×8)']);
    set(size, '6312');
    expect(caption.textContent).toBe('6312');
    set(kind, 'key');
    expect([caption.textContent, size.selectedOptions[0]!.textContent, document.getElementById('sp-length-field')!.hidden]).toEqual(['DIN 6885 A 8×7×56', '8×7 (d 22~30)', false]);
    set(kind, 'iso7089');
    expect([caption.textContent, size.selectedOptions[0]!.textContent]).toEqual(['ISO 7089 10', '10 (M10)']);
    expect(page.choice()).toEqual({ kind: 'iso7089', size: '10' });
    page.dispose();
    // 거둔 뒤에는 고르기에 듣지 않는다
    set(kind, 'iso4762');
    expect(caption.textContent).toBe('ISO 7089 10');
  });

  it('「STEP 받기」·「DXF 받기」: 그 이름(ASCII)·형식으로 내려받고 상태 칸에 「… 파일을 만들었습니다.」', () => {
    const root = draw();
    const f = fakes();
    const page = mountStandardParts(root, f.deps);
    (document.getElementById('sp-step') as HTMLButtonElement).click();
    (document.getElementById('sp-dxf') as HTMLButtonElement).click();
    expect(f.saved.map(([n, t]) => [n, t])).toEqual([
      ['iso4762-m10x30.step', 'model/step'],
      ['iso4762-m10x30.dxf', 'application/dxf'],
    ]);
    expect(f.saved.every(([, , size]) => size > 1000)).toBe(true);
    expect(document.getElementById('sp-status')!.textContent).toBe(MADE('iso4762-m10x30.dxf'));
    page.dispose();
  });

  it('「3D 뷰어에서 보기」: STEP을 최근 문서에 넣고 앱 뿌리 + ?recent=<id>로 옮긴다 — 넣지 못하면 옮기지 않고 알린다', async () => {
    const root = draw();
    const ok = fakes();
    const page = mountStandardParts(root, ok.deps);
    const view = document.getElementById('sp-view') as HTMLButtonElement;
    view.click();
    expect(view.disabled).toBe(true);
    await until(() => ok.went.length > 0);
    expect(ok.remembered).toEqual(['iso4762-m10x30.step']);
    expect(ok.went).toEqual([`${location.origin}/opencad-step/?recent=iso4762-m10x30.step%3A1234`]);
    expect([view.disabled, document.getElementById('sp-status')!.textContent]).toEqual([false, OPENING('ISO 4762 M10×30')]);
    page.dispose();

    const no = fakes(null);
    const again = mountStandardParts(draw(), no.deps);
    (document.getElementById('sp-view') as HTMLButtonElement).click();
    await until(() => document.getElementById('sp-status')!.textContent !== '');
    expect([no.remembered.length, no.went, document.getElementById('sp-status')!.textContent]).toEqual([1, [], NOT_STORED]);
    again.dispose();
  });
});
