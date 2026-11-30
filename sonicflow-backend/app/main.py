"""
SonicFlow backend entrypoint.

Run locally with:  uvicorn app.main:app --reload
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.api.routes import api_router
from app.api.routes.feedback import fail_interrupted_analyses
from app.config import settings
from app.intelligence.speech.transcriber import warm_up


@asynccontextmanager
async def lifespan(_: FastAPI):
    fail_interrupted_analyses()
    warm_up()
    yield


app = FastAPI(
    lifespan=lifespan,
    title=settings.APP_NAME,
    description="Real-time communication intelligence platform — backend API",
    version="0.1.0",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/", include_in_schema=False)
def open_app(request: Request) -> RedirectResponse:
    """This port is only the API, so send anyone who opens it to the app, on the same host."""
    return RedirectResponse(str(request.url.replace(port=3000, path="/", query="")))


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok", "environment": settings.ENVIRONMENT}
