# StyleGrapher 배포 가이드

데이터는 **서버 SQLite** (`$DATA_DIR/stylegrapher.db`) 에 저장됩니다.
무료 PaaS는 재배포·재시작 시 파일이 사라질 수 있으니, 데이터 영속이 중요하다면 **유료 플랜 + 영속 디스크** 사용을 권장합니다.

---

## ✅ 사전 준비 (한 번만)

1. GitHub에 이 저장소가 push 되어 있어야 합니다.
   - 본 저장소: `https://github.com/huneyk/STG-report.git`
   - 변경사항이 있다면 먼저 commit/push:
     ```bash
     git add .
     git commit -m "render: deployment ready"
     git push origin main
     ```
2. [https://render.com](https://render.com) 에 가입하고 **GitHub 연동**을 허용합니다.

---

## 🚀 방법 A — Blueprint 한 번에 배포 (권장)

저장소에 `render.yaml`이 있으므로 한 번에 서비스 생성이 가능합니다.

1. Render 대시보드 → **New +** → **Blueprint**
2. **Connect a repository** 에서 `huneyk/STG-report` 선택
3. Render가 `render.yaml`을 감지 → **Apply** 클릭
4. 빌드 로그(2~5분) 후 발급된 URL 접속
   - 예: `https://stylegrapher.onrender.com`
5. `/healthz` 가 `{"status":"ok"}` 를 반환하면 성공

> 첫 배포 후 `main` 브랜치에 push 하면 자동 재배포됩니다 (`autoDeploy: true`).

---

## 🛠 방법 B — 수동 Web Service (Blueprint 안 쓸 때)

1. Render 대시보드 → **New +** → **Web Service**
2. 저장소 `huneyk/STG-report` 연결
3. 설정값:
   | 항목 | 값 |
   |---|---|
   | Language | **Docker** |
   | Dockerfile Path | `./Dockerfile` |
   | Branch | `main` |
   | Instance Type | Free (또는 Starter 이상) |
   | Health Check Path | `/healthz` |
4. **Environment** 탭에서 환경변수 추가:
   - `PORT` = `8000`
   - `PYTHONUNBUFFERED` = `1`
   - `DATA_DIR` = `/app/data`
5. **Create Web Service** → 빌드 완료 후 URL 확인

---

## 💾 데이터 영속화 (Free 플랜에서는 불가)

Render **Free 플랜은 영속 디스크를 지원하지 않습니다**. 재배포·15분 비활성 슬립 후 컨테이너가 재생성되면서 SQLite 파일이 초기화될 수 있습니다.

데이터 보존이 필요하면:

1. 서비스 **Settings → Instance Type → Starter** ($7/월~) 로 업그레이드
2. **Disks** 메뉴 → **Add Disk**
   | 항목 | 값 |
   |---|---|
   | Name | `stylegrapher-data` |
   | Mount Path | `/app/data` |
   | Size | `1 GB` |
3. 저장하면 자동 재배포 → 이후 SQLite 파일이 영구 보존됨

또는 `render.yaml`의 `disk:` 블록 주석을 풀고 `plan: starter` 로 바꾼 뒤 push 해도 됩니다.

---

## 🧪 로컬에서 배포 전 테스트

```bash
docker build -t stylegrapher .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" stylegrapher
# 브라우저: http://127.0.0.1:8000
# 헬스체크: http://127.0.0.1:8000/healthz
```

볼륨(`-v ...`) 옵션으로 호스트 `data/` 를 컨테이너에 마운트하면 컨테이너를 내려도 DB 파일이 남습니다.

---

## ⚠️ 무료 플랜 운영 시 알아둘 점

- **콜드 스타트**: 15분간 요청이 없으면 컨테이너가 잠들어 다음 요청이 30~60초 지연됩니다.
- **데이터 휘발성**: 재배포·재시작 시 `data/stylegrapher.db` 가 사라질 수 있습니다.
- **SSE 끊김**: 무료 플랜 프록시는 장기 연결을 끊기도 합니다. 클라이언트는 자동 재연결하므로 일시적 끊김은 무해합니다.
- **대역폭/시간 제한**: 월 사용량을 초과하면 일시 정지됩니다. 운영용으로는 Starter 이상을 권장합니다.

---

## 🔁 대안 (참고)

### Railway
1. [https://railway.app](https://railway.app) → **New Project** → **Deploy from GitHub**
2. Dockerfile 자동 인식 → Deploy
3. **Settings → Volumes** → Mount Path `/app/data` (영속화)
4. **Settings → Networking → Generate Domain** 으로 URL 발급

### 임시 공개 URL (로컬 서버 켜둔 상태)
```bash
cloudflared tunnel --url http://127.0.0.1:8000
# 또는
npx --yes localtunnel --port 8000
```
PC를 끄면 URL도 사라집니다.
