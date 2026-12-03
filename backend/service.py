"""Shared Knowledge AI Desk service used by FastAPI and stdlib HTTP server."""

from __future__ import annotations

from collections import Counter
import os
from pathlib import Path
from typing import Any

from backend.rag_engine import KnowledgeBaseIndex, answer_question, load_presets_file

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = PROJECT_ROOT / "docs"
PRESETS_PATH = DOCS_DIR / "presets.json"


class DeskService:
    """Thread-safe in-memory state and orchestration for KB Q&A and gap analytics."""

    def __init__(self, presets_path: Path = PRESETS_PATH) -> None:
        self.presets = load_presets_file(presets_path)
        first = self.presets[0]
        self.active_preset_id: str = str(first["id"])
        self.sections: list[dict[str, str]] = list(first["sections"])
        self.index = KnowledgeBaseIndex(self.sections)
        self.history: list[dict[str, Any]] = []

    def health(self) -> dict[str, Any]:
        return {"status": "ok", "sections_count": len(self.sections)}

    def get_kb(self) -> dict[str, Any]:
        return {
            "active_preset_id": self.active_preset_id,
            "presets": self.presets,
            "sections": self.sections,
        }

    def update_kb(
        self,
        preset_id: str | None = None,
        sections: list[dict[str, str]] | None = None,
    ) -> dict[str, Any]:
        if preset_id:
            for preset in self.presets:
                if preset["id"] == preset_id:
                    self.active_preset_id = preset_id
                    self.sections = list(preset["sections"])
                    self.index = KnowledgeBaseIndex(self.sections)
                    return {"active_preset_id": self.active_preset_id, "sections": self.sections}
            raise KeyError(f"Preset not found: {preset_id}")
        if sections:
            self.active_preset_id = "custom"
            self.sections = [
                {
                    "id": str(item.get("id") or f"custom-{idx + 1}"),
                    "section": str(item.get("section") or f"Раздел {idx + 1}"),
                    "title": str(item.get("title") or "Без заголовка"),
                    "content": str(item.get("content") or ""),
                }
                for idx, item in enumerate(sections)
                if str(item.get("content") or "").strip()
            ]
            self.index = KnowledgeBaseIndex(self.sections)
            return {"active_preset_id": self.active_preset_id, "sections": self.sections}
        raise ValueError("Provide preset_id or non-empty sections")

    def ask(
        self,
        question: str,
        sections: list[dict[str, str]] | None = None,
        llm_config: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        active_index = KnowledgeBaseIndex(sections) if sections else self.index
        effective_llm = llm_config
        if effective_llm is None:
            env_url = os.environ.get("LLM_BASE_URL", "").strip()
            env_model = os.environ.get("LLM_MODEL", "").strip()
            if env_url and env_model:
                effective_llm = {
                    "base_url": env_url,
                    "model": env_model,
                    "api_key": os.environ.get("LLM_API_KEY", "").strip(),
                }
        result = answer_question(active_index, question, llm_config=effective_llm)
        top_section = result["citations"][0]["section"] if result["citations"] else None
        self.history.append({
            "question": question.strip(),
            "status": result["status"],
            "confidence": result["confidence"],
            "section": top_section,
        })
        return result

    def analytics(self) -> dict[str, Any]:
        total = len(self.history)
        answered = sum(1 for item in self.history if item["status"] == "answered")
        gaps = [item["question"] for item in self.history if item["status"] == "escalate"]
        topics = Counter(
            item["section"] for item in self.history if item["status"] == "answered" and item["section"]
        )
        avg_conf = round(sum(item["confidence"] for item in self.history) / total) if total else 0
        return {
            "total_questions": total,
            "answered_count": answered,
            "escalated_count": len(gaps),
            "avg_confidence": avg_conf,
            "top_sections": [{"section": k, "count": v} for k, v in topics.most_common(5)],
            "knowledge_gaps": gaps,
        }
