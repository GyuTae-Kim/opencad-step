import { describe, expect, it } from 'vitest';
import { baseName, isStepName, OPEN_REFUSED, parseStartQuery, STEP_ACCEPT, stemName, withoutOnceParams } from '../../src/app/files';
import { fmtCount, fmtNum, fmtPercent, fmtPt, formatBytes, formatMs, stageLabel } from '../../src/app/format';
import { VIEW_KEYS, viewKeyOf } from 'opencad-viewer3d/viewkeys';
import { controlOf, isTextTarget, routeKey, VIEW_MENU } from '../../src/app/keys';
import { readStoredTheme, resolveTheme, THEME_KEY, writeStoredTheme } from '../../src/app/theme';

describe('크기·시간·수 글', () => {
  it('formatBytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(23_263)).toBe('22.7 KB');
    expect(formatBytes(150 * 1024)).toBe('150 KB');
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5.5 MB');
    expect(formatBytes(3 * 1024 ** 3)).toBe('3 GB');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(NaN)).toBe('—');
  });

  it('formatMs', () => {
    expect(formatMs(0)).toBe('0 ms');
    expect(formatMs(850.4)).toBe('850 ms');
    expect(formatMs(1250)).toBe('1.25초');
    expect(formatMs(12_340)).toBe('12.3초');
    expect(formatMs(125_000)).toBe('2분 5초');
    expect(formatMs(120_000)).toBe('2분');
    expect(formatMs(Infinity)).toBe('—');
  });

  it('fmtNum·fmtCount·fmtPt·fmtPercent', () => {
    expect(fmtNum(1234.56789)).toBe('1,234.568');
    expect(fmtNum(-0.0001)).toBe('0');
    expect(fmtNum(2, 1)).toBe('2');
    expect(fmtNum(undefined)).toBe('—');
    expect(fmtCount(1234567.4)).toBe('1,234,567');
    expect(fmtCount(null)).toBe('—');
    expect(fmtPt([1, 2.5, -3])).toBe('1, 2.5, -3');
    expect(fmtPt([1, 2])).toBe('—');
    expect(fmtPercent(0.426)).toBe('43%');
    expect(fmtPercent(2)).toBe('100%');
    expect(fmtPercent(NaN)).toBe('0%');
  });

  it('stageLabel', () => {
    expect(stageLabel('삼각화')).toBe('곡면 삼각화 중');
    expect(stageLabel('읽기')).toBe('파일 읽는 중');
    expect(stageLabel('새 단계')).toBe('새 단계 중');
    expect(stageLabel('')).toBe('읽는 중');
  });
});

describe('파일 이름·주소 인자', () => {
  it('isStepName·STEP_ACCEPT(대소문자)', () => {
    expect(isStepName('a.stp')).toBe(true);
    expect(isStepName('A.STEP')).toBe(true);
    expect(isStepName('x.P21')).toBe(true);
    expect(isStepName('x.stpz')).toBe(false);
    expect(isStepName('x.dxf')).toBe(false);
    expect(STEP_ACCEPT).toBe('.stp,.step,.p21,.STP,.STEP,.P21');
  });

  it('baseName·stemName', () => {
    expect(baseName('/models/%ED%95%80.stp?x=1#h')).toBe('핀.stp');
    expect(baseName('C:\\work\\part.step')).toBe('part.step');
    expect(baseName('/bad/%E0%A4%A.stp')).toBe('%E0%A4%A.stp');
    expect(stemName('part.v2.step')).toBe('part.v2');
    expect(stemName('.hidden')).toBe('.hidden');
    // 523차: 문서 이름은 파일 이름 — 주소로 읽지 않고(「#」 · 「?」 뒤를 떼지 않고 %를 풀지 않음), STEP · 압축 STEP 확장자는 함께 뗀다(STL 변환 쪽 저장 이름과 같다)
    const names = ['Bracket#2.step', 'a?b.stp', 'My%20Part.stp', '50%25.p21', 'a.stp.gz', 'A.STEP.GZ', 'a.p21.gz', 'a.stpZ', 'a.zip', 'a.step.zip', 'C:\\w\\핀.stp', 'a.stp \u200b', 'a.stp.gz\u200b', '.stp', 'x.dxf'];
    expect(names.map(stemName)).toEqual(['Bracket#2', 'a?b', 'My%20Part', '50%25', 'a', 'A', 'a', 'a', 'a', 'a.step', '핀', 'a', 'a', '', 'x']);
  });

  it('parseStartQuery: ?sample, ?open은 같은 사이트 그대로·다른 사이트 https는 사이트 이름(확인 창)·그 밖은 까닭 글(opencad-site-kit/open-url)', () => {
    const page = 'https://gyutae-kim.github.io/opencad-step/?open=x';
    expect(parseStartQuery('?sample', page)).toEqual({ open: null, openSite: null, openPage: null, openError: null, sample: true, recent: null, shareError: null });
    expect(parseStartQuery('?open=models/a.stp', page).open).toBe('https://gyutae-kim.github.io/opencad-step/models/a.stp');
    expect(parseStartQuery('?open=/x/b.step', page).open).toBe('https://gyutae-kim.github.io/x/b.step');
    expect(parseStartQuery('?open=//gyutae-kim.github.io/a.stp', page)).toMatchObject({ open: 'https://gyutae-kim.github.io/a.stp', openSite: null });
    // 다른 사이트 https: 받아들이되 사이트 이름을 두어 앱이 받기 전에 묻는다
    expect(parseStartQuery('?open=https://files.example/a.stp', page)).toMatchObject({ open: 'https://files.example/a.stp', openSite: 'files.example', openPage: 'https://files.example/a.stp', openError: null });
    // GitHub 파일 쪽 주소: 받는 곳은 원본 파일 주소(사이트 이름도 그쪽), 링크에 적힌 쪽 주소는 「원래 주소 열기」로
    expect(parseStartQuery('?open=https://github.com/o/r/blob/main/a.stp', page)).toMatchObject({ openPage: 'https://github.com/o/r/blob/main/a.stp', openError: null });
    expect(parseStartQuery('?open=http://files.example/a.stp', page)).toMatchObject({ open: null, openSite: null, openError: OPEN_REFUSED.insecure });
    expect(parseStartQuery('?open=javascript:alert(1)', page)).toMatchObject({ open: null, openError: OPEN_REFUSED.scheme });
    // 302차: 빈 ?open=은 없음이 아니라 까닭 글(openlink302)
    expect(parseStartQuery('?open=', page)).toEqual({ open: null, openSite: null, openPage: null, openError: '?open 주소가 비어 있습니다.', sample: false, recent: null, shareError: null });
    // 공유 받기(서비스 워커가 보낸 한 번짜리 인자)
    expect(parseStartQuery('?recent=a.stp%3A12', page).recent).toBe('a.stp:12');
    expect(parseStartQuery('?share-error=too-big', page).shareError).toBe('too-big');
    expect(withoutOnceParams('https://x.test/app/?recent=a&sample&share-error=x#view=sel:0')).toBe('/app/?sample=#view=sel:0');
    // 다른 사이트 파일 열기를 취소하면 ?open만 지운다
    expect(withoutOnceParams('https://x.test/app/en/?open=https%3A%2F%2Ff.example%2Fa.stp&sample#view=sel:0', ['open'])).toBe('/app/en/?sample=#view=sel:0');
  });
});

describe('키 규칙', () => {
  it('표준 뷰 메뉴의 키 글은 코어 VIEW_KEYS에서', () => {
    expect(VIEW_MENU).toHaveLength(10);
    for (const [k, v] of Object.entries(VIEW_KEYS)) expect(viewKeyOf(v)).toBe(k);
    expect(viewKeyOf('top')).toBe('5');
    expect(viewKeyOf('nwIso')).toBeUndefined();
    expect(VIEW_MENU.filter((v) => viewKeyOf(v))).toHaveLength(Object.keys(VIEW_KEYS).length);
  });

  it('routeKey: 뷰어 키는 코어(handleKey)로, F7·Esc·Ctrl+O는 앱이', () => {
    expect(routeKey({ key: 'f', hasDoc: true })).toBe('viewer');
    expect(routeKey({ key: '5', hasDoc: true })).toBe('viewer');
    expect(routeKey({ key: '8', hasDoc: true })).toBe('viewer'); // 처리 여부는 코어가 정한다
    expect(routeKey({ key: 'F7', hasDoc: true })).toBe('grid');
    expect(routeKey({ key: 'Escape', hasDoc: true })).toBe('escape');
    expect(routeKey({ key: 'Escape', hasDoc: false })).toBe('escape');
    expect(routeKey({ key: 'f', hasDoc: false })).toBeNull();
    expect(routeKey({ key: 'F7', hasDoc: false })).toBeNull();
    expect(routeKey({ key: 'f', hasDoc: true, inText: true })).toBeNull();
    expect(routeKey({ key: 'Escape', hasDoc: true, inText: true })).toBeNull();
    expect(routeKey({ key: 'f', hasDoc: true, ctrl: true })).toBeNull();
    expect(routeKey({ key: '1', hasDoc: true, alt: true })).toBeNull();
    expect(routeKey({ key: 'o', ctrl: true })).toBe('open');
    expect(routeKey({ key: 'O', meta: true })).toBe('open');
    expect(routeKey({ key: 'o', ctrl: true, alt: true })).toBeNull();
    expect(routeKey({ key: 'o', ctrl: true, inText: true })).toBeNull();
    // 분해 손질 한 단계 되돌리기(35차): Ctrl/⌘+Z — Alt·글 칸·문서 없음은 아니다
    expect(routeKey({ key: 'z', ctrl: true, hasDoc: true })).toBe('undo');
    expect(routeKey({ key: 'Z', meta: true, hasDoc: true })).toBe('undo');
    expect(routeKey({ key: 'z', ctrl: true, alt: true, hasDoc: true })).toBeNull();
    expect(routeKey({ key: 'z', ctrl: true, hasDoc: true, inText: true })).toBeNull();
    expect(routeKey({ key: 'z', ctrl: true })).toBeNull();
    expect(routeKey({ key: 'z', hasDoc: true })).toBe('viewer');
    // 다시 하기(38차): Ctrl/⌘+Shift+Z(Shift를 누르면 key가 대문자인 브라우저도), Windows 꼴 Ctrl+Y — ⌘+Y(브라우저 방문 기록)·Ctrl+Shift+Y·Alt·글 칸·문서 없음은 아니다
    expect(routeKey({ key: 'z', ctrl: true, shift: true, hasDoc: true })).toBe('redo');
    expect(routeKey({ key: 'Z', ctrl: true, shift: true, hasDoc: true })).toBe('redo');
    expect(routeKey({ key: 'Z', meta: true, shift: true, hasDoc: true })).toBe('redo');
    expect(routeKey({ key: 'y', ctrl: true, hasDoc: true })).toBe('redo');
    expect(routeKey({ key: 'Y', ctrl: true, hasDoc: true })).toBe('redo');
    expect(routeKey({ key: 'y', meta: true, hasDoc: true })).toBeNull();
    expect(routeKey({ key: 'y', ctrl: true, shift: true, hasDoc: true })).toBeNull();
    expect(routeKey({ key: 'Z', ctrl: true, shift: true, alt: true, hasDoc: true })).toBeNull();
    expect(routeKey({ key: 'Z', ctrl: true, shift: true, hasDoc: true, inText: true })).toBeNull();
    expect(routeKey({ key: 'Z', ctrl: true, shift: true })).toBeNull();
    expect(routeKey({ key: 'y', ctrl: true })).toBeNull();
    expect(routeKey({ key: 'y', hasDoc: true })).toBe('viewer');
  });

  it('routeKey: 밀대·라디오에 초점이 있으면 그 칸이 쓰는 키(Home·End·Page·화살표)는 뷰어·홈 뷰로 보내지 않는다', () => {
    for (const key of ['Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(routeKey({ key, hasDoc: true, control: 'range' })).toBeNull();
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(routeKey({ key, hasDoc: true, control: 'radio' })).toBeNull();
    expect(routeKey({ key: 'Home', hasDoc: true, control: 'radio' })).toBe('home');
    expect(routeKey({ key: 'Home', hasDoc: true })).toBe('home');
    expect(routeKey({ key: 'ArrowLeft', hasDoc: true })).toBe('viewer');
    // 다른 키는 그대로(밀대에서 H·Esc 등)
    expect(routeKey({ key: 'h', hasDoc: true, control: 'range' })).toBe('hide');
    expect(routeKey({ key: 'Escape', hasDoc: true, control: 'range' })).toBe('escape');
    const el = (tagName: string, type?: string) => ({ tagName, type }) as unknown as EventTarget;
    expect(controlOf(el('INPUT', 'range'))).toBe('range');
    expect(controlOf(el('INPUT', 'RADIO'))).toBe('radio');
    expect(controlOf(el('INPUT', 'checkbox'))).toBeNull();
    expect(controlOf(el('BUTTON'))).toBeNull();
    expect(controlOf(null)).toBeNull();
  });

  it('153차 routeKey·controlOf: 초점이 탭 본문(role=tabpanel — Tab 멈춤 스크롤 영역) 자체면 굴리는 키(Home·End·Page·화살표)는 본문 것', () => {
    const withRole = (role: string | null, tagName = 'DIV') => ({ tagName, getAttribute: (n: string) => (n === 'role' ? role : null) }) as unknown as EventTarget;
    const body = withRole('tabpanel');
    expect(controlOf(body)).toBe('scroll');
    for (const key of ['Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(routeKey({ key, hasDoc: true, control: controlOf(body) }), key).toBeNull();
    // 본문이 쓰지 않는 키는 그대로 앱 것(H 숨기기·I 격리·Esc·F7), Space는 코어가 받지 않아 기본 동작(굴리기) 그대로
    expect(routeKey({ key: 'h', hasDoc: true, control: controlOf(body) })).toBe('hide');
    expect(routeKey({ key: 'I', hasDoc: true, control: controlOf(body) })).toBe('isolate');
    expect(routeKey({ key: 'Escape', hasDoc: true, control: controlOf(body) })).toBe('escape');
    expect(routeKey({ key: 'F7', hasDoc: true, control: controlOf(body) })).toBe('grid');
    expect(routeKey({ key: ' ', hasDoc: true, control: controlOf(body) })).toBe('viewer');
    // 본문 안 칸·다른 역할(나무 줄·단추)·역할 없는 칸은 그대로 — Home은 홈 뷰
    for (const t of [withRole('treeitem'), withRole('tab', 'BUTTON'), withRole(null), withRole(null, 'BUTTON')]) {
      expect(controlOf(t)).toBeNull();
      expect(routeKey({ key: 'Home', hasDoc: true, control: controlOf(t) })).toBe('home');
    }
  });

  it('154차 routeKey: 모달 대화 상자가 열린 동안(modal) 앱 글쇠는 모두 받지 않고 Esc만 대화 상자 닫기(Esc 차례의 첫 칸)로', () => {
    // 뒤의 3D 보기·고르기·문서를 바꾸던 글쇠(H 숨기기·I 격리·Home 홈 뷰·F7 격자·F·1~7 표준 뷰·Shift 방향 잠금·화살표)와 대화 상자 칸이 쓰는 키(Enter·Tab·Space)
    for (const key of ['h', 'I', 'Home', 'F7', 'f', '1', '7', 'Shift', 'ArrowLeft', 'ArrowDown', 'Enter', 'Tab', ' ', 'End']) expect(routeKey({ key, hasDoc: true, modal: true }), key).toBeNull();
    // 파일 열기·분해 손질 되돌리기·다시 하기
    expect(routeKey({ key: 'o', ctrl: true, modal: true })).toBeNull();
    expect(routeKey({ key: 'O', meta: true, hasDoc: true, modal: true })).toBeNull();
    expect(routeKey({ key: 'z', ctrl: true, hasDoc: true, modal: true })).toBeNull();
    expect(routeKey({ key: 'Z', meta: true, shift: true, hasDoc: true, modal: true })).toBeNull();
    expect(routeKey({ key: 'y', ctrl: true, hasDoc: true, modal: true })).toBeNull();
    // Esc는 그대로 앱의 대화 상자 닫기(문서가 없어도) — 글 칸·수식 글쇠와 함께면 전처럼 받지 않는다
    expect(routeKey({ key: 'Escape', hasDoc: true, modal: true })).toBe('escape');
    expect(routeKey({ key: 'Escape', modal: true })).toBe('escape');
    expect(routeKey({ key: 'Escape', hasDoc: true, modal: true, inText: true })).toBeNull();
    expect(routeKey({ key: 'Escape', hasDoc: true, modal: true, ctrl: true })).toBeNull();
    // 닫힌 뒤(modal 거짓)는 전과 같다
    expect(routeKey({ key: 'h', hasDoc: true, modal: false })).toBe('hide');
    expect(routeKey({ key: 'Home', hasDoc: true, modal: false })).toBe('home');
    expect(routeKey({ key: 'o', ctrl: true, modal: false })).toBe('open');
  });

  it('158차 routeKey·controlOf: 초점이 메뉴 항목(menuitem·menuitemradio·menuitemcheckbox)이면 Ctrl·⌘·Alt 없는 키는 메뉴 것 — 앱 글쇠(H·I·F·1~7·F7 등)로 보내지 않는다', () => {
    const withRole = (role: string | null, tagName = 'BUTTON') => ({ tagName, getAttribute: (n: string) => (n === 'role' ? role : null) }) as unknown as EventTarget;
    for (const role of ['menuitem', 'menuitemradio', 'menuitemcheckbox']) {
      const t = withRole(role);
      expect(controlOf(t), role).toBe('menu');
      // 전에는 메뉴를 연 채 숨기기·격리·전체 보기·표준 뷰·격자·홈 뷰·코어 방향 잠금(Shift)으로 갔다
      for (const key of ['h', 'H', 'i', 'I', 'f', 'F', '1', '7', 'F7', 'Home', 'End', 'ArrowLeft', 'Enter', ' ', 'Tab', 'Shift'])
        expect(routeKey({ key, shift: key === 'H' || key === 'Shift', hasDoc: true, control: controlOf(t) }), `${role} ${key}`).toBeNull();
      // Esc는 그대로 Esc 차례(메뉴가 문서 캡처에서 먼저 닫아 창 키에 오지 않음), 수식 글쇠 명령은 메뉴가 쓰지 않는 키라 그대로 앱 것
      expect(routeKey({ key: 'Escape', hasDoc: true, control: controlOf(t) })).toBe('escape');
      expect(routeKey({ key: 'o', ctrl: true, control: controlOf(t) })).toBe('open');
      expect(routeKey({ key: 'z', meta: true, hasDoc: true, control: controlOf(t) })).toBe('undo');
      expect(routeKey({ key: 'y', ctrl: true, hasDoc: true, control: controlOf(t) })).toBe('redo');
    }
    // 글자를 스스로 쓰지 않는 위젯(나무 줄 — 글자로 찾기 없음, 탭·라디오·도구 막대 버튼·그냥 버튼)은 그대로 앱 단축키
    for (const t of [withRole('treeitem', 'DIV'), withRole('tab'), withRole('radio'), withRole(null)]) {
      expect(controlOf(t)).toBeNull();
      expect(routeKey({ key: 'h', hasDoc: true, control: controlOf(t) })).toBe('hide');
      expect(routeKey({ key: '1', hasDoc: true, control: controlOf(t) })).toBe('viewer');
    }
  });

  it('isTextTarget', () => {
    const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, isContentEditable: false, ...extra }) as unknown as EventTarget;
    expect(isTextTarget(el('INPUT', { type: 'text' }))).toBe(true);
    expect(isTextTarget(el('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTextTarget(el('TEXTAREA'))).toBe(true);
    expect(isTextTarget(el('SELECT'))).toBe(true);
    expect(isTextTarget(el('DIV', { isContentEditable: true }))).toBe(true);
    expect(isTextTarget(el('CANVAS'))).toBe(false);
    expect(isTextTarget(null)).toBe(false);
  });
});

describe('테마', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
  };
  it('기본은 시스템 설정, 고르면 기억', () => {
    const s = mem();
    expect(readStoredTheme(s)).toBeNull();
    expect(resolveTheme(readStoredTheme(s), true)).toBe('dark');
    expect(resolveTheme(readStoredTheme(s), false)).toBe('light');
    expect(writeStoredTheme(s, 'light')).toBe(true);
    expect(s.m.get(THEME_KEY)).toBe('light');
    expect(resolveTheme(readStoredTheme(s), true)).toBe('light');
    writeStoredTheme(s, null);
    expect(readStoredTheme(s)).toBeNull();
    s.m.set(THEME_KEY, 'purple');
    expect(readStoredTheme(s)).toBeNull();
  });
  it('저장소가 없거나 예외를 던져도 앱이 돈다', () => {
    const boom = {
      getItem: () => {
        throw new Error('막힘');
      },
      setItem: () => {
        throw new Error('막힘');
      },
      removeItem: () => {
        throw new Error('막힘');
      },
    };
    expect(readStoredTheme(boom)).toBeNull();
    expect(writeStoredTheme(boom, 'dark')).toBe(false);
    expect(readStoredTheme(null)).toBeNull();
    expect(writeStoredTheme(undefined, 'dark')).toBe(false);
  });
});
