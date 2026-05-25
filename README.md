# StyleGrapher

업무를 **4개 영역(사분면)** 으로 나누고, 각 칸에 카드를 추가·이동·완료 처리하는 개인 업무 운영 툴입니다.  
모든 데이터는 **서버 SQLite**에 저장되며, 같은 브라우저로 다시 접속하면 자동으로 본인 데이터를 불러옵니다.

| 화면 | 경로 | 설명 |
|---|---|---|
| 오늘 업무 보드 | `/` | 4사분면 카드 보드 (추가/이동/완료/상태) |
| 업무보고 | `/report` | 날짜별 완료·딜레이·이슈·담당자 변경 자동 정리 |

---

## 데이터 저장 정책 (중요)

| 항목 | 설명 |
|---|---|
| 저장 위치 | **서버 SQLite** (`data/stylegrapher.db`) |
| 사용자 구분 | 브라우저별로 자동 발급되는 `stylegrapher-client-id` (UUID) — 모든 API 요청에 `X-Client-Id` 헤더로 전송 |
| 격리 | 같은 URL을 써도 **기기·브라우저 프로필마다 데이터 분리** |
| 실시간 동기화 | 같은 client_id의 다른 탭/기기는 **SSE** (`/api/events`)로 즉시 반영 |
| 기존 localStorage | 첫 접속 시 구버전 localStorage 데이터가 **자동으로 서버에 1회 업로드** 후 로컬에서 제거 |

> **주의:** 한 대의 PC에서 **같은 브라우저 프로필**을 여러 사람이 함께 쓰면 같은 client_id로 접속되므로 데이터도 공유됩니다. 개인 노트북·개인 브라우저 계정으로 사용하세요.
>
> 시크릿 창/다른 브라우저로 열면 새 client_id가 발급되어 빈 보드가 나타납니다.

---

## 빠른 시작

### macOS / Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Windows (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

브라우저로 접속: `http://127.0.0.1:8000`

> 첫 실행 시 `data/stylegrapher.db` 파일이 자동 생성됩니다.  
> 모든 카드·보고 기록은 이 파일 하나에 들어 있으므로 백업/이전은 이 파일만 복사하면 됩니다.

---

## 사용법

### 1) 사분면(영역) 이름 바꾸기

보드 상단의 사분면 제목(예: "영역 1")을 클릭해서 원하는 이름으로 수정한 뒤 **Tab** 또는 **포커스 해제**하면 저장됩니다.  
빈 값으로 두면 기본 이름으로 되돌아갑니다.

### 2) 카드 추가

각 사분면 하단의 입력창에 제목을 입력하고 **+** 버튼(또는 Enter)을 누르면 추가됩니다.

### 3) 카드 이동 (드래그 & 드롭)

카드를 잡아 다른 사분면 위로 드롭하면 이동됩니다.  
이동된 카드는 해당 사분면 맨 아래에 배치됩니다.

### 4) 카드 완료 / 완료 해제

카드 왼쪽 체크박스를 클릭합니다.

- 체크 → 카드가 회색 처리되고 **오늘 업무보고의 "완료" 섹션에 자동 기록**됩니다.
- 다시 체크 해제 → 오늘 보고 기록도 자동 제거됩니다.

### 5) 카드 제목 수정

카드 제목을 **더블클릭**하면 입력 상태로 바뀝니다.  
Enter로 저장, Esc로 취소.  
오늘 보고 기록의 제목도 함께 갱신됩니다.

### 6) 카드 삭제

카드 오른쪽 끝의 **×** 버튼.  
삭제 시 그 카드의 모든 보고 기록도 같이 제거됩니다 (모든 날짜 포함).

### 7) 카드 상태 마크 (딜레이 / 이슈 / 담당자 변경)

카드 아래쪽 칩 3개:

- **딜레이** — 지연 표시
- **이슈** — 문제 발생 표시  
- **담당자 변경** — 클릭 시 메모(담당자 등) 입력 프롬프트

같은 칩을 다시 누르면 해제됩니다. 한 카드는 동시에 하나의 상태만 가질 수 있습니다.  
상태를 설정하면 오늘 업무보고의 해당 섹션에 자동 기록됩니다.

### 8) 업무보고 페이지 (`/report`)

오늘 보드에서 일어난 모든 행동(완료/딜레이/이슈/담당자 변경)이 **자동으로** 섹션별로 정리됩니다.

- "완료" 섹션은 오늘 체크된 카드 목록
- "딜레이/이슈/담당자 변경" 섹션은 각 상태로 마크된 카드 목록
- 카드 제목, 사분면 이름, 메모(있을 때)가 표시됩니다.

### 9) 날짜 선택

상단 헤더의 날짜 버튼(예: `2026.05.25`)을 클릭하면 보고 기록이 있는 모든 날짜가 드롭다운으로 표시됩니다.

- **오늘**: 현재 카드 상태 그대로 실시간 반영
- **과거 날짜**: 그 날의 보고 기록을 그대로 표시
- URL: `/report?date=2026-05-20` 처럼 쿼리스트링으로도 직접 접근 가능

### 10) 여러 탭/기기 동시 사용

같은 브라우저에서 보드와 업무보고를 두 탭으로 열어두면, 한쪽에서의 변경이 즉시 반대쪽에 반영됩니다 (Server-Sent Events).  
다른 기기에서도 같은 client_id로 접속하면 똑같이 실시간으로 동기화됩니다.

### 11) 기존 localStorage 데이터에서 이주

이전 버전(localStorage 전용)을 쓰던 사용자가 같은 브라우저로 접속하면:

1. localStorage의 기존 스냅샷이 자동으로 서버에 1회 업로드됩니다.
2. 업로드 성공 후 localStorage 키들이 정리됩니다.
3. 두 번째 접속부터는 서버 데이터만 사용합니다.

서버에 이미 데이터가 있으면 마이그레이션은 건너뜁니다(덮어쓰기 방지).

### 12) 다른 사용자로 전환 / 데이터 초기화

브라우저 콘솔에서:

```js
localStorage.removeItem("stylegrapher-client-id");
location.reload();
```

→ 새 client_id가 발급되어 빈 보드가 나타납니다. 기존 client_id의 서버 데이터는 그대로 보존됩니다.

> 시크릿 창으로 열어도 같은 효과입니다.

---

## URL 구조

| URL | 설명 |
|---|---|
| `/` | 오늘 업무 보드 |
| `/report` | 오늘 업무보고 |
| `/report?date=YYYY-MM-DD` | 특정 날짜 업무보고 |
| `/docs` | FastAPI Swagger UI (API 문서) |
| `/redoc` | ReDoc API 문서 |

---

## API 레퍼런스

모든 엔드포인트는 `X-Client-Id` 헤더를 요구합니다. SSE는 EventSource 제약으로 쿼리스트링도 허용합니다.

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/state` | 현재 client_id 전체 상태 조회 (자동 시드) |
| POST | `/api/migrate` | localStorage v3 스냅샷 흡수 (서버 빈 상태일 때만) |
| POST | `/api/quadrants/{quadrant_id}/rename` | 사분면 이름 변경 |
| POST | `/api/cards` | 카드 추가 — `{quadrantId, title}` |
| PATCH | `/api/cards/{card_id}/title` | 제목 수정 — `{title}` |
| POST | `/api/cards/{card_id}/toggle` | 완료 토글 + 보고 로그 동기화 |
| POST | `/api/cards/{card_id}/status` | 상태 설정 — `{status, note?}` |
| DELETE | `/api/cards/{card_id}/status` | 상태 해제 |
| POST | `/api/cards/{card_id}/move` | 사분면 이동 — `{quadrantId}` |
| DELETE | `/api/cards/{card_id}` | 카드 삭제 (관련 보고 로그 동반 삭제) |
| GET | `/api/events?client_id=...` | SSE 스트림 (변경 시 `{"type":"changed"}` 푸시) |

예시 (curl):

```bash
CID="my-test-client"

curl -s -H "X-Client-Id: $CID" http://127.0.0.1:8000/api/state

curl -s -X POST -H "X-Client-Id: $CID" -H "Content-Type: application/json" \
     -d '{"quadrantId":"q1","title":"오늘 할 일"}' \
     http://127.0.0.1:8000/api/cards

curl -s -X POST -H "X-Client-Id: $CID" \
     http://127.0.0.1:8000/api/cards/1/toggle
```

---

## 프로젝트 구조

```
stg-report/
├── app/
│   ├── main.py        # FastAPI 진입점, 미들웨어, 템플릿 라우트
│   ├── api.py         # REST + SSE 라우터
│   ├── db.py          # SQLAlchemy 엔진/세션/모델
│   ├── schemas.py     # 요청·응답 Pydantic 스키마
│   └── events.py      # client_id별 인메모리 SSE 큐
├── templates/
│   ├── base.html
│   ├── board.html
│   └── report.html
├── static/
│   ├── store.js       # 인메모리 캐시 + 낙관적 업데이트 + SSE 구독
│   ├── board.js
│   ├── report.js
│   ├── header-date.js
│   └── style.css
├── data/
│   └── stylegrapher.db   # 자동 생성, gitignore 처리됨
├── requirements.txt
├── Dockerfile
├── render.yaml
└── README.md
```

---

## 백업 & 초기화

- **백업**: `data/stylegrapher.db` 파일 하나만 복사하면 끝.
- **다른 PC로 이전**: 같은 파일을 그대로 복사 → 같은 브라우저(같은 client_id)로 접속.
- **전체 초기화**: 서버 정지 → `data/stylegrapher.db` 삭제 → 서버 재시작 (다음 접속 시 빈 보드).
- **특정 사용자만 초기화**: 해당 브라우저에서 위의 "다른 사용자로 전환" 명령으로 새 client_id 발급.

---

## 트러블슈팅 / FAQ

**Q. 보드가 비어 있어요. 데이터가 사라진 건가요?**  
A. 시크릿 창이거나, 브라우저의 `localStorage`가 비워져 client_id가 새로 발급된 경우입니다. 이전 client_id를 알고 있다면 콘솔에서 `localStorage.setItem("stylegrapher-client-id", "이전-UUID")` 후 새로고침하면 복구됩니다.

**Q. 한 카드에 딜레이와 이슈를 동시에 표시할 수 있나요?**  
A. 아니요. 한 카드는 하나의 상태만 가질 수 있습니다. 다른 칩을 누르면 기존 상태가 자동 해제됩니다.

**Q. 과거 날짜 보고를 수정할 수 있나요?**  
A. 현재 버전에서는 과거 보고는 **읽기 전용**입니다. 카드를 삭제하면 모든 날짜의 해당 카드 보고가 함께 사라집니다.

**Q. 여러 사용자가 같이 쓰려면요?**  
A. 현재 인증 없이 client_id로만 격리합니다. 진짜 다중 사용자가 필요하면 사용자명/비밀번호 기반 로그인 도입이 필요합니다 (확장 가능).

**Q. SSE가 안 보여요. 변경이 다른 탭에 안 반영돼요.**  
A. 일부 프록시(특히 무료 PaaS의 리버스 프록시)는 SSE 스트림을 끊을 수 있습니다. 클라이언트는 EventSource 자동 재연결을 사용하지만, 그래도 안되면 페이지를 다시 열면 최신 상태로 동기화됩니다.

---

## 아키텍처 요약

| 레이어 | 파일 | 책임 |
|---|---|---|
| HTTP | `app/main.py` | FastAPI 앱, HTML 캐시 제어, 템플릿 라우트 |
| REST/SSE | `app/api.py` | `/api/*` 엔드포인트 |
| DB | `app/db.py` | SQLAlchemy 엔진·세션·ORM 모델 (`Client`/`Quadrant`/`Card`/`ReportLog`) |
| 스키마 | `app/schemas.py` | Pydantic 요청/응답 모델 |
| Pub/Sub | `app/events.py` | client_id별 인메모리 SSE 큐 |
| Frontend Store | `static/store.js` | 인메모리 캐시 + 낙관적 업데이트 + SSE 구독 + 마이그레이션 |

낙관적 업데이트(optimistic update) 흐름:

1. 사용자 동작 (예: 카드 추가)
2. `store.js`가 로컬 캐시를 즉시 갱신하고 UI 다시 그림
3. 백그라운드로 서버에 POST
4. 서버 응답으로 받은 권위 있는 상태(server-of-truth)로 캐시를 교체
5. 같은 client_id의 다른 탭/기기에는 SSE로 변경 알림 → 자동 재조회

---

## 공개 URL 배포

배포 방법은 [DEPLOY.md](DEPLOY.md) 참고 (Render.com, Railway, Docker 등).

요약:
- `render.yaml` 포함 → Render **New → Blueprint** 한 번에 배포 가능
- 헬스 체크: `/healthz`
- 컨테이너 내 DB 경로: `$DATA_DIR` (기본 `/app/data`) → SQLite 파일 위치
- Free 플랜은 영속 디스크 미지원 → 데이터 보존 필요 시 Starter 이상 + Disk `/app/data` 마운트

> SQLite 파일(`$DATA_DIR/stylegrapher.db`)이 컨테이너 재배포 시 사라지지 않도록 **영속 디스크/볼륨**을 `/app/data` 경로에 마운트해야 합니다. Render/Railway 등 무료 플랜은 파일 영속을 보장하지 않으므로 데이터 손실이 발생할 수 있다는 점에 주의하세요.

---

## 라이선스

내부 사용 도구. 별도 라이선스 미부여.
