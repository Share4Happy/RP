from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Body, BackgroundTasks
from app.core.database import db
from app.models.device import DeviceCreate, DeviceResponse, DeviceInDB, DeviceUpdate
from app.services.logger import log_action_to_sheets
from app.models.borrow import BorrowInDB
from app.models.ticket import TicketInDB
from app.core.dependencies import get_current_active_user, get_current_active_admin, get_current_active_management
from bson import ObjectId
from pydantic import BaseModel
from datetime import datetime

router = APIRouter()

@router.post("/", response_model=DeviceResponse)
async def create_device(background_tasks: BackgroundTasks, device: DeviceCreate, current_user = Depends(get_current_active_management)):
    device_dict = device.dict(by_alias=True)
    device_dict["created_at"] = datetime.utcnow()
    device_dict["updated_at"] = datetime.utcnow()
    
    # Validation Logic
    if device.code:
        # 1. Check uniqueness
        existing_device = await db.get_db()["devices"].find_one({"code": device.code})
        if existing_device:
             raise HTTPException(status_code=400, detail=f"Device with code '{device.code}' already exists.")
        
        # 2. Enforce Quantity = 1 for unique assets
        if device.quantity > 1:
             raise HTTPException(status_code=400, detail="Devices with unique codes must have Quantity = 1.")
    else:
        # Bulk items: Ensure Quantity >= 1
        if device.quantity < 1:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1.")

    new_device = await db.get_db()["devices"].insert_one(device_dict)
    created_device = await db.get_db()["devices"].find_one({"_id": new_device.inserted_id})
    
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, current_user, "Create Device", "MongoDB", str(new_device.inserted_id), created_device.get("name"))
    
    return DeviceInDB(**created_device)

@router.get("/", response_model=List[DeviceResponse])
async def read_devices(background_tasks: BackgroundTasks, skip: int = 0, limit: int = 100, current_user = Depends(get_current_active_user)):
    devices = await db.get_db()["devices"].find().skip(skip).limit(limit).to_list(100)
    
    if not devices:
        return []

    from app.models.borrow import BorrowStatus

    # Batch compute active borrow counts for ALL returned devices in a SINGLE query
    device_ids = [d["_id"] for d in devices]
    pipeline = [
        {"$match": {
            "device_id": {"$in": device_ids},
            "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
        }},
        {"$group": {
            "_id": "$device_id",
            "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}
        }}
    ]
    borrow_counts = await db.get_db()["borrows"].aggregate(pipeline).to_list(len(device_ids))
    active_map = {item["_id"]: item["total_active"] for item in borrow_counts}

    device_responses = []
    for device in devices:
        active_borrows_count = active_map.get(device["_id"], 0)
        total_quantity = device.get("quantity", 1)
        available_quantity = max(0, total_quantity - active_borrows_count)
        
        # Update status purely for display/reserved logic if needed
        if available_quantity == 0 and total_quantity > 0:
             device["status"] = "Borrowed"
        elif available_quantity > 0 and device["status"] == "Borrowed":
             device["status"] = "Available"
             
        device_resp = DeviceInDB(**device)
        response = DeviceResponse(**device_resp.dict())
        response.available_quantity = available_quantity
        device_responses.append(response)
        
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, current_user, "List Devices", "MongoDB", "devices", f"Found {len(devices)} devices")
        
    return device_responses

@router.get("/available/", response_model=List[DeviceResponse])
async def get_available_devices(
    start_time: datetime,
    end_time: datetime,
    category_id: Optional[str] = None,
    limit: int = 10,
    current_user = Depends(get_current_active_user)
):
    from app.services.scheduling import suggest_available_devices
    return await suggest_available_devices(start_time, end_time, category_id, limit)

@router.get("/{id}/", response_model=DeviceResponse)
async def read_device(id: str, current_user = Depends(get_current_active_user)):
    if not ObjectId.is_valid(id):
         raise HTTPException(status_code=400, detail="Invalid ID")
         
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(id)})
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    return DeviceInDB(**device)

@router.put("/{id}/", response_model=DeviceResponse)
async def update_device(background_tasks: BackgroundTasks, id: str, device_update: DeviceUpdate, current_user = Depends(get_current_active_management)):
    if not ObjectId.is_valid(id):
         raise HTTPException(status_code=400, detail="Invalid ID")
         
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(id)})
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    update_data = device_update.model_dump(exclude_unset=True)
    
    # Validation Logic for Update
    if "code" in update_data and update_data["code"]:
        # 1. Check uniqueness (excluding self)
        existing_device = await db.get_db()["devices"].find_one({"code": update_data["code"], "_id": {"$ne": ObjectId(id)}})
        if existing_device:
             raise HTTPException(status_code=400, detail=f"Device with code '{update_data['code']}' already exists.")
        
        # 2. Enforce Quantity = 1
        # Check if quantity is being updated, or use existing
        new_quantity = update_data.get("quantity", device.get("quantity", 1))
        if new_quantity > 1:
             raise HTTPException(status_code=400, detail="Devices with unique codes must have Quantity = 1.")
    
    elif "quantity" in update_data and update_data["quantity"] > 1:
        # If increasing quantity > 1, ensure code is not set (either in update or existing)
        current_code = update_data.get("code", device.get("code"))
        if current_code:
            raise HTTPException(status_code=400, detail="Cannot increase quantity > 1 for device with a unique code. Remove the code first.")

    update_data["updated_at"] = datetime.utcnow()
    
    await db.get_db()["devices"].update_one({"_id": ObjectId(id)}, {"$set": update_data})
    
    updated_device = await db.get_db()["devices"].find_one({"_id": ObjectId(id)})
    
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, current_user, "Update Device", "MongoDB", id, f"Updated: {list(update_data.keys())}")
    
    return DeviceInDB(**updated_device)

@router.get("/{id}/history/")
async def read_device_history(id: str, current_user = Depends(get_current_active_user)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
        
    # Get borrows
    borrows = await db.get_db()["borrows"].find({"device_id": ObjectId(id)}).sort("created_at", -1).to_list(100)
    
    # Get maintenance tickets
    tickets = await db.get_db()["tickets"].find({"device_id": ObjectId(id)}).sort("created_at", -1).to_list(100)
    
    return {
        "borrows": [BorrowInDB(**b) for b in borrows],
        "tickets": [TicketInDB(**t) for t in tickets]
    }

@router.delete("/{id}/", response_model=DeviceResponse)
async def delete_device(background_tasks: BackgroundTasks, id: str, current_user = Depends(get_current_active_management)):
    if not ObjectId.is_valid(id):
         raise HTTPException(status_code=400, detail="Invalid ID")
         
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(id)})
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    await db.get_db()["devices"].delete_one({"_id": ObjectId(id)})
    
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, current_user, "Delete Device", "MongoDB", id, device.get("name"))
    
    return DeviceInDB(**device)

class BulkUpdatePayload(BaseModel):
    ids: List[str]
    status: Optional[str] = None
    owner_department: Optional[str] = None

@router.post("/bulk-update/")
async def bulk_update_devices(background_tasks: BackgroundTasks, payload: BulkUpdatePayload, current_user = Depends(get_current_active_management)):
    valid_ids = []
    for id_str in payload.ids:
        if ObjectId.is_valid(id_str):
            valid_ids.append(ObjectId(id_str))
    
    if not valid_ids:
        raise HTTPException(status_code=400, detail="No valid IDs provided")

    update_dict = {}
    if payload.status:
        update_dict["status"] = payload.status
    if payload.owner_department:
        update_dict["owner_department"] = payload.owner_department

    if not update_dict:
        raise HTTPException(status_code=400, detail="Nothing to update")

    update_dict["updated_at"] = datetime.utcnow()

    result = await db.get_db()["devices"].update_many(
        {"_id": {"$in": valid_ids}},
        {"$set": update_dict}
    )

    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, current_user, "Bulk Update Devices", "MongoDB", f"Count: {len(valid_ids)}", f"Updates: {list(update_dict.keys())}")

    return {"message": f"Successfully updated {result.modified_count} devices", "count": result.modified_count}
