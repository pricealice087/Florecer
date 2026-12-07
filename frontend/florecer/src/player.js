// Video player page: the YouTube video, the current subtitle line, line
// controls, and a transcript that follows the video.
//
//   const player = createPlayer({ videoId, lines });
//   container.append(player.element);
//   ...
//   player.destroy(); // before removing it from the page
//
// `lines` is the backend's transcript: [{ text, start, duration }], in seconds.
export function createPlayer({ videoId, lines: transcriptLines }) {
  const lines = transcriptLines.slice().sort((a, b) => a.start - b.start);
  let ytPlayer = null;
  let activeIndex = -1;
  let syncTimer = null;
  let destroyed = false;

  const element = document.createElement("div");
  element.className = "player";
  element.innerHTML = `
    <main class="player__main">
      <section class="player__left">
        <div>
          <h1 class="player__title">Loading video…</h1>
          <div class="player__meta"></div>
        </div>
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
  const linesEl = element.querySelector(".transcript__lines");

  // --- Transcript list ---------------------------------------------------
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

  element.querySelector(".controls").addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "prev") seekToLine(Math.max(0, activeIndex - 1));
    if (action === "replay") seekToLine(Math.max(0, activeIndex));
    if (action === "next") seekToLine(Math.min(lines.length - 1, activeIndex + 1));
  });

  // --- Current line --------------------------------------------------------
  function setActiveLine(index) {
    const lineEls = linesEl.children;
    if (activeIndex >= 0 && lineEls[activeIndex]) {
      lineEls[activeIndex].classList.remove("is-active");
    }
    activeIndex = index;

    metaEl.textContent = `Spanish subtitles · Line ${Math.max(index, 0) + 1} of ${lines.length}`;

    const text = index >= 0 ? lines[index].text : "";
    wordsEl.replaceChildren(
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
    linesEl.scrollTo({
      top: el.offsetTop - linesEl.clientHeight / 2 + el.clientHeight / 2,
      behavior: "smooth",
    });
  }

  function seekToLine(index) {
    if (!ytPlayer || typeof ytPlayer.seekTo !== "function" || !lines[index]) return;
    ytPlayer.seekTo(lines[index].start, true);
    ytPlayer.playVideo();
    setActiveLine(index);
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

  setActiveLine(-1);

  function destroy() {
    destroyed = true;
    stopSync();
    if (ytPlayer && typeof ytPlayer.destroy === "function") ytPlayer.destroy();
    ytPlayer = null;
  }

  return { element, destroy };
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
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
