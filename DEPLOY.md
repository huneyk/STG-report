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
   | Instance Type | **Starter** (디스크 부착 필수) |
   | Health Check Path | `/healthz` |
4. **Environment** 탭에서 환경변수 추가:
   - `PORT` = `8000`
   - `PYTHONUNBUFFERED` = `1`
   - `DATA_DIR` = `/app/data`
5. **Create Web Service** → 빌드 완료 후 URL 확인

---

## 💾 데이터 영속화 (Starter 플랜 + Disk)

본 저장소의 `render.yaml`은 기본적으로 **Starter 플랜 + 1GB 영속 디스크**(`/app/data`) 로 설정돼 있습니다.

```yaml
plan: starter
disk:
  name: stylegrapher-data
  mountPath: /app/data
  sizeGB: 1
envVars:
  - key: DATA_DIR
    value: /app/data
```

→ Blueprint 적용 시 자동으로 디스크가 생성되어 SQLite 파일이 재배포·재시작 후에도 보존됩니다.

비용은 Render 정책에 따라 **Starter 인스턴스 $7/월 + Disk 1GB $0.25/월** 수준입니다 (요금은 Render 측 변경 가능).

> 디스크 크기를 늘리고 싶으면 `sizeGB` 값을 키운 뒤 push 하면 됩니다. 디스크는 **줄이는 것은 불가**하므로 처음에는 작게 시작하세요.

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

## ⚠️ Starter 플랜 운영 시 알아둘 점

- **콜드 스타트 없음**: 15분 무요청 슬립이 없어 응답 지연이 없습니다.
- **데이터 영속**: `/app/data` 가 디스크에 마운트되어 재배포·재시작 후에도 SQLite 파일이 그대로 유지됩니다.
- **단일 인스턴스**: 디스크가 한 인스턴스에 묶이기 때문에 수평 확장(여러 인스턴스 동시 실행)은 권장되지 않습니다. SQLite 특성상 단일 인스턴스 권장.
- **SSE**: Starter 이상은 장기 연결을 안정적으로 유지합니다. 그래도 클라이언트는 자동 재연결합니다.
- **디스크 백업**: Render Disk 자체는 자동 스냅샷이 없습니다. 정기적으로 `data/stylegrapher.db` 를 다운로드해서 백업하세요 (Render Shell 또는 별도 백업 잡 사용).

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
