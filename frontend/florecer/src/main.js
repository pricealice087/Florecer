import "./style.css";

const API_URL = "http://localhost:8000/transcript";
const app = document.querySelector("#app");

let player = null;
let lines = [];
let activeIndex = -1;
let syncTimer = null;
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
  document.title = "Florecer";

  app.innerHTML = `
    <div class="home">
      <header class="home__header">
        <a class="home__logo" href="/" data-home>
          <span class="home__logo-dot"></span>Florecer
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

  try {
    const data = await fetchTranscript(url);
    if (token !== requestId) return;

    const sorted = (data.lines || []).slice().sort((a, b) => a.start - b.start);
    if (!sorted.length) throw new Error("This video has no Spanish transcript.");

    renderPlayer(data.videoId, sorted, token);
  } catch (error) {
    if (token !== requestId) return;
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
function renderPlayer(videoId, transcriptLines, token) {
  lines = transcriptLines;
  activeIndex = -1;

  app.innerHTML = `
    <div class="player">
      <header class="player__header">
        <a class="home__logo" href="/" data-home>
          <span class="home__logo-dot"></span>Florecer
        </a>
      </header>
      <main class="player__main">
        <section class="player__left">
          <div>
            <h1 class="player__title" id="videoTitle">Loading video…</h1>
            <div class="player__meta" id="meta"></div>
          </div>
          <div class="video"><div id="yt"></div></div>
          <div class="card subtitle">
            <div class="subtitle__words" id="words"></div>
            <div class="controls">
              <button type="button" class="btn" data-action="prev">← Previous line</button>
              <button type="button" class="btn" data-action="replay">Replay line</button>
              <button type="button" class="btn btn--dark" data-action="next">Next line →</button>
            </div>
          </div>
        </section>
        <aside class="player__side">
          <div class="card transcript">
            <div class="label">Transcript</div>
            <div class="transcript__lines" id="lines"></div>
          </div>
        </aside>
      </main>
    </div>
  `;

  const linesEl = app.querySelector("#lines");
  linesEl.replaceChildren(
    ...lines.map((line, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "line";
      button.dataset.index = i;

      const time = document.createElement("span");
      time.className = "line__time";
      time.textContent = formatTime(line.start);

      const text = document.createElement("span");
      text.className = "line__text";
      text.textContent = line.text;

      button.append(time, text);
      return button;
    })
  );

  linesEl.addEventListener("click", (e) => {
    const line = e.target.closest(".line");
    if (line) seekToLine(Number(line.dataset.index));
  });

  app.querySelector(".controls").addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "prev") seekToLine(Math.max(0, activeIndex - 1));
    if (action === "replay") seekToLine(Math.max(0, activeIndex));
    if (action === "next") seekToLine(Math.min(lines.length - 1, activeIndex + 1));
  });

  setActiveLine(-1);
  loadVideo(videoId, token);
}

function setActiveLine(index) {
  const lineEls = app.querySelector("#lines")?.children;
  if (!lineEls) return;

  if (activeIndex >= 0 && lineEls[activeIndex]) {
    lineEls[activeIndex].classList.remove("is-active");
  }
  activeIndex = index;

  const shown = Math.max(index, 0);
  app.querySelector("#meta").textContent =
    `Spanish subtitles · Line ${shown + 1} of ${lines.length}`;

  const text = index >= 0 ? lines[index].text : "";
  app.querySelector("#words").replaceChildren(
    ...text
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => {
        const outer = document.createElement("span");
        outer.className = "word";
        const inner = document.createElement("span");
        inner.className = "word__btn";
        inner.textContent = word;
        outer.append(inner);
        return outer;
      })
  );

  if (index < 0) return;

  const el = lineEls[index];
  el.classList.add("is-active");

  // Scroll only the transcript list, not the whole page.
  const list = el.parentElement;
  list.scrollTo({
    top: el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2,
    behavior: "smooth",
  });
}

function seekToLine(index) {
  if (!player || typeof player.seekTo !== "function" || !lines[index]) return;
  player.seekTo(lines[index].start, true);
  player.playVideo();
  setActiveLine(index);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// --- YouTube IFrame API --------------------------------------------------
let ytApiPromise = null;
function loadYouTubeApi() {
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

async function loadVideo(videoId, token) {
  const YT = await loadYouTubeApi();
  if (token !== requestId) return; // user left the page while the API loaded

  player = new YT.Player("yt", {
    videoId,
    playerVars: { playsinline: 1, rel: 0 },
    events: {
      onReady: (e) => {
        const title = e.target.getVideoData?.().title;
        if (title) {
          app.querySelector("#videoTitle").textContent = title;
          document.title = `${title} · Florecer`;
        }
      },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.PLAYING) startSync();
        else {
          stopSync();
          syncTranscript(); // keep the highlight right after seeking while paused
        }
      },
    },
  });
}

function teardownPlayer() {
  stopSync();
  if (player && typeof player.destroy === "function") player.destroy();
  player = null;
}

// --- Transcript sync -----------------------------------------------------
function startSync() {
  stopSync();
  syncTimer = setInterval(syncTranscript, 200);
}

function stopSync() {
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = null;
}

// Index of the last line whose start <= t (binary search; lines are sorted).
function findLineIndex(t) {
  let lo = 0;
  let hi = lines.length - 1;
  let result = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

function syncTranscript() {
  if (!player || typeof player.getCurrentTime !== "function") return;
  const index = findLineIndex(player.getCurrentTime());
  if (index !== activeIndex) setActiveLine(index);
}

route();
