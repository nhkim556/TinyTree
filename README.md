# TinyXmas

PC 화면 한켠에 상주하는 픽셀 아트 크리스마스 데스크톱 컴패니언 앱 (macOS / Windows).

## 핵심 기능
- **투명 오버레이 & 클릭 통과 (SIDEY 스타일)**: 평소 업무에 방해되지 않고 화면 구석에 상주, 빈 공간은 뒤 창 클릭 통과
- **엘프 & 선물 박스 (`09:00 ~ 18:00`)**: 오전 9시부터 18시 퇴근 시점까지 트리의 장식과 아래 선물 박스(4개)가 하나둘씩 완성
- **산타 (`11:00`, `17:00`)**: 오전 11시와 오후 5시에만 깜짝 등장
- **루돌프 & 눈사람**: 트리 주변 픽셀 아트 애니메이션
- **시간/랜덤 기반 연출**: 랜덤 간헐적 눈 내림, 트리 전구 반짝임, 촛불 깜빡임 (무음)
- **일정 등록 & 임박 알림**: 등록한 일정이 임박하면 트리 전구가 빠르게 반짝임
- **크리스마스 우체통 (실시간 편지 송수신)**: 로그인 없이 짧은 친구 코드(`XMAS-XXXX`)로 편지를 주고받고, 새 편지 도착 시 우체통 깃발과 하늘색 테두리 편지가 깜빡임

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

## 우체국 서버 무료 배포 (Render 1-Click)
1. [Render](https://render.com) 로그인 → **New +** → **Blueprint** 선택
2. `nhkim556/TinyXmas` 저장소 연결 (`render.yaml` + `Dockerfile` 자동 인식)
3. 배포 완료 후 발급된 주소(예: `https://tinyxmas-postoffice.onrender.com`)를 TinyXmas 앱 우체통 `⚙` 설정의 **서버 주소**에 입력 (또는 기본 주소로 코드에 반영 후 재빌드)

