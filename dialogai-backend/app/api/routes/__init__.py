from fastapi import APIRouter

from app.api.routes import admin, analytics, auth, cv, feedback, reports, sessions

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(sessions.router)
api_router.include_router(analytics.router)
api_router.include_router(feedback.router)
api_router.include_router(reports.router)
api_router.include_router(cv.cv_router)
api_router.include_router(cv.admin_ext_router)
api_router.include_router(admin.router)
