/* ==========================================================================
   НейроШеф · База 1000 промптов · Interactive Engine (Vanilla ES6, Zero CDN)
   ========================================================================== */

(() => {
  "use strict";

  const DB = window.PROMPT_DB;
  if (!DB || !Array.isArray(DB.prompts)) {
    document.body.innerHTML = "<div style='padding:40px;font-family:sans-serif'><h2>Ошибка загрузки базы промптов</h2><p>Проверьте наличие файла data/prompts-data.js</p></div>";
    return;
  }

  const CATS_BY_ID = new Map(DB.categories.map((c) => [c.id, c]));
  const PROMPTS_BY_ID = new Map(DB.prompts.map((p) => [p.id, p]));

  const STORAGE_FAVS = "neuroshef_favs_v2";
  const STORAGE_THEME = "neuroshef_theme_v3";
  const PAGE_SIZE = 50;

  // Quick follow-up refiners for the Guide tab
  const QUICK_REFINERS = [
    "Сделай короче на треть, убери воду и канцеляризмы.",
    "Сделай тон живее и теплее, как будто пишет реальный человек.",
    "Дай ещё 5 вариантов — смелее и разнообразнее по подаче.",
    "Оформи это в виде наглядной таблицы с плюсами, минусами и выводом.",
    "Что тебе нужно уточнить у меня, чтобы ответ стал в 2 раза точнее?",
    "Для фото: сохрани точно лицо, позу и одежду, измени только свет на более мягкий студийный.",
    "Для фото: убери лишние детали на фоне, сделай кадр чище и аккуратнее, без пластикового эффекта.",
  ];

  // Application state
  const state = {
    view: "catalog",
    category: "all", // 'all' or number 1..20
    subtopic: "all",
    quick: "all", // all | retouch | photo | examples | wb | video | featured | favorites
    search: "",
    sort: "priority", // priority | examples | id
    visibleCount: PAGE_SIZE,
    showcaseFilter: "all", // all | before-after | image | text
    builderMode: "photo", // photo | text
    favorites: new Set(loadFavorites()),
    filteredList: [],
    activePromptId: null,
    activeVars: {},
    activeMods: { aspect: "", style: "" },
    spotlightIdx: 0,
  };

  // DOM helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_FAVS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favorites]));
    } catch {
      // ignore storage errors
    }
    updateFavBadges();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  async function copyToClipboard(text, successMsg = "Промпт скопирован в буфер обмена!") {
    let copied = false;
    // 1. Modern Clipboard API
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {}
    }
    // 2. Fallback: execCommand("copy")
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        copied = document.execCommand("copy");
        ta.remove();
      } catch {}
    }
    // 3. Cross-origin iframe bridge to parent portal
    if (!copied && window.self !== window.top) {
      try {
        window.parent.postMessage({ type: "neiroshef-copy", text }, "*");
        copied = true;
      } catch {}
    }
    showToast(copied ? successMsg : "Не удалось скопировать автоматически — выделите текст вручную");
  }

  // ==================== THEME ====================
  function initTheme() {
    const urlTheme = new URLSearchParams(window.location.search).get("theme");
    const saved = localStorage.getItem(STORAGE_THEME);
    const theme = urlTheme === "dark" || urlTheme === "light" ? urlTheme : (saved || "dark");
    document.documentElement.setAttribute("data-theme", theme);
    $("#themeToggle").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem(STORAGE_THEME, next);
      } catch {}
    });
  }

  function updateFavBadges() {
    const count = state.favorites.size;
    $("#favCountBadge").textContent = count;
    $("#favPillCount").textContent = count;
    $("#favQuickBtn").classList.toggle("has-favs", count > 0);
  }

  // ==================== BEFORE / AFTER SLIDER ====================
  function createBeforeAfterHTML(ex, idSuffix = "") {
    const ratioClass = ex.aspect === "3:4" ? "ratio-3-4" : "";
    return `
      <div class="ba-slider ${ratioClass}" data-ba-slider="${idSuffix}" tabindex="0" aria-label="Сравнение До и После">
        <img src="${escapeHtml(ex.beforeImage)}" alt="${escapeHtml(ex.beforeLabel || "До")}" loading="lazy" />
        <div class="ba-after-wrap">
          <img src="${escapeHtml(ex.afterImage)}" alt="${escapeHtml(ex.afterLabel || "После")}" loading="lazy" />
        </div>
        <div class="ba-divider"></div>
        <div class="ba-handle" aria-hidden="true">&harr;</div>
        <span class="ba-tag ba-tag-before">ДО · ${escapeHtml(ex.beforeLabel || "Исходник")}</span>
        <span class="ba-tag ba-tag-after">ПОСЛЕ · ${escapeHtml(ex.afterLabel || "Ретушь")}</span>
        <span class="ba-hint">Потяните ползунок &larr; &rarr;</span>
      </div>
    `;
  }

  function initBeforeAfterSliders(root = document) {
    $$(".ba-slider", root).forEach((slider) => {
      if (slider.dataset.baReady) return;
      slider.dataset.baReady = "1";

      const afterWrap = $(".ba-after-wrap", slider);
      const divider = $(".ba-divider", slider);
      const handle = $(".ba-handle", slider);
      const hint = $(".ba-hint", slider);

      let dragging = false;
      let percent = 50;

      function setPos(pct) {
        percent = Math.max(2, Math.min(98, pct));
        afterWrap.style.clipPath = `inset(0 0 0 ${percent}%)`;
        divider.style.left = `${percent}%`;
        handle.style.left = `${percent}%`;
      }

      function updateFromClientX(clientX) {
        const rect = slider.getBoundingClientRect();
        const pct = ((clientX - rect.left) / rect.width) * 100;
        setPos(pct);
        if (hint) hint.style.opacity = "0";
      }

      slider.addEventListener("pointerdown", (e) => {
        dragging = true;
        slider.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      });

      slider.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        updateFromClientX(e.clientX);
      });

      const stopDrag = () => { dragging = false; };
      slider.addEventListener("pointerup", stopDrag);
      slider.addEventListener("pointercancel", stopDrag);

      slider.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { setPos(percent - 5); e.preventDefault(); }
        if (e.key === "ArrowRight") { setPos(percent + 5); e.preventDefault(); }
      });

      setPos(50);
    });
  }

  // Helper: extract clean searchable model string for arena.ai Search models input
  function cleanModelSearchId(label) {
    if (label.includes("nano-banana-2")) return "nano-banana-2";
    if (label.includes("Max")) return "Max";
    return label;
  }

  function renderModelChip(label, isPhoto = false, isTop = false) {
    const isAutoVideo = label.includes("автовыбор");
    if (isAutoVideo) {
      return `<span class="model-chip">${escapeHtml(label)}</span>`;
    }
    const searchKey = cleanModelSearchId(label);
    return `<button type="button" class="model-chip-copy ${isPhoto ? "photo-model" : ""} ${isTop ? "top-pick" : ""}" data-copy-model="${escapeHtml(searchKey)}" title="Нажмите, чтобы скопировать название модели для поиска на arena.ai">${isTop ? "★ " : ""}${escapeHtml(label)}</button>`;
  }

  // ==================== HERO SPOTLIGHT ====================
  function renderHeroSpotlight() {
    const container = $("#heroSpotlight");
    const baPrompts = DB.prompts.filter((p) => p.example && p.example.type === "before-after");
    const imgPrompts = DB.prompts.filter((p) => p.example && p.example.type === "image");
    const recipeWithImg = DB.prompts.filter((p) => p.example && p.example.type === "visual-recipe" && p.example.previewImage);
    const items = baPrompts.length ? baPrompts : imgPrompts.length ? imgPrompts : recipeWithImg;

    if (!items.length) {
      container.innerHTML = `
        <div style="padding:10px 6px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <strong style="font-size:14.5px">🎯 Лучшие модели на arena.ai (Direct)</strong>
            <span class="direct-tab-pill">Клик = копировать ID</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary)"><strong>Фото и ретушь (Model ⌄ → Image):</strong></div>
          <div class="direct-models-row">
            ${renderModelChip("nano-banana-2", true, true)}
            ${renderModelChip("seedream-5.0-pro", true, false)}
            ${renderModelChip("ideogram-4.5", true, false)}
            ${renderModelChip("qwen-image-2.0-pro", true, false)}
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px"><strong>Текст, WB/Ozon и код (Model ⌄ → Text / Code):</strong></div>
          <div class="direct-models-row">
            ${renderModelChip("claude-sonnet-5-5-high", false, true)}
            ${renderModelChip("gpt-6-luna-max", false, false)}
            ${renderModelChip("deepseek-v4.1-flash-max", false, false)}
            ${renderModelChip("grok-4.6-medium", false, false)}
          </div>
          <div style="margin-top:4px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm btn-primary" data-jump-cat="15">Открыть ретушь фото (50)</button>
            <button class="btn btn-sm btn-outline" id="spotGuideBtn">Таблица по всем 20 группам →</button>
          </div>
        </div>`;
      const gbtn = $("#spotGuideBtn", container);
      if (gbtn) gbtn.addEventListener("click", () => switchView("guide"));
      return;
    }

    const active = items[state.spotlightIdx % items.length];
    const ex = active.example;

    let mediaHtml = "";
    let headingLabel = "Пример генерации";
    if (ex.type === "before-after") {
      headingLabel = "Живой пример До / После";
      mediaHtml = createBeforeAfterHTML(ex, "hero");
    } else if (ex.type === "image") {
      mediaHtml = `<div class="sc-img-wrap" data-zoom-src="${escapeHtml(ex.image)}" data-zoom-cap="${escapeHtml(active.title)}">
             <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(active.title)}" />
             <span class="media-badge">${escapeHtml(ex.model)}</span>
           </div>`;
    } else {
      headingLabel = "Пример для ретуши (Категория 15)";
      mediaHtml = `<div class="sc-img-wrap" data-zoom-src="${escapeHtml(ex.previewImage)}" data-zoom-cap="${escapeHtml(active.title + " — " + ex.caption)}">
             <img src="${escapeHtml(ex.previewImage)}" alt="${escapeHtml(active.title)}" />
             <span class="media-badge ba-badge">${escapeHtml(ex.previewBadge || "Исходник для ретуши")}</span>
           </div>`;
    }

    const dotsHtml = items
      .slice(0, 5)
      .map(
        (it, idx) =>
          `<button class="spotlight-dot ${idx === state.spotlightIdx % items.length ? "active" : ""}" data-spot-idx="${idx}">#${it.id}</button>`
      )
      .join("");

    container.innerHTML = `
      <div class="spotlight-head">
        <div class="spotlight-title">
          <span>${headingLabel}:</span>
          <span class="prompt-num">#${active.id}</span>
        </div>
        <div class="spotlight-switch">${dotsHtml}</div>
      </div>
      ${mediaHtml}
      <div class="spotlight-foot">
        <span class="spotlight-caption" title="${escapeHtml(active.title)}">${escapeHtml(active.title)} · ${escapeHtml(cleanModelSearchId(ex.model))}</span>
        <button class="btn btn-sm btn-primary" data-open-prompt="${active.id}">Открыть промпт</button>
      </div>
    `;

    initBeforeAfterSliders(container);

    $$("[data-spot-idx]", container).forEach((btn) => {
      btn.addEventListener("click", () => {
        state.spotlightIdx = Number(btn.dataset.spotIdx);
        renderHeroSpotlight();
      });
    });
  }

  // ==================== SIDEBAR CATEGORIES ====================
  function renderSidebar() {
    const photoIds = [15, 11, 13, 12, 14]; // Retouching FIRST!
    const textIds = [6, 5, 4, 7, 8, 1, 2, 9, 10, 3];
    const techIds = [20, 16, 17, 18, 19];

    const renderList = (ids, target) => {
      target.innerHTML = ids
        .map((id) => {
          const cat = CATS_BY_ID.get(id);
          if (!cat) return "";
          const cls = id === 15 ? "cat-retouch" : cat.isPhoto ? "cat-photo-item" : "";
          const active = state.category === id ? "active" : "";
          const exCount = DB.prompts.filter((p) => p.categoryId === id && p.example).length;
          const badge = exCount ? `${cat.count}` : `${cat.count}`;
          return `
            <button class="cat-item ${cls} ${active}" data-cat="${id}">
              <span class="cat-label">${escapeHtml(cat.name)}</span>
              <span class="cat-count">${badge}</span>
            </button>
          `;
        })
        .join("");
    };

    renderList(photoIds, $("#sidebarPhotoCats"));
    renderList(textIds, $("#sidebarTextCats"));
    renderList(techIds, $("#sidebarTechCats"));

    $(".cat-all").classList.toggle("active", state.category === "all");

    $$(".cat-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.cat;
        state.category = val === "all" ? "all" : Number(val);
        state.subtopic = "all";
        state.quick = "all";
        state.visibleCount = PAGE_SIZE;
        syncSidebarActive();
        syncQuickPills();
        renderSubtopics();
        applyFiltersAndRender();
        closeMobileSidebar();
      });
    });
  }

  function syncSidebarActive() {
    $$(".cat-item").forEach((btn) => {
      const val = btn.dataset.cat;
      const isAct = (val === "all" && state.category === "all") || Number(val) === state.category;
      btn.classList.toggle("active", isAct);
    });
  }

  function renderSubtopics() {
    const bar = $("#subtopicBar");
    if (state.category === "all") {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const cat = CATS_BY_ID.get(state.category);
    if (!cat || !cat.subtopics || !cat.subtopics.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = `
      <button class="pill ${state.subtopic === "all" ? "active" : ""}" data-sub="all">Все подтемы (${cat.count})</button>
      ${cat.subtopics
        .map(
          (s) =>
            `<button class="pill ${state.subtopic === s ? "active" : ""}" data-sub="${escapeHtml(s)}">${escapeHtml(s)}</button>`
        )
        .join("")}
    `;
    $$("[data-sub]", bar).forEach((btn) => {
      btn.addEventListener("click", () => {
        state.subtopic = btn.dataset.sub;
        state.visibleCount = PAGE_SIZE;
        renderSubtopics();
        applyFiltersAndRender();
      });
    });
  }

  function syncQuickPills() {
    $$("#quickPills .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.quick === state.quick);
    });
  }

  // ==================== FILTERING & RENDERING CATALOG ====================
  function getFilteredPrompts() {
    const q = state.search.trim().toLowerCase();
    const numMatch = q.match(/^#?(\d{1,4})$/);
    const exactId = numMatch ? Number(numMatch[1]) : null;

    let list = DB.prompts.filter((p) => {
      if (state.category !== "all" && p.categoryId !== state.category) return false;
      if (state.subtopic !== "all" && p.subtopic !== state.subtopic) return false;

      if (state.quick === "retouch" && p.categoryId !== 15) return false;
      if (state.quick === "photo" && !p.isPhoto) return false;
      if (state.quick === "examples" && !p.example) return false;
      if (state.quick === "wb" && ![6, 11, 15].includes(p.categoryId)) return false;
      if (state.quick === "video" && p.categoryId !== 20) return false;
      if (state.quick === "featured" && !p.featured) return false;
      if (state.quick === "favorites" && !state.favorites.has(p.id)) return false;

      if (q) {
        if (exactId !== null && p.id === exactId) return true;
        const hay = `${p.id} ${p.title} ${p.purpose} ${p.subtopic} ${p.prompt} ${p.tip} ${p.models.join(" ")}`.toLowerCase();
        // Match all space-separated tokens
        const tokens = q.split(/\s+/).filter(Boolean);
        for (const t of tokens) {
          if (!hay.includes(t)) return false;
        }
      }
      return true;
    });

    if (state.sort === "priority") {
      list.sort((a, b) => {
        const exScore = (p) =>
          p.example
            ? p.example.type === "before-after"
              ? 5
              : p.example.type === "image"
              ? 4
              : p.example.type === "visual-recipe" && p.example.previewImage
              ? 3
              : p.example.type === "text"
              ? 2
              : 1
            : 0;
        const diffEx = exScore(b) - exScore(a);
        if (diffEx !== 0) return diffEx;
        const pA = CATS_BY_ID.get(a.categoryId).priority;
        const pB = CATS_BY_ID.get(b.categoryId).priority;
        if (pA !== pB) return pA - pB;
        return a.id - b.id;
      });
    } else if (state.sort === "examples") {
      list.sort((a, b) => {
        const s = (p) =>
          p.example
            ? p.example.type === "before-after"
              ? 4
              : p.example.type === "image"
              ? 3
              : p.example.type === "visual-recipe" && p.example.previewImage
              ? 2
              : 1
            : 0;
        const d = s(b) - s(a);
        return d !== 0 ? d : a.id - b.id;
      });
    } else {
      list.sort((a, b) => a.id - b.id);
    }

    return list;
  }

  function renderDirectBanner() {
    const banner = $("#directBanner");
    let cfg = null;

    if (state.category !== "all") {
      const cat = CATS_BY_ID.get(state.category);
      if (cat) {
        cfg = {
          title: `Лучшие модели на arena.ai (Direct) для «${cat.name}»`,
          tab: cat.directTab,
          models: cat.models,
          tip: cat.directTip,
          isPhoto: cat.isPhoto,
          isRetouch: cat.isRetouch,
        };
      }
    } else if (state.quick === "retouch") {
      const cat = CATS_BY_ID.get(15);
      cfg = {
        title: "Лучшие модели на arena.ai (Direct) для ретуши и редактирования фото",
        tab: cat.directTab,
        models: cat.models,
        tip: cat.directTip,
        isPhoto: true,
        isRetouch: true,
      };
    } else if (state.quick === "photo") {
      cfg = {
        title: "Лучшие модели на arena.ai (Direct) для генерации и ретуши фото",
        tab: "Image",
        models: ["nano-banana-2", "seedream-5.0-pro", "ideogram-4.5", "qwen-image-2.0-pro", "Max · Router"],
        tip: "Откройте Model ⌄ → Image: для ретуши и замены фона берите nano-banana-2, для предметки WB/Ozon, интерьеров и портретов — seedream-5.0-pro, для логотипов и баннеров — ideogram-4.5. Клик по модели копирует её ID для поиска.",
        isPhoto: true,
        isRetouch: false,
      };
    } else if (state.quick === "wb") {
      cfg = {
        title: "Лучшие модели на arena.ai (Direct) для селлеров WB и Ozon",
        tab: "Image + Text",
        models: ["seedream-5.0-pro", "nano-banana-2", "claude-sonnet-5-5-high", "gpt-6-luna-max"],
        tip: "Для предметных фото и белого фона (вкладка Image): seedream-5.0-pro и nano-banana-2. Для SEO-названий, описаний карточек и ответов на отзывы (вкладка Text): claude-sonnet-5-5-high и gpt-6-luna-max.",
        isPhoto: true,
        isRetouch: false,
      };
    } else if (state.quick === "video") {
      const cat = CATS_BY_ID.get(20);
      cfg = {
        title: "Лучшие модели на arena.ai для видео и сценариев",
        tab: cat.directTab,
        models: cat.models,
        tip: cat.directTip,
        isPhoto: false,
        isRetouch: false,
      };
    } else {
      cfg = {
        title: "Топ-модели на arena.ai (режим Direct) — кликните по модели, чтобы скопировать для поиска",
        tab: "Image / Text / Code",
        models: ["nano-banana-2", "seedream-5.0-pro", "ideogram-4.5", "claude-sonnet-5-5-high", "gpt-6-luna-max", "deepseek-v4.1-flash-max"],
        tip: "Выберите слева любую из 20 групп — здесь сразу появится точная подсказка, какие модели в режиме Direct на arena.ai лучше всего подходят именно для этой группы.",
        isPhoto: false,
        isRetouch: false,
      };
    }

    if (!cfg) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    banner.className = `direct-banner ${cfg.isRetouch ? "is-retouch" : cfg.isPhoto ? "is-photo" : ""}`;
    banner.innerHTML = `
      <div class="direct-banner-top">
        <span class="direct-banner-label">🎯 ${escapeHtml(cfg.title)}</span>
        <span class="direct-tab-pill">arena.ai · Model ⌄ → ${escapeHtml(cfg.tab)}</span>
      </div>
      <div class="direct-models-row">
        ${cfg.models.map((m, idx) => renderModelChip(m, cfg.isPhoto, idx === 0)).join("")}
      </div>
      <p class="direct-banner-tip">${escapeHtml(cfg.tip)}</p>
    `;
  }

  function renderCardHTML(p) {
    const isFav = state.favorites.has(p.id);
    const ex = p.example;
    let mediaHtml = "";

    if (ex && ex.type === "before-after") {
      mediaHtml = `
        <div class="p-card-media" data-open-prompt="${p.id}">
          <div class="ba-thumb">
            <img src="${escapeHtml(ex.beforeImage)}" alt="До" loading="lazy" />
            <img src="${escapeHtml(ex.afterImage)}" alt="После" loading="lazy" />
          </div>
          <span class="media-badge ba-badge">До / После · Интерактив</span>
        </div>
      `;
    } else if (ex && ex.type === "image") {
      mediaHtml = `
        <div class="p-card-media" data-open-prompt="${p.id}">
          <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" loading="lazy" />
          <span class="media-badge">Пример генерации</span>
        </div>
      `;
    } else if (ex && ex.type === "text") {
      mediaHtml = `
        <div class="p-card-text-ex" data-open-prompt="${p.id}">
          <div class="p-card-text-ex-head">
            <span class="text-ex-pill">✨ Пример ответа ИИ</span>
            <span class="text-ex-model">${escapeHtml(cleanModelSearchId(ex.model))}</span>
          </div>
          <div class="p-card-text-ex-body">${escapeHtml(ex.output)}</div>
        </div>
      `;
    }

    const modelsHtml = p.models
      .slice(0, 2)
      .map((m, idx) => renderModelChip(m, p.isPhoto, idx === 0))
      .join("");

    return `
      <article class="p-card ${ex ? "has-example" : ""} ${mediaHtml ? "has-media" : "text-only"}">
        ${mediaHtml}
        <div class="p-card-body">
          <div class="p-card-top">
            <div class="p-card-tags">
              <span class="prompt-num">#${p.id}</span>
              ${p.subtopic ? `<span class="tag-sub" title="${escapeHtml(p.subtopic)}">${escapeHtml(p.subtopic)}</span>` : ""}
              ${p.needsUpload ? `<span class="tag-upload">📎 Своё фото</span>` : ""}
            </div>
            <button class="fav-star ${isFav ? "active" : ""}" data-toggle-fav="${p.id}" title="В избранное" aria-label="В избранное">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            </button>
          </div>
          <h3 class="p-card-title" data-open-prompt="${p.id}">${escapeHtml(p.title)}</h3>
          <p class="p-card-purpose">${escapeHtml(p.purpose)}</p>
          <div class="p-card-preview" data-open-prompt="${p.id}">
            <div class="p-card-preview-text">${escapeHtml(p.prompt)}</div>
          </div>
          <div class="p-card-models">${modelsHtml}</div>
        </div>
        <div class="p-card-actions">
          <button class="btn btn-outline" data-open-prompt="${p.id}">
            ${ex ? "Пример и настройка" : "Заполнить [скобки]"}
          </button>
          <button class="btn btn-primary" data-copy-prompt="${p.id}">Копировать</button>
        </div>
      </article>
    `;
  }

  function applyFiltersAndRender() {
    state.filteredList = getFilteredPrompts();
    const total = state.filteredList.length;

    const titleEl = $("#activeCategoryTitle");
    if (state.category !== "all") {
      const cat = CATS_BY_ID.get(state.category);
      titleEl.textContent = cat.name;
    } else {
      const quickTitles = {
        all: "Все промпты",
        retouch: "Ретушь и редактирование фото (Категория 15)",
        photo: "Генерация и ретушь фото (Категории 11–15)",
        examples: "Промпты с примерами генераций и разбором",
        wb: "Wildberries, Ozon и фото товаров",
        video: "Видео: сценарии и генерация",
        featured: "Хиты для быстрого старта",
        favorites: "Ваши избранные промпты",
      };
      titleEl.textContent = quickTitles[state.quick] || "Все промпты";
    }

    $("#resultsCount").textContent = `Найдено: ${total}`;
    renderDirectBanner();

    const grid = $("#promptGrid");
    const empty = $("#emptyState");
    const loadWrap = $("#loadMoreWrap");

    if (total === 0) {
      grid.innerHTML = "";
      empty.hidden = false;
      loadWrap.hidden = true;
      return;
    }

    empty.hidden = true;
    const slice = state.filteredList.slice(0, state.visibleCount);
    grid.innerHTML = slice.map(renderCardHTML).join("");

    if (total > state.visibleCount) {
      loadWrap.hidden = false;
      $("#loadMoreHint").textContent = `Показано ${slice.length} из ${total}`;
    } else {
      loadWrap.hidden = true;
    }
  }

  // ==================== PROMPT WORKSPACE MODAL ====================
  function openPromptModal(id) {
    const p = PROMPTS_BY_ID.get(Number(id));
    if (!p) return;

    state.activePromptId = p.id;
    state.activeVars = {};
    state.activeMods = { aspect: "", style: "" };

    const cat = CATS_BY_ID.get(p.categoryId);
    $("#modalId").textContent = `#${p.id}`;
    $("#modalCategory").textContent = cat ? cat.name : "";
    $("#modalSubtopic").textContent = p.subtopic || "";
    $("#modalSubtopic").hidden = !p.subtopic;
    $("#modalTitle").textContent = p.title;
    $("#modalPurpose").textContent = p.purpose ? `Для чего: ${p.purpose}` : "";
    $("#modalTip").textContent = p.tip;

    // Models (arena.ai Direct clickable chips + group tip!)
    const directTabBadge = cat ? `<span class="direct-tab-pill">Model ⌄ → ${escapeHtml(cat.directTab)}</span>` : "";
    $("#modalModelsRow").innerHTML =
      `<span class="muted" style="font-size:12.5px;font-weight:700">Лучшие модели (arena.ai Direct):</span> ${directTabBadge} ` +
      p.models.map((m, idx) => renderModelChip(m, p.isPhoto, idx === 0)).join("");

    // Banners
    $("#modalUploadBanner").hidden = !p.needsUpload;
    $("#modalVideoBanner").hidden = !p.isVideoGen;

    // Example section
    const exBox = $("#modalExample");
    if (p.example) {
      exBox.hidden = false;
      const ex = p.example;
      if (ex.type === "before-after") {
        exBox.innerHTML = `
          <div class="modal-example-head">
            <span>Пример ретуши «До / После»</span>
            ${renderModelChip(ex.model, true, true)}
          </div>
          ${createBeforeAfterHTML(ex, `modal-${p.id}`)}
          <p class="sc-caption">${escapeHtml(ex.caption)}</p>
          <div class="sc-filled"><strong>Исходные данные:</strong> ${escapeHtml(ex.filledSummary)}</div>
        `;
        initBeforeAfterSliders(exBox);
      } else if (ex.type === "image") {
        exBox.innerHTML = `
          <div class="modal-example-head">
            <span>Пример генерации изображения</span>
            ${renderModelChip(ex.model, true, true)}
          </div>
          <img class="modal-example-img" src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" data-zoom-src="${escapeHtml(ex.image)}" data-zoom-cap="${escapeHtml(ex.caption)}" />
          <p class="sc-caption">${escapeHtml(ex.caption)}</p>
          <div class="sc-filled"><strong>Что подставлено в промпт:</strong> ${escapeHtml(ex.filledSummary)}</div>
        `;
      } else if (ex.type === "visual-recipe") {
        const previewImg = ex.previewImage
          ? `<img class="modal-example-img" src="${escapeHtml(ex.previewImage)}" alt="${escapeHtml(p.title)}" data-zoom-src="${escapeHtml(ex.previewImage)}" data-zoom-cap="${escapeHtml(ex.caption)}" />`
          : "";
        exBox.innerHTML = `
          <div class="modal-example-head">
            <span>Разбор сценария генерации / ретуши</span>
            ${renderModelChip(ex.model, true, true)}
          </div>
          ${previewImg}
          <p class="sc-caption">${escapeHtml(ex.caption)}</p>
          <div class="sc-filled"><strong>Пример заполнения:</strong> ${escapeHtml(ex.filledSummary)}</div>
        `;
      } else {
        exBox.innerHTML = `
          <div class="modal-example-head">
            <span>Пример реального ответа нейросети</span>
            ${renderModelChip(ex.model, false, true)}
          </div>
          <div class="sc-filled"><strong>Подставили в скобки:</strong> ${escapeHtml(ex.filledSummary)}</div>
          <pre class="sc-text-output">${escapeHtml(ex.output)}</pre>
        `;
      }
    } else {
      exBox.hidden = true;
      exBox.innerHTML = "";
    }

    // Variable filler inputs
    const fillerSection = $("#modalFillerSection");
    const fillerInputs = $("#modalFillerInputs");
    if (p.placeholders && p.placeholders.length) {
      fillerSection.hidden = false;
      fillerInputs.innerHTML = p.placeholders
        .map(
          (ph, idx) => `
          <div class="var-field">
            <label for="var-in-${idx}">${escapeHtml(ph)}</label>
            <input type="text" id="var-in-${idx}" data-var-key="${escapeHtml(ph)}" placeholder="Введите своё значение..." />
          </div>
        `
        )
        .join("");

      $$("input[data-var-key]", fillerInputs).forEach((inp) => {
        inp.addEventListener("input", () => {
          state.activeVars[inp.dataset.varKey] = inp.value;
          renderLivePromptText();
        });
      });
    } else {
      fillerSection.hidden = true;
      fillerInputs.innerHTML = "";
    }

    // Photo quick modifiers
    const photoMods = $("#modalPhotoMods");
    photoMods.hidden = !p.isPhoto;
    $$(".mod-chip", photoMods).forEach((ch) => ch.classList.remove("active"));

    // Fav button state
    syncModalFavBtn();

    // Prev / Next availability
    const idxInList = state.filteredList.findIndex((item) => item.id === p.id);
    $("#modalPrevBtn").disabled = idxInList <= 0;
    $("#modalNextBtn").disabled = idxInList === -1 || idxInList >= state.filteredList.length - 1;

    renderLivePromptText();

    const modal = $("#promptModal");
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    $("#modalBody").scrollTop = 0;
  }

  function closePromptModal() {
    $("#promptModal").hidden = true;
    document.body.style.overflow = "";
    state.activePromptId = null;
  }

  function syncModalFavBtn() {
    if (!state.activePromptId) return;
    $("#modalFavBtn").classList.toggle("active", state.favorites.has(state.activePromptId));
  }

  function buildFinalPromptText(p, useVars = true) {
    let text = p.prompt;
    if (useVars) {
      for (const ph of p.placeholders) {
        const val = (state.activeVars[ph] || "").trim();
        if (val) {
          text = text.split(`[${ph}]`).join(val);
        }
      }
      const extras = [state.activeMods.aspect, state.activeMods.style].filter(Boolean);
      if (extras.length) {
        text = `${text}\n\nДополнительные параметры: ${extras.join(", ")}.`;
      }
    }
    return text;
  }

  function renderLivePromptText() {
    const p = PROMPTS_BY_ID.get(state.activePromptId);
    if (!p) return;

    let html = escapeHtml(p.prompt);
    let filledCount = 0;

    for (const ph of p.placeholders) {
      const escPh = escapeHtml(ph);
      const token = `[${escPh}]`;
      const val = (state.activeVars[ph] || "").trim();
      if (val) {
        filledCount++;
        html = html.split(token).join(`<span class="ph-filled">${escapeHtml(val)}</span>`);
      } else {
        html = html.split(token).join(`<span class="ph-unfilled">[${escPh}]</span>`);
      }
    }

    const extras = [state.activeMods.aspect, state.activeMods.style].filter(Boolean);
    if (extras.length) {
      html += `<br/><span class="mod-appended">+ Параметры: ${escapeHtml(extras.join(", "))}</span>`;
    }

    $("#modalPromptRendered").innerHTML = html;
    if (p.placeholders.length) {
      $("#modalFilledHint").textContent = `Заполнено: ${filledCount} из ${p.placeholders.length}`;
    } else {
      $("#modalFilledHint").textContent = "Готов к отправке без правок";
    }
  }

  // ==================== SHOWCASE GALLERY VIEW ====================
  function renderShowcase() {
    const grid = $("#showcaseGrid");
    const allEx = DB.prompts.filter((p) => p.example);
    let list = allEx;

    if (state.showcaseFilter === "before-after") {
      list = allEx.filter((p) => p.categoryId === 15);
    } else if (state.showcaseFilter === "image") {
      list = allEx.filter((p) => p.example.type === "image" || (p.example.type === "visual-recipe" && p.categoryId !== 15));
    } else if (state.showcaseFilter === "text") {
      list = allEx.filter((p) => p.example.type === "text");
    }

    const weight = (p) => {
      const t = p.example.type;
      if (t === "before-after") return 0;
      if (t === "image") return 1;
      if (t === "visual-recipe" && p.example.previewImage) return 2;
      if (t === "text") return 3;
      return 4;
    };
    list.sort((a, b) => weight(a) - weight(b) || a.id - b.id);

    grid.innerHTML = list
      .map((p) => {
        const ex = p.example;
        const cat = CATS_BY_ID.get(p.categoryId);
        let media = "";
        if (ex.type === "before-after") {
          media = `<div class="sc-media">${createBeforeAfterHTML(ex, `sc-${p.id}`)}</div>`;
        } else if (ex.type === "image") {
          media = `
            <div class="sc-media">
              <div class="sc-img-wrap" data-zoom-src="${escapeHtml(ex.image)}" data-zoom-cap="${escapeHtml(p.title + " — " + ex.caption)}">
                <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" loading="lazy" />
                <span class="media-badge">${escapeHtml(cleanModelSearchId(ex.model))}</span>
              </div>
            </div>
          `;
        } else if (ex.type === "visual-recipe" && ex.previewImage) {
          media = `
            <div class="sc-media">
              <div class="sc-img-wrap" data-zoom-src="${escapeHtml(ex.previewImage)}" data-zoom-cap="${escapeHtml(p.title + " — " + ex.caption)}">
                <img src="${escapeHtml(ex.previewImage)}" alt="${escapeHtml(p.title)}" loading="lazy" />
                <span class="media-badge ba-badge">${escapeHtml(ex.previewBadge || "Исходник для ретуши")}</span>
              </div>
            </div>
          `;
        }

        const textOut =
          ex.type === "text" ? `<pre class="sc-text-output">${escapeHtml(ex.output)}</pre>` : "";

        return `
          <article class="sc-card">
            ${media}
            <div class="sc-body">
              <div class="p-card-tags">
                <span class="prompt-num">#${p.id}</span>
                <span class="tag-sub">${escapeHtml(cat ? cat.name : "")}</span>
                ${renderModelChip(ex.model, p.isPhoto, true)}
              </div>
              <h3 class="sc-title">${escapeHtml(p.title)}</h3>
              ${ex.caption ? `<p class="sc-caption">${escapeHtml(ex.caption)}</p>` : ""}
              <div class="sc-filled"><strong>Входные данные:</strong> ${escapeHtml(ex.filledSummary)}</div>
              ${textOut}
              <div class="sc-foot">
                <button class="btn btn-primary btn-sm" data-open-prompt="${p.id}" style="flex:1">Открыть промпт и подставить своё</button>
                <button class="btn btn-outline btn-sm" data-copy-prompt="${p.id}">Копировать</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    initBeforeAfterSliders(grid);
  }

  // ==================== PROMPT BUILDER VIEW ====================
  const BUILDER_SCHEMAS = {
    photo: {
      fields: [
        { id: "subject", label: "Главный объект или человек", hint: "что/кто в кадре, одежда, материал, цвет", type: "textarea", rows: 2, demo: "Матовый стеклянный флакон парфюма янтарного цвета с деревянной крышкой" },
        { id: "action", label: "Задача (генерация с нуля или ретушь)", hint: "например: предметное фото / заменить фон на загруженном фото", type: "input", demo: "Коммерческая предметная фотосъёмка для карточки Wildberries" },
        { id: "scene", label: "Окружение и фон", hint: "чистый белый фон, мраморная полка, студия, интерьер", type: "input", demo: "Стоит на светлом бежевом травертиновом подиуме, рядом сухая веточка хлопка, нейтральный тёплый фон" },
        { id: "light", label: "Освещение и атмосфера", hint: "студийные софтбоксы, утренний свет из окна, кино-свет", type: "input", demo: "Мягкий рассеянный утренний свет из окна слева, лёгкие прозрачные тени, контровой блеск на стекле" },
        { id: "format", label: "Ракурс и формат кадра", hint: "3:4 для WB/Ozon, 1:1, 9:16 Stories, 16:9", type: "input", demo: "Фронтальный ракурс чуть выше уровня предмета, вертикальный формат 3:4, малая глубина резкости" },
        { id: "limits", label: "Ограничения (чего не делать)", hint: "без текста, сохранить лицо, без пластиковой кожи", type: "input", demo: "Без надписей и водяных знаков, реалистичные отражения, без лишнего шума и искажений геометрии" },
      ],
      assemble(v) {
        const parts = [];
        if (v.action) parts.push(`${v.action}:`);
        if (v.subject) parts.push(v.subject + ".");
        if (v.scene) parts.push(`Окружение и фон: ${v.scene}.`);
        if (v.light) parts.push(`Освещение: ${v.light}.`);
        if (v.format) parts.push(`Композиция и формат: ${v.format}.`);
        if (v.limits) parts.push(`Важно: ${v.limits}.`);
        parts.push("Высокое качество, коммерческий фотореализм, чёткая детализация.");
        return parts.join("\n\n");
      },
    },
    text: {
      fields: [
        { id: "role", label: "1. Роль нейросети", hint: "кем она должна быть", type: "input", demo: "опытный маркетолог и специалист по карточкам Wildberries" },
        { id: "context", label: "2. Контекст и исходные данные", hint: "кто вы, что за продукт/ситуация, для кого", type: "textarea", rows: 2, demo: "Мы продаём женский льняной костюм оверсайз (5 400 ₽) для аудитории 25–40 лет. Главные плюсы: 100% белорусский лён, не просвечивает, 4 цвета." },
        { id: "task", label: "3. Конкретная задача", hint: "одна измеримая цель", type: "textarea", rows: 2, demo: "Напиши продающее описание для карточки товара и 5 тезисов для слайдов инфографики." },
        { id: "format", label: "4. Формат ответа", hint: "объём, списки, таблица, сколько вариантов", type: "input", demo: "Описание до 1200 знаков с короткими абзацами и буллитами + список из 5 заголовков для инфографики по 3–5 слов." },
        { id: "limits", label: "5. Ограничения (чего избегать)", hint: "без штампов, тон, запретные слова", type: "input", demo: "Тон дружелюбный и конкретный. Без штампов «идеальное качество», «неповторимый стиль» и лишних восклицательных знаков." },
      ],
      assemble(v) {
        const parts = [];
        if (v.role) parts.push(`Ты — ${v.role}.`);
        if (v.context) parts.push(`Контекст: ${v.context}`);
        if (v.task) parts.push(`Задача: ${v.task}`);
        if (v.format) parts.push(`Формат ответа: ${v.format}`);
        if (v.limits) parts.push(`Ограничения: ${v.limits}`);
        return parts.join("\n\n");
      },
    },
  };

  function renderBuilderForm(fillDemo = false) {
    const schema = BUILDER_SCHEMAS[state.builderMode];
    const form = $("#builderForm");
    form.innerHTML = schema.fields
      .map((f) => {
        const val = fillDemo ? f.demo : "";
        const ctrl =
          f.type === "textarea"
            ? `<textarea id="bf-${f.id}" rows="${f.rows || 2}" placeholder="${escapeHtml(f.demo)}">${escapeHtml(val)}</textarea>`
            : `<input type="text" id="bf-${f.id}" value="${escapeHtml(val)}" placeholder="${escapeHtml(f.demo)}" />`;
        return `
          <div class="field-group">
            <label for="bf-${f.id}">${escapeHtml(f.label)} <small>— ${escapeHtml(f.hint)}</small></label>
            ${ctrl}
          </div>
        `;
      })
      .join("");

    $$("input, textarea", form).forEach((el) => {
      el.addEventListener("input", updateBuilderOutput);
    });
    updateBuilderOutput();
  }

  function updateBuilderOutput() {
    const schema = BUILDER_SCHEMAS[state.builderMode];
    const vals = {};
    let hasAny = false;
    for (const f of schema.fields) {
      const el = $(`#bf-${f.id}`);
      const v = el ? el.value.trim() : "";
      vals[f.id] = v;
      if (v) hasAny = true;
    }
    const text = hasAny
      ? schema.assemble(vals)
      : "Заполните хотя бы пару полей слева — или нажмите «Заполнить примером», чтобы увидеть готовый промпт по формуле сборника.";
    $("#builderOutput").textContent = text;
    $("#builderChars").textContent = `${hasAny ? text.length : 0} симв.`;
  }

  // ==================== GUIDE VIEW ====================
  function renderGuideExtras() {
    const wrap = $("#quickRefiners");
    wrap.innerHTML = QUICK_REFINERS.map(
      (txt) => `<button class="refiner-chip" data-copy="${escapeHtml(txt)}">${escapeHtml(txt)}</button>`
    ).join("");

    const tableWrap = $("#guideDirectTable");
    if (tableWrap) {
      const sortedCats = [...DB.categories].sort((a, b) => a.priority - b.priority);
      tableWrap.innerHTML = `
        <table class="direct-table">
          <thead>
            <tr>
              <th>Группа промптов</th>
              <th>Вкладка на arena.ai</th>
              <th>Лучшие модели в режиме Direct (клик = копировать ID)</th>
              <th>Совет по выбору</th>
            </tr>
          </thead>
          <tbody>
            ${sortedCats
              .map(
                (c) => `
              <tr>
                <td>
                  <button type="button" class="direct-cat-btn" data-jump-cat="${c.id}">${escapeHtml(c.name)}</button>
                </td>
                <td><span class="direct-tab-pill">${escapeHtml(c.directTab)}</span></td>
                <td>
                  <div class="direct-models-row">
                    ${c.models.map((m, idx) => renderModelChip(m, c.isPhoto, idx === 0)).join("")}
                  </div>
                </td>
                <td class="muted" style="font-size:12.5px">${escapeHtml(c.directTip)}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `;
    }
  }

  // ==================== NAVIGATION & LIGHTBOX ====================
  function switchView(viewName) {
    state.view = viewName;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
    if (viewName === "showcase") renderShowcase();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openLightbox(src, caption = "") {
    $("#lightboxImg").src = src;
    $("#lightboxCaption").textContent = caption;
    $("#lightbox").hidden = false;
  }

  function closeLightbox() {
    $("#lightbox").hidden = true;
    $("#lightboxImg").src = "";
  }

  function openMobileSidebar() {
    $("#sidebar").classList.add("open");
    $("#sidebarBackdrop").classList.add("open");
  }

  function closeMobileSidebar() {
    $("#sidebar").classList.remove("open");
    $("#sidebarBackdrop").classList.remove("open");
  }

  // ==================== GLOBAL EVENT WIRING ====================
  function bindEvents() {
    // Top nav
    $$(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    $("#brandHome").addEventListener("click", () => {
      state.category = "all";
      state.subtopic = "all";
      state.quick = "all";
      state.search = "";
      $("#searchInput").value = "";
      $("#searchClear").hidden = true;
      syncSidebarActive();
      syncQuickPills();
      renderSubtopics();
      applyFiltersAndRender();
      switchView("catalog");
    });

    // Hero CTA shortcuts
    $("#heroRetouchBtn").addEventListener("click", () => {
      state.category = 15;
      state.subtopic = "all";
      state.quick = "all";
      state.visibleCount = PAGE_SIZE;
      syncSidebarActive();
      syncQuickPills();
      renderSubtopics();
      applyFiltersAndRender();
      $(".workspace").scrollIntoView({ behavior: "smooth" });
    });

    $("#heroPhotoBtn").addEventListener("click", () => {
      state.category = "all";
      state.subtopic = "all";
      state.quick = "photo";
      state.visibleCount = PAGE_SIZE;
      syncSidebarActive();
      syncQuickPills();
      renderSubtopics();
      applyFiltersAndRender();
      $(".workspace").scrollIntoView({ behavior: "smooth" });
    });

    $("#heroShowcaseBtn").addEventListener("click", () => switchView("showcase"));

    // Fav quick button
    $("#favQuickBtn").addEventListener("click", () => {
      state.category = "all";
      state.subtopic = "all";
      state.quick = "favorites";
      state.visibleCount = PAGE_SIZE;
      syncSidebarActive();
      syncQuickPills();
      renderSubtopics();
      applyFiltersAndRender();
      switchView("catalog");
      $(".workspace").scrollIntoView({ behavior: "smooth" });
    });

    // Search
    let searchTimer = null;
    const searchInput = $("#searchInput");
    const searchClear = $("#searchClear");
    searchInput.addEventListener("input", () => {
      searchClear.hidden = !searchInput.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.search = searchInput.value;
        state.visibleCount = PAGE_SIZE;
        applyFiltersAndRender();
      }, 90);
    });

    searchClear.addEventListener("click", () => {
      searchInput.value = "";
      searchClear.hidden = true;
      state.search = "";
      state.visibleCount = PAGE_SIZE;
      applyFiltersAndRender();
      searchInput.focus();
    });

    // Sort
    $("#sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      state.visibleCount = PAGE_SIZE;
      applyFiltersAndRender();
    });

    // Quick preset pills
    $$("#quickPills .pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.quick = pill.dataset.quick;
        if (state.quick !== "all") {
          state.category = "all";
          state.subtopic = "all";
          syncSidebarActive();
          renderSubtopics();
        }
        state.visibleCount = PAGE_SIZE;
        syncQuickPills();
        applyFiltersAndRender();
      });
    });

    // Reset filters
    $("#resetFiltersBtn").addEventListener("click", () => {
      state.category = "all";
      state.subtopic = "all";
      state.quick = "all";
      state.search = "";
      searchInput.value = "";
      searchClear.hidden = true;
      state.visibleCount = PAGE_SIZE;
      syncSidebarActive();
      syncQuickPills();
      renderSubtopics();
      applyFiltersAndRender();
    });

    // Load more
    $("#loadMoreBtn").addEventListener("click", () => {
      state.visibleCount += PAGE_SIZE;
      applyFiltersAndRender();
    });

    // Mobile sidebar
    $("#mobileCatBtn").addEventListener("click", openMobileSidebar);
    $("#sidebarClose").addEventListener("click", closeMobileSidebar);
    $("#sidebarBackdrop").addEventListener("click", closeMobileSidebar);

    // Showcase filter tabs
    $$("#showcaseTabs .pill").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.showcaseFilter = tab.dataset.sc;
        $$("#showcaseTabs .pill").forEach((t) => t.classList.toggle("active", t === tab));
        renderShowcase();
      });
    });

    // Builder controls
    $$("[data-bmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.builderMode = btn.dataset.bmode;
        $$("[data-bmode]").forEach((b) => b.classList.toggle("active", b === btn));
        renderBuilderForm(false);
      });
    });

    $("#builderFillDemoBtn").addEventListener("click", () => renderBuilderForm(true));
    $("#builderClearBtn").addEventListener("click", () => renderBuilderForm(false));
    $("#builderCopyBtn").addEventListener("click", () => {
      const txt = $("#builderOutput").textContent;
      if (txt.startsWith("Заполните хотя бы")) {
        showToast("Сначала заполните поля или нажмите «Заполнить примером»");
        return;
      }
      copyToClipboard(txt, "Собранный промпт скопирован!");
    });

    // Modal controls
    $("#modalCloseBtn").addEventListener("click", closePromptModal);
    $("#promptModal").addEventListener("click", (e) => {
      if (e.target === $("#promptModal")) closePromptModal();
    });

    $("#modalFavBtn").addEventListener("click", () => {
      if (!state.activePromptId) return;
      toggleFavorite(state.activePromptId);
      syncModalFavBtn();
    });

    $("#modalResetVars").addEventListener("click", () => {
      state.activeVars = {};
      $$("#modalFillerInputs input").forEach((inp) => (inp.value = ""));
      renderLivePromptText();
    });

    $$("#modalPhotoMods .mod-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const type = chip.dataset.modType;
        const val = chip.dataset.val;
        const wasActive = chip.classList.contains("active");
        $$(`#modalPhotoMods .mod-chip[data-mod-type="${type}"]`).forEach((c) => c.classList.remove("active"));
        if (wasActive) {
          state.activeMods[type] = "";
        } else {
          chip.classList.add("active");
          state.activeMods[type] = val;
        }
        renderLivePromptText();
      });
    });

    $("#modalCopyBtn").addEventListener("click", () => {
      const p = PROMPTS_BY_ID.get(state.activePromptId);
      if (!p) return;
      copyToClipboard(buildFinalPromptText(p, true), "Готовый промпт скопирован!");
    });

    $("#modalCopyRawBtn").addEventListener("click", () => {
      const p = PROMPTS_BY_ID.get(state.activePromptId);
      if (!p) return;
      copyToClipboard(p.prompt, "Шаблон промпта скопирован!");
    });

    $("#modalPrevBtn").addEventListener("click", () => navigateModal(-1));
    $("#modalNextBtn").addEventListener("click", () => navigateModal(1));

    // Lightbox controls
    $("#lightboxClose").addEventListener("click", closeLightbox);
    $("#lightbox").addEventListener("click", (e) => {
      if (e.target === $("#lightbox")) closeLightbox();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!$("#lightbox").hidden) closeLightbox();
        else if (!$("#promptModal").hidden) closePromptModal();
        else closeMobileSidebar();
      }
    });

    // Delegated clicks for prompt cards, showcase cards, copy snippets, models, lightbox zoom
    document.addEventListener("click", (e) => {
      const modelBtn = e.target.closest("[data-copy-model]");
      if (modelBtn) {
        e.stopPropagation();
        const mid = modelBtn.dataset.copyModel;
        copyToClipboard(mid, `Модель «${mid}» скопирована — вставьте в поиск Model ⌄ на arena.ai`);
        return;
      }

      const jumpCat = e.target.closest("[data-jump-cat]");
      if (jumpCat) {
        state.category = Number(jumpCat.dataset.jumpCat);
        state.subtopic = "all";
        state.quick = "all";
        state.visibleCount = PAGE_SIZE;
        syncSidebarActive();
        syncQuickPills();
        renderSubtopics();
        applyFiltersAndRender();
        switchView("catalog");
        return;
      }

      const openBtn = e.target.closest("[data-open-prompt]");
      if (openBtn) {
        openPromptModal(openBtn.dataset.openPrompt);
        return;
      }

      const copyBtn = e.target.closest("[data-copy-prompt]");
      if (copyBtn) {
        const p = PROMPTS_BY_ID.get(Number(copyBtn.dataset.copyPrompt));
        if (p) copyToClipboard(p.prompt, `Промпт #${p.id} скопирован!`);
        return;
      }

      const favBtn = e.target.closest("[data-toggle-fav]");
      if (favBtn) {
        toggleFavorite(Number(favBtn.dataset.toggleFav));
        return;
      }

      const snippet = e.target.closest("[data-copy]");
      if (snippet) {
        copyToClipboard(snippet.dataset.copy, "Фраза скопирована!");
        return;
      }

      const zoomEl = e.target.closest("[data-zoom-src]");
      if (zoomEl) {
        openLightbox(zoomEl.dataset.zoomSrc, zoomEl.dataset.zoomCap || "");
      }
    });
  }

  function navigateModal(delta) {
    const idx = state.filteredList.findIndex((p) => p.id === state.activePromptId);
    const next = state.filteredList[idx + delta];
    if (next) openPromptModal(next.id);
  }

  function toggleFavorite(id) {
    if (state.favorites.has(id)) {
      state.favorites.delete(id);
      showToast(`Убрано из избранного (#${id})`);
    } else {
      state.favorites.add(id);
      showToast(`Добавлено в избранное (#${id})`);
    }
    saveFavorites();
    // Refresh star icons in DOM without jarring scroll
    $$(`[data-toggle-fav="${id}"]`).forEach((btn) => {
      btn.classList.toggle("active", state.favorites.has(id));
    });
    if (state.quick === "favorites") applyFiltersAndRender();
  }

  // ==================== BOOT ====================
  function init() {
    initTheme();
    updateFavBadges();
    $("#navExamplesCount").textContent = DB.meta.totalExamples;
    const exPill = $('#quickPills [data-quick="examples"]');
    if (exPill) exPill.textContent = `С примерами генераций (${DB.meta.totalExamples})`;
    const scAll = $('#showcaseTabs [data-sc="all"]');
    if (scAll) scAll.textContent = `Все примеры (${DB.meta.totalExamples})`;
    const scBa = $('#showcaseTabs [data-sc="before-after"]');
    if (scBa) {
      scBa.hidden = DB.meta.beforeAfterExamples === 0;
      scBa.textContent = `Ретушь До / После (${DB.meta.beforeAfterExamples})`;
    }
    const singleImgCount = DB.meta.visualExamples - DB.meta.beforeAfterExamples;
    const scImg = $('#showcaseTabs [data-sc="image"]');
    if (scImg) {
      scImg.hidden = singleImgCount === 0;
      scImg.textContent = `Фото, дизайн и видео (${singleImgCount})`;
    }
    const scTxt = $('#showcaseTabs [data-sc="text"]');
    if (scTxt) scTxt.textContent = `Текст, бизнес, код, Excel (${DB.meta.textExamples})`;
    renderSidebar();
    renderHeroSpotlight();
    renderBuilderForm(true);
    renderGuideExtras();
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    const urlCat = Number(params.get("cat"));
    if (urlCat >= 1 && urlCat <= 20) {
      state.category = urlCat;
      syncSidebarActive();
      renderSubtopics();
    }
    applyFiltersAndRender();
    const urlView = params.get("view");
    if (urlView && ["catalog", "showcase", "builder", "guide"].includes(urlView)) {
      switchView(urlView);
    }
    const urlModal = Number(params.get("modal"));
    if (urlModal >= 1 && urlModal <= 1000) {
      openPromptModal(urlModal);
    }
  }

  init();
})();
