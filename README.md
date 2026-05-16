# 🌱 보난자 (Bohnanza) 웹 멀티플레이

PDF 규칙서(다이브다이스 번역본) 기반 3~5인 정식 보난자를 친구들과 웹에서 플레이하는 프로젝트.
닉네임 + 방 코드만으로 참가, 무료 티어(Vercel + Supabase)에서 배포 가능.

## 기능
- **3인 / 4-5인 정식 룰** (인원별 카드 제외·콩밭 수·종료 조건 자동 분기)
- **턴 4단계** — 심기 → 공개 → 거래 → 받은 콩 심기 → 뽑기
- **양방향 거래** — 현재 플레이어의 제안, 다른 플레이어의 **선 제안**, **역제안**(깊이 5 제한), **기증**
- **콩 보유 / 장수 질의** — 자유롭게 묻고 답변
- **상시 채팅** — 게임 페이즈 무관, Realtime 채널 사용
- **수확 메커니즘** — 가격표대로 N장만 코인 면으로 뒤집고 나머지는 무덤(=버림덱)으로, 덱 비면 무덤 셔플
- **3호 콩밭 구입** (4-5인 룰, 3코인) / 3인은 시작부터 보유
- **마스킹된 뷰** — 다른 플레이어의 손패는 서버에서 숨김
- **종료 / 점수** — 코인 합계 + 동점 시 손패 수 타이브레이커

## 기술 스택
- Next.js 15 (App Router) + React 19 + TypeScript
- Tailwind CSS
- Supabase: Postgres + Realtime (broadcast/presence)
- Vitest (게임 엔진 단위 테스트, 30 케이스 통과)
- 배포: Vercel + Supabase 무료 티어

## 로컬 실행

### 1. 의존성 설치
```bash
npm install
```

### 2. Supabase 프로젝트 준비
1. [supabase.com](https://supabase.com)에서 무료 프로젝트 생성
2. **SQL Editor**에 `supabase/migrations/0001_init.sql` 내용을 붙여넣어 실행
3. **Project Settings → API**에서 다음 값을 복사:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` 키 → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` 키 → `SUPABASE_SERVICE_ROLE_KEY` (⚠ 절대 클라이언트에 노출 금지)

### 3. 환경 변수
`.env.local` 파일에 입력:
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJh...
SUPABASE_SERVICE_ROLE_KEY=eyJh...
```

### 4. 개발 서버
```bash
npm run dev
```
[http://localhost:3000](http://localhost:3000) 접속.

여러 명을 시뮬레이션하려면 일반 창 + 시크릿 창 + 다른 브라우저로 동시 접속.

### 5. 테스트
```bash
npm test
```

## 배포 (무료)

### Vercel
1. 이 폴더를 git에 푸시 (GitHub 추천)
2. [vercel.com/new](https://vercel.com/new)에서 import
3. **Environment Variables**에 위 3개 값 등록 (Production / Preview / Development 모두)
4. 배포 완료 → 자동 도메인 발급

### Supabase 설정 확인
- **Realtime** 기능이 활성화돼 있어야 broadcast/presence가 동작합니다 (기본 활성)
- RLS는 켜져 있고, 모든 쓰기는 서버(Service Role)에서만 수행되므로 클라이언트가 게임 상태를 직접 변조할 수 없습니다.

## 폴더 구조
```
app/                     # Next.js App Router
  page.tsx               # 닉네임 입력 + 방 만들기/참가
  room/[code]/page.tsx   # 게임방 (로비 + 게임 + 종료 화면)
  api/room/...           # 서버 액션 진입점
components/              # UI 부품
  BeanCard, BeanField, Hand, PlayerBoard, TradePanel, InquiryPanel, ChatBox, GameLog, PhaseIndicator
lib/
  game/                  # 순수 게임 엔진 (Vitest로 검증)
    beans.ts             # 11종 콩 + 가격표
    deck.ts              # 셔플 (xorshift)
    rules.ts             # 인원별 변형, 수확 규칙
    actions.ts           # 액션 유니온
    reducer.ts           # apply(state, action) 순수 함수
    view.ts              # 플레이어별 마스킹 뷰
    engine.ts            # 진입점
  server/rooms.ts        # 서버 측 게임 상태 관리
  supabase/              # 브라우저/서비스 롤 클라이언트, 실시간 채널
  identity.ts            # 클라이언트 UUID + 닉네임 영속화
  room.ts                # 6자 방 코드
supabase/migrations/     # DB 스키마
tests/engine.spec.ts     # 엔진 단위 테스트
```

## 게임 규칙 요약 (PDF 기준)
- 11종 콩, 154장 (3인 룰은 카카오 제외 150장)
- 각자 콩밭 2~3개. **손패 순서 변경 금지**.
- 매 턴:
  1. **심기** — 손 맨 앞 카드 의무 + 둘째 카드 선택
  2. **공개** — 덱에서 2장 공개
  3. **거래/기증/질의** — 현재 플레이어 ↔ 누구든
  4. **받은 콩 심기** — 거래·기증으로 받은 카드 모두 심기
  5. **뽑기** — 덱에서 3장 보충
- 수확/판매 — 1장 콩밭은 모든 밭이 1장일 때만. 가격표의 N장만 코인으로, 나머지는 무덤행
- 덱이 비면 무덤을 셔플해 새 덱(소진 횟수 +1)
- 종료: 3인=덱 2회 소진 / 4-5인=덱 3회 소진. 콩밭 모두 판매 후 코인 합계, 동점 시 손패 수 비교

## 라이선스 / 크레딧
- 게임 디자인: Uwe Rosenberg, Bohnanza
- 한국어 규칙 번역 참조: 다이브다이스
- 본 구현은 개인용 학습/플레이 목적의 비공식 구현입니다.
