/* ------------------------------ config and state ------------------------------ */
(() => {
  "use strict";

  const API_BASE = "https://api.unsplash.com";
  const KEY_STORAGE = "framefinder-access-key";
  const FAVORITES_STORAGE = "framefinder-favorites";
  const HISTORY_STORAGE = "framefinder-history";
  const THEME_STORAGE = "framefinder-theme";
  const PLACEHOLDER_KEYS = new Set(["", "YOUR_ACCESS_KEY", "your_access_key", "YOUR_UNSPLASH_ACCESS_KEY"]);
  const SUGGESTIONS = ["Nature", "Kenya", "Wedding", "Technology", "Food", "Animals", "Architecture", "Travel"];
  const UTM = "utm_source=image_search_engine&utm_medium=referral";
  const $ = (selector) => document.querySelector(selector);

  const elements = {
    searchForm: $("#search-form"),
    searchInput: $("#search-input"),
    clearSearch: $("#clear-search"),
    suggestions: $("#suggestion-chips"),
    setupBanner: $("#setup-banner"),
    keyForm: $("#key-form"),
    keyInput: $("#key-input"),
    offlineBanner: $("#offline-banner"),
    rateWarning: $("#rate-warning"),
    errorBanner: $("#error-banner"),
    errorMessage: $("#error-message"),
    retryButton: $("#retry-button"),
    dismissError: $("#dismiss-error"),
    toast: $("#toast"),
    historySection: $("#history-section"),
    historyChips: $("#history-chips"),
    clearHistory: $("#clear-history"),
    sectionKicker: $("#section-kicker"),
    heading: $("#results-heading"),
    count: $("#results-count"),
    orientation: $("#orientation-filter"),
    infiniteToggle: $("#infinite-toggle"),
    grid: $("#photo-grid"),
    emptySearch: $("#empty-search"),
    emptyState: $("#empty-state"),
    emptyTitle: $("#empty-title"),
    emptyCopy: $("#empty-copy"),
    emptySuggestions: $("#empty-suggestions"),
    loadMoreArea: $("#load-more-area"),
    loadMore: $("#load-more-button"),
    endMessage: $("#end-message"),
    sentinel: $("#scroll-sentinel"),
    backToResults: $("#back-to-results"),
    favoritesView: $("#favorites-view-button"),
    favoritesCount: $("#favorites-count"),
    backToTop: $("#back-to-top"),
    requestStatus: $("#request-status"),
    themeToggle: $("#theme-toggle"),
    lightbox: $("#lightbox"),
    lightboxClose: $("#lightbox-close"),
    lightboxImage: $("#lightbox-image"),
    lightboxSpinner: $("#lightbox-spinner"),
    lightboxDescription: $("#lightbox-description"),
    lightboxAttribution: $("#lightbox-attribution"),
    lightboxSize: $("#lightbox-size"),
    viewUnsplash: $("#view-unsplash"),
    lightboxFavorite: $("#lightbox-favorite"),
    copyLink: $("#copy-link"),
    lightboxDownload: $("#lightbox-download"),
    lightboxPrev: $("#lightbox-prev"),
    lightboxNext: $("#lightbox-next"),
    lightboxCounter: $("#lightbox-counter")
  };

  const state = {
    cache: new Map(),
    photos: [],
    favorites: readStoredArray(FAVORITES_STORAGE),
    history: readStoredArray(HISTORY_STORAGE).filter((item) => typeof item === "string"),
    query: "",
    orientation: "",
    page: 1,
    totalPages: 1,
    total: null,
    view: "popular",
    controller: null,
    requestId: 0,
    retryAction: null,
    activePhotoId: null,
    returnFocus: null,
    toastTimer: null,
    observer: null,
    remaining: null,
    backupResults: null
  };

  function readStoredArray(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.warn(`Could not read ${key} from local storage.`, error);
      return [];
    }
  }

  function getAccessKey() {
    let storedKey = "";
    try {
      storedKey = localStorage.getItem(KEY_STORAGE) || "";
    } catch (error) {
      console.warn("Could not read the saved Access Key.", error);
    }
    const configKey = typeof UNSPLASH_ACCESS_KEY === "string" ? UNSPLASH_ACCESS_KEY.trim() : "";
    const key = (storedKey || configKey).trim();
    return PLACEHOLDER_KEYS.has(key) ? "" : key;
  }

  /* -------------------------------- API functions ------------------------------- */
  async function fetchPhotos(page, query, orientation, signal) {
    const key = getAccessKey();
    if (!key) {
      elements.setupBanner.hidden = false;
      throw new Error("setup");
    }
    const params = new URLSearchParams({ page: String(page), per_page: "24" });
    let endpoint;
    if (query) {
      params.set("query", query);
      if (orientation) params.set("orientation", orientation);
      endpoint = `${API_BASE}/search/photos?${params.toString()}`;
    } else {
      params.set("order_by", "popular");
      endpoint = `${API_BASE}/photos?${params.toString()}`;
    }
    let response;
    try {
      response = await fetch(endpoint, {
        method: "GET",
        headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" },
        signal
      });
      updateRateLimit(response.headers.get("X-Ratelimit-Remaining"));
      if (!response.ok) throw makeApiError(response.status);
      const data = await response.json();
      if (query) {
        if (!data || !Array.isArray(data.results)) throw new Error("The Unsplash response was not in the expected format.");
        return { photos: data.results, total: Number(data.total) || 0, totalPages: Number(data.total_pages) || 0 };
      }
      if (!Array.isArray(data)) throw new Error("The Unsplash response was not in the expected format.");
      return { photos: data, total: null, totalPages: data.length >= 24 ? page + 1 : page };
    } catch (error) {
      if (error.name === "AbortError") throw error;
      if (error instanceof TypeError && !navigator.onLine) throw new Error("offline");
      throw error;
    }
  }

  function makeApiError(status) {
    const error = new Error("api");
    error.status = status;
    return error;
  }

  function updateRateLimit(remainingHeader) {
    if (remainingHeader === null) return;
    const remaining = Number(remainingHeader);
    if (!Number.isFinite(remaining)) return;
    state.remaining = remaining;
    elements.requestStatus.textContent = `${remaining} of 50 requests left this hour`;
    elements.rateWarning.hidden = remaining > 5;
  }

  function cacheKey(query, page, orientation) {
    return `${query.trim().toLowerCase()}|${page}|${orientation || "all"}`;
  }

  async function getCachedPage(page, query, orientation, signal) {
    const key = cacheKey(query, page, orientation);
    if (state.cache.has(key)) return state.cache.get(key);
    const result = await fetchPhotos(page, query, orientation, signal);
    state.cache.set(key, result);
    return result;
  }

  /* ---------------------------------- rendering --------------------------------- */
  function makeLink(url, label, withUtm) {
    const link = document.createElement("a");
    link.href = withUtm ? addUtm(url) : url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    return link;
  }

  function addUtm(url) {
    if (!url) return "https://unsplash.com/";
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") throw new Error("Unsupported URL protocol.");
      parsed.searchParams.set("utm_source", "image_search_engine");
      parsed.searchParams.set("utm_medium", "referral");
      return parsed.href;
    } catch (error) {
      console.warn("Ignoring an invalid Unsplash URL.", error);
      return "https://unsplash.com/";
    }
  }

  function makeAttribution(user, className) {
    const wrapper = document.createElement("span");
    wrapper.className = className || "";
    wrapper.append(document.createTextNode("Photo by "));
    const photographer = makeLink(user && user.links ? user.links.html : "", user && user.name ? user.name : "Unknown photographer", true);
    wrapper.append(photographer, document.createTextNode(" on "));
    wrapper.append(makeLink("https://unsplash.com/", "Unsplash", true));
    return wrapper;
  }

  function makeCard(photo) {
    const card = document.createElement("article");
    card.className = "photo-card";
    card.dataset.photoId = photo.id;
    card.style.backgroundColor = photo.color || "#dce4ec";

    const openButton = document.createElement("button");
    openButton.className = "photo-open";
    openButton.type = "button";
    openButton.setAttribute("aria-label", `Open photo by ${photo.user && photo.user.name ? photo.user.name : "Unknown photographer"}`);
    const image = document.createElement("img");
    image.src = photo.urls && photo.urls.small ? photo.urls.small : "";
    image.alt = photo.alt_description || photo.description || "Photo from Unsplash";
    image.loading = "lazy";
    image.width = Number(photo.width) || 400;
    image.height = Number(photo.height) || 300;
    image.addEventListener("error", () => {
      image.hidden = true;
      const failed = document.createElement("span");
      failed.className = "photo-failure";
      failed.setAttribute("aria-label", "Image unavailable");
      failed.textContent = "▧";
      openButton.append(failed);
    }, { once: true });
    openButton.append(image);
    openButton.addEventListener("click", () => openLightbox(photo, openButton));

    const overlay = document.createElement("div");
    overlay.className = "photo-overlay";
    overlay.append(makeAttribution(photo.user, "photo-attribution"));

    const actions = document.createElement("div");
    actions.className = "photo-actions";
    const favorite = document.createElement("button");
    favorite.className = "card-action";
    favorite.type = "button";
    favorite.setAttribute("aria-label", isFavorite(photo.id) ? "Remove from favourites" : "Add to favourites");
    favorite.classList.toggle("is-favorite", isFavorite(photo.id));
    favorite.textContent = isFavorite(photo.id) ? "♥" : "♡";
    favorite.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleFavorite(photo);
      favorite.classList.toggle("is-favorite", isFavorite(photo.id));
      favorite.textContent = isFavorite(photo.id) ? "♥" : "♡";
      favorite.setAttribute("aria-label", isFavorite(photo.id) ? "Remove from favourites" : "Add to favourites");
    });
    const download = document.createElement("button");
    download.className = "card-action";
    download.type = "button";
    download.setAttribute("aria-label", "Download photo");
    download.textContent = "↓";
    download.addEventListener("click", (event) => {
      event.stopPropagation();
      downloadPhoto(photo);
    });
    actions.append(favorite, download);
    overlay.append(actions);
    card.append(openButton, overlay);
    return card;
  }

  function appendCards(photos, clear = false) {
    if (clear) elements.grid.replaceChildren();
    const existing = new Set(Array.from(elements.grid.querySelectorAll(".photo-card")).map((card) => card.dataset.photoId));
    for (const photo of photos) {
      if (!photo || !photo.id || existing.has(photo.id)) continue;
      existing.add(photo.id);
      elements.grid.append(makeCard(photo));
    }
  }

  function showSkeletons(count = 8, clear = true) {
    if (clear) elements.grid.replaceChildren();
    for (let index = 0; index < count; index += 1) {
      const skeleton = document.createElement("div");
      skeleton.className = "photo-card skeleton-card";
      skeleton.setAttribute("aria-hidden", "true");
      elements.grid.append(skeleton);
    }
  }

  function setGridBusy(busy) {
    elements.grid.setAttribute("aria-busy", String(busy));
    elements.loadMore.disabled = busy;
    elements.loadMore.textContent = busy ? "Loading…" : "Load more photos ↓";
  }

  function setHeading() {
    if (state.view === "favorites") {
      elements.sectionKicker.textContent = "Your collection";
      elements.heading.textContent = "Favourites";
      elements.count.textContent = `${state.photos.length} saved ${state.photos.length === 1 ? "photo" : "photos"}`;
    } else if (state.query) {
      elements.sectionKicker.textContent = "Search results";
      elements.heading.textContent = `Results for "${state.query}"`;
      elements.count.textContent = state.total === null ? `${state.photos.length} photos` : `${state.total.toLocaleString()} ${state.total === 1 ? "photo" : "photos"} found`;
    } else {
      elements.sectionKicker.textContent = "Explore";
      elements.heading.textContent = "Popular photos";
      elements.count.textContent = `${state.photos.length} popular photos on Unsplash`;
    }
  }

  function renderEmptyState() {
    const isFavorites = state.view === "favorites";
    elements.emptyState.hidden = state.photos.length > 0;
    if (state.photos.length > 0) return;
    elements.emptyTitle.textContent = isFavorites ? "No favourites yet" : state.query ? `No images found for '${state.query}'` : "No photos to show";
    elements.emptyCopy.textContent = isFavorites
      ? "Save photos with the heart button and they’ll be waiting here."
      : "Try another search or explore one of these ideas.";
    renderChips(elements.emptySuggestions, SUGGESTIONS.slice(0, 5), "empty");
    elements.emptySuggestions.hidden = isFavorites;
  }

  function renderPageControls() {
    const canLoad = state.view !== "favorites" && state.page < state.totalPages;
    elements.loadMoreArea.hidden = state.view === "favorites" || (state.photos.length === 0 && state.totalPages <= 1);
    elements.loadMore.hidden = !canLoad;
    elements.endMessage.hidden = canLoad || state.view === "favorites" || state.photos.length === 0;
  }

  /* ------------------------------ search and debounce ---------------------------- */
  async function loadPage(page, options = {}) {
    if (state.view === "favorites") return;
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    const requestId = ++state.requestId;
    const query = state.query;
    const orientation = state.orientation;
    state.retryAction = () => loadPage(page, options);
    clearError();
    setGridBusy(true);
    elements.emptySearch.hidden = true;
    elements.emptyState.hidden = true;
    if (options.initial) showSkeletons(8, true);
    else showSkeletons(4, false);
    try {
      const result = await getCachedPage(page, query, orientation, controller.signal);
      if (requestId !== state.requestId) return;
      state.page = page;
      state.totalPages = result.totalPages;
      state.total = result.total;
      if (options.initial) state.photos = result.photos.slice();
      else state.photos = state.photos.concat(result.photos.filter((photo) => !state.photos.some((existing) => existing.id === photo.id)));
      appendCards(result.photos, Boolean(options.initial));
      setHeading();
      renderEmptyState();
      renderPageControls();
      if (query && page === 1) addToHistory(query);
      if (!query && page === 1 && !location.hash) {
        // Keep the clean home URL when viewing popular photos.
      }
    } catch (error) {
      if (error.name === "AbortError" || requestId !== state.requestId) return;
      if (options.initial) {
        elements.grid.replaceChildren();
        state.photos = [];
      } else {
        elements.grid.querySelectorAll(".skeleton-card").forEach((item) => item.remove());
      }
      renderError(error);
    } finally {
      if (requestId === state.requestId) {
        setGridBusy(false);
        elements.grid.querySelectorAll(".skeleton-card").forEach((item) => item.remove());
      }
    }
  }

  function performSearch(rawQuery, options = {}) {
    const query = String(rawQuery || "").trim();
    if (state.controller) state.controller.abort();
    state.requestId += 1;
    state.backupResults = null;
    elements.backToResults.hidden = true;
    hideError();
    state.query = query;
    state.view = "results";
    state.page = 1;
    state.total = null;
    state.totalPages = 1;
    elements.searchInput.value = query;
    updateClearButton();
    elements.orientation.disabled = false;
    elements.infiniteToggle.disabled = false;
    updateHash(query);
    if (query.length < 3) {
      state.photos = [];
      elements.grid.replaceChildren();
      elements.loadMoreArea.hidden = true;
      elements.emptyState.hidden = true;
      elements.emptySearch.hidden = query.length > 0;
      elements.count.textContent = query ? "Keep typing to search." : "Discover something wonderful.";
      elements.heading.textContent = query ? "Search photos" : "Popular photos";
      elements.sectionKicker.textContent = query ? "Search" : "Explore";
      if (!query && options.allowPopular) {
        state.query = "";
        state.view = "popular";
        loadPage(1, { initial: true });
      }
      return;
    }
    elements.emptySearch.hidden = true;
    loadPage(1, { initial: true });
  }

  let debounceTimer = null;
  function scheduleSearch(query) {
    window.clearTimeout(debounceTimer);
    if (state.controller) state.controller.abort();
    state.requestId += 1;
    setGridBusy(false);
    elements.grid.querySelectorAll(".skeleton-card").forEach((item) => item.remove());
    if (String(query).trim().length < 3) {
      performSearch(query);
      return;
    }
    debounceTimer = window.setTimeout(() => performSearch(query), 600);
  }

  function updateClearButton() {
    elements.clearSearch.hidden = elements.searchInput.value.length === 0;
  }

  function updateHash(query) {
    const hash = query ? `#q=${encodeURIComponent(query)}` : "";
    if (location.hash !== hash) history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
  }

  function onOrientationChange() {
    state.orientation = elements.orientation.value;
    if (state.view === "favorites") return;
    window.clearTimeout(debounceTimer);
    if (elements.searchInput.value.trim().length >= 3) {
      performSearch(elements.searchInput.value);
      return;
    }
    if (state.query.length >= 3 || state.view === "popular") loadPage(1, { initial: true });
  }

  /* ---------------------------------- lightbox ---------------------------------- */
  function getCurrentPhotoIndex() {
    return state.photos.findIndex((photo) => photo.id === state.activePhotoId);
  }

  function openLightbox(photo, trigger) {
    state.activePhotoId = photo.id;
    state.returnFocus = trigger || document.activeElement;
    elements.lightbox.hidden = false;
    elements.lightbox.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    renderLightboxPhoto(photo);
    elements.lightboxClose.focus();
  }

  function renderLightboxPhoto(photo) {
    elements.lightboxImage.hidden = true;
    elements.lightboxImage.removeAttribute("src");
    elements.lightboxSpinner.hidden = false;
    elements.lightboxImage.alt = photo.alt_description || photo.description || "Photo from Unsplash";
    elements.lightboxImage.onload = () => {
      elements.lightboxSpinner.hidden = true;
      elements.lightboxImage.hidden = false;
    };
    elements.lightboxImage.onerror = () => {
      elements.lightboxSpinner.hidden = true;
      showToast("This image couldn't be loaded.");
    };
    elements.lightboxImage.src = photo.urls && photo.urls.regular ? photo.urls.regular : "";
    elements.lightboxDescription.textContent = photo.description || photo.alt_description || "A photo shared on Unsplash.";
    elements.lightboxAttribution.replaceChildren(makeAttribution(photo.user, ""));
    elements.lightboxSize.textContent = `${Number(photo.width) || "—"} × ${Number(photo.height) || "—"} px`;
    elements.viewUnsplash.href = addUtm(photo.links && photo.links.html);
    updateLightboxFavorite();
    const index = getCurrentPhotoIndex();
    elements.lightboxCounter.textContent = `${index + 1} / ${state.photos.length}`;
    elements.lightboxPrev.disabled = index <= 0;
    elements.lightboxNext.disabled = index < 0 || index >= state.photos.length - 1;
    elements.lightboxPrev.hidden = state.photos.length < 2;
    elements.lightboxNext.hidden = state.photos.length < 2;
  }

  function closeLightbox() {
    if (elements.lightbox.hidden) return;
    const focusTarget = state.returnFocus && document.contains(state.returnFocus)
      ? state.returnFocus
      : (elements.backToResults.hidden ? elements.favoritesView : elements.backToResults);
    if (focusTarget && !elements.lightbox.contains(focusTarget)) focusTarget.focus();
    elements.lightbox.hidden = true;
    elements.lightbox.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
  }

  function moveLightbox(direction) {
    const next = state.photos[getCurrentPhotoIndex() + direction];
    if (!next) return;
    state.activePhotoId = next.id;
    renderLightboxPhoto(next);
  }

  function updateLightboxFavorite() {
    const favorite = isFavorite(state.activePhotoId);
    elements.lightboxFavorite.classList.toggle("is-favorite", favorite);
    elements.lightboxFavorite.textContent = favorite ? "♥" : "♡";
    elements.lightboxFavorite.setAttribute("aria-label", favorite ? "Remove from favourites" : "Add to favourites");
  }

  function trapFocus(event) {
    if (event.key !== "Tab" || elements.lightbox.hidden) return;
    const focusable = Array.from(elements.lightbox.querySelectorAll('button:not([disabled]):not([hidden]), a[href]:not([hidden])'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* --------------------------------- favourites --------------------------------- */
  function isFavorite(id) {
    return state.favorites.some((photo) => photo.id === id);
  }

  function persistFavorites() {
    try {
      localStorage.setItem(FAVORITES_STORAGE, JSON.stringify(state.favorites));
    } catch (error) {
      console.error("Could not save favourites.", error);
      showToast("Your favourites couldn't be saved in this browser.");
    }
    elements.favoritesCount.textContent = String(state.favorites.length);
  }

  function toggleFavorite(photo) {
    if (isFavorite(photo.id)) {
      state.favorites = state.favorites.filter((saved) => saved.id !== photo.id);
      showToast("Removed from favourites.");
      if (state.view === "favorites") {
        state.photos = state.favorites.slice();
        appendCards(state.photos, true);
        setHeading();
        renderEmptyState();
        renderPageControls();
        if (state.activePhotoId === photo.id && !elements.lightbox.hidden) closeLightbox();
      }
    } else {
      state.favorites.unshift(photo);
      showToast("Added to favourites.");
    }
    persistFavorites();
    updateLightboxFavorite();
  }

  function showFavorites() {
    if (state.view === "favorites") return;
    window.clearTimeout(debounceTimer);
    if (state.controller) state.controller.abort();
    state.requestId += 1;
    setGridBusy(false);
    state.backupResults = {
      photos: state.photos.slice(),
      query: state.query,
      orientation: state.orientation,
      page: state.page,
      totalPages: state.totalPages,
      total: state.total,
      view: state.view
    };
    state.view = "favorites";
    state.query = "";
    state.photos = state.favorites.slice();
    elements.searchInput.value = "";
    updateClearButton();
    elements.emptySearch.hidden = true;
    elements.loadMoreArea.hidden = true;
    elements.orientation.disabled = true;
    elements.infiniteToggle.disabled = true;
    elements.backToResults.hidden = false;
    elements.heading.textContent = "Favourites";
    elements.sectionKicker.textContent = "Your collection";
    elements.count.textContent = `${state.photos.length} saved ${state.photos.length === 1 ? "photo" : "photos"}`;
    appendCards(state.photos, true);
    renderEmptyState();
    updateHash("");
  }

  function backToResults() {
    if (!state.backupResults) {
      state.view = "popular";
      state.query = "";
      state.orientation = "";
      state.page = 1;
      state.totalPages = 1;
      state.total = null;
      elements.orientation.value = "";
      loadPage(1, { initial: true });
      return;
    }
    const saved = state.backupResults;
    state.photos = saved.photos;
    state.query = saved.query;
    state.orientation = saved.orientation;
    state.page = saved.page;
    state.totalPages = saved.totalPages;
    state.total = saved.total;
    state.view = saved.view;
    state.backupResults = null;
    elements.searchInput.value = state.query;
    elements.orientation.value = state.orientation;
    elements.orientation.disabled = false;
    elements.infiniteToggle.disabled = false;
    elements.backToResults.hidden = true;
    updateClearButton();
    updateHash(state.query);
    appendCards(state.photos, true);
    setHeading();
    renderEmptyState();
    renderPageControls();
  }

  /* ---------------------------------- history ----------------------------------- */
  function addToHistory(query) {
    const normalized = query.trim();
    state.history = [normalized, ...state.history.filter((item) => item.toLowerCase() !== normalized.toLowerCase())].slice(0, 6);
    try {
      localStorage.setItem(HISTORY_STORAGE, JSON.stringify(state.history));
    } catch (error) {
      console.warn("Could not save recent searches.", error);
    }
    renderHistory();
  }

  function renderChips(container, values, className) {
    container.replaceChildren();
    for (const value of values) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = value;
      button.addEventListener("click", () => {
        elements.searchInput.value = value;
        updateClearButton();
        performSearch(value);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
      if (className) button.dataset.chipType = className;
      container.append(button);
    }
  }

  function renderHistory() {
    elements.historySection.hidden = state.history.length === 0;
    renderChips(elements.historyChips, state.history);
  }

  function clearHistory() {
    state.history = [];
    try {
      localStorage.removeItem(HISTORY_STORAGE);
    } catch (error) {
      console.warn("Could not clear recent searches.", error);
    }
    renderHistory();
  }

  /* ----------------------------------- errors ----------------------------------- */
  function clearError() {
    elements.errorBanner.hidden = true;
  }

  function hideError() {
    clearError();
    state.retryAction = null;
  }

  function renderError(error) {
    let message;
    if (error.message === "setup") {
      message = "Add your Unsplash Access Key to connect and search photos.";
    } else if (!navigator.onLine || error.message === "offline") {
      message = "No internet connection. Check your connection and try again.";
    } else if (error.status === 401) {
      message = "Your Unsplash Access Key is missing or invalid. Check config.js.";
    } else if (error.status === 403 || error.status === 429) {
      message = "Rate limit reached (50 requests per hour). Please wait and try again later.";
    } else if (error.status >= 500) {
      message = "Unsplash is having trouble right now. Please try again in a moment.";
    } else if (error.status) {
      message = `Unsplash couldn't complete your request (error ${error.status}). Please try again.`;
    } else {
      message = "We couldn't load the photos. Check your connection and try again.";
    }
    elements.errorMessage.textContent = message;
    elements.errorBanner.hidden = false;
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.hidden = false;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => { elements.toast.hidden = true; }, 2800);
  }

  /* ------------------------------------- theme ---------------------------------- */
  function applyTheme(theme) {
    const dark = theme === "dark";
    document.body.classList.toggle("dark-mode", dark);
    elements.themeToggle.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    elements.themeToggle.querySelector("span").textContent = dark ? "☀" : "☾";
  }

  function toggleTheme() {
    const dark = !document.body.classList.contains("dark-mode");
    applyTheme(dark ? "dark" : "light");
    try {
      localStorage.setItem(THEME_STORAGE, dark ? "dark" : "light");
    } catch (error) {
      console.warn("Could not save the selected theme.", error);
    }
  }

  /* ---------------------------------- downloads --------------------------------- */
  async function downloadPhoto(photo) {
    const key = getAccessKey();
    if (!key) {
      elements.setupBanner.hidden = false;
      showToast("Add your Unsplash Access Key before downloading.");
      return;
    }
    const downloadLocation = photo.links && photo.links.download_location;
    const imageUrl = photo.urls && (photo.urls.full || photo.urls.regular);
    if (!downloadLocation || !imageUrl) {
      showToast("This photo can't be downloaded right now.");
      return;
    }
    let registration;
    try {
      registration = await fetch(downloadLocation, {
        headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" }
      });
      updateRateLimit(registration.headers.get("X-Ratelimit-Remaining"));
      if (!registration.ok) throw makeApiError(registration.status);
    } catch (error) {
      renderError(error);
      return;
    }
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) throw new Error("image-fetch");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `unsplash-${photo.id}.jpg`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast("Your download is ready.");
    } catch (error) {
      if (error.status === 401 || error.status === 403 || error.status === 429) {
        renderError(error);
        return;
      }
      if (imageUrl) {
        window.open(imageUrl, "_blank", "noopener,noreferrer");
        showToast("Opened the photo in a new tab to download.");
      } else {
        renderError(error);
      }
    }
  }

  async function copyPhotoLink() {
    const photo = state.photos.find((item) => item.id === state.activePhotoId);
    if (!photo || !photo.links || !photo.links.html) return;
    try {
      await navigator.clipboard.writeText(addUtm(photo.links.html));
      showToast("Photo link copied.");
    } catch (error) {
      console.warn("Clipboard access was unavailable.", error);
      showToast("Couldn't copy the link. Open the photo on Unsplash instead.");
    }
  }

  /* -------------------------------- event listeners ------------------------------ */
  function setupObserver() {
    if (state.observer) state.observer.disconnect();
    if (!("IntersectionObserver" in window)) return;
    state.observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && elements.infiniteToggle.checked &&
          !elements.loadMoreArea.hidden && !elements.loadMore.hidden && !elements.loadMore.disabled) {
        loadPage(state.page + 1);
      }
    }, { rootMargin: "250px" });
    state.observer.observe(elements.sentinel);
  }

  function addEventListeners() {
    renderChips(elements.suggestions, SUGGESTIONS);
    elements.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      window.clearTimeout(debounceTimer);
      const query = elements.searchInput.value.trim();
      if (!query) {
        performSearch("");
        return;
      }
      performSearch(query);
    });
    elements.searchInput.addEventListener("input", () => {
      updateClearButton();
      if (state.view === "favorites") {
        state.view = "results";
        state.backupResults = null;
        elements.backToResults.hidden = true;
        elements.orientation.disabled = false;
        elements.infiniteToggle.disabled = false;
      }
      scheduleSearch(elements.searchInput.value);
    });
    elements.clearSearch.addEventListener("click", () => {
      window.clearTimeout(debounceTimer);
      elements.searchInput.value = "";
      updateClearButton();
      performSearch("", { allowPopular: true });
      elements.searchInput.focus();
    });
    elements.orientation.addEventListener("change", onOrientationChange);
    elements.loadMore.addEventListener("click", () => loadPage(state.page + 1));
    elements.infiniteToggle.addEventListener("change", setupObserver);
    elements.favoritesView.addEventListener("click", showFavorites);
    elements.backToResults.addEventListener("click", backToResults);
    elements.clearHistory.addEventListener("click", clearHistory);
    elements.retryButton.addEventListener("click", () => {
      if (typeof state.retryAction === "function") state.retryAction();
    });
    elements.dismissError.addEventListener("click", clearError);
    elements.keyForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const key = elements.keyInput.value.trim();
      if (!key || PLACEHOLDER_KEYS.has(key)) {
        elements.keyInput.setCustomValidity("Paste a valid Unsplash Access Key.");
        elements.keyInput.reportValidity();
        return;
      }
      elements.keyInput.setCustomValidity("");
      try {
        localStorage.setItem(KEY_STORAGE, key);
        state.cache.clear();
        elements.setupBanner.hidden = true;
        showToast("Access Key saved in this browser.");
        if (state.query.length >= 3) loadPage(1, { initial: true });
        else loadPage(1, { initial: true });
      } catch (error) {
        console.error("Could not save the Access Key.", error);
        showToast("Couldn't save the key. Check your browser storage settings.");
      }
    });
    elements.lightboxClose.addEventListener("click", closeLightbox);
    elements.lightbox.addEventListener("click", (event) => {
      if (event.target === elements.lightbox) closeLightbox();
    });
    elements.lightboxPrev.addEventListener("click", () => moveLightbox(-1));
    elements.lightboxNext.addEventListener("click", () => moveLightbox(1));
    elements.lightboxFavorite.addEventListener("click", () => {
      const photo = state.photos.find((item) => item.id === state.activePhotoId);
      if (photo) toggleFavorite(photo);
    });
    elements.lightboxDownload.addEventListener("click", () => {
      const photo = state.photos.find((item) => item.id === state.activePhotoId);
      if (photo) downloadPhoto(photo);
    });
    elements.copyLink.addEventListener("click", copyPhotoLink);
    document.addEventListener("keydown", (event) => {
      if (elements.lightbox.hidden) return;
      trapFocus(event);
      if (event.key === "Escape") closeLightbox();
      if (event.key === "ArrowLeft") moveLightbox(-1);
      if (event.key === "ArrowRight") moveLightbox(1);
    });
    window.addEventListener("online", () => {
      elements.offlineBanner.hidden = true;
      if (elements.errorBanner.hidden && state.query.length >= 3) showToast("You're back online.");
    });
    window.addEventListener("offline", () => { elements.offlineBanner.hidden = false; });
    window.addEventListener("scroll", () => { elements.backToTop.hidden = window.scrollY < 480; }, { passive: true });
    elements.backToTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    elements.themeToggle.addEventListener("click", toggleTheme);
    window.addEventListener("hashchange", () => {
      const match = location.hash.match(/^#q=(.*)$/);
      if (!match) return;
      let query = "";
      try { query = decodeURIComponent(match[1]); } catch (error) { console.warn("Ignoring an invalid search URL.", error); }
      if (query && query !== state.query) performSearch(query);
    });
    setupObserver();
  }

  /* ----------------------------------- startup ---------------------------------- */
  function initialize() {
    elements.favoritesCount.textContent = String(state.favorites.length);
    renderHistory();
    let savedTheme = "";
    try {
      savedTheme = localStorage.getItem(THEME_STORAGE) || "";
    } catch (error) {
      console.warn("Could not read the selected theme.", error);
    }
    applyTheme(savedTheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    elements.offlineBanner.hidden = navigator.onLine;
    state.orientation = elements.orientation.value;
    const hashMatch = location.hash.match(/^#q=(.*)$/);
    if (hashMatch) {
      try {
        const query = decodeURIComponent(hashMatch[1]);
        elements.searchInput.value = query;
        updateClearButton();
        if (query.trim().length >= 3) {
          performSearch(query);
          return;
        }
      } catch (error) {
        console.warn("Ignoring an invalid search URL.", error);
      }
    }
    if (!getAccessKey()) elements.setupBanner.hidden = false;
    loadPage(1, { initial: true });
  }

  addEventListeners();
  initialize();
})();
