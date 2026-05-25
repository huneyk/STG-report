"""REST + SSE API.

엔드포인트:

| Method | Path                              | 설명                                |
|--------|-----------------------------------|------------------------------------|
| GET    | /api/state                        | 현재 client_id 전체 상태 조회        |
| POST   | /api/migrate                      | localStorage 스냅샷을 통째로 흡수    |
| POST   | /api/quadrants/{quadrant_id}/rename | 사분면 이름 변경                  |
| POST   | /api/cards                        | 카드 추가                          |
| PATCH  | /api/cards/{card_id}/title        | 카드 제목 수정                     |
| POST   | /api/cards/{card_id}/toggle       | 완료 토글 + 보고 로그 자동 동기화    |
| POST   | /api/cards/{card_id}/status       | 카드 보고 상태 설정 (delay/issue/…) |
| DELETE /api/cards/{card_id}/status | 카드 보고 상태 해제                |
| POST   | /api/cards/{card_id}/move         | 카드 사분면 이동                   |
| DELETE /api/cards/{card_id}        | 카드 삭제 (관련 로그 동반 삭제)      |
| GET    | /api/events                       | SSE 스트림 (변경 시 'changed' 푸시)  |
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import AsyncIterator

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import schemas
from .db import Card, Client, Quadrant, ReportLog, get_session, utcnow
from .events import broker

router = APIRouter(prefix="/api")

DEFAULT_QUADRANTS = [
    {"id": "q1", "name": "영역 1", "color": "#f2e6ff"},
    {"id": "q2", "name": "영역 2", "color": "#ebe4f8"},
    {"id": "q3", "name": "영역 3", "color": "#f5efff"},
    {"id": "q4", "name": "영역 4", "color": "#e8dcfa"},
]
QUADRANT_IDS = {q["id"] for q in DEFAULT_QUADRANTS}
REPORT_STATUSES = {"done", "delay", "issue", "assignee"}
CARD_STATUSES = {"delay", "issue", "assignee"}


def require_client_id(x_client_id: str | None = Header(default=None)) -> str:
    """X-Client-Id 헤더가 없으면 즉시 4xx로 차단."""
    if not x_client_id or len(x_client_id) > 64:
        raise HTTPException(status_code=400, detail="X-Client-Id header required")
    return x_client_id


def get_or_create_client(session: Session, client_id: str) -> Client:
    client = session.get(Client, client_id)
    if client is not None:
        return client
    client = Client(id=client_id, version=3, next_id=1)
    session.add(client)
    session.flush()
    for idx, q in enumerate(DEFAULT_QUADRANTS):
        session.add(
            Quadrant(
                client_id=client_id,
                quadrant_id=q["id"],
                name=q["name"],
                color=q["color"],
                sort_order=idx,
            )
        )
    session.flush()
    return client


def today_key() -> str:
    """서버 로컬 자정 기준 YYYY-MM-DD. (앱 의도상 사용자 로컬과 동일하다고 가정)"""
    return datetime.now().strftime("%Y-%m-%d")


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def quadrant_name(client: Client, quadrant_id: str) -> str:
    for q in client.quadrants:
        if q.quadrant_id == quadrant_id:
            return q.name
    return quadrant_id


def alloc_id(client: Client) -> str:
    new_id = str(client.next_id)
    client.next_id += 1
    return new_id


def next_order(session: Session, client_id: str, quadrant_id: str) -> int:
    rows = session.scalars(
        select(Card.order).where(
            Card.client_id == client_id, Card.quadrant_id == quadrant_id
        )
    ).all()
    if not rows:
        return 0
    return max(rows) + 1


def remove_report_logs_for_card(
    session: Session,
    client_id: str,
    card_id: str,
    report_status: str | None,
    date_key: str,
) -> None:
    stmt = select(ReportLog).where(
        ReportLog.client_id == client_id,
        ReportLog.card_id == card_id,
        ReportLog.date == date_key,
    )
    if report_status:
        stmt = stmt.where(ReportLog.status == report_status)
    for log in session.scalars(stmt).all():
        session.delete(log)


def append_report_log(
    session: Session,
    client: Client,
    card: Card,
    report_status: str,
    note: str,
    date_key: str,
) -> None:
    if report_status not in REPORT_STATUSES:
        return
    session.add(
        ReportLog(
            client_id=client.id,
            id=alloc_id(client),
            date=date_key,
            status=report_status,
            card_id=card.id,
            card_title=card.title,
            quadrant_id=card.quadrant_id,
            quadrant_name=quadrant_name(client, card.quadrant_id),
            note=(note or "").strip(),
        )
    )


def upsert_today_report_log(
    session: Session,
    client: Client,
    card: Card,
    report_status: str,
    note: str = "",
) -> None:
    today = today_key()
    remove_report_logs_for_card(session, client.id, card.id, report_status, today)
    append_report_log(session, client, card, report_status, note, today)


def serialize_state(session: Session, client: Client) -> dict:
    session.refresh(client)
    quadrants = sorted(client.quadrants, key=lambda q: q.sort_order)
    cards = client.cards
    logs = client.report_logs
    return {
        "version": client.version,
        "nextId": client.next_id,
        "quadrants": [
            {"id": q.quadrant_id, "name": q.name, "color": q.color} for q in quadrants
        ],
        "cards": [
            {
                "id": c.id,
                "title": c.title,
                "quadrantId": c.quadrant_id,
                "done": c.done,
                "status": c.status,
                "order": c.order,
                "createdAt": iso(c.created_at),
            }
            for c in cards
        ],
        "reportLogs": [
            {
                "id": l.id,
                "date": l.date,
                "status": l.status,
                "cardId": l.card_id,
                "cardTitle": l.card_title,
                "quadrantId": l.quadrant_id,
                "quadrantName": l.quadrant_name,
                "note": l.note,
                "createdAt": iso(l.created_at),
            }
            for l in logs
        ],
    }


def notify(client_id: str) -> None:
    broker.publish(client_id, "changed")


@router.get("/state")
def get_state(
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    client = get_or_create_client(session, client_id)
    session.commit()
    return serialize_state(session, client)


@router.post("/migrate")
def migrate_state(
    payload: schemas.MigratePayload,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    """기존 localStorage v3 스냅샷을 통째로 흡수. 서버가 비어 있을 때만 적용."""
    client = get_or_create_client(session, client_id)
    has_existing = bool(client.cards) or bool(client.report_logs)
    if has_existing:
        session.commit()
        return {"migrated": False, "reason": "server_already_has_data"}

    for q in client.quadrants:
        for incoming in payload.quadrants:
            if incoming.id == q.quadrant_id and incoming.name.strip():
                q.name = incoming.name.strip()

    max_id = 0
    for c in payload.cards:
        session.add(
            Card(
                client_id=client.id,
                id=str(c.id),
                title=c.title,
                quadrant_id=c.quadrant_id if c.quadrant_id in QUADRANT_IDS else "q1",
                done=bool(c.done),
                status=c.status if c.status in CARD_STATUSES else None,
                order=int(c.order or 0),
                created_at=_parse_iso(c.created_at),
            )
        )
        max_id = max(max_id, _to_int_id(c.id))
    for l in payload.report_logs:
        if l.status not in REPORT_STATUSES:
            continue
        session.add(
            ReportLog(
                client_id=client.id,
                id=str(l.id),
                date=l.date,
                status=l.status,
                card_id=str(l.card_id),
                card_title=l.card_title,
                quadrant_id=l.quadrant_id,
                quadrant_name=l.quadrant_name,
                note=l.note or "",
                created_at=_parse_iso(l.created_at),
            )
        )
        max_id = max(max_id, _to_int_id(l.id))
    client.next_id = max(int(payload.next_id or 1), max_id + 1)
    session.commit()
    notify(client.id)
    return {"migrated": True, "cards": len(payload.cards), "logs": len(payload.report_logs)}


def _to_int_id(value: str | int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _parse_iso(value: str) -> datetime:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return utcnow()


@router.post("/quadrants/{quadrant_id}/rename")
def rename_quadrant(
    quadrant_id: str,
    payload: schemas.QuadrantRename,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    if quadrant_id not in QUADRANT_IDS:
        raise HTTPException(status_code=404, detail="quadrant not found")
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name required")
    client = get_or_create_client(session, client_id)
    quad = next((q for q in client.quadrants if q.quadrant_id == quadrant_id), None)
    if quad is None:
        raise HTTPException(status_code=404, detail="quadrant not found")
    quad.name = name
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.post("/cards", status_code=status.HTTP_201_CREATED)
def create_card(
    payload: schemas.CardCreate,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    title = (payload.title or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="title required")
    if payload.quadrant_id not in QUADRANT_IDS:
        raise HTTPException(status_code=400, detail="invalid quadrantId")
    client = get_or_create_client(session, client_id)
    card = Card(
        client_id=client.id,
        id=alloc_id(client),
        title=title,
        quadrant_id=payload.quadrant_id,
        done=False,
        status=None,
        order=next_order(session, client.id, payload.quadrant_id),
    )
    session.add(card)
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


def _get_card(session: Session, client_id: str, card_id: str) -> Card:
    card = session.get(Card, (client_id, card_id))
    if card is None:
        raise HTTPException(status_code=404, detail="card not found")
    return card


@router.patch("/cards/{card_id}/title")
def rename_card(
    card_id: str,
    payload: schemas.CardRename,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    text = (payload.title or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="title required")
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    card.title = text
    today = today_key()
    for log in client.report_logs:
        if log.card_id == card_id and log.date == today:
            log.card_title = text
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.post("/cards/{card_id}/toggle")
def toggle_card(
    card_id: str,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    card.done = not card.done
    today = today_key()
    if card.done:
        upsert_today_report_log(session, client, card, "done", "")
    else:
        remove_report_logs_for_card(session, client_id, card.id, "done", today)
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.post("/cards/{card_id}/status")
def set_card_status(
    card_id: str,
    payload: schemas.CardStatusUpdate,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    if payload.status not in CARD_STATUSES:
        raise HTTPException(status_code=400, detail="invalid status")
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    today = today_key()
    for s in CARD_STATUSES:
        if s != payload.status:
            remove_report_logs_for_card(session, client_id, card.id, s, today)
    card.status = payload.status
    upsert_today_report_log(session, client, card, payload.status, payload.note or "")
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.delete("/cards/{card_id}/status")
def clear_card_status(
    card_id: str,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    prev = card.status
    card.status = None
    if prev:
        remove_report_logs_for_card(session, client_id, card.id, prev, today_key())
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.post("/cards/{card_id}/move")
def move_card(
    card_id: str,
    payload: schemas.CardMove,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    if payload.quadrant_id not in QUADRANT_IDS:
        raise HTTPException(status_code=400, detail="invalid quadrantId")
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    if card.quadrant_id != payload.quadrant_id:
        card.quadrant_id = payload.quadrant_id
        card.order = next_order(session, client_id, payload.quadrant_id)
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.delete("/cards/{card_id}")
def delete_card(
    card_id: str,
    client_id: str = Depends(require_client_id),
    session: Session = Depends(get_session),
) -> dict:
    client = get_or_create_client(session, client_id)
    card = _get_card(session, client_id, card_id)
    session.delete(card)
    for log in list(client.report_logs):
        if log.card_id == card_id:
            session.delete(log)
    session.commit()
    notify(client_id)
    return serialize_state(session, client)


@router.get("/events")
async def stream_events(
    request: Request,
    client_id: str | None = None,
    x_client_id: str | None = Header(default=None),
) -> StreamingResponse:
    """SSE: 같은 client_id의 다른 탭/기기가 데이터를 바꿀 때 'changed' 푸시.

    EventSource는 커스텀 헤더를 보낼 수 없으므로 쿼리스트링도 허용.
    """
    cid = client_id or x_client_id
    if not cid or len(cid) > 64:
        raise HTTPException(status_code=400, detail="client_id required")

    queue = await broker.subscribe(cid)

    async def event_stream() -> AsyncIterator[bytes]:
        try:
            yield b"retry: 3000\n\n"
            yield b": connected\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    payload = json.dumps({"type": event})
                    yield f"data: {payload}\n\n".encode("utf-8")
                except asyncio.TimeoutError:
                    yield b": keepalive\n\n"
        finally:
            await broker.unsubscribe(cid, queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
