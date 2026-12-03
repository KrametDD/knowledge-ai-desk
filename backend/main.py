"""FastAPI entrypoint with a zero-dependency stdlib HTTP server fallback."""

from __future__ import annotations

from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from typing import Any

from backend.service import DOCS_DIR, DeskService

try:
    from fastapi import FastAPI, HTTPException
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles
    from pydantic import BaseModel, Field

    HAS_FASTAPI = True
except ImportError:
    HAS_FASTAPI = False


if HAS_FASTAPI:
    class SectionPayload(BaseModel):
        id: str = Field(default="")
        section: str = Field(min_length=1, max_length=120)
        title: str = Field(min_length=1, max_length=180)
        content: str = Field(min_length=5, max_length=8000)

    class LoadKbRequest(BaseModel):
        preset_id: str | None = None
        sections: list[SectionPayload] | None = None

    class LlmConfigPayload(BaseModel):
        base_url: str = ""
        model: str = ""
        api_key: str = ""

    class AskRequest(BaseModel):
        question: str = Field(min_length=1, max_length=1000)
        sections: list[SectionPayload] | None = None
        llm: LlmConfigPayload | None = None


def create_app() -> Any:
    """Build and configure the FastAPI application when FastAPI is installed."""
    if not HAS_FASTAPI:
        raise RuntimeError("FastAPI is not installed; use run_stdlib_server() instead.")

    fastapi_app = FastAPI(title="Knowledge AI Desk", version="1.0.0")
    fastapi_app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    service = DeskService()

    @fastapi_app.get("/api/health")
    def health() -> dict[str, Any]:
        return service.health()

    @fastapi_app.get("/api/kb")
    def get_kb() -> dict[str, Any]:
        return service.get_kb()

    @fastapi_app.post("/api/kb")
    def update_kb(payload: LoadKbRequest) -> dict[str, Any]:
        try:
            sections = [s.model_dump() for s in payload.sections] if payload.sections else None
            return service.update_kb(preset_id=payload.preset_id, sections=sections)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @fastapi_app.post("/api/ask")
    def ask(payload: AskRequest) -> dict[str, Any]:
        sections = [s.model_dump() for s in payload.sections] if payload.sections else None
        llm_dict = payload.llm.model_dump() if payload.llm else None
        return service.ask(payload.question, sections=sections, llm_config=llm_dict)

    @fastapi_app.get("/api/analytics")
    def analytics() -> dict[str, Any]:
        return service.analytics()

    if DOCS_DIR.exists():
        @fastapi_app.get("/")
        def root_index() -> FileResponse:
            return FileResponse(DOCS_DIR / "index.html")

        fastapi_app.mount("/", StaticFiles(directory=str(DOCS_DIR), html=True), name="static")

    return fastapi_app


class StdlibDeskHandler(SimpleHTTPRequestHandler):
    """Lightweight stdlib HTTP handler serving both API endpoints and docs/ UI."""

    def __init__(self, *args: Any, service: DeskService, **kwargs: Any) -> None:
        self.service = service
        super().__init__(*args, directory=str(DOCS_DIR), **kwargs)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _send_json(self, code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return dict(json.loads(raw.decode("utf-8")))

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self._send_json(HTTPStatus.OK, self.service.health())
            return
        if path == "/api/kb":
            self._send_json(HTTPStatus.OK, self.service.get_kb())
            return
        if path == "/api/analytics":
            self._send_json(HTTPStatus.OK, self.service.analytics())
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        try:
            body = self._read_json()
        except ValueError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"detail": f"Invalid JSON: {exc}"})
            return

        if path == "/api/kb":
            try:
                res = self.service.update_kb(
                    preset_id=body.get("preset_id"),
                    sections=body.get("sections"),
                )
                self._send_json(HTTPStatus.OK, res)
            except KeyError as exc:
                self._send_json(HTTPStatus.NOT_FOUND, {"detail": str(exc)})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"detail": str(exc)})
            return

        if path == "/api/ask":
            question = str(body.get("question") or "")
            if not question.strip():
                self._send_json(HTTPStatus.BAD_REQUEST, {"detail": "Question must not be empty"})
                return
            res = self.service.ask(
                question=question,
                sections=body.get("sections"),
                llm_config=body.get("llm"),
            )
            self._send_json(HTTPStatus.OK, res)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found"})


def make_stdlib_server(host: str = "127.0.0.1", port: int = 8000) -> ThreadingHTTPServer:
    """Create a ThreadingHTTPServer bound to the given host/port."""
    service = DeskService()
    handler = partial(StdlibDeskHandler, service=service)
    return ThreadingHTTPServer((host, port), handler)


app = create_app() if HAS_FASTAPI else None


if __name__ == "__main__":
    if HAS_FASTAPI:
        import uvicorn

        uvicorn.run(app, host="127.0.0.1", port=8000)
    else:
        server = make_stdlib_server("127.0.0.1", 8000)
        print("Knowledge AI Desk running at http://127.0.0.1:8000")
        server.serve_forever()
