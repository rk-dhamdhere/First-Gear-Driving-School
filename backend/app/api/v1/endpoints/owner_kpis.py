from datetime import date, datetime, timedelta
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import require_roles
from app.models import User
from app.models.identity import UserRole
from app.schemas.kpis import OwnerKpis
from app.services.automation import SCHOOL_TIMEZONE
from app.services.events import record
from app.services.kpis import kpi_report, to_csv, to_pdf

require_owner = require_roles(UserRole.OWNER)
router = APIRouter(
    prefix="/owner/kpis", tags=["owner KPIs"], dependencies=[Depends(require_owner)]
)

Day = Annotated[date | None, Query(ge=date(2000, 1, 1), lt=date(2100, 1, 1))]


class ExportFormat(StrEnum):
    CSV = "csv"
    PDF = "pdf"


def _today() -> date:
    return datetime.now(SCHOOL_TIMEZONE).date()


def date_range(start_date: Day = None, end_date: Day = None) -> tuple[date, date]:
    """Left out: until today, from the first day of that month."""
    end = end_date or _today()
    start = start_date or end.replace(day=1)
    if start > end:
        raise AppException(422, "start_date must not be after end_date.")
    return start, end


@router.get("", summary="Money, vehicle costs, pass rate and enquiry conversion")
def get_kpis(
    dates: tuple[date, date] = Depends(date_range), db: Session = Depends(get_db)
) -> OwnerKpis:
    today = _today()
    return OwnerKpis(
        selected=kpi_report(db, *dates),
        today=kpi_report(db, today, today),
        this_week=kpi_report(db, today - timedelta(days=today.weekday()), today),
        this_month=kpi_report(db, today.replace(day=1), today),
    )


@router.get(
    "/export",
    summary="Download the KPIs of the chosen dates. Every export is audited",
    response_class=Response,
)
def export_kpis(
    format: ExportFormat,
    dates: tuple[date, date] = Depends(date_range),
    user: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> Response:
    start, end = dates
    report = kpi_report(db, start, end)
    if format == ExportFormat.CSV:
        content, media_type = to_csv(report), "text/csv"
    else:
        content, media_type = to_pdf(report), "application/pdf"
    record(
        db,
        user,
        "kpis.exported",
        user,
        {"format": format, "start_date": str(start), "end_date": str(end)},
    )
    db.commit()
    filename = f"firstgear-kpis-{start}-to-{end}.{format}"
    return Response(
        content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )
