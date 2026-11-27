from datetime import datetime
from zoneinfo import ZoneInfo
from app.core.config import get_settings

settings = get_settings()
VIETNAM_TZ = ZoneInfo(settings.TIMEZONE)

def to_vietnam_time(dt: datetime) -> datetime:
    """Convert a datetime (naive or aware) to Vietnam time."""
    if dt.tzinfo is None:
        # Assume naive datetime is UTC
        dt = dt.replace(tzinfo=ZoneInfo("UTC"))
    return dt.astimezone(VIETNAM_TZ)

def format_datetime(dt: datetime) -> str:
    """Format datetime to DD/MM/YYYY HH:MM in Vietnam time."""
    vn_dt = to_vietnam_time(dt)
    return vn_dt.strftime("%d/%m/%Y %H:%M")
