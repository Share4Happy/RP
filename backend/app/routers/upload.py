import asyncio
import io
import uuid
from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, BackgroundTasks
from pathlib import Path
from app.core.config import get_settings
from app.core.dependencies import get_current_active_user
from app.services.logger import log_action_to_sheets
import cloudinary
import cloudinary.uploader
import re
import cloudinary.api

router = APIRouter()

def configure_cloudinary():
    settings = get_settings()
    if settings.CLOUDINARY_URL:
        match = re.match(r"cloudinary://([^:]+):([^@]+)@(.+)", settings.CLOUDINARY_URL)
        if match:
            api_key, api_secret, cloud_name = match.groups()
            cloudinary.config(
                cloud_name=cloud_name,
                api_key=api_key,
                api_secret=api_secret
            )
            return True
    elif settings.CLOUDINARY_CLOUD_NAME and settings.CLOUDINARY_API_KEY and settings.CLOUDINARY_API_SECRET:
        cloudinary.config(
            cloud_name=settings.CLOUDINARY_CLOUD_NAME,
            api_key=settings.CLOUDINARY_API_KEY,
            api_secret=settings.CLOUDINARY_API_SECRET
        )
        return True
    return False

def _sync_cloudinary_upload(bytes_data: bytes) -> dict:
    """Synchronous worker function to be executed inside thread pool without blocking event loop."""
    return cloudinary.uploader.upload(
        io.BytesIO(bytes_data),
        folder="dms_devices",
        overwrite=True,
        resource_type="image"
    )

@router.post("/")
async def upload_file(background_tasks: BackgroundTasks, file: UploadFile = File(...), current_user: dict = Depends(get_current_active_user)):
    try:
        # Validate file extension
        allowed_extensions = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
        file_ext = Path(file.filename or "image.jpg").suffix.lower()
        if file_ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file ảnh (.jpg, .jpeg, .png, .gif, .webp)")

        # Read file into memory buffer asynchronously
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="File tải lên bị rỗng")

        url = None

        # 1. Attempt Cloudinary upload in threadpool (non-blocking for asyncio event loop)
        if configure_cloudinary():
            try:
                result = await asyncio.wait_for(
                    asyncio.to_thread(_sync_cloudinary_upload, file_bytes),
                    timeout=7.0
                )
                url = result.get("secure_url")
            except Exception as cloud_err:
                print(f"[Upload Warning] Cloudinary upload failed or timed out: {cloud_err}. Using local storage fallback.", flush=True)
                url = None

        # 2. Local fallback storage if Cloudinary unavailable or failed
        if not url:
            save_dir = Path("static/uploads")
            save_dir.mkdir(parents=True, exist_ok=True)
            unique_name = f"{uuid.uuid4().hex}{file_ext}"
            file_path = save_dir / unique_name
            with open(file_path, "wb") as f_out:
                f_out.write(file_bytes)
            url = f"/api/v1/static/uploads/{unique_name}"

        # Log to Google Sheets in background
        background_tasks.add_task(log_action_to_sheets, current_user, "Upload Image", "Storage", url, f"Filename: {file.filename}")

        return {"url": url}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Không thể tải ảnh: {str(e)}")

@router.get("/cloudinary-images")
async def get_cloudinary_images(background_tasks: BackgroundTasks, current_user: dict = Depends(get_current_active_user)):
    try:
        if not configure_cloudinary():
            raise HTTPException(status_code=500, detail="Cloudinary is not fully configured in backend environment variables")
        
        # Get resources from folder in threadpool
        resources = await asyncio.to_thread(
            cloudinary.api.resources,
            type="upload",
            prefix="dms_devices/",
            max_results=100
        )
        
        images = [resource.get("secure_url") for resource in resources.get("resources", [])]
        
        # Log to Google Sheets (Background)
        background_tasks.add_task(log_action_to_sheets, current_user, "List Images", "Cloudinary", "dms_devices", f"Found {len(images)} images")
        
        return {"images": images}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not fetch images: {str(e)}")
