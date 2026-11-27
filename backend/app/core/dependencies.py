import time
from datetime import datetime
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from pydantic import ValidationError
import httpx
from app.core.config import get_settings
from app.core.security import settings
from app.models.token import TokenData
from app.models.user import UserInDB, UserResponse, UserRole
from app.core.database import db
from bson import ObjectId

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login")
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login", auto_error=False)

# In-memory cache for validated tokens to avoid calling S4H on every single request
# Format: token -> (expiration_timestamp, user_data_dict)
_TOKEN_CACHE: dict[str, tuple[float, dict]] = {}
_TOKEN_CACHE_TTL = 90.0  # Cache for 90 seconds

# Shared persistent HTTP client with connection pooling
_HTTP_CLIENT = httpx.AsyncClient(
    timeout=httpx.Timeout(8.0),
    limits=httpx.Limits(max_keepalive_connections=20, max_connections=50),
    follow_redirects=True
)

async def _verify_token_with_s4h(token: str) -> dict | None:
    now = time.time()
    cached = _TOKEN_CACHE.get(token)
    if cached:
        exp, data = cached
        if now < exp:
            return data
        else:
            _TOKEN_CACHE.pop(token, None)

    auth_service_urls = [
        "https://api-auth.s4h.edu.vn/users/me",
        "https://api-auth.aisteamx.edu.vn/users/me",
    ]

    for auth_url in auth_service_urls:
        try:
            response = await _HTTP_CLIENT.get(auth_url, headers={"Authorization": f"Bearer {token}"})
            if response.status_code == 200:
                user_data = response.json()
                _TOKEN_CACHE[token] = (now + _TOKEN_CACHE_TTL, user_data)
                return user_data
            elif response.status_code == 401:
                return None
        except Exception:
            continue

    return None

async def get_current_user(token: str = Depends(oauth2_scheme)) -> UserInDB:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    # 1. Dual-Engine Check: First attempt to validate as Local RP JWT (Instant, 0 external network call)
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        email: str = payload.get("sub")
        if email:
            user = await db.get_db()["users"].find_one({"email": email})
            if user:
                if not user.get("is_active", True):
                    raise HTTPException(status_code=400, detail="Tài khoản đã bị vô hiệu hóa")
                if "hashed_password" not in user:
                    user["hashed_password"] = ""
                return UserInDB(**user)
    except JWTError:
        pass
    except HTTPException:
        raise

    # 2. If not a Local JWT, verify with external S4H Auth API
    user_data = await _verify_token_with_s4h(token)
    if not user_data:
        raise credentials_exception

    email = user_data.get("email")
    if not email:
        raise credentials_exception

    user = await db.get_db()["users"].find_one({"email": email})
    if user is None:
        # Just-In-Time (JIT) Provisioning
        roles = user_data.get("roles", [])
        role = "Admin" if "ROLE_ADMIN" in roles else ("Management" if "ROLE_MKT" in roles else "User")

        new_user = {
            "email": email,
            "full_name": f"{user_data.get('lastName', '')} {user_data.get('firstName', '')}".strip() or email,
            "role": role,
            "is_active": True,
            "phone_number": user_data.get("phone", ""),
            "identity_id": user_data.get("identity_id", ""),
            "hashed_password": "",
            "last_login_at": datetime.utcnow(),
            "has_logged_in": True
        }
        try:
            result = await db.get_db()["users"].insert_one(new_user)
            user = await db.get_db()["users"].find_one({"_id": result.inserted_id})
        except Exception as e:
            print(f"Error inserting user: {e}")
            raise credentials_exception
    else:
        # Throttle last_login_at update to at most once every 15 minutes to avoid MongoDB write latency on every read
        now_dt = datetime.utcnow()
        last_login = user.get("last_login_at")
        if not last_login or (now_dt - last_login).total_seconds() > 900:
            await db.get_db()["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"last_login_at": now_dt, "has_logged_in": True}}
            )

    if user and "hashed_password" not in user:
        user["hashed_password"] = ""

    return UserInDB(**user)

async def get_current_user_optional(token: str = Depends(oauth2_scheme_optional)) -> UserInDB | None:
    if not token:
        return None

    # 1. Dual-Engine Check: First attempt to validate as Local RP JWT
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        email: str = payload.get("sub")
        if email:
            user = await db.get_db()["users"].find_one({"email": email})
            if user:
                if "hashed_password" not in user:
                    user["hashed_password"] = ""
                return UserInDB(**user)
    except Exception:
        pass

    # 2. If not a Local JWT, verify with external S4H Auth API
    user_data = await _verify_token_with_s4h(token)
    if not user_data:
        return None

    email = user_data.get("email")
    if not email:
        return None

    user = await db.get_db()["users"].find_one({"email": email})
    if user is None:
        roles = user_data.get("roles", [])
        role = "Admin" if "ROLE_ADMIN" in roles else ("Management" if "ROLE_MKT" in roles else "User")

        new_user = {
            "email": email,
            "full_name": f"{user_data.get('lastName', '')} {user_data.get('firstName', '')}".strip() or email,
            "role": role,
            "is_active": True,
            "phone_number": user_data.get("phone", ""),
            "identity_id": user_data.get("identity_id", ""),
            "hashed_password": "",
            "last_login_at": datetime.utcnow()
        }
        try:
            result = await db.get_db()["users"].insert_one(new_user)
            user = await db.get_db()["users"].find_one({"_id": result.inserted_id})
        except Exception:
            return None
    else:
        now_dt = datetime.utcnow()
        last_login = user.get("last_login_at")
        if not last_login or (now_dt - last_login).total_seconds() > 900:
            await db.get_db()["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"last_login_at": now_dt}}
            )

    if user and "hashed_password" not in user:
        user["hashed_password"] = ""
    
    return UserInDB(**user)

async def get_current_active_user(current_user: UserInDB = Depends(get_current_user)) -> UserInDB:
    if not current_user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user")
    return current_user

async def get_current_active_user_optional(current_user: UserInDB | None = Depends(get_current_user_optional)) -> UserInDB | None:
    if current_user and not current_user.is_active:
        return None
    return current_user

def get_current_active_admin(current_user: UserInDB = Depends(get_current_active_user)) -> UserInDB:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The user doesn't have enough privileges",
        )
    return current_user

def get_current_active_management(current_user: UserInDB = Depends(get_current_active_user)) -> UserInDB:
    if current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The user doesn't have enough privileges",
        )
    return current_user
