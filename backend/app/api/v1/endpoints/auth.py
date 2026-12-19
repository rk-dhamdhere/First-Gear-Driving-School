from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import OtpRequest, OtpVerify, TokenOut
from app.services.auth import create_access_token, request_otp, verify_otp
from app.services.outbox import dispatch_now

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/otp/request", status_code=202, summary="Send a login code")
def request_login_code(
    body: OtpRequest, background: BackgroundTasks, db: Session = Depends(get_db)
) -> dict[str, str]:
    request_otp(db, body.phone)
    background.add_task(dispatch_now)
    return {"message": "If this phone has an account, a code is on its way."}


@router.post("/otp/verify", summary="Exchange a login code for an access token")
def verify_login_code(body: OtpVerify, db: Session = Depends(get_db)) -> TokenOut:
    user = verify_otp(db, body.phone, body.code)
    return TokenOut(access_token=create_access_token(user), user=user)
