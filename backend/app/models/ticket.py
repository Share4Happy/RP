from typing import Optional, List
from pydantic import BaseModel, Field
from datetime import datetime
from bson import ObjectId
from app.models.user import PyObjectId

class TicketBase(BaseModel):
    title: str
    description: Optional[str] = None
    device_id: PyObjectId
    status: str = "Open" # Open, In Progress, Resolved, Closed
    priority: str = "Medium" # Low, Medium, High, Critical
    ticket_type: str = "Incident" # Incident, Maintenance
    images: Optional[List[str]] = []

class TicketCreate(TicketBase):
    pass

class TicketInDB(TicketBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    reported_by: PyObjectId
    assigned_to: Optional[PyObjectId] = None
    resolution: Optional[str] = None
    resolution_notes: Optional[str] = None
    cost: Optional[float] = 0.0
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}
        from_attributes = True # Allow ORM mode-like behavior just in case

class TicketResponse(TicketInDB):
    reporter_name: Optional[str] = None
    reporter_identity_id: Optional[str] = None
    device_name: Optional[str] = None
    device_code: Optional[str] = None
