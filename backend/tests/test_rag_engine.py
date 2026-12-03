"""Unit and HTTP API tests runnable via both stdlib unittest and pytest."""

from __future__ import annotations

import json
import os
from pathlib import Path
import threading
import unittest
from unittest import mock
from urllib import request as url_request

from backend.main import HAS_FASTAPI, create_app, make_stdlib_server
from backend.mcp_server import handle_mcp_request
from backend.rag_engine import (
    KnowledgeBaseIndex,
    answer_question,
    load_presets_file,
    verify_numbers_grounded,
)
from backend.service import DeskService

PRESETS_PATH = Path(__file__).resolve().parents[2] / "docs" / "presets.json"


class RagEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        presets = load_presets_file(PRESETS_PATH)
        school = next(p for p in presets if p["id"] == "school")
        self.index = KnowledgeBaseIndex(school["sections"])

    def test_refund_question_hits_refund_section(self) -> None:
        res = answer_question(self.index, "Как вернуть деньги за курс, если передумал учиться?")
        self.assertEqual(res["status"], "answered")
        self.assertGreaterEqual(res["confidence"], 50)
        self.assertEqual(res["citations"][0]["id"], "sch-4")
        self.assertIn("14", res["answer"])

    def test_password_reset_hits_access_section(self) -> None:
        res = answer_question(self.index, "Забыл пароль и не приходит письмо для входа")
        self.assertEqual(res["status"], "answered")
        self.assertEqual(res["citations"][0]["id"], "sch-1")

    def test_out_of_scope_question_escalates_without_hallucination(self) -> None:
        res = answer_question(self.index, "Есть ли у вас очный кампус на Луне и оплата бартером?")
        self.assertEqual(res["status"], "escalate")
        self.assertTrue(res["grounding_verified"])

    def test_number_grounding_verifier_catches_invented_figures(self) -> None:
        sources = ["Возврат возможен в течение 14 дней с комиссией 3%."]
        self.assertTrue(verify_numbers_grounded("Возврат за 14 дней, комиссия 3%.", sources))
        self.assertFalse(verify_numbers_grounded("Возврат за 90 дней, комиссия 15%.", sources))

    def test_custom_kb_switching_and_analytics_gaps(self) -> None:
        service = DeskService(PRESETS_PATH)
        switched = service.update_kb(preset_id="corp")
        self.assertEqual(switched["active_preset_id"], "corp")

        ok = service.ask("Как оформить отпуск или больничный?")
        self.assertEqual(ok["status"], "answered")
        self.assertEqual(ok["citations"][0]["id"], "corp-3")

        gap = service.ask("Какой пароль от кофеварки в космосе?")
        self.assertEqual(gap["status"], "escalate")

        stats = service.analytics()
        self.assertEqual(stats["total_questions"], 2)
        self.assertEqual(stats["answered_count"], 1)
        self.assertEqual(stats["escalated_count"], 1)
        self.assertIn("Какой пароль от кофеварки в космосе?", stats["knowledge_gaps"])

    def test_service_uses_env_llm_defaults_when_llm_config_omitted(self) -> None:
        service = DeskService(PRESETS_PATH)
        captured: dict[str, object] = {}

        def fake_answer(index, question, llm_config=None):
            captured["llm_config"] = llm_config
            return {
                "status": "answered",
                "confidence": 90,
                "answer": "Тест возврата 14 дней",
                "mode": "llm-grounded",
                "grounding_verified": True,
                "citations": [{"id": "sch-4", "section": "Раздел 4 · Возвраты"}],
            }

        env = {"LLM_BASE_URL": "http://localhost:1337/v1", "LLM_MODEL": "qwen3.5-9b", "LLM_API_KEY": ""}
        with mock.patch.dict(os.environ, env, clear=False), mock.patch("backend.service.answer_question", side_effect=fake_answer):
            res = service.ask("Как вернуть деньги?")

        self.assertEqual(res["mode"], "llm-grounded")
        self.assertEqual(captured["llm_config"], {
            "base_url": "http://localhost:1337/v1",
            "model": "qwen3.5-9b",
            "api_key": "",
        })


class HttpApiTests(unittest.TestCase):
    def test_stdlib_http_endpoints_and_ui(self) -> None:
        server = make_stdlib_server("127.0.0.1", 0)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with url_request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                health = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(health["status"], "ok")

            req = url_request.Request(
                f"http://127.0.0.1:{port}/api/ask",
                data=json.dumps({"question": "Можно ли заморозить обучение?"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with url_request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(body["status"], "answered")
                self.assertEqual(body["citations"][0]["id"], "sch-5")

            with url_request.urlopen(f"http://127.0.0.1:{port}/", timeout=5) as resp:
                html = resp.read().decode("utf-8")
                self.assertIn("Knowledge Desk", html)
        finally:
            server.shutdown()
            server.server_close()

    @unittest.skipUnless(HAS_FASTAPI, "FastAPI not installed in local environment")
    def test_fastapi_testclient_flow(self) -> None:
        from fastapi.testclient import TestClient

        client = TestClient(create_app())
        health = client.get("/api/health")
        self.assertEqual(health.status_code, 200)

        asked = client.post("/api/ask", json={"question": "Можно ли заморозить обучение?"})
        self.assertEqual(asked.status_code, 200)
        self.assertEqual(asked.json()["citations"][0]["id"], "sch-5")


class McpServerTests(unittest.TestCase):
    def test_mcp_initialize_tools_and_gap_closing_flow(self) -> None:
        service = DeskService(PRESETS_PATH)

        init_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 1, "method": "initialize"}, service)
        self.assertIsNotNone(init_resp)
        self.assertEqual(init_resp["result"]["serverInfo"]["name"], "knowledge-ai-desk-mcp")

        tools_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}, service)
        names = {t["name"] for t in tools_resp["result"]["tools"]}
        self.assertIn("answer_with_citations", names)
        self.assertIn("add_kb_article", names)

        miss = handle_mcp_request(
            {
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {
                    "name": "answer_with_citations",
                    "arguments": {"question": "Есть ли скидка для пенсионеров на обучение?"},
                },
            },
            service,
        )
        miss_payload = json.loads(miss["result"]["content"][0]["text"])
        self.assertEqual(miss_payload["status"], "escalate")

        handle_mcp_request(
            {
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {
                    "name": "add_kb_article",
                    "arguments": {
                        "section": "Раздел 8 · Льготы",
                        "title": "Скидка для пенсионеров",
                        "content": "Пенсионерам предоставляется скидка 20% на любой тариф при предъявлении удостоверения.",
                    },
                },
            },
            service,
        )

        hit = handle_mcp_request(
            {
                "jsonrpc": "2.0",
                "id": 5,
                "method": "tools/call",
                "params": {
                    "name": "answer_with_citations",
                    "arguments": {"question": "Есть ли скидка для пенсионеров на обучение?"},
                },
            },
            service,
        )
        hit_payload = json.loads(hit["result"]["content"][0]["text"])
        self.assertEqual(hit_payload["status"], "answered")
        self.assertIn("20%", hit_payload["answer"])


if __name__ == "__main__":
    unittest.main()
