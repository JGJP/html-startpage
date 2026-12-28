// New-tab behaviour: random background, workspace switching (left/right arrows),
// type-to-compose (Enter searches, Tab filters links), and the world clock.
(function () {
  if (window.startpage) init();
  else document.addEventListener("startpage:ready", init, { once: true });

  function init() {
    var SP = window.startpage;
    if (SP.clocks.length) clocks(SP.clocks);
    if (SP.backgrounds.length) {
      document.getElementById("bg").style.backgroundImage =
        'url("' + SP.backgrounds[Math.floor(Math.random() * SP.backgrounds.length)] + '")';
    }
    keyboard();
  }

  // Typing pops a centered compose box; Tab transfers the query into the link
  // filter, where up/down move the highlight, Enter opens it, and Esc/Backspace
  // edit or dismiss the query. The filter is scoped to the active workspace, but
  // on Tab a query that matches nothing there falls through to the first other
  // workspace with a match; switching workspaces re-applies an active filter.
  function keyboard() {
    var pages = [].slice.call(document.querySelectorAll(".page"));
    if (!pages.length) return;
    pages.forEach(function (p) { var h = p.querySelector(".masthead h1"); p._t = h ? h.textContent : ""; });
    var box = document.getElementById("compose");
    var cur = 0, A, G, mh, title, q = "", c = "", composing = false, filtering = false, vis = [], i = -1;
    function nameOf(a) { return a._n || (a._n = (a.querySelector(".name") || a).textContent.toLowerCase()); }
    function bind() { var p = pages[cur]; A = [].slice.call(p.querySelectorAll(".group a")); G = [].slice.call(p.querySelectorAll(".group")); mh = p.querySelector(".masthead h1"); title = p._t; }
    function highlight() { A.forEach(function (a) { a.classList.remove("active"); }); if (i >= 0 && vis[i]) { vis[i].classList.add("active"); vis[i].scrollIntoView({ block: "nearest" }); } }
    function filter() {
      var ql = q.toLowerCase(); vis = [];
      A.forEach(function (a) { var s = nameOf(a).indexOf(ql) !== -1; a.parentNode.style.display = s ? "" : "none"; if (s) vis.push(a); });
      G.forEach(function (g) { var any = [].slice.call(g.querySelectorAll("a")).some(function (a) { return a.parentNode.style.display !== "none"; }); g.style.display = any ? "" : "none"; });
      if (mh) { mh.textContent = q || title; mh.classList.toggle("filtering", !!q); }
      i = (q && vis.length) ? 0 : -1; highlight();
    }
    function pageMatches(p, ql) { return [].slice.call(p.querySelectorAll(".group a")).some(function (a) { return nameOf(a).indexOf(ql) !== -1; }); }
    function filterAcross() { filter(); if (q && !vis.length && pages.length > 1) { var ql = q.toLowerCase(); for (var k = 1; k < pages.length; k++) { var n = (cur + k) % pages.length; if (pageMatches(pages[n], ql)) { show(n); break; } } } }
    function drawCompose() { box.textContent = c; box.classList.toggle("show", composing); }
    function reset() { q = ""; c = ""; composing = false; filtering = false; box.classList.remove("show"); filter(); }
    function show(n) { pages[cur].classList.remove("active"); cur = (n % pages.length + pages.length) % pages.length; var p = pages[cur]; p.classList.add("active"); if (!p.style.minWidth) p.style.minWidth = p.getBoundingClientRect().width + "px"; bind(); c = ""; composing = false; box.classList.remove("show"); filter(); }
    show(0);
    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft" && pages.length > 1) { e.preventDefault(); show(cur - 1); return; }
      if (e.key === "ArrowRight" && pages.length > 1) { e.preventDefault(); show(cur + 1); return; }
      if (filtering) {
        if (e.key === "ArrowDown") { e.preventDefault(); if (vis.length) { i = i < 0 ? 0 : (i + 1) % vis.length; highlight(); } }
        else if (e.key === "ArrowUp") { e.preventDefault(); if (vis.length) { i = i < 0 ? vis.length - 1 : (i - 1 + vis.length) % vis.length; highlight(); } }
        else if (e.key === "Enter") { if (i >= 0 && vis[i]) vis[i].click(); }
        else if (e.key === "Escape") { e.preventDefault(); reset(); }
        else if (e.key === "Backspace") { e.preventDefault(); q = q.slice(0, -1); if (q) filter(); else reset(); }
        else if (e.key.length === 1) { e.preventDefault(); q += e.key; filter(); }
        return;
      }
      if (e.key === "Enter") { if (composing && c) { e.preventDefault(); location.href = "https://www.google.com/search?q=" + encodeURIComponent(c); } return; }
      if (e.key === "Tab") { e.preventDefault(); q = c; c = ""; composing = false; box.classList.remove("show"); filtering = true; filterAcross(); return; }
      if (e.key === "Escape") { if (composing) { e.preventDefault(); composing = false; c = ""; drawCompose(); } return; }
      if (e.key === "Backspace") { if (composing) { e.preventDefault(); c = c.slice(0, -1); if (!c) composing = false; drawCompose(); } return; }
      if (e.key.length === 1) { e.preventDefault(); composing = true; c += e.key; drawCompose(); }
    });
    document.addEventListener("paste", function (e) {
      var t = (e.clipboardData.getData("text") || "").replace(/[\r\n]+/g, " ").trim();
      if (!t) return;
      e.preventDefault();
      if (filtering) { q += t; filter(); } else { composing = true; c += t; drawCompose(); }
    });
  }

  // A worldtimebuddy-style row per city: its current time and a 24-column
  // timeline whose columns are the same instant across rows. Hours can be
  // marked (click/drag); marks recur daily and persist in localStorage.
  function clocks(CK) {
    var CEL = document.getElementById("clocks"), NOW = 12, hovCol = -1, MARKS = {}, WBASE = 0, dragging = false, dStart = 0, dEnd = 0, dAdd = true;
    try { JSON.parse(localStorage.getItem("startpage.clockMarks") || "[]").forEach(function (k) { MARKS[k] = 1; }); } catch (e) {}
    function saveMarks() { var a = []; for (var k in MARKS) if (MARKS[k]) a.push(+k); try { localStorage.setItem("startpage.clockMarks", JSON.stringify(a)); } catch (e) {} }
    function inw(h, s, e) { return s <= e ? (h >= s && h <= e) : (h >= s || h <= e); }
    function ukOf(col) { return new Date(WBASE + col * 3600000).getUTCHours(); }
    function colOf(e) { var c = e.target.closest ? e.target.closest(".clk-cell") : null; return c ? +c.getAttribute("data-c") : -1; }
    function preview() { showBand(Math.min(dStart, dEnd), Math.max(dStart, dEnd), !dAdd); }
    function removeRun(uk) { var s = uk, n; for (n = 0; n < 24 && MARKS[(s + 23) % 24]; n++) s = (s + 23) % 24; for (n = 0; n < 24 && MARKS[s]; n++) { delete MARKS[s]; s = (s + 1) % 24; } }
    function pz(d, tz) { var o = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit", weekday: "short", day: "2-digit", month: "short", timeZoneName: "short" }).formatToParts(d).forEach(function (p) { o[p.type] = p.value; }); return o; }
    function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
    function off(tz, d) { var o = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).forEach(function (p) { o[p.type] = p.value; }); return (Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - d.getTime()) / 60000; }
    function placeRect(el, lo, hi) { var a = CEL.querySelectorAll('.clk-cell[data-c="' + lo + '"]'), b = CEL.querySelectorAll('.clk-cell[data-c="' + hi + '"]'); if (!a.length || !b.length) { el.style.display = "none"; return; } var o = CEL.getBoundingClientRect(), fa = a[0].getBoundingClientRect(), la = a[a.length - 1].getBoundingClientRect(), fb = b[0].getBoundingClientRect(); el.style.display = "block"; el.style.left = (fa.left - o.left) + "px"; el.style.top = (fa.top - o.top) + "px"; el.style.width = (fb.right - fa.left) + "px"; el.style.height = (la.bottom - fa.top) + "px"; }
    function showBand(lo, hi, del) { var b = document.getElementById("clkband"); if (!b) return; if (lo < 0) { b.style.display = "none"; return; } b.classList.toggle("del", !!del); placeRect(b, lo, hi); }
    function band(col) { showBand(col, col, false); }
    function drawMarks() { var cols = []; for (var j = 0; j < 24; j++) if (MARKS[ukOf(j)]) cols.push(j); var i = 0; while (i < cols.length) { var lo = cols[i], hi = lo; while (i + 1 < cols.length && cols[i + 1] === hi + 1) { hi = cols[++i]; } i++; var d = document.createElement("div"); d.className = "clk-mark"; CEL.appendChild(d); placeRect(d, lo, hi); } }
    function drawClocks() {
      if (dragging) return;
      var now = new Date(); var base = new Date(now.getTime()); base.setMinutes(0, 0, 0); base = new Date(base.getTime() - NOW * 3600000); WBASE = base.getTime(); var h = '<div class="clk-band" id="clkband"></div>';
      var order = CK.slice().sort(function (a, b) { return off(b.tz, now) - off(a.tz, now); });
      for (var r = 0; r < order.length; r++) {
        var c = order[r], p = pz(now, c.tz), od = !inw(+p.hour, c.start, c.end), cells = "";
        for (var j = 0; j < 24; j++) {
          var hp = pz(new Date(base.getTime() + j * 3600000), c.tz), hr = +hp.hour;
          var cls = "clk-cell" + (inw(hr, c.start, c.end) ? "" : " night") + (hr === 0 ? " day" : "") + (j === NOW ? (od ? " cur off" : " cur") : "");
          cells += '<span class="' + cls + '" data-c="' + j + '" title="' + esc(hp.weekday + " " + hp.day + " " + hp.month) + '">' + (hr === 0 ? hp.day : hp.hour) + '</span>';
        }
        h += '<div class="clk-row"><div class="clk-label"><span class="clk-city' + (od ? " off" : "") + '">' + esc(c.label) + '</span><span class="clk-now' + (od ? " off" : "") + '">' + p.hour + ':' + p.minute + '</span><span class="clk-zone">' + esc(p.weekday + " " + (p.timeZoneName || "")) + '</span></div><div class="clk-cells">' + cells + '</div></div>';
      }
      CEL.innerHTML = h; drawMarks(); band(hovCol);
    }
    CEL.addEventListener("mousedown", function (e) { var col = colOf(e); if (col < 0) return; e.preventDefault(); dragging = true; dStart = dEnd = col; dAdd = !MARKS[ukOf(col)]; hovCol = -1; band(-1); preview(); });
    CEL.addEventListener("mousemove", function (e) { if (dragging) { var col = colOf(e); if (col >= 0 && col !== dEnd) { dEnd = col; preview(); } return; } var n = colOf(e); if (n !== hovCol) { hovCol = n; band(hovCol); } });
    CEL.addEventListener("mouseleave", function () { if (!dragging) { hovCol = -1; band(-1); } });
    document.addEventListener("mouseup", function () { if (!dragging) return; dragging = false; var lo = Math.min(dStart, dEnd), hi = Math.max(dStart, dEnd); if (lo === hi && !dAdd) removeRun(ukOf(lo)); else for (var col = lo; col <= hi; col++) { var k = ukOf(col); if (dAdd) MARKS[k] = 1; else delete MARKS[k]; } saveMarks(); drawClocks(); });
    drawClocks(); setInterval(drawClocks, 1000);
  }
})();
