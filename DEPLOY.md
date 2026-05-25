# StyleGrapher 배포 (공개 URL)

데이터는 여전히 **각 사용자 브라우저 localStorage**에만 저장됩니다. 서버는 화면만 제공합니다.

## 방법 1: Render.com (무료, 권장)

1. [https://render.com](https://render.com) 가입
2. GitHub에 이 프로젝트 푸시 (또는 Render Dashboard → **New** → **Web Service**)
3. **Deploy from GitHub** 선택 후 저장소 연결
4. 설정:
   - **Language**: Docker
   - **Dockerfile Path**: `./Dockerfile`
   - **Instance Type**: Free
5. **Create Web Service** → 빌드 후 URL 발급  
   예: `https://stylegrapher.onrender.com`

`render.yaml`이 있으면 **New → Blueprint**로 한 번에 배포할 수도 있습니다.

## 방법 2: Railway

1. [https://railway.app](https://railway.app) 가입
2. **New Project** → **Deploy from GitHub** (또는 CLI)
3. Dockerfile 자동 인식 → Deploy
4. **Settings → Networking → Generate Domain**  
   예: `https://stylegrapher-production.up.railway.app`

## 방법 3: 임시 공개 URL (로컬 서버 실행 중일 때)

같은 PC에서 `uvicorn`이 켜져 있을 때:

```powershell
npx --yes localtunnel --port 8000
```

터미널에 나온 `https://xxxx.loca.lt` 주소를 공유합니다. (PC를 끄면 URL도 사라집니다.)

---

## 로컬에서 배포 전 테스트

```powershell
docker build -t stylegrapher .
docker run -p 8000:8000 stylegrapher
```

브라우저: http://127.0.0.1:8000
