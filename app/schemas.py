"""API 요청/응답 Pydantic 스키마.

클라이언트(`static/store.js`)와 서버 사이의 데이터 형태를 강제한다.
필드 이름은 기존 localStorage v3 구조와 동일하게 camelCase로 노출한다.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

QuadrantId = Literal["q1", "q2", "q3", "q4"]
ReportStatus = Literal["done", "delay", "issue", "assignee"]
CardStatus = Literal["delay", "issue", "assignee"]


class CamelModel(BaseModel):
    """JSON 직렬화 시 camelCase 필드 별칭을 허용/방출."""

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class QuadrantOut(CamelModel):
    id: str
    name: str
    color: str


class CardOut(CamelModel):
    id: str
    title: str
    quadrant_id: QuadrantId = Field(alias="quadrantId")
    done: bool
    status: CardStatus | None
    order: int
    created_at: str = Field(alias="createdAt")


class ReportLogOut(CamelModel):
    id: str
    date: str
    status: ReportStatus
    card_id: str = Field(alias="cardId")
    card_title: str = Field(alias="cardTitle")
    quadrant_id: QuadrantId = Field(alias="quadrantId")
    quadrant_name: str = Field(alias="quadrantName")
    note: str
    created_at: str = Field(alias="createdAt")


class StateOut(CamelModel):
    version: int
    next_id: int = Field(alias="nextId")
    quadrants: list[QuadrantOut]
    cards: list[CardOut]
    report_logs: list[ReportLogOut] = Field(alias="reportLogs")


class CardCreate(CamelModel):
    quadrant_id: QuadrantId = Field(alias="quadrantId")
    title: str


class CardRename(CamelModel):
    title: str


class CardMove(CamelModel):
    quadrant_id: QuadrantId = Field(alias="quadrantId")


class CardStatusUpdate(CamelModel):
    status: CardStatus
    note: str | None = ""


class QuadrantRename(CamelModel):
    name: str


class MigratePayload(CamelModel):
    """기존 localStorage v3 스냅샷을 통째로 받아 서버로 흡수."""

    version: int = 3
    next_id: int = Field(default=1, alias="nextId")
    quadrants: list[QuadrantOut] = []
    cards: list[CardOut] = []
    report_logs: list[ReportLogOut] = Field(default_factory=list, alias="reportLogs")


def iso(dt: datetime | str) -> str:
    """SQLAlchemy DateTime → ISO8601 문자열."""
    if isinstance(dt, str):
        return dt
    if dt.tzinfo is None:
        return dt.isoformat() + "Z"
    return dt.isoformat()
