import asyncio
from app.core.database import db

async def unlock_admins():
    await db.connect_to_database()
    result = await db.get_db()["users"].update_many(
        {"role": {"$in": ["Admin", "Management"]}},
        {"$set": {"can_borrow": True}}
    )
    print(f"Unlocked {result.modified_count} admins/managers")
    await db.close_database_connection()

if __name__ == "__main__":
    asyncio.run(unlock_admins())
