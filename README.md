# 🎄 TinyTree

직장인과 학생의 PC 화면 한켠을 소리 없이 지켜주는 픽셀 아트 데스크톱 트리 컴패니언 (Windows / macOS Apple Silicon & Intel).

## 핵심 기능
- **투명 오버레이 & 클릭 통과 (SIDEY 스타일 · 100% 무음)**:
  - 항상 위에 표시, 빈 공간은 뒤 창 클릭 통과, 듀얼 모니터 이동, 위치 자동 기억
  - **🕶️ 투명도(`100%`/`80%`/`60%`) · 크기(`작게`/`보통`/`크게`) 조절**
  - **🔕 방해금지(회의) 모드 (`Ctrl+Shift+D` / `⌘⇧D`)**: 화면 공유·회의 중 알림, 불꽃놀이, 건강 리마인더, 플로팅 배지 일시 숨김
  - **트리 숨기기/보이기 (`Ctrl+Shift+T` / `⌘⇧T`)** 및 접기(`🙈` → `열기` 버튼)
- **확장 가능한 사계절 `ThemePack` 구조** (`src/renderer/src/themes/`):
  - **🎄 겨울 · 크리스마스 (`xmas`)**: 커스텀 시간 동안 엘프 트리 꾸미기 + 선물 4개 순차 등장 + 종료 시 2분간 축하 불꽃놀이 & 캐릭터 댄스, 09~19시 랜덤 2회 산타 방문, 루돌프·눈사람·촛불, 랜덤 눈
  - **🌸 봄 · 벚꽃나무 (`spring`)**: 벚꽃 개화 + 피크닉 소품 4개 + 치즈 고양이·토끼·다람쥐·정원등 + 벚꽃잎
- **🎄 트리 클릭 — 꾸미기 · D-Day · 건강 · 하루 요약**:
  - 시작/종료 꾸미기 시간 프리셋 & 커스텀 설정
  - **🗓️ D-Day 배지** (기본 크리스마스, 시험/휴가/기념일 자유 설정)
  - **💧 물 · 스트레칭 조용한 알림** (30분 / 1시간 / 2시간 간격, 30초 후 자동 소멸)
  - **🌙 오늘의 하루 요약** (트리 진행률 · 🍅 집중 횟수 · ✅ 할 일 완료 현황)
- **🕰️ 가로등 시계 클릭 — 일정 · 집중 타이머 · 할 일**:
  - **📅 일정 알림**: 라벨(업무/회의/개인/중요), 일정 수정, **반복 일정(매일/평일)**, 임박 시 불꽃놀이(1분) + 상단 배너(2분)
  - **📆 구글 캘린더 자동 연동**: 비공개 iCal(`.ics`) 주소를 붙여넣으면 10분마다 오늘 일정을 자동 동기화
  - **🍅 무음 집중 타이머(포모도로)**: `25분 집중 / 휴식 5분`, `50분 집중 / 휴식 10분`, `15분 집중 / 휴식 3분` + 화면 카운트다운 배지
  - **✅ 오늘의 할 일**: 간단한 체크리스트 + 완료 시 3.5초 트리 불꽃 축하
- **📮 우체통 (실시간 편지 송수신)**:
  - 로그인 없이 친구 코드(`TREE-XXXX`)로 실시간 편지 주고받기
  - **👥 친구 별명 주소록**, 안심 **익명 응원 편지** (프리셋 전용), `⭐ 보관함`/필터/`읽은 편지 비우기`
- **💾 데이터 보호 & 편의**:
  - PC 시작 시 자동 실행 (트레이 메뉴 체크박스)
  - 통합 설정 저장 (`settings.json`) + 트레이 **데이터 백업 / 복원 (`.json`)**
  - GitHub Releases **새 버전 자동 알림 배지** + 첫 실행 3초 가이드

## 다운로드 및 설치
[GitHub Releases](https://github.com/nhkim556/TinyTree/releases/latest)에서 **내 PC에 맞는 설치 파일 1개만** 받아 실행하세요.
- **Windows**: **`TinyTree-Setup-*.exe`**
  - 코드 서명 전이라 SmartScreen 경고 시 **추가 정보 → 실행** 클릭
  - `v1.0.4`부터는 설치 후 다음 버전(`v1.0.5+`)부터 앱이 백그라운드에서 변경분만 자동 업데이트합니다.
  - Windows 11 **스마트 앱 컨트롤**에서 차단되는 PC에서는 아래 PowerShell 직접 실행(공식 서명된 `electron.exe` 사용)을 이용해 주세요:
  ```powershell
  git clone https://github.com/nhkim556/TinyTree.git && cd TinyTree
  corepack enable && pnpm install && node node_modules/electron/install.js && pnpm build
  Start-Process -FilePath ".\node_modules\electron\dist\electron.exe" -ArgumentList "."
  ```
- **macOS**:
  - Apple Silicon (M1~M4): **`TinyTree-*-arm64.dmg`**
  - Intel Mac: **`TinyTree-*.dmg`**
  - 처음 실행 시 `시스템 설정 → 개인정보 보호 및 보안 → 확인 없이 열기`
- **참고 (`latest.yml`, `*.exe.blockmap` 파일은 안 받으셔도 돼요!)**:
  - Windows 자동 업데이트 시 앱이 최신 버전과 변경점을 확인하기 위해 내부적으로 읽는 보조 파일입니다. 직접 다운로드할 필요가 없습니다.

## 개발 & 검증 하네스 명령어
```bash
pnpm install        # 의존성 설치
pnpm dev            # Electron 개발 모드 실행
pnpm dev:web        # 브라우저에서 렌더러 씬 단독 프리뷰
pnpm server:start   # 실시간 우체국 서버(HTTP + WebSocket, 기본 :4310) 실행
pnpm verify         # 전체 품질 하네스 (typecheck + lint + test + server:build + build + preview)
pnpm typecheck      # TypeScript 타입 검사
pnpm lint           # ESLint 검사
pnpm test           # Vitest 유닛 + 우체국 통합 테스트
pnpm build          # Electron 프로덕션 번들 빌드
pnpm dist:mac       # macOS (arm64 + x64 .dmg) 패키징
pnpm dist:win       # Windows (.exe) 패키징
```

## 우체국 서버 배포 (GCP Cloud Run + Firestore 영구 저장)
```bash
gcloud run deploy tinytree-postoffice \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --max-instances 1 \
  --timeout 3600 \
  --session-affinity \
  --set-env-vars USE_FIRESTORE=true
```
