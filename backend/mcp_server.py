"""Zero-dependency Model Context Protocol (MCP) stdio server for Knowledge Desk."""

from __future__ import annotations

import json
import sys
from typing import Any

from backend.service import DeskService

PROTOCOL_VERSION = "2024-11-05"

TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_knowledge_base",
        "description": "Search the active company knowledge base sections and return ranked matches with confidence scores.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "User question or search keywords."},
                "top_k": {"type": "integer", "default": 3, "minimum": 1, "maximum": 10},
            },
            "required": ["query"],
        },
    },
    {
        "name": "answer_with_citations",
        "description": "Answer a support question strictly from the knowledge base or escalate when no grounded answer exists.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "question": {"type": "string", "description": "Customer or employee question."},
            },
            "required": ["question"],
        },
    },
    {
        "name": "add_kb_article",
        "description": "Add a new rule or FAQ article to the active knowledge base.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "section": {"type": "string"},
                "title": {"type": "string"},
                "content": {"type": "string"},
            },
            "required": ["section", "title", "content"],
        },
    },
    {
        "name": "get_knowledge_gaps",
        "description": "Return unanswered escalated questions and overall support analytics.",
        "inputSchema": {
            "type": "object",
            "properties": {},
        },
    },
]


def _jsonrpc_result(req_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _jsonrpc_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


def _tool_text(data: Any, is_error: bool = False) -> dict[str, Any]:
    return {
        "content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=2)}],
        "isError": is_error,
    }


def handle_mcp_request(request: dict[str, Any], service: DeskService) -> dict[str, Any] | None:
    """Process a single JSON-RPC 2.0 MCP message and return a response (or None for notifications)."""
    method = request.get("method")
    req_id = request.get("id")
    params = request.get("params") or {}

    if method == "notifications/initialized":
        return None
    if req_id is None:
        return None

    if method == "initialize":
        return _jsonrpc_result(
            req_id,
            {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "knowledge-ai-desk-mcp", "version": "1.0.0"},
            },
        )

    if method == "tools/list":
        return _jsonrpc_result(req_id, {"tools": TOOLS})

    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}

        if name == "search_knowledge_base":
            query = str(args.get("query") or "").strip()
            top_k = int(args.get("top_k") or 3)
            hits = service.index.search(query, top_k=max(1, min(10, top_k)))
            payload = [
                {
                    "id": h.section.id,
                    "section": h.section.section,
                    "title": h.section.title,
                    "confidence": h.confidence,
                    "excerpt": h.excerpt,
                    "matched_terms": h.matched_terms,
                }
                for h in hits
            ]
            return _jsonrpc_result(req_id, _tool_text(payload))

        if name == "answer_with_citations":
            question = str(args.get("question") or "").strip()
            return _jsonrpc_result(req_id, _tool_text(service.ask(question)))

        if name == "add_kb_article":
            section = str(args.get("section") or "").strip()
            title = str(args.get("title") or "").strip()
            content = str(args.get("content") or "").strip()
            if not section or not title or not content:
                return _jsonrpc_result(
                    req_id,
                    _tool_text({"error": "section, title, and content are required"}, is_error=True),
                )
            new_entry = {
                "id": f"mcp-{len(service.sections) + 1}",
                "section": section,
                "title": title,
                "content": content,
            }
            updated = [new_entry, *service.sections]
            service.update_kb(sections=updated)
            return _jsonrpc_result(req_id, _tool_text({"added": new_entry, "total": len(updated)}))

        if name == "get_knowledge_gaps":
            return _jsonrpc_result(req_id, _tool_text(service.analytics()))

        return _jsonrpc_error(req_id, -32601, f"Unknown tool: {name}")

    return _jsonrpc_error(req_id, -32601, f"Unsupported method: {method}")


def run_stdio_server() -> None:
    """Run MCP stdio loop reading newline-delimited JSON-RPC messages."""
    service = DeskService()
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError as exc:
            sys.stdout.write(json.dumps(_jsonrpc_error(None, -32700, f"Parse error: {exc}")) + "\n")
            sys.stdout.flush()
            continue

        reply = handle_mcp_request(msg, service)
        if reply is not None:
            sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    run_stdio_server()
