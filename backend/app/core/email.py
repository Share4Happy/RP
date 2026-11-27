import smtplib
import ssl
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import List, Optional
from app.core.config import get_settings

settings = get_settings()

def send_email(email_to: str, subject: str, html_content: str):
    """
    Sends an email using the SMTP settings from config.
    Should be run as a BackgroundTask.
    """
    if not settings.SMTP_HOST or not settings.SMTP_USER:
        print("SMTP settings not configured. Skipping email.")
        return

    message = MIMEMultipart("alternative")
    message["Subject"] = subject
    message["From"] = settings.EMAILS_FROM_EMAIL or settings.SMTP_USER
    message["To"] = email_to

    part = MIMEText(html_content, "html")
    message.attach(part)

    context = ssl.create_default_context()

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls(context=context)
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.sendmail(
                settings.EMAILS_FROM_EMAIL or settings.SMTP_USER,
                email_to,
                message.as_string()
            )
        print(f"Email sent to {email_to}")
    except Exception as e:
        print(f"Failed to send email: {e}")

def send_approval_email(email_to: str, user_name: str, device_name: str, device_code: str):
    subject = f"[RP Device] Thông báo: Yêu cầu mượn thiết bị đã được DUYỆT - {device_name}"
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #0062ff 0%, #004dc2 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">Phê Duyệt Yêu Cầu</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Hệ thống xác nhận yêu cầu mượn thiết bị của bạn đã được <strong>phê duyệt</strong> thành công. Vui lòng sắp xếp thời gian đến văn phòng để nhận thiết bị theo thông tin dưới đây:</p>
                    
                    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr>
                                <td style="padding: 8px 0; color: #718096; font-size: 14px; width: 35%;">Thiết bị:</td>
                                <td style="padding: 8px 0; color: #1a202c; font-weight: 600; font-size: 15px;">{device_name}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px 0; color: #718096; font-size: 14px;">Mã định danh:</td>
                                <td style="padding: 8px 0; color: #1a202c; font-weight: 600; font-size: 15px;">{device_code}</td>
                            </tr>
                        </table>
                    </div>
                    
                    <p style="font-size: 15px; color: #4a5568; font-style: italic;">* Lưu ý: Vui lòng mang theo thẻ nhân viên/sinh viên khi đến nhận thiết bị.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Đây là thông báo tự động từ <strong>Ban Quản Lý Thiết Bị RP</strong>.</p>
                    <p style="margin: 0;">Mọi thắc mắc vui lòng liên hệ bộ phận hỗ trợ kỹ thuật.</p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)

def send_checkout_email(email_to: str, user_name: str, device_name: str, device_code: str):
    subject = f"[RP Device] Xác nhận bàn giao thiết bị thành công - {device_name}"
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #28a745 0%, #1e7e34 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Bàn Giao Thành Công</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Xin chào <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Bạn đã hoàn tất các thủ tục và chính thức <strong>nhận bàn giao</strong> thiết bị. Thông tin chi tiết:</p>
                    
                    <div style="background-color: #f0fff4; border: 1px solid #c6f6d5; border-radius: 8px; padding: 20px; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr>
                                <td style="padding: 8px 0; color: #2f855a; font-size: 14px; width: 35%;">Thiết bị:</td>
                                <td style="padding: 8px 0; color: #22543d; font-weight: 600; font-size: 15px;">{device_name}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px 0; color: #2f855a; font-size: 14px;">Mã định danh:</td>
                                <td style="padding: 8px 0; color: #22543d; font-weight: 600; font-size: 15px;">{device_code}</td>
                            </tr>
                        </table>
                    </div>
                    
                    <p style="font-size: 16px; color: #4a5568;">Chúng tôi gửi lời cảm ơn bạn đã tin tưởng sử dụng dịch vụ. Chúc bạn có những trải nghiệm làm việc hiệu quả với thiết bị của chúng tôi.</p>
                    <p style="font-size: 15px; color: #718096; border-left: 4px solid #48bb78; padding-left: 15px; margin-top: 25px;">
                        <em>* Nhắc nhở: Vui lòng bảo quản thiết bị cẩn thận và thực hiện thủ tục hoàn trả đúng hạn quy định.</em>
                    </p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Trân trọng,<br><strong>RP Device Management Team</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)

def send_batch_checkout_email(email_to: str, user_name: str, devices: List[dict]):
    """
    devices: List of dicts with 'name', 'code'
    """
    subject = f"[RP Device] Xác nhận bàn giao {len(devices)} thiết bị thành công"
    
    device_rows = ""
    for d in devices:
        device_rows += f"""
        <tr>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #1a202c; font-size: 14px;">{d['name']}</td>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #4a5568; font-size: 14px; text-align: right; font-family: monospace;">{d['code']}</td>
        </tr>"""
        
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #28a745 0%, #1e7e34 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Bàn Giao Danh Mục Thiết Bị</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Xin chào <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Hệ thống ghi nhận bạn đã hoàn tất nhận bàn giao <strong>{len(devices)} thiết bị</strong>. Danh sách chi tiết:</p>
                    
                    <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <thead>
                                <tr style="background-color: #f8fafc;">
                                    <th style="padding: 12px; text-align: left; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Thiết bị</th>
                                    <th style="padding: 12px; text-align: right; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Mã định danh</th>
                                </tr>
                            </thead>
                            <tbody>
                                {device_rows}
                            </tbody>
                        </table>
                    </div>
                    
                    <p style="font-size: 16px; color: #4a5568;">Vui lòng bảo quản các thiết bị cẩn thận và thực hiện thủ tục hoàn trả theo đúng quy định chung của công ty.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Trân trọng,<br><strong>RP Device Management Team</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)

from email.mime.image import MIMEImage
import os

def send_return_email(email_to: str, user_name: str, device_name: str, device_code: str, images: Optional[List[str]] = None):
    subject = f"[RP Device] Xác nhận ĐÃ TRẢ thiết bị - {device_name}"
    
    # Use 'related' for inline images
    message = MIMEMultipart("related")
    message["Subject"] = subject
    message["From"] = settings.EMAILS_FROM_EMAIL or settings.SMTP_USER
    message["To"] = email_to

    images_html = ""
    # List to hold MIMEText and MIMEImage parts to attach later
    # Actually for 'related', we attach the HTML part first, then images.
    
    cid_list = []
    
    if images:
        images_html = "<h4 style='color: #4a5568; margin-top: 30px; margin-bottom: 15px; font-size: 15px; border-left: 3px solid #17a2b8; padding-left: 10px;'>Hình ảnh ghi nhận hiện trạng:</h4><div style='display: flex; gap: 12px; flex-wrap: wrap;'>"
        for idx, img_path in enumerate(images):
            relative_path = img_path.lstrip("/")
            cid = f"image_{idx}"
            if os.path.exists(relative_path):
                 images_html += f"<img src='cid:{cid}' style='max-width: 160px; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-right: 10px; margin-bottom: 10px;' />"
                 cid_list.append((relative_path, cid))
            else:
                 img_src = f"{settings.BACKEND_URL or ''}{img_path}"
                 images_html += f"<img src='{img_src}' style='max-width: 160px; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-right: 10px; margin-bottom: 10px;' />"
        images_html += "</div>"
        
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #17a2b8 0%, #117a8b 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Hoàn Trả Thành Công</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Ban Quản Lý xác nhận đã <strong>tiếp nhận hoàn trả</strong> thiết bị từ bạn. Hệ thống đã cập nhật trạng thái thiết bị thành công:</p>
                    
                    <div style="background-color: #f3f9fa; border: 1px solid #d1ecf1; border-radius: 8px; padding: 20px; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr>
                                <td style="padding: 8px 0; color: #0c5460; font-size: 14px; width: 35%;">Thiết bị:</td>
                                <td style="padding: 8px 0; color: #0b2e33; font-weight: 600; font-size: 15px;">{device_name}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px 0; color: #0c5460; font-size: 14px;">Mã định danh:</td>
                                <td style="padding: 8px 0; color: #0b2e33; font-weight: 600; font-size: 15px;">{device_code}</td>
                            </tr>
                        </table>
                    </div>
                    
                    {images_html}
                    
                    <p style="font-size: 16px; color: #4a5568; margin-top: 30px;">Cảm ơn bạn đã luôn giữ gìn tài sản chung và hoàn trả đúng quy trình.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Trân trọng thông báo,<br><strong>RP Device Management Team</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    
    part = MIMEText(html_content, "html")
    message.attach(part)
    
    # Attach images
    for path, cid in cid_list:
        try:
            with open(path, 'rb') as f:
                img_data = f.read()
                msg_image = MIMEImage(img_data)
                msg_image.add_header('Content-ID', f'<{cid}>')
                msg_image.add_header('Content-Disposition', 'inline', filename=os.path.basename(path))
                message.attach(msg_image)
        except Exception as e:
            print(f"Failed to attach image {path}: {e}")

    context = ssl.create_default_context()

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls(context=context)
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.sendmail(
                settings.EMAILS_FROM_EMAIL or settings.SMTP_USER,
                email_to,
                message.as_string()
            )
        print(f"Email sent to {email_to}")
    except Exception as e:
        print(f"Failed to send email: {e}")

def send_batch_return_email(email_to: str, user_name: str, devices: List[dict], images: Optional[List[str]] = None):
    subject = f"[RP Device] Xác nhận tiếp nhận hoàn trả {len(devices)} thiết bị thành công"
    
    device_rows = ""
    for d in devices:
        device_rows += f"""
        <tr>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #1a202c; font-size: 14px;">{d['name']}</td>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #4a5568; font-size: 14px; text-align: right; font-family: monospace;">{d['code']}</td>
        </tr>"""
        
    images_html = ""
    cid_list = []
    
    if images:
        images_html = "<h4 style='color: #4a5568; margin-top: 30px; margin-bottom: 15px; font-size: 15px; border-left: 3px solid #17a2b8; padding-left: 10px;'>Hình ảnh ghi nhận hiện trạng:</h4><div style='display: flex; gap: 12px; flex-wrap: wrap;'>"
        for idx, img_path in enumerate(images):
            relative_path = img_path.lstrip("/")
            cid = f"image_{idx}"
            if img_path.startswith('http'):
                 # It's absolute Cloudinary
                 images_html += f"<img src='{img_path}' style='max-width: 160px; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-right: 10px; margin-bottom: 10px;' />"
            elif os.path.exists(relative_path):
                 images_html += f"<img src='cid:{cid}' style='max-width: 160px; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-right: 10px; margin-bottom: 10px;' />"
                 cid_list.append((relative_path, cid))
            else:
                 img_src = f"{settings.BACKEND_URL or ''}{img_path}"
                 images_html += f"<img src='{img_src}' style='max-width: 160px; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-right: 10px; margin-bottom: 10px;' />" 
        images_html += "</div>"

    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #17a2b8 0%, #117a8b 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Tiếp Nhận Hoàn Trả</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Chúng tôi xác nhận đã <strong>tiếp nhận hoàn trả</strong> danh sách thiết bị sau từ bạn. Hệ thống đã được cập nhật trạng thái:</p>
                    
                    <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <thead>
                                <tr style="background-color: #f8fafc;">
                                    <th style="padding: 12px; text-align: left; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Thiết bị</th>
                                    <th style="padding: 12px; text-align: right; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Mã định danh</th>
                                </tr>
                            </thead>
                            <tbody>
                                {device_rows}
                            </tbody>
                        </table>
                    </div>
                    
                    {images_html}
                    
                    <p style="font-size: 16px; color: #4a5568; margin-top: 30px;">Cảm ơn bạn đã luôn giữ gìn tài sản chung và hoàn trả thiết bị đúng quy trình.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Trân trọng thông báo,<br><strong>RP Device Management Team</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    
    # Use 'related' for inline images
    message = MIMEMultipart("related")
    message["Subject"] = subject
    message["From"] = settings.EMAILS_FROM_EMAIL or settings.SMTP_USER
    message["To"] = email_to

    part = MIMEText(html_content, "html")
    message.attach(part)
    
     # Attach images
    for path, cid in cid_list:
        try:
            with open(path, 'rb') as f:
                img_data = f.read()
                msg_image = MIMEImage(img_data)
                msg_image.add_header('Content-ID', f'<{cid}>')
                msg_image.add_header('Content-Disposition', 'inline', filename=os.path.basename(path))
                message.attach(msg_image)
        except Exception as e:
            print(f"Failed to attach image {path}: {e}")

    context = ssl.create_default_context()

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls(context=context)
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.sendmail(
                settings.EMAILS_FROM_EMAIL or settings.SMTP_USER,
                email_to,
                message.as_string()
            )
        print(f"Email sent to {email_to}")
    except Exception as e:
        print(f"Failed to send email: {e}")

def send_batch_approval_email(email_to: str, user_name: str, devices: List[dict]):
    subject = f"[RP Device] Thông báo: Yêu cầu mượn {len(devices)} thiết bị đã được DUYỆT"
    
    device_rows = ""
    for d in devices:
        device_rows += f"""
        <tr>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #1a202c; font-size: 14px;">{d['name']}</td>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #4a5568; font-size: 14px; text-align: right; font-family: monospace;">{d['code']}</td>
        </tr>"""
        
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #0062ff 0%, #004dc2 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Phê Duyệt Danh Mục</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Vui lòng lưu ý, danh mục <strong>{len(devices)} thiết bị</strong> mà bạn đăng ký đã được <strong>phê duyệt</strong>. Chi tiết danh mục:</p>
                    
                    <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <thead>
                                <tr style="background-color: #f8fafc;">
                                    <th style="padding: 12px; text-align: left; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Thiết bị</th>
                                    <th style="padding: 12px; text-align: right; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Mã định danh</th>
                                </tr>
                            </thead>
                            <tbody>
                                {device_rows}
                            </tbody>
                        </table>
                    </div>
                    
                    <p style="font-size: 16px; color: #4a5568;">Vui lòng sắp xếp thời gian đến văn phòng quản lý để thực hiện bàn giao thiết bị.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Đây là thông báo tự động từ <strong>Ban Quản Lý Thiết Bị RP</strong>.</p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)

def send_rejection_email(email_to: str, user_name: str, device_name: str, device_code: str):
    subject = f"[RP Device] Thông báo: Yêu cầu mượn thiết bị đã bị TỪ CHỐI - {device_name}"
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #dc3545 0%, #b21f2d 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Yêu Cầu Từ Chối</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi <strong>{user_name}</strong>,</p>
                    <p style="font-size: 16px; color: #4a5568;">Rất tiếc, yêu cầu mượn thiết bị của bạn đã <strong>không được phê duyệt</strong> tại thời điểm này. Thông tin yêu cầu:</p>
                    
                    <div style="background-color: #fff5f5; border: 1px solid #feb2b2; border-radius: 8px; padding: 20px; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr>
                                <td style="padding: 8px 0; color: #c53030; font-size: 14px; width: 35%;">Thiết bị:</td>
                                <td style="padding: 8px 0; color: #9b2c2c; font-weight: 600; font-size: 15px;">{device_name}</td>
                            </tr>
                        </table>
                    </div>
                    
                    <p style="font-size: 16px; color: #4a5568;">Lý do từ chối có thể liên quan đến tình hình ưu tiên thiết bị hoặc lịch bảo trì. Vui lòng liên hệ trực tiếp với quản trị viên qua hệ thống chat để biết thêm chi tiết hoặc đăng ký thiết bị khác.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0;">Trân trọng thông báo,<br><strong>Ban Quản Lý Thiết Bị RP</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)

def send_cancellation_email(email_to: str, user_name: str, device_name: str, device_code: str, reason: Optional[str] = None):
    subject = f"[RP Device] Thông báo: Yêu cầu mượn thiết bị đã HỦY - {device_name}"
    
    reason_html = f"""
    <tr>
        <td style="padding: 8px 0; color: #e53e3e; font-size: 14px; font-weight: bold; width: 35%;">Lý do hủy:</td>
        <td style="padding: 8px 0; color: #e53e3e; font-weight: 600; font-size: 15px;">{reason}</td>
    </tr>
    """ if reason else ""

    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #e53e3e 0%, #c53030 100%); color: white; padding: 30px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 24px; font-weight: 700;">Thông Báo Hủy Yêu Cầu</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Xin chào <strong>{user_name}</strong>,</p>
                    <p style="font-size: 15px; color: #4a5568;">Hệ thống thông báo yêu cầu mượn thiết bị sau đây đã được <strong>hủy bỏ</strong>:</p>
                    
                    <div style="background-color: #fff5f5; border: 1px solid #fed7d7; border-radius: 8px; padding: 20px; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr>
                                <td style="padding: 8px 0; color: #718096; font-size: 14px; width: 35%;">Thiết bị:</td>
                                <td style="padding: 8px 0; color: #2d3748; font-weight: 600; font-size: 15px;">{device_name}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px 0; color: #718096; font-size: 14px; width: 35%;">Mã thiết bị:</td>
                                <td style="padding: 8px 0; color: #4a5568; font-family: monospace; font-size: 14px;">{device_code}</td>
                            </tr>
                            {reason_html}
                        </table>
                    </div>
                    <p style="font-size: 13px; color: #718096;">Nếu có bất kỳ thắc mắc nào, vui lòng liên hệ trực tiếp với người quản lý phòng Lab.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 25px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0;"><strong>Hệ thống Quản lý Thiết bị RP</strong></p>
                </div>
            </div>
        </body>
    </html>
    """
    send_email(email_to, subject, html_content)


def send_new_borrow_request_email(emails_to: List[str], user_name: str, devices: List[dict]):
    """
    devices: List of dicts with 'name', 'code', 'quantity'
    """
    subject = f"[RP Device] YÊU CẦU MỚI: {user_name} đăng ký mượn {len(devices)} thiết bị"
    
    device_rows = ""
    for d in devices:
        device_rows += f"""
        <tr>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #1a202c; font-size: 14px;">{d.get('name', 'Unknown')}</td>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #4a5568; font-size: 14px; text-align: right; font-family: monospace;">{d.get('code', 'N/A')}</td>
            <td style="padding: 12px; border-bottom: 1px solid #edf2f7; color: #4a5568; font-size: 14px; text-align: right;">{d.get('quantity', 1)}</td>
        </tr>"""
        
    html_content = f"""
    <html>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; margin: 0; padding: 0; background-color: #f4f7f9;">
            <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: white; padding: 40px 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 26px; font-weight: 700;">Yêu Cầu Mượn Mới</h2>
                </div>
                <div style="padding: 40px 30px;">
                    <p style="margin-top: 0; font-size: 16px;">Kính gửi Ban Quản Quản lý,</p>
                    <p style="font-size: 16px; color: #4a5568;">Người dùng <strong>{user_name}</strong> vừa gửi yêu cầu mượn <strong>{len(devices)} thiết bị</strong>. Chi tiết danh mục:</p>
                    
                    <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 25px 0;">
                        <table style="width: 100%; border-collapse: collapse;">
                            <thead>
                                <tr style="background-color: #f8fafc;">
                                    <th style="padding: 12px; text-align: left; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Thiết bị</th>
                                    <th style="padding: 12px; text-align: right; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Mã định danh</th>
                                    <th style="padding: 12px; text-align: right; color: #718096; font-size: 13px; font-weight: 600; text-transform: uppercase;">Số lượng</th>
                                </tr>
                            </thead>
                            <tbody>
                                {device_rows}
                            </tbody>
                        </table>
                    </div>
                    
                    <p style="font-size: 16px; color: #4a5568;">Vui lòng truy cập hệ thống để xem chi tiết và tiến hành phê duyệt.</p>
                </div>
                <div style="background-color: #f8fafc; color: #a0aec0; text-align: center; padding: 30px; font-size: 13px; border-top: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0;">Đây là thông báo tự động từ <strong>Ban Quản Lý Thiết Bị RP</strong>.</p>
                </div>
            </div>
        </body>
    </html>
    """
    for email in emails_to:
        send_email(email, subject, html_content)

