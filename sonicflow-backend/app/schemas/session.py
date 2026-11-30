import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.scenario import ScenarioType
from app.models.session import SessionStatus


class SessionCreate(BaseModel):
    scenario_type: ScenarioType


class SessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    scenario_id: uuid.UUID
    status: SessionStatus
    started_at: datetime | None
    ended_at: datetime | None
    duration_seconds: int | None
    created_at: datetime
    scenario_type: ScenarioType | None = None
    analysis_status: str | None = None


class ScenarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: ScenarioType
    display_name: str
    description: str | None
