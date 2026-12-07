// "My Words" and "History" pages, backed by the backend's local database
// (GET/DELETE /words and /videos).
//
//   const page = createWordsPage({ apiBase });
//   const page = createHistoryPage({ apiBase });
//   container.append(page.element);
//
// Links to videos carry `data-nav`, so main.js opens them in the app.

export function createWordsPage({ apiBase }) {
  return createListPage({
    apiBase,
    path: "/words",
    key: "words",
    title: "My Words",
    lead: "Every word you've clicked in a video, most recent first.",
    empty: "No saved words yet. Click any word in a video's subtitles and it will show up here.",
    action: { label: "Export", onClick: openExportDialog },
    renderItem: (word, remove) => {
      const item = el("article", "saved-word");

      const head = el("div", "saved-word__head");
      head.append(el("span", "saved-word__es", word.word), el("span", "saved-word__en", word.translation));

      const meta = el(
        "div",
        "saved__meta",
        `Clicked ${word.times_clicked}× · last ${formatDate(word.last_clicked)}`
      );

      const footer = el("div", "saved__actions");
      footer.append(videoLink(word.video_id, "Watch video"), removeButton(`Remove ${word.word}`, remove));

      item.append(
        head,
        el("p", "saved-word__def", word.definition),
        el("blockquote", "saved-word__line", `“${word.line}”`),
        meta,
        footer
      );
      return item;
    },
  });
}

export function createHistoryPage({ apiBase }) {
  return createListPage({
    apiBase,
    path: "/videos",
    key: "videos",
    title: "History",
    lead: "Videos you've watched, most recent first.",
    empty: "No videos yet. Paste a YouTube link to start watching.",
    renderItem: (video, remove) => {
      const item = el("article", "saved-video");

      const thumbLink = videoLink(video.video_id, "");
      thumbLink.className = "saved-video__thumb";
      thumbLink.setAttribute("aria-hidden", "true");
      thumbLink.tabIndex = -1;
      const img = el("img");
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/mqdefault.jpg`;
      img.alt = "";
      img.loading = "lazy";
      thumbLink.append(img);

      const body = el("div", "saved-video__body");
      const titleLink = videoLink(video.video_id, video.title || "Untitled video");
      titleLink.className = "saved-video__title";
      const opened = video.times_opened === 1 ? "Opened once" : `Opened ${video.times_opened}×`;
      body.append(
        titleLink,
        el("div", "saved__meta", `Last watched ${formatDate(video.last_accessed)} · ${opened}`),
        removeButton(`Remove ${video.title || "video"} from history`, remove)
      );

      item.append(thumbLink, body);
      return item;
    },
  });
}

// Shared shell: heading, loading / error / empty states, and a list whose
// items can be removed (DELETE {path}/{id}).
// `action` (optional): { label, onClick(items) } adds a button beside the
// title, enabled only while the list has items.
function createListPage({ apiBase, path, key, title, lead, empty, renderItem, action }) {
  const element = el("main", "list-page");
  const heading = el("div", "list-page__head");
  const headingText = el("div");
  headingText.append(el("h1", "list-page__title", title), el("p", "list-page__lead", lead));
  heading.append(headingText);

  let items = []; // what's currently listed
  let actionButton = null;
  if (action) {
    actionButton = el("button", "list-page__action", action.label);
    actionButton.type = "button";
    actionButton.disabled = true;
    actionButton.addEventListener("click", () => action.onClick(items));
    heading.append(actionButton);
  }
  const setItems = (next) => {
    items = next;
    if (actionButton) actionButton.disabled = !items.length;
  };
  const content = el("div", "list-page__content");
  content.setAttribute("aria-live", "polite");
  element.append(heading, content);

  let destroyed = false;

  async function load() {
    setItems([]);
    content.replaceChildren(el("p", "list-page__status", "Loading…"));
    try {
      const body = await request(apiBase + path);
      if (destroyed) return;
      render(body[key] || []);
    } catch (error) {
      if (destroyed) return;
      const retry = el("button", "list-page__retry", "Try again");
      retry.type = "button";
      retry.addEventListener("click", load);
      content.replaceChildren(el("p", "list-page__status list-page__status--error", error.message), retry);
    }
  }

  function render(next) {
    setItems(next);
    if (!next.length) {
      content.replaceChildren(el("p", "list-page__status", empty));
      return;
    }
    const list = el("div", "list-page__list");
    for (const item of next) {
      let node;
      const remove = async (button) => {
        button.disabled = true;
        try {
          await request(`${apiBase}${path}/${item.id}`, { method: "DELETE" });
          node.remove();
          setItems(items.filter((i) => i !== item));
          if (!list.children.length) render([]);
        } catch (error) {
          button.disabled = false;
          button.textContent = "Couldn't remove. Try again";
        }
      };
      node = renderItem(item, remove);
      list.append(node);
    }
    content.replaceChildren(list);
  }

  load();
  return {
    element,
    destroy() {
      destroyed = true;
    },
  };
}

// --- Export (My Words) -------------------------------------------------------

// Pop-up with the words as "word,translation" lines, plus Copy and Download CSV buttons.
function openExportDialog(words) {
  const csv = toCsv(words.map((w) => [w.word, w.translation]));

  const dialog = el("dialog", "export-dialog");
  dialog.setAttribute("aria-labelledby", "export-title");

  const head = el("div", "export-dialog__head");
  const title = el("h2", "export-dialog__title", "Export words");
  title.id = "export-title";
  const close = el("button", "export-dialog__close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => dialog.close());
  head.append(title, close);

  const count = words.length === 1 ? "1 word" : `${words.length} words`;
  const note = el("p", "export-dialog__note", `${count}, one per line as word,translation.`);

  const text = el("textarea", "export-dialog__text");
  text.readOnly = true;
  text.value = csv;
  text.setAttribute("aria-label", "Exported words");
  text.addEventListener("focus", () => text.select());

  const download = el("button", "export-dialog__download", "Download CSV");
  download.type = "button";
  download.addEventListener("click", () => downloadCsv(csv));

  const copy = el("button", "export-dialog__copy", "Copy");
  copy.type = "button";
  let copyTimer = null;
  copy.addEventListener("click", async () => {
    const copied = await copyText(csv, text);
    copy.textContent = copied ? "Copied!" : "Couldn't copy";
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copy.textContent = "Copy"), 2000);
  });

  const actions = el("div", "export-dialog__actions");
  actions.append(copy, download);

  dialog.append(head, note, text, actions);
  // Close when clicking the backdrop (outside the dialog box).
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove());

  document.body.append(dialog);
  dialog.showModal();
}

// Standard CSV: fields containing commas, quotes or line breaks are quoted.
const NEWLINE = String.fromCharCode(10);
const NEEDS_QUOTES = new RegExp('[",' + String.fromCharCode(13) + NEWLINE + "]");

function toCsv(rows) {
  const field = (value) => {
    const s = String(value ?? "");
    return NEEDS_QUOTES.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return rows.map((row) => row.map(field).join(",")).join(NEWLINE);
}

// Copy to the clipboard. Falls back to selecting the text box and using the
// older copy command if the Clipboard API isn't available or is blocked.
async function copyText(value, textarea) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    textarea.focus();
    textarea.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

function downloadCsv(csv) {
  // A byte-order mark at the start makes Excel read accents (á, ñ, ü) correctly.
  const BOM = String.fromCharCode(0xfeff);
  const blob = new Blob([BOM + csv + NEWLINE], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = `florecer-words-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// --- helpers ----------------------------------------------------------------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// In-app link that opens a video in the player.
function videoLink(videoId, text) {
  const a = el("a", "saved__link", text);
  a.href = "/?url=" + encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
  a.dataset.nav = "";
  return a;
}

function removeButton(label, onRemove) {
  const button = el("button", "saved__remove", "Remove");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => onRemove(button));
  return button;
}

// The database stores UTC as "YYYY-MM-DD HH:MM:SS"; show it in local time.
function formatDate(utc) {
  const date = new Date(utc.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return utc;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error("Couldn't reach the server. Is the backend running on port 8000?");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.detail === "string" ? body.detail : `Request failed (${response.status}).`);
  }
  return body;
}
