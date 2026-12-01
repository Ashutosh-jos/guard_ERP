from fastapi.responses import JSONResponse
from typing import Any, Optional


class ResponseHandler:
    @staticmethod
    def success(
        data: Optional[Any] = None,
        message: str = "Request successful",
        status_code: int = 200
    ) -> JSONResponse:
        return JSONResponse(
            content={
                "status": True,
                "status_code": status_code,
                "message": message,
                "data": data,
            },
            status_code=status_code,
        )

    @staticmethod
    def error(
        message: str = "An error occurred",
        data: Optional[Any] = None,
        status_code: int = 400
    ) -> JSONResponse:
        return JSONResponse(
            content={
                "status": False,
                "status_code": status_code,
                "message": message,
                "data": data,
            },
            status_code=status_code,
        )

    @staticmethod
    def paginated(
        data: Any,
        total: int,
        page: int,
        limit: int,
        message: str = "Request successful",
    ) -> JSONResponse:
        return JSONResponse(
            content={
                "status": True,
                "status_code": 200,
                "message": message,
                "data": {
                    "items": data,
                    "total": total,
                    "page": page,
                    "limit": limit,
                    "pages": (total + limit - 1) // limit if limit > 0 else 1,
                },
            },
            status_code=200,
        )
