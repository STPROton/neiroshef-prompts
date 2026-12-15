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
  const STORAGE_COLLECTIONS = "neuroshef_collections_v1";
  const STORAGE_THEME = "neuroshef_theme_v3";
  const PAGE_SIZE = 50;

  const DEFAULT_FOLDERS = [
    { id: "general", name: "📌 Общее", builtin: true },
    { id: "photo", name: "📸 Фотосессии", builtin: true },
    { id: "wb", name: "🛍️ WB / Ozon", builtin: true },
    { id: "work", name: "✍️ Тексты и работа", builtin: true },
  ];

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
    activeCollection: "all", // all | folderId
    search: "",
    sort: "priority", // priority | examples | id
    visibleCount: PAGE_SIZE,
    showcaseFilter: "visual", // visual | before-after | portraits | products | lifestyle | design | video | text | all
    showcaseLayout: "masonry", // masonry | grid
    showcaseSearch: "",
    builderMode: "photo", // photo | text
    builderChips: {}, // { groupId: value }
    builderPresetIdx: -1,
    favorites: new Set(loadFavorites()),
    collections: loadCollections(),
    cardVars: new Map(), // promptId -> { ph: val }
    openInlineCards: new Set(),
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

  function loadCollections() {
    try {
      const raw = localStorage.getItem(STORAGE_COLLECTIONS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.folders) && parsed.map && typeof parsed.map === "object") {
          return parsed;
        }
      }
    } catch {}
    return { folders: DEFAULT_FOLDERS.map((f) => ({ ...f })), map: {} };
  }

  function saveCollections() {
    try {
      localStorage.setItem(STORAGE_COLLECTIONS, JSON.stringify(state.collections));
    } catch {}
  }

  function getPromptFolderId(id) {
    return state.collections.map[String(id)] || "general";
  }

  function getFolderById(fid) {
    return state.collections.folders.find((f) => f.id === fid) || state.collections.folders[0];
  }

  function computeLiveStats() {
    const allEx = DB.prompts.filter((p) => p.example);
    const ba = allEx.filter((p) => p.example.type === "before-after");
    const img = allEx.filter((p) => p.example.type === "image");
    const vid = allEx.filter((p) => p.example.type === "video");
    const txt = allEx.filter((p) => p.example.type === "text");
    const visual = allEx.filter((p) => p.example.type === "before-after" || p.example.type === "image" || p.example.type === "video");
    return {
      total: allEx.length,
      visual: visual.length,
      beforeAfter: ba.length,
      portraits: visual.filter((p) => p.categoryId === 13).length,
      products: visual.filter((p) => p.categoryId === 11).length,
      lifestyle: visual.filter((p) => p.categoryId === 12).length,
      design: visual.filter((p) => p.categoryId === 14).length,
      cartoon: visual.filter((p) => p.categoryId === 21).length,
      video: visual.filter((p) => p.categoryId === 20 || p.example.type === "video").length,
      text: txt.length,
      singleImages: img.length,
      videos: vid.length,
    };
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
    // 3. Cross-origin iframe bridge to parent portal (always assist when embedded)
    if (!copied && window.self !== window.top) {
      try {
        window.parent.postMessage({ type: "neiroshef-copy", text }, "*");
        copied = true;
      } catch {}
    }
    showToast(copied ? successMsg : "Не удалось скопировать автоматически — выделите текст вручную");
    return copied;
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
        <img src="${escapeHtml(ex.beforeImage)}" alt="${escapeHtml(ex.beforeLabel || "До")}" loading="lazy" draggable="false" />
        <div class="ba-after-wrap">
          <img src="${escapeHtml(ex.afterImage)}" alt="${escapeHtml(ex.afterLabel || "После")}" loading="lazy" draggable="false" />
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
        percent = Math.max(0, Math.min(100, pct));
        afterWrap.style.clipPath = `inset(0 0 0 ${percent}%)`;
        divider.style.left = `${percent}%`;
        handle.style.left = `${percent}%`;
      }

      function updateFromClientX(clientX) {
        const rect = slider.getBoundingClientRect();
        if (!rect.width) return;
        const pct = ((clientX - rect.left) / rect.width) * 100;
        setPos(pct);
        if (hint) hint.style.opacity = "0";
      }

      slider.addEventListener("dragstart", (e) => e.preventDefault());

      slider.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        dragging = true;
        try {
          slider.setPointerCapture(e.pointerId);
        } catch {}
        updateFromClientX(e.clientX);
      });

      slider.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        e.preventDefault();
        updateFromClientX(e.clientX);
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        try {
          if (e && e.pointerId !== undefined) slider.releasePointerCapture(e.pointerId);
        } catch {}
      };
      slider.addEventListener("pointerup", stopDrag);
      slider.addEventListener("pointercancel", stopDrag);
      slider.addEventListener("lostpointercapture", () => { dragging = false; });

      slider.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { setPos(percent - 5); e.preventDefault(); }
        if (e.key === "ArrowRight") { setPos(percent + 5); e.preventDefault(); }
        if (e.key === "Home") { setPos(0); e.preventDefault(); }
        if (e.key === "End") { setPos(100); e.preventDefault(); }
      });

      setPos(50);
    });
  }

  // Helper: extract clean searchable model string for arena.ai Search models input
  function cleanModelSearchId(label) {
    if (!label) return "";
    if (/nano[\s-]?banana/i.test(label)) return "nano-banana-2";
    if (label.includes("gpt-image-2.6")) return "gpt-image-2.6-flare";
    if (label.includes("seedream-5.5")) return "seedream-5.5";
    if (label.includes("seedream-5.0-pro")) return "seedream-5.0-pro";
    if (label.includes("mai-image-2.7")) return "mai-image-2.7";
    return label;
  }

  function displayModelBadge(label) {
    if (!label) return "";
    if (/nano[\s-]?banana/i.test(label)) return "Nano Banana 2/3";
    return cleanModelSearchId(label);
  }

  function renderModelChip(label, isPhoto = false, isTop = false) {
    const isAutoVideo = /автовыбор|Google Flow|Раздел Video|Кадр-превью/i.test(label);
    if (isAutoVideo) {
      return `<span class="model-chip">${escapeHtml(label)}</span>`;
    }
    const searchKey = cleanModelSearchId(label);
    return `<button type="button" class="model-chip-copy ${isPhoto ? "photo-model" : ""} ${isTop ? "top-pick" : ""}" data-copy-model="${escapeHtml(searchKey)}" title="Нажмите, чтобы скопировать название модели для поиска на arena.ai">${isTop ? "★ " : ""}${escapeHtml(label)}</button>`;
  }

  function aspectClass(aspect) {
    if (aspect === "9:16") return "aspect-9-16";
    if (aspect === "16:9") return "aspect-16-9";
    if (aspect === "4:3") return "aspect-4-3";
    return "";
  }

  // ==================== HERO SPOTLIGHT ====================
  const HERO_FEATURED_IDS = [706, 735, 629, 630, 704];
  const TOP_SHOWCASE_ORDER = [706, 629, 630, 603, 634, 602, 735, 704, 502, 504, 505, 533, 519, 510, 1001, 682, 673, 583, 1061, 695, 586, 1011, 970, 593, 1031, 973, 608, 1070];
  const TOP_RANK = new Map(TOP_SHOWCASE_ORDER.map((id, idx) => [id, idx]));

  function renderHeroSpotlight() {
    const container = $("#heroSpotlight");
    const curated = HERO_FEATURED_IDS.map((id) => PROMPTS_BY_ID.get(id)).filter((p) => p && p.example);
    const baPrompts = DB.prompts.filter((p) => p.example && p.example.type === "before-after");
    const imgPrompts = DB.prompts.filter((p) => p.example && p.example.type === "image");
    const recipeWithImg = DB.prompts.filter((p) => p.example && p.example.type === "visual-recipe" && p.example.previewImage);
    const items = curated.length ? curated : baPrompts.length ? baPrompts : imgPrompts.length ? imgPrompts : recipeWithImg;

    if (!items.length) {
      container.innerHTML = `
        <div style="padding:10px 6px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <strong style="font-size:14.5px">🎯 Лучшие модели на arena.ai (Direct)</strong>
            <span class="direct-tab-pill">Клик = копировать ID</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary)"><strong>Фото и ретушь (Model ⌄ → Image):</strong></div>
          <div class="direct-models-row">
            ${renderModelChip("Nano Banana 2/3", true, true)}
            ${renderModelChip("seedream-5.5", true, false)}
            ${renderModelChip("seedream-5.0-pro", true, false)}
            ${renderModelChip("gpt-image-2.6-flare", true, false)}
            ${renderModelChip("mai-image-2.7", true, false)}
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
        <span class="spotlight-caption" title="${escapeHtml(active.title)}">${escapeHtml(active.title)} · ${escapeHtml(displayModelBadge(ex.model))}</span>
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
    const photoIds = [15, 11, 13, 12, 14, 21]; // Retouching & Photos first, AI Cartoons organically right below!
    const textIds = [6, 5, 4, 7, 8, 1, 2, 9, 10, 3];
    const techIds = [20, 16, 17, 18, 19];

    const renderList = (ids, target) => {
      target.innerHTML = ids
        .map((id) => {
          const cat = CATS_BY_ID.get(id);
          if (!cat) return "";
          const cls = id === 15 ? "cat-retouch" : id === 21 ? "cat-cartoon-item" : cat.isPhoto ? "cat-photo-item" : "";
          const active = state.category === id ? "active" : "";
          const badge = `${cat.count}`;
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
      if (state.quick === "cartoon" && p.categoryId !== 21) return false;
      if (state.quick === "photo" && (!p.isPhoto || p.categoryId === 21)) return false;
      if (state.quick === "examples" && !p.example) return false;
      if (state.quick === "wb" && ![6, 11, 15].includes(p.categoryId)) return false;
      if (state.quick === "video" && p.categoryId !== 20) return false;
      if (state.quick === "featured" && !p.featured) return false;
      if (state.quick === "favorites") {
        if (!state.favorites.has(p.id)) return false;
        if (state.activeCollection !== "all" && getPromptFolderId(p.id) !== state.activeCollection) return false;
      }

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
            ? p.example.type === "before-after" || p.example.type === "image" || p.example.type === "video"
              ? 5
              : p.example.type === "visual-recipe" && p.example.previewImage
              ? 3
              : p.example.type === "text"
              ? 2
              : 1
            : 0;
        const diffEx = exScore(b) - exScore(a);
        if (diffEx !== 0) return diffEx;
        if (exScore(a) === 5 && exScore(b) === 5) {
          const rA = TOP_RANK.has(a.id) ? TOP_RANK.get(a.id) : 999;
          const rB = TOP_RANK.has(b.id) ? TOP_RANK.get(b.id) : 999;
          if (rA !== rB) return rA - rB;
        }
        const pA = CATS_BY_ID.get(a.categoryId).priority;
        const pB = CATS_BY_ID.get(b.categoryId).priority;
        if (pA !== pB) return pA - pB;
        return a.id - b.id;
      });
    } else if (state.sort === "examples") {
      list.sort((a, b) => {
        const s = (p) =>
          p.example
            ? p.example.type === "before-after" || p.example.type === "image" || p.example.type === "video"
              ? 4
              : p.example.type === "visual-recipe" && p.example.previewImage
              ? 2
              : 1
            : 0;
        const d = s(b) - s(a);
        if (d !== 0) return d;
        const rA = TOP_RANK.has(a.id) ? TOP_RANK.get(a.id) : 999;
        const rB = TOP_RANK.has(b.id) ? TOP_RANK.get(b.id) : 999;
        if (rA !== rB) return rA - rB;
        return a.id - b.id;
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
    } else if (state.quick === "cartoon") {
      const cat = CATS_BY_ID.get(21);
      if (cat) {
        cfg = {
          title: "Лучшие модели для создания ИИ-мультиков (персонажи, кадры, оживление и сценарии)",
          tab: cat.directTab,
          models: cat.models,
          tip: cat.directTip,
          isPhoto: true,
          isRetouch: false,
        };
      }
    } else if (state.quick === "photo") {
      cfg = {
        title: "Топ-5 моделей для генерации и ретуши фото",
        tab: "Image",
        models: ["seedream-5.5", "seedream-5.0-pro", "Nano Banana 2/3", "gpt-image-2.6-flare", "mai-image-2.7"],
        tip: "Откройте Model ⌄ → Image: для ретуши и замены фона берите Nano Banana 2/3 (на бонусной платформе доступна новейшая Nano Banana 3 до 2K), для портретов и предметки WB/Ozon — seedream-5.5 и seedream-5.0-pro, для дизайна и стикеров — gpt-image-2.6-flare и mai-image-2.7. Клик по чипу копирует точный код для поиска.",
        isPhoto: true,
        isRetouch: false,
      };
    } else if (state.quick === "wb") {
      cfg = {
        title: "Лучшие модели на arena.ai (Direct) для селлеров WB и Ozon",
        tab: "Image + Text",
        models: ["seedream-5.0-pro", "seedream-5.5", "Nano Banana 2/3", "gpt-image-2.6-flare", "claude-sonnet-5-5-high", "gpt-6-luna-max"],
        tip: "Для предметных фото и белого фона (вкладка Image): seedream-5.0-pro, seedream-5.5, Nano Banana 2/3 и gpt-image-2.6-flare. Для SEO-названий, описаний карточек и ответов на отзывы (вкладка Text): claude-sonnet-5-5-high и gpt-6-luna-max.",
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
        title: "Топ-модели на arena.ai (кликните по чипу, чтобы скопировать точный код для поиска)",
        tab: "Image / Text / Code",
        models: ["seedream-5.5", "seedream-5.0-pro", "Nano Banana 2/3", "gpt-image-2.6-flare", "mai-image-2.7", "claude-sonnet-5-5-high", "gpt-6-luna-max"],
        tip: "Выберите слева любую из 21 группы — здесь сразу появится точная подсказка, какие модели в режиме Direct лучше всего подходят именно для этой задачи.",
        isPhoto: false,
        isRetouch: false,
      };
    }

    if (!cfg) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    const isCartoonBanner = state.category === 21 || state.quick === "cartoon";
    banner.className = `direct-banner ${cfg.isRetouch ? "is-retouch" : cfg.isPhoto ? "is-photo" : ""}`;
    if (isCartoonBanner) {
      banner.innerHTML = `
        <div class="direct-banner-top">
          <span class="direct-banner-label">🧸 Что и где генерировать для ИИ-мультика (3 разных инструмента — не перепутайте!)</span>
        </div>
        <div class="cartoon-route-grid">
          <div class="cartoon-route-step">
            <div class="cartoon-route-head">1. 🖼️ Картинки, герои и кадры</div>
            <div class="cartoon-route-where"><strong>Model ⌄ → Image</strong> (или бонусная студия)</div>
            <div class="direct-models-row">
              ${renderModelChip("Nano Banana 2/3", true, true)}
              ${renderModelChip("seedream-5.5", true, false)}
              ${renderModelChip("gpt-image-2.6-flare", true, false)}
            </div>
          </div>
          <div class="cartoon-route-step is-video-step">
            <div class="cartoon-route-head">2. 🎬 Оживление в видео со звуком</div>
            <div class="cartoon-route-where"><strong>НЕ в Nano Banana!</strong> Фото-модели видео не делают.</div>
            <div class="direct-models-row">
              <span class="model-chip">🎬 Вкладка Video (arena.ai)</span>
              <span class="model-chip">🎬 Google Flow → Видео → Кадры</span>
            </div>
          </div>
          <div class="cartoon-route-step">
            <div class="cartoon-route-head">3. ✍️ Сценарий и раскадровка</div>
            <div class="cartoon-route-where"><strong>Model ⌄ → Text</strong> (текстовый чат)</div>
            <div class="direct-models-row">
              ${renderModelChip("claude-sonnet-5-5-high", false, true)}
              ${renderModelChip("gpt-6-luna-max", false, false)}
            </div>
          </div>
        </div>
      `;
      return;
    }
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

  function buildCardFilledText(p) {
    const vars = state.cardVars.get(p.id) || {};
    let text = p.prompt;
    if (p.placeholders && p.placeholders.length) {
      for (const ph of p.placeholders) {
        const val = (vars[ph] || "").trim();
        if (val) text = text.split(`[${ph}]`).join(val);
      }
    }
    return text;
  }

  function renderCardPreviewHTML(p) {
    const vars = state.cardVars.get(p.id) || {};
    let html = escapeHtml(p.prompt);
    if (p.placeholders && p.placeholders.length) {
      for (const ph of p.placeholders) {
        const escPh = escapeHtml(ph);
        const token = `[${escPh}]`;
        const val = (vars[ph] || "").trim();
        if (val) {
          html = html.split(token).join(`<span class="ph-filled">${escapeHtml(val)}</span>`);
        } else {
          html = html.split(token).join(`<span class="ph-unfilled">[${escPh}]</span>`);
        }
      }
    }
    return html;
  }

  function getCardFilledCount(p) {
    if (!p.placeholders || !p.placeholders.length) return 0;
    const vars = state.cardVars.get(p.id) || {};
    return p.placeholders.filter((ph) => (vars[ph] || "").trim().length > 0).length;
  }

  function renderCollectionsBar() {
    const bar = $("#collectionsBar");
    if (!bar) return;
    if (state.quick !== "favorites") {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    bar.hidden = false;
    const totalFavs = state.favorites.size;
    const folderCounts = new Map();
    for (const id of state.favorites) {
      const fid = getPromptFolderId(id);
      folderCounts.set(fid, (folderCounts.get(fid) || 0) + 1);
    }

    const pills = [
      `<button type="button" class="col-pill ${state.activeCollection === "all" ? "active" : ""}" data-col-filter="all">Все избранные (${totalFavs})</button>`,
      ...state.collections.folders.map((f) => {
        const cnt = folderCounts.get(f.id) || 0;
        const del = f.builtin
          ? ""
          : `<span class="col-del-btn" data-col-del="${escapeHtml(f.id)}" title="Удалить папку">&times;</span>`;
        return `<button type="button" class="col-pill ${state.activeCollection === f.id ? "active" : ""}" data-col-filter="${escapeHtml(f.id)}">${escapeHtml(f.name)} (${cnt})${del}</button>`;
      }),
      `<button type="button" class="col-add-btn" id="addCollectionBtn">+ Новая папка</button>`,
    ];

    bar.innerHTML = `<span class="col-bar-label">Папки:</span>${pills.join("")}`;
  }

  function renderCardHTML(p) {
    const isFav = state.favorites.has(p.id);
    const ex = p.example;
    let mediaHtml = "";

    if (ex && ex.type === "before-after") {
      const baCls = ex.aspect === "4:3" ? "is-ba aspect-4-3" : "is-ba";
      const portCls = p.categoryId === 13 || p.categoryId === 15 ? "is-portrait" : "";
      mediaHtml = `
        <div class="p-card-media ${baCls} ${portCls}" data-open-prompt="${p.id}">
          <div class="ba-thumb">
            <img src="${escapeHtml(ex.beforeImage)}" alt="До" loading="lazy" />
            <img src="${escapeHtml(ex.afterImage)}" alt="После" loading="lazy" />
          </div>
          <span class="media-badge ba-badge">До / После · Интерактив</span>
        </div>
      `;
    } else if (ex && ex.type === "video") {
      const aspCls = aspectClass(ex.aspect);
      mediaHtml = `
        <div class="p-card-media p-card-video-wrap ${aspCls}" data-open-prompt="${p.id}">
          <video class="p-card-video" src="${escapeHtml(ex.video)}" ${ex.poster ? `poster="${escapeHtml(ex.poster)}"` : ""} muted loop playsinline autoplay preload="metadata"></video>
          <span class="media-badge video-ex-badge">🎬 Видео ${escapeHtml(ex.aspect || "")}</span>
          <span class="video-play-pill">🔊 Со звуком</span>
        </div>
      `;
    } else if (ex && ex.type === "image") {
      const aspCls = aspectClass(ex.aspect);
      const portCls = p.categoryId === 13 ? "is-portrait" : "";
      mediaHtml = `
        <div class="p-card-media ${aspCls} ${portCls}" data-open-prompt="${p.id}">
          <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" loading="lazy" />
          <span class="media-badge">${escapeHtml(displayModelBadge(ex.model || "Пример генерации"))}</span>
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

    const hasPlaceholders = Array.isArray(p.placeholders) && p.placeholders.length > 0;
    const isInlineOpen = state.openInlineCards.has(p.id);
    const filledCount = getCardFilledCount(p);
    const vars = state.cardVars.get(p.id) || {};

    let inlineBarHtml = "";
    let inlineDrawerHtml = "";
    if (hasPlaceholders) {
      inlineBarHtml = `
        <div class="card-inline-bar">
          <button type="button" class="card-inline-toggle ${isInlineOpen ? "open" : ""}" data-toggle-inline="${p.id}">
            ✏️ ${isInlineOpen ? "Скрыть поля" : `Подставить своё (${p.placeholders.length})`}
          </button>
          ${filledCount > 0 ? `<span class="inline-filled-badge" data-inline-badge="${p.id}">Заполнено ${filledCount}/${p.placeholders.length}</span>` : `<span class="inline-filled-badge" data-inline-badge="${p.id}" hidden></span>`}
        </div>
      `;
      if (isInlineOpen) {
        const inputsHtml = p.placeholders
          .map(
            (ph) => `
            <div class="inline-var-row">
              <label>[${escapeHtml(ph)}]</label>
              <input type="text" data-card-var-id="${p.id}" data-card-var-key="${escapeHtml(ph)}" value="${escapeHtml(vars[ph] || "")}" placeholder="Введите значение..." />
            </div>
          `
          )
          .join("");
        inlineDrawerHtml = `
          <div class="card-inline-filler" data-inline-drawer="${p.id}">
            ${inputsHtml}
            <div class="inline-filler-foot">
              <button type="button" class="btn-link" data-reset-card-vars="${p.id}">Сбросить</button>
              <button type="button" class="btn btn-sm btn-primary" data-copy-prompt="${p.id}">Скопировать с заменой</button>
            </div>
          </div>
        `;
      }
    }

    const folderTag =
      isFav && state.quick === "favorites"
        ? `<span class="card-col-tag">${escapeHtml(getFolderById(getPromptFolderId(p.id)).name)}</span>`
        : "";

    return `
      <article class="p-card ${ex ? "has-example" : ""} ${mediaHtml ? "has-media" : "text-only"}" data-card-id="${p.id}">
        ${mediaHtml}
        <div class="p-card-body">
          <div class="p-card-top">
            <div class="p-card-tags">
              <span class="prompt-num">#${p.id}</span>
              ${p.subtopic ? `<span class="tag-sub" title="${escapeHtml(p.subtopic)}">${escapeHtml(p.subtopic)}</span>` : ""}
              ${p.needsUpload ? `<span class="tag-upload">📎 Своё фото</span>` : ""}
              ${p.isVideoGen ? `<span class="tag-video-gen">🎬 Для видео</span>` : ""}
              ${folderTag}
            </div>
            <button class="fav-star ${isFav ? "active" : ""}" data-toggle-fav="${p.id}" title="В избранное" aria-label="В избранное">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            </button>
          </div>
          <h3 class="p-card-title" data-open-prompt="${p.id}">${escapeHtml(p.title)}</h3>
          <p class="p-card-purpose">${escapeHtml(p.purpose)}</p>
          <div class="p-card-preview" data-open-prompt="${p.id}">
            <div class="p-card-preview-text" data-card-preview="${p.id}">${renderCardPreviewHTML(p)}</div>
          </div>
          ${inlineBarHtml}
          ${inlineDrawerHtml}
          <div class="p-card-models">${modelsHtml}</div>
        </div>
        <div class="p-card-actions">
          <button class="btn btn-outline" data-open-prompt="${p.id}">
            ${ex ? "Пример и настройка" : "Открыть промпт"}
          </button>
          <button class="btn btn-primary" data-copy-prompt="${p.id}">${filledCount > 0 ? "Копировать ✓" : "Копировать"}</button>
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
        cartoon: "ИИ-мультики и анимация (Категория 21)",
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
    renderCollectionsBar();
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
    // Inherit any inline card variables already entered by the user
    const savedCardVars = state.cardVars.get(p.id) || {};
    state.activeVars = { ...savedCardVars };
    state.activeMods = { aspect: "", style: "" };

    const cat = CATS_BY_ID.get(p.categoryId);
    $("#modalId").textContent = `#${p.id}`;
    $("#modalCategory").textContent = cat ? cat.name : "";
    $("#modalSubtopic").textContent = p.subtopic || "";
    $("#modalSubtopic").hidden = !p.subtopic;
    $("#modalTitle").textContent = p.title;
    $("#modalPurpose").textContent = p.purpose ? `Для чего: ${p.purpose}` : "";
    $("#modalTip").textContent = p.tip;

    // Models: crystal-clear per-prompt route so beginners never mix Image vs Video vs Text!
    let routeLabel = "Лучшие модели (arena.ai Direct):";
    let routeTab = cat ? `Model ⌄ → ${cat.directTab}` : "";
    if (p.isVideoGen) {
      routeLabel = "🎬 Где генерировать видео (не в моделях для картинок!):";
      routeTab = "Вкладка Video или Google Flow → Видео";
    } else if (p.isPhoto) {
      routeLabel = "🖼️ Где генерировать картинку (arena.ai Direct):";
      routeTab = "Model ⌄ → Image";
    } else if (p.categoryId === 16) {
      routeLabel = "💻 Лучшие модели для кода (arena.ai Direct):";
      routeTab = "Model ⌄ → Code";
    } else {
      routeLabel = "✍️ Лучшие модели для текста (arena.ai Direct):";
      routeTab = "Model ⌄ → Text";
    }
    const directTabBadge = routeTab ? `<span class="direct-tab-pill ${p.isVideoGen ? "is-video-pill" : ""}">${escapeHtml(routeTab)}</span>` : "";
    $("#modalModelsRow").innerHTML =
      `<span class="muted" style="font-size:12.5px;font-weight:700">${escapeHtml(routeLabel)}</span> ${directTabBadge} ` +
      p.models.map((m, idx) => renderModelChip(m, p.isPhoto, idx === 0 && !p.isVideoGen)).join("");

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
      } else if (ex.type === "video") {
        const aspCls = aspectClass(ex.aspect);
        exBox.innerHTML = `
          <div class="modal-example-head">
            <span>🎬 Готовый видео-пример ИИ-мультика (${escapeHtml(ex.aspect || "видео")} · со звуком)</span>
            ${renderModelChip(ex.model, false, true)}
          </div>
          <video class="modal-example-video ${aspCls}" src="${escapeHtml(ex.video)}" ${ex.poster ? `poster="${escapeHtml(ex.poster)}"` : ""} controls playsinline loop preload="metadata"></video>
          <p class="sc-caption">${escapeHtml(ex.caption)}</p>
          <div class="sc-filled"><strong>Что подставлено в промпт:</strong> ${escapeHtml(ex.filledSummary)}</div>
        `;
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
            <input type="text" id="var-in-${idx}" data-var-key="${escapeHtml(ph)}" value="${escapeHtml(state.activeVars[ph] || "")}" placeholder="Введите своё значение..." />
          </div>
        `
        )
        .join("");

      $$("input[data-var-key]", fillerInputs).forEach((inp) => {
        inp.addEventListener("input", () => {
          state.activeVars[inp.dataset.varKey] = inp.value;
          state.cardVars.set(p.id, { ...state.activeVars });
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
    const navPool = state.view === "showcase" && state.showcaseList && state.showcaseList.length ? state.showcaseList : state.filteredList;
    const idxInList = navPool.findIndex((item) => item.id === p.id);
    $("#modalPrevBtn").disabled = idxInList <= 0;
    $("#modalNextBtn").disabled = idxInList === -1 || idxInList >= navPool.length - 1;

    renderLivePromptText();

    const modal = $("#promptModal");
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    $("#modalBody").scrollTop = 0;
  }

  function closePromptModal() {
    const closingId = state.activePromptId;
    $$("#modalExample video").forEach((v) => {
      try { v.pause(); } catch {}
    });
    $("#modalExample").innerHTML = "";
    $("#promptModal").hidden = true;
    document.body.style.overflow = "";
    state.activePromptId = null;
    if (closingId) {
      const card = $(`[data-card-id="${closingId}"]`);
      const p = PROMPTS_BY_ID.get(closingId);
      if (card && p) card.outerHTML = renderCardHTML(p);
    }
  }

  function syncModalFavBtn() {
    if (!state.activePromptId) return;
    const isFav = state.favorites.has(state.activePromptId);
    $("#modalFavBtn").classList.toggle("active", isFav);
    const sel = $("#modalCollectionSelect");
    if (sel) {
      const currentFid = getPromptFolderId(state.activePromptId);
      sel.innerHTML =
        `<option value="">${isFav ? "Папка:" : "+ В папку..."}</option>` +
        state.collections.folders
          .map(
            (f) =>
              `<option value="${escapeHtml(f.id)}" ${isFav && currentFid === f.id ? "selected" : ""}>${escapeHtml(f.name)}</option>`
          )
          .join("");
    }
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

  // ==================== SHOWCASE GALLERY VIEW (PINTEREST MASONRY v3.0) ====================
  function renderShowcase() {
    const grid = $("#showcaseGrid");
    const emptyEl = $("#showcaseEmpty");
    const allEx = DB.prompts.filter((p) => p.example);
    const q = state.showcaseSearch.trim().toLowerCase();
    let list = allEx;

    if (state.showcaseFilter === "visual") {
      list = allEx.filter((p) => p.example.type === "before-after" || p.example.type === "image" || p.example.type === "video");
    } else if (state.showcaseFilter === "before-after") {
      list = allEx.filter((p) => p.example.type === "before-after");
    } else if (state.showcaseFilter === "portraits") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after") && p.categoryId === 13);
    } else if (state.showcaseFilter === "products") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after") && p.categoryId === 11);
    } else if (state.showcaseFilter === "lifestyle") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after") && p.categoryId === 12);
    } else if (state.showcaseFilter === "design") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after") && p.categoryId === 14);
    } else if (state.showcaseFilter === "cartoon") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after" || p.example.type === "video") && p.categoryId === 21);
    } else if (state.showcaseFilter === "video") {
      list = allEx.filter((p) => (p.example.type === "image" || p.example.type === "before-after" || p.example.type === "video") && (p.categoryId === 20 || p.example.type === "video"));
    } else if (state.showcaseFilter === "text") {
      list = allEx.filter((p) => p.example.type === "text");
    }

    if (q) {
      list = list.filter((p) => {
        const hay = `${p.id} ${p.title} ${p.purpose} ${p.subtopic} ${p.example.model || ""} ${p.example.caption || ""} ${p.example.filledSummary || ""}`.toLowerCase();
        return q.split(/\s+/).every((t) => hay.includes(t));
      });
    }

    const weight = (p) => {
      const t = p.example.type;
      if (t === "before-after" || t === "image" || t === "video") return 0;
      if (t === "visual-recipe" && p.example.previewImage) return 2;
      if (t === "text") return 3;
      return 4;
    };
    list.sort((a, b) => {
      const dw = weight(a) - weight(b);
      if (dw !== 0) return dw;
      const rA = TOP_RANK.has(a.id) ? TOP_RANK.get(a.id) : 999;
      const rB = TOP_RANK.has(b.id) ? TOP_RANK.get(b.id) : 999;
      if (rA !== rB) return rA - rB;
      return a.id - b.id;
    });

    if (!list.length) {
      state.showcaseList = [];
      grid.innerHTML = "";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    state.showcaseList = list;
    if (emptyEl) emptyEl.hidden = true;

    const isMasonry = state.showcaseLayout === "masonry" && state.showcaseFilter !== "text";
    grid.classList.toggle("showcase-masonry", isMasonry);

    if (isMasonry) {
      const renderPinHTML = (p) => {
        const ex = p.example;
        const isFav = state.favorites.has(p.id);
        const modelShort = displayModelBadge(ex.model || "");
        let mediaBlock = "";

        if (ex.type === "before-after") {
          mediaBlock = `
            <div class="pin-media">
              ${createBeforeAfterHTML(ex, `sc-${p.id}`)}
            </div>
          `;
        } else if (ex.type === "video") {
          const aspCls = aspectClass(ex.aspect);
          mediaBlock = `
            <div class="pin-media pin-media-video">
              <div class="pin-overlay-top">
                <div class="pin-badges">
                  <span class="pin-pill">#${p.id} · 🎬 Видео ${escapeHtml(ex.aspect || "")}</span>
                  ${modelShort ? `<span class="pin-pill pin-pill-model">${escapeHtml(modelShort)}</span>` : ""}
                </div>
                <div class="pin-quick-btns">
                  <button type="button" class="pin-icon-btn ${isFav ? "active" : ""}" data-toggle-fav="${p.id}" title="В избранное" aria-label="В избранное">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  </button>
                </div>
              </div>
              <video class="pin-video ${aspCls}" src="${escapeHtml(ex.video)}" ${ex.poster ? `poster="${escapeHtml(ex.poster)}"` : ""} controls loop playsinline preload="metadata"></video>
            </div>
          `;
        } else if (ex.type === "image") {
          mediaBlock = `
            <div class="pin-media">
              <div class="pin-overlay-top">
                <div class="pin-badges">
                  <span class="pin-pill">#${p.id}</span>
                  ${modelShort ? `<span class="pin-pill pin-pill-model">${escapeHtml(modelShort)}</span>` : ""}
                </div>
                <div class="pin-quick-btns">
                  <button type="button" class="pin-icon-btn ${isFav ? "active" : ""}" data-toggle-fav="${p.id}" title="В избранное" aria-label="В избранное">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  </button>
                </div>
              </div>
              <div class="pin-img-wrap" data-zoom-src="${escapeHtml(ex.image)}" data-zoom-cap="${escapeHtml(p.title + " — " + (ex.caption || ""))}">
                <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" loading="lazy" />
              </div>
            </div>
          `;
        } else {
          mediaBlock = `
            <div class="pin-text-box" data-open-prompt="${p.id}">
              <div class="p-card-text-ex-head">
                <span class="text-ex-pill">#${p.id} · Текст</span>
                <span class="text-ex-model">${escapeHtml(modelShort)}</span>
              </div>
              <pre class="pin-text-preview">${escapeHtml(ex.output || ex.caption || "")}</pre>
            </div>
          `;
        }

        return `
          <article class="pin-card">
            ${mediaBlock}
            <div class="pin-body">
              <h3 class="pin-title" data-open-prompt="${p.id}">${escapeHtml(p.title)}</h3>
              ${ex.caption ? `<p class="pin-caption">${escapeHtml(ex.caption)}</p>` : ""}
              <div class="pin-foot">
                <button class="btn btn-primary btn-sm" data-open-prompt="${p.id}" style="flex:1">Открыть / Настроить</button>
                <button class="btn btn-outline btn-sm" data-copy-prompt="${p.id}">Копировать</button>
              </div>
            </div>
          </article>
        `;
      };

      const w = window.innerWidth;
      const colCount = w >= 1240 ? 4 : w >= 900 ? 3 : w >= 580 ? 2 : 1;
      state.lastMasonryCols = colCount;
      const buckets = Array.from({ length: colCount }, () => []);
      list.forEach((p, idx) => buckets[idx % colCount].push(renderPinHTML(p)));
      grid.innerHTML = buckets
        .map((cards) => `<div class="masonry-col">${cards.join("")}</div>`)
        .join("");
    } else {
      grid.innerHTML = list
        .map((p) => {
          const ex = p.example;
          const cat = CATS_BY_ID.get(p.categoryId);
          let media = "";
          if (ex.type === "before-after") {
            media = `<div class="sc-media">${createBeforeAfterHTML(ex, `sc-${p.id}`)}</div>`;
          } else if (ex.type === "video") {
            const aspCls = aspectClass(ex.aspect);
            media = `
              <div class="sc-media">
                <div class="sc-img-wrap sc-video-wrap ${aspCls}">
                  <video class="sc-video" src="${escapeHtml(ex.video)}" ${ex.poster ? `poster="${escapeHtml(ex.poster)}"` : ""} controls loop playsinline preload="metadata"></video>
                  <span class="media-badge video-ex-badge">🎬 Видео ${escapeHtml(ex.aspect || "")}</span>
                </div>
              </div>
            `;
          } else if (ex.type === "image") {
            const aspCls = aspectClass(ex.aspect);
            const portCls = p.categoryId === 13 ? "is-portrait" : "";
            media = `
              <div class="sc-media">
                <div class="sc-img-wrap ${aspCls} ${portCls}" data-zoom-src="${escapeHtml(ex.image)}" data-zoom-cap="${escapeHtml(p.title + " — " + ex.caption)}">
                  <img src="${escapeHtml(ex.image)}" alt="${escapeHtml(p.title)}" loading="lazy" />
                  <span class="media-badge">${escapeHtml(displayModelBadge(ex.model))}</span>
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
    }

    initBeforeAfterSliders(grid);
  }

  // ==================== PROMPT BUILDER 3.0 VIEW (6 UNIVERSAL BEGINNER CATEGORIES) ====================
  const BUILDER_TIPS = {
    photo: "💡 Совет: для создания фото с нуля на основной платформе (Model ⌄ → Image) берите seedream-5.5, seedream-5.0-pro, gpt-image-2.6-flare или Nano Banana 2/3, а на бонусной платформе доступна новейшая Nano Banana 3 (до 2K).",
    retouch: "📎 Как использовать: нажмите «+» (Add files), прикрепите ваше фото → выберите Nano Banana 2/3 (на основной платформе или новейшую Nano Banana 3 на бонусной платформе) либо seedream-5.5 → отправьте собранный промпт.",
    text: "💡 Совет: для живого русского текста без штампов лучше всего подходят claude-sonnet-5-5-high и gpt-6-luna-max.",
    study: "💡 Совет: для объяснений, конспектов и задач отлично подходят gpt-6-luna-max, gemini-3.8-flash-high и deepseek-v4.1-flash-max (а для самых сложных разборов — режимы Agent или Max).",
    work: "💡 Совет: для резюме, таблиц Excel, писем клиентам и бизнес-планов выбирайте gpt-6-luna-max или claude-sonnet-5-5-high, а для очень сложных многошаговых задач — режимы Agent или Max.",
    video: "🎬 ВАЖНО (не для фото-моделей!): Nano Banana 2/3, seedream-5.5 и gpt-image видео НЕ делают. Чтобы создать ролик или оживить картинку, переключитесь во вкладку Video на основной платформе arena.ai (видео-модель подберётся автоматически) либо откройте бонусную студию Google Flow → Видео → Кадры (вкладка «VPN и Бонус» в кабинете).",
    cartoon: "🧸 Что и где делать: 🖼️ Картинки, герои и кадры — в Model ⌄ → Image (Nano Banana 2/3, seedream-5.5, gpt-image-2.6-flare или Nano Banana 3 в бонусной студии). 🎬 Оживление кадра в видео (НЕ в Nano Banana!) — только во вкладке Video на arena.ai или в Google Flow → Видео → Кадры. ✍️ Сценарии и раскадровка — в Model ⌄ → Text (claude-sonnet-5-5-high).",
  };

  const BUILDER_PRESETS = {
    photo: [
      {
        label: "👤 Красивый портрет",
        values: {
          subject: "Молодая девушка в уютном светлом свитере с тёплой естественной улыбкой, живой взгляд в камеру",
          scene: "Уютное кафе с мягким размытым фоном, тёплые огни и окно рядом",
          light: "Мягкий тёплый дневной свет из окна, приятные естественные тени",
          details: "Натуральная кожа без эффекта пластика, чёткие глаза, живые волосы",
          limits: "Без надписей, водяных знаков и лишних предметов в кадре",
        },
      },
      {
        label: "🌄 Природа и пейзаж",
        values: {
          subject: "Спокойное горное озеро с кристально чистой водой, в которой отражаются вершины гор и облака",
          scene: "На переднем плане зелёный луг с цветами и сосны, вдали лёгкий утренний туман",
          light: "Тёплый золотой свет рассвета, солнечные лучи сквозь облака",
          details: "Максимальная чёткость природы, реалистичные цвета без перенасыщения",
          limits: "Без людей, проводов, текста и рамок",
        },
      },
      {
        label: "🏠 Идея для интерьера",
        values: {
          subject: "Современная уютная гостиная в светлых тёплых тонах с удобным бежевым диваном, деревянным столиком и живыми растениями",
          scene: "Большие светлые окна, лёгкие шторы, мягкий ковёр на паркетном полу, минималистичный декор",
          light: "Естественный мягкий дневной свет из окна и тёплая подсветка торшера",
          details: "Ровные линии стен, натуральные материалы дерева и ткани, реальный живой интерьер",
          limits: "Без людей, без мусора и без надписей",
        },
      },
      {
        label: "🛍️ Фото товара",
        values: {
          subject: "Стильный флакон крема / сыворотки в минималистичной упаковке",
          scene: "Стоит на светлом каменном подиуме, рядом зелёная веточка, чистый светлый фон с пустым местом сверху",
          light: "Мягкий студийный свет сбоку, аккуратная естественная тень под товаром",
          details: "Чёткая фактура упаковки, чистые блики, коммерческий вид для карточки товара",
          limits: "Без постороннего текста, искажений и лишних деталей",
        },
      },
      {
        label: "🎁 Открытка / поздравление",
        values: {
          subject: "Нежный букет свежих пионов и эвкалипта в стеклянной вазе на светлом столике",
          scene: "Светлый воздушный фон с мягкими солнечными бликами и свободным местом сверху для подписи",
          light: "Тёплый мягкий утренний свет, праздничное уютное настроение",
          details: "Нежная пастельная палитра, чёткие лепестки и капли росы",
          limits: "Без текста (надпись добавлю сам), без рамок и логотипов",
        },
      },
    ],
    retouch: [
      {
        label: "🏞️ Заменить фон",
        values: {
          task: "Аккуратно заменить обычный домашний фон на светлый современный интерьер (или красивый городской парк) в мягком естественном размытии",
          keep: "Точно сохранить лицо, мимику, причёску, позу и одежду человека с загруженного фото без изменений",
          adjust: "Согласовать свет и оттенок на лице и плечах с новым фоном, сделать края волос максимально естественными",
          limits: "Не менять черты лица, без эффекта пластиковой кожи и без надписей",
        },
      },
      {
        label: "✨ Улучшить качество и свет",
        values: {
          task: "Улучшить резкость, чёткость и освещение фотографии: убрать тусклость, лёгкий шум и жёсткие тени на лице",
          keep: "Сохранить полностью исходную композицию, фон, одежду и естественные черты лица 1 в 1",
          adjust: "Сделать цвета чистыми и сбалансированными, убрать жирный блеск на коже, сохранив живую текстуру",
          limits: "Ничего не дорисовывать лишнего, не превращать лицо в кукольное",
        },
      },
      {
        label: "👔 Примерить новую одежду",
        values: {
          task: "Переодеть человека с фото в стильный кэжуал-образ: бежевое пальто и белый базовый свитер",
          keep: "Сохранить точно лицо, причёску, фигуру, позу и фон с исходного фото",
          adjust: "Естественная посадка ткани, реалистичные складки и тени одежды в тон общему свету",
          limits: "Не менять черты лица и пропорции тела, без логотипов на одежде",
        },
      },
      {
        label: "🧹 Убрать лишнее с фото",
        values: {
          task: "Аккуратно удалить случайных прохожих, провода и лишние предметы на заднем плане",
          keep: "Оставить главного человека (или объект) и основное окружение полностью без изменений",
          adjust: "Естественно заполнить освободившийся фон так, чтобы не было следов ретуши и размытых пятен",
          limits: "Не менять освещение, позу и детали главного объекта",
        },
      },
      {
        label: "🕰️ Отреставрировать старое фото",
        values: {
          task: "Бережно восстановить старую фотографию: убрать царапины, заломы, пыль, размытие и аккуратно добавить естественные цвета",
          keep: "Максимально точно сохранить реальные черты лиц, выражение глаз, причёски и одежду людей",
          adjust: "Сделать чёткие реалистичные детали и мягкий естественный свет, как на аккуратно восстановленном снимке",
          limits: "Не выдумывать новые черты лица и не делать искусственную «нейросетевую» гладкость",
        },
      },
    ],
    text: [
      {
        label: "💌 Деловое письмо / сообщение",
        values: {
          what: "Вежливое и чёткое сообщение клиенту (или коллеге) с предложением перенести встречу на завтра в 14:00",
          audience: "Деловой партнёр, с которым уже общаемся на «вы»",
          facts: "Причина — накладка по срочному проекту; извиниться без лишней суеты и предложить удобное окно",
          tone: "Спокойный, уважительный, доброжелательный",
          limits: "Коротко (3–5 предложений), без канцеляризмов и лишней воды",
        },
      },
      {
        label: "📱 Пост для соцсетей",
        values: {
          what: "Живой интересный пост для Telegram / ВК с личным наблюдением и полезным советом",
          audience: "Подписчики, которым важны простые и практичные советы на каждый день",
          facts: "Тема: как экономить по 1 часу в день с помощью простых привычек. Дать 3 конкретных шага и вопрос в конце",
          tone: "Дружелюбный, разговорный, как от живого человека",
          limits: "До 900 знаков, короткие абзацы, без банальных штампов и кучи эмодзи",
        },
      },
      {
        label: "🎉 Поздравление своими словами",
        values: {
          what: "Тёплое душевное поздравление с днём рождения без избитых стишков",
          audience: "Близкий друг / коллега (35 лет), любит путешествия, хороший кофе и чувство юмора",
          facts: "Поблагодарить за поддержку и пожелать новых ярких поездок, спокойствия и сил на все задумки",
          tone: "Искренний, тёплый, с лёгкой улыбкой",
          limits: "До 5–6 предложений, без шаблонных фраз «счастья, здоровья, успехов в труде»",
        },
      },
      {
        label: "🛍️ Описание товара / объявления",
        values: {
          what: "Понятное продающее описание для объявления на Авито или карточки товара",
          audience: "Обычные покупатели, которым важны честные характеристики и состояние",
          facts: "Продаётся [название товара], состояние отличное, главные плюсы: [3 преимущества], причина продажи / комплектация",
          tone: "Честный, понятный и вызывающий доверие",
          limits: "Короткие абзацы и список плюсов, без навязчивой рекламы",
        },
      },
      {
        label: "📝 Переписать текст красивее",
        values: {
          what: "Отредактировать мой черновик: убрать повторы, сделать текст гладким, грамотным и лёгким для чтения",
          audience: "Широкая аудитория / клиенты",
          facts: "Исходный текст: [вставьте ваш черновик сюда]",
          tone: "Естественный, аккуратный и живой",
          limits: "Сохранить весь исходный смысл, не добавлять выдуманные факты",
        },
      },
    ],
    study: [
      {
        label: "💡 Объяснить простыми словами",
        values: {
          topic: "Как работает сложный процент и инфляция (или впишите любую сложную тему)",
          level: "Новичок — хочу понять суть с нуля без заумных терминов",
          task: "Объясни максимально просто, на 2 понятных примерах из обычной жизни, и подведи краткий итог в 3 пунктах",
          format: "Короткие абзацы, выделение главных мыслей и наглядный расчёт на примере",
        },
      },
      {
        label: "📚 План реферата / доклада",
        values: {
          topic: "Влияние искусственного интеллекта на повседневную работу людей",
          level: "Студент / школьник, нужна чёткая логичная структура",
          task: "Составь подробный план (введение, 3–4 основные главы с подпунктами, заключение) и набросай главные тезисы для каждого пункта",
          format: "Структурированный список с короткими пояснениями к каждому разделу",
        },
      },
      {
        label: "🇬🇧 Помощь с английским",
        values: {
          topic: "Повседневное общение в поездке / на работе (уровень A2–B1)",
          level: "Базовый, хочу говорить увереннее и естественнее",
          task: "Дай 10 живых фраз с переводом и примерами, объясни частые ошибки и проведи со мной короткий мини-диалог для практики",
          format: "Удобная таблица: Фраза → Перевод → Когда говорить + 1 вопрос для начала диалога",
        },
      },
      {
        label: "🧮 Разобрать задачу по шагам",
        values: {
          topic: "Условие задачи: [вставьте текст задачи или вопроса]",
          level: "Нужно не просто списать ответ, а понять логику решения",
          task: "Разбери решение шаг за шагом, объясняя, почему мы делаем именно это действие, и проверь итоговый ответ",
          format: "Нумерованные шаги 1-2-3 с понятными комментариями и итоговой проверкой",
        },
      },
      {
        label: "📋 Конспект длинного текста",
        values: {
          topic: "Текст / статья / лекция: [вставьте текст ниже]",
          level: "Нужно быстро вытащить самую суть без потери важных деталей",
          task: "Сделай сжатый конспект: главная идея в 2 предложениях, 5–7 ключевых выводов и список терминов/цифр",
          format: "Короткие списки с подзаголовками, чтобы можно было пробежать глазами за 1 минуту",
        },
      },
    ],
    work: [
      {
        label: "📄 Усилить резюме",
        values: {
          task: "Переписать блок опыта работы и достижений в резюме, чтобы оно выделялось среди кандидатов",
          context: "Должность: [ваша должность], опыт [N] лет. Что делал(а): [опишите своими словами 3–5 обязанностей]",
          result: "5–6 сильных пунктов в формате «Что сделал → Какой результат это дало» + краткий блок «О себе» на 3 строки",
          limits: "Без штампов «стрессоустойчивый, коммуникабельный», только понятные факты",
        },
      },
      {
        label: "📊 Формула для Excel / таблицы",
        values: {
          task: "Написать готовую формулу для Excel / Google Таблиц под мою задачу",
          context: "В колонке A — названия товаров, в B — закупочная цена, в C — цена продажи. Нужно посчитать прибыль и процент наценки без ошибок при пустых строках",
          result: "Готовая формула (на русском и английском), куда её вставить и короткое объяснение как она работает",
          limits: "Только стандартные формулы без сложных макросов",
        },
      },
      {
        label: "💬 Вежливый ответ клиенту",
        values: {
          task: "Написать спокойный, уверенный и доброжелательный ответ на сложный вопрос или претензию клиента",
          context: "Ситуация: [опишите, что написал клиент и что вы можете ему предложить]",
          result: "2 готовых варианта ответа: короткий и чуть более подробный",
          limits: "Без оправданий, без спора и без грубости — спокойно и по делу",
        },
      },
      {
        label: "💡 Идеи для продвижения",
        values: {
          task: "Придумать 10 простых и реальных способов привлечь клиентов с небольшим бюджетом",
          context: "Ниша: [ваш бизнес / услуга], город [город или онлайн], средний чек [сумма]",
          result: "Список из 10 идей с оценкой: что сделать первым делом уже на этой неделе",
          limits: "Без банальностей вроде «сделайте качественный продукт» — только конкретные шаги",
        },
      },
      {
        label: "📋 План задач на неделю",
        values: {
          task: "Разложить большой хаотичный список дел на понятный спокойный план по дням недели",
          context: "Мои цели и задачи: [перечислите всё, что нужно успеть], свободного времени примерно [N] часов в день",
          result: "Таблица по дням (Пн–Пт): 1 главная задача дня + 2 второстепенные, без перегрузки",
          limits: "Реалистичный темп с запасом времени на непредвиденные дела",
        },
      },
    ],
    video: [
      {
        label: "🌊 Оживить готовую картинку",
        values: {
          action: "Плавное живое движение на основе загруженного фото: лёгкий ветер колышет волосы и одежду, мягко движутся облака и блики света",
          camera: "Очень медленный плавный наезд камеры вперёд, стабильная картинка без тряски",
          mood: "Естественная реалистичная атмосфера, цвета и свет как на исходной фотографии",
          format: "Плавный ролик 5 секунд, естественная физика движений без искажения лица",
        },
      },
      {
        label: "📱 Сценарий короткого ролика",
        values: {
          action: "Напиши готовый сценарий ролика на 30 секунд для Reels / Shorts / VK Клипов на тему: [ваша тема]",
          camera: "Пошаговая смена кадров каждые 3–4 секунды, чтобы зритель досмотрел до конца",
          mood: "Динамичная, понятная и живая подача с цепляющей первой фразой",
          format: "Таблица: Секунда | Что снимать в кадре | Что говорить голосом + подпись к видео",
        },
      },
      {
        label: "🌿 Красивый пейзаж в движении",
        values: {
          action: "Океанские волны мягко накатывают на песчаный берег на закате, чайки пролетают вдалеке, золотые блики играют на воде",
          camera: "Плавный кинематографичный полёт камеры вдоль береговой линии",
          mood: "Тёплый золотой час, спокойное умиротворяющее настроение, высокое качество",
          format: "Широкоформатное видео 16:9, плавная реалистичная съёмка без текста",
        },
      },
      {
        label: "🛍️ Видео-обзор товара",
        values: {
          action: "Плавный рекламный облет камеры вокруг [ваш товар] на светлом подиуме: переливаются блики света, видны все детали текстуры",
          camera: "Медленное круговое движение камеры на 90 градусов с мягким фокусом",
          mood: "Чистый студийный свет, дорогой аккуратный коммерческий стиль",
          format: "Вертикальное видео 9:16 для карточки товара или соцсетей, без надписей",
        },
      },
    ],
    cartoon: [
      {
        label: "🧸 3D-герой (Pixar)",
        values: {
          hero: "Милый пушистый рыжий котёнок в белом поварском колпаке и маленьком зелёном фартуке, огромные выразительные глаза, добрая улыбка",
          scene: "С восторгом держит деревянную ложку рядом с миской теста, в воздухе слегка летает мука",
          world: "Уютная сказочная деревянная пекарня с тёплыми лампочками, баночками специй и утренним солнцем из окна",
          keep: "Детализированная пушистая шерсть, мягкий кинематографичный 3D-рендер уровня полнометражного мультфильма",
          limits: "Без текста, без лишних лап и без искажений",
        },
      },
      {
        label: "📋 Лист персонажа (3 ракурса)",
        values: {
          hero: "Симпатичная девочка 7 лет с рыжими косичками, веснушками, в жёлтом дождевике и синих резиновых сапожках",
          scene: "Лист персонажа (character sheet) на чистом светлом фоне: три полных ракурса — спереди, в профиль и со спины, плюс 3 крупных портрета эмоций (радость, удивление, задумчивость)",
          world: "Однотонный нейтральный светло-серый студийный фон для удобного переноса героя в следующие сцены",
          keep: "Одинаковые пропорции тела, лицо, причёска и детали одежды на всех ракурсах 1 в 1",
          limits: "Без подписей, без текста и без лишнего фона",
        },
      },
      {
        label: "📸 Себя / ребёнка в мультик",
        values: {
          hero: "Преврати человека с прикреплённого фото (загружено через «+») в очаровательного 3D-персонажа мультфильма Pixar",
          scene: "Тёплая живая улыбка, доброе выразительное лицо, лёгкий поворот головы к камере",
          world: "Сказочный солнечный парк с мягким золотистым светом и красивым размытым фоном",
          keep: "Обязательно сохранить узнаваемые черты лица, причёску, цвет глаз и характерную улыбку человека с исходного фото 1 в 1",
          limits: "Без искажения лица, без чужой внешности и без текста",
        },
      },
      {
        label: "🎬 Кадр из мультфильма",
        values: {
          hero: "Маленький добрый робот с круглыми светящимися глазами-экранами и потёртым мятным корпусом",
          scene: "Бережно поливает из крошечной лейки первый золотой цветок, пробившийся сквозь камни",
          world: "Волшебный зелёный сад после дождя с каплями росы, папоротниками и солнечными лучами сквозь кроны",
          keep: "Кинематографичная глубина кадра, тёплое сказочное настроение, чистые детали под дальнейшее оживление в видео",
          limits: "Без текста, логотипов и лишних объектов",
        },
      },
      {
        label: "✨ Оживить мультик в видео",
        values: {
          hero: "Оживи 3D-персонажа с загруженного кадра мультфильма (сохраняя его внешность, костюм и стиль 1 в 1)",
          scene: "Герой весело моргает, широко улыбается, поднимает лапку/руку в приветствии и радостно кивает, вокруг мягко летят светящиеся искры",
          world: "Задний фон остаётся стабильным, мягко шевелятся листья и мерцают тёплые огоньки",
          keep: "Плавная мультяшная 3D-анимация 24 fps, плавный наезд камеры, живые естественные движения и тёплый сказочный звук",
          limits: "Без морфинга лица, без резких скачков камеры и без надписей",
        },
      },
      {
        label: "📝 Сценарий + раскадровка",
        values: {
          hero: "Главный герой: [опишите героя, например: ленивый толстый кот Барсик в очках]",
          scene: "Напиши сценарий весёлого ИИ-мультика на 30 секунд (ровно 5 сцен по 6 секунд) для Reels/Shorts с неожиданным смешным финалом",
          world: "Место действия: [например: уютная квартира утром, пока хозяин собирается на работу]",
          keep: "Для каждой из 5 сцен выдай: 1) короткую реплику/озвучку на русском, 2) готовый промпт для генерации кадра, 3) готовый промпт для оживления в видео",
          limits: "Сцены должны логично продолжать друг друга с одним и тем же героем без смены его внешности",
        },
      },
    ],
  };

  const BUILDER_CHIPS = {
    photo: [
      {
        id: "style",
        label: "Стиль картинки",
        options: [
          { label: "Как реальное фото", val: "реалистичная фотография, как на хорошую камеру" },
          { label: "Мультяшный / 3D", val: "симпатичный современный 3D-стиль как в мультфильмах" },
          { label: "Аниме", val: "красивая современная аниме-рисовка" },
          { label: "Акварель / арт", val: "нежная художественная иллюстрация акварелью" },
          { label: "Минимализм", val: "чистый аккуратный минимализм без лишних деталей" },
        ],
      },
      {
        id: "light",
        label: "Освещение",
        options: [
          { label: "Солнечный день", val: "яркий естественный дневной свет" },
          { label: "Мягкий закат", val: "тёплый мягкий свет заката" },
          { label: "Студийный свет", val: "ровный мягкий студийный свет" },
          { label: "Вечерние огни", val: "уютный вечерний свет и тёплые огни фонарей" },
        ],
      },
      {
        id: "aspect",
        label: "Формат",
        options: [
          { label: "3:4 Вертикальное", val: "вертикальный формат 3:4" },
          { label: "1:1 Квадрат", val: "квадратный формат 1:1" },
          { label: "9:16 На телефон", val: "вертикальный формат 9:16 на весь экран телефона" },
          { label: "16:9 Широкое", val: "горизонтальный широкий формат 16:9" },
        ],
      },
    ],
    retouch: [
      {
        id: "preserve",
        label: "Что сохранить",
        options: [
          { label: "Лицо 1 в 1", val: "сохрани точно черты лица, взгляд и мимику без изменений" },
          { label: "Позу и одежду", val: "сохрани исходную позу, фигуру и одежду" },
          { label: "Товар без искажений", val: "сохрани форму, цвет и этикетку товара точно 1 в 1" },
        ],
      },
      {
        id: "quality",
        label: "Аккуратность обработки",
        options: [
          { label: "Живая кожа без пластика", val: "натуральная текстура кожи без кукольного сглаживания" },
          { label: "Ровный свет", val: "аккуратно выровняй освещение и баланс белого под фон" },
          { label: "Мягкое размытие фона", val: "лёгкое естественное размытие заднего плана" },
        ],
      },
    ],
    text: [
      {
        id: "tone",
        label: "Стиль общения",
        options: [
          { label: "Дружелюбный", val: "тон дружелюбный, тёплый и живой" },
          { label: "Деловой", val: "тон вежливый, деловой и строго по делу" },
          { label: "Убедительный", val: "акцент на реальных выгодах, без давления" },
          { label: "С лёгким юмором", val: "лёгкий уместный юмор и живой язык" },
        ],
      },
      {
        id: "length",
        label: "Объём",
        options: [
          { label: "Коротко", val: "сделай текст компактным, до 500 знаков" },
          { label: "Средне (2–3 абзаца)", val: "оптимальный объём — 2–3 коротких абзаца" },
          { label: "Подробно со списком", val: "распиши подробно с пунктами и подзаголовками" },
        ],
      },
    ],
    study: [
      {
        id: "delivery",
        label: "Как объяснять",
        options: [
          { label: "На примерах из жизни", val: "приводи простые понятные примеры из обычной жизни" },
          { label: "По шагам 1-2-3", val: "объясняй строго по шагам от простого к сложному" },
          { label: "В виде таблицы", val: "оформи ключевые отличия в наглядной таблице" },
          { label: "С мини-тестом в конце", val: "в конце задай 3 коротких вопроса для самопроверки" },
        ],
      },
    ],
    work: [
      {
        id: "format",
        label: "Формат результата",
        options: [
          { label: "Готовый шаблон", val: "дай готовый текст/решение, которое можно сразу скопировать" },
          { label: "Таблица плюсов и минусов", val: "сделай наглядную таблицу с плюсами, минусами и выводом" },
          { label: "Чек-лист действий", val: "оформи в виде пошагового чек-листа" },
          { label: "3 варианта на выбор", val: "предложи сразу 3 разных варианта на выбор" },
        ],
      },
    ],
    video: [
      {
        id: "motion",
        label: "Движение камеры",
        options: [
          { label: "Плавный наезд", val: "очень плавное приближение камеры" },
          { label: "Полёт сверху", val: "плавная аэросъёмка сверху" },
          { label: "Замедленная съёмка", val: "красивый плавный slow-mo эффект" },
          { label: "Камера на месте", val: "статичная камера, двигаются только объекты в кадре" },
        ],
      },
      {
        id: "vformat",
        label: "Формат видео",
        options: [
          { label: "9:16 Вертикальное", val: "вертикальный формат 9:16 для телефона и Reels" },
          { label: "16:9 Широкое", val: "широкий горизонтальный формат 16:9" },
        ],
      },
    ],
    cartoon: [
      {
        id: "cstyle",
        label: "Стиль мультика",
        options: [
          { label: "3D Pixar / Disney", val: "современная 3D-анимация в стиле Pixar и Disney с объёмным светом и мягкими текстурами" },
          { label: "Аниме / Ghibli", val: "тёплая рисованная аниме-анимация в духе студии Ghibli с акварельным небом" },
          { label: "Пластилин (стоп-моушн)", val: "уютная пластилиновая стоп-моушн анимация с ручной лепкой и живой фактурой" },
          { label: "Вязаный / фетровый", val: "милый кукольный мультик из мягкого фетра и вязаной пряжи" },
          { label: "Добрая 2D-сказка", val: "тёплая рисованная 2D-анимация как в доброй книжной сказке" },
        ],
      },
      {
        id: "cmood",
        label: "Настроение и свет",
        options: [
          { label: "Сказочный тёплый", val: "тёплый волшебный золотистый свет и уютная сказочная атмосфера" },
          { label: "Яркий солнечный", val: "яркий радостный солнечный день и чистые сочные цвета" },
          { label: "Волшебная ночь", val: "мягкий лунный свет, светлячки и тёплые огоньки фонарей" },
          { label: "Уютный домашний", val: "мягкий свет настольной лампы и домашний уют" },
        ],
      },
      {
        id: "caspect",
        label: "Формат кадра",
        options: [
          { label: "9:16 Reels / Shorts", val: "вертикальный формат 9:16 для Reels и Shorts" },
          { label: "16:9 YouTube / Кино", val: "широкоформатный кадр 16:9 как в кинотеатре" },
          { label: "3:4 Вертикальный", val: "вертикальный формат 3:4" },
          { label: "1:1 Квадрат", val: "квадратный формат 1:1" },
        ],
      },
    ],
  };

  const BUILDER_RANDOM_IDEAS = {
    photo: [
      {
        subject: "Пушистый рыжий кот в уютном вязаном шарфе сидит на подоконнике и смотрит на падающий снег",
        scene: "Тёплая уютная комната с кружкой какао на подоконнике, за стеклом зимний вечер",
        light: "Мягкий тёплый свет настольной лампы и холодные синие сумерки за окном",
        details: "Пушистая шерсть с каждой ворсинкой, уютное сказочное настроение",
        limits: "Без текста и водяных знаков",
      },
      {
        subject: "Свежеиспечённый круассан и чашка капучино с красивым рисунком на пенке",
        scene: "Светлый мраморный столик уютной кофейни у окна, лёгкий пар от кофе",
        light: "Мягкий утренний солнечный свет сбоку",
        details: "Аппетитная хрустящая корочка, естественные цвета, реальное фото",
        limits: "Без надписей и лишних предметов",
      },
      {
        subject: "Уютный деревянный домик в сосновом лесу с тёплым светом в больших окнах",
        scene: "Осенний туманный лес, дорожка из камня, лёгкий дымок из трубы",
        light: "Спокойный вечерний свет заката, тёплое уютное свечение внутри дома",
        details: "Чёткие детали дерева и природы, реалистичная фотография",
        limits: "Без людей и без текста",
      },
    ],
    retouch: [
      {
        task: "Заменить пасмурное серое небо и скучный фон на тёплый солнечный закат на набережной",
        keep: "Точно сохранить лицо, одежду, волосы и позу человека без изменений",
        adjust: "Добавить мягкий тёплый оттенок закатного солнца на волосы и плечи",
        limits: "Без искажения лица и без искусственного блеска",
      },
      {
        task: "Сделать фото с телефона светлее, чётче и аккуратнее, как будто снято в хорошей студии",
        keep: "Сохранить все черты лица, одежду и фон полностью как на оригинале",
        adjust: "Убрать шум, лёгкую размытость и некрасивые тени под глазами",
        limits: "Максимально естественный результат без «пластиковой» кожи",
      },
    ],
    text: [
      {
        what: "Короткий дружелюбный пост-знакомство о себе и своём деле",
        audience: "Новые подписчики в Telegram или соцсетях",
        facts: "Кто я, чем помогаю людям и 2 интересных факта обо мне без пафоса",
        tone: "Живой, открытый и человечный",
        limits: "До 800 знаков, без шаблонных фраз",
      },
      {
        what: "Вежливое сообщение, чтобы мягко отказать в неудобной просьбе и сохранить хорошие отношения",
        audience: "Знакомый или коллега",
        facts: "Сейчас полностью занят(а) другими делами, помочь не смогу, но желаю удачи с вопросом",
        tone: "Тактичный, спокойный, без чувства вины",
        limits: "3–4 коротких предложения",
      },
    ],
    study: [
      {
        topic: "Как устроены нейросети и почему они иногда ошибаются",
        level: "Полный новичок, без технического образования",
        task: "Объясни за 2 минуты на понятных аналогиях из жизни и дай 3 совета, как задавать им вопросы точнее",
        format: "Короткие абзацы и пронумерованный список советов",
      },
      {
        topic: "Основные правила здорового сна и восстановления энергии",
        level: "Для обычной повседневной жизни",
        task: "Собери 5 научно подтверждённых привычек, которые реально работают уже через неделю",
        format: "Короткий чек-лист: Привычка → Почему работает → Как внедрить сегодня",
      },
    ],
    work: [
      {
        task: "Подготовить 5 умных вопросов, которые стоит задать на собеседовании работодателю",
        context: "Собеседование на удалённую работу, важно заранее понять адекватность команды и реальную нагрузку",
        result: "5 тактичных вопросов + пояснение, на что обращать внимание в ответах",
        limits: "Без агрессии и формальных вопросов ради галочки",
      },
      {
        task: "Составить короткое коммерческое предложение на 1 экран для новой услуги",
        context: "Услуга для малого бизнеса / частных клиентов, важно быстро объяснить пользу и цену",
        result: "Готовый шаблон с понятным заголовком, 3 выгодами и мягким призывом написать",
        limits: "Без канцеляризмов и пустых обещаний",
      },
    ],
    video: [
      {
        action: "В прозрачную чашку медленно наливается горячий кофе, поднимается лёгкий пар, солнечный луч проходит сквозь стекло",
        camera: "Крупный план, очень плавное движение камеры слева направо",
        mood: "Уютная утренняя атмосфера, тёплые естественные цвета",
        format: "Вертикальный ролик 9:16, плавное реалистичное движение",
      },
      {
        action: "Мягкий снег плавно падает на уютную вечернюю улицу с тёплыми фонарями и витринами",
        camera: "Медленный плавный пролёт вперёд вдоль улицы",
        mood: "Сказочное зимнее настроение, мягкий свет фонарей",
        format: "Широкий формат 16:9, без текста",
      },
    ],
    cartoon: [
      {
        hero: "Крошечный пушистый ёжик в красном вязаном шарфике и круглых очках",
        scene: "Держит обеими лапками дымящуюся кружку какао с зефирками и счастливо жмурится",
        world: "Уютный домик внутри старого дуба, на полочках баночки с вареньем, за круглым окном падает мягкий осенний дождь",
        keep: "Тёплый свет, чёткие детали шерсти и вязаного шарфа, мультяшная душевность",
        limits: "Без текста и без искажений лап",
      },
      {
        hero: "Весёлый маленький дракончик изумрудного цвета с крошечными крылышками и любопытными золотыми глазами",
        scene: "Случайно чихнул крошечной радужной искоркой и удивлённо смотрит на свой нос",
        world: "Сказочная поляна на вершине холма на закате, вокруг летают светлячки",
        keep: "Объёмный 3D-рендер уровня Pixar, живые эмоции и кинематографичный свет",
        limits: "Без надписей и лишних объектов",
      },
      {
        hero: "Озорная девочка-путешественница с фонариком и её верный белый щенок в синем шарфе",
        scene: "Стоят на заснеженном мостике и восхищённо смотрят на северное сияние в небе",
        world: "Зимняя сказочная деревушка в горах с тёплыми огоньками в окнах домиков",
        keep: "Сказочная атмосфера, яркий контраст тёплого фонарика и холодного снега",
        limits: "Без текста и без лишних персонажей",
      },
    ],
  };

  const BUILDER_SCHEMAS = {
    photo: {
      fields: [
        { id: "subject", label: "1. Что или кто на фото", hint: "опишите простыми словами: человек, предмет, одежда, цвет", type: "textarea", rows: 2, demo: "Молодая девушка в уютном светлом свитере с тёплой естественной улыбкой, живой взгляд в камеру" },
        { id: "scene", label: "2. Где происходит (фон)", hint: "уютное кафе, природа, светлая студия, квартира", type: "input", demo: "Уютное кафе с мягким размытым фоном, тёплые огни и окно рядом" },
        { id: "light", label: "3. Свет и настроение", hint: "дневной свет, закат, уютный вечер, яркое солнце", type: "input", demo: "Мягкий тёплый дневной свет из окна, приятные естественные тени" },
        { id: "details", label: "4. Важные детали и качество", hint: "живые цвета, чёткие детали, естественная кожа", type: "input", demo: "Натуральная кожа без эффекта пластика, чёткие глаза, живые волосы" },
        { id: "limits", label: "5. Чего НЕ добавлять", hint: "без текста, рамок, лишних людей", type: "input", demo: "Без надписей, водяных знаков и лишних предметов в кадре" },
      ],
      assemble(v, chips = {}) {
        const parts = [];
        if (v.subject) parts.push(`Создай изображение: ${v.subject}.`);
        if (v.scene) parts.push(`Окружение и фон: ${v.scene}.`);
        if (v.light) parts.push(`Освещение и атмосфера: ${v.light}.`);
        if (v.details) parts.push(`Детали: ${v.details}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Стиль и формат: ${chipVals.join(", ")}.`);
        if (v.limits) parts.push(`Важно: ${v.limits}.`);
        parts.push("Высокое качество, чёткая детализация, естественные цвета.");
        return parts.join("\n\n");
      },
    },
    retouch: {
      fields: [
        { id: "task", label: "1. Что нужно изменить на вашем фото", hint: "заменить фон, улучшить свет, переодеть, убрать лишнее", type: "textarea", rows: 2, demo: "Аккуратно заменить обычный домашний фон на светлый современный интерьер в мягком естественном размытии" },
        { id: "keep", label: "2. Что обязательно сохранить 1 в 1", hint: "лицо, позу, причёску, одежду, товар", type: "input", demo: "Точно сохранить лицо, мимику, причёску, позу и одежду человека с загруженного фото без изменений" },
        { id: "adjust", label: "3. Как доработать свет и цвета", hint: "согласовать свет с новым фоном, убрать шум и блеск", type: "input", demo: "Согласовать свет и оттенок на лице и плечах с новым фоном, сделать края волос максимально естественными" },
        { id: "limits", label: "4. Чего избегать", hint: "не менять лицо, без эффекта пластика", type: "input", demo: "Не менять черты лица, без эффекта пластиковой кожи и без надписей" },
      ],
      assemble(v, chips = {}) {
        const parts = ["Отредактируй прикреплённое фото:"];
        if (v.task) parts.push(`Задача: ${v.task}.`);
        if (v.keep) parts.push(`Обязательно сохранить: ${v.keep}.`);
        if (v.adjust) parts.push(`Свет и качество: ${v.adjust}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Дополнительные правила: ${chipVals.join(", ")}.`);
        if (v.limits) parts.push(`Важно: ${v.limits}.`);
        return parts.join("\n\n");
      },
    },
    text: {
      fields: [
        { id: "what", label: "1. Какой текст нужно написать", hint: "письмо, пост, поздравление, объявление, переписать черновик", type: "textarea", rows: 2, demo: "Живой интересный пост для соцсетей с полезным советом" },
        { id: "audience", label: "2. Кто будет читать", hint: "клиент, друг, коллега, подписчики", type: "input", demo: "Обычные люди, которым важны простые и понятные советы" },
        { id: "facts", label: "3. Главные мысли и факты", hint: "что обязательно упомянуть в тексте", type: "textarea", rows: 2, demo: "Тема: как экономить по 1 часу в день с помощью простых привычек. Дать 3 понятных шага." },
        { id: "tone", label: "4. Настроение текста", hint: "дружелюбный, деловой, тёплый, уверенный", type: "input", demo: "Дружелюбный, живой, как от реального человека" },
        { id: "limits", label: "5. Ограничения", hint: "длина, без штампов, без воды", type: "input", demo: "Короткие абзацы, без канцеляризмов и лишней воды" },
      ],
      assemble(v, chips = {}) {
        const parts = [];
        if (v.what) parts.push(`Задача: напиши текст — ${v.what}.`);
        if (v.audience) parts.push(`Для кого: ${v.audience}.`);
        if (v.facts) parts.push(`Что важно включить: ${v.facts}`);
        if (v.tone) parts.push(`Тон общения: ${v.tone}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Требования к подаче: ${chipVals.join("; ")}.`);
        if (v.limits) parts.push(`Ограничения: ${v.limits}.`);
        return parts.join("\n\n");
      },
    },
    study: {
      fields: [
        { id: "topic", label: "1. Тема, вопрос или задача", hint: "что нужно разобрать, объяснить или законспектировать", type: "textarea", rows: 2, demo: "Как работает сложный процент и инфляция" },
        { id: "level", label: "2. Мой уровень", hint: "с нуля / школьник / студент / хочу глубже", type: "input", demo: "Новичок — хочу понять суть с нуля без заумных терминов" },
        { id: "task", label: "3. Что именно сделать", hint: "объяснить просто, составить план, решить по шагам, сделать конспект", type: "textarea", rows: 2, demo: "Объясни максимально просто, на 2 примерах из жизни, и подведи краткий итог в 3 пунктах" },
        { id: "format", label: "4. Удобный формат ответа", hint: "список, таблица, по шагам", type: "input", demo: "Короткие абзацы и наглядный пример" },
      ],
      assemble(v, chips = {}) {
        const parts = ["Выступи как понятный, терпеливый преподаватель."];
        if (v.topic) parts.push(`Тема / исходные данные: ${v.topic}`);
        if (v.level) parts.push(`Мой уровень: ${v.level}.`);
        if (v.task) parts.push(`Задача: ${v.task}`);
        if (v.format) parts.push(`Формат ответа: ${v.format}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Дополнительно: ${chipVals.join("; ")}.`);
        return parts.join("\n\n");
      },
    },
    work: {
      fields: [
        { id: "task", label: "1. Рабочая или бизнес-задача", hint: "резюме, формула Excel, ответ клиенту, идеи, план", type: "textarea", rows: 2, demo: "Переписать блок опыта работы и достижений в резюме" },
        { id: "context", label: "2. Исходные данные и ситуация", hint: "ниша, цифры, условия, кто клиент", type: "textarea", rows: 2, demo: "Должность: менеджер проектов, опыт 3 года, вёл одновременно 6 клиентов и сократил сроки запуска на 25%." },
        { id: "result", label: "3. Какой результат нужен", hint: "готовый шаблон, формула, список идей, таблица", type: "input", demo: "5 сильных пунктов достижений и короткий блок «О себе»" },
        { id: "limits", label: "4. Ограничения", hint: "без общих фраз, реалистичный бюджет, сжато", type: "input", demo: "Только конкретика и измеримая польза, без штампов" },
      ],
      assemble(v, chips = {}) {
        const parts = ["Выступи как опытный практик и бизнес-консультант."];
        if (v.task) parts.push(`Задача: ${v.task}`);
        if (v.context) parts.push(`Вводные данные: ${v.context}`);
        if (v.result) parts.push(`Желаемый результат: ${v.result}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Формат подачи: ${chipVals.join("; ")}.`);
        if (v.limits) parts.push(`Ограничения: ${v.limits}.`);
        return parts.join("\n\n");
      },
    },
    video: {
      fields: [
        { id: "action", label: "1. Что происходит в ролике", hint: "оживить фото, движение в кадре или тема сценария", type: "textarea", rows: 2, demo: "Плавное живое движение на основе загруженного фото: лёгкий ветер колышет волосы, мягко движутся облака" },
        { id: "camera", label: "2. Движение камеры", hint: "плавный наезд, полёт сверху, облет, статичный кадр", type: "input", demo: "Очень медленный плавный наезд камеры вперёд, без тряски" },
        { id: "mood", label: "3. Свет и атмосфера", hint: "закат, дневной свет, уютный вечер, студия", type: "input", demo: "Естественная реалистичная атмосфера, мягкие тёплые цвета" },
        { id: "format", label: "4. Формат и длительность", hint: "9:16 для телефона, 16:9, ролик 5–30 сек", type: "input", demo: "Плавный ролик 5 секунд, естественная физика без искажений" },
      ],
      assemble(v, chips = {}) {
        const parts = [];
        if (v.action) parts.push(`Сцена / задача для видео: ${v.action}.`);
        if (v.camera) parts.push(`Камера: ${v.camera}.`);
        if (v.mood) parts.push(`Атмосфера и свет: ${v.mood}.`);
        if (v.format) parts.push(`Формат: ${v.format}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Параметры видео: ${chipVals.join(", ")}.`);
        return parts.join("\n\n");
      },
    },
    cartoon: {
      fields: [
        { id: "hero", label: "1. Главный герой мультика", hint: "кто он, внешность, одежда, эмоции (или «по загруженному фото»)", type: "textarea", rows: 2, demo: "Милый пушистый рыжий котёнок в белом поварском колпаке и зелёном фартуке, огромные выразительные глаза" },
        { id: "scene", label: "2. Что происходит в сцене (действие / сюжет)", hint: "действие в кадре, движение для видео или задача сценария", type: "textarea", rows: 2, demo: "С восторгом держит деревянную ложку рядом с миской теста, в воздухе слегка летает мука" },
        { id: "world", label: "3. Мир и окружение (фон)", hint: "сказочная пекарня, волшебный лес, уютная комната, космос", type: "input", demo: "Уютная сказочная деревянная пекарня с тёплыми лампочками и утренним солнцем из окна" },
        { id: "keep", label: "4. Что важно сохранить / фишка", hint: "узнаваемое лицо с фото, один герой для серии, качество 3D или звук", type: "input", demo: "Мягкий кинематографичный 3D-рендер, пушистая шерсть, чистая детализация" },
        { id: "limits", label: "5. Чего НЕ добавлять", hint: "без текста, без лишних рук, без искажений", type: "input", demo: "Без текста, водяных знаков и анатомических искажений" },
      ],
      assemble(v, chips = {}) {
        const parts = [];
        if (v.hero) parts.push(`Герой ИИ-мультика: ${v.hero}.`);
        if (v.scene) parts.push(`Сцена и действие: ${v.scene}.`);
        if (v.world) parts.push(`Мир и фон: ${v.world}.`);
        const chipVals = Object.values(chips).filter(Boolean);
        if (chipVals.length) parts.push(`Стиль анимации и формат: ${chipVals.join(", ")}.`);
        if (v.keep) parts.push(`Важные детали: ${v.keep}.`);
        if (v.limits) parts.push(`Ограничения: ${v.limits}.`);
        return parts.join("\n\n");
      },
    },
  };

  function renderBuilderPresets() {
    const wrap = $("#builderPresets");
    if (!wrap) return;
    const presets = BUILDER_PRESETS[state.builderMode] || [];
    wrap.innerHTML = presets
      .map(
        (pr, idx) =>
          `<button type="button" class="preset-btn ${state.builderPresetIdx === idx ? "active" : ""}" data-builder-preset="${idx}">${escapeHtml(pr.label)}</button>`
      )
      .join("");
  }

  function renderBuilderChips() {
    const panel = $("#builderChipsPanel");
    if (!panel) return;
    const groups = BUILDER_CHIPS[state.builderMode] || [];
    panel.hidden = !groups.length;
    panel.innerHTML = groups
      .map(
        (g) => `
        <div class="builder-chip-group">
          <span class="builder-chip-label">${escapeHtml(g.label)}</span>
          <div class="builder-chip-row">
            ${g.options
              .map((opt) => {
                const isAct = state.builderChips[g.id] === opt.val;
                return `<button type="button" class="b-chip ${isAct ? "active" : ""}" data-bchip-group="${escapeHtml(g.id)}" data-bchip-val="${escapeHtml(opt.val)}">${escapeHtml(opt.label)}</button>`;
              })
              .join("")}
          </div>
        </div>
      `
      )
      .join("");
  }

  function renderBuilderForm(fillDemo = false, customValues = null) {
    const schema = BUILDER_SCHEMAS[state.builderMode] || BUILDER_SCHEMAS.photo;
    const tipEl = $("#builderTipBanner");
    if (tipEl) {
      let tip = BUILDER_TIPS[state.builderMode] || "";
      let isVidTip = state.builderMode === "video";
      if (state.builderMode === "cartoon") {
        if (state.builderPresetIdx === 4) {
          tip = "🎬 ЭТОТ ПРОМПТ ДЛЯ ВИДЕО (НЕ вставляйте в Nano Banana 2/3 — фото-модели видео не делают!): сначала сгенерируйте картинку-кадр (шаблон 1–4), затем откройте вкладку Video на arena.ai или бонусную студию Google Flow → Видео → Кадры (вкладка «VPN и Бонус» в кабинете), прикрепите кадр и отправьте этот промпт.";
          isVidTip = true;
        } else if (state.builderPresetIdx === 5) {
          tip = "✍️ ЭТОТ ПРОМПТ ДЛЯ ТЕКСТА (сценарий и раскадровка): откройте на arena.ai вкладку Model ⌄ → Text и выберите claude-sonnet-5-5-high или gpt-6-luna-max.";
        } else if (state.builderPresetIdx >= 0 && state.builderPresetIdx <= 3) {
          tip = "🖼️ ЭТОТ ПРОМПТ ДЛЯ КАРТИНКИ (герой / кадр): откройте Model ⌄ → Image и выберите Nano Banana 2/3, seedream-5.5 или gpt-image-2.6-flare (или Nano Banana 3 в бонусной студии). Чтобы потом оживить полученный кадр в видео, переключитесь на шаблон «🎬 Оживить мультик в видео» и используйте вкладку Video / Google Flow.";
        }
      }
      tipEl.hidden = !tip;
      tipEl.classList.toggle("is-video-tip", isVidTip);
      tipEl.textContent = tip;
    }
    const form = $("#builderForm");
    renderBuilderPresets();
    renderBuilderChips();

    form.innerHTML = schema.fields
      .map((f) => {
        const val = customValues ? (customValues[f.id] || "") : fillDemo ? f.demo : "";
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
    const schema = BUILDER_SCHEMAS[state.builderMode] || BUILDER_SCHEMAS.photo;
    const vals = {};
    let hasAny = false;
    for (const f of schema.fields) {
      const el = $(`#bf-${f.id}`);
      const v = el ? el.value.trim() : "";
      vals[f.id] = v;
      if (v) hasAny = true;
    }
    const hasChips = Object.values(state.builderChips).some(Boolean);
    const text =
      hasAny || hasChips
        ? schema.assemble(vals, state.builderChips)
        : "Выберите готовый шаблон выше, заполните поля слева — или нажмите «🎲 Случайная идея», чтобы собрать готовый промпт.";
    $("#builderOutput").textContent = text;
    $("#builderChars").textContent = `${hasAny || hasChips ? text.length : 0} симв.`;
  }

  function applyRandomBuilderIdea() {
    const pool = BUILDER_RANDOM_IDEAS[state.builderMode] || [];
    if (!pool.length) return;
    let nextIdx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && nextIdx === state.lastRandomIdeaIdx) {
      nextIdx = (nextIdx + 1) % pool.length;
    }
    state.lastRandomIdeaIdx = nextIdx;
    const idea = pool[nextIdx];
    state.builderPresetIdx = -1;
    const groups = BUILDER_CHIPS[state.builderMode] || [];
    state.builderChips = {};
    groups.forEach((g) => {
      if (Math.random() > 0.35) {
        const pick = g.options[Math.floor(Math.random() * g.options.length)];
        state.builderChips[g.id] = pick.val;
      }
    });
    renderBuilderForm(false, idea);
    showToast("🎲 Сгенерирована новая идея промпта!");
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
    if (state.view === "showcase" && viewName !== "showcase") {
      $$("#showcaseGrid video").forEach((v) => {
        try { v.pause(); } catch {}
      });
    }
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

    const heroCartoonBtn = $("#heroCartoonBtn");
    if (heroCartoonBtn) {
      heroCartoonBtn.addEventListener("click", () => {
        state.category = 21;
        state.subtopic = "all";
        state.quick = "all";
        state.visibleCount = PAGE_SIZE;
        syncSidebarActive();
        syncQuickPills();
        renderSubtopics();
        applyFiltersAndRender();
        $(".workspace").scrollIntoView({ behavior: "smooth" });
      });
    }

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

    // Showcase layout toggle (Masonry vs Grid)
    $$("[data-sc-layout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.showcaseLayout = btn.dataset.scLayout;
        $$("[data-sc-layout]").forEach((b) => b.classList.toggle("active", b === btn));
        renderShowcase();
      });
    });

    // Showcase search
    let scSearchTimer = null;
    const scSearchInput = $("#showcaseSearch");
    if (scSearchInput) {
      scSearchInput.addEventListener("input", () => {
        clearTimeout(scSearchTimer);
        scSearchTimer = setTimeout(() => {
          state.showcaseSearch = scSearchInput.value;
          renderShowcase();
        }, 90);
      });
    }

    const scResetBtn = $("#showcaseResetBtn");
    if (scResetBtn) {
      scResetBtn.addEventListener("click", () => {
        state.showcaseFilter = "visual";
        state.showcaseSearch = "";
        if (scSearchInput) scSearchInput.value = "";
        $$("#showcaseTabs .pill").forEach((t) => t.classList.toggle("active", t.dataset.sc === "visual"));
        renderShowcase();
      });
    }

    // Builder controls
    $$("[data-bmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.builderMode = btn.dataset.bmode;
        state.builderChips = {};
        state.builderPresetIdx = 0;
        $$("[data-bmode]").forEach((b) => b.classList.toggle("active", b === btn));
        const firstPreset = (BUILDER_PRESETS[state.builderMode] || [])[0];
        renderBuilderForm(false, firstPreset ? firstPreset.values : null);
      });
    });

    $("#builderFillDemoBtn").addEventListener("click", () => {
      state.builderPresetIdx = 0;
      const firstPreset = (BUILDER_PRESETS[state.builderMode] || [])[0];
      renderBuilderForm(true, firstPreset ? firstPreset.values : null);
    });
    $("#builderClearBtn").addEventListener("click", () => {
      state.builderPresetIdx = -1;
      state.builderChips = {};
      renderBuilderForm(false);
    });
    const randBtn = $("#builderRandomBtn");
    if (randBtn) randBtn.addEventListener("click", applyRandomBuilderIdea);

    $("#builderCopyBtn").addEventListener("click", () => {
      const txt = $("#builderOutput").textContent;
      if (txt.startsWith("Выберите готовый")) {
        showToast("Сначала выберите шаблон, заполните поля или нажмите «Случайная идея»");
        return;
      }
      copyToClipboard(txt, "Собранный промпт скопирован!");
    });

    // Modal collection selector
    const modalColSel = $("#modalCollectionSelect");
    if (modalColSel) {
      modalColSel.addEventListener("change", () => {
        if (!state.activePromptId || !modalColSel.value) return;
        const pid = state.activePromptId;
        state.favorites.add(pid);
        state.collections.map[String(pid)] = modalColSel.value;
        saveFavorites();
        saveCollections();
        syncModalFavBtn();
        $$(`[data-toggle-fav="${pid}"]`).forEach((btn) => btn.classList.add("active"));
        const folder = getFolderById(modalColSel.value);
        showToast(`Сохранено в папку «${folder.name}» (#${pid})`);
        if (state.quick === "favorites") applyFiltersAndRender();
      });
    }

    // Inline card variable live inputs (delegated)
    document.addEventListener("input", (e) => {
      const inp = e.target.closest("input[data-card-var-id]");
      if (!inp) return;
      const pid = Number(inp.dataset.cardVarId);
      const key = inp.dataset.cardVarKey;
      const p = PROMPTS_BY_ID.get(pid);
      if (!p) return;
      const vars = state.cardVars.get(pid) || {};
      vars[key] = inp.value;
      state.cardVars.set(pid, vars);
      const previewEl = $(`[data-card-preview="${pid}"]`);
      if (previewEl) previewEl.innerHTML = renderCardPreviewHTML(p);
      const filled = getCardFilledCount(p);
      const badge = $(`[data-inline-badge="${pid}"]`);
      if (badge) {
        badge.hidden = filled === 0;
        badge.textContent = `Заполнено ${filled}/${p.placeholders.length}`;
      }
      const card = $(`[data-card-id="${pid}"]`);
      if (card) {
        const copyBtn = $(".p-card-actions [data-copy-prompt]", card);
        if (copyBtn) copyBtn.textContent = filled > 0 ? "Копировать ✓" : "Копировать";
      }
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
      if (state.activePromptId) state.cardVars.delete(state.activePromptId);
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

    // Re-distribute Masonry columns smoothly on viewport breakpoint change
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      if (state.view !== "showcase" || state.showcaseLayout !== "masonry") return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const w = window.innerWidth;
        const nextCols = w >= 1240 ? 4 : w >= 900 ? 3 : w >= 580 ? 2 : 1;
        if (nextCols !== state.lastMasonryCols) renderShowcase();
      }, 150);
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!$("#lightbox").hidden) closeLightbox();
        else if (!$("#promptModal").hidden) closePromptModal();
        else closeMobileSidebar();
      }
    });

    // Delegated clicks for prompt cards, showcase cards, inline fillers, collections, builder presets/chips, copy snippets, models, lightbox zoom
    document.addEventListener("click", (e) => {
      const colDel = e.target.closest("[data-col-del]");
      if (colDel) {
        e.stopPropagation();
        const fid = colDel.dataset.colDel;
        state.collections.folders = state.collections.folders.filter((f) => f.id !== fid);
        for (const [k, v] of Object.entries(state.collections.map)) {
          if (v === fid) state.collections.map[k] = "general";
        }
        if (state.activeCollection === fid) state.activeCollection = "all";
        saveCollections();
        applyFiltersAndRender();
        showToast("Папка удалена, промпты перенесены в «Общее»");
        return;
      }

      const colFilter = e.target.closest("[data-col-filter]");
      if (colFilter) {
        state.activeCollection = colFilter.dataset.colFilter;
        state.visibleCount = PAGE_SIZE;
        applyFiltersAndRender();
        return;
      }

      if (e.target.closest("#addCollectionBtn")) {
        const name = window.prompt("Название новой папки в избранном (например: «Портреты для себя»):");
        if (name && name.trim()) {
          const clean = name.trim().slice(0, 32);
          const id = "f_" + Date.now().toString(36);
          state.collections.folders.push({ id, name: "📁 " + clean, builtin: false });
          saveCollections();
          renderCollectionsBar();
          showToast(`Создана папка «${clean}»`);
        }
        return;
      }

      const bPreset = e.target.closest("[data-builder-preset]");
      if (bPreset) {
        const idx = Number(bPreset.dataset.builderPreset);
        const preset = (BUILDER_PRESETS[state.builderMode] || [])[idx];
        if (preset) {
          state.builderPresetIdx = idx;
          renderBuilderForm(false, preset.values);
          showToast(`Пресет «${preset.label}» загружен`);
        }
        return;
      }

      const bChip = e.target.closest("[data-bchip-group]");
      if (bChip) {
        const gId = bChip.dataset.bchipGroup;
        const val = bChip.dataset.bchipVal;
        if (state.builderChips[gId] === val) {
          delete state.builderChips[gId];
        } else {
          state.builderChips[gId] = val;
        }
        renderBuilderChips();
        updateBuilderOutput();
        return;
      }

      const inlineToggle = e.target.closest("[data-toggle-inline]");
      if (inlineToggle) {
        e.stopPropagation();
        const pid = Number(inlineToggle.dataset.toggleInline);
        if (state.openInlineCards.has(pid)) state.openInlineCards.delete(pid);
        else state.openInlineCards.add(pid);
        const card = $(`[data-card-id="${pid}"]`);
        const p = PROMPTS_BY_ID.get(pid);
        if (card && p) {
          card.outerHTML = renderCardHTML(p);
          if (state.openInlineCards.has(pid)) {
            const firstInp = $(`[data-inline-drawer="${pid}"] input`);
            if (firstInp) firstInp.focus();
          }
        }
        return;
      }

      const resetCardVars = e.target.closest("[data-reset-card-vars]");
      if (resetCardVars) {
        e.stopPropagation();
        const pid = Number(resetCardVars.dataset.resetCardVars);
        state.cardVars.delete(pid);
        const card = $(`[data-card-id="${pid}"]`);
        const p = PROMPTS_BY_ID.get(pid);
        if (card && p) card.outerHTML = renderCardHTML(p);
        return;
      }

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
        if (p) {
          const filled = getCardFilledCount(p);
          const txt = buildCardFilledText(p);
          copyToClipboard(txt, filled > 0 ? `Промпт #${p.id} с вашими данными скопирован!` : `Промпт #${p.id} скопирован!`);
        }
        return;
      }

      const favBtn = e.target.closest("[data-toggle-fav]");
      if (favBtn) {
        e.stopPropagation();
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
    const navPool = state.view === "showcase" && state.showcaseList && state.showcaseList.length ? state.showcaseList : state.filteredList;
    const idx = navPool.findIndex((p) => p.id === state.activePromptId);
    const next = navPool[idx + delta];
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
  function updateShowcaseTabCounts() {
    const stats = computeLiveStats();
    $("#navExamplesCount").textContent = stats.total;
    const heroCnt = $("#heroShowcaseCount");
    if (heroCnt) heroCnt.textContent = `${stats.visual} фото/видео`;
    const exPill = $('#quickPills [data-quick="examples"]');
    if (exPill) exPill.textContent = `С примерами генераций (${stats.total})`;

    const tabMap = [
      ["visual", `Все визуальные (${stats.visual})`, stats.visual],
      ["before-after", `До / После (${stats.beforeAfter})`, stats.beforeAfter],
      ["portraits", `Портреты и кино (${stats.portraits})`, stats.portraits],
      ["products", `Товары WB / Ozon (${stats.products})`, stats.products],
      ["lifestyle", `Соцсети, еда, интерьер (${stats.lifestyle})`, stats.lifestyle],
      ["design", `Дизайн и лого (${stats.design})`, stats.design],
      ["cartoon", `🧸 ИИ-мультики (${stats.cartoon})`, stats.cartoon],
      ["video", `🎬 Видео (${stats.video})`, stats.video],
      ["text", `Тексты, бизнес, код (${stats.text})`, stats.text],
      ["all", `Все примеры (${stats.total})`, stats.total],
    ];
    for (const [key, label, cnt] of tabMap) {
      const btn = $(`#showcaseTabs [data-sc="${key}"]`);
      if (!btn) continue;
      btn.textContent = label;
      btn.hidden = key !== "all" && key !== "visual" && cnt === 0;
    }
  }

  function init() {
    initTheme();
    updateFavBadges();
    updateShowcaseTabCounts();
    renderSidebar();
    renderHeroSpotlight();
    renderBuilderForm(true);
    renderGuideExtras();
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    const urlCat = Number(params.get("cat"));
    if (urlCat >= 1 && urlCat <= DB.categories.length) {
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
    if (urlModal >= 1 && urlModal <= DB.prompts.length) {
      openPromptModal(urlModal);
    }
  }

  init();
})();
