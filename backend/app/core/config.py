from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", ".env.local"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

    PROJECT_NAME: str = "Device Management System"
    VERSION: str = "3.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Database
    MONGODB_URL: str
    DATABASE_NAME: str = "dms_db"
    
    # Security
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    
    # Email
    SMTP_HOST: str | None = None
    SMTP_PORT: int | None = 587
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAILS_FROM_EMAIL: str | None = None
    
    # Internal
    BACKEND_URL: str = "http://localhost:8000"

    # Google Sheets
    GOOGLE_SHEET_ID: str | None = None
    GOOGLE_SHEET_RANGE: str | None = None
    GOOGLE_CREDENTIALS_FILE: str | None = None

    # Zalo Integration
    ZALO_APPS_SCRIPT_URL: str | None = None

    # Cloudinary Integration
    CLOUDINARY_URL: str | None = None
    CLOUDINARY_CLOUD_NAME: str | None = None
    CLOUDINARY_API_KEY: str | None = None
    CLOUDINARY_API_SECRET: str | None = None

    # Timezone

    TIMEZONE: str = "Asia/Ho_Chi_Minh"

@lru_cache()
def get_settings():
    return Settings()
