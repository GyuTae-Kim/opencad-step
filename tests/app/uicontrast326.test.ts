/**
 * 326차(재발 막기): 초점 표시·UI 경계 대비 감사 — WCAG 1.4.11(그림·테두리·상태 3:1) + 2.4.13(AAA 초점 모양 — 판단 거리), NC 315·SKP 329차와 같은 주제.
 * 저시력·색약 사용자는 흐린 초점 고리·흐린 켬 표시를 보지 못한다. styles.css의 테마 토큰과 규칙 값만으로(브라우저 없이 — 상대 휘도 식) 셈한다:
 * (가) 초점 고리(:focus-visible 바깥선·안쪽 바깥선·안쪽 그림자·감싼 칸 테두리·손잡이 막대)가 그 칸 안·둘레 바탕과 3:1,
 * (나) 입력 칸 경계·켠 단추(aria-pressed)·고른 갈래·고른 탭·나무 고른 줄 막대·이름 단추 고름 막대·거르기 맞은 줄 점·확인 칸·밀대·시트 손잡이·진행 막대가 둘레 바탕과 3:1,
 * (다) 아이콘 단추·눈·몸체 표시·알림·띠 아이콘·메뉴 ▾·단면 손잡이·조준 십자선이 바탕과 3:1,
 * (라) 초점 고리 두께 2px — 2.4.13(AAA)은 판단 거리: 거르기 칸은 3:1 넘게 바뀌는 띠가 바깥 그림자 1px(테두리 띠는 입력 경계 → 강조색 1.34·1.29:1),
 *      넓은 화면 패널 손잡이는 한 변 2px 막대(둘레 전체가 아님),
 * (마) 글 대비(1.4.3)·보통 화면 흐린 테두리(글·아이콘이 단추임을 알리는 단추의 옅은 테두리 — 리드 결정 거리 ①)는 셈 밖,
 * (바) 고치는 길: 어긴 쌍만 규칙 하나씩(보통 화면의 다른 자리는 그대로).
 * 네 꼴: 밝은·어두운 테마 × 보통·대비 높이기(prefers-contrast: more 덩이 — 312차 판단으로 없어 보통과 같은 값, 생기면 그 덩이를 따라 셈) + 강제 색(시스템 색 — 셈 대신 규칙 짝).
 * 326차 판정: 86쌍 × 테마 둘에서 기준 밑 셋 — 켠 메뉴 단추(단면·고르기 단위)의 ▾가 강조색 글 × 0.6 투명도라 켠 바탕 위 밝게 2.47·어둡게 2.77:1
 * (끈 단추 ▾는 4.09·5.07:1 그대로) → 켠 단추에서만 투명도 1(5.02·4.82:1), 어두운 테마 PMI 의미 표 고른 줄 안 고른 이름 단추의 왼쪽 강조 막대가
 * 옅은 강조 바탕 두 겹(줄 + 단추) 위 2.61:1 → 197차 칩 꼴로 그 단추 바탕을 투명하게(줄 바탕 위 3.37:1).
 * 셈 밖: 코어 안(3D 보기 캔버스 초점 고리 — 코어 테마 기본 밝게 #1f6fd1·어둡게 #5aa9ff, 뷰 큐브·장면 색), 브라우저 기본 그림(확인 칸·밀대의 끈 쪽), 모형 색,
 * 쓰는 곳 없는 규칙(tr.sel td — 레이어 줄은 이름 단추가 고름을 나름).
 * styles.css를 소스 글로 읽는다(ci-guard 12·17번 — 그 규칙을 바꾸면 이 시험도). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(join(__dirname, '../../src/app/styles.css'), 'utf8');

type Block = { media: string | null; sels: string[]; decl: [string, string][] };
/** 규칙(주석 뺌 — 감싼 @media 머리·선택자 낱낱·선언 — a11yprefs312 꼴) */
function blocksOf(css: string): Block[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Block[] = [];
  const stack: { head: string; from: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(/[{}]/g)) {
    const i = m.index ?? 0;
    if (m[0] === '{') stack.push({ head: text.slice(last, i).trim(), from: i + 1 });
    else {
      const b = stack.pop();
      if (b && !b.head.startsWith('@'))
        out.push({
          media: stack.find((s) => s.head.startsWith('@media'))?.head ?? null,
          sels: b.head.split(',').map((s) => s.replace(/\s+/g, ' ').trim()),
          decl: text
            .slice(b.from, i)
            .split(';')
            .map((d) => d.trim())
            .filter(Boolean)
            .map((d): [string, string] => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
        });
    }
    last = i + 1;
  }
  return out;
}
const BLOCKS = blocksOf(CSS);

type Form = { name: string; dark: boolean; media: (m: string | null) => boolean };
const NORMAL = (m: string | null): boolean => m === null || m === '@media screen';
const MORE = (m: string | null): boolean => NORMAL(m) || m === '@media (prefers-contrast: more)';
const FORMS: Form[] = [
  { name: '밝음', dark: false, media: NORMAL },
  { name: '어두움', dark: true, media: NORMAL },
  { name: '대비 높이기·밝음', dark: false, media: MORE },
  { name: '대비 높이기·어두움', dark: true, media: MORE },
];
const NARROW = '@media (max-width: 759.98px)';
const isForced = (m: string | null): boolean => !!m && m.startsWith('@media (forced-colors: active)');

/** 그 꼴(과 덧붙인 미디어 머리 하나)에서 그 선택자가 둔 마지막 선언 값 */
function val(f: Form, sel: string, props: string[], extra?: string): string | undefined {
  let v: string | undefined;
  for (const b of BLOCKS)
    if ((f.media(b.media) || (extra !== undefined && b.media === extra)) && b.sels.includes(sel)) for (const [p, x] of b.decl) if (props.includes(p)) v = x;
  return v;
}
/** 테마 토큰(:root, 어두우면 :root[data-theme='dark'] — 그 꼴에서 맞는 덩이) */
function tokens(f: Form): Record<string, string> {
  const out: Record<string, string> = {};
  for (const want of f.dark ? [':root', ":root[data-theme='dark']"] : [':root'])
    for (const b of BLOCKS) if (f.media(b.media) && b.sels.includes(want)) for (const [p, x] of b.decl) if (p.startsWith('--')) out[p] = x;
  return out;
}

type Rgba = [number, number, number, number];
/** CSS 색 글(#rrggbb·rgba()·transparent·var(--x[, 대신])·color-mix(in srgb, A p%, B)) → [r, g, b, a] */
function color(s: string, T: Record<string, string>): Rgba {
  const t = s.trim();
  const v = /^var\((--[\w-]+)(?:\s*,[^)]*)?\)$/.exec(t);
  if (v) {
    if (!T[v[1]!]) throw new Error(`토큰 없음: ${v[1]}`);
    return color(T[v[1]!]!, T);
  }
  if (t === 'transparent') return [0, 0, 0, 0];
  let m = /^#([0-9a-f]{6})$/i.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16)).concat(1) as Rgba;
  m = /^rgba?\(([^)]+)\)$/.exec(t);
  if (m) {
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
    return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
  }
  m = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/.exec(t);
  if (m) {
    const a = color(m[1]!, T);
    const b = color(m[3]!, T);
    const p = Number(m[2]) / 100;
    const al = p * a[3] + (1 - p) * b[3];
    if (!al) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (p * a[3] * a[i]! + (1 - p) * b[3] * b[i]!) / al).concat(al) as Rgba;
  }
  throw new Error(`색 못 읽음: ${s}`);
}
/** 줄임 꼴 선언 안의 첫 색(「2px solid var(--accent)」·「inset 3px 0 0 var(--accent)」) */
function colorIn(v: string, T: Record<string, string>): Rgba {
  const m = /color-mix\(.*\)|var\(--[\w-]+(?:\s*,[^)]*)?\)|#[0-9a-f]{6}\b|rgba?\([^)]*\)|\btransparent\b/i.exec(v);
  if (!m) throw new Error(`색 없음: ${v}`);
  return color(m[0], T);
}
const over = (top: Rgba, bot: Rgba): Rgba => [0, 1, 2].map((i) => top[i]! * top[3] + bot[i]! * (1 - top[3])).concat(1) as Rgba;
const fade = (c: Rgba, a: number): Rgba => [c[0], c[1], c[2], c[3] * a];
const lum = (c: Rgba): number => {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contrast = (a: Rgba, b: Rgba): number => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const BLACK: Rgba = [0, 0, 0, 1];
const WHITE: Rgba = [255, 255, 255, 1];
const px = (v: string | undefined): number => Number(/([\d.]+)px/.exec(v ?? '')?.[1] ?? NaN);

// ───────────────────────── 색 쌍 표 ─────────────────────────

/** 쌍: [무리·자리, 둘레 바탕 이름, 표시 색, 바탕] — 표시 색이 반투명이면 바탕에 섞는다 */
type Pair = [id: string, what: string, fg: Rgba, bg: Rgba];
const PAIRS_PER_THEME = 86;

function pairs(f: Form): Pair[] {
  const T = tokens(f);
  const tok = (k: string): Rgba => color(T[k] ?? '', T);
  const rule = (sel: string, props: string[], extra?: string): string => {
    const v = val(f, sel, props, extra);
    if (v === undefined) throw new Error(`규칙 없음: ${sel} { ${props.join(' / ')} }`);
    return v;
  };
  const fgOf = (sel: string, props: string[], extra?: string): Rgba => colorIn(rule(sel, props, extra), T);
  /** 그 규칙의 바탕을 아래 바탕 위에 */
  const bgOn = (sel: string, under: Rgba): Rgba => over(color(rule(sel, ['background', 'background-color']), T), under);
  const S = { app: tok('--bg-app'), bar: tok('--bg-bar'), tool: tok('--bg-tool'), panel: tok('--bg-panel'), card: tok('--card'), view: tok('--bg-view'), border: tok('--border') };
  const rowHover = bgOn('.tree-row:hover', S.panel);
  const rowSel = bgOn('.tree-row.sel', S.panel);
  // 측정 띠(카드 94% — 3D 장면이 비침): 가장 나쁜 장면(보기 바탕·검은·흰 부품) 위
  const MB: [string, Rgba][] = [
    ['측정 띠(보기 바탕 위)', bgOn('.measure-bar', S.view)],
    ['측정 띠(검은 부품 위)', bgOn('.measure-bar', BLACK)],
    ['측정 띠(흰 부품 위)', bgOn('.measure-bar', WHITE)],
  ];
  const out: Pair[] = [];
  const add = (id: string, fg: Rgba, bgs: [string, Rgba][]) => {
    for (const [n, b] of bgs) out.push([id, n, fg, b]);
  };
  // (가) 초점 고리 — 30
  const ring = fgOf(':focus-visible', ['outline', 'outline-color']);
  const ringAt = (sel: string): Rgba => (val(f, sel, ['outline', 'outline-color']) ? fgOf(sel, ['outline', 'outline-color']) : ring);
  add('F1 :focus-visible 바깥선 2px·틈 1px(styles.css :focus-visible)', ring, [
    ['앱 바탕(시작 화면)', S.app],
    ['제목 막대', S.bar],
    ['도구 막대', S.tool],
    ['패널', S.panel],
    ['카드(대화 상자·띠·메뉴)', S.card],
    ['3D 보기', S.view],
    ['나무 줄 올림', rowHover],
    ['나무 고른 줄(눈·펼침 단추)', rowSel],
    ...MB,
  ]);
  add('F2 .seg-btn:focus-visible 안쪽', ringAt('.seg-btn:focus-visible'), [
    ['갈래 단추(카드)', S.card],
    ['갈래 단추 올림', bgOn('.seg-btn:hover', S.card)],
  ]);
  add('F3 .seg-btn.on:focus-visible 안쪽(채움 위 글 색)', fgOf('.seg-btn.on:focus-visible', ['outline', 'outline-color']), [['고른 갈래 채움', bgOn('.seg-btn.on', S.card)]]);
  add('F4 .tab:focus-visible 안쪽', ringAt('.tab:focus-visible'), [['패널', S.panel]]);
  add('F5 .panel-body:focus-visible 안쪽', ringAt('.panel-body:focus-visible'), [['패널', S.panel]]);
  add('F6 .tree-row:focus-visible 안쪽', ringAt('.tree-row:focus-visible'), [
    ['나무 줄', S.panel],
    ['나무 줄 올림', rowHover],
    ['나무 고른 줄', rowSel],
  ]);
  add('F7 .menu-item:focus-visible 안쪽 그림자 2px', fgOf('.menu-item:focus-visible', ['box-shadow']), [
    ['메뉴(카드)', S.card],
    ['초점 항목 바탕', bgOn('.menu-item:focus-visible', S.card)],
  ]);
  add('F8 .tree-search:focus-within 테두리 + 바깥 그림자 1px', fgOf('.tree-search:focus-within', ['box-shadow']), [
    ['패널(바깥)', S.panel],
    ['거르기 칸 안', bgOn('.tree-search', S.panel)],
  ]);
  add('F9 .panel-resizer:focus-visible::after 막대 2px(넓은 화면)', fgOf('.panel-resizer:focus-visible::after', ['background', 'background-color']), [
    ['3D 보기', S.view],
    ['패널', S.panel],
    ['패널 경계선', S.border],
  ]);
  add('F10 .panel-resizer:focus-visible 안쪽 바깥선(좁은 화면 시트)', fgOf('.panel-resizer:focus-visible', ['outline', 'outline-color'], NARROW), [
    ['3D 보기', S.view],
    ['패널', S.panel],
  ]);
  add('F11 .language-trigger:focus-visible', fgOf('.language-trigger:focus-visible', ['outline', 'outline-color']), [['제목 막대', S.bar]]);
  add('F12 .language-list button:focus-visible 안쪽', fgOf('.language-list button:focus-visible', ['outline', 'outline-color']), [
    ['언어 목록 초점 항목', bgOn('.language-list button:focus', bgOn('.language-list', S.view))],
  ]);
  // (나) 테두리·켬 표시 — 31
  add('B1 입력 칸 경계(.tree-search)', fgOf('.tree-search', ['border', 'border-color']), [
    ['칸 안', bgOn('.tree-search', S.panel)],
    ['패널', S.panel],
  ]);
  add('B1 입력 칸 경계(.dlg-input·.dlg-select)', fgOf('.dlg-input', ['border', 'border-color']), [['카드', S.card]]);
  const onTool = bgOn('.btn.on:not(:disabled)', S.tool);
  add('B2 켠 단추 테두리(.btn.on — aria-pressed)', fgOf('.btn.on:not(:disabled)', ['border', 'border-color']), [
    ['도구 막대', S.tool],
    ['패널', S.panel],
    ['켠 단추 바탕', onTool],
  ]);
  add('B3 고른 갈래 채움(.seg-btn.on — aria-pressed·고름)', fgOf('.seg-btn.on', ['background', 'background-color']), [
    ['카드', S.card],
    ['옆 단추 올림', bgOn('.seg-btn:hover', S.card)],
  ]);
  add('B4 방향 잠금 켬 테두리(.mb-btn.mb-lock.on)', fgOf('.mb-btn.mb-lock.on', ['border', 'border-color']), MB);
  add('B5 단면 막대 켠 아이콘 단추(안쪽 1px)', fgOf('.section-bar .icon-btn.on', ['box-shadow']), [
    ['단면 막대(카드)', S.card],
    ['켠 단추 바탕', bgOn('.section-bar .icon-btn.on', S.card)],
  ]);
  add('B6 고른 탭 밑줄 2px(.tab.active)', fgOf('.tab.active', ['border-bottom-color', 'border-bottom', 'border-color']), [['패널', S.panel]]);
  add('B7 나무 고른 줄 왼쪽 막대 3px(.tree-row.sel)', fgOf('.tree-row.sel', ['box-shadow']), [
    ['패널', S.panel],
    ['고른 줄 바탕', rowSel],
  ]);
  add('B8 몸체 일부만 고른 줄 막대 3px(.tree-row.part-sel)', fgOf('.tree-row.part-sel', ['box-shadow']), [
    ['패널', S.panel],
    ['나무 줄 올림', rowHover],
  ]);
  add('B9 이름 단추 고름 막대 2px(.link-btn.sel — 레이어·간섭 쌍·표현 PMI)', fgOf('.link-btn.sel', ['box-shadow']), [
    ['패널', S.panel],
    ['고른 이름 단추 바탕', bgOn('.link-btn.sel', S.panel)],
  ]);
  {
    // PMI 의미 표 고른 줄(pmiview.ts — 줄 .sel과 이름 단추 .sel이 함께): 단추 바탕은 고른 줄 안 규칙이 있으면 그것
    const semRow = bgOn('.vgrid-row.sel', S.panel);
    const semBtn = over(color(val(f, '.vgrid-row.sel .link-btn.sel', ['background', 'background-color']) ?? rule('.link-btn.sel', ['background', 'background-color']), T), semRow);
    add('B10 PMI 의미 표 고른 줄 안 고른 이름 단추 막대 2px', fgOf('.link-btn.sel', ['box-shadow']), [
      ['고른 줄 바탕', semRow],
      ['고른 줄 안 이름 단추 바탕', semBtn],
    ]);
  }
  add('B11 거르기 맞은 줄 점 6px', fgOf('.tree-row.match .tree-name::before', ['background', 'background-color']), [
    ['나무 줄', S.panel],
    ['나무 줄 올림', rowHover],
    ['나무 고른 줄', rowSel],
  ]);
  add('B12 확인 칸 켬(accent-color)', fgOf('label.check input', ['accent-color']), [
    ['패널', S.panel],
    ['카드', S.card],
  ]);
  add('B13 밀대(accent-color — 단면·분해 띠)', fgOf('.section-slider', ['accent-color']), [['카드', S.card]]);
  add('B14 좁은 화면 시트 손잡이 막대', fgOf('.panel-resizer::after', ['background', 'background-color'], NARROW), [['패널', S.panel]]);
  add('B15 진행 막대 채움', fgOf('.busy-fill', ['background', 'background-color']), [
    ['진행 막대 홈', bgOn('.busy-bar', S.card)],
    ['카드', S.card],
  ]);
  // (다) 아이콘·그림 — 25
  add('I1 아이콘 단추(.icon-btn)', fgOf('.icon-btn', ['color']), [
    ['제목 막대', S.bar],
    ['도구 막대', S.tool],
    ['패널', S.panel],
    ['카드', S.card],
  ]);
  add('I2 눈(.eye)', fgOf('.eye', ['color']), [
    ['나무 줄', S.panel],
    ['나무 고른 줄', rowSel],
  ]);
  add('I3 가린 눈(.eye.off)', fgOf('.eye.off', ['color']), [
    ['나무 줄', S.panel],
    ['나무 줄 올림', rowHover],
    ['나무 고른 줄', rowSel],
  ]);
  add('I4 몸체 표시(.twisty.body-mark)', fgOf('.twisty.body-mark', ['color']), [
    ['나무 줄', S.panel],
    ['나무 고른 줄', rowSel],
  ]);
  const toast = bgOn('.toast', S.view);
  for (const [sel, n] of [
    ['.toast > .icon', '알림'],
    ['.toast.warn > .icon', '경고 알림'],
    ['.toast.error > .icon', '오류 알림'],
  ] as const)
    add(`I5 ${n} 아이콘(${sel})`, fgOf(sel, ['color']), [['알림 카드', toast]]);
  add('I6 단면 막대 아이콘', fgOf('.section-bar > .icon', ['color']), [['단면 막대', bgOn('.section-bar', S.view)]]);
  add('I6 분해 띠 아이콘', fgOf('.explode-bar > .icon', ['color']), [['분해 띠', bgOn('.explode-bar', S.view)]]);
  add('I7 최근 문서 안내 아이콘(글 색)', fgOf('.recent-note', ['color']), [['최근 문서 카드', bgOn('.recent', S.app)]]);
  add('I7 시작 화면 안내 아이콘(글 색)', fgOf('.start-facts', ['color']), [['시작 화면', bgOn('.start', S.view)]]);
  {
    // 메뉴가 열리는 도구 단추의 ▾(테두리로 그린 세모 — 글 색 × 투명도): 켠 단추(단면·고르기 단위 — toolbar.ts)는 강조색 글
    const op = Number(rule('.toolbar .btn.has-menu::after', ['opacity']));
    const opOn = Number(val(f, '.toolbar .btn.on.has-menu::after', ['opacity']) ?? op);
    add('I8 메뉴 ▾(.toolbar .btn.has-menu::after)', fade(fgOf('.btn', ['color']), op), [
      ['도구 막대', S.tool],
      ['단추 올림', bgOn('.btn:hover:not(:disabled)', S.tool)],
    ]);
    add('I8 켠 메뉴 단추 ▾(단면·고르기 단위)', fade(fgOf('.btn.on:not(:disabled)', ['color']), opOn), [['켠 단추 바탕', onTool]]);
  }
  add('I9 단면 손잡이 점(.sh-dot — 카드 색 테두리)', fgOf('.section-handle .sh-dot', ['fill']), [
    ['3D 보기', S.view],
    ['검은 부품', BLACK],
    ['흰 부품', WHITE],
  ]);
  add('I10 정밀 조준 십자선(.aim-reticle)', fgOf('.aim-reticle', ['color']), [['3D 보기', S.view]]);
  return out;
}

describe('326차 (가)(나)(다) 초점 고리·테두리·켬 표시·아이콘 대비 — 네 꼴', () => {
  it('86쌍 × 밝은·어두운 테마 × 보통·대비 높이기 — 모두 3:1 넘음(켠 메뉴 단추 ▾·PMI 의미 표 고른 이름 단추 막대는 326차가 고침)', () => {
    const bad: string[] = [];
    for (const f of FORMS) {
      const ps = pairs(f);
      if (ps.length !== PAIRS_PER_THEME) bad.push(`${f.name}: 쌍 ${ps.length}(${PAIRS_PER_THEME}여야 — 새 쌍은 표와 이 수를 함께)`);
      for (const [id, what, fg, bg] of ps) {
        const r = contrast(over(fg, bg), bg);
        if (r < 3) bad.push(`${f.name} ${id} — ${what} ${r.toFixed(2)}:1`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── (라) 초점 고리 두께 ─────────────────────────

/** 보통 화면 초점 규칙(바깥선·그림자·막대를 두는 :focus 선택자) — 새 초점 규칙은 이 표에 판정과 함께 */
const RINGS: Record<string, string> = {
  ':focus-visible': '바깥선 2px·틈 1px — 모든 칸 기본',
  '.seg-btn:focus-visible': '안쪽(묶음이 둥근 모서리로 넘침을 자름)',
  '.seg-btn.on:focus-visible': '안쪽 · 채움 위 글 색',
  '.tab:focus-visible': '안쪽(탭 줄 가로 굴림)',
  '.panel-body:focus-visible': '안쪽',
  '.tree-row:focus-visible': '안쪽',
  '.menu-item:focus-visible': '바깥선 끔 + 안쪽 그림자 2px',
  '.tree-search:focus-within': '감싼 칸 테두리 1px + 바깥 그림자 1px',
  '.panel-resizer:focus-visible': '넓은 화면 바깥선 끔(막대) · 좁은 화면 안쪽 바깥선 2px',
  '.panel-resizer:focus-visible::after': '손잡이 막대 2px(넓은 화면 — 한 변)',
  '.language-trigger:focus-visible': '바깥선 2px',
  '.language-list button:focus-visible': '안쪽 바깥선 2px',
};

describe('326차 (라) 초점 고리 두께(2.4.13 AAA — 어기면 판단 거리)', () => {
  it('초점 규칙 = 표, 모든 고리 두께 2px 넘음, 판단 거리는 거르기 칸(3:1 바뀜 띠 1px)·넓은 화면 패널 손잡이(한 변 막대) 둘뿐', () => {
    const bad: string[] = [];
    const found = new Set<string>();
    for (const b of BLOCKS) {
      if (isForced(b.media) || b.media === '@media print') continue;
      for (const s of b.sels)
        if (/:focus/.test(s) && b.decl.some(([p]) => /^outline/.test(p) || p === 'box-shadow' || (s.endsWith('::after') && p.startsWith('background')))) found.add(s);
    }
    const want = Object.keys(RINGS).sort();
    if (JSON.stringify([...found].sort()) !== JSON.stringify(want)) bad.push(`초점 규칙: ${JSON.stringify([...found].sort())}`);
    const N = FORMS[0]!;
    /** 그림자 펼침(색 바로 앞 길이) */
    const spread = (v: string | undefined): number => Number(/(?:^|\s)([\d.]+)px\s+var\(/.exec(v ?? '')?.[1] ?? NaN);
    // [고리, 두께 px, 3:1 넘게 바뀌는 띠 px, 둘레 전체인지]
    const thick: [string, number, number, boolean][] = [];
    const outline = px(val(N, ':focus-visible', ['outline', 'outline-width']));
    thick.push([':focus-visible(안쪽 고리 다섯 · 언어 단추 둘도 같은 두께)', outline, outline, true]);
    for (const s of ['.language-trigger:focus-visible', '.language-list button:focus-visible']) thick.push([s, px(val(N, s, ['outline', 'outline-width'])), px(val(N, s, ['outline', 'outline-width'])), true]);
    const menu = spread(val(N, '.menu-item:focus-visible', ['box-shadow']));
    thick.push(['.menu-item:focus-visible', menu, menu, true]);
    {
      // 거르기 칸: 감싼 칸 테두리 색이 입력 경계 → 강조색으로 바뀌는 띠는 두 테마 모두 3:1 밑이라 3:1 넘게 바뀌는 띠는 바깥 그림자뿐
      const border = px(val(N, '.tree-search', ['border', 'border-width']));
      const sh = spread(val(N, '.tree-search:focus-within', ['box-shadow']));
      const swap = Math.min(...[FORMS[0]!, FORMS[1]!].map((f) => {
        const T = tokens(f);
        return contrast(colorIn(val(f, '.tree-search', ['border'])!, T), colorIn(val(f, '.tree-search:focus-within', ['border-color'])!, T));
      }));
      thick.push(['.tree-search:focus-within', border + sh, swap >= 3 ? border + sh : sh, true]);
    }
    thick.push(['.panel-resizer:focus-visible::after(넓은 화면)', px(val(N, '.panel-resizer::after', ['width'])), px(val(N, '.panel-resizer::after', ['width'])), false]);
    {
      const narrow = px(val(N, '.panel-resizer:focus-visible', ['outline', 'outline-width'], NARROW));
      thick.push(['.panel-resizer:focus-visible(좁은 화면)', narrow, narrow, true]);
    }
    for (const [n, w] of thick) if (!(w >= 2)) bad.push(`${n}: 두께 ${w}px(2px 밑)`);
    const judge = thick.filter(([, , band, all]) => band < 2 || !all).map(([n, , band, all]) => `${n} ${all ? `3:1 바뀜 띠 ${band}px` : '한 변'}`);
    if (JSON.stringify(judge) !== JSON.stringify(['.tree-search:focus-within 3:1 바뀜 띠 1px', '.panel-resizer:focus-visible::after(넓은 화면) 한 변'])) bad.push(`판단 거리: ${judge.join(' | ')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 강제 색 ─────────────────────────

const SYS = /^(?:Canvas|CanvasText|Highlight|HighlightText|GrayText|ButtonText|ButtonFace|ButtonBorder|LinkText|Mark|MarkText|AccentColor|AccentColorText)$/;
const FORCED_BLOCKS = BLOCKS.filter((b) => isForced(b.media));
const fval = (sel: string, props: string[]): string | undefined => {
  let v: string | undefined;
  for (const b of FORCED_BLOCKS) if (b.sels.includes(sel)) for (const [p, x] of b.decl) if (props.includes(p)) v = x;
  return v;
};
const lastWord = (v: string | undefined): string => (v ?? '').trim().split(/\s+/).pop() ?? '';

describe('326차 강제 색(forced-colors: active) — 시스템 색 짝', () => {
  it('강제 색 덩이 색은 모두 시스템 색, 강제 색을 끈 켬 단추의 초점 고리는 시스템 색, 그림자·막대로만 보이던 초점·켬·고름은 시스템 색 규칙', () => {
    const bad: string[] = [];
    for (const b of FORCED_BLOCKS)
      for (const [p, v] of b.decl) if (/color|background|border|outline|fill|stroke/.test(p) && /var\(|#|rgb|color-mix/.test(v)) bad.push(`${b.sels.join(', ')} { ${p}: ${v} } — 시스템 색 아님`);
    // 강제 색을 끈 칸(forced-color-adjust: none — 켬 단추)은 초점 바깥선 색도 작성자 색이 그대로라 시스템 색으로
    // 566차: 견주기 갈래의 색 견본(.cmp-key)은 누르는 칸이 아니라 뺀다(색을 끄면 3D의 색과 짝지을 수 없다 — 갈래 이름이 곁에 있다)
    const off = FORCED_BLOCKS.filter((b) => b.decl.some(([p, v]) => p === 'forced-color-adjust' && v === 'none')).flatMap((b) => b.sels.filter((s) => !s.includes('::') && s !== '.cmp-key'));
    if (off.length !== 5) bad.push(`강제 색을 끈 켬 단추 ${off.length}(다섯이어야 — 558차 여러 면 고르기까지): ${off.join(', ')}`);
    for (const s of off) if (!SYS.test(lastWord(fval(`${s}:focus-visible`, ['outline', 'outline-color'])))) bad.push(`${s}:focus-visible 강제 색 초점 고리 색 없음`);
    // 바깥선이 아닌 초점(안쪽 그림자·막대·감싼 칸 테두리) — 강제 색은 그림자를 지운다 → 2px 시스템 색 바깥선
    for (const s of ['.menu-item:focus-visible', '.panel-resizer:focus-visible', '.tree-search:focus-within']) {
      const o = fval(s, ['outline']);
      if (!(px(o) >= 2) || !SYS.test(lastWord(o))) bad.push(`${s}: 강제 색 바깥선 ${o ?? '없음'}`);
    }
    // 바탕·안쪽 그림자로만 보이던 켬·고름·점(보통 색 — 위 (나) 표)은 강제 색에서 시스템 색 테두리·채움
    for (const s of ['.btn.on:not(:disabled)', '.seg-btn.on', '.mb-btn.mb-lock.on', '.mb-btn.mb-many.on', '.section-bar .icon-btn.on', '.tab.active', '.tree-row.sel', '.tree-row.part-sel', '.vgrid-row.sel', '.link-btn.sel', '.tree-row.match .tree-name::before', '.busy-fill']) {
      const has = FORCED_BLOCKS.some((b) => b.sels.includes(s) && b.decl.some(([, v]) => v.split(/\s+/).some((w) => SYS.test(w))));
      if (!has) bad.push(`${s}: 강제 색 규칙 없음`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── (바) 고친 규칙·보통 화면 그대로 ─────────────────────────

describe('326차 (바) 고친 두 규칙 — 어긴 자리만', () => {
  it('켠 메뉴 단추 ▾만 투명도 1(끈 단추 ▾ 0.6 그대로), PMI 의미 표 고른 줄 안 고른 이름 단추만 바탕 투명(다른 고른 이름 단추는 옅은 강조 바탕 그대로)', () => {
    const N = FORMS[0]!;
    const plain = (sel: string): boolean => BLOCKS.some((b) => b.media === null && b.sels.includes(sel));
    expect([
      val(N, '.toolbar .btn.on.has-menu::after', ['opacity']),
      val(N, '.toolbar .btn.has-menu::after', ['opacity']),
      val(N, '.vgrid-row.sel .link-btn.sel', ['background', 'background-color']),
      val(N, '.link-btn.sel', ['background', 'background-color']),
      plain('.toolbar .btn.on.has-menu::after') && plain('.vgrid-row.sel .link-btn.sel'),
    ]).toEqual(['1', '0.6', 'transparent', 'var(--accent-soft)', true]);
  });
});
