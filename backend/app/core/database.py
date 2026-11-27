from motor.motor_asyncio import AsyncIOMotorClient
from app.core.config import get_settings

settings = get_settings()

class Database:
    client: AsyncIOMotorClient = None

    async def connect_to_database(self):
        try:
            self.client = AsyncIOMotorClient(
                settings.MONGODB_URL,
                serverSelectionTimeoutMS=5000, # 5 seconds timeout
                connectTimeoutMS=10000
            )
            # The ping command is cheap and does not require auth.
            await self.client.admin.command('ping')
            print("Successfully connected to MongoDB")
        except Exception as e:
            print(f"CRITICAL: Failed to connect to MongoDB: {e}")
            # If we cannot connect to DB, the app should probably not start
            raise e

    def close_database_connection(self):
        if self.client:
            self.client.close()
            print("Closed MongoDB connection")

    def get_db(self):
        return self.client[settings.DATABASE_NAME]

db = Database()
