from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_staff
from app.models import Learner
from app.schemas.automation import EnquiryCreate, EnquiryCreated
from app.services import automation

router = APIRouter(prefix="/enquiries", tags=["enquiries"])


@router.post(
    "",
    summary="Add an enquiry and schedule its follow-ups",
    status_code=201,
    response_model=EnquiryCreated,
    dependencies=[Depends(require_staff)],
)
def create_enquiry(body: EnquiryCreate, db: Session = Depends(get_db)) -> Learner:
    learner = automation.create_enquiry(db, **body.model_dump())
    db.commit()
    return learner


@router.post("/public", summary="Send an enquiry from the website", status_code=202)
def send_public_enquiry(
    body: EnquiryCreate, db: Session = Depends(get_db)
) -> dict[str, str]:
    automation.create_public_enquiry(db, **body.model_dump())
    db.commit()
    # The same answer for a known number, so nobody can look up who is a learner.
    return {"status": "RECEIVED"}
