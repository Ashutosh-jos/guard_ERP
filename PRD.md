# Project Specification: Balaji Security Services - Uniform Inventory & Branch Financial Ledger ERP

## 1. Project Overview
A production-grade, full-stack **Uniform Management & Branch Financial Ledger Web Application** built for **Balaji Security Services Pvt. Ltd.** (Head Office + multiple operating branches such as *Indore – Mahalaxmi Branch*).

The system tracks end-to-end uniform movement from Head Office (HO) to Branches to Security Guards, eliminates stock/cash leakage, automates 24-hour receiving overdue alerts with 1-click WhatsApp reminders, manages 2-month (50%-50%) salary deductions, enforces HO-only FOC (Free of Cost) approvals with proof document attachments, and restricts Branch Pending Cash Balance settlement/zeroing exclusively to Head Office.

---

## 2. Tech Stack & Engineering Standards
- **Frontend:** React 18 (Vite) using **pure JavaScript (`.jsx` and `.js` files only — NO TypeScript)**.
- **Styling:** Tailwind CSS with a **clean, modern, white-themed enterprise UI** (crisp borders, structured data tables, status pills, responsive sidebar navigation, mobile-friendly for Branch Managers).
- **Icons & Exports:** `lucide-react` for icons; FastAPI `openpyxl` endpoint for 1-click Monthly Salary Deduction Excel export (`.xlsx`); printable HTML/CSS views for Dispatch Challans & Guard Receipts.
- **Backend:** Python **FastAPI** with SQLAlchemy ORM (`PyMySQL` driver), Pydantic v2 schemas, JWT Role-Based Authentication (`jose` + `bcrypt`), and **APScheduler** for automated 24-hour overdue receiving alert background cron jobs.
- **Database:** **MySQL 8.0+** with resilient auto-fallback to SQLite (`./uniform_erp.db`) if local MySQL is unreachable during development.
- **Data Integrity:** All stock transfers, guard issuances, and branch cash settlements execute inside atomic SQLAlchemy database transactions (`with db.begin():`) using `DECIMAL(10, 2)` for all monetary figures.
- **File Uploads:** Static file upload service mounted at `/uploads/` handling `.jpg`, `.jpeg`, `.png`, and `.pdf` attachments up to 5MB with UUID storage in `backend/uploads/foc_attachments/`.

---

## 3. User Roles & Access Control (RBAC)
Enforce JWT-based RBAC on both FastAPI dependencies and React protected routes:
1. **`HO_ADMIN` (Head Office Super Admin):**
   - Full access to Master Inventory, Dispatch to Branches, FOC Approval/Rejection with Attachment upload, Overdue Alerts, All Branch Ledgers, Global Audit Logs, and **Exclusive authority to settle/zero-out Branch Pending Cash Balances**.
2. **`BRANCH_MANAGER` (e.g., Indore – Mahalaxmi Branch):**
   - Strictly scoped to their assigned `branch_id` at the API level.
   - Can receive incoming HO dispatches (with discrepancy notes), view own branch stock, issue uniforms to guards, submit FOC requests, and **view-only** access to their own Pending Cash Balance.
   - **Manages Branch Salary Deductions & Excel Exports**: Tracks 50%-50% monthly salary deductions of branch guards, flags absconding guards for FnF settlement, and downloads 1-click branch payroll Excel reports.
   - **API-blocked** from settling/zeroing balances or approving FOC requests (returns `403 Forbidden`).
   - Can edit their branch manager WhatsApp phone number to test reminders.
3. **`ACCOUNTS` (Payroll & Audit Team):**
   - Read-only access to ledgers and settlements; full access to filter, mark deducted, flag absconding guards for FnF recovery, and download Monthly Salary Deduction Excel reports.

---

## 4. MySQL Relational Schema (13 Tables)

1. `branches`
   - `id (PK)`, `name`, `code (UNIQUE)`, `city`, `state VARCHAR(100) DEFAULT 'Madhya Pradesh'`, `branch_address TEXT NULLABLE`, `office_coordinator_name VARCHAR(150) NULLABLE`, `coordinator_phone VARCHAR(20) NULLABLE`, `coordinator_email VARCHAR(150) NULLABLE`, `manager_name`, `phone`, `pending_cash_balance DECIMAL(10,2) DEFAULT 0.00`, `total_settled_amount DECIMAL(10,2) DEFAULT 0.00`, `is_active BOOLEAN DEFAULT TRUE`, `created_at`
2. `users`
   - `id (PK)`, `name`, `email (UNIQUE)`, `password_hash`, `role ENUM('HO_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTS')`, `branch_id (FK -> branches.id, NULLABLE)`, `is_active`, `created_at`
3. `master_inventory` (HO Stock)
   - `id (PK)`, `item_name` (Shirt/Pant/Shoes/Cap/Belt/Lanyard/Whistle), `size` (38/40/42/44/30/32/34/36/7/8/9/10/Free), `unit_price DECIMAL(10,2)`, `quantity_available INT`, `min_stock_threshold INT DEFAULT 10`, `updated_at`
   - *Unique constraint on `(item_name, size)`*
4. `branch_inventory`
   - `id (PK)`, `branch_id (FK -> branches.id)`, `master_item_id (FK -> master_inventory.id)`, `quantity_available INT DEFAULT 0`, `returned_used_quantity INT DEFAULT 0`, `min_stock_threshold INT DEFAULT 5`, `updated_at`
   - *Unique constraint on `(branch_id, master_item_id)`*
5. `dispatches` (HO -> Branch Header)
   - `id (PK)`, `challan_no (UNIQUE)`, `branch_id (FK -> branches.id)`, `total_value DECIMAL(10,2)`, `status ENUM('READY_TO_DISPATCH', 'IN_TRANSIT', 'RECEIVED', 'DISCREPANCY') DEFAULT 'READY_TO_DISPATCH'`, `courier_name VARCHAR(150) NULLABLE`, `courier_tracking_no VARCHAR(100) NULLABLE`, `docket_no VARCHAR(100) NULLABLE`, `dispatch_date DATETIME NULLABLE`, `dispatched_at DATETIME DEFAULT CURRENT_TIMESTAMP`, `dispatched_by (FK -> users.id)`, `received_at (NULLABLE)`, `received_by (FK -> users.id, NULLABLE)`, `discrepancy_note TEXT`, `last_reminder_sent_at (NULLABLE)`, `overdue_reminder_count INT DEFAULT 0`
6. `dispatch_items` (Line Items)
   - `id (PK)`, `dispatch_id (FK -> dispatches.id)`, `master_item_id (FK -> master_inventory.id)`, `qty_sent INT`, `qty_received INT DEFAULT 0`, `unit_price DECIMAL(10,2)`
7. `guard_issues` (Branch -> Guard Header)
   - `id (PK)`, `branch_id (FK -> branches.id)`, `guard_ticket_no (INDEXED)`, `guard_name`, `guard_phone`, `site_name` (Client / Unit Name), `uniform_amount DECIMAL(10,2) DEFAULT 0.00`, `other_charges DECIMAL(10,2) DEFAULT 0.00`, `total_amount DECIMAL(10,2) (total = uniform_amount + other_charges)`, `cash_paid_now DECIMAL(10,2) DEFAULT 0.00`, `installment_count INT DEFAULT 0`, `item_summary VARCHAR(255) NULLABLE`, `remarks TEXT NULLABLE`, `guard_status ENUM('ACTIVE', 'LEFT_LOSS', 'UNIFORM_RETURNED', 'REJOINING', 'UNIFORM_NOT_ISSUED') DEFAULT 'ACTIVE'`, `is_legacy_import BOOLEAN DEFAULT FALSE`, `payment_mode ENUM('FULL_CASH', 'FULL_UPI', 'SALARY_2_MONTH_SPLIT', 'PARTIAL_CASH_AND_SALARY', 'FOC')`, `status ENUM('COMPLETED', 'PENDING_FOC_APPROVAL', 'REJECTED')`, `issued_at`, `issued_by (FK -> users.id)`
8. `guard_issue_items`
   - `id (PK)`, `guard_issue_id (FK -> guard_issues.id)`, `master_item_id (FK -> master_inventory.id)`, `qty INT`, `unit_price DECIMAL(10,2)`
9. `salary_deductions` (Flexible Monthly EMI & Deduction Tracking)
   - `id (PK)`, `guard_issue_id (FK -> guard_issues.id)`, `branch_id (FK -> branches.id)`, `guard_ticket_no (INDEXED)`, `guard_name`, `installment_number TINYINT`, `amount DECIMAL(10,2)`, `actual_deducted_amount DECIMAL(10,2) DEFAULT 0.00`, `deduction_month VARCHAR(7)` (Format: `YYYY-MM`), `status ENUM('PENDING', 'DEDUCTED', 'FNF_RECOVERY') DEFAULT 'PENDING'`, `created_at`
10. `foc_requests`
    - `id (PK)`, `guard_issue_id (FK -> guard_issues.id)`, `branch_id (FK -> branches.id)`, `reason TEXT NOT NULL`, `status ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'PENDING'`, `approval_attachment_url VARCHAR(500) NULLABLE`, `request_attachment_url VARCHAR(500) NULLABLE`, `requested_by (FK -> users.id)`, `requested_at`, `reviewed_by (FK -> users.id, NULLABLE)`, `reviewed_at (NULLABLE)`, `review_note TEXT`
11. `branch_settlements` (HO-Only Cash Zeroing History)
    - `id (PK)`, `branch_id (FK -> branches.id)`, `previous_balance DECIMAL(10,2)`, `amount_settled DECIMAL(10,2)`, `remaining_balance DECIMAL(10,2)`, `payment_ref_no VARCHAR(100)`, `payment_mode VARCHAR(50)`, `remarks TEXT`, `settled_by (FK -> users.id)`, `settled_at`
12. `notifications` (HO 24-Hour Escalation Alerts)
    - `id (PK)`, `dispatch_id (FK -> dispatches.id)`, `branch_id (FK -> branches.id)`, `target_role ENUM('HO_ADMIN')`, `message TEXT`, `alert_cycle INT`, `is_read BOOLEAN DEFAULT FALSE`, `created_at`
13. `audit_logs`
    - `id (PK)`, `action VARCHAR(100)`, `module VARCHAR(50)`, `actor_id (FK -> users.id)`, `actor_role VARCHAR(30)`, `branch_id (NULLABLE)`, `details JSON`, `created_at`
14. `item_price_rules` (Dynamic State & Branch Rate Cards)
    - `id (PK)`, `master_item_id (FK -> master_inventory.id)`, `state VARCHAR(100) NULLABLE`, `branch_id (FK -> branches.id, NULLABLE)`, `custom_price DECIMAL(10,2) NOT NULL`, `updated_at DATETIME`
    - *Enforces 3-level priority pricing: Branch Rate > State Rate > Master Base Rate*

---

## 5. Core Functional Modules & Workflows

### Module 1: HO Master Stock & 2-Step Dispatch Management
- Add/restock uniform items size-wise with unit price and low-stock threshold.
- **2-Step Dispatch Creation Workflow:**
  - **Step 1 — Generate Challan (`POST /api/dispatches/`):**
    - Multi-select items & customize rates per state/branch.
    - Atomically deduct dispatched quantities from `master_inventory` with `with_for_update()` lock.
    - Auto-generates unique **Challan No.** (e.g., `CH-2026-0001`).
    - Does **not** require courier name or docket number at this packing stage.
    - Saves dispatch with status `READY_TO_DISPATCH` (Packing at HO).
  - **Step 2 — Update Courier / Docket & Mark Dispatched (`PATCH /api/dispatches/{id}/mark-dispatched`):**
    - `HO_ADMIN` only action once parcels are packaged and handed over.
    - Captures `courier_name` (with quick suggestions: DTDC, BlueDart, Maruti Courier, Transport/Bus, By Hand), `docket_no`, and actual handover `dispatch_date`.
    - Mandatory docket number enforced for courier/transport (optional only if delivered "By Hand").
    - Transitions dispatch status from `READY_TO_DISPATCH` to `IN_TRANSIT` and logs action in `audit_logs`.
    - Allows editing courier/docket details while shipment remains `IN_TRANSIT` before branch receives it.
  - **Edit Dispatch Challan (`PUT /api/dispatches/{id}` — HO_ADMIN only):**
    - Available on `READY_TO_DISPATCH` and `IN_TRANSIT` challans (blocked on `RECEIVED`, `DISCREPANCY`, and `CANCELLED`).
    - **Atomic HO Stock Reconciliation:**
      1. Restores all previously dispatched line item quantities back into `master_inventory.quantity_available`.
      2. Validates new requested quantities against available master stock.
      3. Atomically deducts new quantities from `master_inventory.quantity_available`.
      4. Replaces line items, recalculates `total_value`, updates branch/transport details and `updated_at`.
      5. Records before/after diff in `audit_logs` (`action="EDIT_DISPATCH"`).
  - **Cancel Dispatch Challan (`POST /api/dispatches/{id}/cancel` — HO_ADMIN only):**
    - Available on `READY_TO_DISPATCH` and `IN_TRANSIT` challans (blocked once received or already cancelled).
    - **Mandatory Reason:** Enforces `cancel_reason` with minimum length >= 5 chars (returns `422` if empty).
    - **Atomic Stock Restoration:** Immediately returns all dispatched item quantities back to `master_inventory.quantity_available`.
    - Updates status to `CANCELLED`, records `cancelled_at`, `cancelled_by`, and marks linked unread notifications as read.
    - Records detailed entry in `audit_logs` (`action="CANCEL_DISPATCH"`).
  - **Printable Stock Transfer Challan:**
    - Letterhead with Balaji Security Services corporate details, line items table, and authorized sign-off lines.
    - Displays Courier, Docket No., and Handover Date once updated; renders blank dotted lines for manual handwriting if printed while `READY_TO_DISPATCH`.
    - If status is `CANCELLED`, renders a prominent red **`VOID / CANCELLED`** watermark banner with `cancel_reason` and `cancelled_at` timestamp.

### Module 2: Branch Receiving & Automated 24-Hour Escalation Engine
- **Branch Receiving Guard:**
  - Branch Manager sees dispatches for their branch.
  - Shipments in `READY_TO_DISPATCH` status are displayed as **"Packing at HO"** and receiving action is strictly blocked at UI and API levels (`400 Bad Request`).
  - Only shipments in `IN_TRANSIT` status can be received by Branch Managers.
  - Clicking **"Receive Stock"** opens a verification modal to confirm received quantities. If `qty_received < qty_sent`, a mandatory `discrepancy_note` is strictly enforced.
  - On confirm: atomically increment `branch_inventory.quantity_available` and update dispatch status to `RECEIVED` (or `DISCREPANCY`).
- **Automated 24-Hour Cron Job (APScheduler in FastAPI):**
  - Runs background checks every hour strictly for `IN_TRANSIT` dispatches (ignoring `READY_TO_DISPATCH` so packed cartons awaiting courier pickup don't trigger false alerts).
  - Overdue clock is calculated strictly from actual `dispatch_date` (fallback `dispatched_at`): `NOW() - dispatch_date >= 24 hours`.
  - Inserts alerts into `notifications`, increments `overdue_reminder_count`, and updates `last_reminder_sent_at`.
  - **Smart WhatsApp Reminder Link Engine (`frontend/src/utils/whatsapp.js`):**
    - Message Header: `*Balaji Group - Overdue Uniform Dispatch Notice*`
    - **Desktop Browsers:** Direct link `https://web.whatsapp.com/send?phone=91{cleanPhone}&text={encodedMessage}` — skips intermediate "Continue to Chat / Download app" pages and opens WhatsApp Web directly.
    - **Mobile Devices:** Uses native `https://wa.me/91{cleanPhone}?text={encodedMessage}`.
    - Live Notification Bell in Topbar + Overdue Dispatches Alert Panel on Dashboard.

### Module 3: Guard Uniform Issue & Flexible Payment Modes
- Branch Manager enters: **Guard Ticket Number**, Guard Name, Phone, **Client / Unit Name**, Remarks, and selects Uniform Items + Sizes from available `branch_inventory`.
- **Duplicate & Recent Issue Fraud Prevention Engine (`GET /api/guard-issues/check/{ticket_no}`):**
  - Instant live lookup on Ticket Number input: checks if guard was issued uniforms in the last 60 days.
  - Warns coordinator with days-ago alert and outstanding salary deduction balance, preventing duplicate issuance or uniform loss.
  - 1-click modal to inspect guard's complete previous issuance history.
- **1-Click Full Uniform Kit Preset:** Pre-selects standard uniform items (Shirt, Pant, Shoes, Cap, Belt, Lanyard, Whistle) in 1 click while validating exact available size-wise SKUs in branch stock.
- Strict backend validation: cannot issue more than available `branch_inventory.quantity_available`.
- **Payment Modes Supported:**
  1. **Full Cash / UPI (`FULL_CASH` / `FULL_UPI`):**
     - Deducts stock immediately from `branch_inventory`.
     - Atomically adds `total_amount` to `branches.pending_cash_balance`.
  2. **2-Month Salary Deduction (`SALARY_2_MONTH_SPLIT`):**
     - Deducts stock immediately from `branch_inventory`.
     - Automatically inserts **2 rows** into `salary_deductions` (50% for installment 1, 50% for installment 2) linked to `guard_ticket_no`.
     - Does **not** add to `branches.pending_cash_balance`.
  3. **Hybrid Payment (`PARTIAL_CASH_AND_SALARY`):**
     - Accepts advance cash paid now (`cash_paid_now`) + flexible installment duration (`installment_count`: 1 to 6 months).
     - Atomically adds `cash_paid_now` to `branches.pending_cash_balance`.
     - Splits remaining balance (`total_amount - cash_paid_now`) evenly across `installment_count` consecutive monthly rows in `salary_deductions` with exact paisa rounding.
  4. **FOC (`FOC` - Free of Cost):**
     - Requires a mandatory `reason`.
     - Creates `guard_issues` (`PENDING_FOC_APPROVAL`) and `foc_requests` (`PENDING`).
     - Stock is deducted **only when `HO_ADMIN` clicks Approve**. If rejected, stock remains untouched.

### Module 4: FOC Approver Attachments & Director Proofs
- `HO_ADMIN` reviews FOC requests via `POST /api/foc/{id}/approve` using `multipart/form-data`.
- Supports uploading approval proof documents (`.jpg`, `.jpeg`, `.png`, `.pdf` up to 5MB).
- Files are saved with UUID filenames in `backend/uploads/foc_attachments/` and stored in `foc_requests.approval_attachment_url`.
- React UI displays a **"View Attachment"** link on approved records to preview/download the uploaded proof.

### Module 5: Branch Cash Ledger, HO-Only Settlement & Passbook Statement
- **HO View:** Table of all branches showing Total Issued Value, Cash Collected, Salary Deductions (50/50), FOC Value, Total Settled, and highlighted **Pending Cash Payable to HO**.
- **Branch Cash Passbook Statement (`GET /api/ledger/branches/{id}/statement`):**
  - Unified chronological ledger statement combining cash receipts (+ credit) from guard uniform issues and cash deposits / settlements (- debit) paid to HO.
  - Line-by-line running cash balance audit trail accessible to both HO Admin and Branch Coordinators.
- **Exclusive HO Settlement Action:** Clicking **"Settle"** allows `HO_ADMIN` to enter Amount Received (partial or full to make it **₹0.00**), Transaction/Receipt Ref No., Payment Mode, and Remarks.
  - Branch Managers are blocked at both UI and API levels (`403 Forbidden`).
  - **Printable Cash Settlement Voucher:** 1-click official voucher with settlement details, bank reference, and authorized signature lines (Deposited By vs Received By HO Accounts).
- **Editable Branch Contact (`PATCH /api/ledger/branches/{branch_id}`):**
  - Allows editing Manager Name and WhatsApp Phone Number directly from the Ledger table to test 1-click reminders on custom numbers.

### Module 6: Branch & Accounts Monthly Payroll Deduction Export
- **Operational Ownership Realignment:** Guard salary deductions and monthly deduction Excel sheets are operated directly at the **Branch level** by Branch Managers (scoped strictly to their own branch) and central Accounts. Head Office (`HO_ADMIN`) focuses on macro inventory, dispatches, FOC approvals, and cash ledger settlements.
- Filter `salary_deductions` by Month (`YYYY-MM`), Branch (for Accounts), or Status (`PENDING` / `DEDUCTED` / `FNF_RECOVERY`).
- **1-Click Excel Export (`.xlsx`):** Columns -> `Guard Ticket No`, `Guard Name`, `Branch`, `Installment (1/2)`, `Deduction Month`, `Amount (INR)`, `Status`.
- Bulk/individual status updates to mark records as `DEDUCTED` or flag absconding guards for `FNF_RECOVERY`.

### Module 7: Used / Returned Uniforms & Global Audit Trail
- Branch Manager UI to record used uniform returns into `branch_inventory.returned_used_quantity` (kept separate from fresh stock).
- Global searchable **Audit Trail** page for `HO_ADMIN` tracking every dispatch, receive, FOC approval, branch contact update, and cash settlement.

### Module 8: Branches & Coordinators Bulk Upload (Excel)
- Official 13-column downloadable Excel template (`Balaji_Branches_Bulk_Upload_Template.xlsx`).
- Atomic row-by-row upserts preserving branch pending cash balance.
- Automatic creation and syncing of Office Coordinator user accounts (`BRANCH_MANAGER` role, default password `Balaji@123`).

### Module 9: Multi-Select Dispatch & Dynamic State/Branch Rate Cards
- Wide multi-select checklist table for creating dispatches and issuing uniforms to guards with category filters and search.
- **3-Level Priority Pricing Resolver:**
  1. Branch-specific rate card (`branch_id`)
  2. State-specific rate card (`state`, e.g. Madhya Pradesh, Maharashtra)
  3. Master base price fallback
- Sticky bottom summary bar calculating selected items, total quantity units, and live total value (₹).
- Dedicated **Rate Cards & Pricing** management dashboard (`PricingRules.jsx`) for HO Admin.

### Module 10: Uniform Issue & Recovery Status Matrix (Official Company Format)
- Designed to replicate and replace the company's official `Uniform Issue and recovery status format.xlsx` spreadsheet.
- **1-Click Full Uniform Kit Preset:** Pre-populates all standard uniform items (Shirt, Pant, Shoes, Cap, Belt, Lanyard, Whistle) in 1 click while verifying exact size-wise branch stock.
- **Hybrid Advance Cash + Flexible Salary EMI:**
  - `PARTIAL_CASH_AND_SALARY` payment mode allows taking advance cash (`cash_paid_now`) credited directly to `branches.pending_cash_balance`.
  - Remaining balance is divided into 1 to 6 monthly salary deductions with exact paisa rounding.
- **Live Recovery Matrix API (`GET /api/recovery/matrix`):**
  - Columns: `Date`, `S.No`, `Ticket No`, `Name-Employee`, `Client / Unit Name`, `Item Name`, `Rate`, `Installments`, `Cash`, dynamic monthly deduction columns (e.g. `Apr-26`, `May-26`, `Jun-26`, `Jul-26`, `Aug-26`), `Total Recovered`, `Balance`, and `Remarks`.
  - Calculates `Total Recovered = Cash + SUM(monthly actual deducted amounts)` and `Balance = Rate - Total Recovered`.
- **Inline Monthly Recovery Editor (`PATCH /api/recovery/{issue_id}/update`):**
  - Allows Accounts and Branch Managers to update actual monthly salary deduction amounts per cell and persist guard remarks.
- **Official OpenPyXL Excel Export (`GET /api/recovery/export-excel`):**
  - Generates downloadable `.xlsx` matching exact company layout, styling, and live Excel calculation formulas (`=SUM(Cash:LastMonth)` and `=Rate - Total`).
- **Legacy Recovery Excel Bulk Importer (`POST /api/recovery/bulk-import`):**
  - Tolerates blank separator columns, flexible date/month formats, and imports historical guard recovery records (`is_legacy_import = TRUE`) safely without altering current branch cash or deducting current physical warehouse stock.
- **Frontend Recovery Matrix Page (`RecoveryTracker.jsx`):**
  - Live filtering by Branch, From/To Month, Ticket/Guard Search, and Balance Status (`ALL`, `PENDING`, `CLEARED`).
  - Metric summary ribbon: Total Issued Value, Advance Cash Collected, Total Recovered, and Total Outstanding Recovery.

---

## 6. Monorepo Structure

```text
guardbyatulsir/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, APScheduler, static /uploads mount
│   │   ├── database.py          # SQLAlchemy engine, SessionLocal, auto-fallback to SQLite
│   │   ├── models.py            # All 14 relational tables & dynamic pricing resolver
│   │   ├── schemas.py           # Pydantic v2 request/response schemas
│   │   ├── auth.py              # JWT tokens, bcrypt hash/verify, RBAC dependencies
│   │   ├── audit_helper.py      # Structured audit logging helper
│   │   ├── scheduler.py         # APScheduler 24h overdue dispatch cron & notifications
│   │   ├── seed.py              # Demo seed script (HO Admin, Indore Branch, Stock, Overdue Challan)
│   │   └── routers/
│   │       ├── auth_router.py
│   │       ├── inventory_router.py
│   │       ├── dispatch_router.py
│   │       ├── guard_issue_router.py
│   │       ├── foc_router.py
│   │       ├── ledger_router.py
│   │       ├── payroll_router.py
│   │       ├── audit_router.py
│   │       ├── branch_router.py     # Bulk upload, Excel template, coordinator auto-sync
│   │       ├── pricing_router.py    # State & branch rate cards, effective price resolver
│   │       └── recovery_router.py   # Recovery matrix, openpyxl company export & legacy import
│   │   └── migration_helper.py  # Zero-loss schema migration & table creator
│   ├── uploads/
│   │   └── foc_attachments/     # UUID-stored approval attachments (jpg/png/pdf)
│   ├── requirements.txt
│   └── .env                     # DATABASE_URL=mysql+pymysql://root:@localhost:3306/uniform_erp
├── Balaji_Branches_Bulk_Upload_Template.xlsx # 13-column official Excel template
└── frontend/
    ├── src/
    │   ├── api/axios.js         # Axios instance with JWT interceptor & auto-401 logout
    │   ├── context/AuthContext.jsx
    │   ├── utils/
    │   │   ├── whatsapp.js      # Smart WhatsApp Web (desktop) vs wa.me (mobile) link engine
    │   │   └── date.js          # Standardized DD/MM/YY date & time formatter across all modules
    │   ├── components/
    │   │   ├── layout/          # Sidebar.jsx, Topbar.jsx (with Live 24h Alert Bell)
    │   │   └── common/          # StatusBadge.jsx, PrintableChallan.jsx, PrintableReceipt.jsx
    │   ├── pages/
    │   │   ├── Login.jsx        # JWT Login with 1-click demo role fill
    │   │   ├── Dashboard.jsx    # Role KPIs + 24h Overdue Dispatches Alert Panel
    │   │   ├── MasterInventory.jsx
    │   │   ├── Dispatches.jsx    # Upgraded wide multi-select modal with live totals
    │   │   ├── GuardIssue.jsx    # Upgraded multi-item checklist with salary split preview
    │   │   ├── FocApprovals.jsx
    │   │   ├── BranchLedger.jsx # Branch balances + HO Settle modal + Phone edit modal
    │   │   ├── Branches.jsx     # Bulk upload modal, summary card, branch directory
    │   │   ├── PricingRules.jsx # State & Branch Rate Card manager
    │   │   ├── RecoveryTracker.jsx # Uniform Issue & Recovery Status Matrix (Official Company Format)
    │   │   ├── PayrollExport.jsx
    │   │   └── AuditLogs.jsx
    │   ├── App.jsx
    │   ├── index.css
    │   └── main.jsx
    ├── index.html
    ├── tailwind.config.js
    ├── vite.config.js           # server: { host: true, port: 5173 }
    └── package.json
```

---

## 7. Implementation & Verification Status

| Component | Status | Details |
|---|---|---|
| **Phase 1: Backend & Models** |  **Completed** | 14 models, JWT RBAC, PyMySQL + SQLite auto-fallback, seed script |
| **Phase 2: Scheduler & Payroll** |  **Completed** | APScheduler 24h overdue cron, OpenPyXL 1-click Excel export, Audit trail |
| **Phase 3: React Frontend UI** |  **Completed** | Pure JavaScript React 18, Vite, Tailwind CSS white-theme, 12 modules |
| **FOC Approver Attachments** |  **Completed** | Multipart upload (.jpg/.png/.pdf, max 5MB), UUID storage, "View Attachment" button |
| **WhatsApp Direct Link Engine** |  **Completed** | `web.whatsapp.com` on desktop, `wa.me` on mobile, Balaji Group notice header |
| **Editable Branch WhatsApp Phone**|  **Completed** | `PATCH /api/ledger/branches/{id}` & modal in BranchLedger UI |
| **Bulk Upload Branches & Coordinators** |  **Completed** | 13-column Excel (.xlsx) bulk upload with atomic upserts & coordinator auto-sync |
| **Standardized Date Format** |  **Completed** | All dates throughout entire UI formatted strictly as `DD/MM/YY` (and `DD/MM/YY, hh:mm A`) |
| **Multi-Select Dispatch & Live Totals** |  **Completed** | Checklist table with category filters, qty validation, unit price edit, live grand total bar |
| **Dynamic State & Branch Rate Cards** |  **Completed** | 3-level priority pricing (`Branch -> State -> Base`), Rate Card manager page (`PricingRules.jsx`) |
| **Uniform Issue & Recovery Status Matrix** |  **Completed** | Exact match to official Excel sheet (`Uniform Issue and recovery status format.xlsx`), dynamic months, live formula recalculation, inline cell editor |
| **Hybrid Cash + Flexible EMI & Full Kit** |  **Completed** | Advance cash + 1 to 6 months split, 1-click "Select Full Uniform Kit" button in GuardIssue |
| **Recovery Excel Export & Legacy Importer** |  **Completed** | OpenPyXL export with `=SUM()` and `=Rate-Total` formulas, blank-column-tolerant bulk import |
| **Courier Tracking in Dispatches** |  **Completed** | Courier Company Name & Tracking/Docket No inputs, table badge, and printed challan integration |
| **Guard Duplicate Issue Alert & History** |  **Completed** | Live 60-day recent issue check by Ticket No, pending recovery warning, past issue drawer |
| **Branch Cash Passbook & Settlement Voucher** |  **Completed** | Unified chronological passbook ledger (credit cash-in, debit settlements) and printable voucher |
| **Real 26-27 Company Dataset Import** |  **Completed** | 12 real branches, 135 normalized size variants, 11,590 units July stock, 1,794 guard records, 918 salary deductions |
| **1-Click Split Unassigned Stock into Sizes** |  **Completed** | `POST /api/inventory/branch/split-size` & atomic size allocation modal with live balance validation |
| **Uniform vs Other Charges Support** |  **Completed** | `uniform_amount` + `other_charges` = `total_amount` in GuardIssue and database models |
| **Stock & Executive Reports Page** |  **Completed** | Monthly Opening/Closing Stock Report + HO Executive Summary with 1-click Excel exports (`ExecutiveReports.jsx`) |
| **Live Servers Status** |  **Running** | FastAPI (`http://127.0.0.1:8000`), React (`http://localhost:5173`) |

---

## 8. Demo Credentials & Quick Test Reference

- **Frontend App:** [http://localhost:5173](http://localhost:5173)
- **FastAPI Swagger Docs:** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

| User Role | Email | Password | Allowed Permissions |
|---|---|---|---|
| **HO Super Admin** | `admin@securityerp.com` | `adminpassword123` / `Admin@123` | Full Access, Settle Cash, Approve FOC with proof, Split Sizes, Executive Reports |
| **Branch Manager (Indore)** | `indore@balajigrup.com` | `Balaji@123` | Indore Branch Scoped: Issue uniform, split stock, view local ledger |
| **Branch Manager (Pithampur)** | `pithampur@balajigrup.com` | `Balaji@123` | Pithampur Branch Scoped |
| **Branch Manager (Ahmedabad)** | `ahmedabad@balajigrup.com` | `Balaji@123` | Ahmedabad Branch Scoped |
| **Branch Manager (Bhopal)** | `bhopal@balajigrup.com` | `Balaji@123` | Bhopal Branch Scoped |
| **Branch Manager (Gwalior)** | `gwalior@balajigrup.com` | `Balaji@123` | Gwalior Branch Scoped |
| **Branch Manager (Raipur)** | `raipur@balajigrup.com` | `Balaji@123` | Raipur Branch Scoped |
| **Branch Manager (Jaipur)** | `jaipur@balajigrup.com` | `Balaji@123` | Jaipur Branch Scoped |
| **Branch Manager (Delhi NCR)** | `delhincr@balajigrup.com` | `Balaji@123` | Delhi NCR Branch Scoped |
| **Branch Manager (Lucknow)** | `lucknow@balajigrup.com` | `Balaji@123` | Lucknow Branch Scoped |
| **Branch Manager (Pune)** | `pune@balajigrup.com` | `Balaji@123` | Pune Branch Scoped |
| **Accounts & Payroll Lead** | `accounts@securityerp.com` | `accountspassword123` | View ledgers, export salary deductions & executive reports |


---

## 11. Master 26-Sheet Excel Report Generator (Live DB-Driven)

The ERP includes a **1-Click Master 26-Sheet Excel Report Generator** (`backend/modules/reports/master_report_excel.py`) accessible to `HO_ADMIN` and `ACCOUNTS` via `GET /api/reports/master-review-excel`.

### Key Capabilities & Exact Company Format
- **100% Live Database Queries (Zero Static Bypass):** Queries live `branches`, `master_inventory`, `branch_inventory`, `dispatches`, `guard_issues`, and `salary_deductions` tables with `Cache-Control: no-store, no-cache, must-revalidate` headers.
- **Dual Filter Modes:**
  - `single`: Exports only the selected month (`YYYY-MM`).
  - `cumulative`: Exports chronologically from April (`Apr-26`) up to the selected month.
- **Exact 26-Sheet Tab Order:**
  1. `Month Summary` (Full FY Apr–Mar table with Sky Blue `#00B0F0` installment header numbers, Bright Yellow `#FFFF00` / Bold Red `#FF0000` Row 2 & Row 15 Grand Total, and live cross-sheet formulas to `SUMMARY`).
  2. `SUMMARY` (Monthly blocks with branches ordered `AHMEDABAD`, `ANKLESHWER`, `BHOPAL`, `GWALIOR`, `Delhi NCR`, `INDORE`, `JABALPUR`, `JAIPUR`, `LUCKNOW`, `PITHAMPUR`, `PUNE`, `RAIPUR`, real branch incharges, Bright Yellow/Bold Red headers & totals, and live cross-sheet formulas to `<Branch> Working`).
  3. **12 Branch Pairs** (`Pithampur`, `Ahmedabad`, `Indore`, `Ankleshwar`, `Bhopal`, `Gwalior`, `Jabalpur`, `Raipur`, `Jaipur`, `Delhi NCR`, `Lucknow`, `Pune`):
     - `<Branch> Working`: Clean white headers, thin black borders, short mode labels (`SD`, `Cash`, `Cash/SD`, `UPI`, `FOC`, `LEFT`), Bright Yellow `S4` (`Not Received`) highlight, and hidden helper columns `T:V`.
     - `<Branch>` Stock Sheet: Yellow Row 2 banner, 90-degree rotated Row 3 headers (`#D9D9D9` & `#4F81BD`), **live `CLOSING` formula `=+OPENING+RECEIVED-DISTRIBUTE`**, live `Amount` & `Distribute Amount` formulas, and Bright Yellow `TOTAL` row.
- **Clean Data & Rate Alignment (`backend/repair_and_import_data.py`):**
  - Eliminated double-counting of `Total` as 4th installment and fixed column shifts (`Indore Working `, `Ahmedabad WOrking`).
  - Updated `master_inventory.unit_price` and `branches.manager_name` to match real company records.

---

## 12. Authentication, User Registration, HO Approval & Strict Single-Branch Access Control

### 12.1 Database Schema (`users` & `password_reset_requests`)
- **`users` Extensions:** `employee_id` (unique), `phone`, `designation`, `requested_branch_id` (FK), `approval_status` (`PENDING` | `APPROVED` | `REJECTED`), `rejection_reason`, `approved_by` (FK), `approved_at`, `must_change_password` (boolean).
- **`password_reset_requests` Table:** Tracks `PENDING`, `COMPLETED`, and `REJECTED` forgot-password requests with `resolved_by` and `resolved_at`.
- Safe startup migration in `backend/utils/migration_helper.py` ensures existing databases upgrade automatically without data loss.

### 12.2 Auth & User Management Endpoints
- `GET /api/auth/public-branches`: Public endpoint returning active branches for the registration dropdown.
- `POST /api/auth/register`: Public registration creating a `PENDING` user (`is_active=False`, `branch_id=None`) awaiting Head Office approval.
- `POST /api/auth/login`: Supports **Email or Employee ID** (case-insensitive). Enforces `403 Forbidden` for `PENDING`, `REJECTED` (with reason), or deactivated accounts. Embeds `user_id`, `role`, `branch_id`, `branch_name`, `employee_id`, `full_name`, and `must_change_password` in the JWT and response.
- `POST /api/auth/forgot-password`: Public endpoint verifying Email/Employee ID + 10-digit registered phone number and creating a `PENDING` reset request for HO Admin.
- `POST /api/auth/change-password`: Authenticated endpoint allowing any user to change their password (`must_change_password = False`, logged to `audit_logs`).
- **HO Admin User Management (`backend/modules/users/users_controller.py`):**
  - `GET /api/users`: Filterable by `approval_status` (`PENDING` | `APPROVED` | `REJECTED` | `ALL`), returning users, pending reset requests, and badge counts.
  - `POST /api/users/{user_id}/approve`: Assigns role (`HO_ADMIN` | `ACCOUNTS` | `BRANCH_MANAGER`) and mandatory `branch_id` for Branch Managers.
  - `POST /api/users/{user_id}/reject`: Rejects registration with mandatory `rejection_reason`.
  - `PATCH /api/users/{user_id}`: Updates role, assigned branch, contact details, or active status (prevents HO Admin from self-deactivating).
  - `POST /api/users/{user_id}/admin-reset-password`: Generates a temporary password (`Balaji@XXXX`), sets `must_change_password = True`, resolves pending reset requests, and returns the temp password for 1-click Copy or WhatsApp sharing.

### 12.3 Strict Single-Branch Isolation & Frontend UI
- **Backend Isolation:** All operational routers (`dispatches`, `inventory`, `guard_issues`, `foc`, `recovery`, `ledger`, `payroll`, `reports`, `pricing/effective`) strictly lock `BRANCH_MANAGER` users to `current_user.branch_id` and return `403 Forbidden` on cross-branch or HO-only requests (`/api/reports/master-review-excel`, `/api/users`).
- **Frontend UI (`frontend/src/`):**
  - `PasswordInput.jsx` (`Eye`/`EyeOff` toggle on all password fields) and `ChangePasswordModal.jsx` (auto-forced when `must_change_password === true`).
  - Upgraded `Login.jsx` with Sign In (Email/Employee ID + Forgot Password modal), Register Here tab, and collapsible Quick Demo Access.
  - `UserManagement.jsx` (`/users`, `HO_ADMIN` only) with live red Sidebar badge count and 3 tabs: **Pending Approvals**, **Active & All Users**, and **Password Reset Requests**.
  - `Topbar.jsx` profile dropdown displaying Employee ID, Role, Assigned Branch, Change Password, and Log Out.
