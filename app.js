/* ==========================================================================
   НейроШеф · Интерактивная Промпт-Студия 2.0 · Modular 10,000-Prompt Engine
   Zero External CDNs · On-Demand Category Packs · <15ms Global Search · 60fps Mobile
   ========================================================================== */

(() => {
  "use strict";

  const DATA_VER = "v23";
  const PAGE_SIZE = 36;
  const STORAGE_FAVS = "neuroshef_favs_v2";
  const STORAGE_COLS = "neuroshef_collections_v1";
  const STORAGE_THEME = "neuroshef_theme_v3";

  const DEFAULT_FOLDERS = [
    { id: "general", name: "📌 Общее", builtin: true },
    { id: "hollywood", name: "🔥 Голливуд", builtin: true },
    { id: "photo", name: "📸 Фото и ретушь", builtin: true },
    { id: "wb", name: "🛍️ WB / Ozon", builtin: true },
    { id: "work", name: "✍️ Тексты и работа", builtin: true },
  ];

  const QUICK_REFINERS = [
    "Сделай короче на треть, убери воду и канцеляризмы.",
    "Сделай тон живее и теплее, как будто пишет реальный человек.",
    "Дай ещё 5 вариантов — смелее и разнообразнее по подаче.",
    "Оформи в виде наглядной таблицы с плюсами, минусами и выводом.",
    "Для фото: сохрани лицо, позу и одежду 1 в 1, убери ИИ-глянец и добавь естественное плёночное зерно.",
    "Для фото: смени свет на жёсткую прямую вспышку мыльницы 90-х, натуральные тени, без пластиковой кожи.",
    "Для фото: оставь верхние 30% кадра чистыми под инфографику, убери любые надписи.",
  ];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // Runtime Data Store (Modular Chunks)
  const store = {
    index: null,            // data/index.json
    catsById: new Map(),    // catId -> category meta
    showcase: [],           // data/showcase.json items
    showcaseById: new Map(),
    searchRows: null,       // data/search-light.json rows ([id, catId, subIdx, flags, title, kw])
    searchLoading: null,
    packCache: new Map(),   // catId -> { categoryId, count, prompts }
    packInFlight: new Map(),
    promptsById: new Map(), // id -> full prompt object (merged from showcase + loaded packs)
  };

  const state = {
    view: "showcase",       // showcase | catalog | builder | guide
    // Showcase state
    scFilter: "visual",
    scLayout: "masonry",
    scSearch: "",
    lastMasonryCols: 0,
    spotlightIdx: 0,
    // Catalog state
    category: 1,            // "all" or 1..37 (defaults to flagship cat 1 when opened directly, or "all" during search)
    subtopic: "all",
    quick: "all",
    activeCollection: "all",
    search: "",
    sort: "priority",
    visibleCount: PAGE_SIZE,
    currentCatalogIds: [],  // matched IDs (or full prompts)
    // Lightbox Studio state
    activePromptId: null,
    activeContextIds: [],   // list of IDs for Prev / Next navigation
    activeLang: "ru",
    activeVars: {},
    activeMods: { aspect: "", antiplastic: false, reference: false },
    // User state
    favorites: new Set(),
    collections: null,
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }

  async function copyToClipboard(text, successMsg = "Промпт скопирован!", histTitle = "", histModel = "") {
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); copied = true; } catch {}
    }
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
    if (!copied && window.self !== window.top) {
      try {
        window.parent.postMessage({ type: "neiroshef-copy", text }, "*");
        copied = true;
      } catch {}
    }
    if (copied && histTitle !== null) {
      window.StudioBuilder?.logHistory?.(text, histTitle || "Скопированный промпт", histModel || "");
    }
    showToast(copied ? successMsg : "Выделите текст и скопируйте вручную");
    return copied;
  }

  function capFirst(str) {
    const s = String(str || "").trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
  }

  // Strictly never emit "-lite"
  function cleanModelSearchId(label) {
    if (!label) return "";
    if (/nano[\s-]?banana/i.test(label)) return "nano-banana-2";
    if (/gemini[\s-]?4[\s-]?hydrogen/i.test(label)) return "gemini-4-hydrogen-high";
    if (/claude[\s-]?sonnet[\s-]?5[\.\-]?6/i.test(label)) return "claude-sonnet-5-6";
    if (label.includes("gpt-image-2.6")) return "gpt-image-2.6-flare";
    if (label.includes("seedream-5.5")) return "seedream-5.5";
    if (label.includes("seedream-5.0-pro")) return "seedream-5.0-pro";
    if (label.includes("mai-image-2.7")) return "mai-image-2.7";
    return label.replace(/-lite\b/gi, "");
  }

  function renderModelChip(label, isPhoto = false, isTop = false) {
    const isNonDirect = /Google Flow|Раздел Video|Кадр-превью|автовыбор/i.test(label);
    if (isNonDirect) return `<span class="model-chip">${esc(label)}</span>`;
    const searchId = cleanModelSearchId(label);
    return `<button type="button" class="model-chip-copy ${isPhoto ? "photo-model" : ""} ${isTop ? "top-pick" : ""}" data-copy-model="${esc(searchId)}" title="Нажмите, чтобы скопировать ID модели (${esc(searchId)})">${isTop ? "★ " : ""}${esc(label)}</button>`;
  }

  // ==================== STORAGE (FAVS & FOLDERS) ====================
  function loadUserStorage() {
    try {
      const rawF = localStorage.getItem(STORAGE_FAVS);
      state.favorites = new Set(rawF ? JSON.parse(rawF) : []);
    } catch {
      state.favorites = new Set();
    }
    try {
      const rawC = localStorage.getItem(STORAGE_COLS);
      const parsed = rawC ? JSON.parse(rawC) : null;
      if (parsed && Array.isArray(parsed.folders) && parsed.map) {
        state.collections = parsed;
      } else {
        state.collections = { folders: DEFAULT_FOLDERS.map((f) => ({ ...f })), map: {} };
      }
    } catch {
      state.collections = { folders: DEFAULT_FOLDERS.map((f) => ({ ...f })), map: {} };
    }
    updateFavBadges();
  }

  function saveFavorites() {
    try { localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favorites])); } catch {}
    updateFavBadges();
  }

  function saveCollections() {
    try { localStorage.setItem(STORAGE_COLS, JSON.stringify(state.collections)); } catch {}
  }

  function updateFavBadges() {
    const n = state.favorites.size;
    const b1 = $("#favCountBadge"); if (b1) b1.textContent = n;
    const b2 = $("#favPillCount"); if (b2) b2.textContent = n;
    $("#favQuickBtn")?.classList.toggle("has-favs", n > 0);
  }

  // ==================== THEME SYNC ====================
  function initTheme() {
    const urlTheme = new URLSearchParams(window.location.search).get("theme");
    const saved = localStorage.getItem(STORAGE_THEME);
    const theme = urlTheme === "dark" || urlTheme === "light" ? urlTheme : (saved || "dark");
    document.documentElement.setAttribute("data-theme", theme);
    $("#themeToggle")?.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem(STORAGE_THEME, next); } catch {}
    });
  }

  // ==================== MODULAR DATA LOADER ====================
  async function fetchJson(url) {
    const res = await fetch(`${url}?${DATA_VER}`, { cache: "default" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  async function loadPack(catId) {
    const cid = Number(catId);
    if (store.packCache.has(cid)) return store.packCache.get(cid);
    if (store.packInFlight.has(cid)) return store.packInFlight.get(cid);

    const cat = store.catsById.get(cid);
    if (!cat) return null;

    const promise = fetchJson(cat.packFile)
      .then((pack) => {
        store.packCache.set(cid, pack);
        for (const p of pack.prompts) {
          store.promptsById.set(p.id, p);
        }
        store.packInFlight.delete(cid);
        return pack;
      })
      .catch((err) => {
        store.packInFlight.delete(cid);
        console.error("Failed to load pack", cid, err);
        return null;
      });

    store.packInFlight.set(cid, promise);
    return promise;
  }

  async function ensureSearchIndex() {
    if (store.searchRows) return store.searchRows;
    if (store.searchLoading) return store.searchLoading;
    store.searchLoading = fetchJson("data/search-light.json")
      .then((data) => {
        store.searchRows = data.rows || [];
        return store.searchRows;
      })
      .catch((err) => {
        console.error("Search index load failed", err);
        store.searchLoading = null;
        return [];
      });
    return store.searchLoading;
  }

  async function ensurePromptLoaded(id) {
    const pid = Number(id);
    if (store.promptsById.has(pid)) return store.promptsById.get(pid);
    const rows = await ensureSearchIndex();
    const row = rows.find((r) => r[0] === pid);
    if (!row) return null;
    await loadPack(row[1]);
    return store.promptsById.get(pid) || null;
  }

  // ==================== BEFORE / AFTER SLIDER ENGINE ====================
  function createBeforeAfterHTML(ex, suffix = "") {
    const ratioClass = ex.aspect === "3:4" ? "ratio-3-4" : "";
    return `
      <div class="ba-slider ${ratioClass}" data-ba-slider="${esc(suffix)}" tabindex="0" aria-label="Сравнение До и После">
        <img src="${esc(ex.beforeImage)}" alt="${esc(ex.beforeLabel || "До")}" loading="lazy" draggable="false" />
        <div class="ba-after-wrap">
          <img src="${esc(ex.afterImage)}" alt="${esc(ex.afterLabel || "После")}" loading="lazy" draggable="false" />
        </div>
        <div class="ba-divider"></div>
        <div class="ba-handle" aria-hidden="true">&harr;</div>
        <span class="ba-tag ba-tag-before">ДО · ${esc(ex.beforeLabel || "Исходник")}</span>
        <span class="ba-tag ba-tag-after">ПОСЛЕ · ${esc(ex.afterLabel || "Ретушь")}</span>
        <span class="ba-hint">Потяните &larr; &rarr;</span>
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
      let pct = 50;

      const setPos = (v) => {
        pct = Math.max(0, Math.min(100, v));
        afterWrap.style.clipPath = `inset(0 0 0 ${pct}%)`;
        divider.style.left = `${pct}%`;
        handle.style.left = `${pct}%`;
      };
      const moveX = (clientX) => {
        const rect = slider.getBoundingClientRect();
        if (!rect.width) return;
        setPos(((clientX - rect.left) / rect.width) * 100);
        if (hint) hint.style.opacity = "0";
      };

      slider.addEventListener("dragstart", (e) => e.preventDefault());
      slider.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        try { slider.setPointerCapture(e.pointerId); } catch {}
        moveX(e.clientX);
      });
      slider.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        e.preventDefault();
        moveX(e.clientX);
      });
      const stop = (e) => {
        if (!dragging) return;
        dragging = false;
        try { if (e && e.pointerId !== undefined) slider.releasePointerCapture(e.pointerId); } catch {}
      };
      slider.addEventListener("pointerup", stop);
      slider.addEventListener("pointercancel", stop);
      slider.addEventListener("lostpointercapture", () => { dragging = false; });
      slider.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { setPos(pct - 5); e.preventDefault(); }
        if (e.key === "ArrowRight") { setPos(pct + 5); e.preventDefault(); }
      });
      setPos(50);
    });
  }

  // ==================== HERO SPOTLIGHT ====================
  function renderHeroSpotlight() {
    const box = $("#heroSpotlight");
    if (!box || !store.index) return;
    const items = store.index.heroSpotlight || [];
    if (!items.length) return;

    const p = items[state.spotlightIdx % items.length];
    const ex = p.example;
    const isBa = ex.type === "before-after";

    box.innerHTML = `
      <div class="spotlight-head">
        <span class="spotlight-badge">${isBa ? "✨ Живой пример «До / После»" : "🎬 Пример генерации · Nano Banana 2/3"}</span>
        <div class="spotlight-dots">
          ${items.map((_, i) => `<button type="button" class="spotlight-dot ${i === (state.spotlightIdx % items.length) ? "active" : ""}" data-spot-idx="${i}" aria-label="Слайд ${i + 1}"></button>`).join("")}
        </div>
      </div>
      <div class="spotlight-media" ${isBa ? "" : `data-open-studio="${p.id}"`}>
        ${isBa ? createBeforeAfterHTML(ex, "hero") : `<img src="${esc(ex.image)}" alt="${esc(p.title)}" />`}
      </div>
      <div class="spotlight-foot">
        <span class="spotlight-title" title="${esc(p.title)}">#${p.id} · ${esc(p.title)}</span>
        <button type="button" class="btn btn-sm btn-primary" data-open-studio="${p.id}">Открыть промпт</button>
      </div>
    `;
    if (isBa) initBeforeAfterSliders(box);
  }

  // ==================== SHOWCASE GALLERY (MASONRY) ====================
  function filterShowcaseItems() {
    const q = state.scSearch.trim().toLowerCase();
    const f = state.scFilter;

    return store.showcase.filter((p) => {
      const ex = p.example;
      if (!ex) return false;
      const isVis = ex.type === "image" || ex.type === "before-after" || ex.type === "video";
      if (f === "visual" && !isVis) return false;
      if (f === "hollywood" && p.categoryId !== 1) return false;
      if (f === "before-after" && ex.type !== "before-after") return false;
      if (f === "video" && ex.type !== "video") return false;
      if (f === "surreal" && p.categoryId !== 2) return false;
      if (f === "pets" && p.categoryId !== 4) return false;
      if (f === "products" && p.categoryId !== 6) return false;
      if (f === "portraits" && ![3, 9].includes(p.categoryId)) return false;
      if (f === "cartoon" && ![15, 16].includes(p.categoryId)) return false;
      if (f === "design" && ![7, 8, 10, 11, 12].includes(p.categoryId)) return false;
      if (f === "text" && ex.type !== "text") return false;

      if (q) {
        const hay = `${p.id} ${p.title} ${p.subtopic} ${p.purpose} ${p.prompt}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }

  function buildShowcaseTileHTML(p, layout) {
    const ex = p.example;
    const cat = store.catsById.get(p.categoryId);
    const modelLabel = ex.model || (p.models && p.models[0]) || "Nano Banana 2/3";

    if (ex.type === "text") {
      return `
        <article class="sc-tile sc-text-card">
          <div class="p-card-top">
            <span class="prompt-num">#${p.id}</span>
            <span class="p-sub-chip">${esc(cat ? cat.shortName : p.subtopic)}</span>
          </div>
          <h3 class="sc-tile-card-title">${esc(p.title)}</h3>
          <div class="sc-text-preview">${esc(capFirst(ex.textOutput || p.purpose))}</div>
          <div class="sc-tile-card-foot">
            <button type="button" class="btn btn-sm btn-primary" data-copy-prompt="${p.id}">Копировать</button>
            <button type="button" class="btn btn-sm btn-outline" data-open-studio="${p.id}">Открыть</button>
          </div>
        </article>
      `;
    }

    if (ex.type === "before-after") {
      return `
        <article class="sc-tile">
          <div class="sc-tile-media">
            ${createBeforeAfterHTML(ex, `sc-${p.id}`)}
          </div>
          <div class="sc-tile-card-body">
            <div class="p-card-top">
              <span class="sc-badge sc-badge-ba">✨ ДО / ПОСЛЕ</span>
              <span class="prompt-num">#${p.id}</span>
            </div>
            <h3 class="sc-tile-card-title" data-open-studio="${p.id}" style="cursor:pointer">${esc(p.title)}</h3>
            <div class="sc-tile-card-foot">
              <button type="button" class="btn btn-sm btn-primary" data-open-studio="${p.id}">Открыть промпт</button>
              <button type="button" class="btn btn-sm btn-outline" data-copy-prompt="${p.id}">Копировать</button>
            </div>
          </div>
        </article>
      `;
    }

    if (ex.type === "video") {
      return `
        <article class="sc-tile" data-video-tile="${p.id}">
          <div class="sc-tile-media" data-play-video="${p.id}">
            <div class="sc-tile-top-badges">
              <span class="sc-badge sc-badge-vid">🎬 HD Видео · со звуком</span>
              <span class="sc-badge">${esc(ex.aspect || "16:9")}</span>
            </div>
            <img src="${esc(ex.poster)}" alt="${esc(p.title)}" loading="lazy" />
            <button type="button" class="video-play-pill" aria-label="Воспроизвести видео">▶</button>
          </div>
          <div class="sc-tile-card-body">
            <h3 class="sc-tile-card-title" data-open-studio="${p.id}" style="cursor:pointer">${esc(p.title)}</h3>
            <p class="sc-tile-card-desc">${esc(capFirst(ex.filledSummary || p.purpose))}</p>
            <div class="sc-tile-card-foot">
              <button type="button" class="btn btn-sm btn-primary" data-open-studio="${p.id}">Открыть промпт</button>
              <button type="button" class="btn btn-sm btn-outline" data-copy-prompt="${p.id}">Копировать</button>
            </div>
          </div>
        </article>
      `;
    }

    // Standard Image Tile (Midjourney Showcase style in masonry, detailed card in grid)
    const isViral = p.categoryId === 1;
    const topBadge = isViral ? `<span class="sc-badge sc-badge-viral">🎬 Кино</span>` : `<span class="sc-badge">${esc(cat ? cat.shortName : "")}</span>`;

    if (layout === "grid") {
      return `
        <article class="sc-tile">
          <div class="sc-tile-media" data-open-studio="${p.id}">
            <div class="sc-tile-top-badges">
              ${topBadge}
              <span class="sc-badge">${esc(modelLabel)}</span>
            </div>
            <img src="${esc(ex.image)}" alt="${esc(p.title)}" loading="lazy" />
          </div>
          <div class="sc-tile-card-body">
            <h3 class="sc-tile-card-title" data-open-studio="${p.id}" style="cursor:pointer">#${p.id} · ${esc(p.title)}</h3>
            <p class="sc-tile-card-desc">${esc(capFirst(p.purpose))}</p>
            <div class="sc-tile-card-foot">
              <button type="button" class="btn btn-sm btn-primary" data-open-studio="${p.id}">Открыть промпт</button>
              <button type="button" class="btn btn-sm btn-outline" data-copy-prompt="${p.id}">Копировать</button>
              <button type="button" class="btn btn-sm btn-ghost" data-to-builder="${p.id}" title="Открыть в Конструкторе">🧩</button>
            </div>
          </div>
        </article>
      `;
    }

    return `
      <article class="sc-tile">
        <div class="sc-tile-media" data-open-studio="${p.id}">
          <div class="sc-tile-top-badges">
            ${topBadge}
            <span class="sc-badge">${esc(modelLabel)}</span>
          </div>
          <img src="${esc(ex.image)}" alt="${esc(p.title)}" loading="lazy" />
          <div class="sc-tile-overlay">
            <div class="sc-tile-title">${esc(p.title)}</div>
            <div class="sc-tile-actions">
              <button type="button" class="sc-mini-btn primary" data-open-studio="${p.id}">Открыть</button>
              <button type="button" class="sc-mini-btn" data-copy-prompt="${p.id}">Копировать</button>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderShowcase() {
    const grid = $("#showcaseGrid");
    const empty = $("#showcaseEmpty");
    if (!grid) return;

    let list = filterShowcaseItems();
    // Visually balanced Showcase curation: Hero shows #706 (Summer->Winter), so Masonry Row 1 starts with #735 (Day->Night),
    // #704 (Home->Office), #708 (Portrait Retouch), #715 (Remove Tourists), then #706 — zero visual repeat on screen 1!
    if (state.scFilter === "visual" && !state.scSearch.trim()) {
      const baOrder = [735, 704, 708, 715, 706, 703, 701];
      const hw = list.filter((p) => p.categoryId === 1 && p.example.type === "image");
      const ba = list
        .filter((p) => p.example.type === "before-after")
        .sort((a, b) => {
          const ia = baOrder.indexOf(a.legacyId);
          const ib = baOrder.indexOf(b.legacyId);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
      const vid = list.filter((p) => p.example.type === "video");
      const other = list.filter((p) => p.categoryId !== 1 && p.example.type === "image");
      const mixed = [];
      let iH = 0, iB = 0, iV = 0, iO = 0;
      while (iH < hw.length || iB < ba.length || iV < vid.length || iO < other.length) {
        if (iH < hw.length) mixed.push(hw[iH++]);
        if (iH < hw.length) mixed.push(hw[iH++]);
        if (iB < ba.length) mixed.push(ba[iB++]);
        if (iH < hw.length) mixed.push(hw[iH++]);
        if (iV < vid.length) mixed.push(vid[iV++]);
        if (iO < other.length) mixed.push(other[iO++]);
      }
      list = mixed;
    }

    if (!list.length) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    if (state.scLayout === "grid") {
      grid.className = "showcase-grid showcase-cards-grid";
      grid.innerHTML = list.map((p) => buildShowcaseTileHTML(p, "grid")).join("");
    } else {
      const w = window.innerWidth;
      const cols = w >= 1260 ? 4 : w >= 920 ? 3 : w >= 580 ? 2 : 1;
      state.lastMasonryCols = cols;
      grid.className = "showcase-grid showcase-masonry";
      const buckets = Array.from({ length: cols }, () => []);
      list.forEach((p, i) => buckets[i % cols].push(buildShowcaseTileHTML(p, "masonry")));
      grid.innerHTML = buckets.map((b) => `<div class="masonry-col">${b.join("")}</div>`).join("");
    }

    initBeforeAfterSliders(grid);
  }

  // ==================== SIDEBAR (37 CATEGORIES IN 6 GROUPS) ====================
  function renderSidebar() {
    const mount = $("#sidebarGroupsMount");
    if (!mount || !store.index) return;

    const groupsHtml = store.index.groups.map((grp) => {
      const cats = store.index.categories.filter((c) => c.group === grp.id);
      return `
        <div class="sidebar-group">
          <div class="sidebar-group-title ${grp.priority ? "priority" : ""}">
            <span>${esc(grp.emoji)} ${esc(grp.title)}</span>
            <span>${grp.targetCount}</span>
          </div>
          ${cats.map((c) => `
            <button type="button" class="cat-item ${state.category === c.id ? "active" : ""}" data-cat="${c.id}">
              <span class="cat-label">
                <span>${esc(c.shortName)}</span>
                ${c.badge ? `<span class="cat-mini-tag">${esc(c.badge)}</span>` : ""}
              </span>
              <span class="cat-count">${c.count}</span>
            </button>
          `).join("")}
        </div>
      `;
    }).join("");

    mount.innerHTML = groupsHtml;
    syncSidebarActive();
  }

  function syncSidebarActive() {
    $$("#sidebar .cat-item").forEach((btn) => {
      const val = btn.dataset.cat === "all" ? "all" : Number(btn.dataset.cat);
      btn.classList.toggle("active", val === state.category);
    });
  }

  function renderSubtopics() {
    const bar = $("#subtopicBar");
    if (!bar) return;
    if (state.category === "all") {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const cat = store.catsById.get(state.category);
    if (!cat || !cat.subtopics || !cat.subtopics.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = [
      `<button type="button" class="pill ${state.subtopic === "all" ? "active" : ""}" data-sub="all">Все подтемы (${cat.count})</button>`,
      ...cat.subtopics.map((st, idx) => `<button type="button" class="pill ${state.subtopic === idx ? "active" : ""}" data-sub="${idx}">${esc(st)}</button>`),
    ].join("");
  }

  function renderCollectionsBar() {
    const bar = $("#collectionsBar");
    if (!bar) return;
    if (state.quick !== "favorites") {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = [
      `<button type="button" class="pill ${state.activeCollection === "all" ? "active" : ""}" data-col-filter="all">Все папки (${state.favorites.size})</button>`,
      ...state.collections.folders.map((f) => {
        const cnt = [...state.favorites].filter((id) => (state.collections.map[String(id)] || "general") === f.id).length;
        return `<button type="button" class="pill ${state.activeCollection === f.id ? "active" : ""}" data-col-filter="${esc(f.id)}">${esc(f.name)} (${cnt})</button>`;
      }),
      `<button type="button" class="pill" id="addFolderBtn">+ Новая папка</button>`,
      `<span class="inline-folder-form" id="inlineFolderForm" hidden><input type="text" id="inlineFolderInput" class="inline-folder-input" placeholder="Название папки..." maxlength="28" /><button type="button" class="btn btn-sm btn-primary" id="inlineFolderSave">OK</button></span>`,
    ].join("");
  }

  function renderDirectBanner() {
    const banner = $("#directBanner");
    if (!banner) return;
    if (state.category === "all") {
      banner.hidden = true;
      return;
    }
    const cat = store.catsById.get(state.category);
    if (!cat) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.innerHTML = `
      <div><strong>Какую нейросеть выбрать (${esc(cat.directTab)}):</strong> ${esc(cat.directTip)}</div>
      <div class="direct-banner-models">
        <span style="font-size:11.5px;color:var(--text-muted)">Лучшие модели:</span>
        ${(cat.models || []).map((m, i) => renderModelChip(m, cat.isPhoto, i === 0)).join("")}
      </div>
    `;
  }

  // ==================== CATALOG FILTER & BATCH RENDER (10,000 ZERO LAG) ====================
  async function applyCatalogAndRender() {
    const grid = $("#promptGrid");
    const empty = $("#emptyState");
    const loadMoreWrap = $("#loadMoreWrap");
    if (!grid) return;

    const q = state.search.trim().toLowerCase();
    const idMatch = q.match(/^#?(\d{1,5})$/);
    const useFastSinglePack = state.category !== "all" && !q && state.quick === "all";

    let matchedMeta = []; // array of { id, catId, flags }
    const t0 = performance.now();

    if (useFastSinglePack) {
      // Ultra-fast path: load ONLY 1 category pack (~24 KB gzip)
      const cat = store.catsById.get(state.category);
      $("#activeCategoryTitle").textContent = cat ? cat.name : "Каталог";
      $("#resultsCount").textContent = "Загрузка пакета...";
      const pack = await loadPack(state.category);
      if (!pack) { grid.innerHTML = ""; return; }

      let list = pack.prompts;
      if (state.subtopic !== "all") {
        const subName = cat.subtopics[state.subtopic];
        list = list.filter((p) => p.subtopic === subName);
      }
      matchedMeta = list.map((p) => ({
        id: p.id,
        catId: p.categoryId,
        hasVis: Boolean(p.example && ["image", "before-after", "video"].includes(p.example.type)),
        hasBa: Boolean(p.example && p.example.type === "before-after"),
        featured: Boolean(p.featured),
      }));
    } else {
      // Global 10,000-prompt search / cross-category filter via search-light.json (<15ms!)
      const rows = await ensureSearchIndex();
      // row schema: [id, catId, subIdx, flags, title, kw]
      const catFilter = state.category === "all" ? null : state.category;
      const subFilter = state.subtopic === "all" ? null : state.subtopic;
      const qTokens = q && !idMatch ? q.split(/\s+/).filter(Boolean) : [];
      const exactId = idMatch ? Number(idMatch[1]) : null;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const id = r[0], cid = r[1], sIdx = r[2], fl = r[3];

        if (exactId !== null && id !== exactId) continue;
        if (catFilter !== null && cid !== catFilter) continue;
        if (catFilter !== null && subFilter !== null && sIdx !== subFilter) continue;

        // Quick filter bitmask checks
        if (state.quick === "hollywood" && cid !== 1) continue;
        if (state.quick === "examples" && !(fl & 64)) continue;
        if (state.quick === "antiplastic" && !(fl & 8)) continue;
        if (state.quick === "reference" && !(fl & 2)) continue;
        if (state.quick === "wb" && ![6, 23].includes(cid)) continue;
        if (state.quick === "video" && !(fl & 4) && ![13, 14].includes(cid)) continue;
        if (state.quick === "cartoon" && ![15, 16].includes(cid)) continue;
        if (state.quick === "agents" && cid !== 18) continue;
        if (state.quick === "favorites") {
          if (!state.favorites.has(id)) continue;
          if (state.activeCollection !== "all") {
            const fid = state.collections.map[String(id)] || "general";
            if (fid !== state.activeCollection) continue;
          }
        }

        if (qTokens.length) {
          const hay = `${r[4]} ${r[5]}`.toLowerCase();
          let ok = true;
          for (let k = 0; k < qTokens.length; k++) {
            if (!hay.includes(qTokens[k])) { ok = false; break; }
          }
          if (!ok) continue;
        }

        matchedMeta.push({
          id,
          catId: cid,
          hasVis: Boolean(fl & 64),
          hasBa: Boolean(fl & 128),
          featured: Boolean(fl & 16),
        });
      }
    }

    // Sorting
    if (state.sort === "examples") {
      matchedMeta.sort((a, b) => (b.hasBa - a.hasBa) || (b.hasVis - a.hasVis) || (a.id - b.id));
    } else if (state.sort === "priority") {
      matchedMeta.sort((a, b) => (b.hasVis - a.hasVis) || (b.featured - a.featured) || (a.id - b.id));
    } else {
      matchedMeta.sort((a, b) => a.id - b.id);
    }

    state.currentCatalogIds = matchedMeta.map((m) => m.id);
    const total = matchedMeta.length;
    const elapsed = Math.max(1, Math.round(performance.now() - t0));

    // Update header title & counts
    const titleEl = $("#activeCategoryTitle");
    if (q) {
      titleEl.textContent = `Поиск: «${state.search.trim()}»`;
    } else if (state.quick === "favorites") {
      titleEl.textContent = "Избранные промпты";
    } else if (state.category !== "all") {
      titleEl.textContent = store.catsById.get(state.category)?.name || "Категория";
    } else {
      titleEl.textContent = "Все 10 000 промптов Студии";
    }
    $("#resultsCount").textContent = `Найдено: ${total.toLocaleString("ru-RU")} (${elapsed} мс)`;

    renderDirectBanner();

    if (!total) {
      grid.innerHTML = "";
      empty.hidden = false;
      loadMoreWrap.hidden = true;
      return;
    }
    empty.hidden = true;

    // Fetch ONLY the 1–3 category packs needed for the currently visible slice!
    const slice = matchedMeta.slice(0, state.visibleCount);
    const neededCats = [...new Set(slice.map((m) => m.catId))].filter((cid) => !store.packCache.has(cid));
    if (neededCats.length) {
      await Promise.all(neededCats.map((cid) => loadPack(cid)));
    }

    // Build DOM cleanly in one innerHTML swap
    grid.innerHTML = slice.map((m) => {
      const p = store.promptsById.get(m.id);
      return p ? buildPromptCardHTML(p) : "";
    }).join("");

    if (total > state.visibleCount) {
      loadMoreWrap.hidden = false;
      const rem = total - state.visibleCount;
      $("#loadMoreBtn").textContent = `Показать ещё ${Math.min(PAGE_SIZE, rem)}`;
      $("#loadMoreHint").textContent = `Показано ${state.visibleCount} из ${total.toLocaleString("ru-RU")}`;
    } else {
      loadMoreWrap.hidden = true;
    }
  }

  function buildPromptCardHTML(p) {
    const ex = p.example;
    const hasThumb = ex && (ex.type === "image" || ex.type === "before-after" || ex.type === "video");
    const thumbSrc = ex ? (ex.type === "before-after" ? ex.afterImage : ex.type === "video" ? ex.poster : ex.image) : "";
    const isFav = state.favorites.has(p.id);
    const previewHtml = esc(p.prompt).replace(/\[([^\[\]]{2,140})\]/g, '<span class="ph-highlight">[$1]</span>');

    return `
      <article class="p-card" data-card-id="${p.id}">
        ${hasThumb ? `
          <div class="p-card-thumb" data-open-studio="${p.id}">
            <div class="sc-tile-top-badges">
              ${ex.type === "before-after" ? '<span class="sc-badge sc-badge-ba">✨ ДО / ПОСЛЕ</span>' : ex.type === "video" ? '<span class="sc-badge sc-badge-vid">🎬 Видео</span>' : '<span class="sc-badge">🖼️ Пример</span>'}
              ${p.aspect ? `<span class="sc-badge">${esc(p.aspect)}</span>` : ""}
            </div>
            <img src="${esc(thumbSrc)}" alt="${esc(p.title)}" loading="lazy" />
          </div>
        ` : ""}
        <div class="p-card-body">
          <div class="p-card-top">
            <div class="p-card-meta">
              <span class="prompt-num">#${p.id}</span>
              <span class="p-sub-chip" title="${esc(p.subtopic)}">${esc(p.subtopic)}</span>
            </div>
            <button type="button" class="icon-btn ${isFav ? "active" : ""}" data-toggle-fav="${p.id}" title="В избранное" aria-label="В избранное">★</button>
          </div>
          <h3 class="p-card-title" data-open-studio="${p.id}">${esc(p.title)}</h3>
          <p class="p-card-purpose">${esc(capFirst(p.purpose))}</p>
          <div class="p-card-preview" data-open-studio="${p.id}">${previewHtml}</div>
          <div class="p-card-models">
            ${(p.models || []).slice(0, 3).map((m, i) => renderModelChip(m, p.isPhoto, i === 0)).join("")}
            ${p.promptEn ? '<span class="model-chip">RU / EN</span>' : ""}
          </div>
          <div class="p-card-actions">
            <button type="button" class="btn btn-sm btn-primary" data-copy-prompt="${p.id}">Копировать</button>
            <button type="button" class="btn btn-sm btn-outline" data-open-studio="${p.id}">Открыть</button>
            <button type="button" class="btn btn-sm btn-ghost" data-to-builder="${p.id}" title="Доработать в Конструкторе">🧩</button>
          </div>
        </div>
      </article>
    `;
  }

  // ==================== LIGHTBOX STUDIO (SPLIT-PANE VIEWER) ====================
  function buildStudioFinalPrompt(p, useVars = true) {
    let base = (state.activeLang === "en" && p.promptEn) ? p.promptEn : p.prompt;
    if (useVars && state.activeLang === "ru") {
      for (const [k, v] of Object.entries(state.activeVars)) {
        if (v && v.trim()) {
          base = base.split(`[${k}]`).join(v.trim());
        }
      }
    }
    if (state.activeMods.antiplastic && !/без ИИ-глянца|zero AI gloss/i.test(base)) {
      base += " " + (state.activeLang === "en" ? window.StudioBuilder.ANTI_PLASTIC.en : window.StudioBuilder.ANTI_PLASTIC.ru);
    }
    if (state.activeMods.reference && !/Reference Mode|прикрепите/i.test(base)) {
      base += " " + (state.activeLang === "en" ? window.StudioBuilder.REFERENCE_LOCK.en : window.StudioBuilder.REFERENCE_LOCK.ru);
    }
    if (state.activeMods.aspect) {
      if (state.activeLang === "en") {
        base = base.replace(/Aspect ratio\s+\d+:\d+\.?/i, "").trim() + ` Aspect ratio ${state.activeMods.aspect}.`;
      } else {
        base = base.replace(/Формат\s+\d+:\d+\.?/i, "").trim() + ` Формат ${state.activeMods.aspect}.`;
      }
    }
    return base.trim();
  }

  function renderStudioPromptPreview(p) {
    const el = $("#studioPromptRendered");
    if (!el) return;
    let raw = buildStudioFinalPrompt(p, true);
    let html = esc(raw).replace(/\[([^\[\]]{2,140})\]/g, '<span class="ph-highlight">[$1]</span>');
    if (state.activeLang === "ru") {
      for (const v of Object.values(state.activeVars)) {
        if (v && v.trim()) {
          html = html.split(esc(v.trim())).join(`<span class="ph-filled">${esc(v.trim())}</span>`);
        }
      }
    }
    el.innerHTML = html;
  }

  async function openStudioModal(id) {
    const p = await ensurePromptLoaded(id);
    if (!p) return;

    state.activePromptId = p.id;
    state.activeLang = "ru";
    state.activeVars = {};
    state.activeMods = { aspect: "", antiplastic: false, reference: false };

    // Determine Prev/Next navigation context
    if (state.view === "showcase") {
      state.activeContextIds = filterShowcaseItems().map((x) => x.id);
    } else if (state.currentCatalogIds.length) {
      state.activeContextIds = state.currentCatalogIds;
    } else {
      state.activeContextIds = [p.id];
    }

    const cat = store.catsById.get(p.categoryId);
    $("#studioId").textContent = `#${p.id}`;
    $("#studioCategory").textContent = cat ? cat.shortName : "";
    $("#studioSubtopic").textContent = p.subtopic || "";
    $("#studioTitle").textContent = p.title;
    $("#studioPurpose").textContent = capFirst(p.purpose);
    $("#studioModelsRow").innerHTML = (p.models || []).map((m, i) => renderModelChip(m, p.isPhoto, i === 0)).join("");
    $("#studioUploadBanner").hidden = !p.needsUpload;
    $("#studioVideoBanner").hidden = !p.isVideoGen;
    $("#studioTip").textContent = p.tip || "Замените [переменные] своими деталями для максимальной точности.";

    // Favorites folder select
    const fSel = $("#studioFolderSelect");
    const curFolder = state.collections.map[String(p.id)] || "general";
    fSel.innerHTML = state.collections.folders.map((f) => `<option value="${esc(f.id)}" ${f.id === curFolder ? "selected" : ""}>${esc(f.name)}</option>`).join("");
    $("#studioFavBtn").classList.toggle("active", state.favorites.has(p.id));

    // Left Visual Stage
    const dialog = $("#studioDialog");
    const mediaPane = $("#studioMediaPane");
    const stage = $("#studioMediaStage");
    const cap = $("#studioMediaCaption");
    const ex = p.example;

    if (ex && ["image", "before-after", "video"].includes(ex.type)) {
      dialog.classList.remove("text-only");
      mediaPane.hidden = false;
      if (ex.type === "before-after") {
        stage.innerHTML = createBeforeAfterHTML(ex, `modal-${p.id}`);
        initBeforeAfterSliders(stage);
      } else if (ex.type === "video") {
        stage.innerHTML = `<video src="${esc(ex.video)}" poster="${esc(ex.poster)}" controls playsinline autoplay loop></video>`;
      } else {
        stage.innerHTML = `<img src="${esc(ex.image)}" alt="${esc(p.title)}" data-zoom-src="${esc(ex.image)}" title="Нажмите, чтобы увеличить на весь экран" />`;
      }
      cap.textContent = ex.caption || ex.filledSummary || "";
    } else {
      dialog.classList.add("text-only");
      mediaPane.hidden = true;
      stage.innerHTML = "";
    }

    // Interactive [variables] form
    const phs = p.placeholders || [];
    const fillSec = $("#studioFillerSection");
    const fillMount = $("#studioFillerInputs");
    if (phs.length) {
      fillSec.hidden = false;
      fillMount.innerHTML = phs.map((ph, idx) => `
        <div class="filler-field">
          <label for="svar_${idx}">[${esc(ph)}]</label>
          <input type="text" id="svar_${idx}" data-svar-key="${esc(ph)}" placeholder="Введите ваше значение..." autocomplete="off" />
        </div>
      `).join("");
    } else {
      fillSec.hidden = true;
      fillMount.innerHTML = "";
    }

    // Language switcher & Photo modifiers
    $("#studioLangRow").hidden = !p.promptEn;
    $$("[data-slang]").forEach((b) => b.classList.toggle("active", b.dataset.slang === "ru"));
    const isVisualPrompt = p.isPhoto || p.isVideoGen;
    $("#studioAspectRow").hidden = !isVisualPrompt;
    $("#studioBoostRow").hidden = !isVisualPrompt;
    $$("#studioModsBar .mod-chip").forEach((c) => c.classList.remove("active"));

    renderStudioPromptPreview(p);
    $("#studioModal").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeStudioModal() {
    const vid = $("#studioMediaStage video");
    if (vid) vid.pause();
    $("#studioModal").hidden = true;
    document.body.style.overflow = "";
  }

  function navigateStudio(dir) {
    const ids = state.activeContextIds;
    if (!ids.length || !state.activePromptId) return;
    const idx = ids.indexOf(state.activePromptId);
    if (idx === -1) return;
    const nextIdx = (idx + dir + ids.length) % ids.length;
    openStudioModal(ids[nextIdx]);
  }

  // ==================== GUIDE VIEW ====================
  function renderGuide() {
    const tbl = $("#guideDirectTable");
    if (tbl && store.index) {
      tbl.innerHTML = `
        <table class="direct-table">
          <thead><tr><th>#</th><th>Категория</th><th>Промптов</th><th>Лучшие модели (клик копирует ID)</th></tr></thead>
          <tbody>
            ${store.index.categories.map((c) => `
              <tr>
                <td><strong>${c.id}</strong></td>
                <td>${esc(c.name)}</td>
                <td>${c.count}</td>
                <td><div style="display:flex;flex-wrap:wrap;gap:5px">${(c.models || []).map((m, i) => renderModelChip(m, c.isPhoto, i === 0)).join("")}</div></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
    }
    const ref = $("#quickRefiners");
    if (ref) {
      ref.innerHTML = QUICK_REFINERS.map((r) => `<button type="button" class="refiner-btn" data-copy-raw="${esc(r)}">💬 ${esc(r)}</button>`).join("");
    }
  }

  // ==================== VIEW SWITCHING & DRAWERS ====================
  function switchView(viewName) {
    state.view = viewName;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    $$(".main-nav .nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
    window.scrollTo({ top: 0, behavior: "instant" });

    if (viewName === "showcase") {
      renderShowcase();
    } else if (viewName === "catalog") {
      renderSubtopics();
      renderCollectionsBar();
      applyCatalogAndRender();
    }
  }

  function openDrawer() {
    window.StudioBuilder?.refreshAllVaults?.();
    $("#libraryBackdrop").hidden = false;
    $("#libraryDrawer").hidden = false;
  }

  function closeDrawer() {
    $("#libraryBackdrop").hidden = true;
    $("#libraryDrawer").hidden = true;
  }

  function openMobileSidebar() {
    $("#sidebar")?.classList.add("open");
    $("#sidebarBackdrop")?.classList.add("open");
  }

  function closeMobileSidebar() {
    $("#sidebar")?.classList.remove("open");
    $("#sidebarBackdrop")?.classList.remove("open");
  }

  function toggleFavorite(id) {
    const pid = Number(id);
    if (state.favorites.has(pid)) {
      state.favorites.delete(pid);
      showToast(`Убрано из избранного (#${pid})`);
    } else {
      state.favorites.add(pid);
      showToast(`Добавлено в избранное (#${pid})`);
    }
    saveFavorites();
    $$(`[data-toggle-fav="${pid}"]`).forEach((b) => b.classList.toggle("active", state.favorites.has(pid)));
    if (state.activePromptId === pid) $("#studioFavBtn")?.classList.toggle("active", state.favorites.has(pid));
    if (state.quick === "favorites") applyCatalogAndRender();
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // Top nav
    $$(".main-nav .nav-btn").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
    $("#brandHome")?.addEventListener("click", () => switchView("showcase"));

    // Hero CTAs
    $("#heroHollywoodBtn")?.addEventListener("click", () => {
      state.category = 1; state.subtopic = "all"; state.quick = "all"; state.search = "";
      $("#searchInput").value = ""; $("#searchClear").hidden = true;
      syncSidebarActive();
      switchView("catalog");
    });
    $("#heroBuilderBtn")?.addEventListener("click", () => {
      switchView("builder");
      window.StudioBuilder?.runWildMix?.();
    });
    $("#heroRetouchBtn")?.addEventListener("click", () => {
      state.scFilter = "before-after";
      $$("#showcaseTabs .pill").forEach((p) => p.classList.toggle("active", p.dataset.sc === "before-after"));
      renderShowcase();
      $("#showcaseGrid")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#heroCatalogBtn")?.addEventListener("click", () => {
      state.category = "all"; state.quick = "all"; state.subtopic = "all";
      syncSidebarActive();
      switchView("catalog");
    });

    // Quick Search Trigger (Ctrl+K)
    const openSearch = () => {
      switchView("catalog");
      ensureSearchIndex();
      setTimeout(() => $("#searchInput")?.focus(), 40);
    };
    $("#quickSearchTrigger")?.addEventListener("click", openSearch);
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
      if (e.key === "Escape") {
        if (!$("#zoomOverlay").hidden) { $("#zoomOverlay").hidden = true; return; }
        if (!$("#studioModal").hidden) { closeStudioModal(); return; }
        if (!$("#libraryDrawer").hidden) { closeDrawer(); return; }
        closeMobileSidebar();
      }
      if (!$("#studioModal").hidden && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
        if (e.key === "ArrowLeft") navigateStudio(-1);
        if (e.key === "ArrowRight") navigateStudio(1);
      }
    });

    // Library Drawer & Favorites button
    $("#libraryBtn")?.addEventListener("click", openDrawer);
    $("#libraryCloseBtn")?.addEventListener("click", closeDrawer);
    $("#libraryBackdrop")?.addEventListener("click", closeDrawer);
    $("#favQuickBtn")?.addEventListener("click", () => {
      state.category = "all";
      state.quick = "favorites";
      state.visibleCount = PAGE_SIZE;
      $$("#quickPills .pill").forEach((p) => p.classList.toggle("active", p.dataset.quick === "favorites"));
      syncSidebarActive();
      switchView("catalog");
    });

    // Showcase tabs, layout & search
    $$("#showcaseTabs .pill").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.scFilter = tab.dataset.sc;
        $$("#showcaseTabs .pill").forEach((t) => t.classList.toggle("active", t === tab));
        renderShowcase();
      });
    });
    $$("[data-sc-layout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.scLayout = btn.dataset.scLayout;
        $$("[data-sc-layout]").forEach((b) => b.classList.toggle("active", b === btn));
        renderShowcase();
      });
    });
    let scTimer = null;
    $("#showcaseSearch")?.addEventListener("input", (e) => {
      const val = e.target.value;
      $("#showcaseSearchClear").hidden = !val;
      clearTimeout(scTimer);
      scTimer = setTimeout(() => { state.scSearch = val; renderShowcase(); }, 90);
    });
    $("#showcaseSearchClear")?.addEventListener("click", () => {
      $("#showcaseSearch").value = "";
      $("#showcaseSearchClear").hidden = true;
      state.scSearch = "";
      renderShowcase();
    });
    $("#showcaseResetBtn")?.addEventListener("click", () => {
      state.scFilter = "visual";
      state.scSearch = "";
      $("#showcaseSearch").value = "";
      $("#showcaseSearchClear").hidden = true;
      $$("#showcaseTabs .pill").forEach((t) => t.classList.toggle("active", t.dataset.sc === "visual"));
      renderShowcase();
    });

    // Catalog Search, Sort, Quick Pills, Load More, Mobile Sidebar
    let catTimer = null;
    $("#searchInput")?.addEventListener("focus", () => ensureSearchIndex());
    $("#searchInput")?.addEventListener("input", (e) => {
      const val = e.target.value;
      $("#searchClear").hidden = !val;
      clearTimeout(catTimer);
      catTimer = setTimeout(() => {
        state.search = val;
        if (val.trim()) state.category = "all";
        state.visibleCount = PAGE_SIZE;
        syncSidebarActive();
        renderSubtopics();
        applyCatalogAndRender();
      }, 110);
    });
    $("#searchClear")?.addEventListener("click", () => {
      $("#searchInput").value = "";
      $("#searchClear").hidden = true;
      state.search = "";
      state.visibleCount = PAGE_SIZE;
      applyCatalogAndRender();
    });
    $("#sortSelect")?.addEventListener("change", (e) => {
      state.sort = e.target.value;
      state.visibleCount = PAGE_SIZE;
      applyCatalogAndRender();
    });
    $$("#quickPills .pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.quick = pill.dataset.quick;
        if (state.quick !== "all") state.category = "all";
        state.subtopic = "all";
        state.visibleCount = PAGE_SIZE;
        $$("#quickPills .pill").forEach((p) => p.classList.toggle("active", p === pill));
        syncSidebarActive();
        renderSubtopics();
        renderCollectionsBar();
        applyCatalogAndRender();
      });
    });
    $("#resetFiltersBtn")?.addEventListener("click", () => {
      state.category = 1; state.subtopic = "all"; state.quick = "all"; state.search = "";
      $("#searchInput").value = ""; $("#searchClear").hidden = true;
      $$("#quickPills .pill").forEach((p) => p.classList.toggle("active", p.dataset.quick === "all"));
      syncSidebarActive(); renderSubtopics(); renderCollectionsBar();
      applyCatalogAndRender();
    });
    $("#loadMoreBtn")?.addEventListener("click", () => {
      state.visibleCount += PAGE_SIZE;
      applyCatalogAndRender();
    });
    $("#mobileCatBtn")?.addEventListener("click", openMobileSidebar);
    $("#sidebarClose")?.addEventListener("click", closeMobileSidebar);
    $("#sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);

    // Lightbox Studio Modal Events
    $("#studioCloseBtn")?.addEventListener("click", closeStudioModal);
    $("#studioModal")?.addEventListener("click", (e) => { if (e.target === $("#studioModal")) closeStudioModal(); });
    $("#studioPrevBtn")?.addEventListener("click", () => navigateStudio(-1));
    $("#studioNextBtn")?.addEventListener("click", () => navigateStudio(1));
    $("#studioFavBtn")?.addEventListener("click", () => { if (state.activePromptId) toggleFavorite(state.activePromptId); });
    $("#studioFolderSelect")?.addEventListener("change", (e) => {
      if (!state.activePromptId) return;
      state.favorites.add(state.activePromptId);
      state.collections.map[String(state.activePromptId)] = e.target.value;
      saveFavorites(); saveCollections();
      $("#studioFavBtn").classList.add("active");
      showToast("Сохранено в выбранную папку!");
    });
    $("#studioFillerInputs")?.addEventListener("input", (e) => {
      const inp = e.target.closest("input[data-svar-key]");
      if (!inp || !state.activePromptId) return;
      state.activeVars[inp.dataset.svarKey] = inp.value;
      const p = store.promptsById.get(state.activePromptId);
      if (p) renderStudioPromptPreview(p);
    });
    $("#studioResetVars")?.addEventListener("click", () => {
      state.activeVars = {};
      $$("#studioFillerInputs input").forEach((i) => (i.value = ""));
      const p = store.promptsById.get(state.activePromptId);
      if (p) renderStudioPromptPreview(p);
    });
    $$("[data-slang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeLang = btn.dataset.slang;
        $$("[data-slang]").forEach((b) => b.classList.toggle("active", b === btn));
        const p = store.promptsById.get(state.activePromptId);
        if (p) renderStudioPromptPreview(p);
      });
    });
    $$("#studioModsBar .mod-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const type = chip.dataset.smod;
        const val = chip.dataset.val;
        if (type === "aspect") {
          const was = chip.classList.contains("active");
          $$('#studioModsBar .mod-chip[data-smod="aspect"]').forEach((c) => c.classList.remove("active"));
          state.activeMods.aspect = was ? "" : val;
          if (!was) chip.classList.add("active");
        } else {
          state.activeMods[val] = !state.activeMods[val];
          chip.classList.toggle("active", state.activeMods[val]);
        }
        const p = store.promptsById.get(state.activePromptId);
        if (p) renderStudioPromptPreview(p);
      });
    });
    $("#studioCopyBtn")?.addEventListener("click", () => {
      const p = store.promptsById.get(state.activePromptId);
      if (!p) return;
      copyToClipboard(buildStudioFinalPrompt(p, true), "Промпт скопирован!", `#${p.id} ${p.title}`, (p.models && p.models[0]) || "");
    });
    $("#studioCopyRawBtn")?.addEventListener("click", () => {
      const p = store.promptsById.get(state.activePromptId);
      if (!p) return;
      copyToClipboard(p.prompt, "Шаблон скопирован!", `#${p.id} ${p.title}`, (p.models && p.models[0]) || "");
    });
    $("#studioToBuilderBtn")?.addEventListener("click", () => {
      const p = store.promptsById.get(state.activePromptId);
      if (!p) return;
      closeStudioModal();
      window.StudioBuilder?.openFromPrompt?.(p);
    });

    // Zoom overlay
    $("#zoomClose")?.addEventListener("click", () => { $("#zoomOverlay").hidden = true; });
    $("#zoomOverlay")?.addEventListener("click", (e) => { if (e.target === $("#zoomOverlay")) $("#zoomOverlay").hidden = true; });

    // Responsive Masonry reflow
    let rzTimer = null;
    window.addEventListener("resize", () => {
      if (state.view !== "showcase" || state.scLayout !== "masonry") return;
      clearTimeout(rzTimer);
      rzTimer = setTimeout(() => {
        const w = window.innerWidth;
        const nextCols = w >= 1260 ? 4 : w >= 920 ? 3 : w >= 580 ? 2 : 1;
        if (nextCols !== state.lastMasonryCols) renderShowcase();
      }, 160);
    });

    // Delegated document clicks
    document.addEventListener("click", async (e) => {
      // Spotlight dot
      const dot = e.target.closest("[data-spot-idx]");
      if (dot) {
        state.spotlightIdx = Number(dot.dataset.spotIdx);
        renderHeroSpotlight();
        return;
      }

      // Inline Video Play in Showcase
      const playVid = e.target.closest("[data-play-video]");
      if (playVid) {
        e.stopPropagation();
        const pid = Number(playVid.dataset.playVideo);
        const p = store.promptsById.get(pid);
        if (p && p.example && p.example.video) {
          playVid.outerHTML = `<video class="sc-video-inline" src="${esc(p.example.video)}" poster="${esc(p.example.poster)}" controls autoplay playsinline loop></video>`;
        }
        return;
      }

      // Copy Model Search ID
      const mChip = e.target.closest("[data-copy-model]");
      if (mChip) {
        e.stopPropagation();
        const id = mChip.dataset.copyModel;
        copyToClipboard(id, `ID модели «${id}» скопирован!`, null);
        return;
      }

      // Copy Raw snippet (Guide)
      const cRaw = e.target.closest("[data-copy-raw]");
      if (cRaw) {
        copyToClipboard(cRaw.dataset.copyRaw, "Фраза скопирована!", "Шпаргалка", "");
        return;
      }

      // Copy Prompt by ID
      const cBtn = e.target.closest("[data-copy-prompt]");
      if (cBtn) {
        e.stopPropagation();
        const p = await ensurePromptLoaded(cBtn.dataset.copyPrompt);
        if (p) copyToClipboard(p.prompt, `Промпт #${p.id} скопирован!`, `#${p.id} ${p.title}`, (p.models && p.models[0]) || "");
        return;
      }

      // Send prompt to Constructor 2.0
      const bBtn = e.target.closest("[data-to-builder]");
      if (bBtn) {
        e.stopPropagation();
        const p = await ensurePromptLoaded(bBtn.dataset.toBuilder);
        if (p) window.StudioBuilder?.openFromPrompt?.(p);
        return;
      }

      // Toggle favorite
      const fBtn = e.target.closest("[data-toggle-fav]");
      if (fBtn) {
        e.stopPropagation();
        toggleFavorite(fBtn.dataset.toggleFav);
        return;
      }

      // Zoom HD image from Studio modal
      const zImg = e.target.closest("[data-zoom-src]");
      if (zImg) {
        $("#zoomImg").src = zImg.dataset.zoomSrc;
        $("#zoomCaption").textContent = $("#studioTitle").textContent;
        $("#zoomOverlay").hidden = false;
        return;
      }

      // Open Lightbox Studio
      const openBtn = e.target.closest("[data-open-studio]");
      if (openBtn && !e.target.closest(".ba-slider")) {
        openStudioModal(openBtn.dataset.openStudio);
        return;
      }

      // Sidebar category click
      const catBtn = e.target.closest("#sidebar .cat-item");
      if (catBtn) {
        state.category = catBtn.dataset.cat === "all" ? "all" : Number(catBtn.dataset.cat);
        state.subtopic = "all";
        state.quick = "all";
        state.search = "";
        $("#searchInput").value = "";
        $("#searchClear").hidden = true;
        state.visibleCount = PAGE_SIZE;
        $$("#quickPills .pill").forEach((p) => p.classList.toggle("active", p.dataset.quick === "all"));
        syncSidebarActive();
        renderSubtopics();
        renderCollectionsBar();
        closeMobileSidebar();
        applyCatalogAndRender();
        return;
      }

      // Subtopic pill click
      const subBtn = e.target.closest("[data-sub]");
      if (subBtn) {
        state.subtopic = subBtn.dataset.sub === "all" ? "all" : Number(subBtn.dataset.sub);
        state.visibleCount = PAGE_SIZE;
        renderSubtopics();
        applyCatalogAndRender();
        return;
      }

      // Favorite collection filter & add folder
      const colBtn = e.target.closest("[data-col-filter]");
      if (colBtn) {
        state.activeCollection = colBtn.dataset.colFilter;
        state.visibleCount = PAGE_SIZE;
        renderCollectionsBar();
        applyCatalogAndRender();
        return;
      }
      if (e.target.closest("#addFolderBtn")) {
        const form = $("#inlineFolderForm");
        const inp = $("#inlineFolderInput");
        if (form && inp) {
          form.hidden = false;
          inp.value = "";
          inp.focus();
        }
        return;
      }
      if (e.target.closest("#inlineFolderSave")) {
        const inp = $("#inlineFolderInput");
        const name = inp ? inp.value.trim() : "";
        if (name) {
          state.collections.folders.push({ id: "f_" + Date.now().toString(36), name: "📁 " + name.slice(0, 28), builtin: false });
          saveCollections();
          renderCollectionsBar();
          showToast(`Папка «${name}» создана`);
        } else if ($("#inlineFolderForm")) {
          $("#inlineFolderForm").hidden = true;
        }
        return;
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.target && e.target.id === "inlineFolderInput") {
        if (e.key === "Enter") {
          e.preventDefault();
          $("#inlineFolderSave")?.click();
        } else if (e.key === "Escape") {
          e.preventDefault();
          const form = $("#inlineFolderForm");
          if (form) form.hidden = true;
        }
      }
    });
  }

  // ==================== BOOTSTRAP ====================
  async function boot() {
    initTheme();
    loadUserStorage();

    window.StudioAPI = {
      toast: showToast,
      copy: copyToClipboard,
      switchView,
      closeDrawer,
    };

    bindEvents();
    window.StudioBuilder?.init?.();

    try {
      const [indexData, showcaseData] = await Promise.all([
        fetchJson("data/index.json"),
        fetchJson("data/showcase.json"),
      ]);

      store.index = indexData;
      indexData.categories.forEach((c) => store.catsById.set(c.id, c));
      (indexData.heroSpotlight || []).forEach((p) => store.promptsById.set(p.id, p));

      store.showcase = showcaseData.items || [];
      store.showcase.forEach((p) => {
        store.showcaseById.set(p.id, p);
        store.promptsById.set(p.id, p);
      });

      // Live metrics update
      const m = indexData.meta;
      $("#navShowcaseCount").textContent = m.visualExamples;
      $("#navCatalogCount").textContent = "10 000";
      $("#heroBaCount").textContent = m.beforeAfterExamples;
      $("#metricTotal").textContent = m.totalPrompts.toLocaleString("ru-RU");
      $("#metricVisual").textContent = m.visualExamples;
      $("#metricVideo").textContent = m.videoExamples;

      renderHeroSpotlight();
      renderShowcase();
      renderSidebar();
      renderGuide();

      // URL deep-link support (?cat=, ?view=, ?modal=, ?q=)
      const params = new URLSearchParams(window.location.search);
      const urlCat = Number(params.get("cat"));
      const urlView = params.get("view");
      const urlQ = params.get("q");
      const urlModal = Number(params.get("modal"));

      if (urlCat >= 1 && urlCat <= indexData.categories.length) {
        state.category = urlCat;
        syncSidebarActive();
      }
      if (urlQ) {
        state.search = urlQ;
        $("#searchInput").value = urlQ;
        $("#searchClear").hidden = false;
        switchView("catalog");
      } else if (urlView && ["showcase", "catalog", "builder", "guide"].includes(urlView)) {
        switchView(urlView);
      } else if (urlCat >= 1 && urlCat <= indexData.categories.length) {
        switchView("catalog");
      }
      if (urlModal >= 1 && urlModal <= indexData.meta.totalPrompts) {
        openStudioModal(urlModal);
      }

      // Background prefetch of flagship pack #1 + lightweight search index after first paint
      setTimeout(() => {
        loadPack(1);
        ensureSearchIndex();
      }, 600);
    } catch (err) {
      console.error("Studio boot error:", err);
      $("#showcaseGrid").innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⚠️</div>
          <h3>Не удалось загрузить модульные данные Студии</h3>
          <p>Откройте страницу через веб-сервер (GitHub Pages или localhost) — браузер блокирует <code>fetch()</code> при открытии через <code>file://</code>.</p>
        </div>
      `;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
