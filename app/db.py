"""SQLAlchemy 엔진/세션/ORM 모델 정의.

각 브라우저(client_id)별로 사분면, 카드, 업무보고 로그를 영속화한다.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    Session,
    mapped_column,
    relationship,
    sessionmaker,
)

BASE_DIR = Path(__file__).resolve().parent.parent

# 영속 디스크 마운트 경로 우선 (Render Disk, Railway Volume 등)
# DATA_DIR 환경변수 → 기본값 BASE_DIR/data
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "stylegrapher.db"

DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    DATABASE_URL,
    echo=False,
    future=True,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Client(Base):
    __tablename__ = "clients"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    next_id: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, onupdate=utcnow
    )

    quadrants: Mapped[list["Quadrant"]] = relationship(
        back_populates="client", cascade="all, delete-orphan", lazy="selectin"
    )
    cards: Mapped[list["Card"]] = relationship(
        back_populates="client", cascade="all, delete-orphan", lazy="selectin"
    )
    report_logs: Mapped[list["ReportLog"]] = relationship(
        back_populates="client", cascade="all, delete-orphan", lazy="selectin"
    )


class Quadrant(Base):
    __tablename__ = "quadrants"

    client_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("clients.id", ondelete="CASCADE"), primary_key=True
    )
    quadrant_id: Mapped[str] = mapped_column(String(8), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    color: Mapped[str] = mapped_column(String(16), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    client: Mapped[Client] = relationship(back_populates="quadrants")


class Card(Base):
    __tablename__ = "cards"

    client_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("clients.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    quadrant_id: Mapped[str] = mapped_column(String(8), nullable=False)
    done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str | None] = mapped_column(String(16), nullable=True)
    order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)

    client: Mapped[Client] = relationship(back_populates="cards")


class ReportLog(Base):
    __tablename__ = "report_logs"

    client_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("clients.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    date: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    card_id: Mapped[str] = mapped_column(String(32), nullable=False)
    card_title: Mapped[str] = mapped_column(Text, nullable=False)
    quadrant_id: Mapped[str] = mapped_column(String(8), nullable=False)
    quadrant_name: Mapped[str] = mapped_column(String(80), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)

    client: Mapped[Client] = relationship(back_populates="report_logs")


def init_db() -> None:
    """앱 시작 시 호출. 테이블이 없으면 생성."""
    Base.metadata.create_all(bind=engine)


def get_session() -> Iterator[Session]:
    """FastAPI Depends로 사용할 세션 제너레이터."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
