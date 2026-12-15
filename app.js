(() => {
  "use strict";

  const STORAGE_KEY = "mi_biblioteca_personal_v1";
  const THEME_KEY = "mi_biblioteca_theme_v1";
  const FONT_CLASS_MAP = {
    "Patrick Hand": "font-patrick",
    "Caveat": "font-caveat",
    "Kalam": "font-kalam",
    "Architects Daughter": "font-architects",
    "Lora": "font-lora",
    "Inter": "font-inter",
  };

  const state = {
    books: [],
    serverMode: false,
    cloudMode: false,
    cloudBookIds: new Set(),
    activeBookId: null,
    currentPageIndex: 0,
    focusedPageId: null,
    spreadMode: window.innerWidth >= 960 ? 2 : 1,
    editingBookId: null,
    saveTimer: null,
    searchQuery: "",
    drawMode: false,
    drawEraser: false,
    drawSize: 4,
    drawHistory: new Map(),
  };

  // ==================== DOM ELEMENTS ====================
  const libraryView = document.getElementById("library-view");
  const readerView = document.getElementById("reader-view");
  const bookshelfContainer = document.getElementById("bookshelf-container");
  const searchInput = document.getElementById("search-books");
  const storageBadge = document.getElementById("storage-badge");

  // Modal
  const bookModal = document.getElementById("book-modal");
  const modalTitle = document.getElementById("modal-title");
  const bookForm = document.getElementById("book-form");
  const inputBookTitle = document.getElementById("input-book-title");
  const inputBookSubtitle = document.getElementById("input-book-subtitle");
  const inputBookColor = document.getElementById("input-book-color");
  const inputCoverStyle = document.getElementById("input-cover-style");
  const inputPaperStyle = document.getElementById("input-paper-style");
  const bookPreview = document.getElementById("book-preview");
  const previewTitle = document.getElementById("preview-title");
  const previewSubtitle = document.getElementById("preview-subtitle");

  // Reader
  const activeBookTitleEl = document.getElementById("active-book-title");
  const bookCoverFrame = document.getElementById("book-cover-frame");
  const bookSpread = document.getElementById("book-spread");
  const saveStatusEl = document.getElementById("save-status");
  const pageCounterEl = document.getElementById("page-counter");
  const btnToggleSpread = document.getElementById("btn-toggle-spread");
  const pageIndexSidebar = document.getElementById("page-index-sidebar");
  const pageIndexList = document.getElementById("page-index-list");

  // Toolbar controls
  const toolPenBtn = document.getElementById("tool-pen");
  const toolPencilBtn = document.getElementById("tool-pencil");
  const fontSelect = document.getElementById("font-select");
  const inkCustomColor = document.getElementById("ink-custom-color");
  const sizeSelect = document.getElementById("size-select");
  const blockSelect = document.getElementById("block-select");
  const themeSelect = document.getElementById("library-theme-select");
  const btnToggleDraw = document.getElementById("btn-toggle-draw");
  const drawControls = document.getElementById("draw-controls");
  const drawSizeSelect = document.getElementById("draw-size");
  const btnDrawEraser = document.getElementById("btn-draw-eraser");

  // ==================== UTILIDADES ====================
  function uid(prefix = "id") {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function getActiveBook() {
    return state.books.find((b) => b.id === state.activeBookId) || null;
  }

  function getFocusedPage() {
    const book = getActiveBook();
    if (!book || !book.pages.length) return null;
    return (
      book.pages.find((p) => p.id === state.focusedPageId) ||
      book.pages[state.currentPageIndex] ||
      book.pages[0]
    );
  }

  function createEmptyPage(index = 1, templatePage = null) {
    return {
      id: uid("pag"),
      title: `Tema ${index}`,
      content: "",
      font: templatePage?.font || "Patrick Hand",
      tool: templatePage?.tool || "pen",
      inkColor: templatePage?.inkColor || "#1b3b82",
    };
  }

  function setSaveStatus(text, isSaving = false) {
    saveStatusEl.textContent = text;
    saveStatusEl.style.color = isSaving ? "#f2cf8d" : "#9ce6b8";
  }

  // ==================== SUPABASE (NUBE) ====================
  function getSupabaseConfig() {
    const cfg = window.SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) return null;
    return {
      url: cfg.url.replace(/\/+$/, ""),
      anonKey: cfg.anonKey,
    };
  }

  function supabaseHeaders(extra = {}) {
    const cfg = getSupabaseConfig();
    return {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  function rowToBook(row) {
    return {
      id: row.id,
      title: row.title || "Sin título",
      subtitle: row.subtitle || "",
      coverColor: row.cover_color || "#1e3a5f",
      coverStyle: row.cover_style || "cloth",
      paperStyle: row.paper_style || "lined",
      pages: Array.isArray(row.pages) ? row.pages : [],
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || new Date().toISOString(),
    };
  }

  function bookToRow(book) {
    return {
      id: book.id,
      title: book.title || "Sin título",
      subtitle: book.subtitle || "",
      cover_color: book.coverColor || "#1e3a5f",
      cover_style: book.coverStyle || "cloth",
      paper_style: book.paperStyle || "lined",
      pages: Array.isArray(book.pages) ? book.pages : [],
      created_at: book.createdAt || new Date().toISOString(),
      updated_at: book.updatedAt || new Date().toISOString(),
    };
  }

  async function fetchCloudBooks() {
    const cfg = getSupabaseConfig();
    if (!cfg) return null;
    const res = await fetch(`${cfg.url}/rest/v1/books?select=*&order=created_at.desc`, {
      method: "GET",
      headers: supabaseHeaders(),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Supabase GET ${res.status}`);
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(rowToBook) : [];
  }

  async function syncCloudBooks(books) {
    const cfg = getSupabaseConfig();
    if (!cfg) return false;

    const currentIds = new Set(books.map((b) => b.id));
    const deletedIds = [...state.cloudBookIds].filter((id) => !currentIds.has(id));

    if (books.length > 0) {
      const res = await fetch(`${cfg.url}/rest/v1/books`, {
        method: "POST",
        headers: supabaseHeaders({ Prefer: "resolution=merge-duplicates" }),
        body: JSON.stringify(books.map(bookToRow)),
      });
      if (!res.ok) {
        throw new Error(`Supabase UPSERT ${res.status}`);
      }
    }

    if (deletedIds.length > 0) {
      const encodedIds = deletedIds.map((id) => `"${String(id).replace(/"/g, '\\"')}"`).join(",");
      const delRes = await fetch(`${cfg.url}/rest/v1/books?id=in.(${encodeURIComponent(encodedIds)})`, {
        method: "DELETE",
        headers: supabaseHeaders(),
      });
      if (!delRes.ok) {
        throw new Error(`Supabase DELETE ${delRes.status}`);
      }
    }

    state.cloudBookIds = currentIds;
    return true;
  }

  // ==================== PERSISTENCIA ====================
  async function loadLocalFallback() {
    try {
      const health = await fetch("/api/health", { cache: "no-store" });
      if (health.ok) {
        state.serverMode = true;
        const res = await fetch("/api/data", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.books)) {
            return data.books;
          }
        }
      }
    } catch {
      // Sin servidor local
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.books)) {
          return parsed.books;
        }
      }
    } catch {
      // Ignorar datos corruptos
    }

    return null;
  }

  function createWelcomeBook() {
    return {
      id: uid("libro"),
      title: "Cuaderno de Estudio",
      subtitle: "Primeros apuntes",
      coverColor: "#1e3a5f",
      coverStyle: "cloth",
      paperStyle: "lined",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pages: [
        {
          id: uid("pag"),
          title: "Bienvenido a tu Biblioteca",
          content:
            "<p>Escribe tus apuntes con apariencia de lapicero o lápiz sobre papel. Puedes cambiar el color de la tinta, resaltar ideas clave y crear tantos libros como necesites.</p>",
          font: "Patrick Hand",
          tool: "pen",
          inkColor: "#1b3b82",
        },
      ],
    };
  }

  async function initStorage() {
    const localBooks = await loadLocalFallback();

    if (getSupabaseConfig()) {
      try {
        const cloudBooks = await fetchCloudBooks();
        if (Array.isArray(cloudBooks)) {
          state.cloudMode = true;
          if (cloudBooks.length > 0) {
            state.books = cloudBooks;
            state.cloudBookIds = new Set(cloudBooks.map((b) => b.id));
          } else {
            state.books = localBooks && localBooks.length > 0 ? localBooks : [createWelcomeBook()];
            await syncCloudBooks(state.books);
          }

          storageBadge.textContent = "Nube (Supabase) ✓";
          storageBadge.classList.remove("local-only");
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ books: state.books }));
          } catch {
            // Ignorar si localStorage está lleno
          }
          if (state.serverMode) {
            fetch("/api/data", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ books: state.books }),
            }).catch(() => {});
          }
          return;
        }
      } catch (err) {
        console.warn("No se pudo conectar a Supabase, usando respaldo local:", err);
      }
    }

    state.cloudMode = false;
    if (localBooks) {
      state.books = localBooks;
      if (state.serverMode) {
        storageBadge.textContent = "Guardado en carpeta ✓";
        storageBadge.classList.remove("local-only");
      } else {
        storageBadge.textContent = "Modo navegador (usa Exportar)";
        storageBadge.classList.add("local-only");
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ books: state.books }));
      } catch {
        // Ignorar
      }
      return;
    }

    storageBadge.textContent = state.serverMode
      ? "Guardado en carpeta ✓"
      : "Modo navegador (usa Exportar)";
    storageBadge.classList.toggle("local-only", !state.serverMode);
    state.books = [createWelcomeBook()];
    persistNow();
  }

  function scheduleSave() {
    setSaveStatus("Guardando...", true);
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      persistNow();
    }, 350);
  }

  async function persistNow() {
    const payload = { books: state.books };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si localStorage está lleno
    }

    let localOk = true;
    if (state.serverMode) {
      try {
        const res = await fetch("/api/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Error al guardar");
      } catch {
        localOk = false;
      }
    }

    if (getSupabaseConfig()) {
      try {
        await syncCloudBooks(state.books);
        state.cloudMode = true;
        storageBadge.textContent = "Nube (Supabase) ✓";
        storageBadge.classList.remove("local-only");
        setSaveStatus("Guardado en la nube ✓", false);
        return;
      } catch (err) {
        console.warn("Error al sincronizar con Supabase:", err);
        setSaveStatus(localOk ? "Guardado local (sin nube)" : "Error al guardar", true);
        return;
      }
    }

    if (!localOk) {
      setSaveStatus("Error al guardar en carpeta", true);
      return;
    }
    setSaveStatus("Guardado ✓", false);
  }

  // ==================== BIBLIOTECA ====================
  function renderLibrary() {
    const query = state.searchQuery.trim().toLowerCase();
    const filtered = state.books.filter((book) => {
      if (!query) return true;
      if (book.title.toLowerCase().includes(query)) return true;
      if ((book.subtitle || "").toLowerCase().includes(query)) return true;
      return book.pages.some(
        (p) =>
          (p.title || "").toLowerCase().includes(query) ||
          (p.content || "").toLowerCase().includes(query)
      );
    });

    bookshelfContainer.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-library";
      empty.innerHTML = query
        ? `<h2>No se encontraron libros para "${escapeHtml(state.searchQuery)}"</h2><p>Prueba con otra palabra o limpia el buscador.</p>`
        : `<h2>Tu estantería está vacía</h2><p>Haz clic en <b>+ Nuevo Libro</b> para crear tu primer cuaderno de estudio.</p>`;
      bookshelfContainer.appendChild(empty);
      return;
    }

    const booksPerShelf = window.innerWidth >= 1100 ? 5 : window.innerWidth >= 760 ? 3 : 2;
    for (let i = 0; i < filtered.length; i += booksPerShelf) {
      const slice = filtered.slice(i, i + booksPerShelf);
      const shelfRow = document.createElement("section");
      shelfRow.className = "shelf-row";

      const shelfBooks = document.createElement("div");
      shelfBooks.className = "shelf-books";

      slice.forEach((book) => {
        shelfBooks.appendChild(createBookCard(book));
      });

      const plank = document.createElement("div");
      plank.className = "shelf-plank";

      shelfRow.appendChild(shelfBooks);
      shelfRow.appendChild(plank);
      bookshelfContainer.appendChild(shelfRow);
    }
  }

  function createBookCard(book) {
    const card = document.createElement("article");
    card.className = "book-card";
    card.style.backgroundColor = book.coverColor || "#1e3a5f";
    card.dataset.style = book.coverStyle || "cloth";
    card.title = `Abrir "${book.title}"`;

    card.innerHTML = `
      <div class="book-spine-shadow"></div>
      <div class="book-cover-plate">
        <span class="book-cover-title">${escapeHtml(book.title)}</span>
        ${book.subtitle ? `<span class="book-cover-subtitle">${escapeHtml(book.subtitle)}</span>` : ""}
      </div>
      <div class="book-card-footer">
        <span>${book.pages.length} ${book.pages.length === 1 ? "pág." : "págs."}</span>
        <div class="book-card-actions">
          <button class="icon-mini-btn btn-edit-book" title="Editar portada/color">✎</button>
          <button class="icon-mini-btn btn-del-book" title="Eliminar libro">🗑</button>
        </div>
      </div>
      <div class="book-pages-edge"></div>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest(".btn-edit-book")) {
        e.stopPropagation();
        openBookModal(book);
        return;
      }
      if (e.target.closest(".btn-del-book")) {
        e.stopPropagation();
        deleteBook(book);
        return;
      }
      openBook(book.id);
    });

    return card;
  }

  function deleteBook(book) {
    if (!confirm(`¿Seguro que quieres eliminar el libro "${book.title}" y todas sus páginas?`)) {
      return;
    }
    state.books = state.books.filter((b) => b.id !== book.id);
    persistNow();
    renderLibrary();
  }

  // ==================== MODAL CREAR / EDITAR LIBRO ====================
  function openBookModal(bookToEdit = null) {
    state.editingBookId = bookToEdit ? bookToEdit.id : null;
    modalTitle.textContent = bookToEdit ? "Editar portada del libro" : "Crear nuevo libro";

    inputBookTitle.value = bookToEdit ? bookToEdit.title : "";
    inputBookSubtitle.value = bookToEdit ? bookToEdit.subtitle || "" : "";
    const color = bookToEdit ? bookToEdit.coverColor : "#1e3a5f";
    inputBookColor.value = color;
    inputCoverStyle.value = bookToEdit ? bookToEdit.coverStyle || "cloth" : "cloth";
    inputPaperStyle.value = bookToEdit ? bookToEdit.paperStyle || "lined" : "lined";

    syncCoverSwatches(color);
    updateModalPreview();
    bookModal.classList.remove("hidden");
    inputBookTitle.focus();
  }

  function closeBookModal() {
    bookModal.classList.add("hidden");
    state.editingBookId = null;
  }

  function syncCoverSwatches(color) {
    document.querySelectorAll(".cover-swatch").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.color.toLowerCase() === color.toLowerCase());
    });
  }

  function updateModalPreview() {
    bookPreview.style.backgroundColor = inputBookColor.value;
    bookPreview.dataset.style = inputCoverStyle.value;
    previewTitle.textContent = inputBookTitle.value.trim() || "Nuevo Libro";
    const sub = inputBookSubtitle.value.trim();
    previewSubtitle.textContent = sub;
    previewSubtitle.style.display = sub ? "block" : "none";
  }

  // ==================== VISTA LIBRO ABIERTO ====================
  function openBook(bookId) {
    const book = state.books.find((b) => b.id === bookId);
    if (!book) return;

    if (!book.pages || book.pages.length === 0) {
      book.pages = [createEmptyPage(1)];
    }

    state.activeBookId = book.id;
    state.currentPageIndex = 0;
    state.focusedPageId = book.pages[0].id;

    libraryView.classList.remove("active");
    readerView.classList.add("active");

    activeBookTitleEl.textContent = book.title;
    bookCoverFrame.style.backgroundColor = book.coverColor || "#1e3a5f";
    updateSpreadButton();
    renderReader();
  }

  function backToLibrary() {
    persistNow();
    state.activeBookId = null;
    readerView.classList.remove("active");
    libraryView.classList.add("active");
    renderLibrary();
  }

  function updateSpreadButton() {
    btnToggleSpread.textContent = state.spreadMode === 2 ? "Vista: 2 Páginas" : "Vista: 1 Página";
  }

  function renderReader() {
    const book = getActiveBook();
    if (!book) return;

    const total = book.pages.length;
    if (state.currentPageIndex >= total) {
      state.currentPageIndex = Math.max(0, total - 1);
    }
    if (state.spreadMode === 2 && state.currentPageIndex % 2 === 1) {
      state.currentPageIndex = Math.max(0, state.currentPageIndex - 1);
    }

    const pagesToShow =
      state.spreadMode === 2
        ? book.pages.slice(state.currentPageIndex, state.currentPageIndex + 2)
        : [book.pages[state.currentPageIndex]];

    if (!pagesToShow.some((p) => p.id === state.focusedPageId)) {
      state.focusedPageId = pagesToShow[0].id;
    }

    bookSpread.classList.toggle("single-page", state.spreadMode === 1 || pagesToShow.length === 1);
    bookSpread.innerHTML = "";

    pagesToShow.forEach((page, offset) => {
      const pageNum = state.currentPageIndex + offset + 1;
      bookSpread.appendChild(createPaperPageElement(book, page, pageNum, total));
    });

    const firstNum = state.currentPageIndex + 1;
    const lastNum = state.currentPageIndex + pagesToShow.length;
    pageCounterEl.textContent =
      firstNum === lastNum ? `Página ${firstNum} de ${total}` : `Páginas ${firstNum}-${lastNum} de ${total}`;

    document.getElementById("btn-prev-page").disabled = state.currentPageIndex === 0;
    document.getElementById("btn-next-page").disabled =
      state.currentPageIndex + state.spreadMode >= total;

    syncToolbarWithFocusedPage();
    renderPageIndex();
  }

  function countWordsFromHtml(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    const text = (tmp.textContent || "").trim();
    if (!text) return 0;
    return text.split(/\s+/).filter(Boolean).length;
  }

  function applyLibraryTheme(themeName) {
    const theme = themeName || "wood-classic";
    document.body.dataset.theme = theme;
    if (themeSelect) themeSelect.value = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignorar
    }
  }

  function createChecklistRow(text = "", checked = false) {
    const row = document.createElement("div");
    row.className = `checklist-row${checked ? " is-checked" : ""}`;

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "paper-checkbox";
    cb.contentEditable = "false";
    if (checked) {
      cb.checked = true;
      cb.setAttribute("checked", "");
    }

    const span = document.createElement("span");
    span.className = "checklist-text";
    span.textContent = text;

    row.appendChild(cb);
    row.appendChild(span);
    return row;
  }

  function createPaperPageElement(book, page, pageNum, totalPages) {
    const pageEl = document.createElement("section");
    pageEl.className = `paper-page ${FONT_CLASS_MAP[page.font] || "font-patrick"}${state.drawMode ? " is-drawing" : ""}${state.drawEraser ? " is-erasing" : ""}`;
    pageEl.dataset.paper = book.paperStyle || "lined";
    pageEl.dataset.tool = page.tool || "pen";
    pageEl.dataset.pageId = page.id;
    pageEl.style.color = page.inkColor || "#1b3b82";

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.className = "page-title-input";
    titleInput.placeholder = "Título del tema o sección...";
    titleInput.value = page.title || "";

    const writingArea = document.createElement("div");
    writingArea.className = "page-writing-area";

    const bodyEditor = document.createElement("div");
    bodyEditor.className = "page-body-editor";
    bodyEditor.contentEditable = "true";
    bodyEditor.spellcheck = true;
    bodyEditor.innerHTML = page.content || "";

    const drawCanvas = document.createElement("canvas");
    drawCanvas.className = "page-drawing-canvas";

    writingArea.appendChild(bodyEditor);
    writingArea.appendChild(drawCanvas);

    const footer = document.createElement("div");
    footer.className = "page-footer";
    const metaSpan = document.createElement("span");
    const updateWordCount = () => {
      const words = countWordsFromHtml(bodyEditor.innerHTML);
      metaSpan.textContent = `Página ${pageNum} · ${words} ${words === 1 ? "palabra" : "palabras"}`;
    };
    updateWordCount();
    footer.appendChild(metaSpan);

    if (totalPages > 1) {
      const delBtn = document.createElement("button");
      delBtn.className = "btn-delete-page";
      delBtn.textContent = "Eliminar página";
      delBtn.addEventListener("click", () => deletePage(page.id));
      footer.appendChild(delBtn);
    }

    const markFocused = () => {
      if (state.focusedPageId !== page.id) {
        state.focusedPageId = page.id;
        syncToolbarWithFocusedPage();
      }
    };

    titleInput.addEventListener("focus", markFocused);
    bodyEditor.addEventListener("focus", markFocused);

    titleInput.addEventListener("input", () => {
      page.title = titleInput.value;
      book.updatedAt = new Date().toISOString();
      renderPageIndex();
      scheduleSave();
    });

    bodyEditor.addEventListener("input", () => {
      page.content = bodyEditor.innerHTML;
      book.updatedAt = new Date().toISOString();
      updateWordCount();
      scheduleSave();
    });

    // Casillas de verificación interactivas
    bodyEditor.addEventListener("change", (e) => {
      const cb = e.target.closest(".paper-checkbox");
      if (!cb) return;
      cb.toggleAttribute("checked", cb.checked);
      const row = cb.closest(".checklist-row");
      if (row) row.classList.toggle("is-checked", cb.checked);
      page.content = bodyEditor.innerHTML;
      book.updatedAt = new Date().toISOString();
      scheduleSave();
    });

    // Enter inteligente dentro de casillas de verificación
    bodyEditor.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const anchorEl = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
      const row = anchorEl?.closest?.(".checklist-row");
      if (!row) return;

      e.preventDefault();
      const textEl = row.querySelector(".checklist-text");
      const currentText = (textEl?.textContent || "").trim();

      if (!currentText) {
        const p = document.createElement("p");
        p.innerHTML = "<br>";
        row.replaceWith(p);
        const r = document.createRange();
        r.setStart(p, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      } else {
        const nextRow = createChecklistRow(" ", false);
        row.insertAdjacentElement("afterend", nextRow);
        const nextText = nextRow.querySelector(".checklist-text");
        nextText.textContent = "";
        const r = document.createRange();
        r.setStart(nextText, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      page.content = bodyEditor.innerHTML;
      book.updatedAt = new Date().toISOString();
      updateWordCount();
      scheduleSave();
    });

    setupPageDrawingCanvas(drawCanvas, writingArea, book, page, markFocused);

    pageEl.appendChild(titleInput);
    pageEl.appendChild(writingArea);
    pageEl.appendChild(footer);
    return pageEl;
  }

  function setupPageDrawingCanvas(canvas, container, book, page, onFocusPage) {
    const ctx = canvas.getContext("2d");
    let isDrawing = false;
    let lastX = 0;
    let lastY = 0;

    const pushHistory = () => {
      const stack = state.drawHistory.get(page.id) || [];
      stack.push(page.drawing || "");
      if (stack.length > 20) stack.shift();
      state.drawHistory.set(page.id, stack);
    };

    const restoreDrawing = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!page.drawing) return;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = page.drawing;
    };

    const syncCanvasSize = () => {
      const w = Math.max(1, Math.round(container.clientWidth));
      const h = Math.max(1, Math.round(container.clientHeight));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        restoreDrawing();
      }
    };

    requestAnimationFrame(syncCanvasSize);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(syncCanvasSize);
      ro.observe(container);
    }

    const getPoint = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!state.drawMode) return;
      onFocusPage();
      pushHistory();
      isDrawing = true;
      canvas.setPointerCapture(e.pointerId);
      const pt = getPoint(e);
      lastX = pt.x;
      lastY = pt.y;

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (state.drawEraser ? state.drawSize * 2 : state.drawSize) / 2, 0, Math.PI * 2);
      if (state.drawEraser) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = page.inkColor || "#1b3b82";
      }
      ctx.fill();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!isDrawing || !state.drawMode) return;
      const pt = getPoint(e);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(pt.x, pt.y);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (state.drawEraser) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = state.drawSize * 3;
        ctx.strokeStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.lineWidth = state.drawSize;
        ctx.strokeStyle = page.inkColor || "#1b3b82";
      }
      ctx.stroke();
      lastX = pt.x;
      lastY = pt.y;
    });

    const finishStroke = () => {
      if (!isDrawing) return;
      isDrawing = false;
      ctx.globalCompositeOperation = "source-over";
      page.drawing = canvas.toDataURL("image/png");
      book.updatedAt = new Date().toISOString();
      scheduleSave();
    };

    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
  }

  function syncToolbarWithFocusedPage() {
    const page = getFocusedPage();
    if (!page) return;

    const tool = page.tool || "pen";
    toolPenBtn.classList.toggle("active", tool === "pen");
    toolPencilBtn.classList.toggle("active", tool === "pencil");

    fontSelect.value = page.font || "Patrick Hand";

    const color = (page.inkColor || "#1b3b82").toLowerCase();
    inkCustomColor.value = color;
    document.querySelectorAll(".ink-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.color.toLowerCase() === color);
    });
  }

  function renderPageIndex() {
    const book = getActiveBook();
    if (!book) return;
    pageIndexList.innerHTML = "";

    book.pages.forEach((p, idx) => {
      const li = document.createElement("li");
      li.className = "page-index-item";
      const isVisible =
        idx >= state.currentPageIndex && idx < state.currentPageIndex + state.spreadMode;
      if (isVisible) li.classList.add("active");

      li.textContent = `${idx + 1}. ${p.title?.trim() || "Sin título"}`;
      li.addEventListener("click", () => {
        state.currentPageIndex = state.spreadMode === 2 ? idx - (idx % 2) : idx;
        state.focusedPageId = p.id;
        renderReader();
      });
      pageIndexList.appendChild(li);
    });
  }

  function addNewPage() {
    const book = getActiveBook();
    if (!book) return;
    const focused = getFocusedPage();
    const newPage = createEmptyPage(book.pages.length + 1, focused);
    book.pages.push(newPage);
    book.updatedAt = new Date().toISOString();

    const newIdx = book.pages.length - 1;
    state.currentPageIndex = state.spreadMode === 2 ? newIdx - (newIdx % 2) : newIdx;
    state.focusedPageId = newPage.id;
    renderReader();
    scheduleSave();
  }

  function deletePage(pageId) {
    const book = getActiveBook();
    if (!book || book.pages.length <= 1) return;
    if (!confirm("¿Eliminar esta página?")) return;

    book.pages = book.pages.filter((p) => p.id !== pageId);
    book.updatedAt = new Date().toISOString();
    if (state.currentPageIndex >= book.pages.length) {
      state.currentPageIndex = Math.max(0, book.pages.length - 1);
    }
    renderReader();
    scheduleSave();
  }

  // ==================== HERRAMIENTAS DE ESCRITURA ====================
  function getActiveBodyEditor() {
    const page = getFocusedPage();
    if (!page) return null;
    return document.querySelector(`.paper-page[data-page-id="${page.id}"] .page-body-editor`);
  }

  function applyCommand(cmd, value = null) {
    const editor = getActiveBodyEditor();
    if (!editor) return;
    editor.focus();
    document.execCommand(cmd, false, value);

    const page = getFocusedPage();
    if (page) {
      page.content = editor.innerHTML;
      scheduleSave();
    }
  }

  function hasTextSelectionInsideEditor(editor) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
    return editor.contains(sel.anchorNode);
  }

  function applyInkColor(color) {
    const page = getFocusedPage();
    const editor = getActiveBodyEditor();
    if (!page) return;

    if (editor && hasTextSelectionInsideEditor(editor)) {
      applyCommand("foreColor", color);
    } else {
      page.inkColor = color;
      const pageEl = document.querySelector(`.paper-page[data-page-id="${page.id}"]`);
      if (pageEl) pageEl.style.color = color;
      scheduleSave();
    }
    syncToolbarWithFocusedPage();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ==================== EVENTOS ====================
  function bindEvents() {
    searchInput.addEventListener("input", () => {
      state.searchQuery = searchInput.value;
      renderLibrary();
    });

    document.getElementById("btn-new-book").addEventListener("click", () => openBookModal(null));
    document.getElementById("btn-close-modal").addEventListener("click", closeBookModal);
    document.getElementById("btn-cancel-modal").addEventListener("click", closeBookModal);

    bookModal.addEventListener("click", (e) => {
      if (e.target === bookModal) closeBookModal();
    });

    inputBookTitle.addEventListener("input", updateModalPreview);
    inputBookSubtitle.addEventListener("input", updateModalPreview);
    inputCoverStyle.addEventListener("change", updateModalPreview);

    document.querySelectorAll(".cover-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        inputBookColor.value = btn.dataset.color;
        syncCoverSwatches(btn.dataset.color);
        updateModalPreview();
      });
    });

    inputBookColor.addEventListener("input", () => {
      syncCoverSwatches(inputBookColor.value);
      updateModalPreview();
    });

    bookForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = inputBookTitle.value.trim();
      if (!title) return;

      const subtitle = inputBookSubtitle.value.trim();
      const coverColor = inputBookColor.value;
      const coverStyle = inputCoverStyle.value;
      const paperStyle = inputPaperStyle.value;

      if (state.editingBookId) {
        const book = state.books.find((b) => b.id === state.editingBookId);
        if (book) {
          book.title = title;
          book.subtitle = subtitle;
          book.coverColor = coverColor;
          book.coverStyle = coverStyle;
          book.paperStyle = paperStyle;
          book.updatedAt = new Date().toISOString();
        }
      } else {
        state.books.unshift({
          id: uid("libro"),
          title,
          subtitle,
          coverColor,
          coverStyle,
          paperStyle,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          pages: [createEmptyPage(1)],
        });
      }

      persistNow();
      closeBookModal();
      renderLibrary();
    });

    // Exportar / Importar
    document.getElementById("btn-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify({ books: state.books }, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `biblioteca-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("input-import").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !Array.isArray(parsed.books)) {
          alert("El archivo no tiene un formato de biblioteca válido.");
          return;
        }
        if (parsed.merge === true) {
          const existingIds = new Set(state.books.map((b) => b.id));
          const toAdd = parsed.books.filter((b) => b && b.id && !existingIds.has(b.id));
          if (toAdd.length === 0) {
            alert("Estas plantillas ya están cargadas en tu biblioteca.");
            return;
          }
          if (confirm(`Se agregarán ${toAdd.length} libro(s) de plantillas sin borrar tus libros actuales. ¿Continuar?`)) {
            state.books = [...state.books, ...toAdd];
            await persistNow();
            renderLibrary();
          }
          return;
        }
        if (confirm(`Se cargarán ${parsed.books.length} libro(s) y se reemplazará la vista actual. ¿Continuar?`)) {
          state.books = parsed.books;
          await persistNow();
          renderLibrary();
        }
      } catch {
        alert("No se pudo leer el archivo JSON.");
      } finally {
        e.target.value = "";
      }
    });

    // Navegación del lector
    document.getElementById("btn-back-library").addEventListener("click", backToLibrary);
    document.getElementById("btn-toggle-index").addEventListener("click", () => {
      pageIndexSidebar.classList.toggle("hidden");
    });

    btnToggleSpread.addEventListener("click", () => {
      state.spreadMode = state.spreadMode === 2 ? 1 : 2;
      updateSpreadButton();
      renderReader();
    });

    document.getElementById("btn-prev-page").addEventListener("click", () => {
      state.currentPageIndex = Math.max(0, state.currentPageIndex - state.spreadMode);
      renderReader();
    });

    document.getElementById("btn-next-page").addEventListener("click", () => {
      const book = getActiveBook();
      if (!book) return;
      if (state.currentPageIndex + state.spreadMode < book.pages.length) {
        state.currentPageIndex += state.spreadMode;
        renderReader();
      }
    });

    document.getElementById("btn-new-page").addEventListener("click", addNewPage);
    document.getElementById("btn-add-page-side").addEventListener("click", addNewPage);

    // Trazo: Lapicero / Lápiz
    [toolPenBtn, toolPencilBtn].forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = getFocusedPage();
        if (!page) return;
        page.tool = btn.dataset.tool;
        const pageEl = document.querySelector(`.paper-page[data-page-id="${page.id}"]`);
        if (pageEl) pageEl.dataset.tool = page.tool;
        syncToolbarWithFocusedPage();
        scheduleSave();
      });
    });

    // Fuente manuscrita
    fontSelect.addEventListener("change", () => {
      const page = getFocusedPage();
      if (!page) return;
      page.font = fontSelect.value;
      const pageEl = document.querySelector(`.paper-page[data-page-id="${page.id}"]`);
      if (pageEl) {
        Object.values(FONT_CLASS_MAP).forEach((cls) => pageEl.classList.remove(cls));
        pageEl.classList.add(FONT_CLASS_MAP[page.font] || "font-patrick");
      }
      scheduleSave();
    });

    // Tinta
    document.querySelectorAll(".ink-swatch").forEach((sw) => {
      sw.addEventListener("mousedown", (e) => e.preventDefault());
      sw.addEventListener("click", () => applyInkColor(sw.dataset.color));
    });

    inkCustomColor.addEventListener("input", () => applyInkColor(inkCustomColor.value));

    // Resaltador
    document.querySelectorAll(".hl-swatch").forEach((sw) => {
      sw.addEventListener("mousedown", (e) => e.preventDefault());
      sw.addEventListener("click", () => applyCommand("hiliteColor", sw.dataset.hl));
    });

    const clearHlBtn = document.getElementById("btn-clear-hl");
    clearHlBtn.addEventListener("mousedown", (e) => e.preventDefault());
    clearHlBtn.addEventListener("click", () => applyCommand("hiliteColor", "transparent"));

    // Formato normal
    document.querySelectorAll(".fmt-btn").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", () => applyCommand(btn.dataset.cmd));
    });

    sizeSelect.addEventListener("change", () => {
      if (!sizeSelect.value) return;
      applyCommand("fontSize", sizeSelect.value);
      sizeSelect.value = "";
    });

    // Estilo de bloque (Párrafo, Título, Subtítulo, Cita)
    if (blockSelect) {
      blockSelect.addEventListener("change", () => {
        applyCommand("formatBlock", blockSelect.value);
      });
    }

    // Insertar casilla de verificación
    const btnChecklist = document.getElementById("btn-insert-checklist");
    if (btnChecklist) {
      btnChecklist.addEventListener("mousedown", (e) => e.preventDefault());
      btnChecklist.addEventListener("click", () => {
        const editor = getActiveBodyEditor();
        const page = getFocusedPage();
        if (!editor || !page) return;
        editor.focus();

        const row = createChecklistRow("", false);
        const sel = window.getSelection();
        if (sel && sel.rangeCount && editor.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          range.collapse(false);
          range.insertNode(row);
        } else {
          editor.appendChild(row);
        }

        const textSpan = row.querySelector(".checklist-text");
        const r = document.createRange();
        r.setStart(textSpan, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);

        page.content = editor.innerHTML;
        scheduleSave();
      });
    }

    // Insertar separador horizontal
    const btnHr = document.getElementById("btn-insert-hr");
    if (btnHr) {
      btnHr.addEventListener("mousedown", (e) => e.preventDefault());
      btnHr.addEventListener("click", () => applyCommand("insertHorizontalRule"));
    }

    // Modo Dibujo
    if (btnToggleDraw) {
      btnToggleDraw.addEventListener("click", () => {
        state.drawMode = !state.drawMode;
        btnToggleDraw.classList.toggle("is-active-draw", state.drawMode);
        drawControls?.classList.toggle("hidden", !state.drawMode);
        document.querySelectorAll(".paper-page").forEach((el) => {
          el.classList.toggle("is-drawing", state.drawMode);
        });
      });
    }

    if (drawSizeSelect) {
      drawSizeSelect.addEventListener("change", () => {
        state.drawSize = Number(drawSizeSelect.value) || 4;
      });
    }

    if (btnDrawEraser) {
      btnDrawEraser.addEventListener("click", () => {
        state.drawEraser = !state.drawEraser;
        btnDrawEraser.classList.toggle("active", state.drawEraser);
        document.querySelectorAll(".paper-page").forEach((el) => {
          el.classList.toggle("is-erasing", state.drawEraser);
        });
      });
    }

    const btnDrawUndo = document.getElementById("btn-draw-undo");
    if (btnDrawUndo) {
      btnDrawUndo.addEventListener("click", () => {
        const page = getFocusedPage();
        if (!page) return;
        const stack = state.drawHistory.get(page.id);
        if (!stack || stack.length === 0) return;
        page.drawing = stack.pop() || "";
        const canvas = document.querySelector(`.paper-page[data-page-id="${page.id}"] .page-drawing-canvas`);
        if (canvas) {
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (page.drawing) {
            const img = new Image();
            img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            img.src = page.drawing;
          }
        }
        scheduleSave();
      });
    }

    const btnDrawClear = document.getElementById("btn-draw-clear");
    if (btnDrawClear) {
      btnDrawClear.addEventListener("click", () => {
        const page = getFocusedPage();
        if (!page) return;
        if (!confirm("¿Borrar el dibujo de esta página?")) return;
        const stack = state.drawHistory.get(page.id) || [];
        stack.push(page.drawing || "");
        state.drawHistory.set(page.id, stack);
        page.drawing = "";
        const canvas = document.querySelector(`.paper-page[data-page-id="${page.id}"] .page-drawing-canvas`);
        if (canvas) {
          canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        }
        scheduleSave();
      });
    }

    // Selector de tema de biblioteca
    if (themeSelect) {
      themeSelect.addEventListener("change", () => {
        applyLibraryTheme(themeSelect.value);
      });
    }

    // Atajo Ctrl+S para guardar al instante
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (state.activeBookId) {
          setSaveStatus("Guardando...", true);
          persistNow();
        }
      }
    });
  }

  // ==================== INICIO ====================
  async function main() {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      applyLibraryTheme(savedTheme || "wood-classic");
    } catch {
      applyLibraryTheme("wood-classic");
    }
    bindEvents();
    await initStorage();
    renderLibrary();
  }

  main();
})();
