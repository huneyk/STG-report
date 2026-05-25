# StyleGrapher 배포 (공개 URL)

데이터는 **서버 SQLite** (`data/stylegrapher.db`) 에 저장됩니다.  
무료 PaaS는 컨테이너 재배포·재시작 시 파일이 소실될 수 있으니, **데이터 영속이 중요하다면 영속 디스크/볼륨이 보장되는 플랜을 사용**하세요.

## 방법 1: Render.com

1. [https://render.com](https://render.com) 가입
2. GitHub에 이 프로젝트 푸시 (또는 Render Dashboard → **New** → **Web Service**)
3. **Deploy from GitHub** 선택 후 저장소 연결
4. 설정:
   - **Language**: Docker
   - **Dockerfile Path**: `./Dockerfile`
   - **Instance Type**: Free (단, 디스크 영속성 없음 → 데이터 손실 위험) / Paid (Persistent Disk 부착 권장)
5. (선택) **Disks**에서 영속 디스크를 만들고 **Mount Path**를 `/app/data` 로 지정하면 SQLite 파일이 보존됩니다.
6. **Create Web Service** → 빌드 후 URL 발급  
   예: `https://stylegrapher.onrender.com`

`render.yaml`이 있으면 **New → Blueprint**로 한 번에 배포할 수도 있습니다.

## 방법 2: Railway

1. [https://railway.app](https://railway.app) 가입
2. **New Project** → **Deploy from GitHub** (또는 CLI)
3. Dockerfile 자동 인식 → Deploy
4. **Settings → Volumes**에서 볼륨을 만들고 **Mount Path**를 `/app/data` 로 지정 (데이터 영속용)
5. **Settings → Networking → Generate Domain**  
   예: `https://stylegrapher-production.up.railway.app`

## 방법 3: 임시 공개 URL (로컬 서버 실행 중일 때)

같은 PC에서 `uvicorn`이 켜져 있을 때:

```powershell
npx --yes localtunnel --port 8000
```

또는 (Cloudflare Tunnel)

```bash
cloudflared tunnel --url http://127.0.0.1:8000
```

터미널에 나온 임시 URL을 공유합니다. PC를 끄면 URL도 사라집니다.

---

## 로컬에서 배포 전 테스트

```bash
docker build -t stylegrapher .
docker run -p 8000:8000 -v "$(pwd)/data:/app/data" stylegrapher
```

브라우저: http://127.0.0.1:8000

`-v "$(pwd)/data:/app/data"` 옵션으로 호스트의 `data/` 디렉토리를 컨테이너에 마운트하면 컨테이너를 내려도 SQLite 파일이 그대로 남습니다.
