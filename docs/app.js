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

  const state = {
    presets: [],
    activePresetId: "school",
    sections: [],
    history: [],
    citedSectionId: null,
    tourDone: { step1: false, step2: false, step3: false },
    pendingGapQuestion: ""
  };

  const els = {
    presetSelect: document.getElementById("presetSelect"),
    btnStartTour: document.getElementById("btnStartTour"),
    btnToggleSettings: document.getElementById("btnToggleSettings"),
    btnResetDemo: document.getElementById("btnResetDemo"),
    tourBar: document.getElementById("tourBar"),
    btnHideTour: document.getElementById("btnHideTour"),
    tourHeadline: document.getElementById("tourHeadline"),
    tourStep1: document.getElementById("tourStep1"),
    tourStep2: document.getElementById("tourStep2"),
    tourStep3: document.getElementById("tourStep3"),
    coachHint: document.getElementById("coachHint"),
    settingsDrawer: document.getElementById("settingsDrawer"),
    engineMode: document.getElementById("engineMode"),
    backendUrlWrap: document.getElementById("backendUrlWrap"),
    backendUrl: document.getElementById("backendUrl"),
    llmFieldsWrap: document.getElementById("llmFieldsWrap"),
    llmModel: document.getElementById("llmModel"),
    llmApiKey: document.getElementById("llmApiKey"),
    kbMeta: document.getElementById("kbMeta"),
    kbFileInput: document.getElementById("kbFileInput"),
    btnAddArticle: document.getElementById("btnAddArticle"),
    kbFilterInput: document.getElementById("kbFilterInput"),
    customKbBanner: document.getElementById("customKbBanner"),
    customTextInput: document.getElementById("customTextInput"),
    btnApplyCustomText: document.getElementById("btnApplyCustomText"),
    kbList: document.getElementById("kbList"),
    activeModeBadge: document.getElementById("activeModeBadge"),
    sampleChips: document.getElementById("sampleChips"),
    chatMessages: document.getElementById("chatMessages"),
    chatForm: document.getElementById("chatForm"),
    questionInput: document.getElementById("questionInput"),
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
    newArticleContent: document.getElementById("newArticleContent")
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
        answer: "В документах компании нет ответа на этот вопрос. Чтобы не выдумывать условия, запрос передан человеку и добавлен справа в список «Чего не хватило в документах».",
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

  function updateTourUI() {
    const { step1, step2, step3 } = state.tourDone;
    const steps = [
      { el: els.tourStep1, done: step1, num: "1" },
      { el: els.tourStep2, done: step2, num: "2" },
      { el: els.tourStep3, done: step3, num: "3" }
    ];

    let activeAssigned = false;
    steps.forEach(item => {
      item.el.classList.remove("done", "active");
      const badge = item.el.querySelector(".step-num");
      if (item.done) {
        item.el.classList.add("done");
        badge.textContent = "✓";
      } else if (!activeAssigned) {
        item.el.classList.add("active");
        badge.textContent = item.num;
        activeAssigned = true;
      } else {
        badge.textContent = item.num;
      }
    });

    els.gapsBlock.classList.toggle("spotlight-box", step2 && !step3);

    if (step1 && step2 && step3) {
      els.tourHeadline.textContent = "Отлично! Вы увидели весь цикл: ответ по документам → отлов пробела → обучение за 10 секунд.";
      els.coachHint.textContent = "Теперь можно загрузить свой .txt файл слева или задать любой свой вопрос";
    } else if (!step1) {
      els.tourHeadline.textContent = "Пройдите 3 шага прямо сейчас, чтобы увидеть всю логику программы:";
      els.coachHint.textContent = "👉 Шаг 1: нажмите на вопрос про возврат денег";
    } else if (!step2) {
      els.tourHeadline.textContent = "Супер! Теперь проверьте защиту от фантазий и ошибок:";
      els.coachHint.textContent = "👉 Шаг 2: нажмите на вопрос про «кампус на Луне»";
    } else {
      els.tourHeadline.textContent = "Отлично! Вопрос попал справа в «Чего не хватило в документах»: ";
      els.coachHint.textContent = "👉 Шаг 3: нажмите «+ Добавить ответ» справа и затем спросите про Луну снова";
    }

    updateGuidedChip();
  }

  function updateGuidedChip() {
    const chips = els.sampleChips.querySelectorAll(".chip");
    chips.forEach((chip, idx) => {
      chip.classList.remove("chip-guided");
      if (!state.tourDone.step1 && idx === 0) {
        chip.classList.add("chip-guided");
      } else if (state.tourDone.step1 && !state.tourDone.step2 && idx === chips.length - 1) {
        chip.classList.add("chip-guided");
      }
    });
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
      empty.textContent = "Нет статей по фильтру. Нажмите «+ Добавить» или загрузите .txt/.md.";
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
    updateGuidedChip();
  }

  function appendUserMessage(text) {
    const bubble = document.createElement("div");
    bubble.className = "msg msg-user";
    bubble.textContent = text;
    els.chatMessages.appendChild(bubble);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  function appendBotMessage(result) {
    const wrap = document.createElement("div");
    wrap.className = "msg msg-bot";

    const meta = document.createElement("div");
    meta.className = "msg-meta";

    const badge = document.createElement("span");
    const isAnswered = result.status === "answered";
    badge.className = `badge ${isAnswered ? "badge-green" : "badge-amber"}`;
    badge.textContent = isAnswered
      ? `Найдено в документах · совпадение ${result.confidence}%`
      : `Ответа нет в документах (${result.confidence}%) → передано человеку`;

    const modeTag = document.createElement("span");
    modeTag.className = "muted-small";
    if (result.mode === "llm-grounded") {
      modeTag.textContent = result.grounding_verified
        ? "Нейросеть · цифры сверены с базой"
        : "Нейросеть · проверьте цифры";
    } else {
      modeTag.textContent = "Цитата из регламента";
    }
    meta.append(badge, modeTag);

    const ans = document.createElement("div");
    ans.className = "msg-answer";
    ans.textContent = result.answer;

    wrap.append(meta, ans);

    if (result.citations && result.citations.length) {
      const citWrap = document.createElement("div");
      citWrap.className = "citations-wrap";
      for (const cit of result.citations) {
        const box = document.createElement("div");
        box.className = "citation-box";
        box.title = "Нажмите, чтобы открыть этот документ слева";
        box.addEventListener("click", () => highlightCitation(cit.id));

        const head = document.createElement("div");
        head.className = "citation-head";
        head.textContent = `Источник: ${cit.section} — ${cit.title}`;

        const excerpt = document.createElement("div");
        excerpt.className = "citation-excerpt";
        excerpt.textContent = cit.excerpt;

        box.append(head, excerpt);

        if (cit.matched_terms && cit.matched_terms.length) {
          const termsRow = document.createElement("div");
          termsRow.className = "terms-row";
          for (const term of cit.matched_terms) {
            const pill = document.createElement("span");
            pill.className = "term-pill";
            pill.textContent = term;
            termsRow.appendChild(pill);
          }
          box.appendChild(termsRow);
        }
        citWrap.appendChild(box);
      }
      wrap.appendChild(citWrap);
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
      hint.textContent = "Пока всё найдено в базе. Попробуйте спросить про «кампус на Луне».";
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
      hint.textContent = "Здесь появятся популярные разделы после первых вопросов.";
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
      if (result.status === "answered" && !state.tourDone.step1) {
        state.tourDone.step1 = true;
      }
      if (result.status === "escalate" && !state.tourDone.step2) {
        state.tourDone.step2 = true;
      }
      appendBotMessage(result);
      renderAnalytics();
      updateTourUI();
    } catch (err) {
      appendBotMessage({
        status: "escalate",
        confidence: 0,
        answer: `Не удалось подключиться к внешнему API (${err.message}). Переключите в настройках режим на «Встроенный поиск по документам».`,
        mode: "strict-kb",
        grounding_verified: true,
        citations: []
      });
    }
  }

  function applyPreset(presetId) {
    state.activePresetId = presetId;
    state.citedSectionId = null;
    state.history = [];
    state.tourDone = { step1: false, step2: false, step3: false };
    state.pendingGapQuestion = "";
    els.chatMessages.innerHTML = "";

    if (presetId === "custom") {
      els.customKbBanner.classList.remove("hidden");
      state.sections = [];
      renderKB();
      renderSamples([]);
      appendBotMessage({
        status: "answered",
        confidence: 99,
        answer: "Вставьте свой текст в поле слева или загрузите .txt / .md файл, чтобы проверить помощника на ваших документах.",
        mode: "strict-kb",
        grounding_verified: true,
        citations: []
      });
      renderAnalytics();
      updateTourUI();
      return;
    }

    els.customKbBanner.classList.add("hidden");
    const preset = state.presets.find(p => p.id === presetId) || state.presets[0];
    state.sections = preset ? preset.sections.map(s => ({ ...s })) : [];
    renderKB();
    renderSamples(preset ? preset.sample_questions : []);
    appendBotMessage({
      status: "answered",
      confidence: 99,
      answer: `Загружен пример «${preset.name}» (${state.sections.length} разделов). Начните с Шага 1 сверху — нажмите на первый готовый вопрос про возврат!`,
      mode: "strict-kb",
      grounding_verified: true,
      citations: []
    });
    renderAnalytics();
    updateTourUI();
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
    const header = ["Вопрос", "Статус", "Точность_%", "Раздел"];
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

  function bindEvents() {
    els.presetSelect.addEventListener("change", () => applyPreset(els.presetSelect.value));
    els.btnResetDemo.addEventListener("click", () => applyPreset(els.presetSelect.value));
    els.btnToggleSettings.addEventListener("click", () => els.settingsDrawer.classList.toggle("hidden"));
    els.btnHideTour.addEventListener("click", () => els.tourBar.classList.add("hidden"));
    els.btnStartTour.addEventListener("click", () => els.tourBar.classList.remove("hidden"));

    els.tourStep1.addEventListener("click", () => {
      const first = els.sampleChips.querySelector(".chip");
      if (first) submitQuestion(first.textContent);
    });
    els.tourStep2.addEventListener("click", () => {
      const chips = els.sampleChips.querySelectorAll(".chip");
      const last = chips[chips.length - 1];
      if (last) submitQuestion(last.textContent);
    });
    els.tourStep3.addEventListener("click", () => {
      const gapBtn = els.gapsList.querySelector("button");
      if (gapBtn) {
        gapBtn.click();
      } else {
        openArticleModal("Есть ли у вас очный кампус на Луне и оплата бартером?");
      }
    });

    els.engineMode.addEventListener("change", () => {
      const mode = els.engineMode.value;
      els.backendUrlWrap.classList.toggle("hidden", mode === "browser");
      els.llmFieldsWrap.classList.toggle("hidden", mode !== "openai");
      if (mode === "openai" && els.backendUrl.value === "http://127.0.0.1:8000") {
        els.backendUrl.value = "http://localhost:1234/v1";
      } else if (mode === "backend" && els.backendUrl.value.includes("1234")) {
        els.backendUrl.value = "http://127.0.0.1:8000";
      }
      els.activeModeBadge.textContent = mode === "browser"
        ? "Отвечает строго по документам"
        : mode === "backend"
          ? "Через Python-сервер"
          : "С подключением нейросети";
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
      state.tourDone.step3 = true;
      closeArticleModal();
      renderKB();
      highlightCitation(newSec.id);
      updateTourUI();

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
  }

  init();
})();
