from typing import Optional, List, Dict, Any
from enum import Enum
from pydantic import BaseModel, Field
from datetime import datetime
from bson import ObjectId
from app.models.user import PyObjectId

class DeviceCategory(BaseModel):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    name: str
    description: Optional[str] = None
    max_borrow_duration_days: int = 7 # Policy per category

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}

class DeviceStatus(str, Enum):
    AVAILABLE = "Available"
    RESERVED = "Reserved"
    BORROWED = "Borrowed"
    MAINTENANCE = "Maintenance"
    BROKEN = "Broken"
    CLASSROOM = "Classroom"

class DeviceBase(BaseModel):
    name: str
    code: Optional[str] = None # Unique asset code
    serial_number: Optional[str] = None
    category_id: Optional[PyObjectId] = None
    status: DeviceStatus = DeviceStatus.AVAILABLE
    location: Optional[str] = None
    description: Optional[str] = None
    owner_department: Optional[str] = "Khoa CNTT" # Added field
    image_urls: List[str] = []
    specs: Dict[str, Any] = {} # Flexible specs
    purchase_date: Optional[datetime] = None
    quantity: int = 1 # Number of items (for non-unique assets or bulk items)

class DeviceCreate(DeviceBase):
    pass

class DeviceUpdate(DeviceBase):
    pass

class DeviceInDB(DeviceBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}

class DeviceResponse(DeviceInDB):
    category_name: Optional[str] = None # For convenient display
    available_quantity: int = 0 # Computed field
