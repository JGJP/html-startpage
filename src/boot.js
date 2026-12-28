// Runs synchronously at the top of <body>: injects the page pre-rendered by the
// editor (see store.js) so it paints as fast as a static HTML file. On a cache
// miss (first run, cleared site data, extension update) it renders once from
// storage.local, which is async.
(function () {
  window.startpageShow = function (page) {
    window.startpage = page;
    document.title = page.title;
    document.documentElement.lang = page.lang;
    document.body.insertAdjacentHTML("afterbegin", page.html);
    document.dispatchEvent(new Event("startpage:ready"));
  };
  var page = null;
  try {
    page = JSON.parse(localStorage.getItem("startpage.page"));
  } catch (e) {}
  if (page && page.v === browser.runtime.getManifest().version) window.startpageShow(page);
  else import("./fallback.js");
})();
