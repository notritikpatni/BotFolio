import css from "../../components/search/_dialog.scss?inline";
import { loadPagefind, searchSite } from "./pagefind.client.ts";
import { cloneRow, fillSegments } from "./render.client.ts";
import {
  cleanQuery,
  DEBOUNCE_MS,
  DIALOG_LIMIT,
  isSearchable,
  moveSelection,
  resultCount,
  searchHref,
  type SearchHit,
} from "./search.ts";

/* Static markup, no page or visitor data. type="text": a search input may not
   take role="combobox", and its native Esc clears the field before closing. */
const MARKUP = `
<dialog class="search-dialog" aria-label="Search">
  <form role="search" action="/search">
    <div class="search-field">
      <svg class="search-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input class="search-field__input" name="q" type="text" role="combobox" placeholder="Search by word or title" aria-label="Search" aria-autocomplete="list" aria-expanded="false" aria-controls="search-options" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" autofocus>
      <button class="search-field__clear" type="button" aria-label="Clear search" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>
  </form>
  <p class="search-dialog__status" role="status"></p>
  <div class="search-dialog__list" id="search-options" role="listbox" aria-label="Results" hidden></div>
  <div class="search-dialog__foot">
    <span class="search-dialog__hint search-dialog__hint--desktop"><kbd class="search-kbd" aria-label="Up">↑</kbd><kbd class="search-kbd" aria-label="Down">↓</kbd> Navigate</span>
    <span class="search-dialog__hint search-dialog__hint--desktop"><kbd class="search-kbd">Enter</kbd> Open</span>
    <button class="search-dialog__hint search-dialog__close" type="button"><kbd class="search-kbd">Esc</kbd> Close</button>
    <a class="search-dialog__all" href="/search" hidden><span></span> <span aria-hidden="true">→</span></a>
  </div>
</dialog>
<template><a class="search-option" role="option" tabindex="-1" aria-selected="false"><span class="search-option__title"></span><span class="search-option__meta"></span><span class="search-option__excerpt"></span></a></template>`;

/* On document, not in <head>: ClientRouter replaces the head on every page. */
const sheet = new CSSStyleSheet();
sheet.replaceSync(css);
document.adoptedStyleSheets.push(sheet);

const lockScroll = () => {
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  document.documentElement.style.overflow = "hidden";
  if (scrollbar > 0) document.body.style.paddingInlineEnd = `${scrollbar}px`;
};
const unlockScroll = () => {
  document.documentElement.style.removeProperty("overflow");
  document.body.style.removeProperty("padding-inline-end");
};

const createDialog = () => {
  const source = document.createElement("template");
  source.innerHTML = MARKUP;
  const find = <T extends Element>(selector: string) => source.content.querySelector<T>(selector)!;
  const dialog = find<HTMLDialogElement>("dialog");
  const input = find<HTMLInputElement>("input");
  const clear = find<HTMLButtonElement>(".search-field__clear");
  const status = find<HTMLElement>('[role="status"]');
  const list = find<HTMLElement>('[role="listbox"]');
  const all = find<HTMLAnchorElement>(".search-dialog__all");
  const row = find<HTMLTemplateElement>("template");
  let options: HTMLAnchorElement[] = [];
  let active = -1;
  let shownQuery = "";
  let timer = 0;
  let latest = 0;
  let opener: HTMLElement | null = null;
  let navigating = false;

  const select = (index: number) => {
    options[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = options[index];
    if (!option) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    option.setAttribute("aria-selected", "true");
    option.scrollIntoView({ block: "nearest", behavior: "instant" });
    input.setAttribute("aria-activedescendant", option.id);
  };

  /* The count is spoken only; the footer link already shows it. */
  const show = (hits: SearchHit[], message: string, query = "", total = 0) => {
    select(-1);
    shownQuery = query;
    options = hits.map((hit, index) => {
      const option = cloneRow(row) as HTMLAnchorElement;
      option.id = `search-option-${index}`;
      option.href = hit.href;
      fillSegments(option.children[0], hit.title);
      option.children[1].textContent = `${hit.meta.date}, ${hit.meta.label}`;
      fillSegments(option.children[2], hit.excerpt);
      return option;
    });
    list.replaceChildren(...options);
    list.scrollTop = 0;
    list.hidden = options.length === 0;
    input.setAttribute("aria-expanded", String(options.length > 0));
    status.textContent = message;
    status.classList.toggle("visually-hidden", options.length > 0 || !message);
    all.hidden = options.length === 0;
    all.href = searchHref(query);
    all.children[0].textContent = `See all ${resultCount(total)}`;
  };

  const run = async () => {
    const query = cleanQuery(input.value);
    const ticket = ++latest;
    if (!isSearchable(query)) return show([], "");
    try {
      const found = await searchSite(query, "all");
      const hits = await found.load(0, DIALOG_LIMIT);
      if (ticket !== latest || cleanQuery(input.value) !== query) return;
      show(hits, found.total ? resultCount(found.total) : `No results for “${query}”`, query, found.total);
    } catch {
      if (ticket === latest && cleanQuery(input.value) === query) {
        show([], "Search could not load. Press Enter to open the search page.");
      }
    }
  };

  const leave = () => {
    navigating = true;
    dialog.close();
  };

  input.addEventListener("input", () => {
    clear.hidden = input.value === "";
    const query = cleanQuery(input.value);
    window.clearTimeout(timer);
    latest += 1;
    if (query === shownQuery) return;
    select(-1);
    timer = window.setTimeout(run, DEBOUNCE_MS);
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const isCurrent = cleanQuery(input.value) === shownQuery;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isCurrent) return;
      select(moveSelection(active, event.key === "ArrowDown" ? 1 : -1, options.length));
    } else if (event.key === "Enter") {
      const option = isCurrent ? options[active] : undefined;
      if (option) {
        event.preventDefault();
        if (event.metaKey || event.ctrlKey) {
          window.open(option.href, "_blank", "noopener");
        } else {
          option.click();
        }
      } else if (event.metaKey || event.ctrlKey) {
        event.preventDefault();
        const query = cleanQuery(input.value);
        if (query) window.open(searchHref(query), "_blank", "noopener");
      }
    }
  });
  clear.addEventListener("click", () => {
    input.value = "";
    clear.hidden = true;
    window.clearTimeout(timer);
    latest += 1;
    show([], "");
    input.focus();
  });
  find<HTMLElement>("form").addEventListener("submit", (event) => {
    const query = cleanQuery(input.value);
    if (!query) {
      event.preventDefault();
      return;
    }
    input.value = query;
    leave();
  });
  find<HTMLElement>(".search-dialog__close").addEventListener("click", () => dialog.close());

  /* A drag that starts inside and ends on the backdrop is not a dismissal. */
  let pressedBackdrop = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedBackdrop = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && pressedBackdrop) return dialog.close();
    const link = event.target instanceof Element && event.target.closest("a");
    if (link && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) leave();
  });

  /* iOS keeps 100dvh under the keyboard; the visual viewport is what's left. */
  const fitViewport = () =>
    dialog.style.setProperty("--search-viewport", `${window.visualViewport?.height ?? window.innerHeight}px`);
  dialog.addEventListener("close", () => {
    window.visualViewport?.removeEventListener("resize", fitViewport);
    unlockScroll();
    if (!navigating && opener?.isConnected) {
      opener.focus();
    }
    navigating = false;
    opener = null;
  });

  return () => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    navigating = false;
    fitViewport();
    window.visualViewport?.addEventListener("resize", fitViewport);
    lockScroll();
    if (!dialog.isConnected) document.querySelector("[data-page-shell]")!.append(dialog);
    dialog.showModal();
    input.select();
    /* Warm the index while the visitor types. */
    loadPagefind().catch(() => {});
  };
};

let open: (() => void) | undefined;

/* The dialog leaves with the page's <body>; the next page builds its own. */
document.addEventListener("astro:before-swap", () => {
  document.querySelector<HTMLDialogElement>(".search-dialog[open]")?.close();
  open = undefined;
});

/* Instant open and close (0ms) per approved spec §6 & motion sheet §5. */
export const openSearchDialog = () => {
  const current = document.querySelector<HTMLDialogElement>(".search-dialog[open]");
  if (current) {
    current.querySelector("input")?.select();
    return;
  }
  open ??= createDialog();
  open();
};
