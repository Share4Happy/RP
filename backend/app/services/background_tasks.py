import asyncio
import logging
from datetime import datetime, timedelta
from app.core.database import db
from app.services.scheduling import check_and_notify_overdue_borrows, send_weekly_borrow_summary

logger = logging.getLogger(__name__)

async def run_periodic_tasks():
    """Vòng lặp chạy các tác vụ định kỳ."""
    logger.info("[BackgroundTasks] Starting periodic tasks loop...")
    
    while True:
        try:
            now = datetime.utcnow()
            
            # 1. Tác vụ Daily (Cảnh báo quá hạn) - 24 giờ một lần
            await _run_task_if_needed(
                "daily_overdue_check",
                timedelta(days=1),
                check_and_notify_overdue_borrows
            )
            
            # 2. Tác vụ Weekly (Báo cáo tuần) - 7 ngày một lần
            await _run_task_if_needed(
                "weekly_borrow_summary",
                timedelta(days=7),
                send_weekly_borrow_summary
            )
            
        except Exception as e:
            logger.error(f"[BackgroundTasks] Error in periodic loop: {e}")
            
        # Kiểm tra mỗi 30 phút
        await asyncio.sleep(1800) 

async def _run_task_if_needed(task_name: str, interval: timedelta, task_func):
    """Kiểm tra và chạy tác vụ nếu đã đến hạn."""
    now = datetime.utcnow()
    
    # Kiểm tra lần chạy cuối cùng trong DB
    job_record = await db.get_db()["background_jobs"].find_one({"task_name": task_name})
    
    should_run = False
    if not job_record:
        should_run = True
    else:
        last_run = job_record.get("last_run")
        if not last_run or (now - last_run) >= interval:
            should_run = True
            
    if should_run:
        logger.info(f"[BackgroundTasks] Running task: {task_name}")
        try:
            await task_func()
            # Cập nhật thời điểm chạy cuối cùng
            await db.get_db()["background_jobs"].update_one(
                {"task_name": task_name},
                {"$set": {"last_run": now}},
                upsert=True
            )
            logger.info(f"[BackgroundTasks] Task completed: {task_name}")
        except Exception as e:
            logger.error(f"[BackgroundTasks] Task failed: {task_name} - {e}")
