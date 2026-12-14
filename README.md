# 김사부 (k-sabu.com)

난간·휀스·대문·데크·금속구조물 제작/시공 업체 **난간닥터 김사부**의 홈페이지입니다.
시공사례 게시판, 문의 폼, 관리자 화면으로 구성되며 네이버 블로그의 시공사례 글을 매일 자동으로 가져옵니다.
상담신청이 들어오면 관리자에게 문자로 알립니다.
Supabase 무료 플랜의 자동 일시정지를 막기 위해 매일 DB를 한 번 조회합니다.

- 운영 URL: https://k-sabu.com
- 네이버 블로그: https://blog.naver.com/k_sabu

## 기술 스택

- Next.js 16 (App Router) / React 18 / TypeScript
- Tailwind CSS 3
- Supabase (PostgreSQL) — `works`, `inquiries` 테이블
- Draft.js — 시공사례 본문 에디터 (본문은 Draft.js raw JSON으로 저장)
- Vercel — 호스팅 + Cron
- 센드온(sendon.io) + Fixie — 상담신청 문자 알림 (고정 IP 프록시 경유)

## 시작하기

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
npm run start
```

`.env.local` 에 아래 환경변수가 필요합니다.

| 변수 | 용도 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `CRON_SECRET` | Vercel Cron 요청 검증용 시크릿. **Vercel 환경변수에도 반드시 설정**해야 함 (미설정 시 크론이 항상 401로 거부됨). `blog-crawl`, `db-keepalive` 두 크론이 함께 사용 |
| `SENDON_ID` / `SENDON_API_KEY` | (선택) 상담신청 문자 알림용 [센드온](https://www.sendon.io) 계정 ID와 API KEY(마이페이지 > API KEY). 미설정 시 문자 발송만 건너뜀. 센드온 **IP 화이트리스트** 등록 필요 |
| `SMS_SENDER` | (선택) 발신번호. 센드온에 **사전 등록된 번호**여야 함 |
| `FIXIE_URL` | (선택) [Fixie](https://usefixie.com) 고정 IP 프록시 URL. Vercel은 발신 IP가 고정되지 않으므로 운영 환경에서는 필요하며, Fixie 고정 IP를 센드온 화이트리스트에 등록해야 함. 미설정 시 프록시 없이 직접 호출 |
| `SMS_ADMIN_RECEIVERS` | (선택) 알림 받을 번호. 여러 개면 쉼표로 구분 (예: `01012345678,01098765432`) |

> `package.json`의 `works:*` 스크립트(`scripts/*.mjs`)는 과거 데이터 마이그레이션용이며 현재 저장소에는 파일이 없습니다.

## 디렉터리 구조

```
app/
  page.tsx                    메인
  works/                      시공사례 목록 / 상세
  contact/                    문의 폼
  admin/                      관리자 (시공사례 관리, 등록/수정, 블로그 불러오기, 문의 확인)
  api/
    works/                    시공사례 CRUD
    contact/                  문의 저장 (inquiries) + 관리자 문자 알림
    blog-crawl/               네이버 블로그 → 시공사례 수동 가져오기 (POST { date }, 인증 없음 — 의도된 설정)
    cron/blog-crawl/          Vercel Cron 진입점 (GET, CRON_SECRET 필요)
    cron/db-keepalive/        Supabase 자동 일시정지 방지용 매일 조회 (GET, CRON_SECRET 필요)
    thumbnails/[id]/          base64 썸네일 → 이미지 응답 (DB 조회 실패 시에도 404)
    img-proxy/                네이버 이미지 프록시 (pstatic.net 도메인만 허용)
    revalidate/               ISR 캐시 무효화
  sitemap.ts
components/
  DraftEditor.tsx             Draft.js 기반 에디터
  Navbar / Footer / WorkCard
lib/
  blog-crawl.ts               네이버 블로그 수집 로직 (관리자 API·크론 공용)
  supabase.ts                 Supabase 클라이언트
  sms.ts                      센드온 문자 발송 (Fixie 프록시 경유)
  types.ts                    WorkPost, WorkCategory, 카테고리 라벨
  storage.ts
vercel.json                   Cron 스케줄 (blog-crawl, db-keepalive)
```

## 네이버 블로그 자동 수집 (Cron)

### 동작 흐름

1. `vercel.json` 의 스케줄 `0 16 * * *` (UTC) = **매일 01:00 KST** 에 Vercel이 `GET /api/cron/blog-crawl` 호출
2. 크론 라우트가 `Authorization: Bearer <CRON_SECRET>` 을 검증한 뒤, **전날(D-1, KST) 날짜**로 `crawlBlog()` (`lib/blog-crawl.ts`) 직접 실행. Vercel Cron은 Deployment Protection이 걸린 `*.vercel.app` 호스트로 들어오므로 HTTP로 재호출하면 안 됨. 실패 시 500 반환
3. `crawlBlog()` 가 해당 날짜에 올라온 블로그 글을 찾아 `works` 테이블에 등록하고 `/works`, `/sitemap.xml` 등의 캐시를 갱신

### 글 찾는 방법 (`lib/blog-crawl.ts`)

| 순서 | 소스 | 비고 |
|---|---|---|
| 1차 | RSS `https://rss.blog.naver.com/k_sabu.xml` | 정확한 발행 시각(`pubDate`) 사용. 링크는 `…/k_sabu/{logNo}?fromRss=true…` 형식이라 쿼리스트링을 허용해 logNo 추출 |
| 2차 | `PostTitleListAsync.naver` 페이지 API | RSS에서 못 찾을 때 폴백. **24시간 이내 글은 `addDate`가 `"8시간 전"` 같은 상대 시간으로 오므로** `normalizeNaverAddDate()` 가 현재 시각 기준으로 역산 |

### 등록 규칙

- **제목에 `시공사례` 가 포함된 글만 등록** (`isWorkCasePost`). 정보성/홍보 글은 결과에 `"시공사례 글이 아님 (건너뜀)"` 으로 표시되고 저장되지 않음
- 제목 앞의 `<시공사례>` / `[시공사례]` 접두어는 `cleanTitle()` 로 제거 후 저장
- 중복 여부는 **정리된 제목**으로 `works.title` 을 조회해 판단
- 카테고리는 제목 키워드로 자동 감지 (`detectCategory`: 난간→railing, 대문→gate, 데크→deck, 휀스/펜스→fence, 금속/철제/구조물/스틸/알루미늄→metal, 기본 fence)
- 본문은 `se-main-container` 에서 헤딩/문단/이미지를 순서대로 추출해 Draft.js raw JSON으로 변환. 인사말·전화번호 등 상투 문구는 `BOILERPLATE_PATTERNS` 로 제거
- 첫 번째 이미지를 base64 로 인코딩해 썸네일로 저장

### 수동 실행 / 문제 확인

- 관리자 화면(`/admin`) → "블로그 불러오기" 에서 날짜를 지정해 수동 실행할 수 있습니다. 응답의 `message`, `results[].error`, `scrapeDebug` 로 원인을 확인할 수 있습니다.
- 크론 라우트를 직접 호출해 보려면:
  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://k-sabu.com/api/cron/blog-crawl
  ```
- 크론 응답/로그 구분 (Vercel → Settings → Cron Jobs → View Logs, 로그 검색어 `[cron] blog-crawl`):

  | 상태 | 의미 |
  |---|---|
  | `200`, `imported` 1 이상 | 등록 성공 |
  | `200`, `imported` 0 | 전날 글이 없거나 모두 건너뜀 (`results[].skipped: true` = 비시공사례·중복) |
  | `401` | `CRON_SECRET` 미설정 또는 불일치 |
  | `500` | 글 저장 실패, 블로그 목록 조회 실패 또는 예외 — 에러 로그 확인 |

- `k-sabu.com` 으로 직접 호출해 성공해도 Vercel 자동 실행(`*.vercel.app` 호스트)까지 검증되는 것은 아니므로, 자동 실행 여부는 위 로그로 확인하세요.
- 응답의 `source` 가 `rss` 면 1차 경로, `page` 면 폴백 경로로 찾은 것입니다.

### 알려진 제약

- 네이버가 RSS 링크 형식이나 `addDate` 형식을 바꾸면 수집이 멈출 수 있습니다. 위 "수동 실행"으로 `scrapeDebug.posts[].kstDate` 가 `(파싱 실패)` 인지 확인하세요.
- 전날 글만 조회하고 재시도하지 않습니다. 실행이 실패한 날의 글은 "블로그 불러오기"로 수동 등록해야 합니다.
- 중복을 제목으로만 판단하므로, 등록 후 블로그나 사이트에서 제목을 바꾼 글의 날짜를 다시 수집하면 중복 등록됩니다.
- sitemap 은 블로그 수집 때와 배포 때만 갱신됩니다. 관리자 화면에서 직접 등록/수정/삭제한 내용은 다음 갱신 때 반영됩니다.
- Vercel Hobby 플랜은 크론이 하루 1회, 예정 시각에서 다소 지연되어 실행될 수 있습니다.

## Supabase 일시정지 방지 (Cron)

Supabase 무료 플랜은 일정 기간 요청이 없으면 프로젝트를 자동으로 일시정지합니다. 일시정지되면 시공사례 목록은 캐시로 잠시 보이지만 썸네일(`/api/thumbnails/[id]`)이 404가 되어 사진이 깨지고, 문의 저장도 실패합니다.

- `vercel.json` 의 `0 3 * * *` (UTC) = **매일 12:00 KST** 에 `GET /api/cron/db-keepalive` 가 `works` 를 1건 조회합니다. 블로그 수집 크론은 전날 글이 없으면 DB를 건드리지 않으므로 따로 둡니다.
- 로그 검색어 `[cron] db-keepalive` — `ok` 면 정상, `실패` 면 DB 연결 문제입니다. `401` 이면 `CRON_SECRET` 설정을 확인하세요.
- 직접 호출해 보려면:
  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://k-sabu.com/api/cron/db-keepalive
  ```
- 일시정지 상태에서는 Supabase 호출이 `526: Invalid SSL certificate` (호스트명에 `hibernation-pool`) 로 실패합니다.
- 이미 일시정지된 경우: Supabase 대시보드에서 **Restore project**. "Healthy" 표시 후에도 몇 분간 조회가 실패할 수 있으니, 사진이 계속 깨지면 잠시 뒤 강력 새로고침(Ctrl+Shift+R)으로 확인하세요.

## 상담신청 문자 알림

### 동작 흐름

1. `POST /api/contact` 가 문의를 `inquiries` 테이블에 저장하고 응답
2. 응답 이후 `after()` 로 `sendSms()` (`lib/sms.ts`) 실행 → `SMS_ADMIN_RECEIVERS` 에게 `{이름} / {연락처}
상담 신청했어요.` 발송
3. 문자 발송이 실패해도 문의 저장/응답에는 영향 없음 (로그만 남김)

- 90바이트(한글 2, ASCII 1 기준) 이하면 SMS, 넘으면 LMS로 발송
- 센드온은 IP 화이트리스트가 필수라, Vercel에서는 `FIXIE_URL` 의 고정 IP 프록시를 거쳐 `https://api.sendon.io/v2/messages/sms` 를 호출

### 운영 설정 체크리스트

- 센드온: 발신번호(`SMS_SENDER`) 사전 등록, Fixie 고정 IP를 IP 화이트리스트에 등록
- **발신번호 통신사 부가서비스 확인**: KT의 `번호도용 문자차단` 처럼 발신번호 도용을 막는 서비스가 가입돼 있으면 API는 성공(`code: 200`)을 돌려줘도 문자가 도착하지 않음. 마이케이티 앱 등에서 해당 부가서비스를 해지해야 함
- Vercel: `SENDON_ID`, `SENDON_API_KEY`, `SMS_SENDER`, `SMS_ADMIN_RECEIVERS`, `FIXIE_URL` 을 Production 환경변수로 등록 (`SENDON_API_KEY`, `FIXIE_URL` 은 Sensitive 권장). **등록/변경 후 Redeploy 해야 반영됨**

### 문제 확인

Vercel → Deployments → Logs 에서 `/api/contact` 로그 확인

| 로그 | 원인 |
|---|---|
| `SMS 알림 건너뜀: … 미설정` | 환경변수 누락 또는 등록 후 Redeploy 안 함 |
| `SMS 발송 실패: <status> <body>` | 센드온 응답 오류 (IP 화이트리스트, 발신번호 미등록, 인증 오류 등) — body 참고 |
| 오류 로그 없는데 문자 미수신 | 발신번호 통신사 차단(번호도용 문자차단 등) 또는 센드온 콘솔 발송내역에서 실패 사유 확인 |
