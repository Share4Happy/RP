from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from google.oauth2 import service_account
from googleapiclient.discovery import build
import os
from typing import Dict, Any
from datetime import datetime
from app.core.config import get_settings

router = APIRouter()
settings = get_settings()

SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]

class GoogleSheetSubmit(BaseModel):
    name: str
    phone: str
    unit: str

def get_google_sheets_service():
    if not settings.GOOGLE_CREDENTIALS_FILE or not os.path.exists(settings.GOOGLE_CREDENTIALS_FILE):
         raise HTTPException(status_code=500, detail="Thiếu cấu hình Google Credentials")
    
    try:
        creds = service_account.Credentials.from_service_account_file(
            settings.GOOGLE_CREDENTIALS_FILE,
            scopes=SCOPES
        )
        service = build('sheets', 'v4', credentials=creds)
        return service
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khởi tạo Google Service: {str(e)}")

@router.post("/submit")
async def submit_to_sheets(data: GoogleSheetSubmit):
    if not settings.GOOGLE_SHEET_ID or not settings.GOOGLE_SHEET_RANGE:
        raise HTTPException(status_code=500, detail="Chưa cấu hình Google Sheet ID hoặc Range")

    try:
        service = get_google_sheets_service()
        sheet = service.spreadsheets()
        
        from app.core.timezone import format_datetime
        current_time_str = format_datetime(datetime.utcnow())

        values = [[
            data.name,
            data.phone,
            data.unit,
            current_time_str
        ]]
        
        body = {
            'values': values
        }
        
        result = sheet.values().append(
            spreadsheetId=settings.GOOGLE_SHEET_ID,
            range=settings.GOOGLE_SHEET_RANGE,
            valueInputOption="USER_ENTERED",
            body=body
        ).execute()
        
        return {"success": True, "message": "Ghi dữ liệu thành công!"}

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi ghi dữ liệu vào Google Sheets: {str(e)}")
