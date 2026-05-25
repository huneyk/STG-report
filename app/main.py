"""StyleGrapher FastAPI 진입점.

화면 렌더링 + 서버 측 영속화 REST API + SSE 스트림을 제공한다.
사용자 식별은 브라우저별 X-Client-Id 헤더(UUID)로 처리한다.
"""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.middleware.base import BaseHTTPMiddleware

from .api import router as api_router
from .db import init_db

BASE_DIR = Path(__file__).resolve().parent.parent
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="StyleGrapher",
    description="브라우저별 client-id로 격리되는 서버 영속화 업무 보드.",
    lifespan=lifespan,
)


class PrivateHtmlCacheMiddleware(BaseHTTPMiddleware):
    """개인 데이터가 HTML 캐시로 섞이지 않도록 HTML 응답은 private 처리."""

    async def dispatch(self, request, call_next):
        response: Response = await call_next(request)
        content_type = response.headers.get("content-type", "")
        if "text/html" in content_type:
            response.headers["Cache-Control"] = "private, no-store"
        return response


app.add_middleware(PrivateHtmlCacheMiddleware)
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")
app.include_router(api_router)


@app.get("/healthz")
def healthz():
    """Render·Railway 등 PaaS 헬스 체크용 가벼운 엔드포인트."""
    return {"status": "ok"}


@app.get("/")
def board(request: Request):
    return templates.TemplateResponse(request, "board.html", {})


@app.get("/report")
def report(request: Request):
    return templates.TemplateResponse(request, "report.html", {})
