from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from typing import List
from app.core.database import db
from app.models.ticket import TicketInDB, TicketCreate, TicketResponse
from app.models.user import UserInDB, UserRole
from app.core.dependencies import get_current_user
from bson import ObjectId
from datetime import datetime
from app.core.config import get_settings as _get_settings
from app.services.zalo_notify import send_zalo_group_notification

router = APIRouter()

@router.post("/", response_model=TicketInDB)
async def create_ticket(
    ticket_in: TicketCreate,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    ticket_data = ticket_in.dict()
    ticket_data["reported_by"] = str(current_user.id)
    ticket_data["created_at"] = datetime.utcnow()
    ticket_data["updated_at"] = datetime.utcnow()
    
    new_ticket = await db.get_db()["tickets"].insert_one(ticket_data)
    created_ticket = await db.get_db()["tickets"].find_one({"_id": new_ticket.inserted_id})
    
    # Zalo Notification for Maintenance Ticket (Báo lỗi)
    _cfg = _get_settings()
    print(f"DEBUG: Maintenance Zalo Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL:
        # Get device info
        device = await db.get_db()["devices"].find_one({"_id": ObjectId(ticket_in.device_id)})
        device_name = device.get("name", "Unknown") if device else "N/A"
        device_code = device.get("code", "N/A") if device else "N/A"
        
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Maintenance", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Maintenance Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="maintenance_ticket",
                        reporterName=current_user.full_name or current_user.email,
                        reporterPhone=current_user.phone_number or "Chưa cập nhật",
                        deviceName=device_name,
                        deviceCode=device_code,
                        issueDescription=ticket_in.description,
                        priority=ticket_in.priority
                    )
                    
    return created_ticket

@router.get("/", response_model=List[TicketResponse])
async def list_tickets(
    current_user: UserInDB = Depends(get_current_user)
):
    # If Admin/Management, see all. Else see only own.
    query = {}
    if current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        query["reported_by"] = str(current_user.id)
    
    tickets = await db.get_db()["tickets"].find(query).sort("created_at", -1).to_list(100)
    
    # Enrich with User and Device details
    enriched_tickets = []
    
    # Collect IDs to fetch in batch (optimization)
    user_ids = {ObjectId(t["reported_by"]) for t in tickets if "reported_by" in t}
    device_ids = {ObjectId(t["device_id"]) for t in tickets if "device_id" in t}
    
    users = await db.get_db()["users"].find({"_id": {"$in": list(user_ids)}}).to_list(None)
    devices = await db.get_db()["devices"].find({"_id": {"$in": list(device_ids)}}).to_list(None)
    
    user_map = {str(u["_id"]): u for u in users}
    device_map = {str(d["_id"]): d for d in devices}
    
    for ticket in tickets:
        t_resp = TicketResponse(**ticket)
        
        # Populate Reporter
        reporter_id = str(ticket.get("reported_by"))
        if reporter_id in user_map:
            t_resp.reporter_name = user_map[reporter_id].get("full_name")
            t_resp.reporter_identity_id = user_map[reporter_id].get("identity_id")
            
        # Populate Device
        device_id = str(ticket.get("device_id"))
        if device_id in device_map:
            t_resp.device_name = device_map[device_id].get("name")
            t_resp.device_code = device_map[device_id].get("code")
            
        enriched_tickets.append(t_resp)
        
    return enriched_tickets

@router.put("/{ticket_id}/", response_model=TicketInDB)
async def update_ticket(
    ticket_id: str,
    ticket_update: dict,
    current_user: UserInDB = Depends(get_current_user)
):
    # Only Admin/Management can update tickets
    if current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to update tickets"
        )

    # Filter out non-updatable fields
    update_data = {k: v for k, v in ticket_update.items() if k in ["status", "priority", "resolution", "assigned_to", "images", "cost", "resolution_notes"]}
    update_data["updated_at"] = datetime.utcnow()

    result = await db.get_db()["tickets"].update_one(
        {"_id": ObjectId(ticket_id)},
        {"$set": update_data}
    )

    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Ticket not found")

    updated_ticket = await db.get_db()["tickets"].find_one({"_id": ObjectId(ticket_id)})
    return updated_ticket
