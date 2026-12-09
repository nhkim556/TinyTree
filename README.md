# TinyTree

사계절 내내 PC 화면 한켠에 상주하는 픽셀 아트 데스크톱 트리 컴패니언 (macOS / Windows).

## 핵심 기능
- **투명 오버레이 & 클릭 통과 (SIDEY 스타일)**: 평소 업무에 방해되지 않고 화면 구석에 상주, 빈 공간은 뒤 창 클릭 통과 (무음)
- **확장 가능한 사계절 `ThemePack` 구조** (`src/renderer/src/themes/`):
  - **🎄 겨울 · 크리스마스 (`xmas`)**: 09~18시 엘프 트리 꾸미기 + 선물 박스 4개 순차 등장, 11/17시 산타 깜짝 방문, 루돌프·눈사람·촛불, 랜덤 눈
  - **🌸 봄 · 벚꽃나무 (`spring`)**: 09~18시 벚꽃 개화 + 피크닉 소품 4개 순차 등장, 11/17시 치즈 고양이 깜짝 방문, 토끼·다람쥐·정원등·초롱불, 랜덤 벚꽃잎
  - 기본값 **자동 계절 전환** + 언제든 수동 테마 전환 가능 (향후 여름·가을 테마 파일만 추가하면 즉시 확장)
- **일정 등록 & 임박 알림**: 등록한 일정이 임박하면 트리 전구/초롱불이 빠르게 반짝임
- **우체통 (실시간 편지 송수신)**: 로그인 없이 짧은 친구 코드(`TREE-XXXX`)로 편지를 주고받고, 새 편지 도착 시 우체통 깃발과 하늘색 테두리 편지가 깜빡임

## 다운로드 및 설치
[GitHub Releases](https://github.com/nhkim556/TinyTree/releases/latest)에서 OS에 맞는 설치 파일을 받아 실행하세요.
- **Windows**: `TinyTree Setup *.exe` (코드 서명 전이라 SmartScreen 경고 시 **추가 정보 → 실행** 클릭)
  - Windows 11 **스마트 앱 컨트롤**에서 차단되는 PC에서는 아래 PowerShell 직접 실행(공식 서명된 `electron.exe` 사용)을 이용해 주세요:
  ```powershell
  git clone https://github.com/nhkim556/TinyTree.git && cd TinyTree
  corepack enable && pnpm install && node node_modules/electron/install.js && pnpm build
  Start-Process -FilePath ".\node_modules\electron\dist\electron.exe" -ArgumentList "."
  ```
- **macOS**: `TinyTree-*.dmg` (처음 실행 시 `시스템 설정 → 개인정보 보호 및 보안 → 확인 없이 열기`)

## 개발 명령어
```bash
pnpm install        # 의존성 설치
pnpm dev            # Electron 개발 모드 실행
pnpm dev:web        # 브라우저에서 렌더러 씬 단독 프리뷰
pnpm server:start   # 실시간 우체국 서버(HTTP + WebSocket, 기본 :4310) 실행
pnpm typecheck      # TypeScript 타입 검사
pnpm lint           # ESLint 검사
pnpm test           # Vitest 유닛 + 우체국 실시간 통합 테스트
pnpm build          # Electron 프로덕션 번들 빌드
pnpm dist:mac       # macOS (.dmg / .zip) 패키징
pnpm dist:win       # Windows (.exe / portable) 패키징
```

## 우체국 서버 배포 (GCP Cloud Run / Render)
```bash
gcloud run deploy tinytree-postoffice \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --max-instances 1 \
  --timeout 3600 \
  --session-affinity
```
