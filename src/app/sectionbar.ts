/**
 * 단면 막대(3D 보기 왼쪽 위)와 3D 보기 위 단면 손잡이.
 *
 * - 막대: 축(X·Y·Z — 면으로 자른 단면이면 어느 축도 켜지지 않고 "면"), 위치 슬라이더(장면 범위 0~1), 위치 숫자 칸(표시 단위,
 *   축 단면은 그 축 좌표, 면 단면은 법선 방향 위치), 뒤집기, 도면에 더하기(574차), 자른 자리 윤곽 DXF(559차), 끄기. 표시는 코어 onSectionChange 알림(sync)으로만 맞춘다.
 * - 손잡이: 코어 sectionHandle()이 주는 화면 점(평면 위 장면 가운데)에 법선 방향 화살표를 그리고, 끌면 moveSectionByPixels로
 *   평면을 법선 방향으로 옮긴다(카메라가 바뀌면 place로 자리를 다시 잡는다).
 */
import type { SectionAxis, SectionState, Viewer3d } from 'opencad-viewer3d';
import { fieldNum, type Fmt } from './display';
import { h, icon } from './dom';
import { composing } from './keys';

export interface SectionBarHost {
  readonly viewerRef: Viewer3d | null;
  readonly fmt: Fmt;
  readonly hasDoc: boolean;
  setSectionAxis(axis: SectionAxis | null): void;
  /** 자른 자리의 윤곽을 DXF 파일로(559차) */
  saveSectionDxf?(): Promise<void>;
  /** 자른 자리의 넓이 · 도심 · 단면 2차 모멘트(560차) */
  sectionProps?(): Promise<void>;
  /** 투영도에 넣을 단면에 더하기(574차) */
  addCut?(): Promise<void>;
  /** 알림 칸(155차 — 숫자 칸이 받지 않는 값) */
  toast?(msg: string, kind: 'warn', ms: number): void;
}

export class SectionBar {
  readonly el: HTMLElement;
  readonly handle: HTMLElement;
  private readonly axisBtns = new Map<SectionAxis, HTMLButtonElement>();
  private readonly faceTag: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly label: HTMLElement;
  private readonly num: HTMLInputElement;
  private readonly unit: HTMLElement;
  private readonly flipBtn: HTMLButtonElement;
  /** 숫자 칸에 보인 지금 위치 글(받지 않는 값이면 되돌린다 — 155차) */
  private shown = '';
  /** 496차: 숫자 칸이 받는 끝(표시 단위 — sync가 칸 min·max와 함께 둔다) */
  private lo = -Infinity;
  private hi = Infinity;
  private drag: { id: number; x: number; y: number } | null = null;

  constructor(private readonly host: SectionBarHost) {
    const axes = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '단면 축' });
    for (const a of ['x', 'y', 'z'] as const) {
      const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'false', title: `${a.toUpperCase()}축에 수직인 평면` }, a.toUpperCase());
      b.addEventListener('click', () => host.setSectionAxis(a));
      this.axisBtns.set(a, b);
      axes.append(b);
    }
    this.faceTag = h('span', { class: 'section-face', title: '고른 면(또는 축)으로 자른 단면', hidden: true }, '면');
    this.slider = h('input', { type: 'range', class: 'section-slider', min: '0', max: '1000', step: '1', 'aria-label': '단면 위치' });
    this.slider.addEventListener('input', () => host.viewerRef?.setSectionPosition(Number(this.slider.value) / 1000));
    this.label = h('span', { class: 'section-lbl', id: 'section-lbl' });
    // 위치 숫자 칸(표시 단위): 바꾸면 그 위치로(Enter·초점 잃기). 123차: 원점을 걸친 장면은 음수 위치를 쳐 넣어야 해 inputmode="decimal"을 두지 않는다
    // (소수 자판은 음수 기호를 약속하지 않음 — 휴대폰·태블릿 자판은 type="number"에 맞춰 브라우저가 고른다)
    // 174차: 옆에 보이는 단위 글(mm·in·m)을 설명으로 잇는다(WCAG 3.3.2 — 이름 뒤에 단위가 들림, 단면 막대는 하나뿐이라 고정 id)
    // 241차: 이름표·숫자 칸 id도 고정(축 단면이면 이름이 이름표를 품게 — sync). 334차(WCAG 1.3.5 감사): 고정 id는 브라우저가 친 값을 남기는 열쇠라 다음 초점에 앞선 값 목록이 막대 밑 3D 보기를 덮을 수 있었다 — 자동 완성 끔(거르기·분해 거리 칸과 같게)
    this.num = h('input', { type: 'number', class: 'section-num', id: 'section-pos', step: 'any', 'aria-label': '단면 위치(숫자)', 'aria-describedby': 'section-unit', autocomplete: 'off' });
    this.num.addEventListener('change', () => this.applyNumber());
    this.num.addEventListener('keydown', (e) => {
      // 263차: 입력기 조합 중 Enter는 조합을 끝내는 키 — 걸지 않는다(브라우저가 아직 빈 값이면 「읽지 못했습니다」로 되돌렸다)
      if (e.key === 'Enter' && !composing(e)) {
        e.preventDefault();
        // 318차: Enter로 거절한 친 글은 칸에 남는다(applyNumber) — 누르고 있는 Enter 되풀이는 다시 걸지 않는다(분해 거리 칸 270차 꼴 — 되풀이마다 경고 알림)
        if (!e.repeat) this.applyNumber(true);
      }
      // 숫자 칸의 Esc는 칸만(창 Esc 순서로 넘기지 않는다)
      if (e.key === 'Escape') e.stopPropagation();
    });
    this.unit = h('span', { class: 'section-unit', id: 'section-unit' });
    this.flipBtn = h('button', { type: 'button', class: 'icon-btn', title: '잘라 내는 쪽 뒤집기', 'aria-label': '잘라 내는 쪽 뒤집기', 'aria-pressed': 'false' });
    this.flipBtn.append(icon('flip', 16));
    this.flipBtn.addEventListener('click', () => host.viewerRef?.flipSection());
    const dxf = h('button', { type: 'button', class: 'icon-btn section-dxf', title: '자른 자리의 윤곽을 실제 크기 DXF로 저장', 'aria-label': '단면 윤곽 DXF로 저장' }, 'DXF');
    dxf.addEventListener('click', () => void host.saveSectionDxf?.());
    // 560차: 휴대폰은 막대 둘째 줄이 꽉 차 도구 막대 「단면」 메뉴에서만(styles.css)
    const props = h('button', { type: 'button', class: 'icon-btn section-props', title: '자른 자리의 넓이·도심·단면 2차 모멘트를 셈해 속성 탭에 보입니다', 'aria-label': '단면 성질' });
    // I형강 단면
    props.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 3.5h16v4.4h-5.6v8.2H20v4.4H4v-4.4h5.6V7.9H4Z" fill="currentColor" fill-opacity=".25"/></svg>';
    props.addEventListener('click', () => void host.sectionProps?.());
    // 574차: 투영도에 넣을 단면 목록에. 휴대폰은 「단면 성질」과 같이 도구 막대 「단면」 메뉴에서만
    const add = h('button', { type: 'button', class: 'icon-btn section-add', title: '이 단면을 투영도 DXF·PDF에 넣을 단면에 더합니다', 'aria-label': '도면에 더하기' });
    // 그림 한 장에 더하기
    add.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11V4H4v16h8M8 9h8M8 13h4M18 15v6M15 18h6"/></svg>';
    add.addEventListener('click', () => void host.addCut?.());
    const close = h('button', { type: 'button', class: 'icon-btn', title: '단면 끄기', 'aria-label': '단면 끄기' });
    close.append(icon('close', 16));
    close.addEventListener('click', () => host.setSectionAxis(null));
    const value = h('span', { class: 'section-val' }, this.label, this.num, this.unit);
    this.el = h('div', { class: 'section-bar', role: 'group', 'aria-label': '단면 보기', hidden: true }, icon('section', 16), axes, this.faceTag, this.slider, value, this.flipBtn, props, add, dxf, close);

    // 3D 보기 위 손잡이: 끌어 평면을 법선 방향으로 옮긴다. 187차(WCAG 4.1.2): 키도 Tab 멈춤도 없이 끌기만 받아 값 없는 조작 못 하는 slider로 읽혔다 —
    // 같은 값은 위 밀대(키·이름·값 글 — 146차)·숫자 칸이 나르니 끌기 덧그림(조준 십자선·분해 거리 글상자 꼴)처럼 꾸밈으로 숨기고 초점도 받지 않는다
    this.handle = h('div', { class: 'section-handle', title: '끌어서 단면 옮기기', hidden: true, 'aria-hidden': 'true' });
    this.handle.innerHTML =
      '<svg width="44" height="44" viewBox="-22 -22 44 44" aria-hidden="true"><circle r="7" class="sh-dot"/><path class="sh-arrow" d="M0 -6V-19M-5 -14 0 -19 5 -14"/><path class="sh-arrow back" d="M0 6V19M-5 14 0 19 5 14"/></svg>';
    this.handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        this.handle.setPointerCapture(e.pointerId);
      } catch {
        /* 시험 환경 */
      }
      this.handle.classList.add('dragging');
    });
    this.handle.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      if (dx || dy) host.viewerRef?.moveSectionByPixels(dx, dy);
    });
    const end = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.release();
    };
    this.handle.addEventListener('pointerup', end);
    this.handle.addEventListener('pointercancel', end);
  }

  /**
   * 손잡이 끌기를 끝낸다(떼기·취소). 375차(DWG 485차 꼴): 탭이 숨을 때도(앱의 탭 숨김 듣개) — 누른 채 숨으면 떼기·취소가 오지 않아 끌기가 남아,
   * 돌아와 단추 없이 손잡이 위를 지나기만 해도 단면이 커서를 따라 움직였다(마우스는 늘 같은 포인터 번호)
   */
  release(): void {
    this.drag = null;
    this.handle.classList.remove('dragging');
  }

  /**
   * 숫자 칸 값(표시 단위) → 단면 위치(장면 단위, 기준 방향 위치). 155차: 빈 칸·읽지 못한 글(브라우저가 빈 글로 돌림)은 전처럼 `Number('')` = 0으로
   * 단면을 0 위치로 말없이 옮기지 않고 칸을 보이던 위치로 되돌려 알림 칸에 까닭(분해 거리 칸 꼴). 범위 밖 수는 코어가 받는 값이라 그대로.
   * 318차(WCAG 3.3.7 — keep: Enter, 칸에 머묾): 거절한 친 글(받지 않는 수·브라우저가 읽지 못한 글 — badInput)은 칸에 남겨 고쳐 다시 Enter하게 한다(전에는 보이던 위치로
   * 되돌려 다시 쳐야 했다). 빈 칸(친 글 없음)은 앞 값으로 채우고, 떠날 때의 change는 전처럼 되돌린다(292차 (라) — 떠난 뒤 칸 = 쓰는 값; 남긴 글은 바뀐 글이라 브라우저가 change를 낸다)
   */
  private applyNumber(keep = false): void {
    const s = this.num.value.replace(',', '.');
    // 269차: 장면 단위로 바꾼 값을 본다 — 인치 표시(mm 장면)의 1e308처럼 바꾸며 넘친 Infinity는 코어가 말없이 버려, 걸지 않은 글이 경고 없이 칸에 남았다
    const v = this.host.fmt.toScene(Number(s));
    const viewer = this.host.viewerRef;
    if (!viewer) return;
    if (!s || !Number.isFinite(v)) {
      if (!keep || !(s || this.num.validity.badInput)) this.num.value = this.shown;
      this.host.toast?.('단면 위치를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오.', 'warn', 5000);
      return;
    }
    // 496차(HTML min·max · WCAG 3.3.1·3.3.3 — 결정(12-11 — 원칙: 물리적으로 뜻 있는 넉넉한 끝)): 받는 끝(sync — 장면 범위를 칸 간격으로 바깥쪽) 밖이면
    // 걸지 않고 위와 같은 꼴(떠나면 앞 위치로 되돌림 · Enter면 친 글을 남김). 전에는 코어가 받는 유한한 수라 모형을 지나지 않는 자리로 말없이 옮겼다
    const typed = Number(s);
    if (typed < this.lo || typed > this.hi) {
      if (!keep) this.num.value = this.shown;
      this.host.toast?.('단면 위치가 모형 범위 밖입니다 — 모형 안의 위치를 쳐 넣으십시오.', 'warn', 5000);
      return;
    }
    viewer.setSectionPosition(v, { world: true });
    // 292차(숫자 칸 경계값): 받은 글은 앱이 쓰는 값의 글로 칸에 다시 — 전에는 받은 글을 그대로 두어 「1e-400」·「-0」(쓰는 값 0)·붙여 넣은 수천 자 「0.000…1」이
    // 떠난 뒤에도 칸에 남았다(초점이 칸에 있는 동안의 sync는 칸 글을 건드리지 않는다). Enter·떠날 때의 change 모두 이 길
    const t = String(Number(s));
    if (this.num.value !== t) this.num.value = t;
  }

  /** 코어 단면 상태에 맞춘다(null = 꺼짐) */
  sync(st: SectionState | null): void {
    this.el.hidden = !st || !this.host.hasDoc;
    if (st) {
      for (const [a, b] of this.axisBtns) {
        const on = st.axis === a;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      }
      this.faceTag.hidden = st.axis !== null;
      // 끄는 중인 슬라이더 값은 건드리지 않는다(되돌아가며 떨리지 않게)
      if (document.activeElement !== this.slider) this.slider.value = String(Math.round(Math.max(0, Math.min(1, st.t)) * 1000));
      const f = this.host.fmt;
      this.label.textContent = st.axis ? `${st.axis.toUpperCase()} =` : '위치';
      // 241차(WCAG 2.5.3): 축 단면의 보이는 이름표 「X =」를 이름 앞에 — 이름표 + 제 aria-label(새 글 없음). 전에는 다섯 언어 모두 이름이 「단면 위치(숫자)」뿐이라
      // 보이는 글로 부를 수 없었다(168·193차가 둔 줄). 면 단면 이름표 「위치」는 이름이 이미 품어 aria-label만
      if (st.axis) this.num.setAttribute('aria-labelledby', 'section-lbl section-pos');
      else this.num.removeAttribute('aria-labelledby');
      // 숫자 칸은 언어와 상관없이 점 소수(input type=number). 305차: 1e21 이상도 지수 없이(fieldNum — 분해 거리 칸과 같은 함수)
      const n = (this.shown = fieldNum(st.position * f.factor, f.places));
      if (document.activeElement !== this.num) this.num.value = n;
      // 550차: 자리 수는 길이 글과 같이(Fmt.places) — 전에는 m 파일의 칸이 1 mm 눈금이라 쳐 넣은 0.0125가 「0.013」으로 다시 보였다. 늘린 자리면 간격도 그 자리
      const step = 10 ** -(f.unit === 'm' || f.places > f.decimals ? f.places : Math.min(3, f.decimals));
      this.num.step = String(step);
      // 496차: 받는 끝 = 장면 범위(코어 min·max — 밀대 0~1과 같은 끝, 지금 위치도 품음)를 칸 간격으로 바깥쪽 반올림(보인 끝 글을 쳐도 받게)
      this.num.min = fieldNum(Math.floor((Math.min(st.min, st.position) * f.factor) / step) * step, f.places);
      this.num.max = fieldNum(Math.ceil((Math.max(st.max, st.position) * f.factor) / step) * step, f.places);
      this.lo = Number(this.num.min);
      this.hi = Number(this.num.max);
      this.unit.textContent = f.unit;
      // 146차: 0~1000 막대가 속 수 대신 옆 값 글(「X = 10 mm」)을 읽게(NC 140차 꼴). 번역층이 옮기지 않는 속성이라 낱말(면 단면 「위치」)은 빼고, 끄는 동안에도 지금 상태로
      // 233차: 읽는 글이라 수는 화면 언어 꼴(Fmt — 독일어 「X = 12,5 mm」, 같은 반올림), 숫자 칸 값 n은 점 소수 그대로
      this.slider.setAttribute('aria-valuetext', `${st.axis ? `${st.axis.toUpperCase()} = ` : ''}${f.lenNum(st.position)}${f.unit ? ` ${f.unit}` : ''}`);
      this.flipBtn.setAttribute('aria-pressed', String(st.flip));
      this.flipBtn.classList.toggle('on', st.flip);
      const ax = (st.axis ?? '').toUpperCase();
      this.flipBtn.title = st.axis ? (st.flip ? `−${ax} 쪽을 잘라 냅니다 — 눌러서 뒤집기` : `+${ax} 쪽을 잘라 냅니다 — 눌러서 뒤집기`) : '잘라 내는 쪽 뒤집기';
    }
    this.place();
  }

  /** 손잡이 자리(카메라·단면이 바뀔 때) */
  place(): void {
    const v = this.host.viewerRef;
    const hd = v && this.host.hasDoc && v.section ? v.sectionHandle() : null;
    // 311차: 손잡이 점이 없으면(단면 없음) 캔버스 크기를 읽지 않고, 이미 숨은 손잡이에는 다시 쓰지 않는다 — 카메라가 움직이는 동안 그림마다(코어 onCameraChange)
    // 보이지 않는 손잡이의 hidden을 다시 쓰고(속성 바뀜·스타일 다시 셈) 크기 둘을 읽었다(idle311)
    if (!hd || hd.x < 0 || hd.y < 0 || hd.x > v!.canvas.clientWidth || hd.y > v!.canvas.clientHeight) {
      if (!this.handle.hidden) this.handle.hidden = true;
      return;
    }
    this.handle.hidden = false;
    // 화살표가 법선(잘라 내는 쪽)을 향하게, 눈을 바로 향하면 위아래(세로 끌기)
    const ang = hd.dx || hd.dy ? (Math.atan2(hd.dy, hd.dx) * 180) / Math.PI + 90 : 0;
    this.handle.style.transform = `translate(${hd.x - 22}px, ${hd.y - 22}px) rotate(${ang}deg)`;
  }
}
