/**
 * 330차(긴 글 읽기 꼴 감사 — WCAG 1.4.8 시각적 표현, AAA라 어김이 아닌 판단 거리 · NC 319차와 같은 주제) + CI 시간 제한 끊김 드러내기.
 * (A) 앱이 보여 주는 글 덩이마다 넓은 화면(1920px — 패널은 기본 폭 --panel-w)에서 한 줄 최대 길이를 em으로 어림한다: 그 칸의 최대 너비
 *     (max-width·min(…)·패널 폭에서 안쪽 여백·테두리·아이콘·틈을 뺀 것) ÷ 글자 크기와, 글이 정해져 있으면 다섯 언어 가운데 가장 긴 글
 *     (라틴 0.5em·한글/한자/가나 1em) 가운데 짧은 쪽. 40em 넘으면 판단 거리 「줄 김」, 60em 넘으면 고칠 거리(그 칸만 max-width: 40em).
 *     여러 줄 글 덩이의 줄 간격 1.5 밑은 판단 거리(1.3 밑이면 고칠 거리), 문단 사이 틈이 줄 높이(px)의 1.5배 밑이면 판단 거리(앱 기본 줄 간격·문단 틈은 사용자 결정 거리),
 *     text-align: justify 0, 글 덩이에 white-space: nowrap·pre 0, 글 칸 너비는 max-width·min()(글자 키움 200%에서 가로로 밀리지 않게).
 *     소스 글(src/app/styles.css · index.html 첫 화면 소개 style · 글 원문)을 읽는 정적 셈 — 앱을 띄우지 않는다. 표를 고정하고 기준 밖을 어긴 것 목록 전체로 단언.
 * (B) 작업 timeout-minutes에 닿아 끊긴 main 배포도 결론이 cancelled라 PR 휴대폰 검사의 「Note a failed main deploy」(failure·timed_out·startup_failure만 셈)에 묻혔다
 *     (329차 곁 발견 — NC 318차). cancelled일 때만 그 실행의 작업 목록을 한 번 더 받아 build·test 조각·deploy가 그 작업 제한에 30초 안으로 닿았으면 경고·요약 한 줄(NC 319차 꼴):
 *     제한 값이 deploy.yml 작업 timeout-minutes와 같은지 견주고, 단계 셸을 가짜 gh로 돌려 갈래마다 본다(ci-guard 26번 — 요약은 이 시험이 만든 임시 폴더 안 파일).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

type Rule = { media: string; sels: string[]; decl: Record<string, string> };

/** 주석을 뺀 CSS를 규칙 목록으로(@media 안 규칙은 그 머리와 함께) */
function parse(css: string): Rule[] {
  const out: Rule[] = [];
  const walk = (s: string, media: string): void => {
    let i = 0;
    for (;;) {
      const open = s.indexOf('{', i);
      if (open < 0) return;
      const head = s.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < s.length && depth) {
        if (s[j] === '{') depth++;
        else if (s[j] === '}') depth--;
        j++;
      }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(body, head);
      else {
        const decl: Record<string, string> = {};
        for (const d of body.split(';')) {
          const k = d.indexOf(':');
          if (k > 0) decl[d.slice(0, k).trim()] = d.slice(k + 1).trim();
        }
        out.push({ media, sels: head.split(',').map((x) => x.trim().replace(/\s+/g, ' ')), decl });
      }
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return out;
}

const APP = parse(read('src/app/styles.css'));
const INDEX = read('index.html');
const BOOT = parse(/<style>([\s\S]*?)<\/style>/.exec(INDEX)?.[1] ?? '');
const APP_TS = read('src/app/app.ts');
const MEASURE_TS = read('src/app/measure.ts');
const LOCALES = ['en', 'ja', 'zh-CN', 'de'].map((l) => JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>);

/** 넓은 화면 값(미디어 밖 규칙 — 같은 선택자가 여럿이면 뒤 것), 없으면 undefined */
const opt = (rules: Rule[], sel: string, prop: string): string | undefined => {
  let v: string | undefined;
  for (const r of rules) if (!r.media && r.sels.includes(sel) && r.decl[prop] !== undefined) v = r.decl[prop];
  return v;
};
const get = (rules: Rule[], sel: string, prop: string): string => {
  const v = opt(rules, sel, prop);
  if (v === undefined) throw new Error(`${sel} { ${prop} } 없음`);
  return v;
};
/** 값 안 첫 px 수(min(560px, …)·1px solid …) */
const px = (v: string): number => {
  const m = /(\d+(?:\.\d+)?)px/.exec(v);
  if (!m) throw new Error(`px 없음: ${v}`);
  return Number(m[1]);
};
/** padding·margin 줄임 꼴의 [위, 오른쪽 + 왼쪽] */
const sides = (v: string): [number, number] => {
  const n = v.split(/\s+/).map((x) => (x === '0' ? 0 : px(x)));
  const top = n[0] ?? 0;
  const right = n[1] ?? top;
  return [top, right + (n[3] ?? right)];
};
const sideX = (v: string): number => sides(v)[1];
const top = (v: string): number => sides(v)[0];

/** 글 길이(em): 한글·한자·가나·전각 1, 그 밖 0.5 */
const isWide = (n: number): boolean =>
  (n >= 0x1100 && n <= 0x11ff) || (n >= 0x3000 && n <= 0x30ff) || (n >= 0x3130 && n <= 0x318f) || (n >= 0x3400 && n <= 0x4dbf) || (n >= 0x4e00 && n <= 0x9fff) || (n >= 0xac00 && n <= 0xd7a3) || (n >= 0xff00 && n <= 0xffef);
const em = (s: string): number => [...s].reduce((a, c) => a + (isWide(c.codePointAt(0) ?? 0) ? 1 : 0.5), 0);
/** 다섯 언어 가운데 가장 긴 글(번역이 없으면 원문) */
const longest = (ko: string): number => Math.max(em(ko), ...LOCALES.map((d) => em(d[ko] ?? ko)));

// 글 원문(앱 코드·첫 화면 소개) — 코드 꼴이 바뀌어 못 찾으면 아래 셈이 실패한다
const LEAD = /h\('p', \{ class: 'lead' \}, '([^']+)'\)/.exec(APP_TS)?.[1] ?? '';
const FACTS = [...APP_TS.matchAll(/h\('li', \{[^}]*\}, icon\('\w+', (\d+)\), h\('span', \{[^}]*\}, '([^']+)'\)\)/g)];
// 332차: 최근 문서 카드 안내 문단 둘(이 브라우저에만 남음 · 브라우저가 지우면 사라짐 — 같은 칸·같은 아이콘 크기) — 문단 틈은 .recent-note 위 바깥 여백
const NOTES = [...APP_TS.matchAll(/h\('p', \{ class: 'recent-note' \}, icon\('(?:lock|info)', (\d+)\), h\('span', \{\}, '([^']+)'\)\)/g)];
const NOTE = NOTES[0];
const TOAST_ICON = Number(/class: `toast \$\{kind\}`[^\n]*?icon\(kind === 'info' \? 'info' : 'warn', (\d+)\)/.exec(APP_TS)?.[1]);
const BOOT_P = [...INDEX.matchAll(/<p>([^<]+?)<\/p>/g)].map((m) => m[1]!.replace(/\s+/g, ' ').trim());
/** 측정 띠 안내(두 점·면·여러 개·개체 — 손가락 기기 꼴 포함; 패널 아래 띠 안내는 패널 폭) */
const HINTS = ['measureHint', 'faceHint', 'multiHint', 'entityHint'].flatMap((f) =>
  [...(new RegExp(`export function ${f}\\([^)]*\\): string \\{([\\s\\S]*?)\\n\\}`).exec(MEASURE_TS)?.[1] ?? '').matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]!),
);
const PANEL_MAX = Number(/export const PANEL_MAX = (\d+);/.exec(read('src/app/resize.ts'))?.[1]);

const BASE = /(\d+)px\/([\d.]+)/.exec(get(APP, 'html', 'font')) ?? ['', '0', '0'];
const [FS, LH] = [Number(BASE[1]), Number(BASE[2])];
const lh = (sel: string): number => Number(opt(APP, sel, 'line-height') ?? LH);
const border = (sel: string): number => 2 * px(get(APP, sel, 'border'));
const CARD = px(get(APP, '.start-card', 'max-width'));
const PANEL = px(get(APP, ':root', '--panel-w')) - px(get(APP, '.panel', 'border-left'));
const DLG = px(get(APP, '.dlg', 'width')) - border('.dlg') - sideX(get(APP, '.dlg-body', 'padding'));
const DLG_GAP = px(get(APP, '.dlg-body', 'gap'));
const HINT = px(get(APP, '.hint', 'font-size'));
const BOOT_FONT = /(\d+)px\/([\d.]+)/.exec(get(BOOT, '.boot', 'font')) ?? ['', '0', '0'];

interface Block {
  name: string;
  /** 글 칸 최대 너비(px) — Infinity면 max-content(글 길이까지) */
  box: number;
  font: number;
  lh: number;
  /** 문단 사이 틈(px — 겹치는 바깥 여백은 하나, grid 틈은 여백과 더함), 한 문단이면 null */
  gap: number | null;
  /** 정해진 글(원문 — 다섯 언어 가운데 가장 긴 것으로 셈) */
  texts?: string[];
}

const BLOCKS: Block[] = [
  // 앱이 준비되기 전(그리고 스크립트가 없을 때) 보이는 소개 — 문단 바깥 여백은 정한 값이 없어 브라우저 기본 1em
  { name: '첫 화면 소개 .boot', box: px(get(BOOT, '.boot', 'max-width')) - sideX(get(BOOT, '.boot', 'padding')), font: Number(BOOT_FONT[1]), lh: Number(BOOT_FONT[2]), gap: Number(BOOT_FONT[1]), texts: BOOT_P },
  { name: '시작 화면 소개 .lead', box: CARD, font: FS, lh: lh('.start-card .lead'), gap: null, texts: [LEAD] },
  {
    name: '시작 화면 알림 줄 .start-facts li',
    box: CARD - sideX(get(APP, '.start-facts', 'padding')) - Number(FACTS[0]?.[1]) - px(get(APP, '.start-facts li', 'gap')),
    font: FS,
    lh: lh('.start-facts li'),
    gap: top(get(APP, '.start-facts li', 'margin')),
    texts: FACTS.map((m) => m[2]!),
  },
  {
    name: '최근 문서 안내 .recent-note',
    box: CARD - sideX(get(APP, '.recent', 'padding')) - border('.recent') - sideX(get(APP, '.recent-note', 'margin')) - Number(NOTE?.[1]) - px(get(APP, '.recent-note', 'gap')),
    font: px(get(APP, '.recent-note', 'font-size')),
    lh: lh('.recent-note'),
    gap: NOTES.length > 1 ? top(get(APP, '.recent-note', 'margin')) : null,
    texts: NOTES.map((m) => m[2]!),
  },
  { name: '시작 화면 오류 .start-error', box: CARD - sideX(get(APP, '.start-error', 'padding')) - border('.start-error'), font: FS, lh: lh('.start-error'), gap: null },
  {
    name: '알림 글 .toast span',
    box: px(get(APP, '.toasts', 'width')) - sideX(get(APP, '.toast', 'padding')) - border('.toast') - TOAST_ICON - 2 * px(get(APP, '.toast', 'gap')) - px(get(APP, '.icon-btn', 'width')),
    font: FS,
    lh: lh('.toast span'),
    gap: null,
  },
  // 측정 띠는 max-content(넓은 화면 3D 보기 폭까지) — 줄마다 따로인 한 줄 글이라 글 길이가 곧 줄 길이
  { name: '측정 띠 안내 .mb-hint', box: Infinity, font: px(get(APP, '.mb-hint', 'font-size')), lh: lh('.mb-text'), gap: null, texts: HINTS },
  { name: '대화 상자 본문 .dlg-body p', box: DLG, font: FS, lh: LH, gap: DLG_GAP },
  { name: '대화 상자 밑 안내 .dlg-hint', box: DLG, font: px(get(APP, '.dlg-hint', 'font-size')), lh: lh('.dlg-hint'), gap: null },
  { name: '대화 상자 끝 안내 .dlg-body .hint', box: DLG, font: HINT, lh: lh('.hint'), gap: DLG_GAP + 2 * top(get(APP, '.hint', 'margin')) },
  { name: '패널 도움 글 .hint', box: PANEL - sideX(get(APP, '.prop-group', 'padding')), font: HINT, lh: lh('.hint'), gap: top(get(APP, '.hint', 'margin')) },
  { name: '패널 빈 칸 글 .empty', box: PANEL - sideX(get(APP, '.empty', 'padding')), font: px(get(APP, '.empty', 'font-size')), lh: lh('.empty'), gap: null },
  {
    name: '정보 탭 경고 목록 .warn-list li',
    box: PANEL - sideX(get(APP, '.prop-group', 'padding')) - sideX(get(APP, '.warn-list', 'padding')),
    font: FS,
    lh: lh('.warn-list li'),
    gap: top(get(APP, '.warn-list li', 'margin')),
  },
  { name: '패널 아래 띠 .panel-foot', box: PANEL - sideX(get(APP, '.panel-foot', 'padding')), font: px(get(APP, '.panel-foot', 'font-size')), lh: lh('.panel-foot'), gap: null },
];

/** 글 덩이에 든 class(white-space를 보는 규칙 고르기) */
const TOKENS = ['boot', 'lead', 'start-facts', 'recent-note', 'start-error', 'toast', 'mb-text', 'mb-hint', 'dlg-body', 'dlg-hint', 'hint', 'empty', 'warn-list', 'panel-foot'];

const fx = (n: number, d: number): string => n.toFixed(d);
const line = (b: Block): number => Math.min(b.box / b.font, b.texts?.length ? Math.max(...b.texts.map(longest)) : Infinity);
const row = (b: Block): string =>
  `${b.name}: ${fx(line(b), 1)}em(칸 ${Number.isFinite(b.box) ? `${fx(b.box / b.font, 1)}em` : '글 길이'}) · 줄 간격 ${b.lh} · 문단 틈 ${b.gap === null ? '-' : fx(b.gap / (b.lh * b.font), 2)}`;

describe('330차 (A) 긴 글 읽기 꼴(소스 CSS·글 원문 정적 셈)', () => {
  it('글 원문을 찾는다(시작 화면 소개·알림 줄 넷·최근 문서 안내 둘(332차)·첫 화면 소개 두 문단·측정 띠 안내 열넷·알림 아이콘·패널 최대 폭)', () => {
    expect([!!LEAD, FACTS.length, NOTES.length, BOOT_P.length, HINTS.length, TOAST_ICON, PANEL_MAX]).toEqual([true, 4, 2, 2, 14, 16, 720]);
  });

  it('글 덩이 표(넓은 화면 1920px — 한 줄 em·줄 간격·문단 틈 ÷ 줄 높이)를 고정한다', () => {
    expect(BLOCKS.map(row)).toEqual([
      '첫 화면 소개 .boot: 48.0em(칸 48.0em) · 줄 간격 1.7 · 문단 틈 0.59',
      '시작 화면 소개 .lead: 40.0em(칸 47.7em) · 줄 간격 1.45 · 문단 틈 -',
      '시작 화면 알림 줄 .start-facts li: 45.8em(칸 45.8em) · 줄 간격 1.45 · 문단 틈 0.32',
      '최근 문서 안내 .recent-note: 47.2em(칸 47.2em) · 줄 간격 1.45 · 문단 틈 0.34',
      '시작 화면 오류 .start-error: 45.7em(칸 45.7em) · 줄 간격 1.45 · 문단 틈 -',
      '알림 글 .toast span: 36.9em(칸 36.9em) · 줄 간격 1.45 · 문단 틈 -',
      '측정 띠 안내 .mb-hint: 48.5em(칸 글 길이) · 줄 간격 1.3 · 문단 틈 -',
      '대화 상자 본문 .dlg-body p: 29.7em(칸 29.7em) · 줄 간격 1.45 · 문단 틈 0.64',
      '대화 상자 밑 안내 .dlg-hint: 32.2em(칸 32.2em) · 줄 간격 1.45 · 문단 틈 -',
      '대화 상자 끝 안내 .dlg-body .hint: 32.2em(칸 32.2em) · 줄 간격 1.45 · 문단 틈 1.38',
      '패널 도움 글 .hint: 24.9em(칸 24.9em) · 줄 간격 1.45 · 문단 틈 0.34',
      '패널 빈 칸 글 .empty: 24.6em(칸 24.6em) · 줄 간격 1.45 · 문단 틈 -',
      '정보 탭 경고 목록 .warn-list li: 21.6em(칸 21.6em) · 줄 간격 1.45 · 문단 틈 0.16',
      '패널 아래 띠 .panel-foot: 24.9em(칸 24.9em) · 줄 간격 1.55 · 문단 틈 -',
    ]);
  });

  it('60em 넘는 글 칸 0 · 줄 간격 1.3 밑 0(사용자가 가장 넓힌 패널 포함) — 40em 넘음 다섯은 판단 거리 「줄 김」', () => {
    const bad: string[] = [];
    for (const b of BLOCKS) {
      if (line(b) > 60) bad.push(`${b.name}: 한 줄 ${fx(line(b), 1)}em > 60em — 그 칸만 max-width: 40em`);
      if (b.lh < 1.3) bad.push(`${b.name}: 줄 간격 ${b.lh} < 1.3`);
    }
    // 패널은 사용자가 끌어 넓힐 수 있다(resize.ts PANEL_MAX — 1920px의 70vw보다 작음): 그때 도움 글도 60em 안
    const widest = (PANEL_MAX - px(get(APP, '.panel', 'border-left')) - sideX(get(APP, '.prop-group', 'padding'))) / HINT;
    if (!(widest <= 60)) bad.push(`가장 넓힌 패널의 도움 글 ${fx(widest, 1)}em > 60em`);
    const long = BLOCKS.filter((b) => line(b) > 40).map((b) => b.name);
    expect([bad, long, fx(widest, 2)], bad.join('\n')).toEqual([
      [],
      ['첫 화면 소개 .boot', '시작 화면 알림 줄 .start-facts li', '최근 문서 안내 .recent-note', '시작 화면 오류 .start-error', '측정 띠 안내 .mb-hint'],
      '58.25',
    ]);
  });

  it('text-align: justify 0 · 글 덩이에 white-space: nowrap·pre 0 · 글 칸 너비는 max-width·min()이라 글자 키움 200%에서 가로로 밀리지 않는다', () => {
    const bad: string[] = [];
    for (const [where, rules] of [
      ['styles.css', APP],
      ['index.html', BOOT],
    ] as const)
      for (const r of rules) {
        if (/justify/.test(r.decl['text-align'] ?? '') || r.decl['text-justify'] !== undefined) bad.push(`${where} ${r.sels.join(', ')}: 양쪽 맞춤`);
        const ws = r.decl['white-space'] ?? '';
        if (/^(?:nowrap|pre)$/.test(ws) && r.sels.some((s) => TOKENS.some((t) => new RegExp(`\\.${t}(?![\\w-])`).test(s)))) bad.push(`${where} ${r.sels.join(', ')}: white-space ${ws}`);
      }
    for (const [rules, sel] of [
      [BOOT, '.boot'],
      [APP, '.start-card'],
      [APP, '.toasts'],
      [APP, '.dlg'],
      [APP, '.panel'],
    ] as const) {
      const w = opt(rules, sel, 'width');
      if (w !== undefined && w !== '100%' && !w.startsWith('min(')) bad.push(`${sel}: width ${w} — 고정 폭`);
      if ((w === undefined || w === '100%') && !/^\d+px$/.test(opt(rules, sel, 'max-width') ?? '')) bad.push(`${sel}: max-width 없음`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

const temps: string[] = [];
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

describe('330차 (B) 작업 시간 제한으로 끊긴 main 배포 드러내기(워크플로 글·단계 셸)', () => {
  const wf = (f: string): string => read(`.github/workflows/${f}`);
  const job = (f: string, name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(wf(f))?.[1] ?? '';
  const note =
    job('mobile-validation.yml', 'browser-check')
      .split(/\n(?=\s*- (?:name|uses):)/)
      .find((s) => s.includes('- name: Note a failed main deploy')) ?? '';

  it('cancelled 갈래의 작업 제한(분)은 deploy.yml 작업 timeout-minutes 되풀이이고, 작업 목록은 한 곳에서만 받는다(continue-on-error·1분 끊기 그대로)', () => {
    const lim = (name: string): string => /^ {4}timeout-minutes: (\d+)$/m.exec(job('deploy.yml', name))?.[1] ?? '없음';
    const got = [...note.matchAll(/^\s*(build|"test \("\*|deploy)\) lim=(\d+) ;;$/gm)].map((m) => `${m[1]} ${m[2]}`);
    expect([got, (note.match(/gh run view/g) ?? []).length, note.includes('continue-on-error: true'), note.includes('timeout-minutes: 1')]).toEqual([
      [`build ${lim('build')}`, `"test ("* ${lim('test')}`, `deploy ${lim('deploy')}`],
      1,
      true,
      true,
    ]);
  });

  it('단계 셸(가짜 gh): failure는 전처럼 경고, cancelled는 build·test 조각·deploy가 제한에 30초 안으로 닿았을 때만 경고·요약 — 그룹 취소·작업 목록 실패·성공은 요약 없음, 성공·실패는 작업 목록을 받지 않는다', () => {
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(note)?.[1]?.replace(/^ {10}/gm, '') ?? '';
    const dir = mkdtempSync(join(tmpdir(), 'step-deploynote330-'));
    temps.push(dir);
    writeFileSync(join(dir, 'step.sh'), script);
    writeFileSync(
      join(dir, 'gh'),
      [
        '#!/bin/sh',
        'echo "$1 $2 $3" >> "$CALLS"',
        'case "$1 $2" in',
        `  "run list") printf '%s\\t%s\\t%s\\n' "$FAKE_C" abcdef12 https://github.com/o/r/actions/runs/123 ;;`,
        `  "run view") [ -z "$FAKE_VIEW_FAIL" ] || exit 1; printf '%s\\n' "$FAKE_JOBS" ;;`,
        '  *) exit 2 ;;',
        'esac',
        '',
      ].join('\n'),
      { mode: 0o755 },
    );
    let n = 0;
    const sh = (fake: Record<string, string>): string => {
      const sum = join(dir, `summary-${n}`);
      const calls = join(dir, `calls-${n++}`);
      writeFileSync(sum, '');
      writeFileSync(calls, '');
      const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'o/r', GITHUB_STEP_SUMMARY: sum, CALLS: calls, FAKE_C: 'success', FAKE_JOBS: '', ...fake };
      const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
      const warn = /::warning title=([^:]+)::/.exec(r.stdout ?? '')?.[1] ?? '-';
      return [r.status, warn, readFileSync(sum, 'utf8').trim() || '-', readFileSync(calls, 'utf8').trim().split('\n').join(', ')].join(' | ');
    };
    const jobs = (...l: [string, number][]): string => l.map(([k, s]) => `${k}\t${s}`).join('\n');
    const RUN = 'https://github.com/o/r/actions/runs/123';
    expect(
      [
        sh({}),
        sh({ FAKE_C: 'failure' }),
        // 잇단 병합이 앞 배포를 끊은 그룹 취소(작업 모두 짧음 — baseline-reports는 제한에 닿아도 셈 밖: 배포를 깨지 않는 작업)
        sh({ FAKE_C: 'cancelled', FAKE_JOBS: jobs(['build', 18], ['test (1/5)', 6], ['deploy', 44], ['baseline-reports', 1200]) }),
        sh({ FAKE_C: 'cancelled', FAKE_JOBS: jobs(['build', 18], ['test (2/5)', 880], ['test (3/5)', 40], ['deploy', 0]) }),
        sh({ FAKE_C: 'cancelled', FAKE_JOBS: jobs(['build', 30], ['test (1/5)', 9], ['deploy', 2105]) }),
        // 경계: 제한 − 30초는 닿음, 그보다 1초 짧으면 아님
        sh({ FAKE_C: 'cancelled', FAKE_JOBS: jobs(['build', 570]) }),
        sh({ FAKE_C: 'cancelled', FAKE_JOBS: jobs(['build', 569]) }),
        sh({ FAKE_C: 'cancelled', FAKE_VIEW_FAIL: '1' }),
      ],
      note,
    ).toEqual([
      '0 | - | - | run list --repo',
      `0 | Main deploy failed | Main deploy abcdef12 ended with failure, so the site still serves the build before it. Re-run it: ${RUN} | run list --repo`,
      '0 | - | - | run list --repo, run view 123',
      `0 | Main deploy timed out | Main deploy abcdef12 was cancelled at a job time limit: test (2/5) 880s of 15 min. Check the site and re-run it: ${RUN} | run list --repo, run view 123`,
      `0 | Main deploy timed out | Main deploy abcdef12 was cancelled at a job time limit: deploy 2105s of 35 min. Check the site and re-run it: ${RUN} | run list --repo, run view 123`,
      `0 | Main deploy timed out | Main deploy abcdef12 was cancelled at a job time limit: build 570s of 10 min. Check the site and re-run it: ${RUN} | run list --repo, run view 123`,
      '0 | - | - | run list --repo, run view 123',
      '0 | - | - | run list --repo, run view 123',
    ]);
  });
});
