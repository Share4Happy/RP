from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from typing import List, Optional
from app.core.database import db
from app.models.borrow import BorrowInDB, BorrowCreate, BorrowStatus, BorrowCheckout, BorrowReturn, ManagerCancelRequest
from app.models.user import UserInDB, UserRole
from app.models.device import DeviceStatus
from app.core.dependencies import get_current_user, get_current_active_management
from bson import ObjectId
from datetime import datetime
from app.core.email import send_approval_email, send_checkout_email, send_return_email, send_rejection_email, send_cancellation_email, send_new_borrow_request_email, send_batch_checkout_email
from app.services.zalo_notify import send_zalo_group_notification
from app.core.config import get_settings as _get_settings
from app.core.timezone import format_datetime
from pydantic import BaseModel

router = APIRouter()

@router.post("/", response_model=List[BorrowInDB])
async def create_borrow_request(
    borrow_in: BorrowCreate,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    # Kiểm tra ràng buộc bắt buộc điền đầy đủ thông tin hồ sơ trước khi mượn thiết bị
    missing_fields = []
    if not current_user.full_name or not current_user.full_name.strip():
        missing_fields.append("Họ và Tên")
    if not current_user.phone_number or not current_user.phone_number.strip():
        missing_fields.append("Số Điện Thoại")
    if not current_user.identity_id or not current_user.identity_id.strip():
        missing_fields.append("Mã Định Danh (MSSV/MSGV)")
    if not current_user.major or not current_user.major.strip():
        missing_fields.append("Ngành Học")
    if not current_user.faculty or not current_user.faculty.strip():
        missing_fields.append("Khoa")
    
    u_type = (current_user.user_type or "Sinh viên").strip().lower()
    is_lecturer = "giảng viên" in u_type or "gv" in u_type or "cán bộ" in u_type or \
                  (current_user.identity_id or "").strip().upper().startswith("GV") or \
                  (current_user.identity_id or "").strip().upper().startswith("NV")
    if not is_lecturer and (not current_user.student_class or not current_user.student_class.strip()):
        missing_fields.append("Lớp Học")

    if missing_fields:
        detail_msg = f"Hồ sơ của bạn chưa đầy đủ thông tin: {', '.join(missing_fields)}. Vui lòng vào Cập nhật thông tin cá nhân trước khi mượn thiết bị!"
        raise HTTPException(status_code=400, detail=detail_msg)
        
    if not current_user.can_borrow:
        raise HTTPException(status_code=403, detail="Tài khoản của bạn đã bị khóa tính năng mượn thiết bị do quá hạn trả nhiều lần!")
        
    if borrow_in.expected_return_date <= borrow_in.borrow_date:
        raise HTTPException(status_code=400, detail="Thời gian trả dự kiến phải sau thời gian mượn thiết bị!")
    
    # Create multiple borrow requests, one for each device
    created_borrows = []
    group_id = str(ObjectId()) # Unique ID for this borrowing session
    device_ids = [ObjectId(item.device_id) for item in borrow_in.items]

    # 1. Bulk fetch devices
    devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
    device_map = {str(d["_id"]): d for d in devices}

    # 2. Bulk count active borrows (include Pending, Approved, CheckedOut, Overdue)
    pipeline = [
        {"$match": {
            "device_id": {"$in": device_ids},
            "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
        }},
        {"$group": {"_id": "$device_id", "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
    ]
    result = await db.get_db()["borrows"].aggregate(pipeline).to_list(None)
    active_borrows_map = {str(r["_id"]): r["total_active"] for r in result}

    borrow_data_list = []
    devices_info = [] # For notifications

    for item in borrow_in.items:
        device_id = item.device_id
        quantity = item.quantity
        
        device = device_map.get(str(device_id))
        if not device:
             raise HTTPException(status_code=404, detail=f"Không tìm thấy thiết bị {device_id}!")

        # Check device operational status
        dev_status = device.get("status", "Available")
        if dev_status in ["Maintenance", "Damaged", "Classroom", "Lost"]:
            status_text = {
                "Maintenance": "đang trong quá trình bảo trì",
                "Damaged": "đang bị hỏng",
                "Classroom": "phục vụ giảng dạy tại lớp (không cho mượn ngoài)",
                "Lost": "đã mất"
            }.get(dev_status, dev_status)
            raise HTTPException(
                status_code=400, 
                detail=f"Thiết bị '{device.get('name')}' hiện {status_text}, không thể đăng ký mượn!"
            )

        active_count = active_borrows_map.get(str(device_id), 0)
        total_quantity = device.get("quantity", 1)
        available_quantity = max(0, total_quantity - active_count)
        
        if quantity > available_quantity:
             raise HTTPException(
                 status_code=400, 
                 detail=f"Thiết bị '{device.get('name')}' hiện chỉ còn {available_quantity} máy sẵn sàng trong kho (bạn yêu cầu {quantity}). Vui lòng giảm số lượng hoặc chọn thiết bị khác!"
             )

        borrow_data = borrow_in.dict(exclude={"items"})
        borrow_data["device_id"] = device_id
        borrow_data["quantity"] = quantity
        borrow_data["user_id"] = str(current_user.id)
        borrow_data["status"] = BorrowStatus.CHECKED_OUT
        borrow_data["checked_out_by"] = str(current_user.id)
        borrow_data["proof_checkin"] = "Direct Handover"
        borrow_data["created_at"] = datetime.utcnow()
        borrow_data["updated_at"] = datetime.utcnow()
        borrow_data["group_id"] = group_id
        
        borrow_data_list.append(borrow_data)
        
        # Prepare devices_info for notification
        print(f"DEBUG: Found device for notify: {device.get('name')}", flush=True)
        devices_info.append({
            "name": device.get("name", "Unknown"),
            "code": device.get("code", "N/A"),
            "quantity": quantity
        })

    if borrow_data_list:
        new_borrows = await db.get_db()["borrows"].insert_many(borrow_data_list)
        created_borrows = await db.get_db()["borrows"].find({"_id": {"$in": new_borrows.inserted_ids}}).to_list(None)


    # Send email notification to Admin/Management
    if created_borrows:
        admin_users = await db.get_db()["users"].find({
            "role": {"$in": [UserRole.ADMIN, UserRole.MANAGEMENT]}
        }).to_list(None)
        
        if admin_users:
            emails_to = [user["email"] for user in admin_users if "email" in user]
            
            if emails_to and devices_info:
                try:
                    for email in emails_to:
                        background_tasks.add_task(
                            send_batch_checkout_email,
                            email_to=email,
                            user_name=current_user.full_name or current_user.email,
                            devices=devices_info
                        )
                except Exception as e:
                    print(f"DEBUG: Failed to dispatch email task: {e}", flush=True)

        # Zalo Group Notification
        _cfg = _get_settings()
        print(f"DEBUG: Zalo Config Check - URL exists: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}, Devices: {len(devices_info)}", flush=True)
        if _cfg.ZALO_APPS_SCRIPT_URL and devices_info:
            # Lấy danh sách các nhóm Zalo có notifications_enabled = True
            enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
            print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups in DB", flush=True)
            
            if enabled_groups:
                device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
                device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])

                
                for group in enabled_groups:
                    group_id = group.get("zalo_id")
                    if group_id:
                        print(f"DEBUG: Dispatching Zalo notify to group: {group.get('name')} ({group_id})", flush=True)
                        background_tasks.add_task(
                            send_zalo_group_notification,
                            apps_script_url=_get_settings().ZALO_APPS_SCRIPT_URL,
                            group_id=group_id,
                            msg_type="borrow_request",
                            borrowerName=current_user.full_name or current_user.email,
                            borrowerPhone=current_user.phone_number or "Chưa cập nhật",
                            deviceName=device_names,
                            deviceCode=device_codes,
                            borrowDate=format_datetime(borrow_in.borrow_date),
                            returnDate=format_datetime(borrow_in.expected_return_date),
                            purpose=borrow_in.purpose or "Không ghi rõ",
                        )
            else:
                print("DEBUG: No enabled Zalo groups found in DB.", flush=True)
        else:
            print(f"DEBUG: Skip Zalo notify. URL={bool(_cfg.ZALO_APPS_SCRIPT_URL)}, items={len(devices_info) if devices_info else 0}", flush=True)
        
    return created_borrows

@router.delete("/{id}/", status_code=status.HTTP_204_NO_CONTENT)
async def delete_borrow_request(
    id: str,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
        
    borrow_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow_request:
        raise HTTPException(status_code=404, detail="Request not found")
        
    # Only Owner or Admin can delete
    if str(borrow_request["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        raise HTTPException(status_code=403, detail="Not authorized")
        
    if borrow_request["status"] != BorrowStatus.PENDING:
        raise HTTPException(status_code=400, detail="Cannot delete processed request")
        
    await db.get_db()["borrows"].delete_one({"_id": ObjectId(id)})
    
    # Send Email
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_request["user_id"])})
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow_request["device_id"])})
    
    if user and device:
        background_tasks.add_task(
            send_cancellation_email, 
            email_to=user["email"],
            user_name=user.get("full_name", user["email"]),
            device_name=device.get("name", "Unknown Device"),
            device_code=device.get("code", "N/A")
        )
    
    # Zalo Notification for Cancellation
    _cfg = _get_settings()
    print(f"DEBUG: Zalo Cancel Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Cancel", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Cancel Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_cancel",
                        borrowerName=current_user.full_name or current_user.email,
                        borrowerPhone=current_user.phone_number or "Chưa cập nhật",
                        deviceName=device.get("name", "Unknown Device") if device else "N/A",
                        deviceCode=device.get("code", "N/A") if device else "N/A"
                    )

    return None

class BulkCancelRequest(BaseModel):
    ids: List[str]

@router.post("/cancel/bulk/", status_code=status.HTTP_204_NO_CONTENT)
async def bulk_cancel_borrow(
    bulk_data: BulkCancelRequest,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    if not bulk_data.ids:
         raise HTTPException(status_code=400, detail="No IDs provided")
         
    borrow_ids = [ObjectId(id) for id in bulk_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)
    
    valid_ids = []
    device_ids = []
    
    for br in borrow_requests:
         if str(br["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
              continue
         if br["status"] != BorrowStatus.PENDING:
              continue
         valid_ids.append(br["_id"])
         device_ids.append(ObjectId(br["device_id"]))
         
    if valid_ids:
         await db.get_db()["borrows"].delete_many({"_id": {"$in": valid_ids}})
         
         devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
         devices_info = [{"name": d["name"], "code": d["code"]} for d in devices]
         
         # Send ONE Email
         user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_requests[0]["user_id"])})
         if user and devices_info:
              device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
              device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])
              background_tasks.add_task(
                  send_cancellation_email,
                  email_to=user["email"],
                  user_name=user.get("full_name", user["email"]),
                  device_name=device_names,
                  device_code=device_codes
              )

         _cfg = _get_settings()

         print(f"DEBUG: Zalo Bulk Cancel Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}, Items: {len(devices_info)}", flush=True)
         if _cfg.ZALO_APPS_SCRIPT_URL and devices_info:
              enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
              if enabled_groups:
                   device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
                   device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])
                   for group in enabled_groups:
                       if group.get("zalo_id"):
                            background_tasks.add_task(
                                send_zalo_group_notification,
                                apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                                group_id=group["zalo_id"],
                                msg_type="borrow_cancel", 
                                borrowerName=current_user.full_name or current_user.email,
                                borrowerPhone=current_user.phone_number or "Chưa cập nhật",
                                deviceName=device_names,
                                deviceCode=device_codes
                            )
    return None


@router.post("/cancel-by-manager/", status_code=status.HTTP_200_OK)
async def cancel_borrow_by_manager(
    cancel_data: ManagerCancelRequest,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_active_management)
):
    if not cancel_data.ids:
        raise HTTPException(status_code=400, detail="Không có đơn mượn nào được chọn để hủy!")
    if not cancel_data.reason or not cancel_data.reason.strip():
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp lý do hủy yêu cầu!")

    borrow_ids = [ObjectId(id) for id in cancel_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)
    if not borrow_requests:
        raise HTTPException(status_code=404, detail="Không tìm thấy các đơn mượn đã chọn!")

    valid_ids = []
    device_ids = set()
    user_ids = set()

    for br in borrow_requests:
        if br.get("status") in [BorrowStatus.RETURNED, BorrowStatus.CANCELLED, BorrowStatus.REJECTED]:
            continue
        valid_ids.append(br["_id"])
        if "device_id" in br:
            device_ids.add(ObjectId(br["device_id"]))
        if "user_id" in br:
            user_ids.add(str(br["user_id"]))

    if not valid_ids:
        raise HTTPException(status_code=400, detail="Các đơn mượn được chọn đã hoàn trả hoặc đã hủy trước đó!")

    reason_str = cancel_data.reason.strip()
    update_data = {
        "status": BorrowStatus.CANCELLED,
        "cancellation_reason": reason_str,
        "cancelled_by": str(current_user.id),
        "cancelled_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }

    await db.get_db()["borrows"].update_many(
        {"_id": {"$in": valid_ids}},
        {"$set": update_data}
    )

    # Recalculate device availability and restore to Available if active count == 0
    for did in device_ids:
        pipeline = [
            {"$match": {
                "device_id": did,
                "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
            }},
            {"$group": {"_id": "$device_id", "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
        ]
        res = await db.get_db()["borrows"].aggregate(pipeline).to_list(None)
        active_remaining = res[0]["total_active"] if res else 0
        if active_remaining == 0:
            await db.get_db()["devices"].update_one(
                {"_id": did, "status": DeviceStatus.BORROWED},
                {"$set": {"status": DeviceStatus.AVAILABLE}}
            )

    # Send cancellation email to each affected user
    for uid in user_ids:
        if not ObjectId.is_valid(uid):
            continue
        u = await db.get_db()["users"].find_one({"_id": ObjectId(uid)})
        if not u or not u.get("email"):
            continue

        user_cancelled_borrows = [b for b in borrow_requests if str(b.get("user_id")) == uid and b["_id"] in valid_ids]
        for b in user_cancelled_borrows:
            dev = await db.get_db()["devices"].find_one({"_id": ObjectId(b["device_id"])})
            if dev:
                background_tasks.add_task(
                    send_cancellation_email,
                    email_to=u["email"],
                    user_name=u.get("full_name") or u["email"],
                    device_name=dev.get("name", "Thiết bị"),
                    device_code=dev.get("code", "N/A"),
                    reason=reason_str
                )

    # Dispatch Zalo notification
    _cfg = _get_settings()
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_cancel",
                        borrowerName=f"Quản lý hủy {len(valid_ids)} yêu cầu",
                        borrowerPhone="Quản trị viên",
                        deviceName=f"{len(valid_ids)} thiết bị đã được thu hồi về kho",
                        deviceCode=f"Lý do: {reason_str}"
                    )

    return {"message": f"Đã hủy thành công {len(valid_ids)} đơn mượn!", "cancelled_count": len(valid_ids)}


@router.get("/", response_model=List[BorrowInDB])
async def list_borrow_requests(
    current_user: UserInDB = Depends(get_current_user)
):
    # If Admin/Management, see all. Else see only own.
    query = {}
    if current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        query["user_id"] = str(current_user.id)
    
    borrows = await db.get_db()["borrows"].find(query).sort("created_at", -1).to_list(None)
    
    # Enrich with user info (with field projection for high-speed Atlas queries)
    user_ids = {b["user_id"] for b in borrows if "user_id" in b}
    valid_user_object_ids = [ObjectId(uid) for uid in user_ids if ObjectId.is_valid(uid)]
    users = await db.get_db()["users"].find(
        {"_id": {"$in": valid_user_object_ids}},
        {
            "full_name": 1, "identity_id": 1, "email": 1,
            "student_class": 1, "major": 1, "faculty": 1,
            "user_type": 1, "avatar_url": 1, "is_priority": 1
        }
    ).to_list(None)
    
    from app.models.user import check_is_priority
    user_map = {str(u["_id"]): u for u in users}
    
    for b in borrows:
        user = user_map.get(str(b["user_id"]))
        if user:
            b["user_full_name"] = user.get("full_name", "Unknown")
            b["user_identity_id"] = user.get("identity_id", "N/A")
            b["user_student_class"] = user.get("student_class", "")
            b["user_major"] = user.get("major", "")
            b["user_faculty"] = user.get("faculty", "")
            b["user_user_type"] = user.get("user_type", "Sinh viên")
            b["user_avatar_url"] = user.get("avatar_url", "")
            b["is_priority"] = bool(user.get("is_priority")) or check_is_priority(
                user.get("user_type"), user.get("major"), user.get("student_class")
            )
        else:
            b["user_full_name"] = "Unknown"
            b["user_identity_id"] = "N/A"
            b["user_student_class"] = ""
            b["user_major"] = ""
            b["user_faculty"] = ""
            b["user_user_type"] = "Sinh viên"
            b["user_avatar_url"] = ""
            b["is_priority"] = False
        
    return borrows

@router.get("/zalo/active-list/")
async def get_zalo_active_list(secret: str):
    _cfg = _get_settings()
    if secret != _cfg.SECRET_KEY:
         raise HTTPException(status_code=403, detail="Forbidden")
         
    borrows = await db.get_db()["borrows"].find({
        "status": {"$in": [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
    }).to_list(100)
    
    user_ids = {b["user_id"] for b in borrows if "user_id" in b}
    device_ids = {b["device_id"] for b in borrows if "device_id" in b}
    
    from bson import ObjectId
    users = await db.get_db()["users"].find({"_id": {"$in": [ObjectId(uid) for uid in user_ids]}}).to_list(None)
    devices = await db.get_db()["devices"].find({"_id": {"$in": [ObjectId(did) for did in device_ids]}}).to_list(None)
    
    user_map = {str(u["_id"]): u for u in users}
    device_map = {str(d["_id"]): d for d in devices}
    
    result = []
    for b in borrows:
         u = user_map.get(str(b.get("user_id")))
         d = device_map.get(str(b.get("device_id")))
         result.append({
             "borrower_name": u.get("full_name", "Unknown") if u else "Unknown",
             "device_name": d.get("name", "Unknown") if d else "Unknown",
             "device_code": d.get("code", "N/A") if d else "N/A",
             "borrow_date": b.get("borrow_date")
         })
    return result

@router.put("/{id}/approve/", response_model=BorrowInDB)
async def approve_borrow(
    id: str, 
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_active_management)
):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
    
    borrow_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow_request:
        raise HTTPException(status_code=404, detail="Borrow request not found")
        
    await db.get_db()["borrows"].update_one(
        {"_id": ObjectId(id)},
        {"$set": {"status": BorrowStatus.APPROVED, "approved_by": str(current_user.id), "updated_at": datetime.utcnow()}}
    )
    
    # Update device status based on availability
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow_request["device_id"])})
    if device:
        # active_borrows_count = await db.get_db()["borrows"].count_documents({
        #     "device_id": device["_id"],
        #     "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
        # })
        pipeline = [
            {"$match": {
                "device_id": device["_id"],
                "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
            }},
            {"$group": {"_id": None, "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
        ]
        result = await db.get_db()["borrows"].aggregate(pipeline).to_list(1)
        active_borrows_count = result[0]["total_active"] if result else 0

        total_quantity = device.get("quantity", 1)
        
        new_status = DeviceStatus.AVAILABLE
        if active_borrows_count >= total_quantity:
            new_status = DeviceStatus.RESERVED
            
        await db.get_db()["devices"].update_one(
            {"_id": device["_id"]},
            {"$set": {"status": new_status}}
        )
    
    # Send Email
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_request["user_id"])})
    
    if user and device:
        background_tasks.add_task(
            send_approval_email, 
            email_to=user["email"],
            user_name=user.get("full_name", user["email"]),
            device_name=device.get("name", "Unknown Device"),
            device_code=device.get("code", "N/A")
        )
    
    # Zalo Notification for Approval
    _cfg = _get_settings()
    print(f"DEBUG: Zalo Approve Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Approval", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Approve Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_approve",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device.get("name", "Unknown Device") if device else "N/A",
                        deviceCode=device.get("code", "N/A") if device else "N/A",
                        approverName=current_user.full_name or current_user.email
                    )
    
    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    return updated_borrow

@router.put("/{id}/reject/", response_model=BorrowInDB)
async def reject_borrow(id: str, background_tasks: BackgroundTasks, current_user: UserInDB = Depends(get_current_active_management)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
    
    borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow:
        raise HTTPException(status_code=404, detail="Borrow request not found")
        
    await db.get_db()["borrows"].update_one(
        {"_id": ObjectId(id)},
        {"$set": {"status": BorrowStatus.REJECTED, "approved_by": str(current_user.id), "updated_at": datetime.utcnow()}}
    )
    
    # Send Email
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow["user_id"])})
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow["device_id"])})
    
    if user and device:
        background_tasks.add_task(
            send_rejection_email,
            email_to=user["email"],
            user_name=user.get("full_name", user["email"]),
            device_name=device.get("name", "Unknown Device"),
            device_code=device.get("code", "N/A")
        )

    # Zalo Notification for Rejection
    _cfg = _get_settings()
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Rejection", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Rejection Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_reject",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device.get("name", "Unknown Device") if device else "N/A",
                        deviceCode=device.get("code", "N/A") if device else "N/A",
                        approverName=current_user.full_name or current_user.email
                    )
    
    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    return updated_borrow

@router.put("/{id}/checkout/", response_model=BorrowInDB)
async def checkout_borrow(
    id: str, 
    checkout_data: BorrowCheckout, 
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    # User scans QR to check out (start using)
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")

    borrow_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow_request:
        raise HTTPException(status_code=404, detail="Borrow request not found")
        
    # Verify user is the one who borrowed (or admin)
    if str(borrow_request["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
         raise HTTPException(status_code=403, detail="Not authorized")

    if borrow_request["status"] != BorrowStatus.APPROVED:
         raise HTTPException(status_code=400, detail="Request must be approved first")

    update_data = {
        "status": BorrowStatus.CHECKED_OUT, 
        "checked_out_by": str(current_user.id), 
        "actual_return_date": None, 
        "updated_at": datetime.utcnow()
    }
    if checkout_data.proof_checkin:
        update_data["proof_checkin"] = checkout_data.proof_checkin
    if checkout_data.checkin_location:
         update_data["checkin_location"] = checkout_data.checkin_location

    await db.get_db()["borrows"].update_one(
        {"_id": ObjectId(id)},
        {"$set": update_data}
    )
    
    # Update device status based on availability
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow_request["device_id"])})
    if device:
        # active_borrows_count = await db.get_db()["borrows"].count_documents({
        #     "device_id": device["_id"],
        #     "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
        # })
        pipeline = [
            {"$match": {
                "device_id": device["_id"],
                "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
            }},
            {"$group": {"_id": None, "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
        ]
        result = await db.get_db()["borrows"].aggregate(pipeline).to_list(1)
        active_borrows_count = result[0]["total_active"] if result else 0

        total_quantity = device.get("quantity", 1)
        
        new_status = DeviceStatus.AVAILABLE
        if active_borrows_count >= total_quantity:
            new_status = DeviceStatus.BORROWED
            
        await db.get_db()["devices"].update_one(
            {"_id": device["_id"]},
            {"$set": {"status": new_status}}
        )
    
    # Send Email
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_request["user_id"])})
    
    if user and device:
        background_tasks.add_task(
            send_checkout_email, 
            email_to=user["email"],
            user_name=user.get("full_name", user["email"]),
            device_name=device.get("name", "Unknown Device"),
            device_code=device.get("code", "N/A")
        )

    # Zalo Notification for Checkout
    _cfg = _get_settings()
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Checkout", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Checkout Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_checkout",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device.get("name", "Unknown Device") if device else "N/A",
                        deviceCode=device.get("code", "N/A") if device else "N/A",
                        actorName=current_user.full_name or current_user.email
                    )
    
    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    return updated_borrow

from app.services.zalo_notify import send_zalo_direct_notification

@router.post("/{id}/remind/", response_model=BorrowInDB)
async def remind_borrow(
    id: str,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_active_management)
):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")
        
    borrow_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow_request:
        raise HTTPException(status_code=404, detail="Borrow request not found")
        
    if borrow_request["status"] not in [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]:
        raise HTTPException(status_code=400, detail="Chỉ có thể nhắc nhở các thiết bị đang mượn hoặc quá hạn")
        
    current_count = borrow_request.get("reminder_count", 0)
    last_reminded = borrow_request.get("last_reminded_at")
    now = datetime.utcnow()
    
    if last_reminded and (now - last_reminded).total_seconds() < 86400:
        raise HTTPException(status_code=400, detail="Chỉ được nhắc nhở 1 lần/ngày để tránh làm phiền người dùng.")
        
    new_count = current_count + 1
    
    await db.get_db()["borrows"].update_one(
        {"_id": ObjectId(id)},
        {"$set": {"reminder_count": new_count, "last_reminded_at": now, "status": BorrowStatus.OVERDUE, "updated_at": now}}
    )
    
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_request["user_id"])})
    user_name = user.get("full_name", "Unknown") if user else "Unknown"
    user_phone = user.get("phone_number")
    
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow_request["device_id"])})
    device_name = device.get("name", "Unknown") if device else "Unknown"
    device_code = device.get("code", "N/A") if device else "N/A"
    expected_date = borrow_request["expected_return_date"]
    expected_date_str = format_datetime(expected_date)
    
    now = datetime.utcnow()
    if now > expected_date:
        diff = now - expected_date
        days = diff.days
        hours = diff.seconds // 3600
        if days > 0:
            overdue_str = f"{days} ngày {hours} giờ"
        else:
            overdue_str = f"{hours} giờ"
        overdue_line = f"⏳ Quá hạn: {overdue_str}\n"
    else:
        overdue_line = ""
    
    if new_count == 1:
        prefix = "NHẮC HẸN TRẢ MÁY LẦN 1"
    elif new_count == 2:
        prefix = "NHẮC HẸN TRẢ MÁY LẦN 2"
    else:
        prefix = "NHẮC HẸN TRẢ MÁY QUÁ 2 LẦN\n🚨 Cảnh báo: Bạn đã bị khóa quyền mượn thiết bị!"
        if user:
            await db.get_db()["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"can_borrow": False}}
            )
            
    reminder_msg = (
        f"⏰ [{prefix}]\n"
        f"👤 Người mượn: {user_name}\n"
        f"📱 Số điện thoại: {user_phone or 'Chưa cập nhật'}\n"
        f"🛠️ Thiết bị: {device_name} ({device_code})\n"
        f"📅 Hạn trả dự kiến: {expected_date_str}\n"
        f"{overdue_line}"
        f"❗ Vui lòng hoàn trả thiết bị sớm nhất có thể để tránh ảnh hưởng đến công việc chung."
    )
    
    _cfg = _get_settings()
    if _cfg.ZALO_APPS_SCRIPT_URL:
        if user_phone:
            background_tasks.add_task(
                send_zalo_direct_notification,
                apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                phone_number=user_phone,
                msg_type="direct_message",
                mess=reminder_msg,
                borrowerName=user_name,
                deviceName=device_name,
                deviceCode=device_code,
                expectedReturnDate=format_datetime(borrow_request["expected_return_date"])
            )
            
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_overdue",
                        borrowerName=user_name,
                        borrowerPhone=user_phone or "Chưa cập nhật",
                        deviceName=device_name,
                        deviceCode=device_code,
                        expectedReturnDate=format_datetime(borrow_request["expected_return_date"]),
                        overdueCount=1,
                        reminderMessage=reminder_msg
                    )
        
    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    return updated_borrow

@router.put("/{id}/return/", response_model=BorrowInDB)
async def return_borrow(
    id: str, 
    return_data: BorrowReturn, 
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    # User or Manager returns device
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=400, detail="Invalid ID")

    borrow_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    if not borrow_request:
        raise HTTPException(status_code=404, detail="Borrow request not found")
    
    # Verify: Must be Owner OR (Admin/Management)
    if str(borrow_request["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
         raise HTTPException(status_code=403, detail="Not authorized")
    
    update_data = {
        "status": BorrowStatus.RETURNED, 
        "actual_return_date": datetime.utcnow(), 
        "received_by": str(current_user.id), 
        "updated_at": datetime.utcnow()
    }
    
    if return_data.return_images:
        update_data["return_images"] = return_data.return_images
    
    if return_data.checkout_location:
        update_data["checkout_location"] = return_data.checkout_location

    await db.get_db()["borrows"].update_one(
        {"_id": ObjectId(id)},
        {"$set": update_data}
    )
    
    # Update device status logic
    # When returned, active_borrows decreases. 
    # If active_borrows < total_quantity, it should be AVAILABLE.
    device = await db.get_db()["devices"].find_one({"_id": ObjectId(borrow_request["device_id"])})
    if device:
        # We just updated the borrow status to RETURNED above, so it's NOT active anymore.
        # active_borrows_count = await db.get_db()["borrows"].count_documents({
        #     "device_id": device["_id"],
        #     "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
        # })
        pipeline = [
            {"$match": {
                "device_id": device["_id"],
                "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
            }},
            {"$group": {"_id": None, "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
        ]
        result = await db.get_db()["borrows"].aggregate(pipeline).to_list(1)
        active_borrows_count = result[0]["total_active"] if result else 0

        total_quantity = device.get("quantity", 1)
        
        new_status = DeviceStatus.AVAILABLE
        if active_borrows_count >= total_quantity:
             # Should technically not happen on return unless there's a queue, but let's be safe
             new_status = DeviceStatus.BORROWED 
        
        await db.get_db()["devices"].update_one(
            {"_id": device["_id"]},
            {"$set": {"status": new_status}}
        )

    # Send Email
    user = await db.get_db()["users"].find_one({"_id": ObjectId(borrow_request["user_id"])})
    
    if user and device:
        background_tasks.add_task(
            send_return_email, 
            email_to=user["email"],
            user_name=user.get("full_name", user["email"]),
            device_name=device.get("name", "Unknown Device"),
            device_code=device.get("code", "N/A"),
            images=return_data.return_images
        )
        
    # Zalo Notification for Return
    _cfg = _get_settings()
    print(f"DEBUG: Zalo Return Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Return", flush=True)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Return Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_return",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device.get("name", "Unknown Device") if device else "N/A",
                        deviceCode=device.get("code", "N/A") if device else "N/A",
                        returnerName=current_user.full_name or current_user.email,
                        images=return_data.return_images # Added images
                    )

    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    updated_borrow = await db.get_db()["borrows"].find_one({"_id": ObjectId(id)})
    return updated_borrow

class BulkCheckoutRequest(BaseModel):
    ids: List[str]
    proof_checkin: Optional[str] = None
    checkin_location: Optional[str] = None

@router.post("/checkout/bulk/", response_model=List[BorrowInDB])
async def bulk_checkout_borrow(
    bulk_data: BulkCheckoutRequest,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    if not bulk_data.ids:
        raise HTTPException(status_code=400, detail="No IDs provided")

    updated_borrows = []
    devices_info = [] # For email
    
    # We assume all belong to the same user if checked out together in batch, 
    # OR the current user is an Admin doing batch checkout for someone.
    # But usually batch checkout is "I am taking these".
    
    # Fetch first request to determine user (for email)
    first_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(bulk_data.ids[0])})
    if not first_request:
         raise HTTPException(status_code=404, detail="Request not found")
         
    target_user_id = first_request["user_id"]
    
    borrow_ids = [ObjectId(id) for id in bulk_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)

    valid_borrows = []
    valid_ids = []
    device_ids = []

    for br in borrow_requests:
        # Verify Owner/Admin
        if str(br["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
             continue
        if br["status"] != BorrowStatus.APPROVED:
             continue
             
        valid_borrows.append(br)
        valid_ids.append(br["_id"])
        device_ids.append(ObjectId(br["device_id"]))

    if valid_ids:
        update_data = {
            "status": BorrowStatus.CHECKED_OUT, 
            "checked_out_by": str(current_user.id), 
            "actual_return_date": None, 
            "updated_at": datetime.utcnow()
        }
        if bulk_data.proof_checkin:
            update_data["proof_checkin"] = bulk_data.proof_checkin
        if bulk_data.checkin_location:
             update_data["checkin_location"] = bulk_data.checkin_location

        # Bulk update borrows
        await db.get_db()["borrows"].update_many(
            {"_id": {"$in": valid_ids}},
            {"$set": update_data}
        )
        
        # Bulk update devices
        await db.get_db()["devices"].update_many(
            {"_id": {"$in": device_ids}},
            {"$set": {"status": DeviceStatus.BORROWED}}
        )
        
        # Fetch devices for email
        devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
        devices_info = [{"name": d["name"], "code": d["code"]} for d in devices]
        
        # Fetch updated borrows
        updated_borrows = await db.get_db()["borrows"].find({"_id": {"$in": valid_ids}}).to_list(None)


    # Send ONE email
    if devices_info:
        from app.core.email import send_batch_checkout_email
        user = await db.get_db()["users"].find_one({"_id": ObjectId(target_user_id)})
        if user:
                background_tasks.add_task(
                    send_batch_checkout_email,
                    email_to=user["email"],
                    user_name=user.get("full_name", user["email"]),
                    devices=devices_info
                )
    
    # Zalo Notification for Bulk Checkout
    _cfg = _get_settings()
    print(f"DEBUG: Bulk Checkout Zalo Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}, Items: {len(devices_info)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL and devices_info:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Bulk Checkout", flush=True)
        if enabled_groups:
            device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
            device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Bulk Checkout Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_checkout_bulk",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device_names,
                        deviceCode=device_codes,
                        actorName=current_user.full_name or current_user.email
                    )

    return updated_borrows

@router.post("/check-overdue/", tags=["admin"])
async def manual_check_overdue(current_user: UserInDB = Depends(get_current_active_management)):
    """Thủ công kích hoạt kiểm tra và gửi thông báo quá hạn (Chỉ dành cho Quản lý/Admin)."""
    from app.services.scheduling import check_and_notify_overdue_borrows
    await check_and_notify_overdue_borrows()
    return {"message": "Đã thực hiện kiểm tra quá hạn và gửi thông báo Zalo nếu có."}

@router.post("/trigger-weekly-summary/", tags=["admin"])
async def manual_trigger_weekly_summary(current_user: UserInDB = Depends(get_current_active_management)):
    """Thủ công kích hoạt gửi báo cáo tổng kết tuần (Chỉ dành cho Quản lý/Admin)."""
    from app.services.scheduling import send_weekly_borrow_summary
    await send_weekly_borrow_summary()
    return {"message": "Đã thực hiện gửi báo cáo tổng kết lượt mượn trong tuần."}

class BulkRemindRequest(BaseModel):
    ids: List[str]
    force: bool = False

@router.post("/remind/bulk/", response_model=List[BorrowInDB])
async def bulk_remind_borrow(
    bulk_data: BulkRemindRequest,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_active_management)
):
    if not bulk_data.ids:
        raise HTTPException(status_code=400, detail="No IDs provided")
        
    borrow_ids = [ObjectId(id) for id in bulk_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)
    
    if not borrow_requests:
        raise HTTPException(status_code=404, detail="Borrow requests not found")
        
    valid_borrows = []
    for br in borrow_requests:
        if br["status"] in [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]:
            valid_borrows.append(br)
            
    if not valid_borrows:
        raise HTTPException(status_code=400, detail="Không có thiết bị nào đang mượn hoặc quá hạn")
        
    now = datetime.utcnow()
    # Check 1 time per day
    if not bulk_data.force:
        for br in valid_borrows:
            last_reminded = br.get("last_reminded_at")
            if last_reminded and (now - last_reminded).total_seconds() < 86400:
                raise HTTPException(status_code=409, detail="Đã nhắc nhở người này trong ngày hôm nay. Bạn có chắc chắn vẫn muốn tiếp tục gửi tin nhắn không?")
            
    target_user_id = valid_borrows[0]["user_id"]
    current_max_count = max([br.get("reminder_count", 0) for br in valid_borrows])
    new_count = current_max_count + 1
    
    valid_ids = [br["_id"] for br in valid_borrows]
    await db.get_db()["borrows"].update_many(
        {"_id": {"$in": valid_ids}},
        {"$set": {"reminder_count": new_count, "last_reminded_at": now, "status": BorrowStatus.OVERDUE, "updated_at": now}}
    )
    
    user = await db.get_db()["users"].find_one({"_id": ObjectId(target_user_id)})
    user_name = user.get("full_name", "Unknown") if user else "Unknown"
    user_phone = user.get("phone_number")
    
    if new_count == 1:
        prefix = "NHẮC HẸN TRẢ MÁY LẦN 1"
    elif new_count == 2:
        prefix = "NHẮC HẸN TRẢ MÁY LẦN 2"
    else:
        prefix = "NHẮC HẸN TRẢ MÁY QUÁ 2 LẦN\n🚨 Cảnh báo: Bạn đã bị khóa quyền mượn thiết bị!"
        if user:
            await db.get_db()["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"can_borrow": False}}
            )
            
    device_ids = [ObjectId(b["device_id"]) for b in valid_borrows]
    devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
    device_map = {str(d["_id"]): d for d in devices}
    
    device_lines = []
    device_names_list = []
    device_codes_list = []
    
    for b in valid_borrows:
        d = device_map.get(str(b["device_id"]))
        d_name = (d.get("name") or "Unknown") if d else "Unknown"
        d_code = (d.get("code") or "N/A") if d else "N/A"
        device_names_list.append(str(d_name))
        device_codes_list.append(str(d_code))
        
        expected_date = b["expected_return_date"]
        diff = now - expected_date
        if now > expected_date:
            days = diff.days
            hours = diff.seconds // 3600
            if days > 0:
                overdue_str = f"Quá hạn: {days} ngày {hours} giờ"
            else:
                overdue_str = f"Quá hạn: {hours} giờ"
        else:
            overdue_str = f"Hạn trả: {format_datetime(expected_date)}"
            
        device_lines.append(f"  • {d_name} ({d_code}) - {overdue_str}")
        
    devices_str = "\n".join(device_lines)
    
    reminder_msg = (
        f"⏰ [{prefix}]\n"
        f"👤 Người mượn: {user_name}\n"
        f"📱 Số điện thoại: {user_phone or 'Chưa cập nhật'}\n"
        f"🛠️ Danh sách thiết bị:\n{devices_str}\n\n"
        f"❗ Vui lòng hoàn trả thiết bị sớm nhất có thể để tránh ảnh hưởng đến công việc chung."
    )
    
    _cfg = _get_settings()
    if _cfg.ZALO_APPS_SCRIPT_URL:
        if user_phone:
            background_tasks.add_task(
                send_zalo_direct_notification,
                apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                phone_number=user_phone,
                msg_type="direct_message",
                mess=reminder_msg,
                borrowerName=user_name,
                deviceName=", ".join(device_names_list),
                deviceCode=", ".join(device_codes_list),
                expectedReturnDate=format_datetime(valid_borrows[0]["expected_return_date"])
            )
            
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        if enabled_groups:
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_overdue",
                        borrowerName=user_name,
                        borrowerPhone=user_phone or "Chưa cập nhật",
                        deviceName=", ".join(device_names_list),
                        deviceCode=", ".join(device_codes_list),
                        expectedReturnDate=format_datetime(valid_borrows[0]["expected_return_date"]),
                        overdueCount=len(valid_borrows),
                        reminderMessage=reminder_msg
                    )
                    
    updated_borrows = await db.get_db()["borrows"].find({"_id": {"$in": valid_ids}}).to_list(None)
    return updated_borrows

class BulkApproveRequest(BaseModel):
    ids: List[str]

@router.put("/approve/bulk/", response_model=List[BorrowInDB])
async def bulk_approve_borrow(
    bulk_data: BulkApproveRequest, 
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_active_management)
):
    if not bulk_data.ids:
        raise HTTPException(status_code=400, detail="No IDs provided")
        
    updated_borrows = []
    devices_info = []

    # Similar logic: assume same user or Admin handling multiple
    first_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(bulk_data.ids[0])})
    if not first_request:
         raise HTTPException(status_code=404, detail="Request not found")
    target_user_id = first_request["user_id"]

    borrow_ids = [ObjectId(id) for id in bulk_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)

    valid_borrows = []
    valid_ids = []
    device_ids = []

    for br in borrow_requests:
        if br["status"] != BorrowStatus.PENDING:
             continue
             
        valid_borrows.append(br)
        valid_ids.append(br["_id"])
        device_ids.append(ObjectId(br["device_id"]))

    if valid_ids:
        await db.get_db()["borrows"].update_many(
            {"_id": {"$in": valid_ids}},
            {"$set": {"status": BorrowStatus.APPROVED, "approved_by": str(current_user.id), "updated_at": datetime.utcnow()}}
        )
        
        await db.get_db()["devices"].update_many(
            {"_id": {"$in": device_ids}},
            {"$set": {"status": DeviceStatus.RESERVED}}
        )
        
        # Fetch devices for email
        devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
        devices_info = [{"name": d["name"], "code": d["code"]} for d in devices]
        
        # Fetch updated borrows
        updated_borrows = await db.get_db()["borrows"].find({"_id": {"$in": valid_ids}}).to_list(None)


    # Send ONE email
    if devices_info:
        from app.core.email import send_batch_approval_email
        user = await db.get_db()["users"].find_one({"_id": ObjectId(target_user_id)})
        if user:
                background_tasks.add_task(
                    send_batch_approval_email,
                    email_to=user["email"],
                    user_name=user.get("full_name", user["email"]),
                    devices=devices_info
                )

    # Zalo Notification for Bulk Approval
    _cfg = _get_settings()
    print(f"DEBUG: Bulk Approve Zalo Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}, Items: {len(devices_info)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL and devices_info:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Bulk Approve", flush=True)
        if enabled_groups:
            device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
            device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Bulk Approve Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_approve_bulk",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device_names,
                        deviceCode=device_codes,
                        approverName=current_user.full_name or current_user.email
                    )
            
    return updated_borrows

class BulkReturnRequest(BaseModel):
    ids: List[str]
    return_images: Optional[List[str]] = None
    checkout_location: Optional[str] = None
    notes: Optional[str] = None

@router.put("/return/bulk/", response_model=List[BorrowInDB])
async def bulk_return_borrow(
    bulk_data: BulkReturnRequest,
    background_tasks: BackgroundTasks,
    current_user: UserInDB = Depends(get_current_user)
):
    if not bulk_data.ids:
        raise HTTPException(status_code=400, detail="No IDs provided")

    updated_borrows = []
    devices_info = [] # For email
    
    # Fetch first request to determine user (for email)
    first_request = await db.get_db()["borrows"].find_one({"_id": ObjectId(bulk_data.ids[0])})
    if not first_request:
         raise HTTPException(status_code=404, detail="Request not found")
         
    target_user_id = first_request["user_id"]
    
    borrow_ids = [ObjectId(id) for id in bulk_data.ids if ObjectId.is_valid(id)]
    borrow_requests = await db.get_db()["borrows"].find({"_id": {"$in": borrow_ids}}).to_list(None)

    valid_borrows = []
    valid_ids = []
    device_ids = []

    for br in borrow_requests:
        # Verify Owner/Admin
        if str(br["user_id"]) != str(current_user.id) and current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
             continue
        if br["status"] not in [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]:
             continue
             
        valid_borrows.append(br)
        valid_ids.append(br["_id"])
        device_ids.append(ObjectId(br["device_id"]))

    if valid_ids:
        update_data = {
            "status": BorrowStatus.RETURNED, 
            "actual_return_date": datetime.utcnow(), 
            "received_by": str(current_user.id), 
            "updated_at": datetime.utcnow()
        }
        if bulk_data.return_images:
            update_data["return_images"] = bulk_data.return_images
        if bulk_data.checkout_location:
             update_data["checkout_location"] = bulk_data.checkout_location
        if bulk_data.notes:
             update_data["notes"] = bulk_data.notes

        # Bulk update borrows
        await db.get_db()["borrows"].update_many(
            {"_id": {"$in": valid_ids}},
            {"$set": update_data}
        )
        
        # Bulk update devices status based on remaining active borrows
        for dev_id in set(device_ids):
            dev = await db.get_db()["devices"].find_one({"_id": dev_id})
            if not dev:
                continue
            if dev.get("status") in [DeviceStatus.MAINTENANCE, DeviceStatus.DAMAGED]:
                continue
            pipeline = [
                {"$match": {
                    "device_id": dev_id,
                    "status": {"$in": [BorrowStatus.PENDING, BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}
                }},
                {"$group": {"_id": None, "total_active": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
            ]
            res = await db.get_db()["borrows"].aggregate(pipeline).to_list(1)
            active_count = res[0]["total_active"] if res else 0
            total_qty = dev.get("quantity", 1)
            new_status = DeviceStatus.AVAILABLE if active_count < total_qty else DeviceStatus.BORROWED
            await db.get_db()["devices"].update_one(
                {"_id": dev_id},
                {"$set": {"status": new_status}}
            )
        
        # Fetch devices for email
        devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
        devices_info = [{"name": d["name"], "code": d["code"]} for d in devices]
        
        # Fetch updated borrows
        updated_borrows = await db.get_db()["borrows"].find({"_id": {"$in": valid_ids}}).to_list(None)


    # Send ONE email
    if devices_info:
        from app.core.email import send_batch_return_email
        user = await db.get_db()["users"].find_one({"_id": ObjectId(target_user_id)})
        if user:
                background_tasks.add_task(
                    send_batch_return_email,
                    email_to=user["email"],
                    user_name=user.get("full_name", user["email"]),
                    devices=devices_info,
                    images=bulk_data.return_images
                )
    
    # Zalo Notification for Bulk Return
    _cfg = _get_settings()
    print(f"DEBUG: Bulk Return Zalo Check - URL: {bool(_cfg.ZALO_APPS_SCRIPT_URL)}, Items: {len(devices_info)}", flush=True)
    if _cfg.ZALO_APPS_SCRIPT_URL and devices_info:
        enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
        print(f"DEBUG: Found {len(enabled_groups)} enabled Zalo groups for Bulk Return", flush=True)
        if enabled_groups:
            device_names = ', '.join([str(d.get('name') or 'Unknown') for d in devices_info])
            device_codes = ', '.join([str(d.get('code') or 'N/A') for d in devices_info])
            for group in enabled_groups:
                g_id = group.get("zalo_id")
                if g_id:
                    print(f"DEBUG: Dispatching Bulk Return Zalo to: {group.get('name')} ({g_id})", flush=True)
                    background_tasks.add_task(
                        send_zalo_group_notification,
                        apps_script_url=_cfg.ZALO_APPS_SCRIPT_URL,
                        group_id=g_id,
                        msg_type="borrow_return_bulk",
                        borrowerName=user.get("full_name", user["email"]) if user else "Unknown",
                        borrowerPhone=user.get("phone_number", "Chưa cập nhật") if user else "Chưa cập nhật",
                        deviceName=device_names,
                        deviceCode=device_codes,
                        returnerName=current_user.full_name or current_user.email,
                        images=bulk_data.return_images # Added images for bulk return
                    )

    return updated_borrows