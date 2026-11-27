from typing import Optional, List
from enum import Enum
from pydantic import BaseModel, Field
from datetime import datetime
from bson import ObjectId
from app.models.user import PyObjectId

class BorrowStatus(str, Enum):
    PENDING = "Pending"
    APPROVED = "Approved"
    CHECKED_OUT = "CheckedOut"
    RETURNED = "Returned"
    OVERDUE = "Overdue"
    REJECTED = "Rejected"
    CANCELLED = "Cancelled"

class BorrowBase(BaseModel):
    device_id: PyObjectId
    borrow_date: datetime
    expected_return_date: datetime
    actual_return_date: Optional[datetime] = None
    status: BorrowStatus = BorrowStatus.PENDING
    purpose: Optional[str] = None
    notes: Optional[str] = None
    return_images: List[str] = []
    proof_checkin: Optional[str] = None
    proof_checkout: Optional[str] = None
    checkin_location: Optional[str] = None
    checkout_location: Optional[str] = None
    group_id: Optional[str] = None # To group multiple devices in one request
    quantity: int = 1 # Number of items borrowed
    cancellation_reason: Optional[str] = None
    cancelled_by: Optional[str] = None
    cancelled_at: Optional[datetime] = None

class BorrowItemCreate(BaseModel):
    device_id: PyObjectId
    quantity: int = 1

class BorrowCreate(BaseModel):
    items: List[BorrowItemCreate]
    borrow_date: datetime
    expected_return_date: datetime
    purpose: Optional[str] = None

class BorrowInDB(BorrowBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    user_id: PyObjectId
    approved_by: Optional[PyObjectId] = None
    checked_out_by: Optional[PyObjectId] = None
    received_by: Optional[PyObjectId] = None # Manager who received the return
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    user_full_name: Optional[str] = None # Added for display purposes
    user_identity_id: Optional[str] = None # Added for display purposes
    reminder_count: int = 0 # Number of overdue reminders sent
    last_reminded_at: Optional[datetime] = None # Timestamp of last reminder

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}

class BorrowCheckout(BaseModel):
    proof_checkin: Optional[str] = None # Base64
    checkin_location: Optional[str] = None

class BorrowReturn(BaseModel):
    return_images: List[str] = [] # List of Base64 images or URLs
    checkout_location: Optional[str] = None

class ManagerCancelRequest(BaseModel):
    ids: List[str]
    reason: str

class BookingBase(BaseModel):
    user_id: PyObjectId
    device_id: Optional[PyObjectId] = None # Optional if booking by category
    device_category_id: Optional[PyObjectId] = None
    message: Optional[str] = None
    start_time: datetime
    end_time: datetime
    status: str = "Requested" # Requested, Approved, Reserved, Cancelled, Expired

class BookingInDB(BookingBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}
