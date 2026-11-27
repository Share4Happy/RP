from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from app.core.database import db
from app.core.dependencies import get_current_active_admin, get_current_active_management, get_current_user
from app.models.user import UserInDB, UserRole
from app.models.device import DeviceStatus
from app.models.borrow import BorrowStatus

from datetime import datetime, timedelta
from bson import ObjectId
from pymongo import InsertOne
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill
import io

router = APIRouter()

@router.get("/dashboard/")
async def get_dashboard_stats(current_user: UserInDB = Depends(get_current_active_admin)):
    # Total Devices (Sum quantity)
    total_pipeline = [{"$group": {"_id": None, "total": {"$sum": "$quantity"}}}]
    total_res = await db.get_db()["devices"].aggregate(total_pipeline).to_list(1)
    total_devices = total_res[0]["total"] if total_res else 0
    
    # Maintenance & Broken (Sum quantity)
    device_stats_pipeline = [
         {"$match": {"status": {"$in": [DeviceStatus.MAINTENANCE, DeviceStatus.BROKEN]}}},
         {"$group": {"_id": "$status", "total": {"$sum": "$quantity"}}}
    ]
    device_stats = await db.get_db()["devices"].aggregate(device_stats_pipeline).to_list(2)
    device_stats_map = {item["_id"]: item["total"] for item in device_stats}
    broken_devices = device_stats_map.get(DeviceStatus.BROKEN, 0)
    maintenance_devices = device_stats_map.get(DeviceStatus.MAINTENANCE, 0)
    
    # Borrowed items (Sum quantity from active borrows)
    borrowed_pipeline = [
         {"$match": {"status": {"$in": [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]}}},
         {"$group": {"_id": None, "total": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
    ]
    borrowed_res = await db.get_db()["borrows"].aggregate(borrowed_pipeline).to_list(1)
    borrowed_devices = borrowed_res[0]["total"] if borrowed_res else 0
    
    # Available = Total - Borrowed - Maintenance - Broken
    available_devices = max(0, total_devices - borrowed_devices - maintenance_devices - broken_devices)
    
    # Active Borrows statistic
    active_borrows = borrowed_devices
    pending_approvals = await db.get_db()["borrows"].count_documents({"status": BorrowStatus.PENDING})

    # Maintenance KPIs
    open_tickets_count = await db.get_db()["tickets"].count_documents({"status": "Open"})
    total_incidents = await db.get_db()["tickets"].count_documents({})
    
    # Active Users (logged in)
    total_active_users = await db.get_db()["users"].count_documents({"last_login_at": {"$exists": True}})

    # Recent Activity (Last 10 actions from both Borrows and Maintenance)
    recent_borrows = await db.get_db()["borrows"].find().sort("updated_at", -1).limit(10).to_list(10)
    recent_tickets = await db.get_db()["tickets"].find().sort("updated_at", -1).limit(10).to_list(10)
    
    raw_activity = []
    for b in recent_borrows:
        raw_activity.append({**b, "activity_type": "borrow"})
    for t in recent_tickets:
        raw_activity.append({**t, "activity_type": "maintenance"})
        
    # Sort unified activity by date
    raw_activity.sort(key=lambda x: x.get("updated_at") or x.get("created_at") or datetime.min, reverse=True)
    raw_activity = raw_activity[:10]
    
    # Bulk fetch users and devices
    user_ids = set()
    device_ids = set()
    for act in raw_activity:
        u_field = "user_id" if act["activity_type"] == "borrow" else "reported_by"
        if act.get(u_field): user_ids.add(ObjectId(act[u_field]))
        if act.get("device_id"): device_ids.add(ObjectId(act["device_id"]))
    
    # Initial fetches for upcoming returns too
    today = datetime.utcnow()
    three_days_later = today + timedelta(days=3)
    upcoming_borrows = await db.get_db()["borrows"].find({
        "status": BorrowStatus.CHECKED_OUT,
        "expected_return_date": {"$lte": three_days_later}
    }).limit(5).to_list(5)
    
    user_ids.update({ObjectId(b["user_id"]) for b in upcoming_borrows if b.get("user_id")})
    device_ids.update({ObjectId(b["device_id"]) for b in upcoming_borrows if b.get("device_id")})
    
    # Bulk fetch
    users_list = await db.get_db()["users"].find({"_id": {"$in": list(user_ids)}}).to_list(len(user_ids))
    devices_list = await db.get_db()["devices"].find({"_id": {"$in": list(device_ids)}}).to_list(len(device_ids))
    
    users_map = {str(u["_id"]): u for u in users_list}
    devices_map = {str(d["_id"]): d for d in devices_list}
    
    recent_activity = []
    for act in raw_activity:
        u_field = "user_id" if act["activity_type"] == "borrow" else "reported_by"
        u_id = act.get(u_field)
        d_id = act.get("device_id")
        user = users_map.get(str(u_id))
        device = devices_map.get(str(d_id))
        
        status = act.get("status", "Unknown")
        title = act.get("title") if act["activity_type"] == "maintenance" else (device["name"] if device else "Unknown")
        
        recent_activity.append({
            "id": str(act["_id"]),
            "user": user["full_name"] if user else "Unknown",
            "device": title,
            "status": status,
            "quantity": act.get("quantity", 1) if act["activity_type"] == "borrow" else None,
            "type": act["activity_type"],
            "date": act.get("updated_at", act.get("created_at", datetime.utcnow()))
        })
    
    upcoming_returns = []
    for borrow in upcoming_borrows:
        u_id = borrow.get("user_id")
        d_id = borrow.get("device_id")
        user = users_map.get(str(u_id))
        device = devices_map.get(str(d_id))
        expected_date = borrow.get("expected_return_date", today)
        upcoming_returns.append({
            "id": str(borrow["_id"]),
            "user": user["full_name"] if user else "Unknown",
            "device": device["name"] if device else "Unknown",
            "quantity": borrow.get("quantity", 1),
            "return_date": expected_date,
            "is_overdue": expected_date < today
        })

    # Monthly Borrows (Last 6 months) - Improved month calculation
    monthly_stats = []
    now = datetime.utcnow()
    current_month_start = datetime(now.year, now.month, 1)
    
    for i in range(5, -1, -1):
        # Calculate target month efficiently
        target_year = current_month_start.year
        target_month = current_month_start.month - i
        while target_month <= 0:
            target_month += 12
            target_year -= 1
            
        start_date = datetime(target_year, target_month, 1)
        if target_month == 12:
            end_date = datetime(target_year + 1, 1, 1)
        else:
            end_date = datetime(target_year, target_month + 1, 1)
        
        pipeline = [
            {"$match": {
                "borrow_date": {"$gte": start_date, "$lt": end_date},
                "status": {"$in": [BorrowStatus.CHECKED_OUT, BorrowStatus.RETURNED, BorrowStatus.OVERDUE]}
            }},
            {"$group": {
                "_id": "$group_id",
                "items_in_group": {"$sum": {"$ifNull": ["$quantity", 1]}}
            }},
            {"$group": {
                "_id": None,
                "total_items": {"$sum": "$items_in_group"},
                "total_sessions": {"$sum": 1}
            }}
        ]
        result = await db.get_db()["borrows"].aggregate(pipeline).to_list(1)
        res_data = result[0] if result else {"total_items": 0, "total_sessions": 0}
        
        monthly_stats.append({
            "name": f"T{target_month}",
            "borrows": res_data["total_items"],
            "sessions": res_data["total_sessions"]
        })

    # Current month's item count (last element in monthly_stats)
    monthly_borrows = monthly_stats[-1]["borrows"] if monthly_stats else 0
    
    total_borrows_pipeline = [
        {"$match": {"status": {"$in": [BorrowStatus.CHECKED_OUT, BorrowStatus.RETURNED, BorrowStatus.OVERDUE]}}},
        {"$group": {"_id": None, "total": {"$sum": {"$ifNull": ["$quantity", 1]}}}}
    ]
    total_borrows_res = await db.get_db()["borrows"].aggregate(total_borrows_pipeline).to_list(1)
    total_borrows_count = total_borrows_res[0]["total"] if total_borrows_res else 0

    # Popular Devices (Top 5) - Optimized to sum quantity
    popular_pipeline = [
        {"$group": {"_id": "$device_id", "count": {"$sum": {"$ifNull": ["$quantity", 1]}}}},
        {"$sort": {"count": -1}},
        {"$limit": 5}
    ]
    popular_items = await db.get_db()["borrows"].aggregate(popular_pipeline).to_list(5)
    pop_dev_ids = [ObjectId(item["_id"]) for item in popular_items if item.get("_id")]
    pop_devices_list = await db.get_db()["devices"].find({"_id": {"$in": pop_dev_ids}}).to_list(len(pop_dev_ids))
    pop_devices_map = {str(d["_id"]): d for d in pop_devices_list}
    
    popular_devices = []
    for item in popular_items:
        device = pop_devices_map.get(str(item["_id"]))
        if device:
            popular_devices.append({
                "name": device["name"],
                "count": item["count"],
                "image": device.get("image_urls", [])[0] if device.get("image_urls") else None
            })

    # Maintenance Summary
    # TODO: Optimize with aggregation sum?
    maintenance_cost = 0
    maintenance_cursor = db.get_db()["tickets"].find({"status": {"$in": ["Resolved", "Closed"]}})
    async for ticket in maintenance_cursor:
        maintenance_cost += ticket.get("cost", 0)

    # Top Users - Optimized to sum quantity
    user_pipeline = [
        {"$group": {"_id": "$user_id", "count": {"$sum": {"$ifNull": ["$quantity", 1]}}}},
        {"$sort": {"count": -1}},
        {"$limit": 5}
    ]
    top_user_items = await db.get_db()["borrows"].aggregate(user_pipeline).to_list(5)
    top_u_ids = [ObjectId(item["_id"]) for item in top_user_items if item.get("_id")]
    top_users_list = await db.get_db()["users"].find({"_id": {"$in": top_u_ids}}).to_list(len(top_u_ids))
    top_users_map = {str(u["_id"]): u for u in top_users_list}
    
    top_users = []
    for item in top_user_items:
        user = top_users_map.get(str(item["_id"]))
        if user:
            top_users.append({
                "name": user["full_name"],
                "count": item["count"],
                "email": user["email"]
            })

    return {
        "total_devices": total_devices,
        "available": available_devices,
        "borrowed": borrowed_devices,
        "broken": broken_devices,
        "maintenance": maintenance_devices,
        "active_borrows": active_borrows,
        "monthly_borrows": monthly_borrows,
        "total_borrows": total_borrows_count,
        "pending_approvals": pending_approvals,
        "open_tickets": open_tickets_count,
        "total_incidents": total_incidents,
        "total_active_users": total_active_users,
        "recent_activity": recent_activity,
        "upcoming_returns": upcoming_returns,
        "monthly_stats": monthly_stats,
        "popular_devices": popular_devices,
        "maintenance_cost": maintenance_cost,
        "top_users": top_users
    }

async def _get_raw_notifications(current_user: UserInDB):
    notifications = []
    
    # 1. Fetch cursors/lists for all notification types first
    # Common: Overdue items
    overdue_query = {
        "status": BorrowStatus.CHECKED_OUT,
        "expected_return_date": {"$lt": datetime.utcnow()}
    }
    if current_user.role not in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        overdue_query["user_id"] = str(current_user.id)
    overdue_items = await db.get_db()["borrows"].find(overdue_query).limit(5).to_list(5)

    pending_items = []
    broken_devices_list = []
    open_tickets = []
    approved_items = []
    rejected_items = []
    resolved_tickets = []

    if current_user.role in [UserRole.ADMIN, UserRole.MANAGEMENT]:
        pending_items = await db.get_db()["borrows"].find({"status": BorrowStatus.PENDING}).limit(5).to_list(5)
        broken_devices_list = await db.get_db()["devices"].find({"status": DeviceStatus.BROKEN}).limit(5).to_list(5)
        open_tickets = await db.get_db()["tickets"].find({"status": "Open"}).limit(5).to_list(5)
    else:
        approved_items = await db.get_db()["borrows"].find({
            "user_id": str(current_user.id),
            "status": BorrowStatus.APPROVED
        }).limit(5).to_list(5)
        rejected_items = await db.get_db()["borrows"].find({
            "user_id": str(current_user.id),
            "status": BorrowStatus.REJECTED
        }).limit(5).to_list(5)
        resolved_tickets = await db.get_db()["tickets"].find({
            "reported_by": str(current_user.id),
            "status": {"$in": ["Resolved", "Closed"]}
        }).limit(5).to_list(5)

    # 2. Collect ALL IDs for bulk fetching
    user_ids = set()
    device_ids = set()
    
    for item in overdue_items: device_ids.add(ObjectId(item["device_id"]))
    for item in pending_items:
        user_ids.add(ObjectId(item["user_id"]))
        device_ids.add(ObjectId(item["device_id"]))
    for item in open_tickets:
        user_ids.add(ObjectId(item["reported_by"]))
        device_ids.add(ObjectId(item["device_id"]))
    for item in approved_items: device_ids.add(ObjectId(item["device_id"]))
    for item in rejected_items: device_ids.add(ObjectId(item["device_id"]))
    for item in resolved_tickets: device_ids.add(ObjectId(item["device_id"]))
    
    # 3. Bulk fetch
    users_list = await db.get_db()["users"].find({"_id": {"$in": list(user_ids)}}).to_list(len(user_ids))
    devices_list = await db.get_db()["devices"].find({"_id": {"$in": list(device_ids)}}).to_list(len(device_ids))
    
    users_map = {str(u["_id"]): u for u in users_list}
    devices_map = {str(d["_id"]): d for d in devices_list}

    # 4. Construct notifications using maps
    for item in overdue_items:
        device = devices_map.get(str(item["device_id"]))
        dev_name = device["name"] if device else "Unknown Device"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Quá Hạn Trả",
            "description": f"Thiết bị {dev_name} đã quá hạn trả.",
            "time": item.get("expected_return_date"),
            "type": "error",
            "entity_type": "borrow",
            "entity_id": str(item["_id"])
        })

    for item in pending_items:
        user = users_map.get(str(item["user_id"]))
        device = devices_map.get(str(item["device_id"]))
        user_name = user["full_name"] if user else "Unknown"
        dev_name = device["name"] if device else "Unknown"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Yêu Cầu Mới",
            "description": f"{user_name} muốn mượn {dev_name}",
            "time": item.get("created_at"),
            "type": "info",
            "entity_type": "borrow",
            "entity_id": str(item["_id"])
        })

    for item in broken_devices_list:
        notifications.append({
            "id": str(item["_id"]),
            "title": "Thiết Bị Hỏng",
            "description": f"{item['name']} đang ở trạng thái Hỏng.",
            "time": item.get("updated_at", item.get("created_at")),
            "type": "warning",
            "entity_type": "device",
            "entity_id": str(item["_id"])
        })

    for item in open_tickets:
        reporter = users_map.get(str(item["reported_by"]))
        device = devices_map.get(str(item["device_id"]))
        reporter_name = reporter["full_name"] if reporter else "Unknown"
        dev_name = device["name"] if device else "Unknown"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Bảo Trì Mới",
            "description": f"{reporter_name} báo cáo sự cố {dev_name}: {item['title']}",
            "time": item.get("created_at"),
            "type": "warning",
            "entity_type": "maintenance",
            "entity_id": str(item["_id"])
        })

    for item in approved_items:
        device = devices_map.get(str(item["device_id"]))
        dev_name = device["name"] if device else "Unknown"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Đã Duyệt",
            "description": f"Yêu cầu mượn {dev_name} đã được duyệt. Hãy đến nhận máy.",
            "time": item.get("updated_at"),
            "type": "success",
            "entity_type": "borrow",
            "entity_id": str(item["_id"])
        })

    for item in rejected_items:
        device = devices_map.get(str(item["device_id"]))
        dev_name = device["name"] if device else "Unknown"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Yêu Cầu Bị Từ Chối",
            "description": f"Yêu cầu mượn {dev_name} đã bị từ chối.",
            "time": item.get("updated_at"),
            "type": "error",
            "entity_type": "borrow",
            "entity_id": str(item["_id"])
        })

    for item in resolved_tickets:
        device = devices_map.get(str(item["device_id"]))
        dev_name = device["name"] if device else "Unknown"
        notifications.append({
            "id": str(item["_id"]),
            "title": "Bảo Trì Hoàn Tất",
            "description": f"Sự cố {dev_name} đã được xử lý: {item.get('resolution', 'Hoàn tất')}",
            "time": item.get("updated_at"),
            "type": "success",
            "entity_type": "maintenance",
            "entity_id": str(item["_id"])
        })
            
    return notifications
            
    return notifications

@router.get("/notifications/")
async def get_notifications(current_user: UserInDB = Depends(get_current_user)):
    notifications = await _get_raw_notifications(current_user)
    
    # Sort by time desc
    notifications.sort(key=lambda x: x["time"] or datetime.min, reverse=True)
    
    # Filter out read notifications
    read_records = await db.get_db()["notification_reads"].find(
        {"user_id": str(current_user.id)}
    ).to_list(None)
    read_ids = {r["entity_id"] for r in read_records}
    
    unread_notifications = [n for n in notifications if n["id"] not in read_ids]
    
    return unread_notifications

from pydantic import BaseModel

class MarkReadRequest(BaseModel):
    entity_id: str
    entity_type: str

@router.post("/notifications/read/")
async def mark_notification_read(request: MarkReadRequest, current_user: UserInDB = Depends(get_current_user)):
    await db.get_db()["notification_reads"].update_one(
        {
            "user_id": str(current_user.id),
            "entity_id": request.entity_id,
            "entity_type": request.entity_type
        },
        {"$set": {"read_at": datetime.utcnow()}},
        upsert=True
    )
    return {"status": "success"}

@router.post("/notifications/read-all/")
async def mark_all_notifications_read(current_user: UserInDB = Depends(get_current_user)):
    # Get all potential notifications
    notifications = await _get_raw_notifications(current_user)
    
    # Get already read IDs
    read_records = await db.get_db()["notification_reads"].find(
        {"user_id": str(current_user.id)}
    ).to_list(None)
    read_ids = {r["entity_id"] for r in read_records}
    
    # Filter unread
    new_reads = []
    for n in notifications:
        if n["id"] not in read_ids:
            new_reads.append(InsertOne({
                "user_id": str(current_user.id),
                "entity_id": n["entity_id"],
                "entity_type": n["entity_type"],
                "read_at": datetime.utcnow()
            }))
            
    # Bulk write
    if new_reads:
        await db.get_db()["notification_reads"].bulk_write(new_reads)
        
    return {"status": "success", "count": len(new_reads)}

@router.get("/export/borrows")
async def export_borrows_excel(
    month: int = Query(None),
    year: int = Query(None),
    current_user: UserInDB = Depends(get_current_active_management)
):
    # Match stage for date filtering
    match_stage = {}
    if month and year:
        start_date = datetime(year, month, 1)
        if month == 12:
            end_date = datetime(year + 1, 1, 1)
        else:
            end_date = datetime(year, month + 1, 1)
        match_stage["borrow_date"] = {"$gte": start_date, "$lt": end_date}

    pipeline = []
    if match_stage:
        pipeline.append({"$match": match_stage})

    # Join with devices to get names
    pipeline.extend([
        # Device join (robust string/objectid match)
        {
            "$lookup": {
                "from": "devices",
                "let": {"dev_id": "$device_id"},
                "pipeline": [
                    {"$match": {"$expr": {"$eq": [{"$toString": "$_id"}, {"$toString": "$$dev_id"}]}}}
                ],
                "as": "device_info"
            }
        },
        {"$unwind": {
            "path": "$device_info",
            "preserveNullAndEmptyArrays": True
        }},
        # Join with users to get latest name/id (robust match)
        {
            "$lookup": {
                "from": "users",
                "let": {"usr_id": "$user_id"},
                "pipeline": [
                    {"$match": {"$expr": {"$eq": [{"$toString": "$_id"}, {"$toString": "$$usr_id"}]}}}
                ],
                "as": "user_info"
            }
        },
        {"$unwind": {
            "path": "$user_info",
            "preserveNullAndEmptyArrays": True
        }}
    ])

    borrows = await db.get_db()["borrows"].aggregate(pipeline).to_list(None)

    # Create Excel
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Báo Cáo Mượn Thiết Bị"

    # Headers
    headers = ["Thiết Bị", "Số Lượng", "Họ Tên", "MSSV/MSNV", "Ngày Mượn", "Ngày Trả ĐK", "Trạng Thái"]
    ws.append(headers)

    # Styling
    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="4F81BD", end_color="4F81BD", fill_type="solid")
    for cell in ws[1]:
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center")

    # Status Mapping
    status_map = {
        BorrowStatus.PENDING: "Chờ Duyệt",
        BorrowStatus.APPROVED: "Đã Duyệt",
        BorrowStatus.CHECKED_OUT: "Đang Mượn",
        BorrowStatus.RETURNED: "Đã Trả",
        BorrowStatus.OVERDUE: "Quá Hạn",
        BorrowStatus.REJECTED: "Từ Chối",
        BorrowStatus.CANCELLED: "Đã Hủy"
    }

    # Data rows
    for b in borrows:
        device_name = b.get("device_info", {}).get("name", "N/A")
        if not device_name and "device_name" in b:
            device_name = b["device_name"]
            
        user_name = b.get("user_full_name")
        if not user_name:
            user_name = b.get("user_info", {}).get("full_name", "N/A")
            
        user_id_id = b.get("user_identity_id")
        if not user_id_id:
            user_id_id = b.get("user_info", {}).get("identity_id", "N/A")

        ws.append([
            device_name,
            b.get("quantity", 1),
            user_name,
            user_id_id,
            b["borrow_date"].strftime("%d/%m/%Y %H:%M") if isinstance(b["borrow_date"], datetime) else str(b["borrow_date"]),
            b["expected_return_date"].strftime("%d/%m/%Y %H:%M") if isinstance(b["expected_return_date"], datetime) else str(b["expected_return_date"]),
            status_map.get(b["status"], b["status"])
        ])

    # Auto-size columns
    for col in ws.columns:
        max_length = 0
        column = col[0].column_letter
        for cell in col:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        ws.column_dimensions[column].width = max_length + 2

    # Save to BytesIO
    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"bao_cao_muon_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
    if month and year:
        filename = f"bao_cao_muon_T{month}_{year}.xlsx"

    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )
