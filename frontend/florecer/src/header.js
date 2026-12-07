// Site header: the 🌸 Florecer logo linking home, an optional YouTube link
// form ("Load Video"), and nav links to My Words and History.
//
//   const header = createHeader({ onLoad, url, active: "/words" });
//   container.prepend(header.element);
//   header.setLoading(true);  header.setError("Something went wrong");
//
// Pass `form: false` for a header without the link form (the home page, which
// has its own big form). Links carry `data-nav`; main.js turns clicks on them
// into in-app navigation.
const NAV = [
  { href: "/words", label: "My Words" },
  { href: "/history", label: "History" },
];

export function createHeader({ onLoad, url = "", active = "", form = true, variant = "" } = {}) {
  const element = document.createElement("header");
  element.className = `app-header site-header${variant ? ` app-header--${variant}` : ""}`;
  element.innerHTML = `
    <a class="logo" href="/" data-nav aria-label="Florecer home">
      <span class="logo__mark" aria-hidden="true">🌸</span>
      <span class="logo__word">Florecer</span>
    </a>
    ${
      form
        ? `<form class="site-header__form" novalidate>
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
          </form>`
        : ""
    }
    <nav class="site-nav" aria-label="Main">
      ${NAV.map(
        (link) =>
          `<a class="site-nav__link" href="${link.href}" data-nav${
            link.href === active ? ' aria-current="page"' : ""
          }>${link.label}</a>`
      ).join("")}
    </nav>
  `;

  const formEl = element.querySelector(".site-header__form");
  const input = element.querySelector(".site-header__input");
  const button = element.querySelector(".site-header__button");
  const errorEl = element.querySelector(".site-header__error");

  if (formEl) {
    input.value = url;
    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (!value) {
        setError("Paste a YouTube link first.");
        return;
      }
      onLoad?.(value);
    });
  }

  function setLoading(loading) {
    if (!button) return;
    button.disabled = loading;
    button.textContent = loading ? "Loading…" : "Load Video";
    if (loading) setError("");
  }

  function setError(message) {
    if (errorEl) errorEl.textContent = message;
  }

  return { element, setLoading, setError };
}
