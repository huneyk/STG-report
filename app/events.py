"""client_id별 SSE 이벤트 브로커.

같은 client_id를 가진 모든 연결(다른 탭/기기)에 변경 알림을 푸시한다.
인메모리 큐를 사용하므로 단일 워커 프로세스 환경에서만 의미가 있다.
"""

from __future__ import annotations

import asyncio
from collections import defaultdict


class EventBroker:
    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[str]]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def subscribe(self, client_id: str) -> asyncio.Queue[str]:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=64)
        async with self._lock:
            self._subscribers[client_id].add(queue)
        return queue

    async def unsubscribe(self, client_id: str, queue: asyncio.Queue[str]) -> None:
        async with self._lock:
            self._subscribers[client_id].discard(queue)
            if not self._subscribers[client_id]:
                self._subscribers.pop(client_id, None)

    def publish(self, client_id: str, event: str = "changed") -> None:
        """동기 핸들러에서도 호출 가능하도록 fire-and-forget."""
        queues = list(self._subscribers.get(client_id, ()))
        for q in queues:
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                pass


broker = EventBroker()
