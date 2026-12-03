"""Grounded Russian-aware BM25 retrieval and anti-hallucination answer engine."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
from pathlib import Path
import re
from typing import Any
from urllib import error as url_error
from urllib import request as url_request


STOPWORDS = frozenset({
    "как", "что", "где", "когда", "куда", "почему", "зачем", "какой", "какая",
    "какое", "какие", "сколько", "кто", "чей", "или", "либо", "для", "при",
    "без", "над", "под", "про", "это", "мне", "меня", "вам", "вас", "нам",
    "нас", "можно", "нельзя", "если", "есть", "быть", "уже", "все", "всё",
    "еще", "ещё", "только", "даже", "также", "тоже", "чтобы", "будет", "может",
    "нужно", "надо", "хочу", "нет", "да", "на", "по", "за", "из", "от", "до",
    "со", "во", "не", "ни", "ли", "бы", "же", "у", "к", "с", "в", "о", "и", "а",
    "но", "от", "об", "the", "and", "for", "with", "how", "can", "you", "are",
})

SUFFIXES = (
    "иями", "ями", "ами", "ения", "ению", "ением", "ания", "анию", "анием",
    "ость", "ение", "ание", "ться", "ются", "ится", "атся", "ыми", "ими",
    "его", "ого", "ому", "ему", "ать", "ять", "ить", "ыть", "еть", "уть",
    "ует", "юет", "ов", "ев", "ей", "ам", "ям", "ах", "ях", "ия", "ие",
    "ий", "ый", "ой", "ая", "ое", "ые", "ом", "ем", "ую", "юю", "у", "ю",
    "а", "я", "е", "и", "ы", "о",
)

SYNONYMS = {
    "верн": "возврат",
    "денег": "средств",
    "деньг": "средств",
    "деньги": "средств",
    "денежн": "средств",
    "оплат": "плат",
    "оплач": "плат",
    "заплат": "плат",
    "платеж": "плат",
    "обуч": "обучен",
    "учеб": "обучен",
    "учит": "обучен",
    "учи": "обучен",
    "заняти": "урок",
    "лекц": "урок",
    "видео": "плеер",
    "больничн": "болезн",
    "забол": "болезн",
    "дз": "домашн",
    "задан": "домашн",
    "доступ": "вход",
    "войт": "вход",
    "логин": "вход",
    "парол": "вход",
    "сброс": "восстанов",
    "замороз": "замороз",
    "перенос": "замороз",
    "пауза": "замороз",
    "перерыв": "замороз",
    "повтор": "дубл",
    "задво": "дубл",
    "вычет": "налог",
    "ндфл": "налог",
}

TOKEN_RE = re.compile(r"[a-zа-яё0-9]+", re.IGNORECASE)
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
NUMBER_RE = re.compile(r"\b\d+(?:[.,]\d+)?\b")

MIN_CONFIDENCE = 38
MIN_COVERAGE = 0.45
DEFAULT_TOP_K = 3


def normalize_stem(raw_word: str) -> str:
    """Normalize Russian/English word to a compact comparable stem."""
    word = raw_word.lower().replace("ё", "е").strip()
    if len(word) <= 3:
        return SYNONYMS.get(word, word)

    stem = word
    for suffix in SUFFIXES:
        if stem.endswith(suffix) and len(stem) - len(suffix) >= 3:
            stem = stem[: -len(suffix)]
            break

    for prefix, canonical in SYNONYMS.items():
        if stem.startswith(prefix):
            return canonical
    return stem


def tokenize(text: str) -> list[str]:
    """Extract normalized meaningful tokens from arbitrary text."""
    tokens: list[str] = []
    for match in TOKEN_RE.findall(text or ""):
        lowered = match.lower().replace("ё", "е")
        if len(lowered) < 2 or lowered in STOPWORDS:
            continue
        tokens.append(normalize_stem(lowered))
    return tokens


@dataclass
class KBSection:
    """Single knowledge-base article or section."""

    id: str
    section: str
    title: str
    content: str
    tokens: list[str] = field(default_factory=list)
    title_tokens: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        self.title_tokens = set(tokenize(f"{self.section} {self.title}"))
        self.tokens = tokenize(f"{self.section} {self.title} {self.content}")


@dataclass
class RetrievedMatch:
    """Scored search hit with matched terms for transparent citations."""

    section: KBSection
    confidence: int
    coverage: float
    raw_score: float
    matched_terms: list[str]
    excerpt: str


class KnowledgeBaseIndex:
    """BM25-inspired grounded retrieval index over KB sections."""

    def __init__(self, sections: list[dict[str, str]]) -> None:
        self.sections = [
            KBSection(
                id=str(item.get("id") or f"sec-{idx + 1}"),
                section=str(item.get("section") or f"Раздел {idx + 1}"),
                title=str(item.get("title") or "Без заголовка"),
                content=str(item.get("content") or ""),
            )
            for idx, item in enumerate(sections)
            if str(item.get("content") or "").strip()
        ]
        self._doc_freq: dict[str, int] = {}
        self._avg_len = 1.0
        self._rebuild_stats()

    def _rebuild_stats(self) -> None:
        self._doc_freq.clear()
        if not self.sections:
            self._avg_len = 1.0
            return
        total_len = 0
        for sec in self.sections:
            total_len += len(sec.tokens)
            for tok in set(sec.tokens):
                self._doc_freq[tok] = self._doc_freq.get(tok, 0) + 1
        self._avg_len = max(1.0, total_len / len(self.sections))

    def search(self, query: str, top_k: int = DEFAULT_TOP_K) -> list[RetrievedMatch]:
        """Rank KB sections by relevance and return normalized confidence scores."""
        query_tokens = tokenize(query)
        if not query_tokens or not self.sections:
            return []

        unique_query = list(dict.fromkeys(query_tokens))
        num_docs = len(self.sections)
        k1 = 1.4
        b = 0.65

        scored: list[tuple[float, KBSection, list[str]]] = []
        for sec in self.sections:
            if not sec.tokens:
                continue
            tf_map: dict[str, int] = {}
            for tok in sec.tokens:
                tf_map[tok] = tf_map.get(tok, 0) + 1

            doc_len = len(sec.tokens)
            score = 0.0
            matched: list[str] = []

            for qtok in unique_query:
                tf = tf_map.get(qtok, 0)
                if tf == 0:
                    continue
                matched.append(qtok)
                df = self._doc_freq.get(qtok, 1)
                idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
                tf_norm = (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * (doc_len / self._avg_len)))
                title_boost = 1.65 if qtok in sec.title_tokens else 1.0
                score += idf * tf_norm * title_boost

            if not matched:
                continue

            coverage = len(matched) / len(unique_query)
            score *= 0.65 + 0.75 * coverage
            scored.append((score, sec, matched))

        scored.sort(key=lambda item: item[0], reverse=True)
        results: list[RetrievedMatch] = []
        for raw_score, sec, matched in scored[:top_k]:
            coverage = len(matched) / len(unique_query)
            confidence = min(99, max(5, round((raw_score / (raw_score + 2.2)) * 45 + coverage * 55)))
            excerpt = extract_best_excerpt(sec.content, set(matched))
            results.append(
                RetrievedMatch(
                    section=sec,
                    confidence=confidence,
                    coverage=round(coverage, 2),
                    raw_score=round(raw_score, 3),
                    matched_terms=matched,
                    excerpt=excerpt,
                )
            )
        return results


def extract_best_excerpt(content: str, matched_stems: set[str], max_sentences: int = 2) -> str:
    """Pick the most relevant sentences from a KB section for citation display."""
    sentences = [s.strip() for s in SENTENCE_SPLIT_RE.split(content.strip()) if s.strip()]
    if len(sentences) <= max_sentences:
        return content.strip()

    ranked: list[tuple[int, int, str]] = []
    for idx, sent in enumerate(sentences):
        sent_stems = set(tokenize(sent))
        overlap = len(sent_stems & matched_stems)
        ranked.append((overlap, -idx, sent))

    ranked.sort(reverse=True)
    chosen = sorted(ranked[:max_sentences], key=lambda item: -item[1])
    return " ".join(item[2] for item in chosen)


def verify_numbers_grounded(answer_text: str, source_texts: list[str]) -> bool:
    """Verify every numeric figure in a generated answer appears in retrieved sources."""
    answer_nums = set(NUMBER_RE.findall(answer_text))
    if not answer_nums:
        return True
    combined_source = " ".join(source_texts)
    source_nums = set(NUMBER_RE.findall(combined_source))
    return answer_nums.issubset(source_nums)


def call_openai_compatible_llm(
    question: str,
    matches: list[RetrievedMatch],
    llm_base_url: str,
    llm_model: str,
    llm_api_key: str = "",
) -> str | None:
    """Optionally synthesize a natural answer via a local or cloud OpenAI-compatible API."""
    base = llm_base_url.rstrip("/")
    if not base.endswith("/v1"):
        endpoint = f"{base}/v1/chat/completions"
    else:
        endpoint = f"{base}/chat/completions"

    context_blocks = "\n\n".join(
        f"[{m.section.section} — {m.section.title}]\n{m.section.content}"
        for m in matches
    )
    payload = {
        "model": llm_model,
        "temperature": 0.1,
        "max_tokens": 450,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Ты строгий ассистент поддержки по базе знаний. Отвечай на русском языке "
                    "исключительно на основе приведённых фрагментов документов. Не выдумывай цифры, "
                    "сроки и условия, которых нет в тексте. В конце укажи использованный раздел."
                ),
            },
            {
                "role": "user",
                "content": f"ФРАГМЕНТЫ БАЗЫ ЗНАНИЙ:\n{context_blocks}\n\nВОПРОС:\n{question}",
            },
        ],
    }

    headers = {"Content-Type": "application/json"}
    if llm_api_key.strip():
        headers["Authorization"] = f"Bearer {llm_api_key.strip()}"

    req = url_request.Request(
        endpoint,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with url_request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        choices = data.get("choices") or []
        if not choices:
            return None
        content = (choices[0].get("message") or {}).get("content", "").strip()
        return content or None
    except (url_error.URLError, TimeoutError, ValueError, KeyError):
        return None


def answer_question(
    index: KnowledgeBaseIndex,
    question: str,
    min_confidence: int = MIN_CONFIDENCE,
    llm_config: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Answer a question strictly grounded in KB sections or escalate when missing."""
    cleaned_q = (question or "").strip()
    if not cleaned_q:
        return {
            "status": "escalate",
            "confidence": 0,
            "answer": "Введите вопрос, чтобы проверить ответ по базе знаний.",
            "mode": "strict-kb",
            "grounding_verified": True,
            "citations": [],
        }

    matches = index.search(cleaned_q, top_k=DEFAULT_TOP_K)
    top = matches[0] if matches else None
    has_grounding = (
        top is not None
        and top.confidence >= min_confidence
        and (top.coverage >= MIN_COVERAGE or len(top.matched_terms) >= 2)
    )
    if not has_grounding:
        return {
            "status": "escalate",
            "confidence": matches[0].confidence if matches else 0,
            "answer": (
                "В базе знаний нет подтверждённого ответа на этот вопрос. "
                "Чтобы не выдумывать условия, запрос передан оператору и записан в пробелы БЗ."
            ),
            "mode": "strict-kb",
            "grounding_verified": True,
            "citations": [
                {
                    "id": m.section.id,
                    "section": m.section.section,
                    "title": m.section.title,
                    "excerpt": m.excerpt,
                    "confidence": m.confidence,
                    "matched_terms": m.matched_terms,
                }
                for m in matches[:1]
            ],
        }

    top_matches = [m for m in matches if m.confidence >= min_confidence - 5][:2] or matches[:1]
    strict_answer = top_matches[0].excerpt
    if len(top_matches) > 1 and top_matches[1].confidence >= top_matches[0].confidence - 15:
        strict_answer = f"{top_matches[0].excerpt}\n\nДополнительно ({top_matches[1].section.section}): {top_matches[1].excerpt}"

    final_answer = strict_answer
    mode = "strict-kb"
    grounding_verified = True

    if llm_config and llm_config.get("base_url") and llm_config.get("model"):
        llm_text = call_openai_compatible_llm(
            question=cleaned_q,
            matches=top_matches,
            llm_base_url=llm_config["base_url"],
            llm_model=llm_config["model"],
            llm_api_key=llm_config.get("api_key", ""),
        )
        if llm_text:
            source_texts = [m.section.content for m in top_matches]
            grounding_verified = verify_numbers_grounded(llm_text, source_texts)
            final_answer = llm_text
            mode = "llm-grounded"

    return {
        "status": "answered",
        "confidence": top_matches[0].confidence,
        "answer": final_answer,
        "mode": mode,
        "grounding_verified": grounding_verified,
        "citations": [
            {
                "id": m.section.id,
                "section": m.section.section,
                "title": m.section.title,
                "excerpt": m.excerpt,
                "confidence": m.confidence,
                "matched_terms": m.matched_terms,
            }
            for m in top_matches
        ],
    }


def load_presets_file(presets_path: Path) -> list[dict[str, Any]]:
    """Load shared KB presets JSON."""
    data = json.loads(presets_path.read_text(encoding="utf-8"))
    return list(data.get("presets") or [])
