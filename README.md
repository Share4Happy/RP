# 📱 RP DMS Pro — Hệ Thống Quản Lý Thiết Bị Toàn Diện (v3.0)

[![Release Version](https://img.shields.io/badge/version-3.0.0-blue.svg?style=for-the-badge&logo=semver)](https://github.com)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104.1-009688.svg?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0-61DAFB.svg?style=for-the-badge&logo=react)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-7.3-646CFF.svg?style=for-the-badge&logo=vite)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4.0-38B2AC.svg?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com)
[![Ant Design](https://img.shields.io/badge/Ant_Design-5.x-0170FE.svg?style=for-the-badge&logo=antdesign)](https://ant.design)
[![MongoDB](https://img.shields.io/badge/MongoDB-6.0+-47A248.svg?style=for-the-badge&logo=mongodb)](https://www.mongodb.com)
[![License](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)

> **RP DMS Pro (Device Management System)** là giải pháp phần mềm quản lý tài sản, thiết bị công nghệ và cơ sở vật chất phòng Lab/Câu lạc bộ thế hệ mới. Hệ thống tích hợp toàn diện từ mượn trả theo lô, kiểm soát tồn kho thời gian thực, nén ảnh minh chứng siêu tốc đến tự động hóa thông báo Zalo và kiến trúc xác thực dự phòng kép chống đình trệ.

---

## 🌟 Đột Phá Ở Phiên Bản 3.0 (Major Release Highlights)

Phiên bản **v3.0.0** là bước nhảy vọt quan trọng về độ ổn định, hiệu năng và trải nghiệm người dùng với các nâng cấp chủ lực:

### 1. 🛡️ Kiến Trúc Xác Thực Kép Tự Động (Dual-Engine Transparent Failover)
* **Tích hợp 2-in-1 liền mạch**: Kết hợp song song cổng xác thực tập trung trường học (**S4H Hub OAuth/JWT**) và cổng cơ sở dữ liệu nội bộ (**Local RP DMS Engine**) vào **duy nhất một form đăng nhập**.
* **Zero-Downtime Auto Failover**: Nếu S4H Hub bảo trì hoặc mất kết nối, hệ thống tự động kích hoạt chế độ xác thực cục bộ ngầm trong tích tắc. Người dùng không cần phân vân hay bấm chuyển đổi thủ công giữa các cổng.
* **Cơ chế dự phòng khẩn cấp**: Khởi tạo tài khoản quản trị nội bộ cố định `admin@dms.vn` với JWT ký bảo mật riêng, duy trì hoạt động phòng Lab ngay cả khi mất toàn bộ kết nối Internet trường.

### 2. ⚡ Tối Ưu Tải Minh Chứng Siêu Tốc (Canvas Client-side Image Compression)
* **Nén ảnh trước khi tải lên (Pre-upload Compression)**: Ứng dụng HTML5 Canvas tự động nén và resize ảnh chụp từ camera điện thoại (kích thước gốc 5MB - 15MB) xuống chỉ còn **~120KB trong chưa đầy 50ms** với độ phân giải chuẩn tài liệu (1280px, chất lượng 80%).
* **Bất đồng bộ hóa luồng mạng**: Tải ảnh Cloudinary được chạy trong `asyncio.to_thread` non-blocking, kèm cơ chế lưu trữ cục bộ dự phòng tại `/static/uploads/`.
* **Loại bỏ giật lag**: Chấm dứt triệt để tình trạng đơ ứng dụng, đứng trình duyệt khi sinh viên gửi ảnh hiện trạng lúc mượn, trả hoặc báo cáo sự cố.

### 3. 🚫 Khóa Tồn Kho Thời Gian Thực & Chống Mượn Vượt Quota
* **Khóa mượn ngay tức thì**: Khi thiết bị hết hàng khả dụng (`available_quantity <= 0`), hệ thống tự động vô hiệu hóa nút mượn, gắn nhãn đỏ `Hết Thiết Bị` trực quan.
* **Chống Race Condition**: Kiểm tra ràng buộc tồn kho nghiêm ngặt tại Backend trước khi phê duyệt phiếu, ngăn chặn hoàn toàn việc nhiều người cùng mượn một thiết bị khi kho đã hết.
* **Tối ưu tốc độ trả**: Tinh gọn các vòng lặp kiểm tra và xử lý batching, rút ngắn thời gian load dữ liệu trang Trả thiết bị từ 5-10 giây xuống **dưới 300ms**.

### 4. 🛑 Quy Trình Hủy Phiên Mượn Chuyên Biệt Cho Quản Lý (Manager Cancellation)
* **Hủy phiếu mượn chuẩn nghiệp vụ**: Quản trị viên và Quản lý kho có nút **"Hủy yêu cầu"** riêng biệt kèm modal xác nhận.
* **Menu lý do hủy nhanh**: Chọn nhanh các lý do phổ biến (*Thiết bị đột xuất cần bảo trì, Thông tin mượn không hợp lệ, Phòng Lab bận sự kiện...*) hoặc nhập ghi chú tùy chỉnh.
* **Hoàn kho tức thời & Audit Trail**: Số lượng thiết bị được tự động hoàn lại kho ngay lập tức, lưu vết thời gian hủy và tài khoản thực hiện để tra cứu minh bạch.

### 5. 📢 Tự Động Hóa Thông Báo Zalo & Đồng Bộ Google Sheets
* **Đồng bộ danh sách nhóm**: Kết nối và đồng bộ trực tiếp cấu hình nhóm Zalo từ Google Sheets về cơ sở dữ liệu hệ thống chỉ bằng 1 nút bấm.
* **Bắn tin nhắn Webhook tự động**: Gửi thông báo tức thì vào các nhóm Zalo trực thuộc khi phát sinh phiếu mượn mới, duyệt đơn hoặc trả máy.
* **Quản trị nhóm linh hoạt**: Bật/tắt trạng thái nhận tin nhắn cho từng nhóm riêng biệt, sao chép Zalo ID nhanh.

### 6. 🎨 Đại Tu Giao Diện Monochrome & Khắc Phục Triệt Để Dark Mode
* **Thiết kế Monochrome cao cấp**: Giao diện tối giản, sắc sảo theo phong cách Vercel/Linear.
* **Khắc phục lỗi màu Dark Mode**: Chuẩn hóa toàn bộ CSS override cho Ant Design 5 (`Card`, `Table`, `Pagination`), triệt tiêu hoàn toàn hiện tượng vệt trắng trên nền đen.
* **Tối ưu 100% Mobile & Tablet**: Hỗ trợ Bottom Navigation, View dạng Card rút gọn cho thao tác mượn trả bằng smartphone ngoài phòng máy.
* **Modal Thêm Thiết Bị Thần Tốc**: Hỗ trợ 5 template danh mục 1 chạm (*Máy chiếu, Laptop/PC, Máy ảnh, Cáp phụ kiện, Kit IoT*) và nút bấm `⚡ Tạo mã nhanh`.

### 7. 🎓 Chuẩn Hóa Hồ Sơ Người Dùng & Phân Loại Đối Tượng Ưu Tiên (Smart User Classification)
* **Ràng buộc hồ sơ nghiêm ngặt trước khi mượn**: Để nâng cao trách nhiệm quản lý và bảo quản tài sản phòng Lab, người dùng bắt buộc phải hoàn thiện đầy đủ thông tin cá nhân (*Họ tên, Số điện thoại, MSSV/MSCB, Lớp học, Ngành học, Khoa trực thuộc*) mới có thể tạo phiếu mượn thiết bị. Hệ thống chủ động hiển thị cảnh báo và chuyển hướng cập nhật ngay tại Profile Modal nếu thông tin còn thiếu.
* **Tự động phân loại Giảng viên & Gán quyền Ưu tiên**: Đối tượng mặc định là `Sinh viên`. Nếu tài khoản có Mã số bắt đầu bằng tiền tố `GV` hoặc `NV` (hoặc do Quản trị viên chỉ định), hệ thống tự động nhận diện là `Giảng viên` và kích hoạt cờ **Ưu tiên mượn thiết bị** (`is_priority`).
* **Nhập liệu linh hoạt (Direct Input with AutoComplete)**: Bãi bỏ hoàn toàn các danh mục tĩnh cứng nhắc; sinh viên và Quản trị viên có thể nhập tự do tên Ngành, Khoa, Lớp học bất kỳ kèm gợi ý tìm kiếm tức thì.
* **Bộ lọc người dùng thực tế (Active Users Only)**: Bảng quản lý và số liệu KPI tự động ẩn hơn 173.000 bản ghi thô chưa từng đăng nhập từ cổng xác thực trường, chỉ tập trung thống kê và hiển thị các tài khoản thực tế đã kích hoạt và hoạt động trên hệ thống.

---

## 🏗️ Kiến Trúc Hệ Thống (Architecture)

```
┌─────────────────────────────────────────────────────────────┐
│                       RP DMS CLIENT                         │
│   React 19 + Vite 7 + TailwindCSS v4 + Ant Design 5         │
│   Client-side Canvas Image Compressor (<120KB)              │
└──────────────┬───────────────────────────────┬──────────────┘
               │                               │
        (S4H Central Auth)              (API Calls / Failover)
               │                               │
               ▼                               ▼
┌──────────────────────────────┐ ┌─────────────────────────────┐
│      S4H Hub Auth API        │ │      RP DMS FASTAPI         │
│  (https://api-auth.s4h.vn)   │ │  Python 3.10+ Async Engine  │
└──────────────────────────────┘ └──────┬───────────────┬──────┘
                                        │               │
                     ┌──────────────────┴─────┐   ┌─────┴──────────────────┐
                     ▼                        ▼   ▼                        ▼
         ┌──────────────────────┐ ┌────────────────────┐ ┌───────────────────┐
         │       MongoDB        │ │ Cloudinary / Local │ │   Zalo Webhook    │
         │ (Motor Async Driver) │ │   Static Storage   │ │ & Google Sheets   │
         └──────────────────────┘ └────────────────────┘ └───────────────────┘
```

---

## 👥 Phân Quyền Hệ Thống (Roles & Permissions)

| Tính Năng / Nghiệp Vụ | Admin | Management (Quản lý) | User (Sinh viên/GV) |
| :--- | :---: | :---: | :---: |
| Xem danh mục & tìm kiếm thiết bị | ✅ | ✅ | ✅ |
| Tạo phiếu mượn thiết bị (Giỏ hàng) | ✅ | ✅ | ✅ |
| Báo cáo sự cố & yêu cầu sửa chữa | ✅ | ✅ | ✅ |
| Duyệt phiếu & Xác nhận giao máy | ✅ | ✅ | ❌ |
| **Hủy yêu cầu mượn kèm lý do** | ✅ | ✅ | ❌ |
| Xác nhận nhận lại thiết bị (Trả máy) | ✅ | ✅ | ❌ |
| Quản lý danh mục & Thêm/Sửa thiết bị | ✅ | ✅ | ❌ |
| Xem Bảng điều khiển (Dashboard) KPI | ✅ | ❌ | ❌ |
| Quản lý tài khoản người dùng (Users) | ✅ | ❌ | ❌ |
| Phân loại đối tượng & Cấp quyền Ưu tiên | ✅ | ❌ | ❌ (Tự động nhận diện) |
| Cập nhật hồ sơ cá nhân (Profile) | ✅ | ✅ | ✅ |
| Cấu hình Nhóm Zalo & Đồng bộ Sheets | ✅ | ❌ | ❌ |

---

## 💻 Yêu Cầu Môi Trường (Prerequisites)

* **Node.js**: Phiên bản `18.x` hoặc `20.x+`
* **Python**: Phiên bản `3.9+` (khuyến nghị `3.10` hoặc `3.11`)
* **MongoDB**: Phiên bản `6.0+` (Cục bộ hoặc MongoDB Atlas)
* **Trình quản lý gói**: `npm` hoặc `pnpm`

---

## 🚀 Hướng Dẫn Cài Đặt & Khởi Chạy

### 1. Khởi động Backend (FastAPI)

```bash
# Di chuyển vào thư mục backend
cd backend

# Khởi tạo môi trường ảo Python
python -m venv venv

# Kích hoạt môi trường ảo:
# Trên Windows PowerShell:
.\venv\Scripts\Activate.ps1
# Trên macOS / Linux:
source venv/bin/activate

# Cài đặt các thư viện phụ thuộc
pip install -r requirements.txt

# Tạo thư mục lưu trữ tĩnh (cho upload ảnh dự phòng)
mkdir static

# Cấu hình file môi trường (.env) dựa trên file mẫu:
cp .env.example .env

# Chạy server FastAPI (Hỗ trợ reload và kết nối mạng nội bộ LAN)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> Backend sẽ hoạt động tại: **`http://localhost:8000`**  
> Tài liệu Swagger API tương tác: **`http://localhost:8000/docs`**

### 2. Khởi động Frontend (React + Vite)

```bash
# Mở một terminal mới và vào thư mục frontend
cd frontend

# Cài đặt các gói npm
npm install

# Khởi chạy Vite Dev Server
npm run dev
```

> Giao diện Web Client sẽ chạy tại: **`http://localhost:5173`**

---

## 🐳 Triển Khai Với Docker Compose

Hệ thống đã hỗ trợ đóng gói container đồng bộ:

```bash
# Khởi chạy toàn bộ dịch vụ (MongoDB, Backend, Frontend)
docker compose up -d --build

# Xem log các dịch vụ
docker compose logs -f

# Dừng hệ thống
docker compose down
```

---

## 🔑 Tài Khoản Quản Trị Khẩn Cấp (Emergency Fallback)

Khi triển khai mới hoặc khi hệ thống mạng trường gián đoạn, bạn có thể đăng nhập ngay bằng tài khoản nội bộ mặc định đã được khởi tạo:

* **Email**: `admin@dms.vn`
* **Mật khẩu**: `Admin@123456`
* **Vai trò**: `Admin` (Toàn quyền hệ thống)

> *Khuyến cáo: Hãy đổi mật khẩu dự phòng ngay tại trang Cài đặt sau khi đăng nhập lần đầu.*

---

## 📁 Cấu Trúc Dự Án (Project Structure)

```
RP/
├── backend/
│   ├── app/
│   │   ├── core/              # Config, Database connection, JWT Dependencies
│   │   ├── models/            # Pydantic Schemas & MongoDB Models
│   │   ├── routers/           # API Endpoints (auth, devices, borrow, maintenance, upload, zalo...)
│   │   ├── services/          # Business logic, Google Sheets sync, Email sender
│   │   └── main.py            # FastAPI Entry Point (v3.0.0)
│   ├── static/                # Local fallback file storage
│   ├── requirements.txt       # Python dependencies
│   └── .env.example           # Biến môi trường mẫu
│
├── frontend/
│   ├── src/
│   │   ├── assets/            # Logo, icons, static assets
│   │   ├── components/        # Reusable UI widgets, Modals, Wizards
│   │   │   ├── borrow/        # BorrowWizardModal, ManagerCancelModal
│   │   │   ├── return/        # ReturnModal (Optimized)
│   │   │   └── ui/            # ThemeToggle, NotificationDropdown, ProfileModal
│   │   ├── layouts/           # AppLayout (Responsive Sidebar, Topbar, v3.0 Badge)
│   │   ├── lib/               # imageCompressor (HTML5 Canvas Engine)
│   │   ├── pages/             # Dashboard, Devices, Borrow, Return, Maintenance, ZaloGroups...
│   │   ├── services/          # Axios API client, auth.service (Dual-engine Auto-Failover)
│   │   └── store/             # Zustand Stores (authStore, themeStore)
│   ├── index.html             # HTML entry point (v3.0)
│   ├── package.json           # Frontend dependencies (v3.0.0)
│   └── vite.config.ts         # Vite bundler configuration & proxy
│
├── docker-compose.yml         # Container Orchestration
└── README.md                  # Tài liệu hệ thống v3.0
```

---

## 📄 Bản Quyền (License)

Dự án được phân phối dưới giấy phép **MIT License**. Bạn có toàn quyền sử dụng, sửa đổi và đóng gói cho mục đích giáo dục hoặc quản lý nội bộ.

---

<p align="center">
  <b>RP DMS Pro v3.0</b> • Được thiết kế và xây dựng với tinh thần đổi mới sáng tạo, phục vụ tối ưu hóa vận hành thiết bị công nghệ.
</p>
