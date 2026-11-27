"""
Service gửi thông báo Zalo vào Group thông qua Google Apps Script doPost endpoint.
Yêu cầu cấu hình biến môi trường: ZALO_APPS_SCRIPT_URL
"""
import httpx
import logging
from typing import Optional

logger = logging.getLogger(__name__)

async def send_zalo_group_notification(
    apps_script_url: str,
    group_id: str,
    msg_type: str,
    **extra_data
):
    """
    Gọi endpoint doPost của Google Apps Script để gửi thông báo vào nhóm Zalo.
    Hàm này hỗ trợ nhiều loại thông báo khác nhau tùy thuộc vào msg_type.
    """
    payload = {
        "type": msg_type,
        "groupId": group_id,
        **extra_data
    }

    import json
    import urllib.parse

    # 🌟 Gửi kèm vào URL Query để lách qua việc bị load balancer Google xén mất Body trên Redirect 302
    json_payload = json.dumps(payload)
    encoded_payload = urllib.parse.quote(json_payload)
    final_url = f"{apps_script_url}?payload={encoded_payload}"

    url_display = apps_script_url[:50] if apps_script_url else "None"
    try:
        print(f"DEBUG: Calling Apps Script Zalo... URL={url_display}...", flush=True)
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            response = await client.post(final_url, json=payload)
            resp_text = response.text[:200] if response.text else ""
            print(f"DEBUG: Apps Script Zalo Response [{response.status_code}]: {resp_text}", flush=True)
            if response.status_code == 200:
                logger.info(f"[Zalo Notify] Gửi thành công loại '{msg_type}' cho nhóm '{group_id}'")
            else:
                logger.warning(f"[Zalo Notify] Apps Script phản hồi HTTP {response.status_code}: {response.text[:200]}")
    except httpx.TimeoutException:
        print(f"DEBUG: Zalo Notify Timeout for '{msg_type}'", flush=True)
        logger.error(f"[Zalo Notify] Timeout khi gửi '{msg_type}' tới Apps Script")
    except Exception as e:
        print(f"DEBUG: Zalo Notify Error: {e}", flush=True)
        logger.error(f"[Zalo Notify] Lỗi khi gửi '{msg_type}': {e}")

async def send_zalo_direct_notification(
    apps_script_url: str,
    phone_number: str,
    msg_type: str,
    **extra_data
):
    """
    Gọi endpoint doPost của Google Apps Script để gửi thông báo riêng đến số điện thoại cá nhân.
    """
    clean_phone = phone_number.strip()
    if clean_phone.startswith("+84"):
        clean_phone = clean_phone[3:]
    elif clean_phone.startswith("0"):
        clean_phone = clean_phone[1:]

    payload = {
        "type": msg_type,
        "phone": clean_phone,
        **extra_data
    }

    import json
    import urllib.parse

    json_payload = json.dumps(payload)
    encoded_payload = urllib.parse.quote(json_payload)
    final_url = f"{apps_script_url}?payload={encoded_payload}"

    url_display = apps_script_url[:50] if apps_script_url else "None"
    try:
        print(f"DEBUG: Calling Apps Script Zalo Direct... URL={url_display}...", flush=True)
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            response = await client.post(final_url, json=payload)
            resp_text = response.text[:200] if response.text else ""
            print(f"DEBUG: Apps Script Zalo Direct Response [{response.status_code}]: {resp_text}", flush=True)
            if response.status_code == 200:
                logger.info(f"[Zalo Notify] Gửi thành công tin nhắn cá nhân loại '{msg_type}' cho SĐT '{phone_number}'")
            else:
                logger.warning(f"[Zalo Notify] Apps Script (Direct) phản hồi HTTP {response.status_code}: {response.text[:200]}")
    except httpx.TimeoutException:
        print(f"DEBUG: Zalo Notify Direct Timeout for '{msg_type}'", flush=True)
        logger.error(f"[Zalo Notify] Timeout khi gửi tin nhắn cá nhân '{msg_type}' tới Apps Script")
    except Exception as e:
        print(f"DEBUG: Zalo Notify Direct Error: {e}", flush=True)
        logger.error(f"[Zalo Notify] Lỗi khi gửi tin nhắn cá nhân '{msg_type}': {e}")