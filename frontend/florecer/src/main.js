import "./style.css";
import { createHeader } from "./header.js";
import { createPlayer } from "./player.js";

const API_BASE = "http://localhost:8000";
const API_URL = `${API_BASE}/transcript`;
const app = document.querySelector("#app");

let player = null; // the createPlayer() instance, when the player page is shown
let header = null; // player-page header (search form), when shown
let currentUrl = "";
let requestId = 0; // ignores responses from requests that are no longer current

// --- Routing -------------------------------------------------------------
// "/" shows the home page; "/?url=<youtube link>" loads that video
function route() {
  const url = new URLSearchParams(location.search).get("url");
  renderHome({ url: url || "" });
  if (url) start(url);
}

function navigateHome() {
  history.pushState({}, "", "/");
  route();
}

window.addEventListener("popstate", route);

app.addEventListener("click", (e) => {
  const homeLink = e.target.closest("[data-home]");
  if (homeLink) {
    e.preventDefault();
    navigateHome();
  }
});

// --- Home ----------------------------------------------------------------
function renderHome({ url = "", error = "" } = {}) {
  requestId++;
  teardownPlayer();
  header = null;
  document.title = "Florecer";

  app.innerHTML = `
    <div class="home">
      <header class="app-header app-header--home">
        <a class="logo" href="/" data-home aria-label="Florecer home">
          <span class="logo__mark" aria-hidden="true">🌸</span>
          <span class="logo__word">Florecer</span>
        </a>
      </header>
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
  teardownPlayer();

  header = createHeader({
    url: currentUrl,
    onHome: navigateHome,
    onLoad: (value) => {
      history.pushState({}, "", "/?url=" + encodeURIComponent(value));
      start(value);
    },
  });
  player = createPlayer({ videoId, lines, apiBase: API_BASE });
  player.element.prepend(header.element);
  app.replaceChildren(player.element);
}

function teardownPlayer() {
  player?.destroy();
  player = null;
}

route();
