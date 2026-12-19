from fastapi import FastAPI
from pydantic_settings import BaseSettings
from sqlalchemy import create_engine, text


class Settings(BaseSettings):
    database_url: str


engine = create_engine(
    Settings().database_url, pool_pre_ping=True, connect_args={"connect_timeout": 3}
)
app = FastAPI(title="FirstGear API")


@app.get("/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"status": "ok"}
