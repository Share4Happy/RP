from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Body, BackgroundTasks
from app.core.database import db
from app.models.user import UserCreate, UserResponse, UserInDB, UserUpdate, UserRole, check_is_priority, resolve_user_type
from app.core.security import get_password_hash
from app.core.dependencies import get_current_active_user, get_current_active_admin, get_current_active_management, get_current_active_user_optional
from app.services.logger import log_action_to_sheets
from bson import ObjectId
from datetime import datetime

router = APIRouter()

@router.post("/", response_model=UserResponse)
async def create_user(background_tasks: BackgroundTasks, user: UserCreate, current_user: Optional[UserInDB] = Depends(get_current_active_user_optional)):
    email_clean = user.email.strip().lower()

    user_exists = await db.get_db()["users"].find_one({"email": email_clean})
    if user_exists:
        raise HTTPException(status_code=400, detail="Email này đã được đăng ký trong hệ thống")
    
    # Validate Identity ID uniqueness if provided
    if user.identity_id:
        id_exists = await db.get_db()["users"].find_one({"identity_id": user.identity_id.strip()})
        if id_exists:
             raise HTTPException(status_code=400, detail="Mã định danh (MSSV/MSNV) đã được sử dụng")

    hashed_password = get_password_hash(user.password)
    user_dict = user.model_dump()
    user_dict["email"] = email_clean
    user_dict["is_active"] = True
    user_dict["can_borrow"] = True
    user_dict["created_at"] = datetime.utcnow()
    user_dict["registered_directly"] = True
    user_dict["has_logged_in"] = True
    user_dict["last_login_at"] = datetime.utcnow()
    
    # Auto detect user_type:
    # Rule: If MSNV / MSGV starts with GV or NV, then it is Giảng viên. Otherwise default is Sinh viên. Only Admin can explicitly override.
    clean_id = (user.identity_id or "").strip().upper()
    if clean_id.startswith("GV") or clean_id.startswith("NV"):
        user_dict["user_type"] = "Giảng viên"
    elif current_user and current_user.role == UserRole.ADMIN and user.user_type:
        user_dict["user_type"] = user.user_type
    else:
        user_dict["user_type"] = "Sinh viên"
    
    # Auto priority calculation (TTĐPT or Lecturer)
    user_dict["is_priority"] = check_is_priority(
        user_dict["user_type"], user.major, user.student_class, user.is_priority
    )
    
    # Check if creator is Admin to allow role assignment
    if current_user and current_user.role == UserRole.ADMIN:
        # Use the role provided in the request
        pass 
    else:
        # Force role to User for public registration or non-admin creators
        user_dict["role"] = UserRole.USER
        
    del user_dict["password"]
    user_dict["hashed_password"] = hashed_password
    
    new_user = await db.get_db()["users"].insert_one(user_dict)
    created_user = await db.get_db()["users"].find_one({"_id": new_user.inserted_id})
    
    # Log to Google Sheets (Background)
    background_tasks.add_task(log_action_to_sheets, created_user, "Registration", "Auth", str(new_user.inserted_id), "New user registered")
    
    return UserResponse(**created_user)

@router.get("/me/", response_model=UserResponse)
async def read_users_me(current_user: UserInDB = Depends(get_current_active_user)):
    return UserResponse(**current_user.dict())

@router.put("/me/", response_model=UserResponse)
async def update_user_me(user_update: UserUpdate, current_user: UserInDB = Depends(get_current_active_user)):
    update_data = user_update.dict(exclude_unset=True)
    
    # Remove password from update_data as it should be handled separately
    if "password" in update_data:
        del update_data["password"]
        
    if "email" in update_data and update_data["email"] != current_user.email:
        raise HTTPException(status_code=400, detail="Cannot change email address")

    if "identity_id" in update_data and update_data["identity_id"] != current_user.identity_id:
        # Check if identity_id is already taken by another user
        id_exists = await db.get_db()["users"].find_one({"identity_id": update_data["identity_id"]})
        if id_exists:
            raise HTTPException(status_code=400, detail="Identity ID (MSSV/MSNV) already registered")

    if update_data:
        current_time = datetime.utcnow()
        update_data["updated_at"] = current_time # Optional: track updates
        
        # Rule: Only Admin can explicitly set user_type.
        # Auto-detect Giảng viên if identity_id starts with GV or NV.
        clean_id = (update_data.get("identity_id") or current_user.identity_id or "").strip().upper()
        if clean_id.startswith("GV") or clean_id.startswith("NV"):
            update_data["user_type"] = "Giảng viên"
        elif current_user.user_type == "Giảng viên":
            update_data["user_type"] = "Giảng viên"
        else:
            update_data["user_type"] = "Sinh viên"
        
        # Auto priority recalculation if profile fields change
        target_type = update_data["user_type"]
        target_major = update_data.get("major", current_user.major)
        target_class = update_data.get("student_class", current_user.student_class)
        target_priority = update_data.get("is_priority", current_user.is_priority)
        update_data["is_priority"] = check_is_priority(target_type, target_major, target_class, target_priority)

        await db.get_db()["users"].update_one(
            {"_id": ObjectId(current_user.id)},
            {"$set": update_data}
        )
        
        # Fetch updated user
        updated_user = await db.get_db()["users"].find_one({"_id": ObjectId(current_user.id)})
        return UserResponse(**updated_user)
    
    return UserResponse(**current_user.dict())

SYSTEM_ACTIVE_USERS_FILTER = {
    "email": {"$ne": "dev_test_305371@gmail.com"},
    "$or": [
        {"last_login_at": {"$exists": True, "$ne": None}},
        {"has_logged_in": True},
        {"registered_directly": True},
        {"created_at": {"$exists": True, "$ne": None}},
        {"hashed_password": {"$exists": True, "$nin": ["", None]}}
    ]
}

@router.get("/", response_model=List[UserResponse], dependencies=[Depends(get_current_active_management)])
async def read_users(skip: int = 0, limit: int = 10000):
    """
    Danh sách người dùng: Chỉ hiển thị những người dùng đã từng đăng nhập hoặc đăng ký vào hệ thống.
    Các tài khoản bên thứ 3 chưa từng đăng nhập sẽ tự động ẩn để tránh rác hệ thống.
    """
    users = await db.get_db()["users"].find(SYSTEM_ACTIVE_USERS_FILTER).sort("last_login_at", -1).skip(skip).limit(limit).to_list(limit)
    return [UserResponse(**user) for user in users]

from pydantic import BaseModel

class RoleUpdate(BaseModel):
    role: str

@router.put("/{user_id}/role/", response_model=UserResponse, dependencies=[Depends(get_current_active_admin)])
async def update_user_role(user_id: str, role_update: RoleUpdate):
    if role_update.role not in [UserRole.ADMIN, UserRole.MANAGEMENT, UserRole.USER]:
        raise HTTPException(status_code=400, detail="Invalid role")
        
    obj_id = ObjectId(user_id) if ObjectId.is_valid(user_id) else user_id
    
    result = await db.get_db()["users"].find_one_and_update(
        {"_id": obj_id},
        {"$set": {"role": role_update.role}},
        return_document=True
    )
    if not result:
        raise HTTPException(status_code=404, detail="User not found")
        
    return UserResponse(**result)

class StatusUpdate(BaseModel):
    can_borrow: bool

@router.put("/{user_id}/status/", response_model=UserResponse, dependencies=[Depends(get_current_active_admin)])
async def update_user_status(user_id: str, status_update: StatusUpdate):
    obj_id = ObjectId(user_id) if ObjectId.is_valid(user_id) else user_id
    
    result = await db.get_db()["users"].find_one_and_update(
        {"_id": obj_id},
        {"$set": {"can_borrow": status_update.can_borrow}},
        return_document=True
    )
    if not result:
        raise HTTPException(status_code=404, detail="User not found")
        
    return UserResponse(**result)

@router.get("/statistics/", dependencies=[Depends(get_current_active_management)])
async def get_user_statistics():
    """
    Thống kê phân bổ người dùng: Chỉ tính những người dùng đã từng đăng nhập hoặc đăng ký vào hệ thống.
    """
    users = await db.get_db()["users"].find(SYSTEM_ACTIVE_USERS_FILTER).to_list(10000)
    total_users = len(users)
    
    ttdpt_students = 0
    lecturers = 0
    priority_count = 0
    faculty_map = {}
    major_map = {}
    class_map = {}
    
    for u in users:
        u_type = u.get("user_type") or ("Giảng viên" if u.get("role") in ["Admin", "Management"] else "Sinh viên")
        major = u.get("major") or ""
        faculty = u.get("faculty") or "Chưa phân khoa"
        s_class = u.get("student_class") or "Chưa xếp lớp"
        is_prio = u.get("is_priority", False) or check_is_priority(u_type, major, s_class)
        
        if is_prio:
            priority_count += 1
            
        if u_type and u_type.strip().lower() in ["giảng viên", "giang vien", "gv", "lecturer", "teacher"]:
            lecturers += 1
        elif any(k in major.lower() for k in ["truyền thông đa phương tiện", "ttđpt", "ttdpt"]) or any(k in s_class.lower() for k in ["dpt", "ttdpt"]):
            ttdpt_students += 1
            
        if faculty:
            faculty_map[faculty] = faculty_map.get(faculty, 0) + 1
        if major:
            major_map[major] = major_map.get(major, 0) + 1
        if s_class and s_class != "Chưa xếp lớp":
            class_map[s_class] = class_map.get(s_class, 0) + 1
            
    return {
        "total_users": total_users,
        "priority_users": priority_count,
        "ttdpt_students": ttdpt_students,
        "lecturers": lecturers,
        "other_students": max(0, total_users - ttdpt_students - lecturers),
        "faculty_breakdown": [{"faculty": k, "count": v} for k, v in sorted(faculty_map.items(), key=lambda x: -x[1])],
        "major_breakdown": [{"major": k, "count": v} for k, v in sorted(major_map.items(), key=lambda x: -x[1])],
        "class_breakdown": [{"student_class": k, "count": v} for k, v in sorted(class_map.items(), key=lambda x: -x[1])[:15]]
    }

@router.put("/{user_id}/", response_model=UserResponse, dependencies=[Depends(get_current_active_management)])
async def update_user_by_admin(
    user_id: str,
    user_update: UserUpdate,
    current_user: UserInDB = Depends(get_current_active_management)
):
    obj_id = ObjectId(user_id) if ObjectId.is_valid(user_id) else user_id
    existing_user = await db.get_db()["users"].find_one({"_id": obj_id})
    if not existing_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")
        
    if current_user.role == UserRole.MANAGEMENT and existing_user.get("role") == UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Tài khoản Quản lý không thể chỉnh sửa Admin")
        
    update_data = user_update.model_dump(exclude_unset=True)
    
    # Check identity_id uniqueness if updated
    if "identity_id" in update_data and update_data["identity_id"] != existing_user.get("identity_id"):
        dup = await db.get_db()["users"].find_one({"identity_id": update_data["identity_id"].strip(), "_id": {"$ne": obj_id}})
        if dup:
            raise HTTPException(status_code=400, detail="Mã định danh (MSSV/MSNV) đã được sử dụng")
            
    # Rehash password if provided
    if "password" in update_data and update_data["password"]:
        update_data["hashed_password"] = get_password_hash(update_data["password"])
        del update_data["password"]
    elif "password" in update_data:
        del update_data["password"]
        
    # Check identity_id prefix for automatic Giảng viên detection
    clean_id = (update_data.get("identity_id") or existing_user.get("identity_id") or "").strip().upper()
    if (clean_id.startswith("GV") or clean_id.startswith("NV")) and "user_type" not in update_data:
        update_data["user_type"] = "Giảng viên"

    # Automatic priority check
    target_type = update_data.get("user_type", existing_user.get("user_type"))
    target_major = update_data.get("major", existing_user.get("major"))
    target_class = update_data.get("student_class", existing_user.get("student_class"))
    target_prio = update_data.get("is_priority", existing_user.get("is_priority"))
    update_data["is_priority"] = check_is_priority(target_type, target_major, target_class, target_prio)
    
    update_data["updated_at"] = datetime.utcnow()
    
    updated = await db.get_db()["users"].find_one_and_update(
        {"_id": obj_id},
        {"$set": update_data},
        return_document=True
    )
    return UserResponse(**updated)
