import logging
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("kori.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[int, list[tuple[WebSocket, str]]] = {}

    async def connect(self, websocket: WebSocket, user_id: int, role: str) -> None:
        await websocket.accept()
        self._connections.setdefault(user_id, []).append((websocket, role))
        logger.info("WS connected user_id=%s role=%s", user_id, role)

    def disconnect(self, websocket: WebSocket, user_id: int) -> None:
        conns = self._connections.get(user_id, [])
        self._connections[user_id] = [(ws, r) for ws, r in conns if ws is not websocket]
        if not self._connections[user_id]:
            self._connections.pop(user_id, None)

    async def send_to_user(self, user_id: int, message: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws, _role in list(self._connections.get(user_id, [])):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws, user_id)

    async def send_to_staff(self, message: dict[str, Any]) -> None:
        for user_id, conns in list(self._connections.items()):
            dead: list[WebSocket] = []
            for ws, role in list(conns):
                if role in ("admin", "manager"):
                    try:
                        await ws.send_json(message)
                    except Exception:
                        dead.append(ws)
            for ws in dead:
                self.disconnect(ws, user_id)

    async def send_to_owner_and_staff(self, owner_id: int, message: dict[str, Any]) -> None:
        sent_users: set[int] = set()
        if owner_id in self._connections:
            await self.send_to_user(owner_id, message)
            sent_users.add(owner_id)
        for user_id, conns in list(self._connections.items()):
            if user_id in sent_users:
                continue
            dead: list[WebSocket] = []
            for ws, role in list(conns):
                if role in ("admin", "manager"):
                    try:
                        await ws.send_json(message)
                    except Exception:
                        dead.append(ws)
            for ws in dead:
                self.disconnect(ws, user_id)


ws_manager = ConnectionManager()
