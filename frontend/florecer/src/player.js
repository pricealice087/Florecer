// Video player page: the YouTube video, the current subtitle line, line
// controls, a word card (definition / explain in context), and a transcript
// that follows the video.
//
//   const player = createPlayer({ videoId, lines, apiBase });
//   container.append(player.element);
//   ...
//   player.destroy(); // before removing it from the page
//
// `lines` is the backend's transcript: [{ text, start, duration }], in seconds.
// `apiBase` is the backend's URL, used for /translate, /define and /translate_line.
export function createPlayer({ videoId, lines: transcriptLines, apiBase }) {
  const lines = transcriptLines.slice().sort((a, b) => a.start - b.start);
  let ytPlayer = null;
  let activeIndex = -1;
  let syncTimer = null;
  let destroyed = false;

  const element = document.createElement("div");
  element.className = "player";
  element.innerHTML = `
    <main class="player__main">
      <div class="player__head">
        <h1 class="player__title">Loading video…</h1>
        <div class="player__meta"></div>
      </div>
      <section class="player__left">
        <div class="video"><div class="video__mount"></div></div>
        <div class="card subtitle">
          <div class="subtitle__words"></div>
          <div class="controls">
            <button type="button" class="btn" data-action="prev">← Previous line</button>
            <button type="button" class="btn" data-action="replay">Replay line</button>
            <button type="button" class="btn btn--dark" data-action="next">Next line →</button>
          </div>
        </div>
      </section>
      <aside class="player__side">
        <div class="card wordcard" aria-live="polite"></div>
        <div class="card transcript">
          <div class="label">Transcript</div>
          <div class="transcript__lines"></div>
        </div>
      </aside>
    </main>
  `;

  const titleEl = element.querySelector(".player__title");
  const metaEl = element.querySelector(".player__meta");
  const mountEl = element.querySelector(".video__mount");
  const wordsEl = element.querySelector(".subtitle__words");
  const cardEl = element.querySelector(".wordcard");
  const linesEl = element.querySelector(".transcript__lines");

  const post = (path, payload) => cachedPost(apiBase + path, payload);

  // --- Transcript list ---------------------------------------------------
  linesEl.replaceChildren(
    ...lines.map((line, i) => {
      const button = el("button", "line");
      button.type = "button";
      button.dataset.index = i;
      button.append(el("span", "line__time", formatTime(line.start)), el("span", "line__text", line.text));
      return button;
    })
  );

  linesEl.addEventListener("click", (e) => {
    const line = e.target.closest(".line");
    if (line) seekToLine(Number(line.dataset.index));
  });

  element.querySelector(".controls").addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "prev") seekToLine(Math.max(0, activeIndex - 1));
    if (action === "replay") seekToLine(Math.max(0, activeIndex));
    if (action === "next") seekToLine(Math.min(lines.length - 1, activeIndex + 1));
  });

  // --- Subtitle words: hover to translate, click for the word card ---------
  wordsEl.addEventListener("mouseover", (e) => showWordTip(e.target.closest(".word__btn")));
  wordsEl.addEventListener("focusin", (e) => showWordTip(e.target.closest(".word__btn")));
  wordsEl.addEventListener("mouseout", (e) => {
    if (!e.relatedTarget?.closest?.(".word")) hideWordTip();
  });
  wordsEl.addEventListener("focusout", hideWordTip);
  wordsEl.addEventListener("click", (e) => {
    const wordBtn = e.target.closest(".word__btn");
    if (wordBtn) pickWord(wordBtn);
  });
  wordsEl.addEventListener("keydown", (e) => {
    const wordBtn = e.target.closest(".word__btn");
    if (wordBtn && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      pickWord(wordBtn);
    }
  });

  // --- Current line --------------------------------------------------------
  function setActiveLine(index) {
    const lineEls = linesEl.children;
    if (activeIndex >= 0 && lineEls[activeIndex]) {
      lineEls[activeIndex].classList.remove("is-active");
    }
    activeIndex = index;

    metaEl.textContent = `Spanish subtitles · Line ${Math.max(index, 0) + 1} of ${lines.length}`;

    hideWordTip();
    const text = index >= 0 ? lines[index].text : "";
    wordsEl.replaceChildren(
      ...text
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => {
          const outer = el("span", "word");
          const inner = el("span", "word__btn", word);
          inner.tabIndex = 0; // keyboard users can focus a word to translate it
          outer.append(inner);
          return outer;
        })
    );

    if (index < 0) return;

    const lineEl = lineEls[index];
    lineEl.classList.add("is-active");

    // Scroll only the transcript list, not the whole page.
    linesEl.scrollTo({
      top: lineEl.offsetTop - linesEl.clientHeight / 2 + lineEl.clientHeight / 2,
      behavior: "smooth",
    });
  }

  function seekToLine(index) {
    if (!ytPlayer || typeof ytPlayer.seekTo !== "function" || !lines[index]) return;
    ytPlayer.seekTo(lines[index].start, true);
    ytPlayer.playVideo();
    setActiveLine(index);
  }

  // --- Hover translation tooltip -------------------------------------------
  let tipWord = null; // the .word__btn whose tooltip is showing

  function showWordTip(wordBtn) {
    if (!wordBtn || wordBtn === tipWord) return;
    hideWordTip();

    const word = cleanWord(wordBtn.textContent);
    const line = lines[activeIndex]?.text;
    if (!word || !line) return;

    tipWord = wordBtn;
    const tip = el("span", "word__tip", "…");
    tip.setAttribute("role", "tooltip");
    wordBtn.parentElement.append(tip);

    post("/translate", { line, target_word: word })
      .then((body) => { tip.textContent = body.translated_word; })
      .catch((error) => {
        tip.textContent = error.message;
        tip.classList.add("word__tip--error");
      });
  }

  function hideWordTip() {
    tipWord?.parentElement?.querySelector(".word__tip")?.remove();
    tipWord = null;
  }

  // --- Word card: definition / explain in context ----------------------------
  let cardToken = 0; // ignores responses for a word that is no longer selected
  let picked = null; // { word, line }

  function setCard(...children) {
    cardEl.replaceChildren(...children);
  }

  function renderCardEmpty() {
    setCard(
      el("div", "label", "Word"),
      el("p", "wordcard__empty", "Click any word in the subtitle for its definition.")
    );
  }

  function renderCardLoading(label, heading) {
    setCard(el("div", "label", label), heading, el("div", "wordcard__loading", "Thinking…"));
  }

  function renderCardError(label, heading, message, retry) {
    const button = el("button", "wordcard__retry", "Try again");
    button.type = "button";
    button.addEventListener("click", retry);
    setCard(el("div", "label", label), heading, el("p", "wordcard__error", message), button);
  }

  function pickWord(wordBtn) {
    const word = cleanWord(wordBtn.textContent);
    const line = lines[activeIndex]?.text;
    if (!word || !line) return;

    wordsEl.querySelectorAll(".word__btn.is-picked").forEach((b) => b.classList.remove("is-picked"));
    wordBtn.classList.add("is-picked");
    picked = { word, line };
    showDefinition();
  }

  function showDefinition() {
    const { word, line } = picked;
    const token = ++cardToken;
    renderCardLoading("Word", el("div", "wordcard__es", word));

    post("/define", { line, target_word: word })
      .then(({ translation, definition }) => {
        saveWord({ word, translation, definition, line, video_id: videoId });
        if (token !== cardToken) return;
        const ask = el("button", "wordcard__ask", "Explain in Context");
        ask.type = "button";
        ask.addEventListener("click", showLineExplanation);
        const head = el("div");
        head.append(el("div", "wordcard__es", word), el("div", "wordcard__en", translation));
        setCard(el("div", "label", "Word"), head, el("p", "wordcard__note", definition), ask);
      })
      .catch((error) => {
        if (token !== cardToken) return;
        renderCardError("Word", el("div", "wordcard__es", word), error.message, showDefinition);
      });
  }

  function showLineExplanation() {
    const { line } = picked;
    const token = ++cardToken;
    const quote = () => el("div", "wordcard__line", `“${line}”`);
    renderCardLoading("In context", quote());

    post("/translate_line", { line })
      .then(({ translated_line, explanation }) => {
        if (token !== cardToken) return;
        setCard(
          el("div", "label", "In context"),
          quote(),
          el("div", "wordcard__en", translated_line),
          el("p", "wordcard__note", explanation)
        );
      })
      .catch((error) => {
        if (token !== cardToken) return;
        renderCardError("In context", quote(), error.message, showLineExplanation);
      });
  }

  // Record the click in the backend's saved-words database. Not cached, so
  // every click counts. Saving is best-effort: a failure shouldn't disturb the card.
  function saveWord(entry) {
    saveToBackend("/words", entry);
  }

  // Best-effort POST for history/records: failures are ignored.
  function saveToBackend(path, payload) {
    fetch(apiBase + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  // --- Sync with the video -------------------------------------------------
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
    if (!ytPlayer || typeof ytPlayer.getCurrentTime !== "function") return;
    const index = findLineIndex(ytPlayer.getCurrentTime());
    if (index !== activeIndex) setActiveLine(index);
  }

  // --- YouTube player ------------------------------------------------------
  loadYouTubeApi().then((YT) => {
    if (destroyed) return; // removed from the page while the API loaded

    ytPlayer = new YT.Player(mountEl, {
      videoId,
      playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: (e) => {
          const title = e.target.getVideoData?.().title;
          if (title) {
            titleEl.textContent = title;
            document.title = `${title} · Florecer`;
          }
          saveToBackend("/videos", { video_id: videoId, title: title || "" });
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
  });

  renderCardEmpty();
  setActiveLine(-1);

  function destroy() {
    destroyed = true;
    cardToken++;
    stopSync();
    hideWordTip();
    if (ytPlayer && typeof ytPlayer.destroy === "function") ytPlayer.destroy();
    ytPlayer = null;
  }

  return { element, destroy };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Strip surrounding punctuation like "¿Qué," -> "Qué"
function cleanWord(word) {
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

// POST JSON to the backend, caching the result by URL + body (shared across
// players, so revisiting a word or line is instant). Failed requests are
// dropped from the cache so the next try goes out again.
const responses = new Map();
function cachedPost(url, payload) {
  const key = url + JSON.stringify(payload);
  if (!responses.has(key)) {
    const request = fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof body.detail === "string" ? body.detail : "Request failed");
        }
        return body;
      })
      .catch((error) => {
        responses.delete(key);
        if (error instanceof TypeError) throw new Error("Couldn't reach the server");
        throw error;
      });
    responses.set(key, request);
  }
  return responses.get(key);
}

// Loads YouTube's IFrame Player API once and shares it between players.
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
