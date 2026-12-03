/**
 * 312차(재발 막기): 보기 접근성 설정 견딤 — 휴대폰 사용자가 켜 두는 대비 높이기(prefers-contrast: more)·투명도 줄이기(prefers-reduced-transparency: reduce)·
 * 색 반전(inverted-colors: inverted)·데이터 절약(Save-Data·prefers-reduced-data)에서 화면이 읽히고 뜻이 맞는지(NC 301·SKP 315차와 같은 주제). 리드가 적어 둔 기준:
 * (가) 흐린 글·자리 글·끈 단추 글·테두리·초점 표시가 보통 설정에서 WCAG 1.4.3(글 4.5:1)·1.4.11(그림·테두리 3:1)을 넘는지 두 테마에서 셈 — 못 넘으면 대비 높이기
 * 덩이에서만 올린다, (나) 반투명 바탕이 3D 장면(보기 바탕·검은 부품·흰 부품) 위 글 대비를 떨어뜨리면 투명도 줄이기 덩이에서 불투명 바탕으로, (다) 반전 때 뜻,
 * (라) 앞질러 받는 것(판단만 — 310차 오프라인 미리 담기는 그대로), (마) 강제 색은 55차 규칙(a11ymedia·theme295), (바) 보통 설정 화면은 그대로 — 새 미디어 덩이만
 * (강제 색 덩이 앞).
 * 312차 판정: (가) 글·테두리·초점 쌍 138(테마마다 69)이 보통 설정에서 모두 기준을 넘어 대비 높이기 덩이를 두지 않는다 — 기준 밑은 WCAG 예외인 끈 단추 글
 * (opacity 0.4·0.42)과 보조 표시인 단면 손잡이 뒤 화살표(0.45 — 손잡이는 점과 앞 화살표로 알아봄)뿐이고 이 시험의 표와 같아야 한다.
 * (나) 끌어 놓기 안내(.drop-hint — 강조색 12% 반투명, 모형을 연 채 파일을 끌면 3D 장면 위)의 글이 검은 부품 위 3.10:1(밝게)·흰 부품 위 1.83:1(어둡게)이라
 * 투명도 줄이기 덩이에서 불투명(강조 12% + 카드 — 옅은 강조 카드 바탕)으로 고쳤다. 측정 띠(카드 94%)는 가장 나쁜 장면 위에서도 글 5.02:1 넘음.
 * JS가 이 네 설정을 읽는 자리는 0이라 실제 앱(matchMedia 가짜)은 돌리지 않는다 — 소스 글(styles.css 규칙·토큰 대비 셈, app.ts 3D 보기 자식 차례)만.
 * 시험마다 어긴 것 목록 전체를 메시지로 낸다. styles.css·src·index.html·tools/sw-source.mjs를 소스 글로 읽는다(ci-guard 12·17번 — 그 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('src/app/styles.css');
/** src 아래 .ts 전부(저장소 기준 경로) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

// ───────────────────────── 스타일시트 규칙·색 ─────────────────────────

type Block = { media: string | null; sels: string[]; decl: [string, string][] };
/** 규칙(주석 뺌 — 감싼 @media 머리·선택자 낱낱·선언 — focusobscured240 꼴) */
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

type Setting = 'normal' | 'more' | 'reduce';
/** 그 설정에서 맞는 미디어 머리(화면 — 인쇄·강제 색·좁은 화면 덩이는 셈 밖) */
const MEDIA: Record<Setting, (m: string | null) => boolean> = {
  normal: (m) => m === null || m === '@media screen',
  more: (m) => m === null || m === '@media screen' || /^@media \(prefers-contrast: more\)$/.test(m),
  reduce: (m) => m === null || m === '@media screen' || /^@media \(prefers-reduced-transparency: reduce\)$/.test(m),
};
/** 그 설정에서 그 선택자가 둔 선언 값(뒤 규칙이 앞을 덮는다) */
function val(s: Setting, sel: string, props: string[]): string | undefined {
  let v: string | undefined;
  for (const b of BLOCKS) if (MEDIA[s](b.media) && b.sels.includes(sel)) for (const [p, x] of b.decl) if (props.includes(p)) v = x;
  return v;
}
/** 테마 토큰(그 설정의 :root·어두운 테마 덩이 — 대비 높이기 덩이가 있으면 그것도) */
function tokens(s: Setting, dark: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const want of dark ? [':root', ":root[data-theme='dark']"] : [':root'])
    for (const b of BLOCKS) if (MEDIA[s](b.media) && b.sels.includes(want)) for (const [p, x] of b.decl) if (p.startsWith('--')) out[p] = x;
  return out;
}

type Rgba = [number, number, number, number];
/** CSS 색 글(#rrggbb·rgba()·transparent·var(--x)·color-mix(in srgb, A p%, B)) → [r, g, b, a] */
function color(s: string, T: Record<string, string>): Rgba {
  const t = s.trim();
  const v = /^var\((--[\w-]+)\)$/.exec(t);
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

// ───────────────────────── (가) 대비 높이기 ─────────────────────────

/** 쌍: [무리, 글, 앞 색, 바탕, 기준] — 앞 색이 반투명이면 바탕에 섞는다 */
type Pair = [grp: string, what: string, fg: Rgba, bg: Rgba, need: number];
function pairs(s: Setting, dark: boolean): Pair[] {
  const T = tokens(s, dark);
  const c = (k: string): Rgba => color(T[k] ?? '', T);
  const S: Record<string, Rgba> = { app: c('--bg-app'), bar: c('--bg-bar'), tool: c('--bg-tool'), panel: c('--bg-panel'), input: c('--bg-input'), card: c('--card'), view: c('--bg-view') };
  for (const [k, top, under] of [
    ['hoverCard', '--bg-hover', 'card'],
    ['hoverPanel', '--bg-hover', 'panel'],
    ['softPanel', '--accent-soft', 'panel'],
    ['softTool', '--accent-soft', 'tool'],
    ['softBar', '--accent-soft', 'bar'],
    ['softCard', '--accent-soft', 'card'],
  ] as const)
    S[k] = over(c(top), S[under]!);
  const PLAIN = ['app', 'bar', 'tool', 'panel', 'input', 'card', 'view', 'hoverCard', 'hoverPanel'];
  const SOFT = ['softPanel', 'softTool', 'softBar', 'softCard'];
  const STILL = PLAIN.slice(0, 7);
  const out: Pair[] = [];
  const add = (grp: string, fg: string, bgs: string[], need: number) => {
    for (const b of bgs) out.push([grp, `${fg} on ${b}`, c(fg), S[b]!, need]);
  };
  add('T1 본문 글', '--text', [...PLAIN, ...SOFT], 4.5);
  add('T2 흐린 글', '--text-dim', [...PLAIN, 'softPanel'], 4.5);
  add('T3 옅은 글(자리 글·도움말·표 머리·끈 줄)', '--text-faint', STILL, 4.5);
  add('T4 강조색 글', '--accent-fg', [...PLAIN, ...SOFT], 4.5);
  out.push(['T5 채움 위 글', '--accent-text on --accent-fill', c('--accent-text'), c('--accent-fill'), 4.5]);
  out.push(['T6 처음 화면 오류 글', '--danger on app', c('--danger'), S.app!, 4.5]);
  add('N1 입력 칸 경계', '--border-input', STILL, 3);
  add('N2 초점 테두리', '--accent', STILL, 3);
  add('N3 채움', '--accent-fill', ['bar', 'tool', 'panel', 'card', 'view'], 3);
  out.push(['N4 진행 막대 채움', '--accent on border-soft', c('--accent'), over(c('--border-soft'), S.card!), 3]);
  out.push(['N5 조준 십자선', '--aim on view', c('--aim'), S.view!, 3]);
  for (const k of ['--v3d-axis-x', '--v3d-axis-y', '--v3d-axis-z']) out.push(['N6 좌표축 글자', `${k} on view`, c(k), S.view!, 4.5]);
  // 끈 단추(opacity가 글·바탕을 함께 흐림 — WCAG 1.4.3 예외: 끈 UI 요소) — 투명도는 규칙에서 읽는다
  const op = (sel: string): number => Number(val(s, sel, ['opacity']) ?? NaN);
  for (const b of ['bar', 'tool', 'panel', 'card']) out.push(['D 끈 단추 글(예외)', `.btn:disabled --text on ${b}`, fade(c('--text'), op('.btn:disabled')), S[b]!, 4.5]);
  out.push(['D 끈 단추 글(예외)', '.menu-item:disabled --text on card', fade(c('--text'), op('.menu-item:disabled')), S.card!, 4.5]);
  {
    const a = op('.mb-btn:disabled');
    const bg = over(fade(S.input!, a), S.card!);
    out.push(['D 끈 단추 글(예외)', '.mb-btn:disabled --text on input', over(fade(c('--text'), a), S.card!), bg, 4.5]);
  }
  // 보조 표시: 메뉴 단추 ▾(글 색 0.6), 단면 손잡이 뒤 화살표(강조색 0.45 — 3D 장면 위)
  for (const b of ['bar', 'tool']) out.push(['A 보조 표시', `.has-menu::after on ${b}`, fade(c('--text'), Number(val(s, '.toolbar .btn.has-menu::after', ['opacity']))), S[b]!, 3]);
  for (const [n, b] of [['view', S.view!], ['black', BLACK], ['white', WHITE]] as const)
    out.push(['A 보조 표시', `.sh-arrow.back on ${n}`, fade(c('--accent'), Number(val(s, '.section-handle .sh-arrow.back', ['opacity']))), b, 3]);
  return out;
}
const below = (s: Setting, dark: boolean): string[] =>
  pairs(s, dark)
    .map(([g, w, fg, bg, need]) => [g, w, contrast(over(fg, bg), bg), need] as const)
    .filter(([, , r, need]) => r < need)
    .map(([g, w, r]) => `${dark ? 'dark' : 'light'} ${g} ${w} ${r.toFixed(2)}`);

/** 기준 밑인 줄(어김 아님 — 예외·보조 표시): 끈 단추 글 6, 단면 손잡이 뒤 화살표 3 — 테마마다 */
const KNOWN_BELOW = /^(?:light|dark) (?:D 끈 단추 글\(예외\)|A 보조 표시 \.sh-arrow\.back on )/;

describe('312차 (가) 대비 높이기(prefers-contrast: more)', () => {
  it('두 테마의 글·테두리·초점 쌍(테마마다 69)은 보통 설정에서 모두 기준을 넘고, 기준 밑은 WCAG 예외(끈 단추 글)·보조 표시(단면 손잡이 뒤 화살표)뿐 — 대비 높이기 설정도 같다', () => {
    const bad: string[] = [];
    for (const s of ['normal', 'more'] as const)
      for (const dark of [false, true]) {
        const ps = pairs(s, dark);
        if (ps.filter(([g]) => /^[TN]/.test(g)).length !== 69) bad.push(`${s} ${dark ? 'dark' : 'light'} 글·테두리·초점 쌍 ${ps.filter(([g]) => /^[TN]/.test(g)).length}(69여야)`);
        const b = below(s, dark);
        for (const x of b) if (!KNOWN_BELOW.test(x)) bad.push(`${s} ${x} — 기준 밑(대비 높이기 덩이에서만 올린다)`);
        if (b.length !== 9) bad.push(`${s} ${dark ? 'dark' : 'light'} 기준 밑 ${b.length}줄(예외 6·보조 3 = 9여야): ${b.join(' | ')}`);
      }
    // 예외 근거: 끈 단추 셋은 :disabled 규칙의 opacity(글을 따로 흐리지 않음), 뒤 화살표는 손잡이 SVG의 둘째 화살표(앞 화살표·점은 불투명)
    for (const sel of ['.btn:disabled', '.menu-item:disabled', '.mb-btn:disabled']) if (!(Number(val('normal', sel, ['opacity'])) < 1)) bad.push(`${sel} opacity 없음`);
    if (!/<path class="sh-arrow" d="[^"]+"\/><path class="sh-arrow back" d="[^"]+"\/>/.test(read('src/app/sectionbar.ts'))) bad.push('sectionbar.ts 손잡이 앞·뒤 화살표 줄 없음');
    if (val('normal', '.section-handle .sh-arrow', ['opacity']) !== undefined) bad.push('앞 화살표가 흐려짐');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── (나) 투명도 줄이기 ─────────────────────────

/** 3D 보기 위에 뜨는 칸(app.ts 3D 보기 자식 — 위 띠 묶음은 그 안 띠 둘)과 그 위 글: [선택자, 글 [이름, 앞 색 토큰, 글 위 겹 바탕 토큰 | null, 기준][]] */
const OVER_SCENE: [sel: string, texts: [name: string, fg: string, layer: string | null, need: number][]][] = [
  ['.start', [['시작 화면 글', '--text', null, 4.5]]],
  // 여는 중 덮개: 덮개 자체에는 글이 없고 글은 불투명 카드(.busy-card) 안
  ['.busy', []],
  ['.busy-card', [['여는 중 글', '--text-dim', null, 4.5]]],
  [
    '.drop-hint',
    [
      ['끌어 놓기 안내 글(16px 600 — 큰 글 아님)', '--accent-fg', null, 4.5],
      ['올림 아이콘', '--accent-fg', null, 3],
    ],
  ],
  ['.section-bar', [['단면 막대 글', '--text-dim', null, 4.5]]],
  ['.explode-bar', [['분해 띠 글', '--text-dim', null, 4.5]]],
  ['.iso-bar', [['격리 띠 글', '--text-dim', null, 4.5]]],
  [
    '.measure-bar',
    [
      ['측정 값', '--text', null, 4.5],
      ['측정 풀이·갈래 단추', '--text-dim', null, 4.5],
      ['붙잡을 점 종류(옅은 강조 바탕)', '--text', '--accent-soft', 4.5],
      ['초점 테두리', '--accent', null, 3],
    ],
  ],
  ['.toast', [['알림 글', '--text', null, 4.5]]],
];

/** 그 설정에서 3D 장면(보기 바탕·검은·흰 부품) 위 가장 나쁜 대비가 기준 밑인 글 */
function sceneBelow(s: Setting): string[] {
  const out: string[] = [];
  for (const dark of [false, true]) {
    const T = tokens(s, dark);
    const c = (k: string): Rgba => color(T[k] ?? '', T);
    for (const [sel, texts] of OVER_SCENE) {
      const bgText = val(s, sel, ['background', 'background-color']);
      if (!bgText) {
        out.push(`${sel} 바탕 없음`);
        continue;
      }
      const bg = color(bgText, T);
      for (const [n, scene] of [['view', c('--bg-view')], ['black', BLACK], ['white', WHITE]] as const) {
        const under = over(bg, scene);
        for (const [name, fg, layer, need] of texts) {
          const b = layer ? over(c(layer), under) : under;
          const r = contrast(over(c(fg), b), b);
          if (r < need) out.push(`${dark ? 'dark' : 'light'} ${sel} ${name} on ${n} ${r.toFixed(2)}`);
        }
      }
    }
  }
  return out;
}

describe('312차 (나) 투명도 줄이기(prefers-reduced-transparency: reduce)', () => {
  it('3D 보기 위 칸의 글은 투명도 줄이기에서 가장 나쁜 장면 색(보기 바탕·검은·흰 부품) 위에서도 기준을 넘는다 — 끌어 놓기 안내는 불투명 바탕', () => {
    const bad: string[] = [];
    // 표가 3D 보기 자식 전부인지(새 칸이 생기면 표에): app.ts 3D 보기 자식 차례와 위 띠 묶음 안 띠 둘
    const app = read('src/app/app.ts');
    const kids = /\n {4}this\.viewEl = h\('section', \{ class: 'view', 'aria-label': '3D 보기' \}, ([^;]*)\);/.exec(app)?.[1]?.split(',').map((x) => x.trim());
    // 329차: 알림 칸은 측정 띠 앞(보이는 위아래 차례 — navorder329), 칸 목록은 그대로
    if (JSON.stringify(kids) !== JSON.stringify(['this.hostEl', 'this.aimLayer', 'this.startEl', 'this.busyEl', 'this.dropEl', 'topBars', 'this.toasts', 'this.measureBar'])) bad.push(`3D 보기 자식: ${JSON.stringify(kids)}`);
    if (!app.includes("const topBars = h('div', { class: 'top-bars' }, this.explodeBar, this.isoBar);")) bad.push('위 띠 묶음 줄 없음');
    if (!app.includes("this.dropEl = h('div', { class: 'drop-hint', hidden: true, 'aria-hidden': 'true' }, h('div', {}, icon('upload', 40), h('p', {}, '놓으면 STEP 파일을 엽니다')));")) bad.push('끌어 놓기 안내 줄 없음');
    for (const x of sceneBelow('reduce')) bad.push(`투명도 줄이기: ${x}`);
    // 투명도 줄이기 덩이의 바탕은 모두 불투명, 덩이는 바탕만 바꾼다(자리·크기 그대로)
    for (const b of BLOCKS.filter((x) => x.media === '@media (prefers-reduced-transparency: reduce)'))
      for (const [p, v] of b.decl) {
        if (p !== 'background' && p !== 'background-color') bad.push(`투명도 줄이기 덩이 ${b.sels.join(', ')}: ${p}(바탕 밖)`);
        for (const dark of [false, true]) if (color(v, tokens('reduce', dark))[3] < 1) bad.push(`투명도 줄이기 덩이 ${b.sels.join(', ')} 바탕 반투명(${dark ? 'dark' : 'light'})`);
      }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(바) 보통 설정 화면은 그대로 — 끌어 놓기 안내는 강조색 12% 물들임(모형이 비침), 측정 띠는 카드 94%; 보통 설정에서 장면 위 기준 밑은 끌어 놓기 안내 셋뿐(투명도 줄이기가 고침)', () => {
    expect([val('normal', '.drop-hint', ['background']), val('normal', '.measure-bar', ['background'])]).toEqual([
      'color-mix(in srgb, var(--accent) 12%, transparent)',
      'color-mix(in srgb, var(--card) 94%, transparent)',
    ]);
    expect(sceneBelow('normal')).toEqual(['light .drop-hint 끌어 놓기 안내 글(16px 600 — 큰 글 아님) on black 3.10', 'dark .drop-hint 끌어 놓기 안내 글(16px 600 — 큰 글 아님) on white 1.83', 'dark .drop-hint 올림 아이콘 on white 1.83']);
  });
});

// ───────────────────────── (다)(라)(마) ─────────────────────────

describe('312차 (다) 색 반전·(라) 데이터 절약·(마) 강제 색 차례', () => {
  it('JS는 네 설정을 읽지 않고(CSS만), 반전 다시 뒤집기·앞질러 받는 태그·웹 글꼴이 없으며, 새 덩이는 움직임 줄이기 뒤·강제 색 앞(파일 끝 강제 색 → 인쇄 그대로)', () => {
    const bad: string[] = [];
    // JS가 읽는 곳 0(색 미디어 질의는 theme295 표 — 시스템 어두움 하나)
    for (const f of tsFiles('src')) if (/prefers-contrast|prefers-reduced-transparency|inverted-colors|prefers-reduced-data|saveData|Save-Data/.test(read(f))) bad.push(`${f}: 접근성 설정을 JS가 읽음`);
    // (다) 다시 뒤집기 덩이 없음 — 스마트 반전이 캔버스를 뒤집는지 몰라(NC 301 판단) 실기 확인 거리
    if (/inverted-colors|filter:\s*invert/.test(CSS)) bad.push('styles.css 반전 덩이·invert 필터(312차 판단: 넣지 않음 — 실기 확인 거리)');
    // (라) 앞질러 받는 태그·웹 글꼴 0, 미리 담기(310차 오프라인)는 그대로 — 데이터 절약에서 줄일지는 사용자 결정 거리
    if (/modulepreload|rel="prefetch"|rel="preload"|preconnect/.test(read('index.html'))) bad.push('index.html 앞질러 받는 태그');
    if (/@font-face|url\(/.test(CSS)) bad.push('styles.css 웹 글꼴·바깥 그림');
    if (!read('tools/sw-source.mjs').includes("c.addAll(PRECACHE.map((u) => new Request(new URL(u, self.registration.scope), { cache: 'reload' })))")) bad.push('sw-source 미리 담기 줄이 바뀜(310차 오프라인 — 312차는 그대로)');
    // (마)(바) 덩이 차례: 움직임 줄이기 → 투명도 줄이기 → 강제 색 → 강제 색 좁은 화면 → 인쇄(끝)
    const at = ['@media (prefers-reduced-motion: reduce) {', '@media (prefers-reduced-transparency: reduce) {', '@media (forced-colors: active) {', '@media (forced-colors: active) and (max-width: 759.98px) {', '@media print {'].map((h) => [h, CSS.indexOf(h)] as const);
    if (at.some(([, i], k) => i < 0 || (k > 0 && i < at[k - 1]![1]))) bad.push(`덩이 차례: ${at.map(([h, i]) => `${h} ${i}`).join(' · ')}`);
    if (CSS.split('@media (prefers-reduced-transparency: reduce) {').length !== 2) bad.push('투명도 줄이기 덩이가 하나가 아님');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
