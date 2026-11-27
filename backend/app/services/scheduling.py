from datetime import datetime, timedelta
from typing import List, Optional
from app.core.database import db
from app.models.device import DeviceInDB, DeviceStatus
from app.models.borrow import BorrowStatus
from app.models.user import UserInDB
from bson import ObjectId
from app.services.zalo_notify import send_zalo_group_notification
from app.core.config import get_settings
from app.core.timezone import format_datetime
import logging

logger = logging.getLogger(__name__)

async def suggest_available_devices(
    start_time: datetime,
    end_time: datetime,
    category_id: Optional[str] = None,
    limit: int = 10
) -> List[DeviceInDB]:
    
    # 1. Find potential devices (active, not broken)
    device_query = {"status": {"$ne": DeviceStatus.BROKEN}} # Or just query all and filter status later? 
    # Actually, we want devices that are theoretically available. 
    # If a device is currently BORROWED, it might be returned before start_time.
    # But for simplicity, let's assume we look for devices that are not BROKEN/MAINTENANCE.
    if category_id:
        if ObjectId.is_valid(category_id):
            device_query["category_id"] = ObjectId(category_id)
            
    devices_cursor = db.get_db()["devices"].find(device_query)
    candidate_devices = await devices_cursor.to_list(1000)
    
    available_devices = []
    
    # 2. Check for overlapping borrows
    for device in candidate_devices:
        # Check if there is any borrow for this device that overlaps with requested time
        # Overlap logic: (StartA <= EndB) and (EndA >= StartB)
        overlap_query = {
            "device_id": str(device["_id"]), # Borrow stores device_id as ObjectId? No, check borrow model, it is PyObjectId which is string in JSON but ObjectId in DB?
            # Let's check borrow.py insert. It inserts borrow_data. borrow_data['device_id'] comes from Pydantic which is PyObjectId.
            # PyObjectId validates to ObjectId. So in DB it is ObjectId.
            # But in `borrow.py` router: borrow_data["user_id"] = str(current_user.id). 
            # Wait, `BorrowCreate` has `user_id: PyObjectId`.
            # If `borrow_data` is dict, `user_id` might be ObjectId if Pydantic model turned it to that?
            # `borrow_in.dict()`: if PyObjectId is used, it might be ObjectId or generic validator output.
            # Let's assume it is stored as ObjectId in DB for relationships if using PyObjectId properly.
            # Actually, let's ensure we use ObjectId in query.
            "status": {"$in": [BorrowStatus.APPROVED, BorrowStatus.CHECKED_OUT]},
            "$or": [
                {"borrow_date": {"$lte": end_time}, "expected_return_date": {"$gte": start_time}}
            ]
        }
        
        # We need to correctly handle ObjectId for device_id
        # In borrow.py: new_borrow = await ...insert_one(borrow_data). 
        # borrow_in is BorrowCreate. 
        # If I look at User model PyObjectId, it validates to ObjectId.
        # So in DB, device_id is ObjectId.
        
        # Adjust query for device_id
        overlap_query["device_id"] = device["_id"] # Use the ObjectId from device doc
        
        count = await db.get_db()["borrows"].count_documents(overlap_query)
        if count == 0:
            available_devices.append(DeviceInDB(**device))
            if len(available_devices) >= limit:
                break
                
    return available_devices

from app.services.zalo_notify import send_zalo_group_notification, send_zalo_direct_notification

async def check_and_notify_overdue_borrows():
    """Tìm các yêu cầu mượn quá hạn và gửi thông báo Zalo."""
    now = datetime.utcnow()
    settings = get_settings()
    
    if not settings.ZALO_APPS_SCRIPT_URL:
        logger.warning("[Scheduling] ZALO_APPS_SCRIPT_URL not configured, skipping overdue check.")
        return

    # 1. Tìm các borrow đang CHECKED_OUT hoặc OVERDUE và quá hạn
    overdue_query = {
        "status": {"$in": [BorrowStatus.CHECKED_OUT, BorrowStatus.OVERDUE]},
        "expected_return_date": {"$lt": now}
    }
    
    overdue_borrows = await db.get_db()["borrows"].find(overdue_query).to_list(None)
    
    if not overdue_borrows:
        logger.info("[Scheduling] No overdue borrows found.")
        return

    # Gom nhóm theo user_id
    from collections import defaultdict
    user_overdue_map = defaultdict(list)
    for b in overdue_borrows:
        user_overdue_map[str(b["user_id"])].append(b)
        
    enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)

    for user_id, borrows in user_overdue_map.items():
        # Tìm reminder_count cao nhất hiện tại của user này trong các đơn quá hạn
        current_max_reminder = max([b.get("reminder_count", 0) for b in borrows])
        new_reminder_count = current_max_reminder + 1

        # Cập nhật DB cho các đơn mượn này
        borrow_ids = [b["_id"] for b in borrows]
        await db.get_db()["borrows"].update_many(
            {"_id": {"$in": borrow_ids}},
            {"$set": {
                "status": BorrowStatus.OVERDUE, 
                "updated_at": now,
                "reminder_count": new_reminder_count
            }}
        )

        user = await db.get_db()["users"].find_one({"_id": ObjectId(user_id)})
        user_name = user.get("full_name", "Unknown") if user else "Unknown"
        user_phone = user.get("phone_number")

        # Xác định nội dung tin nhắn nhắc nhở
        if new_reminder_count == 1:
            prefix = "NHẮC HẸN TRẢ MÁY LẦN 1"
        elif new_reminder_count == 2:
            prefix = "NHẮC HẸN TRẢ MÁY LẦN 2"
        else:
            prefix = "NHẮC HẸN TRẢ MÁY QUÁ 2 LẦN\n🚨 Cảnh báo: Bạn đã bị khóa quyền mượn thiết bị!"
            # Khóa user nếu nhắc quá 2 lần
            await db.get_db()["users"].update_one(
                {"_id": ObjectId(user_id)},
                {"$set": {"can_borrow": False}}
            )

        device_ids = [ObjectId(b["device_id"]) for b in borrows if ObjectId.is_valid(b.get("device_id", ""))]
        devices = await db.get_db()["devices"].find({"_id": {"$in": device_ids}}).to_list(None)
        device_map = {str(d["_id"]): (d.get("name") or "Unknown") for d in devices}
        device_code_map = {str(d["_id"]): (d.get("code") or "N/A") for d in devices}
        
        device_lines = []
        for b in borrows:
            d_id = str(b.get("device_id", ""))
            d_name = device_map.get(d_id) or "Unknown"
            d_code = device_code_map.get(d_id) or "N/A"
            
            expected_date = b.get("expected_return_date")
            if expected_date:
                diff = now - expected_date
                days = diff.days
                hours = diff.seconds // 3600
                if days > 0:
                    overdue_str = f"{days} ngày {hours} giờ"
                else:
                    overdue_str = f"{hours} giờ"
            else:
                overdue_str = "Không rõ"
                
            device_lines.append(f"  • {d_name} ({d_code}) - ⏳ Quá hạn: {overdue_str}")
        devices_str = "\n".join(device_lines)
            
        reminder_msg = (
            f"⏰ [{prefix}]\n"
            f"👤 Người mượn: {user_name}\n"
            f"📱 Số điện thoại: {user_phone or 'Chưa cập nhật'}\n"
            f"🛠️ Các thiết bị đang quá hạn:\n{devices_str}\n"
            f"❗ Vui lòng hoàn trả sớm nhất có thể."
        )

        device_names = ", ".join([str(device_map.get(str(b.get("device_id", ""))) or "Unknown") for b in borrows])
        device_codes = ", ".join([str(device_code_map.get(str(b.get("device_id", ""))) or "N/A") for b in borrows])

        # Gửi tin nhắn cá nhân nếu user có sđt
        if user_phone:
            await send_zalo_direct_notification(
                apps_script_url=settings.ZALO_APPS_SCRIPT_URL,
                phone_number=user_phone,
                msg_type="direct_message",
                mess=reminder_msg,
                borrowerName=user_name,
                deviceName=device_names,
                deviceCode=device_codes,
                expectedReturnDate=format_datetime(borrows[0]["expected_return_date"])
            )
        else:
            logger.warning(f"[Scheduling] User {user_name} không có số điện thoại để gửi tin nhắc nhở.")
            
        # Vẫn gửi cảnh báo vào group (tùy chọn)
        if enabled_groups:
            for group in enabled_groups:
                await send_zalo_group_notification(
                    apps_script_url=settings.ZALO_APPS_SCRIPT_URL,
                    group_id=group["zalo_id"],
                    msg_type="borrow_overdue",
                    borrowerName=user_name,
                    borrowerPhone=user_phone or "Chưa cập nhật",
                    deviceName=device_names,
                    deviceCode=device_codes,
                    expectedReturnDate=format_datetime(borrows[0]["expected_return_date"]),
                    overdueCount=len(borrows),
                    reminderMessage=reminder_msg
                )

async def send_weekly_borrow_summary():
    """Gửi báo cáo tổng kết lượt mượn trong tuần qua."""
    now = datetime.utcnow()
    last_week = now - timedelta(days=7)
    settings = get_settings()
    
    if not settings.ZALO_APPS_SCRIPT_URL:
        return

    # 1. Thống kê số lượng mượn trong 7 ngày qua
    # Chúng ta đếm số lượng bản ghi borrow được tạo trong tuần qua
    borrow_count = await db.get_db()["borrows"].count_documents({
        "created_at": {"$gte": last_week}
    })
    
    # 2. Thống kê theo trạng thái
    returned_count = await db.get_db()["borrows"].count_documents({
        "created_at": {"$gte": last_week},
        "status": BorrowStatus.RETURNED
    })
    
    # 3. Lấy Zalo Groups
    enabled_groups = await db.get_db()["zalo_groups"].find({"notifications_enabled": True}).to_list(None)
    if not enabled_groups:
        return

    # 4. Gửi thông báo
    for group in enabled_groups:
        await send_zalo_group_notification(
            apps_script_url=settings.ZALO_APPS_SCRIPT_URL,
            group_id=group["zalo_id"],
            msg_type="weekly_summary",
            totalBorrows=borrow_count,
            returnedBorrows=returned_count,
            startDate=format_datetime(last_week),
            endDate=format_datetime(now)
        )
