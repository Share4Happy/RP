import os
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import Optional
from app.core.config import get_settings
from app.models.user import UserInDB
from app.core.dependencies import get_current_active_admin

router = APIRouter()
settings = get_settings()

class GoogleSheetConfigSchema(BaseModel):
    sheet_id: Optional[str] = None
    sheet_range: Optional[str] = None

@router.get("/google-sheets", response_model=GoogleSheetConfigSchema)
async def get_google_sheets_config(current_user: UserInDB = Depends(get_current_active_admin)):
    """Lấy cấu hình Google Sheets hiện tại (Chỉ dành cho Admin)"""
    return GoogleSheetConfigSchema(
        sheet_id=settings.GOOGLE_SHEET_ID,
        sheet_range=settings.GOOGLE_SHEET_RANGE
    )

def update_env_variable(key: str, new_value: str, env_filepath: str = ".env"):
    """Hàm Helper: Cập nhật file .env với giá trị mới."""
    if not os.path.exists(env_filepath):
        # Nếu chưa có file .env thì tạo mới
        with open(env_filepath, "w", encoding="utf-8") as file:
            file.write(f"{key}={new_value}\n")
        return

    # Mở đọc cấu hình cũ
    with open(env_filepath, "r", encoding="utf-8") as file:
        lines = file.readlines()

    key_found = False
    with open(env_filepath, "w", encoding="utf-8") as file:
        for line in lines:
            if line.startswith(f"{key}="):
                file.write(f"{key}={new_value}\n")
                key_found = True
            else:
                file.write(line)
        
        # Thêm mới nếu chưa có
        if not key_found:
            # Thêm newline nếu dòng cuối không kết thúc bằng newline
            if lines and not lines[-1].endswith("\n"):
                file.write("\n")
            file.write(f"{key}={new_value}\n")

@router.post("/google-sheets", response_model=GoogleSheetConfigSchema)
async def update_google_sheets_config(
    config: GoogleSheetConfigSchema, 
    current_user: UserInDB = Depends(get_current_active_admin)
):
    """Cập nhật cấu hình Google Sheets (Chỉ dành cho Admin)"""
    # 1. Update In-Memory Settings
    if config.sheet_id is not None:
        settings.GOOGLE_SHEET_ID = config.sheet_id
    if config.sheet_range is not None:
        settings.GOOGLE_SHEET_RANGE = config.sheet_range
        
    # 2. Update .env File
    try:
        if config.sheet_id is not None:
            update_env_variable("GOOGLE_SHEET_ID", config.sheet_id)
        if config.sheet_range is not None:
            update_env_variable("GOOGLE_SHEET_RANGE", config.sheet_range)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Không thể lưu vào file .env: {str(e)}")

    return config
