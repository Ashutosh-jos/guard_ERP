import io
import os
from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

from database.database import get_db
from database.models import Branch, User, UserRole
from schemas import BranchResponse, BranchUpdate
from utils.jwt_helper import get_current_user, require_ho_admin, get_password_hash
from utils.audit_helper import record_audit

branchRouter = APIRouter(prefix="/api/branches", tags=["Branches & Office Coordinators"])

HEADERS = [
    "branch_code",
    "branch_name",
    "city",
    "state",
    "branch_address",
    "office_coordinator_name",
    "coordinator_phone",
    "coordinator_email",
    "login_password",
    "branch_manager_name",
    "manager_phone",
    "opening_pending_balance",
    "status",
]


@branchRouter.get("/bulk-template")
def download_bulk_template(current_user: User = Depends(require_ho_admin)):
    """
    HO_ADMIN ONLY: Generates or downloads the exact Excel template for bulk branch & coordinator upload.
    """
    # If pre-authored template file exists in root or backend, we can stream it
    template_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "Balaji_Branches_Bulk_Upload_Template.xlsx"
    )
    if os.path.exists(template_path):
        with open(template_path, "rb") as f:
            content = f.read()
        return StreamingResponse(
            io.BytesIO(content),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=Balaji_Branches_Bulk_Upload_Template.xlsx"}
        )

    # Otherwise generate fresh workbook
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Branches_Coordinators"
    ws.append(HEADERS)

    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    center_align = Alignment(horizontal="center", vertical="center")

    for col_idx in range(1, len(HEADERS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = center_align

    # Sample rows
    sample_rows = [
        [
            "IND-MHX",
            "Indore – Mahalaxmi Branch",
            "Indore",
            "Madhya Pradesh",
            "Mahalaxmi Nagar, Ring Road, Indore",
            "Rahul Verma",
            "9826011111",
            "mahalaxmi.indore@balajigrup.com",
            "Balaji@123",
            "Suresh Sharma",
            "9826022222",
            0.00,
            "ACTIVE",
        ],
        [
            "IND-VJN",
            "Indore – Vijay Nagar Branch",
            "Indore",
            "Madhya Pradesh",
            "Scheme 54, Vijay Nagar, Indore",
            "Priya Jain",
            "9826033333",
            "vijaynagar.indore@balajigrup.com",
            "Balaji@123",
            "Amit Tiwari",
            "9826044444",
            0.00,
            "ACTIVE",
        ],
    ]
    for row in sample_rows:
        ws.append(row)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=Balaji_Branches_Bulk_Upload_Template.xlsx"}
    )


@branchRouter.post("/bulk-upload")
async def bulk_upload_branches(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN ONLY: 1-Click Excel Bulk Upload for Branches & Office Coordinators.
    - Parses .xlsx file with openpyxl.
    - Atomic Upsert per row based on branch_code.
    - Preserves existing pending_cash_balance if branch already exists.
    - Auto-syncs/creates Office Coordinator login accounts in users table.
    - Returns structured summary { created_branches, updated_branches, created_users, updated_users, errors }.
    """
    if not file.filename.endswith((".xlsx", ".xls")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format. Please upload an Excel (.xlsx) file."
        )

    try:
        contents = await file.read()
        wb = openpyxl.load_workbook(io.BytesIO(contents), data_only=True)
        ws = wb.active
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unable to read Excel workbook: {str(e)}"
        )

    rows = list(ws.iter_rows(values_only=True))
    if not rows or len(rows) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Excel file is empty or missing data rows."
        )

    # Normalize header mapping
    raw_headers = [str(cell or "").strip().lower() for cell in rows[0]]
    header_index = {name: idx for idx, name in enumerate(raw_headers) if name}

    required_keys = ["branch_code", "branch_name", "city"]
    for req in required_keys:
        if req not in header_index:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Missing mandatory column '{req}' in Excel headers. Please use the official template."
            )

    created_branches = 0
    updated_branches = 0
    created_users = 0
    updated_users = 0
    errors = []

    def get_val(row, col_name, default=None):
        idx = header_index.get(col_name)
        if idx is not None and idx < len(row):
            val = row[idx]
            if val is not None:
                val_str = str(val).strip()
                return val_str if val_str != "" else default
        return default

    for row_idx, row in enumerate(rows[1:], start=2):
        branch_code_raw = get_val(row, "branch_code")
        branch_name_raw = get_val(row, "branch_name")
        city_raw = get_val(row, "city")

        # Skip completely empty rows
        if not branch_code_raw and not branch_name_raw and not city_raw:
            continue

        if not branch_code_raw:
            errors.append({"row": row_idx, "branch_code": "EMPTY", "error": "Missing branch_code."})
            continue
        if not branch_name_raw:
            errors.append({"row": row_idx, "branch_code": branch_code_raw, "error": "Missing branch_name."})
            continue
        if not city_raw:
            errors.append({"row": row_idx, "branch_code": branch_code_raw, "error": "Missing city."})
            continue

        branch_code = branch_code_raw.strip().upper()
        branch_name = branch_name_raw.strip()
        city = city_raw.strip()
        state = get_val(row, "state", "Madhya Pradesh")
        branch_address = get_val(row, "branch_address")
        coord_name = get_val(row, "office_coordinator_name")
        coord_phone = get_val(row, "coordinator_phone")
        coord_email = get_val(row, "coordinator_email")
        login_password = get_val(row, "login_password", "Balaji@123")
        manager_name = get_val(row, "branch_manager_name")
        manager_phone = get_val(row, "manager_phone")
        status_val = get_val(row, "status", "ACTIVE").upper()
        is_active = status_val == "ACTIVE"

        opening_balance_val = get_val(row, "opening_pending_balance", "0.00")
        try:
            opening_balance = Decimal(str(opening_balance_val))
        except Exception:
            opening_balance = Decimal("0.00")

        try:
            with db.begin_nested():
                # 1. Match or Create Branch
                branch = db.query(Branch).filter(Branch.code == branch_code).with_for_update().first()
                if branch:
                    branch.name = branch_name
                    branch.city = city
                    branch.state = state
                    branch.branch_address = branch_address
                    branch.office_coordinator_name = coord_name
                    branch.coordinator_phone = coord_phone
                    branch.coordinator_email = coord_email
                    branch.manager_name = manager_name
                    branch.phone = manager_phone
                    branch.is_active = is_active
                    # DO NOT overwrite existing pending_cash_balance
                    updated_branches += 1
                else:
                    branch = Branch(
                        code=branch_code,
                        name=branch_name,
                        city=city,
                        state=state,
                        branch_address=branch_address,
                        office_coordinator_name=coord_name,
                        coordinator_phone=coord_phone,
                        coordinator_email=coord_email,
                        manager_name=manager_name,
                        phone=manager_phone,
                        pending_cash_balance=opening_balance,
                        total_settled_amount=Decimal("0.00"),
                        is_active=is_active,
                    )
                    db.add(branch)
                    db.flush()
                    created_branches += 1

                # 2. Auto-Sync Office Coordinator Login (users table)
                if coord_email:
                    clean_email = coord_email.strip().lower()
                    existing_user = db.query(User).filter(User.email == clean_email).with_for_update().first()
                    if existing_user:
                        if coord_name:
                            existing_user.name = coord_name
                        existing_user.branch_id = branch.id
                        existing_user.is_active = is_active
                        if login_password and str(login_password).strip():
                            existing_user.password_hash = get_password_hash(str(login_password).strip())
                        updated_users += 1
                    else:
                        pwd_to_use = str(login_password).strip() if login_password else "Balaji@123"
                        new_user = User(
                            name=coord_name or f"{branch_name} Coordinator",
                            email=clean_email,
                            password_hash=get_password_hash(pwd_to_use),
                            role=UserRole.BRANCH_MANAGER,
                            branch_id=branch.id,
                            is_active=is_active,
                        )
                        db.add(new_user)
                        created_users += 1

        except Exception as row_err:
            errors.append({
                "row": row_idx,
                "branch_code": branch_code,
                "error": str(row_err)
            })

    # Record Audit Log
    record_audit(
        db,
        action="BULK_UPLOAD_BRANCHES",
        module="BRANCH",
        actor=current_user,
        details={
            "created_branches": created_branches,
            "updated_branches": updated_branches,
            "created_users": created_users,
            "updated_users": updated_users,
            "error_count": len(errors),
        }
    )
    db.commit()

    return {
        "created_branches": created_branches,
        "updated_branches": updated_branches,
        "created_users": created_users,
        "updated_users": updated_users,
        "errors": errors,
    }


@branchRouter.get("/", response_model=List[BranchResponse])
def list_branches(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all branches with coordinator and manager contact details."""
    query = db.query(Branch).filter(or_(Branch.is_active == True, Branch.is_active.is_(None)))
    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(Branch.id == current_user.branch_id)
    return query.order_by(Branch.state.asc(), Branch.name.asc()).all()


@branchRouter.patch("/{branch_id}", response_model=BranchResponse)
def update_branch(
    branch_id: int,
    payload: BranchUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """HO_ADMIN ONLY: Update branch details."""
    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    try:
        if payload.phone is not None:
            branch.phone = payload.phone.strip()
        if payload.manager_name is not None:
            branch.manager_name = payload.manager_name.strip()
        record_audit(
            db,
            action="UPDATE_BRANCH",
            module="BRANCH",
            actor=current_user,
            branch_id=branch.id,
            details={"phone": branch.phone, "manager_name": branch.manager_name}
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(branch)
    return branch


# Backward-compatibility alias
router = branchRouter
