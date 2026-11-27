from pydantic import BaseModel
from typing import Optional

class GoogleSheetSubmit(BaseModel):
    name: str
    phone: str
    unit: str
