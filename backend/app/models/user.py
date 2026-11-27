from typing import Optional, List
from enum import Enum
from pydantic import BaseModel, EmailStr, Field
from bson import ObjectId

from typing import Annotated, Any
from pydantic import GetJsonSchemaHandler
from pydantic.json_schema import JsonSchemaValue
from pydantic_core import core_schema

class PyObjectId(str):
    @classmethod
    def __get_pydantic_core_schema__(
        cls, _source_type: Any, _handler: Any
    ) -> core_schema.CoreSchema:
        return core_schema.json_or_python_schema(
            json_schema=core_schema.str_schema(),
            python_schema=core_schema.union_schema([
                core_schema.is_instance_schema(ObjectId),
                core_schema.chain_schema([
                    core_schema.str_schema(),
                    core_schema.no_info_plain_validator_function(cls.validate),
                ]),
            ]),
            serialization=core_schema.plain_serializer_function_ser_schema(
                lambda x: str(x)
            ),
        )

    @classmethod
    def validate(cls, v) -> ObjectId:
        if not ObjectId.is_valid(v):
            raise ValueError("Invalid ObjectId")
        return ObjectId(v)

    @classmethod
    def __get_pydantic_json_schema__(
        cls, _core_schema: core_schema.CoreSchema, handler: GetJsonSchemaHandler
    ) -> JsonSchemaValue:
        return handler(core_schema.str_schema())

class UserRole(str, Enum):
    ADMIN = "Admin"
    MANAGEMENT = "Management"
    USER = "User"

from datetime import datetime

class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None
    identity_id: Optional[str] = None # MSSV/MSNV/MSGV
    phone_number: Optional[str] = None
    student_class: Optional[str] = None # Lớp: e.g. 21DPT01, 22DPT02
    major: Optional[str] = None # Ngành: e.g. Truyền thông đa phương tiện
    faculty: Optional[str] = None # Khoa: e.g. Công nghệ thông tin & Truyền thông
    user_type: Optional[str] = "Sinh viên" # "Sinh viên" | "Giảng viên" | "Cán bộ"
    avatar_url: Optional[str] = None # Ảnh chân dung / avatar sinh viên
    is_priority: Optional[bool] = False # Ưu tiên sv ngành TTĐPT, GV
    role: UserRole = UserRole.USER
    is_active: bool = True
    can_borrow: bool = True

def resolve_user_type(identity_id: Optional[str], default_type: Optional[str] = "Sinh viên") -> str:
    """Tự động phân loại: nếu MSNV/MSGV bắt đầu bằng GV hoặc NV thì là Giảng viên, ngược lại mặc định là Sinh viên."""
    if identity_id:
        clean = identity_id.strip().upper()
        if clean.startswith("GV") or clean.startswith("NV"):
            return "Giảng viên"
    return default_type or "Sinh viên"

def check_is_priority(user_type: Optional[str], major: Optional[str], student_class: Optional[str], manual_priority: Optional[bool] = None) -> bool:
    """Tự động kiểm tra đối tượng ưu tiên: Giảng viên hoặc Sinh viên ngành Truyền thông đa phương tiện (TTĐPT)"""
    if manual_priority is True:
        return True
    if user_type and user_type.strip().lower() in ["giảng viên", "giang vien", "gv", "lecturer", "teacher"]:
        return True
    if major:
        m_lower = major.strip().lower()
        if any(k in m_lower for k in ["truyền thông đa phương tiện", "truyen thong da phuong tien", "ttđpt", "ttdpt", "multimedia"]):
            return True
    if student_class:
        c_lower = student_class.strip().lower()
        if any(k in c_lower for k in ["dpt", "ttdpt"]):
            return True
    return bool(manual_priority)

class UserCreate(UserBase):
    password: str

class UserUpdate(BaseModel):
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    identity_id: Optional[str] = None
    phone_number: Optional[str] = None
    student_class: Optional[str] = None
    major: Optional[str] = None
    faculty: Optional[str] = None
    user_type: Optional[str] = None
    avatar_url: Optional[str] = None
    is_priority: Optional[bool] = None
    password: Optional[str] = None
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    can_borrow: Optional[bool] = None

class UserInDB(UserBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)
    hashed_password: str
    reset_token: Optional[str] = None
    reset_token_exp: Optional[datetime] = None

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}

class UserResponse(UserBase):
    id: Optional[PyObjectId] = Field(alias="_id", default=None)

    class Config:
        populate_by_name = True
        arbitrary_types_allowed = True
        json_encoders = {ObjectId: str}
