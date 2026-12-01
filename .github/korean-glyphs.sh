#!/bin/sh
# 휴대폰 검사(lighthouse 견줌·휴대폰 브라우저 확인)가 쓰는 한글 글꼴 fonts-noto-cjk를 둔다 — mobile-validation.yml·deploy.yml이 부른다(휴대폰 검사는 뒤에서 nohup).
# 285차(#328 — 글꼴 apt를 목록 받기부터 해 도구 기다림 256초, validate-mobile 322초): apt 미러 빠르기가 PR 임계 경로에 그대로 얹혀 지난번 깐 꾸러미 파일을 캐시로 받는다(NC 270차 꼴).
# - 캐시 길: 앞 단계(actions/cache/restore)가 $RUNNER_TEMP/noto-cjk/files.tar를 받아 두었으면 / 에 풀고(root가 풀어 경로·권한·소유자·시각이 apt로 깐 것과 같다)
#   fontconfig 시스템 캐시를 만든다(apt의 fontconfig 트리거와 같은 몫 — 비교 Chrome이 글꼴 목록을 처음부터 훑지 않게).
# - apt 길: 캐시가 없거나 풀지 못하면 이미지의 패키지 목록으로 먼저 깔고(NC 266차 꼴 — STEP은 전에 목록 받기부터 했다), 안 되면 전처럼 목록 받기부터 세 번까지(CI 12차).
# - 남기기: GLYPH_STAGE=1이고 이미지의 패키지 목록으로 깔았으면(how=image-lists — 열쇠의 이미지 판이 목록과 그 후보 판을 정한다) 이번 설치로 생긴 파일을
#   files.tar로 묶고 bg/glyph-staged를 남긴다(새로 깐 꾸러미의 dpkg -L 목록 + 설치 뒤 /usr/share/fonts·/etc/fonts·/etc/alternatives에 새로 생긴 파일·링크 —
#   꾸러미 스크립트가 만든 링크까지, 디렉터리는 뺌). 뒤 단계가 그 파일을 actions/cache/save로 남긴다. 목록 받기 길(새 판일 수 있음)로 깔았으면 남기지 않는다 —
#   같은 이미지 판의 캐시 길과 apt 길이 같은 판·같은 파일이게. 판은 깐 뒤 dpkg-query로 읽어 기록에만 적는다(앞 단계에서 apt를 부르지 않음 — NC #315 9.5초).
# - 288차(#331 browser-check 캐시 받기 11초 — 12파일 91 MB): 명조(NotoSerifCJK-Regular·Bold.ttc)는 묶지 않는다(캐시 약 절반). 앱 글은 모두 sans-serif·monospace 길이라
#   (styles.css --font·--mono, 글꼴 이름 없는 칸은 body를 물려받음) 두 길 모두 NotoSansCJK-Regular·Bold.ttc를 고르고, 설정 70-fonts-noto-cjk.conf는
#   serif·sans-serif·monospace 규칙이 한 파일이라 둔다. apt 길은 꾸러미째 명조까지 깔지만 쓰는 칸이 없다. 열쇠는 noto-cjk-sans-…(옛 12파일 캐시와 섞이지 않게).
# 끝 줄 「fonts rc … via cache|image-lists|update in … ms」와 $RUNNER_TEMP/bg/fonts.rc(0 = 됨)는 기다림 단계가 읽는다.
set -u
bg="$RUNNER_TEMP/bg"
c="$RUNNER_TEMP/noto-cjk"
mkdir -p "$bg"
# 어디서 끊겨도 기다림 단계가 끝없이 기다리지 않게(그때는 실패로)
trap '[ -e "$bg/fonts.rc" ] || echo 1 > "$bg/fonts.rc"' EXIT
t=$(date +%s%N)
rc=1
how=update
if [ -s "$c/files.tar" ] && sudo tar -xpf "$c/files.tar" -C / && sudo fc-cache -s; then
  rc=0
  how=cache
  echo "restored $(tar -tf "$c/files.tar" | wc -l) files"
else
  seen() {
    find /usr/share/fonts /etc/fonts /etc/alternatives \( -type f -o -type l \) 2>/dev/null | sort
  }
  dpkg-query -W -f='${Package}\n' | sort > "$bg/pkgs-before"
  seen > "$bg/files-before"
  if sudo apt-get install --no-install-recommends -y -o Acquire::Retries=3 fonts-noto-cjk; then
    rc=0
    how=image-lists
  else
    for i in 1 2 3; do
      if sudo apt-get update -qq -o Acquire::Retries=3 && sudo apt-get install --no-install-recommends -y -o Acquire::Retries=3 fonts-noto-cjk; then
        rc=0
        break
      fi
      echo "fonts install attempt $i failed"
      sleep 5
    done
  fi
  have=$(dpkg-query -W -f='${Version}' fonts-noto-cjk 2>/dev/null || true)
  if [ "$rc" = 0 ] && [ "${GLYPH_STAGE:-0}" = 1 ] && [ "$how" = image-lists ]; then
    dpkg-query -W -f='${Package}\n' | sort | comm -13 "$bg/pkgs-before" - > "$bg/pkgs-new"
    {
      while read -r p; do dpkg -L "$p"; done < "$bg/pkgs-new"
      seen | comm -13 "$bg/files-before" -
    } | while read -r f; do
      case "$f" in
        *SerifCJK*) ;;
        *) if [ -L "$f" ] || [ -f "$f" ]; then echo "$f"; fi ;;
      esac
    done | sort -u > "$bg/glyph-files"
    mkdir -p "$c"
    if [ -s "$bg/glyph-files" ] && tar -cf "$c/files.tar" -T "$bg/glyph-files" 2> "$bg/tar.err"; then
      echo "staged $(wc -l < "$bg/glyph-files") files ($(du -k "$c/files.tar" | cut -f1) KiB) of $(tr '\n' ' ' < "$bg/pkgs-new")version $have"
      : > "$bg/glyph-staged"
    else
      echo "not staged: $(head -n 2 "$bg/tar.err" 2>/dev/null)"
    fi
  elif [ "$rc" = 0 ] && [ "${GLYPH_STAGE:-0}" = 1 ]; then
    echo "not staged: installed $have via $how (not the image package lists)"
  fi
fi
echo "fonts rc $rc via $how in $(( ($(date +%s%N) - t) / 1000000 )) ms"
echo "$rc" > "$bg/fonts.rc"
