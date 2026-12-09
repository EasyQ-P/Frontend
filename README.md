# EasyQ Frontend

EasyQ 웹 프론트엔드입니다. Next.js 16 (App Router) · React 19 · Tailwind CSS 4로 만들었고, Node.js 22에서 동작합니다.

백엔드 API(회원 · 강연 · 교안 · 질문 · 실시간 · 관리자 · 강연 나가기)와 음성 인식(STT)까지 연동돼 있어 실제 서버에서 동작합니다. 시연용 목업 화면은 `NEXT_PUBLIC_DEMO=true`로 빌드할 때만 쓰입니다([데모 모드와 실제 화면](#데모-모드와-실제-화면) 참고). 목업 시절의 코드는 `demo-v1` 태그로 남겨 두었습니다.

## 시작하기

Node.js 22 이상이 필요합니다.

```bash
npm install
cp .env.example .env.local   # 환경변수 설정
npm run dev                  # http://localhost:3000
```

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 프로덕션 빌드 |
| `npm run start` | 빌드 결과 실행 |
| `npm run lint` | ESLint 검사 |

### 백엔드와 함께 실행

백엔드 레포([EasyQ-P/Backend](https://github.com/EasyQ-P/Backend))의 `docker compose up`으로 auth · backend · DB · Caddy를 띄운 뒤, 이 레포에서 `npm run dev`를 실행하고 **브라우저는 http://localhost:8080 으로 접속**합니다. Caddy가 `/api/v1`은 백엔드로, 나머지는 Next.js 개발 서버(:3000)로 보내 주므로 `API_PROXY_TARGET`은 필요 없습니다.

| 계정 (로컬 개발 DB 전용) | 이메일 | 비밀번호 |
|---|---|---|
| 회원 | `member@easyq.local` | `easyq2026` |
| 관리자 | `admin@easyq.local` | `admin2026` |

이 계정은 백엔드 `docker compose`로 띄운 **로컬 DB에만** 자동으로 만들어집니다. 비밀번호가 공개돼 있으니 운영 서버에는 만들지 않고, 운영 관리자는 백엔드에서 새 비밀번호로 따로 만듭니다.

음성 인식(마이크)은 **HTTPS 또는 `localhost`에서만** 동작합니다. 다른 기기에서 열 때는 HTTPS 주소로 접속해야 합니다.

## 배포 (Docker)

운영에서는 EC2의 Caddy 뒤에서 `frontend:3000` 컨테이너로 실행합니다(설계서 7.1). `next.config.ts`의 `output: "standalone"` 결과물만 담아 이미지를 만듭니다.

```bash
docker build -t easyq-frontend .                                   # 운영 (실제 API)
docker build -t easyq-frontend:demo --build-arg NEXT_PUBLIC_DEMO=true .   # 시연용 (목업)
docker run -p 3000:3000 easyq-frontend
```

- `NEXT_PUBLIC_*` 값은 **빌드할 때** 코드에 들어갑니다. 실행할 때 `-e`로 바꿀 수 없으니 용도별로 따로 빌드합니다.
- 컨테이너는 root가 아닌 `nextjs` 계정으로, `0.0.0.0:3000`에서 실행됩니다.
- API 주소 환경변수는 필요 없습니다. 브라우저는 같은 도메인의 `/api/v1`을 부르고 Caddy가 auth · backend로 나눠 보냅니다.

### 실제 서버에 반영하는 순서

프론트 이미지를 올리는 것까지만 이 레포가 자동으로 하고, 서버(EC2)에서 컨테이너를 바꾸는 것은 백엔드 레포에서 직접 실행합니다. 다른 브랜치 코드가 실수로 운영에 올라가지 않게 일부러 이렇게 나눴습니다.

1. `develop`을 `main`에 합칩니다.
2. [image 워크플로](.github/workflows/image.yml)가 이미지를 만들어 `ghcr.io/easyq-p/easyq-frontend:<커밋 SHA>`로 올립니다. 실행 요약에 커밋 SHA가 나옵니다.
3. 백엔드 레포 Actions → deploy → Run workflow(main)에서 target `frontend`, image_tag에 그 SHA를 넣어 실행합니다.
4. 반영되면 브라우저에서 강력 새로고침(Cmd+Shift+R)으로 확인합니다.

### Vercel

`vercel.json`이 있어 Vercel에도 화면은 올라가지만, **실시간 질문과 음성 인식은 동작하지 않습니다.** Vercel이 WebSocket을 넘겨 주지 못하고 백엔드(`/api/v1`)도 없기 때문입니다. 실제 동작 확인은 위의 서버 배포나 로컬(`localhost:8080`)에서 합니다.

## 환경변수

`.env.example`을 `.env.local`로 복사해서 씁니다. `.env.local`은 git에 올리지 않습니다.

| 이름 | 설명 |
|---|---|
| `NEXT_PUBLIC_DEMO` | `true`면 시연용 요소(데모 버튼 · 예시 코드 등)를 보여 줍니다. 기본값은 숨김 |
| `API_PROXY_TARGET` | 로컬 개발 전용. `/api/v1` 요청을 넘길 backend 주소 (예: `http://localhost:8000`) |
| `AUTH_PROXY_TARGET` | 로컬 개발 전용. auth 경로(`/api/v1/users` · `/api/v1/auth/*` · `/api/v1/me`)를 넘길 주소. 비우면 `API_PROXY_TARGET`으로 보냄 |

브라우저는 항상 같은 출처의 `/api/v1`만 호출합니다. 운영에서는 Caddy가 경로별로 auth · backend에 나눠 보내므로 API 주소 환경변수가 필요 없습니다. 로컬에서는 Caddy가 없으니 Next.js 개발 서버가 같은 규칙으로 대신 넘겨 줍니다([next.config.ts](next.config.ts)).

## API 호출

[lib/api/client.ts](lib/api/client.ts)의 `api`로 호출합니다. 공통 응답에서 `data`만 꺼내 주고, 실패하면 `ApiError`(`status` · `code` · `retryable` 등)를 던집니다.

```ts
import { api } from "@/lib/api/client";

const session = await api.get<Session>(`/sessions/${sid}`);
await api.patch(`/sessions/${sid}`, { status: "LIVE" }, { ifMatch: session.version });
await api.post(`/sessions/${sid}/documents/${did}/retries`, undefined, { idempotencyKey: true });
```

- 변경 요청에는 CSRF 토큰을 자동으로 붙입니다. 토큰은 메모리에만 두고, 없으면 `/auth/csrf-tokens`로 다시 받습니다.
- 가입 · 로그인 · 입장처럼 로그인 전에 부르는 API는 `{ csrf: false }`를 넘깁니다.
- 기능별 함수는 `lib/api/<이름>.ts`에 둡니다 (예: [lib/api/auth.ts](lib/api/auth.ts)).

## 화면

| 경로 | 화면 |
|---|---|
| `/` | 시작 (로그인한 상태면 홈으로 이동) |
| `/signup` · `/verify` · `/login` | 회원가입 · 이메일 인증 · 로그인 |
| `/password/forgot` · `/password/reset` | 비밀번호 찾기 · 재설정 |
| `/home` | 홈 (입장 코드 바로 입력 · 참여 중인 강연 · 보관함 · 내 강연) |
| `/join` | QR · 코드 입장 (회원 · 게스트) |
| `/live/[code]` | 청중 실시간 화면 (질문 · 공감 · 나가기) |
| `/archive` · `/archive/[id]` | 내 보관함 · 상세 |
| `/lectures` | 내 강연 목록 |
| `/lectures/new` | 강연 만들기 |
| `/lectures/[id]` | 강연 준비 (교안 · 용어 사전 · QR) |
| `/lectures/[id]/live` | 강연자 진행 화면 (음성 인식 · 전달된 질문 · 교안 추가 팝업) |
| `/lectures/[id]/report` | 강연 리포트 |
| `/me` | 내 정보 |
| `/admin/login` | 관리자 로그인 |
| `/admin` | 관리자 콘솔 (운영 지표 · 회원 · 강연 · 데이터 · 모델 · 공지 · 문의) |

## 구조

```
app/         페이지 (라우트별 폴더)
components/  공통 컴포넌트 (UI 기본 요소 · 아이콘 · QR · 요약 노트 등)
  remote/    실제 API로 동작하는 화면 (강연 준비 · 진행 · 리포트 · 보관함 · 관리자 등)
lib/
  api/       API 클라이언트 · 응답 타입 · 기능별 호출 함수
  store.ts   화면 사이에 유지되는 클라이언트 상태 (로그인 상태 · 게스트 닉네임 등)
  join.ts    입장 기록(이 기기에 남기는 힌트) · 입장 오류 문구
  stt.ts     마이크 캡처 · 음성 프레임 만들기 (음성 인식)
  useQueryTab.ts  화면 안의 탭 · 단계를 주소 쿼리에 남기는 훅
  auth.ts · account.ts   로그인 · 가입 (실제 API 호출과 데모용 가짜 로그인이 함께 있음)
  adminApi.ts   관리자 화면 공통 (오류 문구 · 로그인 만료 처리 · 로그인 화면 주소)
  mock.ts · admin.ts   데모 모드 전용 목업 데이터
  demo.ts    데모 모드 플래그 (NEXT_PUBLIC_DEMO)
```

### 데모 모드와 실제 화면

같은 경로에 화면이 두 벌 있습니다. 각 페이지 맨 아래에서 `DEMO ? <데모 화면> : <실제 화면>`으로 고릅니다.

- **데모 화면**: `app/` 페이지 안에 있고 `lib/mock.ts`의 목업 데이터로 움직입니다. 시연용입니다.
- **실제 화면**: `components/remote/`와 `lib/api/`를 씁니다. 운영 이미지는 `NEXT_PUBLIC_DEMO`를 비워서 이 쪽만 나옵니다.

새 기능은 **실제 화면 쪽에 만들면 됩니다.** 데모 화면은 시연이 필요할 때만 맞춰 줍니다.

## 브랜치

| 브랜치 | 용도 |
|---|---|
| `main` | 배포용. `develop`에서 검증된 것만 합칩니다. 합치면 프론트 이미지가 만들어집니다 |
| `develop` | 개발 통합. 작업 브랜치는 여기서 만들고 여기로 PR을 보냅니다 |
| `feature/<이름>` | 기능 작업 (예: `feature/live-documents`) |
| `fix/<이름>` | 고치는 작업 (예: `fix/session-role`) |
| `docs/<이름>` | 문서 작업 |

작업 흐름은 `작업 브랜치 → develop → main`입니다. 이미 머지된 PR의 브랜치에는 이어서 커밋하지 말고, `develop`에서 새 브랜치를 따서 작업합니다.

`develop`을 `main`에 합칠 때마다 `main`에 머지 커밋이 하나 생기고, 그게 `develop`에는 없어서 `main → develop` PR이 따라옵니다. 파일 내용은 같고(Files changed 0) 기록만 맞추는 것이라 바로 머지하면 됩니다.

## 참고

`AGENTS.md`는 `next dev`가 자동으로 만드는 파일입니다. 지우지 말고 그대로 두세요.
