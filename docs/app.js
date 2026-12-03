(() => {
  "use strict";

  const STOPWORDS = new Set([
    "как", "что", "где", "когда", "куда", "почему", "зачем", "какой", "какая",
    "какое", "какие", "сколько", "кто", "чей", "или", "либо", "для", "при",
    "без", "над", "под", "про", "это", "мне", "меня", "вам", "вас", "нам",
    "нас", "можно", "нельзя", "если", "есть", "быть", "уже", "все", "всё",
    "еще", "ещё", "только", "даже", "также", "тоже", "чтобы", "будет", "может",
    "нужно", "надо", "хочу", "нет", "да", "на", "по", "за", "из", "от", "до",
    "со", "во", "не", "ни", "ли", "бы", "же", "у", "к", "с", "в", "о", "и", "а",
    "но", "об", "the", "and", "for", "with", "how", "can", "you", "are"
  ]);

  const SUFFIXES = [
    "иями", "ями", "ами", "ения", "ению", "ением", "ания", "анию", "анием",
    "ость", "ение", "ание", "ться", "ются", "ится", "атся", "ыми", "ими",
    "его", "ого", "ому", "ему", "ать", "ять", "ить", "ыть", "еть", "уть",
    "ует", "юет", "ов", "ев", "ей", "ам", "ям", "ах", "ях", "ия", "ие",
    "ий", "ый", "ой", "ая", "ое", "ые", "ом", "ем", "ую", "юю", "у", "ю",
    "а", "я", "е", "и", "ы", "о"
  ];

  const SYNONYMS = {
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
    "ндфл": "налог"
  };

  const MIN_CONFIDENCE = 38;
  const MIN_COVERAGE = 0.45;
  const TOUR_SEEN_KEY = "knowledge_desk_tour_seen_v1";
  const LLM_SETTINGS_KEY = "knowledge_desk_llm_v1";

  const state = {
    presets: [],
    activePresetId: "school",
    sections: [],
    history: [],
    citedSectionId: null,
    pendingGapQuestion: "",
    tourStepIndex: -1
  };

  const els = {
    presetSelect: document.getElementById("presetSelect"),
    btnStartTour: document.getElementById("btnStartTour"),
    btnQuickTourInline: document.getElementById("btnQuickTourInline"),
    btnToggleSettings: document.getElementById("btnToggleSettings"),
    llmStatusDot: document.getElementById("llmStatusDot"),
    btnResetDemo: document.getElementById("btnResetDemo"),
    settingsDrawer: document.getElementById("settingsDrawer"),
    btnCloseSettings: document.getElementById("btnCloseSettings"),
    btnDoneSettings: document.getElementById("btnDoneSettings"),
    btnPresetOffline: document.getElementById("btnPresetOffline"),
    btnPresetJan: document.getElementById("btnPresetJan"),
    btnPresetLmStudio: document.getElementById("btnPresetLmStudio"),
    btnPresetCloud: document.getElementById("btnPresetCloud"),
    engineMode: document.getElementById("engineMode"),
    backendUrlWrap: document.getElementById("backendUrlWrap"),
    backendUrl: document.getElementById("backendUrl"),
    llmFieldsWrap: document.getElementById("llmFieldsWrap"),
    llmModel: document.getElementById("llmModel"),
    llmApiKey: document.getElementById("llmApiKey"),
    rememberLlmSettings: document.getElementById("rememberLlmSettings"),
    llmTestStatus: document.getElementById("llmTestStatus"),
    btnTestLlm: document.getElementById("btnTestLlm"),
    panelKb: document.getElementById("panelKb"),
    kbMeta: document.getElementById("kbMeta"),
    kbFileInput: document.getElementById("kbFileInput"),
    btnAddArticle: document.getElementById("btnAddArticle"),
    kbFilterInput: document.getElementById("kbFilterInput"),
    customKbBanner: document.getElementById("customKbBanner"),
    customTextInput: document.getElementById("customTextInput"),
    btnApplyCustomText: document.getElementById("btnApplyCustomText"),
    kbList: document.getElementById("kbList"),
    panelChat: document.getElementById("panelChat"),
    activeModeBadge: document.getElementById("activeModeBadge"),
    btnClearChat: document.getElementById("btnClearChat"),
    sampleWrap: document.getElementById("sampleWrap"),
    sampleChips: document.getElementById("sampleChips"),
    chatMessages: document.getElementById("chatMessages"),
    chatForm: document.getElementById("chatForm"),
    questionInput: document.getElementById("questionInput"),
    panelAnalytics: document.getElementById("panelAnalytics"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    kpiTotal: document.getElementById("kpiTotal"),
    kpiRate: document.getElementById("kpiRate"),
    kpiConf: document.getElementById("kpiConf"),
    kpiGaps: document.getElementById("kpiGaps"),
    gapsBlock: document.getElementById("gapsBlock"),
    gapsList: document.getElementById("gapsList"),
    topicsList: document.getElementById("topicsList"),
    articleModal: document.getElementById("articleModal"),
    btnCloseModal: document.getElementById("btnCloseModal"),
    btnCancelModal: document.getElementById("btnCancelModal"),
    articleForm: document.getElementById("articleForm"),
    newSectionName: document.getElementById("newSectionName"),
    newArticleTitle: document.getElementById("newArticleTitle"),
    newArticleContent: document.getElementById("newArticleContent"),
    tourBackdrop: document.getElementById("tourBackdrop"),
    tourHole: document.getElementById("tourHole"),
    tourPopover: document.getElementById("tourPopover"),
    tourPopStep: document.getElementById("tourPopStep"),
    tourPopClose: document.getElementById("tourPopClose"),
    tourPopTitle: document.getElementById("tourPopTitle"),
    tourPopDesc: document.getElementById("tourPopDesc"),
    tourPopTry: document.getElementById("tourPopTry"),
    tourPopPrev: document.getElementById("tourPopPrev"),
    tourPopNext: document.getElementById("tourPopNext"),
    floatingTooltip: document.getElementById("floatingTooltip")
  };

  function normalizeStem(rawWord) {
    const word = rawWord.toLowerCase().replace(/ё/g, "е").trim();
    if (word.length <= 3) return SYNONYMS[word] || word;

    let stem = word;
    for (const suffix of SUFFIXES) {
      if (stem.endsWith(suffix) && stem.length - suffix.length >= 3) {
        stem = stem.slice(0, stem.length - suffix.length);
        break;
      }
    }
    for (const [prefix, canonical] of Object.entries(SYNONYMS)) {
      if (stem.startsWith(prefix)) return canonical;
    }
    return stem;
  }

  function tokenize(text) {
    const matches = (text || "").match(/[a-zа-яё0-9]+/gi) || [];
    const tokens = [];
    for (const raw of matches) {
      const lowered = raw.toLowerCase().replace(/ё/g, "е");
      if (lowered.length < 2 || STOPWORDS.has(lowered)) continue;
      tokens.push(normalizeStem(lowered));
    }
    return tokens;
  }

  function extractBestExcerpt(content, matchedSet, maxSentences = 2) {
    const sentences = (content || "")
      .trim()
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(Boolean);
    if (sentences.length <= maxSentences) return (content || "").trim();

    const ranked = sentences.map((sent, idx) => {
      const stems = new Set(tokenize(sent));
      let overlap = 0;
      for (const st of stems) {
        if (matchedSet.has(st)) overlap += 1;
      }
      return { overlap, idx, sent };
    });
    ranked.sort((a, b) => (b.overlap - a.overlap) || (a.idx - b.idx));
    return ranked
      .slice(0, maxSentences)
      .sort((a, b) => a.idx - b.idx)
      .map(item => item.sent)
      .join(" ");
  }

  function searchLocalKB(sections, question) {
    const queryTokens = tokenize(question);
    if (!queryTokens.length || !sections.length) return [];
    const uniqueQuery = Array.from(new Set(queryTokens));

    const docs = sections.map(sec => ({
      sec,
      titleSet: new Set(tokenize(`${sec.section} ${sec.title}`)),
      tokens: tokenize(`${sec.section} ${sec.title} ${sec.content}`)
    }));

    const df = {};
    let totalLen = 0;
    for (const doc of docs) {
      totalLen += doc.tokens.length;
      for (const tok of new Set(doc.tokens)) {
        df[tok] = (df[tok] || 0) + 1;
      }
    }
    const avgLen = Math.max(1, totalLen / docs.length);
    const numDocs = docs.length;
    const k1 = 1.4;
    const b = 0.65;

    const scored = [];
    for (const doc of docs) {
      if (!doc.tokens.length) continue;
      const tfMap = {};
      for (const tok of doc.tokens) tfMap[tok] = (tfMap[tok] || 0) + 1;

      let score = 0;
      const matched = [];
      for (const qtok of uniqueQuery) {
        const tf = tfMap[qtok] || 0;
        if (!tf) continue;
        matched.push(qtok);
        const docFreq = df[qtok] || 1;
        const idf = Math.log(1 + (numDocs - docFreq + 0.5) / (docFreq + 0.5));
        const tfNorm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.tokens.length / avgLen)));
        const titleBoost = doc.titleSet.has(qtok) ? 1.65 : 1.0;
        score += idf * tfNorm * titleBoost;
      }
      if (!matched.length) continue;
      const coverage = matched.length / uniqueQuery.length;
      score *= 0.65 + 0.75 * coverage;
      scored.push({ score, sec: doc.sec, matched, coverage });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 3).map(item => {
      const confidence = Math.min(
        99,
        Math.max(5, Math.round((item.score / (item.score + 2.2)) * 45 + item.coverage * 55))
      );
      return {
        id: item.sec.id,
        section: item.sec.section,
        title: item.sec.title,
        content: item.sec.content,
        excerpt: extractBestExcerpt(item.sec.content, new Set(item.matched)),
        confidence,
        coverage: item.coverage,
        matched_terms: item.matched
      };
    });
  }

  function verifyNumbersGrounded(answerText, sourceTexts) {
    const ansNums = (answerText || "").match(/\b\d+(?:[.,]\d+)?\b/g) || [];
    if (!ansNums.length) return true;
    const srcNums = new Set((sourceTexts.join(" ").match(/\b\d+(?:[.,]\d+)?\b/g)) || []);
    return ansNums.every(n => srcNums.has(n));
  }

  async function callOpenAiDirect(question, matches) {
    const base = els.backendUrl.value.trim().replace(/\/+$/, "");
    const endpoint = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    const contextBlocks = matches
      .map(m => `[${m.section} — ${m.title}]\n${m.content}`)
      .join("\n\n");

    const headers = { "Content-Type": "application/json" };
    const apiKey = els.llmApiKey.value.trim();
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

    const resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: els.llmModel.value.trim() || "qwen3.5-9b",
        temperature: 0.1,
        max_tokens: 450,
        messages: [
          {
            role: "system",
            content: "Ты строгий ассистент поддержки по базе знаний. Отвечай на русском языке строго по приведённым фрагментам. Не выдумывай цифры и условия."
          },
          {
            role: "user",
            content: `ФРАГМЕНТЫ БАЗЫ:\n${contextBlocks}\n\nВОПРОС:\n${question}`
          }
        ]
      })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    return content || null;
  }

  async function resolveQuestion(question) {
    const mode = els.engineMode.value;
    if (mode === "backend") {
      const base = els.backendUrl.value.trim().replace(/\/+$/, "");
      const resp = await fetch(`${base}/api/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, sections: state.sections })
      });
      if (!resp.ok) throw new Error(`Backend HTTP ${resp.status}`);
      return await resp.json();
    }

    const matches = searchLocalKB(state.sections, question);
    const top = matches[0] || null;
    const hasGrounding = Boolean(
      top && top.confidence >= MIN_CONFIDENCE && (top.coverage >= MIN_COVERAGE || top.matched_terms.length >= 2)
    );
    if (!hasGrounding) {
      return {
        status: "escalate",
        confidence: matches.length ? matches[0].confidence : 0,
        answer: "В документах компании нет ответа на этот вопрос. Чтобы не выдумывать условия, запрос передан оператору и записан справа в пробелы базы знаний.",
        mode: "strict-kb",
        grounding_verified: true,
        citations: matches.slice(0, 1)
      };
    }

    const topMatches = matches.filter(m => m.confidence >= MIN_CONFIDENCE - 5).slice(0, 2);
    const picked = topMatches.length ? topMatches : matches.slice(0, 1);
    let finalAnswer = picked[0].excerpt;
    if (picked.length > 1 && picked[1].confidence >= picked[0].confidence - 15) {
      finalAnswer += `\n\nДополнительно (${picked[1].section}): ${picked[1].excerpt}`;
    }

    let usedMode = "strict-kb";
    let groundingVerified = true;
    if (mode === "openai") {
      const llmReply = await callOpenAiDirect(question, picked);
      if (llmReply) {
        groundingVerified = verifyNumbersGrounded(llmReply, picked.map(m => m.content));
        finalAnswer = llmReply;
        usedMode = "llm-grounded";
      }
    }

    return {
      status: "answered",
      confidence: picked[0].confidence,
      answer: finalAnswer,
      mode: usedMode,
      grounding_verified: groundingVerified,
      citations: picked
    };
  }

  function renderKB() {
    const filter = els.kbFilterInput.value.trim().toLowerCase();
    const visible = state.sections.filter(sec => {
      if (!filter) return true;
      return `${sec.section} ${sec.title} ${sec.content}`.toLowerCase().includes(filter);
    });

    els.kbMeta.textContent = `${state.sections.length} разделов`;
    els.kbList.innerHTML = "";
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty-hint";
      empty.textContent = "Нет статей по фильтру. Нажмите «+ Статья» или загрузите файл.";
      els.kbList.appendChild(empty);
      return;
    }

    for (const sec of visible) {
      const card = document.createElement("div");
      card.className = "kb-card";
      card.dataset.secId = sec.id;
      if (state.citedSectionId === sec.id) {
        card.classList.add("cited", "expanded");
      }

      const secLabel = document.createElement("div");
      secLabel.className = "kb-card-section";
      secLabel.textContent = sec.section;

      const title = document.createElement("div");
      title.className = "kb-card-title";
      title.textContent = sec.title;

      const body = document.createElement("div");
      body.className = "kb-card-content";
      body.textContent = sec.content;

      card.append(secLabel, title, body);
      card.addEventListener("click", () => card.classList.toggle("expanded"));
      els.kbList.appendChild(card);
    }
  }

  function highlightCitation(secId) {
    state.citedSectionId = secId;
    renderKB();
    const target = els.kbList.querySelector(`[data-sec-id="${CSS.escape(secId)}"]`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function renderSamples(questions) {
    els.sampleChips.innerHTML = "";
    for (const q of questions || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = q;
      btn.addEventListener("click", () => submitQuestion(q));
      els.sampleChips.appendChild(btn);
    }
  }

  function renderChatEmptyState() {
    els.chatMessages.innerHTML = "";
    const box = document.createElement("div");
    box.className = "chat-empty-state";
    const strong = document.createElement("strong");
    strong.textContent = "Чат чист — выберите пример снизу или напишите свой вопрос";
    const p = document.createElement("p");
    p.textContent = "Помощник проверит документы слева, покажет цитату-источник или честно позовёт человека, если ответа нет в базе.";
    box.append(strong, p);
    els.chatMessages.appendChild(box);
  }

  function clearChatMessagesOnly() {
    state.citedSectionId = null;
    renderKB();
    renderChatEmptyState();
  }

  function appendUserMessage(text) {
    const empty = els.chatMessages.querySelector(".chat-empty-state");
    if (empty) empty.remove();

    const bubble = document.createElement("div");
    bubble.className = "msg msg-user";
    bubble.textContent = text;
    els.chatMessages.appendChild(bubble);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  function appendBotMessage(result, askedQuestion) {
    const wrap = document.createElement("div");
    wrap.className = "msg msg-bot";

    const meta = document.createElement("div");
    meta.className = "msg-meta";

    const badge = document.createElement("span");
    const isAnswered = result.status === "answered";
    badge.className = `badge ${isAnswered ? "badge-green" : "badge-amber"}`;
    badge.textContent = isAnswered
      ? `Найдено в базе · ${result.confidence}%`
      : `Нет в документах (${result.confidence}%) → передано человеку`;

    const modeTag = document.createElement("span");
    modeTag.className = "muted-small";
    if (result.mode === "llm-grounded") {
      modeTag.textContent = result.grounding_verified
        ? "Нейросеть · цифры сверены с БЗ"
        : "Нейросеть · проверьте цифры";
    } else {
      modeTag.textContent = "Ответ строго по документам";
    }
    meta.append(badge, modeTag);

    const ans = document.createElement("div");
    ans.className = "msg-answer";
    ans.textContent = result.answer;

    wrap.append(meta, ans);

    const actionsRow = document.createElement("div");
    actionsRow.className = "msg-actions-row";

    if (result.citations && result.citations.length) {
      const excerptBox = document.createElement("div");
      excerptBox.className = "citation-excerpt-box hidden";

      result.citations.forEach((cit, idx) => {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "cite-pill";
        pill.textContent = `[${idx + 1}] ${cit.section}`;
        pill.title = "Нажмите, чтобы показать цитату и подсветить документ слева";
        pill.addEventListener("click", () => {
          highlightCitation(cit.id);
          excerptBox.innerHTML = "";
          const head = document.createElement("strong");
          head.textContent = `${cit.section} — ${cit.title}: `;
          const textNode = document.createTextNode(cit.excerpt);
          excerptBox.append(head, textNode);
          if (cit.matched_terms && cit.matched_terms.length) {
            const termsRow = document.createElement("div");
            termsRow.className = "terms-row";
            for (const term of cit.matched_terms) {
              const t = document.createElement("span");
              t.className = "term-pill";
              t.textContent = term;
              termsRow.appendChild(t);
            }
            excerptBox.appendChild(termsRow);
          }
          excerptBox.classList.toggle("hidden");
        });
        actionsRow.appendChild(pill);
      });

      const handoff = document.createElement("button");
      handoff.type = "button";
      handoff.className = "link-btn";
      handoff.textContent = "Позвать оператора";
      handoff.addEventListener("click", () => {
        handoff.textContent = "Передано оператору ✓";
        handoff.disabled = true;
      });
      actionsRow.appendChild(handoff);

      wrap.appendChild(actionsRow);
      wrap.appendChild(excerptBox);
    } else if (!isAnswered) {
      const handoff = document.createElement("button");
      handoff.type = "button";
      handoff.className = "btn btn-sm btn-outline";
      handoff.textContent = "Связаться с оператором";
      handoff.addEventListener("click", () => {
        handoff.textContent = "Передано оператору ✓";
        handoff.disabled = true;
      });
      actionsRow.appendChild(handoff);
      wrap.appendChild(actionsRow);
    }

    els.chatMessages.appendChild(wrap);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  function renderAnalytics() {
    const total = state.history.length;
    const answered = state.history.filter(h => h.status === "answered");
    const gaps = state.history.filter(h => h.status === "escalate");

    els.kpiTotal.textContent = String(total);
    els.kpiRate.textContent = total ? `${Math.round((answered.length * 100) / total)}%` : "0%";
    const avgConf = total
      ? Math.round(state.history.reduce((sum, h) => sum + h.confidence, 0) / total)
      : 0;
    els.kpiConf.textContent = `${avgConf}%`;
    els.kpiGaps.textContent = String(gaps.length);

    els.gapsList.innerHTML = "";
    if (!gaps.length) {
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = "Пока всё найдено в документах. Попробуйте спросить про «кампус на Луне».";
      els.gapsList.appendChild(hint);
    } else {
      for (const gap of gaps) {
        const item = document.createElement("div");
        item.className = "gap-item";
        const qText = document.createElement("span");
        qText.textContent = gap.question;

        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-sm btn-primary";
        addBtn.textContent = "+ Добавить ответ";
        addBtn.addEventListener("click", () => openArticleModal(gap.question));

        item.append(qText, addBtn);
        els.gapsList.appendChild(item);
      }
    }

    const counts = {};
    for (const h of answered) {
      if (!h.section) continue;
      counts[h.section] = (counts[h.section] || 0) + 1;
    }
    const sortedTopics = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    els.topicsList.innerHTML = "";
    if (!sortedTopics.length) {
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = "Здесь появятся популярные темы после первых вопросов.";
      els.topicsList.appendChild(hint);
    } else {
      for (const [secName, count] of sortedTopics) {
        const row = document.createElement("div");
        row.className = "topic-row";
        const label = document.createElement("span");
        label.textContent = secName;
        const val = document.createElement("strong");
        val.textContent = `${count}`;
        row.append(label, val);
        els.topicsList.appendChild(row);
      }
    }
  }

  async function submitQuestion(rawQuestion) {
    const question = (rawQuestion || "").trim();
    if (!question) return;
    els.questionInput.value = "";
    appendUserMessage(question);

    try {
      const result = await resolveQuestion(question);
      if (result.citations && result.citations.length && result.status === "answered") {
        highlightCitation(result.citations[0].id);
      }
      state.history.push({
        question,
        status: result.status,
        confidence: result.confidence,
        section: result.citations?.[0]?.section || null
      });
      appendBotMessage(result, question);
      renderAnalytics();
    } catch (err) {
      appendBotMessage({
        status: "escalate",
        confidence: 0,
        answer: `Не удалось подключиться к внешнему API (${err.message}). Переключите в настройках режим на «Автономный поиск».`,
        mode: "strict-kb",
        grounding_verified: true,
        citations: []
      }, question);
    }
  }

  function applyPreset(presetId) {
    state.activePresetId = presetId;
    state.citedSectionId = null;
    state.history = [];
    state.pendingGapQuestion = "";

    if (presetId === "custom") {
      els.customKbBanner.classList.remove("hidden");
      state.sections = [];
      renderKB();
      renderSamples([]);
      renderChatEmptyState();
      renderAnalytics();
      return;
    }

    els.customKbBanner.classList.add("hidden");
    const preset = state.presets.find(p => p.id === presetId) || state.presets[0];
    state.sections = preset ? preset.sections.map(s => ({ ...s })) : [];
    renderKB();
    renderSamples(preset ? preset.sample_questions : []);
    renderChatEmptyState();
    renderAnalytics();
  }

  function parsePlainTextIntoSections(text) {
    const blocks = text
      .split(/\r?\n\s*\r?\n/)
      .map(b => b.trim())
      .filter(b => b.length >= 10);
    return blocks.map((block, idx) => {
      const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const firstLine = lines[0].replace(/^#+\s*/, "");
      const hasBody = lines.length > 1;
      return {
        id: `custom-${Date.now()}-${idx + 1}`,
        section: `Фрагмент ${idx + 1}`,
        title: hasBody ? firstLine.slice(0, 90) : `Правило #${idx + 1}`,
        content: hasBody ? lines.slice(1).join(" ") : block
      };
    });
  }

  function openArticleModal(prefillTitle = "") {
    state.pendingGapQuestion = prefillTitle;
    els.newSectionName.value = `Раздел ${state.sections.length + 1} · Новое правило`;
    els.newArticleTitle.value = prefillTitle;
    els.newArticleContent.value = "";
    els.articleModal.classList.remove("hidden");
    els.newArticleContent.focus();
  }

  function closeArticleModal() {
    els.articleModal.classList.add("hidden");
  }

  function exportCsvReport() {
    const header = ["Вопрос", "Статус", "Совпадение_%", "Раздел"];
    const rows = state.history.map(item => [
      `"${(item.question || "").replace(/"/g, '""')}"`,
      item.status === "answered" ? "Решено по базе" : "Передано человеку",
      String(item.confidence),
      `"${(item.section || "—").replace(/"/g, '""')}"`
    ]);
    const csv = "\uFEFF" + [header.join(";"), ...rows.map(r => r.join(";"))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "knowledge-desk-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  /* --- Interactive Floating Spotlight Tour --- */
  function getTourSteps() {
    return [
      {
        getElement: () => els.panelKb,
        title: "1. База правил компании",
        desc: "Здесь лежат инструкции и FAQ компании. Нажмите на любую карточку, чтобы прочитать, или загрузите свой .txt / .md файл.",
        tryLabel: null
      },
      {
        getElement: () => els.sampleWrap,
        title: "2. Ответ с цитатой в 1 клик",
        desc: "Нажмите на готовый вопрос про возврат денег — бот найдёт нужный пункт и покажет кликабельную ссылку на источник.",
        tryLabel: "Нажать за меня",
        onTry: () => {
          const first = els.sampleChips.querySelector(".chip");
          if (first) submitQuestion(first.textContent);
          setTimeout(() => goToTourStep(2), 250);
        }
      },
      {
        getElement: () => {
          const chips = els.sampleChips.querySelectorAll(".chip");
          return chips.length ? chips[chips.length - 1] : els.sampleWrap;
        },
        title: "3. Защита от выдумок",
        desc: "Если спросить то, чего нет в документах (напр. «кампус на Луне»), бот не станет врать — передаст человеку и запишет пробел.",
        tryLabel: "Проверить Луну",
        onTry: () => {
          const chips = els.sampleChips.querySelectorAll(".chip");
          const last = chips[chips.length - 1];
          if (last) submitQuestion(last.textContent);
          setTimeout(() => goToTourStep(3), 250);
        }
      },
      {
        getElement: () => els.gapsBlock,
        title: "4. Панель оператора: закрытие пробелов",
        desc: "Эта колонка для сотрудника компании (клиент её не видит). Вопросы без ответа попадают сюда — нажмите «+ Добавить ответ», и бот выучит новое правило.",
        tryLabel: null
      },
      {
        getElement: () => els.btnToggleSettings,
        title: "5. Своя нейросеть (по желанию)",
        desc: "Сейчас ответы ищутся автономно по документам. Нажмите кнопку настроек, чтобы подключить локальный Jan, LM Studio или свой API-ключ — цифры всё равно проверяются по базе.",
        tryLabel: "Подключить сейчас",
        onTry: () => {
          closeTour();
          els.settingsDrawer.classList.remove("hidden");
        }
      }
    ];
  }

  function positionTourStep() {
    if (state.tourStepIndex < 0) return;
    const steps = getTourSteps();
    const step = steps[state.tourStepIndex];
    const target = step?.getElement();
    if (!target) {
      closeTour();
      return;
    }

    target.scrollIntoView({ behavior: "auto", block: "nearest" });
    const rect = target.getBoundingClientRect();
    const pad = 6;
    els.tourHole.style.top = `${Math.max(4, rect.top - pad)}px`;
    els.tourHole.style.left = `${Math.max(4, rect.left - pad)}px`;
    els.tourHole.style.width = `${rect.width + pad * 2}px`;
    els.tourHole.style.height = `${rect.height + pad * 2}px`;

    const popRect = els.tourPopover.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 14;

    let top = rect.bottom + gap;
    let left = rect.left;

    if (rect.right + gap + popRect.width <= vw - 12 && rect.width < vw * 0.55) {
      left = rect.right + gap;
      top = Math.min(Math.max(12, rect.top), vh - popRect.height - 12);
    } else if (rect.left - gap - popRect.width >= 12 && rect.width < vw * 0.55) {
      left = rect.left - gap - popRect.width;
      top = Math.min(Math.max(12, rect.top), vh - popRect.height - 12);
    } else {
      if (top + popRect.height > vh - 12) {
        top = Math.max(12, rect.top - gap - popRect.height);
      }
      left = Math.min(Math.max(12, rect.left), vw - popRect.width - 12);
    }

    els.tourPopover.style.top = `${top}px`;
    els.tourPopover.style.left = `${left}px`;
  }

  function goToTourStep(idx) {
    const steps = getTourSteps();
    if (idx < 0 || idx >= steps.length) {
      closeTour();
      return;
    }
    state.tourStepIndex = idx;
    const step = steps[idx];

    els.tourBackdrop.classList.remove("hidden");
    els.tourPopover.classList.remove("hidden");
    els.tourPopStep.textContent = `Шаг ${idx + 1} из ${steps.length}`;
    els.tourPopTitle.textContent = step.title;
    els.tourPopDesc.textContent = step.desc;
    els.tourPopPrev.classList.toggle("hidden", idx === 0);
    els.tourPopNext.textContent = idx === steps.length - 1 ? "Готово" : "Далее";

    if (step.tryLabel && step.onTry) {
      els.tourPopTry.textContent = step.tryLabel;
      els.tourPopTry.classList.remove("hidden");
      els.tourPopTry.onclick = step.onTry;
    } else {
      els.tourPopTry.classList.add("hidden");
      els.tourPopTry.onclick = null;
    }

    requestAnimationFrame(positionTourStep);
  }

  function closeTour() {
    state.tourStepIndex = -1;
    els.tourBackdrop.classList.add("hidden");
    els.tourPopover.classList.add("hidden");
    try {
      localStorage.setItem(TOUR_SEEN_KEY, "1");
    } catch (_) { /* ignore storage errors */ }
  }

  /* --- Hover & Focus Floating Tooltips --- */
  function setupFloatingTooltips() {
    let activeTarget = null;

    function showTip(el) {
      const msg = el?.getAttribute("data-tip");
      if (!msg) return;
      activeTarget = el;
      els.floatingTooltip.textContent = msg;
      els.floatingTooltip.classList.remove("hidden");

      const rect = el.getBoundingClientRect();
      const tipRect = els.floatingTooltip.getBoundingClientRect();
      let top = rect.bottom + 8;
      if (top + tipRect.height > window.innerHeight - 10) {
        top = Math.max(8, rect.top - tipRect.height - 8);
      }
      const left = Math.min(
        Math.max(8, rect.left + rect.width / 2 - tipRect.width / 2),
        window.innerWidth - tipRect.width - 8
      );
      els.floatingTooltip.style.top = `${top}px`;
      els.floatingTooltip.style.left = `${left}px`;
    }

    function hideTip() {
      activeTarget = null;
      els.floatingTooltip.classList.add("hidden");
    }

    document.addEventListener("mouseover", e => {
      const target = e.target.closest("[data-tip]");
      if (target) showTip(target);
      else if (activeTarget) hideTip();
    });
    document.addEventListener("mouseout", e => {
      if (activeTarget && !activeTarget.contains(e.relatedTarget)) hideTip();
    });
    document.addEventListener("focusin", e => {
      const target = e.target.closest("[data-tip]");
      if (target) showTip(target);
    });
    document.addEventListener("focusout", () => hideTip());
  }

  function updateModeIndicator() {
    const mode = els.engineMode.value;
    els.backendUrlWrap.classList.toggle("hidden", mode === "browser");
    els.llmFieldsWrap.classList.toggle("hidden", mode !== "openai");
    els.llmStatusDot.classList.toggle("connected", mode !== "browser");

    els.activeModeBadge.classList.remove("badge-green", "badge-llm");
    [els.btnPresetOffline, els.btnPresetJan, els.btnPresetLmStudio, els.btnPresetCloud]
      .forEach(btn => btn?.classList.remove("active"));

    if (mode === "browser") {
      els.activeModeBadge.textContent = "По базе знаний";
      els.activeModeBadge.classList.add("badge-green");
      els.btnPresetOffline.classList.add("active");
    } else if (mode === "backend") {
      els.activeModeBadge.textContent = "Python-сервер";
      els.activeModeBadge.classList.add("badge-llm");
    } else {
      const urlVal = els.backendUrl.value;
      if (urlVal.includes("1337")) els.btnPresetJan.classList.add("active");
      else if (urlVal.includes("1234")) els.btnPresetLmStudio.classList.add("active");
      else els.btnPresetCloud.classList.add("active");
      const m = els.llmModel.value.trim();
      els.activeModeBadge.textContent = m ? `Нейросеть: ${m}` : "Своя нейросеть";
      els.activeModeBadge.classList.add("badge-llm");
    }
  }

  function saveLlmSettings() {
    try {
      if (!els.rememberLlmSettings.checked) {
        localStorage.removeItem(LLM_SETTINGS_KEY);
        return;
      }
      localStorage.setItem(LLM_SETTINGS_KEY, JSON.stringify({
        mode: els.engineMode.value,
        backendUrl: els.backendUrl.value.trim(),
        llmModel: els.llmModel.value.trim(),
        llmApiKey: els.llmApiKey.value
      }));
    } catch (_) { /* ignore storage errors */ }
  }

  function loadLlmSettings() {
    const params = new URLSearchParams(window.location.search);
    const urlBackend = (params.get("backend") || params.get("api") || "").trim();
    if (urlBackend) {
      els.engineMode.value = "backend";
      els.backendUrl.value = urlBackend;
      updateModeIndicator();
      return;
    }

    try {
      const raw = localStorage.getItem(LLM_SETTINGS_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.mode) els.engineMode.value = saved.mode;
        if (saved.backendUrl) els.backendUrl.value = saved.backendUrl;
        if (saved.llmModel) els.llmModel.value = saved.llmModel;
        if (saved.llmApiKey) els.llmApiKey.value = saved.llmApiKey;
      }
    } catch (_) { /* ignore */ }
    updateModeIndicator();
  }

  function applyLlmPreset(kind) {
    els.llmTestStatus.textContent = "";
    els.llmTestStatus.className = "muted-small";
    if (kind === "offline") {
      els.engineMode.value = "browser";
    } else if (kind === "jan") {
      els.engineMode.value = "openai";
      els.backendUrl.value = "http://localhost:1337/v1";
      els.llmModel.value = "qwen3.5-9b";
      els.llmApiKey.value = "";
    } else if (kind === "lmstudio") {
      els.engineMode.value = "openai";
      els.backendUrl.value = "http://localhost:1234/v1";
      els.llmModel.value = "qwen2.5-7b-instruct";
      els.llmApiKey.value = "";
    } else if (kind === "cloud") {
      els.engineMode.value = "openai";
      els.backendUrl.value = "https://openrouter.ai/api/v1";
      if (!els.llmModel.value.trim() || els.llmModel.value === "qwen3.5-9b") {
        els.llmModel.value = "openai/gpt-4o-mini";
      }
    }
    updateModeIndicator();
    saveLlmSettings();
  }

  async function testLlmConnection() {
    const mode = els.engineMode.value;
    if (mode === "browser") {
      els.llmTestStatus.className = "muted-small status-ok";
      els.llmTestStatus.textContent = "Автономный режим активен — внешние серверы не требуются.";
      return;
    }

    const base = els.backendUrl.value.trim().replace(/\/+$/, "");
    if (!base) {
      els.llmTestStatus.className = "muted-small status-err";
      els.llmTestStatus.textContent = "Укажите адрес сервера или API.";
      return;
    }

    els.llmTestStatus.className = "muted-small";
    els.llmTestStatus.textContent = "Проверяю связь...";

    try {
      const headers = {};
      const key = els.llmApiKey.value.trim();
      if (mode === "openai" && key) headers["Authorization"] = `Bearer ${key}`;

      const checkUrl = mode === "backend"
        ? `${base}/api/health`
        : `${base.endsWith("/v1") ? base : `${base}/v1`}/models`;

      const resp = await fetch(checkUrl, { method: "GET", headers });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      els.llmTestStatus.className = "muted-small status-ok";
      els.llmTestStatus.textContent = "Связь есть! Можно проверять вопросы в чате.";
      saveLlmSettings();
    } catch (err) {
      const isHttpsToLocal = window.location.protocol === "https:" && base.includes("http://localhost");
      els.llmTestStatus.className = "muted-small status-err";
      els.llmTestStatus.textContent = isHttpsToLocal
        ? `Нет доступа (${err.message}). Включите CORS в Jan/LM Studio или откройте через python -m backend.main.`
        : `Ошибка подключения: ${err.message}. Проверьте адрес и запуск сервера.`;
    }
  }

  function bindEvents() {
    els.presetSelect.addEventListener("change", () => applyPreset(els.presetSelect.value));
    els.btnResetDemo.addEventListener("click", () => applyPreset(els.presetSelect.value));
    els.btnClearChat.addEventListener("click", clearChatMessagesOnly);
    els.btnToggleSettings.addEventListener("click", () => els.settingsDrawer.classList.remove("hidden"));
    els.btnCloseSettings.addEventListener("click", () => els.settingsDrawer.classList.add("hidden"));
    els.btnDoneSettings.addEventListener("click", () => {
      saveLlmSettings();
      els.settingsDrawer.classList.add("hidden");
    });
    els.settingsDrawer.addEventListener("click", e => {
      if (e.target === els.settingsDrawer) els.settingsDrawer.classList.add("hidden");
    });
    els.btnStartTour.addEventListener("click", () => goToTourStep(0));
    els.btnQuickTourInline.addEventListener("click", () => goToTourStep(0));

    els.btnPresetOffline.addEventListener("click", () => applyLlmPreset("offline"));
    els.btnPresetJan.addEventListener("click", () => applyLlmPreset("jan"));
    els.btnPresetLmStudio.addEventListener("click", () => applyLlmPreset("lmstudio"));
    els.btnPresetCloud.addEventListener("click", () => applyLlmPreset("cloud"));
    els.btnTestLlm.addEventListener("click", testLlmConnection);

    els.tourPopClose.addEventListener("click", closeTour);
    els.tourBackdrop.addEventListener("click", closeTour);
    els.tourPopPrev.addEventListener("click", () => goToTourStep(state.tourStepIndex - 1));
    els.tourPopNext.addEventListener("click", () => goToTourStep(state.tourStepIndex + 1));

    window.addEventListener("resize", positionTourStep);
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !els.settingsDrawer.classList.contains("hidden")) {
        els.settingsDrawer.classList.add("hidden");
        return;
      }
      if (state.tourStepIndex < 0) return;
      if (e.key === "Escape") closeTour();
      if (e.key === "ArrowRight") goToTourStep(state.tourStepIndex + 1);
      if (e.key === "ArrowLeft" && state.tourStepIndex > 0) goToTourStep(state.tourStepIndex - 1);
    });

    els.engineMode.addEventListener("change", () => {
      const mode = els.engineMode.value;
      if (mode === "openai" && els.backendUrl.value === "http://127.0.0.1:8000") {
        els.backendUrl.value = "http://localhost:1337/v1";
      } else if (mode === "backend" && !els.backendUrl.value.includes("8000") && els.backendUrl.value.includes("localhost")) {
        els.backendUrl.value = "http://127.0.0.1:8000";
      }
      updateModeIndicator();
      saveLlmSettings();
    });

    [els.backendUrl, els.llmModel, els.llmApiKey, els.rememberLlmSettings].forEach(inputEl => {
      inputEl.addEventListener("change", () => {
        updateModeIndicator();
        saveLlmSettings();
      });
    });

    els.kbFilterInput.addEventListener("input", renderKB);
    els.btnAddArticle.addEventListener("click", () => openArticleModal(""));
    els.btnCloseModal.addEventListener("click", closeArticleModal);
    els.btnCancelModal.addEventListener("click", closeArticleModal);

    els.articleForm.addEventListener("submit", e => {
      e.preventDefault();
      const newSec = {
        id: `added-${Date.now()}`,
        section: els.newSectionName.value.trim(),
        title: els.newArticleTitle.value.trim(),
        content: els.newArticleContent.value.trim()
      };
      state.sections.unshift(newSec);
      const justTrainedQuestion = state.pendingGapQuestion || newSec.title;
      state.pendingGapQuestion = "";
      closeArticleModal();
      renderKB();
      highlightCitation(newSec.id);

      if (justTrainedQuestion) {
        els.questionInput.value = justTrainedQuestion;
        els.questionInput.focus();
      }
    });

    els.btnApplyCustomText.addEventListener("click", () => {
      const parsed = parsePlainTextIntoSections(els.customTextInput.value);
      if (!parsed.length) return;
      state.sections = parsed;
      renderKB();
    });

    els.kbFileInput.addEventListener("change", async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const parsed = parsePlainTextIntoSections(text);
      if (parsed.length) {
        els.presetSelect.value = "custom";
        els.customKbBanner.classList.remove("hidden");
        els.customTextInput.value = text;
        state.sections = parsed;
        renderKB();
      }
      e.target.value = "";
    });

    els.chatForm.addEventListener("submit", e => {
      e.preventDefault();
      submitQuestion(els.questionInput.value);
    });

    els.btnExportCsv.addEventListener("click", exportCsvReport);
  }

  async function init() {
    setupFloatingTooltips();
    loadLlmSettings();
    bindEvents();
    const resp = await fetch("presets.json");
    const data = await resp.json();
    state.presets = data.presets || [];

    els.presetSelect.innerHTML = "";
    for (const preset of state.presets) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.name;
      els.presetSelect.appendChild(opt);
    }
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "Свой текст / файл (.txt, .md)";
    els.presetSelect.appendChild(customOpt);

    if (state.presets.length) {
      applyPreset(state.presets[0].id);
    }

    let seenTour = false;
    try {
      seenTour = localStorage.getItem(TOUR_SEEN_KEY) === "1";
    } catch (_) { /* ignore */ }
    if (!seenTour) {
      setTimeout(() => goToTourStep(0), 250);
    }
  }

  init();
})();
