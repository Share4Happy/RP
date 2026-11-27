from datetime import datetime, timedelta
# Trigger reload for new SMTP password
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from app.services.logger import log_action_to_sheets
from fastapi.security import OAuth2PasswordRequestForm
from app.core.security import create_access_token, verify_password, settings, get_password_hash
from app.core.dependencies import get_current_active_user
from app.core.database import db
from app.models.token import Token
from app.models.user import UserInDB, UserRole

router = APIRouter()

@router.post("/login/", response_model=Token)
async def login_for_access_token(background_tasks: BackgroundTasks, form_data: OAuth2PasswordRequestForm = Depends()):
    print(f"DEBUG: Login attempt for username: {form_data.username}")
    user = await db.get_db()["users"].find_one({"email": form_data.username})
    
    if not user:
        print(f"DEBUG: User not found: {form_data.username}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    print(f"DEBUG: User found, verifying password...")
    user_in_db = UserInDB(**user)
    
    if not verify_password(form_data.password, user_in_db.hashed_password):
        print(f"DEBUG: Password verification failed")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    print(f"DEBUG: Login successful for {form_data.username}")
        
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user_in_db.email, "role": user_in_db.role}, expires_delta=access_token_expires
    )
    
    # Update last login and mark as system user
    await db.get_db()["users"].update_one(
        {"_id": user["_id"]},
        {"$set": {
            "last_login_at": datetime.utcnow(),
            "has_logged_in": True
        }}
    )
    
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, user_in_db.dict(), "Login", "Auth", str(user_in_db.id), "User logged in successfully")
    
    return {"access_token": access_token, "token_type": "bearer"}

from pydantic import BaseModel, EmailStr
import secrets
from bson import ObjectId

class JsonLoginRequest(BaseModel):
    email: str
    password: str

@router.post("/login-json/")
async def login_json(
    login_data: JsonLoginRequest,
    background_tasks: BackgroundTasks
):
    """
    Local Failover Login endpoint.
    Accepts standard JSON from React frontend. Validates against local MongoDB.
    Generates Local JWT token signed by RP SECRET_KEY.
    100% functional even when external S4H auth server is down.
    """
    email_clean = login_data.email.strip().lower()
    user = await db.get_db()["users"].find_one({"email": email_clean})

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản hoặc mật khẩu không chính xác",
        )

    if not user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tài khoản của bạn đã bị vô hiệu hóa",
        )

    hashed_pw = user.get("hashed_password")
    if not hashed_pw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tài khoản này chưa có mật khẩu nội bộ dự phòng. Vui lòng liên hệ Quản trị viên để cấp quyền truy cập.",
        )

    if not verify_password(login_data.password, hashed_pw):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản hoặc mật khẩu không chính xác",
        )

    user_in_db = UserInDB(**user)
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user_in_db.email, "role": user_in_db.role}, expires_delta=access_token_expires
    )

    # Update last login and mark as system user
    await db.get_db()["users"].update_one(
        {"_id": user["_id"]},
        {"$set": {
            "last_login_at": datetime.utcnow(),
            "has_logged_in": True
        }}
    )

    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, user_in_db.dict(), "Login", "LocalAuth", str(user_in_db.id), "User logged in via Local Failover Auth")

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "refresh_token": access_token,
        "auth_provider": "local"
    }

@router.get("/health/")
async def auth_health():
    """
    Health check for Auth system: tests if external S4H is reachable.
    Frontend uses this to alert users if external system is down and suggest failover.
    """
    import httpx
    s4h_online = False
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.get("https://api-auth.s4h.edu.vn/")
            s4h_online = resp.status_code < 500
    except Exception:
        s4h_online = False

    return {
        "s4h_online": s4h_online,
        "local_auth_ready": True,
        "status": "healthy" if s4h_online else "degraded_external_down"
    }

class SetBackupPasswordRequest(BaseModel):
    new_password: str

@router.post("/set-backup-password/")
async def set_backup_password(
    data: SetBackupPasswordRequest,
    current_user: UserInDB = Depends(get_current_active_user)
):
    """
    Allows any currently logged-in user to set or update their local backup password
    so they can always log in during S4H server downtime.
    """
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Mật khẩu phải có ít nhất 6 ký tự")

    hashed = get_password_hash(data.new_password)
    await db.get_db()["users"].update_one(
        {"_id": ObjectId(current_user.id)},
        {"$set": {"hashed_password": hashed, "updated_at": datetime.utcnow()}}
    )
    return {"message": "Đã thiết lập mật khẩu dự phòng nội bộ thành công!"}

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    email: EmailStr
    token: str
    new_password: str

@router.post("/forgot-password/")
async def forgot_password(request: ForgotPasswordRequest):
    user = await db.get_db()["users"].find_one({"email": request.email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Generate 6-digit numeric token
    import random
    import string
    token = "".join(random.choices(string.digits, k=6))
    
    exp = datetime.utcnow() + timedelta(minutes=15)
    
    await db.get_db()["users"].update_one(
        {"email": request.email},
        {"$set": {"reset_token": token, "reset_token_exp": exp}}
    )
    
    # Send Email Logic
    try:
        print(f"DEBUG: SMTP Config: Host={settings.SMTP_HOST}, Port={settings.SMTP_PORT}, User={settings.SMTP_USER}")
        
        if settings.SMTP_PASSWORD:
            print(f"DEBUG: SMTP Password loaded: {settings.SMTP_PASSWORD[:3]}***")
        else:
            print("DEBUG: SMTP Password NOT loaded")

        if settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD:
            import smtplib
            from email.mime.text import MIMEText
            from email.mime.multipart import MIMEMultipart

            msg = MIMEMultipart()
            msg['From'] = settings.EMAILS_FROM_EMAIL or settings.SMTP_USER
            msg['To'] = request.email
            msg['Subject'] = "Password Reset Code - Device Management System"

            body = f"""
            <html>
                <body>
                    <h2>Password Reset Request</h2>
                    <p>Your password reset code is: <strong>{token}</strong></p>
                    <p>This code will expire in 15 minutes.</p>
                    <p>If you did not request this, please ignore this email.</p>
                </body>
            </html>
            """
            msg.attach(MIMEText(body, 'html'))

            server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT)
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            text = msg.as_string()
            server.sendmail(settings.EMAILS_FROM_EMAIL or settings.SMTP_USER, request.email, text)
            server.quit()
            print(f"DEBUG: Email sent to {request.email}")
        else:
            print("WARNING: SMTP settings not configured. Email not sent.")
            raise HTTPException(status_code=500, detail="SMTP settings not configured on server")
    except Exception as e:
        print(f"ERROR: Failed to send email: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to send email: {str(e)}")

    # ALWAYS PRINT TOKEN FOR DEBUGGING (Development Mode)
    print(f"============================================")
    print(f"DEBUG: Password Reset Code for {request.email}: {token}")
    print(f"============================================")
    
    return {"message": "Reset code sent to email."}

class VerifyCodeRequest(BaseModel):
    email: EmailStr
    token: str

@router.post("/verify-code/")
async def verify_code(request: VerifyCodeRequest):
    user = await db.get_db()["users"].find_one({"email": request.email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    if not user.get("reset_token") or user["reset_token"] != request.token:
        raise HTTPException(status_code=400, detail="Invalid token")
        
    if user.get("reset_token_exp") and user["reset_token_exp"] < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Token expired")
        
    return {"message": "Token is valid"}

@router.post("/reset-password/")
async def reset_password(request: ResetPasswordRequest):
    user = await db.get_db()["users"].find_one({"email": request.email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    if not user.get("reset_token") or user["reset_token"] != request.token:
        raise HTTPException(status_code=400, detail="Invalid token")
        
    if user.get("reset_token_exp") and user["reset_token_exp"] < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Token expired")
        
    hashed_password = get_password_hash(request.new_password)
    
    await db.get_db()["users"].update_one(
        {"email": request.email},
        {"$set": {"hashed_password": hashed_password, "reset_token": None, "reset_token_exp": None}}
    )
    
    return {"message": "Password updated successfully"}

class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str

@router.post("/change-password/")
async def change_password(
    request: ChangePasswordRequest,
    current_user: UserInDB = Depends(get_current_active_user)
):
    if not verify_password(request.old_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Incorrect old password")
        
    hashed_password = get_password_hash(request.new_password)
    
    await db.get_db()["users"].update_one(
        {"email": current_user.email},
        {"$set": {"hashed_password": hashed_password}}
    )
    
    return {"message": "Password changed successfully"}
