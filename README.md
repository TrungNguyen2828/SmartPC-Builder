# SmartPC Builder — Intelligent E-Commerce & Custom PC Configuration Platform

- **Course:** COMP1682 – Final Year Project
- **Institution:** University of Greenwich (Alliance with FPT Education)
- **Author:** Tran Trung Nguyen (Student ID: `001556670`)
- **Supervisor:** Ms. Nguyen Kim Khanh
- **Repository:** https://github.com/TrungNguyen2828/SmartPC-Builder

---

## 1. Project Overview

**SmartPC Builder** is a full-stack web-based e-commerce platform engineered specifically for personal computer (PC) hardware retailing and real-time custom rig configuration. Developed across four Agile Scrum Sprints, the system bridges buyer-side hardware compatibility validation with merchant-side inventory, deposit, warranty, and multi-role governance:

- **5-Slot Custom PC Builder & Compatibility Engine:** Validates CPU–Mainboard socket alignment (`LGA1700`, `LGA1851`, `AM4`, `AM5`), motherboard `DDR4`/`DDR5` memory exclusivity, and cumulative Thermal Design Power (TDP) wattage (`+50W` system buffer) with an automated `+25%` Recommended PSU safety headroom alert.
- **User-Scoped Shopping Cart & Tiered 30% QR Deposit Gatekeeper:** Isolates `localStorage` carts per user ID (`smartpc_cart_<userId>`), applies `10%` tax, permits Cash on Delivery (COD) for orders below `$1,000`, and locks COD while enforcing a mandatory `30%` upfront Vietcombank QR deposit (or `100%` transfer) with traceable `SPC-XXXXXX` references on orders of `$1,000` or above.
- **Atomic Inventory Sync, Pending-Only Cancellation & 36-Month Warranty:** Verifies and deducts warehouse stock upon checkout (supporting Pre-order lead-time bypass), restricts customer self-cancellation strictly to the `Pending` stage (automatically restoring stock and logging `REF-` refunds), settles remaining balances (`DELIV-`) upon delivery, and activates a `36M Warranty` badge.
- **Synchronized Multi-Channel In-App Support:** Persists floating Support Chat messages, Product Specialist consultations, and `#OrderID` inquiries directly in MongoDB without external SMTP latency.
- **Three-Tier Role-Based Access Control (RBAC):** Pairs client-side DOM masking with server-side `HTTP 403 Forbidden` guards across Administrator, Store Staff (masking storewide Total Revenue, Inventory CRUD, User Management, and Delete actions), and Customer accounts, alongside non-destructive Order Archiving and XSS HTML entity escaping.

---

## 2. Repository Structure

~~~text
SmartPC-Builder/
├── backend/
│   ├── models/            # Mongoose schemas (user.js, product.js, order.js, support.js)
│   ├── routes/            # Express REST routers (/api/users, /products, /orders, /support)
│   ├── server.js          # Express API entry point (Port 5001, CORS, 10MB JSON limit)
│   └── package.json       # Node.js dependencies
├── frontend/
│   ├── css/               # 13 module-scoped CSS3 stylesheets
│   ├── js/                # Native ES6+ controllers, compatibility engine & RBAC guards
│   └── *.html             # 9 semantic HTML5 views (home, category, pc-builder, cart, admin...)
└── database/              # Exported MongoDB sample collections (.json) for immediate testing
    ├── users.json
    ├── products.json
    ├── orders.json
    └── support_tickets.json
~~~

---

## 3. Database Setup (MongoDB Compass)

Sample BSON/JSON collections are provided in the `/database` folder so examiners can test all hardware compatibility, `30%` QR deposit, inventory sync, and RBAC features immediately:

1. Open **MongoDB Compass** and connect to `mongodb://127.0.0.1:27017`.
2. Click **Create Database**:
   - **Database Name:** `SmartPC_Builder`
   - **Collection Name:** `products`
3. Inside `SmartPC_Builder`, create the remaining three collections so you have all **4 collections**:
   - `users`
   - `products`
   - `orders`
   - `support_tickets`
4. Open each collection, click **ADD DATA -> Import JSON or CSV file**, and select the matching `.json` file from the `/database` directory (`users.json`, `products.json`, `orders.json`, and `support_tickets.json`).

---

## 4. Backend & Frontend Execution

1. Open a terminal inside the `backend` folder and install dependencies:
~~~bash
cd backend
npm install
~~~

2. *(Optional)* Create a `.env` file inside `backend/` if not already present:
~~~env
PORT=5001
MONGO_URI=mongodb://127.0.0.1:27017/SmartPC_Builder
~~~

3. Start the Node.js / Express REST API server:
~~~bash
node server.js
~~~
*(Verify that the terminal logs connection to `mongodb://127.0.0.1:27017/SmartPC_Builder` on `http://localhost:5001`).*

4. Launch the storefront by opening `frontend/home.html` in **Microsoft Edge** or **Google Chrome** (directly or via VS Code **Live Server**).

---

## 5. Role-Based Test Accounts

| Role | Email Address | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@gmail.com` | `123456` | Full 4-KPI Dashboard (incl. Total Revenue), Product Inventory CRUD, Orders, Support, User Roles, and conditional Delete (`admin.html`). |
| **Store Staff** | `staff@gmail.com` | `123456` | Operational 3-KPI Dashboard (Total Revenue masked), Order Status/Packing Slip/Archive, and Support Replies (`HTTP 403` on Admin routes). |
| **Customer** | `customer@gmail.com` | `123456` | Storefront browsing, 5-Slot Custom PC Builder, User-Scoped Cart, COD / `30%` QR Checkout, Pending Cancel, and `36M` Warranty tracking. |
