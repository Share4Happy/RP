from google.oauth2 import service_account
from googleapiclient.discovery import build
import os
from datetime import datetime
from app.core.config import get_settings
from app.core.timezone import format_datetime, to_vietnam_time

settings = get_settings()
SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]

def get_google_sheets_service():
    if not settings.GOOGLE_CREDENTIALS_FILE or not os.path.exists(settings.GOOGLE_CREDENTIALS_FILE):
        return None
    
    try:
        creds = service_account.Credentials.from_service_account_file(
            settings.GOOGLE_CREDENTIALS_FILE,
            scopes=SCOPES
        )
        service = build('sheets', 'v4', credentials=creds)
        return service
    except Exception as e:
        print(f"Error initializing Google Service: {str(e)}")
        return None

import json

async def log_action_to_sheets(user: dict, action: str, resource_type: str, resource_id: str, details: str = ""):
    service = get_google_sheets_service()
    if not service or not settings.GOOGLE_SHEET_ID:
        return

    sheet_name = "Action Logs"
    spreadsheet_id = settings.GOOGLE_SHEET_ID

    try:
        # 1. Check if "Action Logs" sheet exists
        spreadsheet = service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
        sheets = spreadsheet.get('sheets', [])
        sheet_exists = any(s.get('properties', {}).get('title') == sheet_name for s in sheets)

        if not sheet_exists:
            # Create sheet and header
            batch_update_spreadsheet_request_body = {
                'requests': [{'addSheet': {'properties': {'title': sheet_name}}}]
            }
            service.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body=batch_update_spreadsheet_request_body).execute()
            header = [["User Identity", "Last Active", "Activity History (JSON Array)"]]
            service.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id,
                range=f"'{sheet_name}'!A1:C1",
                valueInputOption="USER_ENTERED",
                body={'values': header}
            ).execute()

        # 2. Get all existing data to find the user
        result = service.spreadsheets().values().get(
            spreadsheetId=spreadsheet_id,
            range=f"'{sheet_name}'!A:C"
        ).execute()
        rows = result.get('values', [])
        
        # Ensure user is a dict
        if not isinstance(user, dict):
            if hasattr(user, "dict"):
                user_dict = user.dict()
            elif hasattr(user, "model_dump"):
                user_dict = user.model_dump()
            else:
                user_dict = vars(user)
        else:
            user_dict = user

        now = datetime.utcnow()
        month_str = to_vietnam_time(now).strftime("%m/%Y")
        user_identity = f"{user_dict.get('email', 'Unknown')} [{user_dict.get('role', 'Unknown')}] ({month_str})"
        timestamp = format_datetime(now)
        
        log_entry = {
            "t": timestamp,
            "act": action,
            "type": resource_type,
            "ref": resource_id,
            "info": details
        }
        
        found_row_index = -1
        current_history = []
        
        for i, row in enumerate(rows):
            if i == 0: continue # Skip header
            if len(row) > 0 and row[0] == user_identity:
                found_row_index = i + 1 # 1-indexed for Google Sheets
                if len(row) > 2:
                    try:
                        current_history = json.loads(row[2])
                        if not isinstance(current_history, list):
                            current_history = [current_history]
                    except:
                        current_history = [row[2]]
                break
        
        current_history.append(log_entry)
        # Keep only last 100 entries per month row
        if len(current_history) > 100:
            current_history = current_history[-100:]
            
        history_json = json.dumps(current_history, ensure_ascii=False)
        
        if found_row_index != -1:
            # Update existing row for this month
            update_values = [[user_identity, timestamp, history_json]]
            service.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id,
                range=f"'{sheet_name}'!A{found_row_index}:C{found_row_index}",
                valueInputOption="USER_ENTERED",
                body={'values': update_values}
            ).execute()
        else:
            # Append new row (either new user or new month for existing user)
            new_row = [[user_identity, timestamp, history_json]]
            service.spreadsheets().values().append(
                spreadsheetId=spreadsheet_id,
                range=f"'{sheet_name}'!A:C",
                valueInputOption="USER_ENTERED",
                body={'values': new_row}
            ).execute()

    except Exception as e:
        print(f"Error logging to Google Sheets: {str(e)}")
