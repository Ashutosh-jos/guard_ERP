import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from database.database import engine, Base
from utils.migration_helper import migrate_database_schema
from utils.scheduler import start_scheduler, scheduler, notification_router

# Import all domain modular routers
from modules.auth.auth_controller import authRouter
from modules.inventory.inventory_controller import inventoryRouter
from modules.dispatches.dispatch_controller import dispatchRouter
from modules.guard_issues.guard_issue_controller import guardIssueRouter
from modules.foc.foc_controller import focRouter
from modules.ledger.ledger_controller import ledgerRouter
from modules.payroll.payroll_controller import payrollRouter
from modules.branches.branch_controller import branchRouter
from modules.pricing.pricing_controller import pricingRouter
from modules.recovery.recovery_controller import recoveryRouter
from modules.reports.reports_controller import reportsRouter
from modules.audit.audit_controller import auditRouter
from modules.users.users_controller import usersRouter


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure database tables and column migrations are applied safely
    try:
        migrate_database_schema()
    except Exception as e:
        print(f"[Startup Warning] Schema migration notice: {e}")

    # Ensure uploads directory structure exists
    base_dir = os.path.dirname(os.path.abspath(__file__))
    foc_uploads_dir = os.path.join(base_dir, "uploads", "foc_attachments")
    os.makedirs(foc_uploads_dir, exist_ok=True)

    # Start APScheduler for 24h overdue dispatch alerts
    try:
        start_scheduler()
    except Exception as e:
        print(f"[Scheduler Warning] Could not start APScheduler: {e}")

    yield

    # Shutdown background jobs cleanly
    try:
        if scheduler.running:
            scheduler.shutdown(wait=False)
    except Exception:
        pass


app = FastAPI(
    title="Balaji Uniform ERP API",
    description="Enterprise Security Uniform & Asset Inventory ERP with strict ACID transactions and modular architecture.",
    version="2.0.0",
    lifespan=lifespan,
)

# CORS Middleware
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static uploads directory for attachments
uploads_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
os.makedirs(uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

# Register all modular domain routers
app.include_router(authRouter)
app.include_router(inventoryRouter)
app.include_router(dispatchRouter)
app.include_router(guardIssueRouter)
app.include_router(focRouter)
app.include_router(ledgerRouter)
app.include_router(payrollRouter)
app.include_router(branchRouter)
app.include_router(pricingRouter)
app.include_router(recoveryRouter)
app.include_router(reportsRouter)
app.include_router(auditRouter)
app.include_router(usersRouter)
app.include_router(notification_router)


@app.get("/", tags=["Health"])
def health_check():
    return {
        "status": "online",
        "system": "Balaji Uniform ERP API",
        "architecture": "modular (controllers, services, DTOs, database, utils)",
        "version": "2.0.0"
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
