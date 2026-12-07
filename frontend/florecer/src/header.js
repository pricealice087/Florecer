// Site header: "Florecer" name linking home, plus a YouTube link field and a
// "Load Video" button.
//
//   const header = createHeader({ onHome, onLoad });
//   container.prepend(header.element);
//   header.setLoading(true);  header.setError("Something went wrong");
export function createHeader({ onHome, onLoad, url = "" } = {}) {
  const element = document.createElement("header");
  element.className = "app-header site-header";
  element.innerHTML = `
    <a class="logo" href="/" aria-label="Florecer home">
      <span class="logo__mark" aria-hidden="true">🌸</span>
      <span class="logo__word">Florecer</span>
    </a>
    <form class="site-header__form" novalidate>
      <label for="header-url" class="visually-hidden">YouTube video URL</label>
      <input
        id="header-url"
        class="site-header__input"
        type="url"
        placeholder="Paste a YouTube link"
        autocomplete="off"
      />
      <button class="site-header__button" type="submit">Load Video</button>
      <p class="site-header__error" role="alert"></p>
    </form>
  `;

  const nameLink = element.querySelector(".logo");
  const form = element.querySelector(".site-header__form");
  const input = element.querySelector(".site-header__input");
  const button = element.querySelector(".site-header__button");
  const errorEl = element.querySelector(".site-header__error");

  input.value = url;

  nameLink.addEventListener("click", (e) => {
    // Let ctrl/cmd-click open a new tab as usual.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onHome?.();
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) {
      setError("Paste a YouTube link first.");
      return;
    }
    onLoad?.(value);
  });

  function setLoading(loading) {
    button.disabled = loading;
    button.textContent = loading ? "Loading…" : "Load Video";
    if (loading) setError("");
  }

  function setError(message) {
    errorEl.textContent = message;
  }

  return { element, setLoading, setError };
}
