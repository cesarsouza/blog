/* Client-side search for César's blog (Phase A-3).
 *
 * The site is static: Hugo emits search-index.json at the build root
 * (title, build-root-relative URL, date, categories, tags, excerpt for
 * every published post and page), and this script — loaded only by the
 * /search/ page — fetches it and answers queries entirely in the
 * browser. Progressive enhancement: with no JavaScript, or if the
 * index cannot be fetched, the search page's static fallback text and
 * browse links remain on the page and nothing breaks.
 *
 * The matching/ranking core (normalize, searchEntries) is DOM-free and
 * exported for Node-based testing; the browser wiring below it only
 * runs when a document is present.
 */
(function () {
  "use strict";

  function normalize(text) {
    return (text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  /* An entry matches when every query term appears in its title,
   * categories/tags, or excerpt. Ranking: title hits weigh most, then
   * taxonomy, then excerpt; ties break by date, newest first. */
  function searchEntries(entries, query) {
    var terms = normalize(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    var scored = [];
    entries.forEach(function (entry) {
      var title = normalize(entry.title);
      var taxonomies = (entry.categories || []).concat(entry.tags || []);
      var meta = normalize(taxonomies.join(" "));
      var body = normalize(entry.excerpt);
      var score = 0;
      var ok = true;
      terms.forEach(function (term) {
        var inTitle = title.indexOf(term) !== -1;
        var inMeta = meta.indexOf(term) !== -1;
        var inBody = body.indexOf(term) !== -1;
        if (!inTitle && !inMeta && !inBody) {
          ok = false;
          return;
        }
        score += (inTitle ? 3 : 0) + (inMeta ? 2 : 0) + (inBody ? 1 : 0);
      });
      if (ok) scored.push({ entry: entry, score: score });
    });
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.entry.date === b.entry.date) return 0;
      return (b.entry.date || "") < (a.entry.date || "") ? -1 : 1;
    });
    return scored.map(function (s) {
      return s.entry;
    });
  }

  var api = { normalize: normalize, searchEntries: searchEntries };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.BlogSearch = api;
  }
  if (typeof document === "undefined") return;

  /* The script file lives at <build root>/js/search.js and the index
   * at <build root>/search-index.json in every build. Deriving the
   * index address from this script's own URL keeps it correct at the
   * domain root, under the preview subpaths, and under the root
   * build's relative-URL scheme alike. Captured now, while
   * document.currentScript still points at this script. */
  var scriptUrl =
    document.currentScript && document.currentScript.src
      ? document.currentScript.src
      : null;

  function init() {
    var app = document.getElementById("search-app");
    if (!app) return;
    var resultsEl = document.getElementById("search-results");
    var statusEl = document.getElementById("search-status");
    var input = document.getElementById("search-input");
    var params = new URLSearchParams(window.location.search);
    var query = params.get("s") || params.get("q") || "";
    if (input && query) input.value = query;
    if (!query) return; // Static prompt state stays as authored.

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text;
    }

    function showFallback(reason) {
      setStatus(
        "Search could not load its index (" +
          reason +
          "). You can still browse the whole blog below."
      );
    }

    /* Candidate index addresses, most reliable first: derived from
     * this script's own URL (correct in every build), then the
     * template-provided data-index, then one level up from this page
     * (the search page sits directly below the build root). */
    var candidates = [];
    if (scriptUrl) {
      candidates.push(
        scriptUrl.replace(/js\/search\.js(?:[?#].*)?$/, "search-index.json")
      );
    }
    var dataIndex = app.getAttribute("data-index");
    if (dataIndex) {
      try {
        candidates.push(new URL(dataIndex, window.location.href).href);
      } catch (e) {
        /* ignore and fall through to the next candidate */
      }
    }
    candidates.push(
      new URL("../search-index.json", window.location.href).href
    );

    var indexUrl = null;
    function fetchFrom(i) {
      if (i >= candidates.length) {
        return Promise.reject(new Error("index not found"));
      }
      return fetch(candidates[i]).then(function (response) {
        if (!response.ok) return fetchFrom(i + 1);
        indexUrl = candidates[i];
        return response.json();
      });
    }

    setStatus("Searching…");
    fetchFrom(0)
      .then(function (entries) {
        var results = searchEntries(entries, query) || [];
        setStatus(
          results.length === 1
            ? "1 result for “" + query + "”"
            : results.length + " results for “" + query + "”"
        );
        results.forEach(function (entry) {
          var article = document.createElement("article");
          article.className = "search-result";
          var h = document.createElement("h2");
          h.className = "entry-title search-result-title";
          var a = document.createElement("a");
          a.href = new URL(entry.url, indexUrl).href;
          a.textContent = entry.title;
          h.appendChild(a);
          article.appendChild(h);
          if (entry.datelabel) {
            var meta = document.createElement("p");
            meta.className = "search-result-meta";
            meta.textContent = entry.datelabel;
            article.appendChild(meta);
          }
          if (entry.excerpt) {
            var p = document.createElement("p");
            p.className = "search-result-excerpt";
            p.textContent = entry.excerpt;
            article.appendChild(p);
          }
          resultsEl.appendChild(article);
        });
        if (!results.length) {
          var none = document.createElement("p");
          none.className = "search-no-results";
          none.textContent =
            "No posts matched. Try fewer or different words — or browse the whole blog below.";
          resultsEl.appendChild(none);
        }
      })
      .catch(function (err) {
        showFallback(err && err.message ? err.message : "network error");
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
