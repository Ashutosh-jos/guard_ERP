from typing import Optional, List, Dict, Any
from pydantic import BaseModel


class StockReportRowDTO(BaseModel):
    master_item_id: int
    item_name: str
    size: str
    rate: float
    opening: int
    received: int
    distributed: int
    closing: int
    closing_value: float
    returned_used_qty: int = 0


class StockReportSummaryDTO(BaseModel):
    total_items: int
    total_opening: int
    total_received: int
    total_distributed: int
    total_closing: int
    total_closing_value: float


class BranchReportHeaderDTO(BaseModel):
    id: int
    name: str
    code: str
    state: Optional[str] = None
    city: Optional[str] = None
    incharge: Optional[str] = None


class MonthlyStockReportResponseDTO(BaseModel):
    branch: Optional[BranchReportHeaderDTO] = None
    month: str
    rows: List[StockReportRowDTO]
    summary: StockReportSummaryDTO
