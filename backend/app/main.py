from fastapi import FastAPI
from app.core.database import db
from app.routers import auth, users, devices, borrow, maintenance, analytics, upload, google_sheets, zalo_groups
from app.core.config import get_settings

settings = get_settings()

from fastapi.middleware.cors import CORSMiddleware

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import traceback


app = FastAPI(title="Device Management System API", version="3.0.0")

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    error_msg = traceback.format_exc()
    with open("error.log", "a", encoding="utf-8") as f:
        f.write(f"Exception on {request.url}:\n{error_msg}\n{'-'*50}\n")
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error", "error": str(exc)}
    )
# Set all CORS enabled origins
origins = [
    "http://localhost",
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://192.168.20.217:5173", # Network Access
    "http://192.168.254.1:5173",
    "http://192.168.10.1:5173",
    "https://dms.share4happy.com",
    "http://dms.share4happy.com",
    "https://dms.talab.io.vn",
    "http://dms.talab.io.vn",
    "https://dms.s4h.edu.vn",
    "http://dms.s4h.edu.vn",

]


app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.staticfiles import StaticFiles

from app.routers import settings as settings_router

app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["authentication"])
app.include_router(users.router, prefix=f"{settings.API_V1_STR}/users", tags=["users"])
app.include_router(devices.router, prefix=f"{settings.API_V1_STR}/devices", tags=["devices"])
app.include_router(borrow.router, prefix=f"{settings.API_V1_STR}/borrow", tags=["borrow"])
app.include_router(maintenance.router, prefix=f"{settings.API_V1_STR}/maintenance", tags=["maintenance"])
app.include_router(analytics.router, prefix=f"{settings.API_V1_STR}/analytics", tags=["analytics"])
app.include_router(upload.router, prefix=f"{settings.API_V1_STR}/upload", tags=["upload"])
app.include_router(google_sheets.router, prefix=f"{settings.API_V1_STR}/sheets", tags=["google-sheets"])
app.include_router(settings_router.router, prefix=f"{settings.API_V1_STR}/settings", tags=["settings"])
app.include_router(zalo_groups.router, prefix=f"{settings.API_V1_STR}/zalo-groups", tags=["zalo-groups"])

app.mount(f"{settings.API_V1_STR}/static", StaticFiles(directory="static"), name="static")

@app.on_event("startup")
async def startup_db_client():
    await db.connect_to_database()
    
    # Khởi chạy các tác vụ chạy ngầm định kỳ
    import asyncio
    from app.services.background_tasks import run_periodic_tasks
    asyncio.create_task(run_periodic_tasks())

@app.on_event("shutdown")
async def shutdown_db_client():
    db.close_database_connection()

@app.get("/")
async def root():
    return {"message": "Welcome to Device Management System API"}
