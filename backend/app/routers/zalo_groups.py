from fastapi import APIRouter, Depends, HTTPException, status
from google.oauth2 import service_account
from googleapiclient.discovery import build
import os
from pydantic import BaseModel
from typing import Optional, List
from bson import ObjectId
from datetime import datetime
from app.core.database import db
from app.models.user import UserInDB
from app.core.dependencies import get_current_active_admin
from app.core.config import get_settings as _cfg

import logging
logger = logging.getLogger(__name__)

router = APIRouter()

class ZaloGroupCreate(BaseModel):
    zalo_id: str
    name: str
    member_count: Optional[int] = 0
    notifications_enabled: bool = True

class ZaloGroupUpdate(BaseModel):
    name: Optional[str] = None
    member_count: Optional[int] = None
    notifications_enabled: Optional[bool] = None

class ZaloGroupResponse(BaseModel):
    id: str
    zalo_id: str
    name: str
    member_count: int
    notifications_enabled: bool
    created_at: Optional[str] = None

def _serialize(doc: dict) -> dict:
    doc["id"] = str(doc.pop("_id"))
    if "created_at" in doc and doc["created_at"]:
        doc["created_at"] = doc["created_at"].isoformat()
    return doc

@router.get("/", response_model=List[ZaloGroupResponse])
async def list_zalo_groups(current_user: UserInDB = Depends(get_current_active_admin)):
    """Lấy danh sách nhóm Zalo đã cấu hình (Chỉ Admin)"""
    groups = await db.get_db()["zalo_groups"].find().sort("created_at", -1).to_list(100)
    return [_serialize(g) for g in groups]

@router.post("/", response_model=ZaloGroupResponse, status_code=status.HTTP_201_CREATED)
async def create_zalo_group(
    group_in: ZaloGroupCreate,
    current_user: UserInDB = Depends(get_current_active_admin)
):
    """Thêm nhóm Zalo mới (Chỉ Admin)"""
    # Kiểm tra trùng zalo_id
    existing = await db.get_db()["zalo_groups"].find_one({"zalo_id": group_in.zalo_id})
    if existing:
        raise HTTPException(status_code=400, detail=f"Nhóm có Zalo ID '{group_in.zalo_id}' đã tồn tại")
    
    doc = group_in.dict()
    doc["created_at"] = datetime.utcnow()
    doc["updated_at"] = datetime.utcnow()
    
    result = await db.get_db()["zalo_groups"].insert_one(doc)
    created = await db.get_db()["zalo_groups"].find_one({"_id": result.inserted_id})
    return _serialize(created)

@router.put("/{id}/", response_model=ZaloGroupResponse)
async def update_zalo_group(
    id: str,
    group_in: ZaloGroupUpdate,
    current_user: UserInDB = Depends(get_current_active_admin)
):
    """Cập nhật cấu hình nhóm Zalo (Chỉ Admin)"""
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
    
    update_data = {k: v for k, v in group_in.dict().items() if v is not None}
    update_data["updated_at"] = datetime.utcnow()
    
    result = await db.get_db()["zalo_groups"].update_one(
        {"_id": ObjectId(id)},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Nhóm không tồn tại")
    
    updated = await db.get_db()["zalo_groups"].find_one({"_id": ObjectId(id)})
    return _serialize(updated)

@router.delete("/{id}/", status_code=status.HTTP_204_NO_CONTENT)
async def delete_zalo_group(
    id: str,
    current_user: UserInDB = Depends(get_current_active_admin)
):
    """Xóa nhóm Zalo (Chỉ Admin)"""
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
    
    result = await db.get_db()["zalo_groups"].delete_one({"_id": ObjectId(id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Nhóm không tồn tại")
    return None

# ── Google Sheets Sync ──────────────────────────────────────────────────────
SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]

@router.post("/sync-from-sheets/")
async def sync_groups_from_sheets(current_user: UserInDB = Depends(get_current_active_admin)):
    """
    Đọc danh sách nhóm Zalo từ Google Sheet (sheet 'Account', cột B=tên, D=ID, bắt đầu hàng 10)
    và upsert vào MongoDB. Chỉ Admin.
    """
    settings = _cfg()

    if not settings.GOOGLE_CREDENTIALS_FILE or not os.path.exists(settings.GOOGLE_CREDENTIALS_FILE):
        raise HTTPException(status_code=500, detail="Thiếu file Google Credentials (GOOGLE_CREDENTIALS_FILE)")

    if not settings.GOOGLE_SHEET_ID:
        raise HTTPException(status_code=500, detail="Thiếu GOOGLE_SHEET_ID trong cấu hình")

    try:
        creds = service_account.Credentials.from_service_account_file(
            settings.GOOGLE_CREDENTIALS_FILE,
            scopes=SCOPES
        )
        service = build("sheets", "v4", credentials=creds, cache_discovery=False)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi kết nối Google API: {e}")

    try:
        # Đọc cột B và D từ hàng 10 đến 1000 (Sheet "Account")
        result = service.spreadsheets().values().get(
            spreadsheetId=settings.GOOGLE_SHEET_ID,
            range="Account!B10:D1000"
        ).execute()
        rows = result.get("values", [])
    except Exception as e:
        logger.error(f"Sync error (Google API): {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi đọc Google Sheet: {e}")

    if not rows:
        return {"synced": 0, "message": "Sheet trống hoặc chưa có dữ liệu từ hàng 10"}

    synced = 0
    skipped = 0
    for row in rows:
        # row[0] = cột B (tên), row[2] = cột D (ID nhóm)
        if len(row) < 3:
            skipped += 1
            continue
        
        name = str(row[0]).strip()
        zalo_id = str(row[2]).strip()
        
        if not name or not zalo_id:
            skipped += 1
            continue

        # Upsert: nếu đã tồn tại thì cập nhật tên, nếu chưa thì thêm mới
        await db.get_db()["zalo_groups"].update_one(
            {"zalo_id": zalo_id},
            {"$set": {
                "zalo_id": zalo_id,
                "name": name,
                "updated_at": datetime.utcnow()
            }, "$setOnInsert": {
                "member_count": 0,
                "notifications_enabled": True,
                "created_at": datetime.utcnow()
            }},
            upsert=True
        )
        synced += 1

    return {
        "synced": synced,
        "skipped": skipped,
        "message": f"Đã đồng bộ {synced} nhóm từ Google Sheets"
    }

# Trigger reload