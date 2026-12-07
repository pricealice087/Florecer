import "./style.css";
import { createHeader } from "./header.js";
import { createPlayer } from "./player.js";
import { createWordsPage, createHistoryPage } from "./pages.js";

const API_BASE = "http://localhost:8000";
const API_URL = `${API_BASE}/transcript`;
const app = document.querySelector("#app");

let player = null; // the createPlayer() instance, when the player page is shown
let page = null; // the My Words / History page instance, when shown
let header = null; // header with the "Load Video" form, when shown (player, My Words, History)
let currentUrl = "";
let requestId = 0; // ignores responses from requests that are no longer current

// --- Routing -------------------------------------------------------------
// "/"         home page
// "/?url=..." loads that YouTube video in the player
// "/words"    My Words
// "/history"  History
function route() {
  if (location.pathname === "/words") return renderListPage("/words", createWordsPage, "My Words");
  if (location.pathname === "/history") return renderListPage("/history", createHistoryPage, "History");

  const url = new URLSearchParams(location.search).get("url");
  renderHome({ url: url || "" });
  if (url) start(url);
}

function navigate(href) {
  history.pushState({}, "", href);
  route();
  window.scrollTo(0, 0);
}

window.addEventListener("popstate", route);

// Any link marked data-nav is handled in the app instead of reloading the page.
app.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-nav]");
  if (!link) return;
  // Let ctrl/cmd/shift-click open a new tab or window as usual.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  navigate(link.getAttribute("href"));
});

// Load a video from a header form: go to the player route for that link.
function loadFromHeader(value) {
  history.pushState({}, "", "/?url=" + encodeURIComponent(value));
  start(value);
}

function teardown() {
  requestId++;
  teardownPlayer();
  page?.destroy();
  page = null;
  header = null;
}

// --- My Words / History ----------------------------------------------------
function renderListPage(path, createPage, title) {
  teardown();
  document.title = `${title} · Florecer`;

  header = createHeader({ onLoad: loadFromHeader, active: path });
  page = createPage({ apiBase: API_BASE });

  const wrapper = document.createElement("div");
  wrapper.className = "list-shell";
  wrapper.append(header.element, page.element);
  app.replaceChildren(wrapper);
}

// --- Home ----------------------------------------------------------------
function renderHome({ url = "", error = "" } = {}) {
  teardown();
  document.title = "Florecer";

  app.innerHTML = `
    <div class="home">
      <main class="home__main">
        <div class="home__intro">
          <h1 class="home__title">Practice Spanish from any YouTube video</h1>
          <p class="home__lead">
            Paste a link, watch with Spanish subtitles, and click any word to see what it means.
          </p>
        </div>
        <form class="home__form" novalidate>
          <label for="video-url" class="visually-hidden">YouTube video URL</label>
          <input
            id="video-url"
            class="home__input"
            type="url"
            placeholder="Paste a YouTube link here"
            autocomplete="off"
          />
          <button class="home__button" type="submit">Start learning</button>
          <p class="home__error" role="alert"></p>
        </form>
      </main>
    </div>
  `;

  // Home has its own big form, so its header is just the logo and nav.
  app.querySelector(".home").prepend(createHeader({ form: false, variant: "home" }).element);

  const form = app.querySelector(".home__form");
  const input = app.querySelector("#video-url");
  input.value = url;
  app.querySelector(".home__error").textContent = error;

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) {
      app.querySelector(".home__error").textContent = "Paste a YouTube link first.";
      return;
    }
    history.pushState({}, "", "/?url=" + encodeURIComponent(value));
    start(value);
  });
}

function setHomeLoading(loading) {
  const button = app.querySelector(".home__button");
  if (!button) return;
  button.disabled = loading;
  button.textContent = loading ? "Loading…" : "Start learning";
  if (loading) app.querySelector(".home__error").textContent = "";
}

async function start(url) {
  const token = ++requestId;
  setHomeLoading(true);
  header?.setLoading(true);

  try {
    const data = await fetchTranscript(url);
    if (token !== requestId) return;

    const sorted = (data.lines || []).slice().sort((a, b) => a.start - b.start);
    if (!sorted.length) throw new Error("This video has no Spanish transcript.");

    currentUrl = url;
    renderPlayer(data.videoId, sorted);
  } catch (error) {
    if (token !== requestId) return;
    if (header) {
      // Loaded from the player header: keep the current video, show the error there.
      header.setLoading(false);
      header.setError(error.message);
      return;
    }
    renderHome({ url, error: error.message });
  }
}

async function fetchTranscript(url) {
  let response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new Error("Couldn't reach the server. Is the backend running on port 8000?");
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // keep the generic message
    }
    throw new Error(message);
  }

  return response.json();
}

// --- Player --------------------------------------------------------------
function renderPlayer(videoId, lines) {
  teardown();

  header = createHeader({ url: currentUrl, onLoad: loadFromHeader });
  player = createPlayer({ videoId, lines, apiBase: API_BASE });
  player.element.prepend(header.element);
  app.replaceChildren(player.element);
}

function teardownPlayer() {
  player?.destroy();
  player = null;
}

route();
