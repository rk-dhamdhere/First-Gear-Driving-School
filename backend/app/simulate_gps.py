"""Feeds the owner map with made-up GPS: python -m app.simulate_gps

shortcut: run one copy only, as each copy adds its own pings; pings are never pruned,
so add a clean-up job before leaving this running for weeks.
"""

import random
import time

from app.core.config import settings
from app.db.session import SessionLocal
from app.services.telemetry import PING_SECONDS, simulate_pings

if __name__ == "__main__":
    if settings.environment != "development":
        raise SystemExit("Simulated GPS only runs when ENVIRONMENT is development.")
    while True:
        with SessionLocal.begin() as session:
            print(f"{len(simulate_pings(session))} simulated pings", flush=True)
        time.sleep(random.uniform(*PING_SECONDS))
