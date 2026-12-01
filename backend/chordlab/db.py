from __future__ import annotations

import time
import uuid
from typing import Optional

from sqlalchemy import event
from sqlmodel import JSON, Column, Field, Session, SQLModel, create_engine, select

from . import config


class SongRow(SQLModel, table=True):
    __tablename__ = "songs"
    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:12], primary_key=True)
    title: str = ""
    artist: str = ""
    source_type: str = "file"  # file | url
    source_ref: str = ""
    duration: float = 0.0
    key: str = ""
    bpm: float = 0.0
    tags: list = Field(default_factory=list, sa_column=Column(JSON))
    state: str = "queued"  # queued | importing | analyzing | ready | error
    progress: float = 0.0
    stage: str = ""
    error: str = ""
    favorite: bool = False
    created: float = Field(default_factory=time.time)
    updated: float = Field(default_factory=time.time)


class Setlist(SQLModel, table=True):
    __tablename__ = "setlists"
    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:12], primary_key=True)
    name: str
    notes: str = ""
    song_ids: list = Field(default_factory=list, sa_column=Column(JSON))
    # per-song overrides in the setlist: {song_id: {"transpose": 2, "capo": 3, "level": "beginner"}}
    settings: dict = Field(default_factory=dict, sa_column=Column(JSON))
    created: float = Field(default_factory=time.time)
    updated: float = Field(default_factory=time.time)


class SheetRow(SQLModel, table=True):
    """Chord sheet (ChordPro text). The client keeps its own copy and syncs by `updated`."""
    __tablename__ = "sheets"
    id: str = Field(primary_key=True)
    title: str = ""
    artist: str = ""
    key: str = ""
    text: str = ""
    song_id: Optional[str] = None
    capo: int = 0
    updated: float = Field(default_factory=time.time)


engine = create_engine(f"sqlite:///{config.DB_PATH}", connect_args={"check_same_thread": False})


@event.listens_for(engine, "connect")
def _pragmas(conn, _):
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode=WAL")
    cur.execute("PRAGMA busy_timeout=5000")
    cur.close()


def init() -> None:
    SQLModel.metadata.create_all(engine)


def session() -> Session:
    return Session(engine)


def update_song(song_id: str, **fields) -> Optional[SongRow]:
    with session() as s:
        row = s.get(SongRow, song_id)
        if not row:
            return None
        for k, v in fields.items():
            setattr(row, k, v)
        row.updated = time.time()
        s.add(row)
        s.commit()
        s.refresh(row)
        return row


__all__ = ["SongRow", "Setlist", "SheetRow", "engine", "init", "session", "update_song", "select"]
