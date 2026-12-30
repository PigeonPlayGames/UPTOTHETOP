/* eon games home page: picking a game, comments, logging in, the logo film. Used by index.html only. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 820px)");

  const HOME = new URL("./", document.currentScript.src).href; // the folder this file is in
  const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage is blocked: nothing is remembered */ } } };
  /** Tells Google Analytics that something happened, if the visitor agreed to it. */
  const count = (event, about) => { if (window.analyticsOn) gtag("event", event, about); };

  $("year").textContent = new Date().getFullYear();

  /* ================================ Pop-up windows ================================ */

  document.querySelectorAll(".sheet").forEach((d) => {
    d.addEventListener("pointerdown", (e) => { if (e.target === d) d.close(); });
    d.querySelector(".sheet-close").addEventListener("click", () => d.close());
  });
  document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => $(b.dataset.open).showModal()));

  /* ================================ Cookies ================================ */

  function showAnswer() {
    const a = keep.get("eon-cookies");
    $("cookieNow").textContent = a === "yes" ? "You said yes." : a === "no" ? "You said no." : "You haven't answered yet.";
    document.querySelectorAll("#privacy [data-cookies]").forEach((b) => { b.hidden = b.dataset.cookies === a; });
  }
  document.querySelectorAll("[data-cookies]").forEach((b) => b.addEventListener("click", () => {
    const before = window.analyticsOn, a = b.dataset.cookies;
    keep.set("eon-cookies", a);
    document.documentElement.classList.remove("asking");
    if (a === "yes") startAnalytics();
    else {
      // Remove the Analytics cookies, then reload if it was already running, which is the only way to stop it.
      document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => /^_g(a|id|at)/.test(n)).forEach((n) => {
        for (const d of ["", `; domain=${location.hostname}`, `; domain=.${location.hostname}`]) document.cookie = `${n}=; path=/; max-age=0${d}`;
      });
      if (before) return location.reload();
    }
    showAnswer();
  }));
  showAnswer();

  /* ================================ Controls for each game ================================
     CONTROLS list. Each line is [what it does, "key|key"]. Leave out pad or touch if a game doesn't have it. */

  const CONTROLS = {
    "eon-underground": {
      keys: [["Move, or drive", "W|A|S|D"], ["Look", "Mouse"], ["Run", "Shift"], ["Jump, or handbrake", "Space"], ["Get in or out", "F"], ["Talk, shop, use", "E"], ["Attack, aim", "Left click|Right click"], ["Map", "M"]],
      pad: [["Move, or steer", "Left stick"], ["Run, or handbrake", "A"], ["Accelerate, brake", "RT|LT"], ["Attack, aim", "RT|LT"], ["Get in or out", "Y"], ["Talk, shop, use", "D-pad down"], ["Map", "D-pad up"]],
      touch: [["Move, or steer", "Drag on the left"], ["Look", "Drag on the right"], ["Get in, get out", "Car|Exit"], ["Drive", "Go|Brake"], ["Talk, shop", "Use"], ["Map", "Map"]],
    },
    "eon-city": {
      keys: [["Move, or drive", "W|A|S|D"], ["Look", "Mouse"], ["Sprint", "Shift"], ["Jump, or handbrake", "Space"], ["Get in or out", "F"], ["Start jobs, use shops", "E"], ["Shoot, aim", "Left click|Right click"], ["Phone, map", "Tab|M"]],
      pad: [["Move, or steer", "Left stick"], ["Sprint", "B"], ["Shoot, or accelerate", "RT"], ["Aim, or brake", "LT"], ["Jump, or handbrake", "A"], ["Get in or out", "Y"], ["Use, or reload", "X"], ["Map", "Back"]],
      touch: [["Move, or steer", "Drag on the left"], ["Look", "Drag on the right"], ["Sprint", "Push to the edge"], ["Shoot, drive", "Fire|Gas"], ["Get in or out", "Enter"], ["Shops and jobs", "Use"]],
    },
    "eon-arena": {
      keys: [["Move", "W|A|S|D"], ["Look", "Mouse"], ["Fire, focus", "Left click|Right click"], ["Sprint", "Shift"], ["Jump", "Space"], ["Reload", "R"], ["Change weapon", "1–4|Q"], ["Scores", "Tab"]],
      pad: [["Move, look", "Left stick|Right stick"], ["Fire, focus", "R2|L2"], ["Jump", "✕"], ["Reload", "□"], ["Change weapon", "△|R1|L1"], ["Scores", "Share"]],
      touch: [["Move", "Left thumb"], ["Look", "Right thumb"], ["Fire", "Tap the right side|Fire"]],
    },
    "eon-league": {
      keys: [["Drive and steer", "W|A|S|D"], ["Boost", "E|Right click"], ["Jump, twice to double jump", "Space"], ["Flip", "Space in the air|W A S D"], ["Powerslide, air roll", "Shift"], ["Watch the ball or the car", "C"]],
      pad: [["Steer", "Left stick"], ["Drive, reverse", "RT|LT"], ["Jump", "A"], ["Boost", "B"], ["Powerslide", "X"], ["Watch the ball or the car", "Y"]],
      touch: [["Drive and steer", "Left stick"], ["Boost", "Boost"], ["Jump, again to flip", "Jump"], ["Powerslide", "Drift"], ["Camera", "Cam"]],
    },
    "velocity": {
      keys: [["Steer", "A|D"], ["Accelerate", "W"], ["Brake and drift", "S|Space"], ["Boost", "Shift"], ["Change view", "C"], ["Restart", "R"], ["Pause", "P"]],
      pad: [["Steer", "Left stick"], ["Accelerate, brake", "RT|LT"], ["Boost", "A"], ["Change view", "Y"], ["Pause", "Start"]],
      touch: [["Steer", "Left thumb"], ["Accelerate, brake", "Go|Brake"], ["Boost", "Boost"], ["Change view", "View"]],
    },
    "eon-expanse": {
      keys: [["Move", "W|A|S|D"], ["Look", "Mouse"], ["Sprint, jump", "Shift|Space"], ["Hit", "Left click|E"], ["Gather", "Click a rock or tree"], ["Pack and crafting", "I"], ["Light a fire", "G"], ["Map", "M"]],
      touch: [["Move", "Left stick"], ["Look", "Drag the view"], ["Sprint, jump", "Run|Jump"], ["Hit", "Hit"], ["Gather", "Tap a rock or tree"], ["Pack and crafting", "Pack"], ["Map", "Map"]],
    },
    "eon-orrery": {
      keys: [["Look", "Mouse"], ["Forward, back", "W|S"], ["Left, right", "A|D"], ["Up, down", "Space|Ctrl"], ["Roll", "Q|E"], ["Boost", "Shift"], ["Next world", "Tab"], ["Fly there by autopilot", "T"]],
      touch: [["Move", "Left thumb"], ["Look", "Drag on the right"], ["Choose a world", "Tap it"], ["Fly there", "Go"], ["Up, down", "▲|▼"]],
    },
  };

  /* ================================ Picking a game ================================ */

  const stage = $("top"), art = stage.querySelector(".stage-art"), iris = art.querySelector(".iris");
  const tiles = [...document.querySelectorAll(".tile")];
  const nameOf = (t) => t.querySelector(".tile-name").textContent.trim();
  const picture = (t) => `${HOME}img/${t.dataset.id}`;
  let picked = tiles.find((t) => t.hasAttribute("aria-current")) || tiles[0];

  /** Fills the big panel from a game's block in the list. */
  function describe(tile) {
    $("nowName").textContent = nameOf(tile);
    $("nowAbout").textContent = tile.dataset.about;
    $("nowWith").textContent = tile.dataset.with;
    $("nowVerb").textContent = `${tile.dataset.verb || "Play"} ${nameOf(tile)}`;
    $("nowPlay").href = tile.getAttribute("href");
    $("keysBtn").hidden = !CONTROLS[tile.dataset.id];
    $("shareBtn").textContent = "Share";
    stage.style.setProperty("--ink", tile.dataset.ink);
    showPlayers();
  }

  function pick(tile) {
    if (tile === picked) return;
    picked.removeAttribute("aria-current");
    picked = tile;
    tile.setAttribute("aria-current", "true");
    describe(tile);
    const now = $("now");
    now.classList.remove("swap"); void now.offsetWidth; now.classList.add("swap");

    const layer = document.createElement("div"), img = new Image();
    layer.className = "art"; layer.append(img);
    img.alt = ""; img.sizes = "(max-width: 819px) 154vw, 100vw"; img.srcset = `${picture(tile)}-m.webp 1100w, ${picture(tile)}.webp 1600w`;
    img.decode().catch(() => {}).then(() => { if (picked === tile) reveal(layer, tile); });
  }

  /** Opens the new picture out from the chosen tile, inside the ring from the logo. */
  function reveal(layer, tile) {
    const older = [...art.querySelectorAll(".art")];
    art.insertBefore(layer, iris);
    const done = () => { older.forEach((o) => o.remove()); film(layer, tile); };
    if (still.matches || !layer.animate) return done();
    const a = art.getBoundingClientRect(), t = tile.getBoundingClientRect();
    const x = t.width ? t.left - a.left + t.width / 2 : a.width / 2, y = t.width ? t.top - a.top + t.height * .35 : a.height / 2;
    const r = Math.hypot(Math.max(x, a.width - x), Math.max(y, a.height - y)) + 40;
    const spot = { "--x": `${x}px`, "--y": `${y}px` }, open = [{ "--r": "0px" }, { "--r": `${r}px` }];
    const how = { duration: 820, easing: "cubic-bezier(.45, 0, .2, 1)" };
    iris.getAnimations().forEach((an) => an.cancel());
    for (const n of [layer, iris]) {
      Object.entries(spot).forEach(([k, v]) => n.style.setProperty(k, v));
      n.classList.add("opening");
      n.animate(open, how).onfinish = () => { n.classList.remove("opening"); if (n === layer) done(); };
    }
  }

  /* ---------- The moving picture: a short silent clip of the game, over the still one ---------- */

  const stillBtn = $("stillBtn"), thrifty = () => navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "");
  let moving = keep.get("eon-still") !== "yes" && !still.matches;

  function film(layer, tile) {
    if (!moving || thrifty() || tile !== picked || layer.querySelector("video")) return;
    const v = document.createElement("video");
    v.muted = v.loop = v.playsInline = true; v.preload = "auto"; v.tabIndex = -1;
    v.src = `${HOME}clips/${tile.dataset.id}.mp4`;
    v.addEventListener("playing", () => v.classList.add("on"), { once: true });
    v.addEventListener("error", () => v.remove());
    layer.append(v);
    v.play().catch(() => v.remove());
  }
  function setMoving(on) {
    moving = on;
    document.documentElement.classList.toggle("still", !on);
    stillBtn.textContent = on ? "Pause video" : "Play video";
    document.querySelectorAll(".circuits svg").forEach((s) => (on && !still.matches ? s.unpauseAnimations() : s.pauseAnimations()));
    const layer = [...art.querySelectorAll(".art")].pop(), v = layer?.querySelector("video");
    if (v) { if (on) v.play().catch(() => {}); else v.pause(); } else if (on) film(layer, picked);
  }
  stillBtn.hidden = false;
  stillBtn.addEventListener("click", () => { setMoving(!moving); keep.set("eon-still", moving ? "no" : "yes"); });
  // Rest the clip while the top of the page is out of sight.
  new IntersectionObserver(([e]) => { const v = art.querySelector(".art:last-of-type video"); if (v && moving) { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); } }).observe(stage);

  /* ---------- Opening a game ---------- */

  function opened(tile, from) { keep.set("eon-last", tile.dataset.id); count("play_game", { game: nameOf(tile), opened_from: from }); }
  tiles.forEach((t) => t.addEventListener("click", () => opened(t, "picture")));
  $("nowPlay").addEventListener("click", () => opened(picked, "play button"));
  $("lapsPlay").addEventListener("click", () => opened(tiles.find((t) => t.dataset.id === "velocity") || picked, "fastest laps"));

  const last = tiles.find((t) => t.dataset.id === keep.get("eon-last"));
  if (last) {
    const chip = last.querySelector(".new") || last.insertBefore(document.createElement("span"), last.querySelector(".tile-name"));
    chip.className = "new last"; chip.textContent = "Played last";
  }

  /* ---------- Links to one game: eongames.co.uk/#velocity ---------- */

  function fromLink() { const t = tiles.find((x) => x.dataset.id === location.hash.slice(1)); if (t) { pick(t); scrollTo({ top: 0, behavior: "instant" }); } }
  addEventListener("hashchange", fromLink);

  $("shareBtn").addEventListener("click", async () => {
    const name = nameOf(picked), url = `${location.origin}${location.pathname}#${picked.dataset.id}`, btn = $("shareBtn");
    count("share_game", { game: name });
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return navigator.share({ title: `${name} on eon games`, url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); btn.textContent = "Link copied"; } catch { prompt("Copy this link:", url); }
    setTimeout(() => { btn.textContent = "Share"; }, 2500);
  });

  /* ---------- Controls ---------- */

  $("keysBtn").addEventListener("click", () => {
    const set = CONTROLS[picked.dataset.id], touchFirst = matchMedia("(pointer: coarse)").matches;
    const parts = [["Keyboard and mouse", set.keys], ["Controller", set.pad], ["Touchscreen", set.touch]].filter(([, rows]) => rows);
    if (touchFirst) parts.reverse();
    $("keysTitle").textContent = `${nameOf(picked)} controls`;
    $("keysCols").replaceChildren(...parts.map(([title, rows]) => {
      const box = document.createElement("section"), h = document.createElement("h3"), dl = document.createElement("dl");
      h.textContent = title;
      for (const [does, keys] of rows) {
        const row = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = does;
        keys.split("|").forEach((k) => { const b = document.createElement("kbd"); b.textContent = k; dd.append(b); });
        row.append(dt, dd); dl.append(row);
      }
      box.append(h, dl);
      return box;
    }));
    $("keys").showModal();
    count("open_controls", { game: nameOf(picked) });
  });

  /* ---------- Who is in Eon Arena right now ---------- */

  let arenaPlayers = 0;
  function showPlayers() {
    const live = $("nowLive"), n = picked.dataset.id === "eon-arena" ? arenaPlayers : 0;
    live.hidden = !n; live.textContent = n ? `${n} playing now` : "";
  }
  async function askArena() {
    try {
      const rooms = (await (await fetch("https://eonarena-60b50-default-rtdb.europe-west1.firebasedatabase.app/lobby.json")).json()) || {};
      arenaPlayers = Object.values(rooms).reduce((n, r) => n + Object.keys(r?.p || {}).length, 0);
      showPlayers();
    } catch { /* the page is fine without it */ }
  }

  // Pointing: wait until the mouse rests on a game, so sweeping across the row to the Play button changes nothing.
  tiles.forEach((tile) => {
    let rest;
    const wait = (e) => { if (e.pointerType === "mouse" && wide.matches) { clearTimeout(rest); rest = setTimeout(() => pick(tile), 90); } };
    tile.addEventListener("pointerenter", wait);
    tile.addEventListener("pointermove", wait);
    tile.addEventListener("pointerleave", () => clearTimeout(rest));
    tile.addEventListener("focus", () => { if (wide.matches && tile.matches(":focus-visible")) pick(tile); });
  });

  const step = (from, by) => tiles[(tiles.indexOf(from) + by + tiles.length) % tiles.length];
  $("rail").addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], tile = e.target.closest(".tile");
    if (!by || !tile) return;
    e.preventDefault();
    step(tile, by).focus();
  });

  // A game controller works here too: left and right to pick, A to play.
  let padOn = false;
  addEventListener("gamepadconnected", () => { if (!padOn) { padOn = true; readPad(); } });
  let held = { move: true, go: true }; // anything already held down has to be let go first
  function readPad() {
    const pads = [...navigator.getGamepads()].filter(Boolean);
    if (!pads.length) { padOn = false; return; }
    const down = (i) => pads.some((p) => p.buttons[i]?.pressed), tilt = pads.map((p) => p.axes[0] || 0).find((v) => Math.abs(v) > .6) || 0;
    const by = (down(15) || tilt > 0 ? 1 : 0) - (down(14) || tilt < 0 ? 1 : 0), go = down(0);
    const usable = !document.hidden && wide.matches && !document.querySelector("dialog[open]") && stage.getBoundingClientRect().bottom > innerHeight / 2;
    if (usable && by && !held.move) pick(step(picked, by));
    if (usable && go && !held.go) { opened(picked, "controller"); location.href = picked.href; }
    held = { move: !!by, go };
    requestAnimationFrame(readPad);
  }

  // Fetch the other big pictures quietly once the page has settled, so picking feels instant.
  addEventListener("load", () => {
    film(art.querySelector(".art:last-of-type"), picked);
    askArena();
    if (!wide.matches || thrifty()) return;
    (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => tiles.forEach((t) => { if (t !== picked) new Image().src = `${picture(t)}.webp`; }));
  });

  /* ================================ Small-screen menu ================================ */

  const menuBtn = document.querySelector(".menu-btn"), nav = $("nav");
  const setMenu = (open) => { nav.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", open); menuBtn.textContent = open ? "Close" : "Menu"; };
  menuBtn.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

  /* ================================ Logo film ================================ */

  const logo = $("film"), filmBtn = $("filmBtn");
  const loadFilm = () => { if (!logo.src) logo.src = logo.dataset.src; };
  filmBtn.addEventListener("click", () => {
    loadFilm(); logo.muted = false; logo.currentTime = 0;
    logo.play().catch(() => {});
    filmBtn.textContent = "Replay with sound";
  });
  if (!still.matches && "IntersectionObserver" in window) {
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect(); loadFilm(); logo.play().catch(() => {});
    }, { threshold: .5 });
    seen.observe(logo);
  }

  /* ================================ Fastest laps ================================ */

  const circuits = $("circuits"), VELOCITY = "https://up-to-battles-default-rtdb.europe-west1.firebasedatabase.app/velocity";
  const driver = (s) => String(s || "Anon").slice(0, 14);

  async function askLaps() {
    let missed = 0;
    await Promise.all([...circuits.children].map(async (li) => {
      const time = li.querySelector(".lap-time"), who = li.querySelector(".lap-who");
      try {
        const got = await fetch(`${VELOCITY}/${li.dataset.track}/board.json?orderBy=%22lap%22&limitToFirst=2`);
        if (!got.ok) throw new Error(got.status);
        const [best, next] = Object.values((await got.json()) || {}).filter((r) => typeof r.lap === "number").sort((a, b) => a.lap - b.lap);
        if (!best) { time.classList.add("none"); time.textContent = "No time yet"; who.textContent = "Be the first"; return; }
        time.textContent = clock(best.lap);
        who.textContent = driver(best.name);
        if (next) { const gap = document.createElement("span"); gap.className = "lap-next"; gap.textContent = `${driver(next.name)} is ${(next.lap - best.lap).toFixed(3)} s behind`; who.after(gap); }
        lap(li, best.lap);
      } catch (err) { console.error(err); missed++; time.classList.add("none"); time.textContent = "Couldn't load"; }
    }));
    if (missed) $("lapsNote").textContent = "Some times couldn't load. Refresh the page to try again.";
  }
  const clock = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, "0")}` : s.toFixed(3));

  /** Sends a dot round the circuit in exactly the record time. */
  function lap(li, seconds) {
    const svg = li.querySelector("svg"), dot = svg.querySelector(".dot"), go = document.createElementNS("http://www.w3.org/2000/svg", "animateMotion");
    go.setAttribute("dur", `${seconds}s`); go.setAttribute("repeatCount", "indefinite"); go.setAttribute("path", svg.querySelector(".road").getAttribute("d"));
    dot.removeAttribute("transform"); dot.append(go);
    if (still.matches || !moving) svg.pauseAnimations();
  }
  new IntersectionObserver(([e], me) => { if (e.isIntersecting) { me.disconnect(); askLaps(); } }, { rootMargin: "500px" }).observe(circuits);

  /* ================================ Log in and comments ================================ */

  const login = $("login"), loginForm = $("loginForm"), loginNote = $("loginNote"), commentNote = $("commentNote");
  let creating = false, user = null, auth = null, db = null, afterLogin = null;

  const say = (el, text, bad = false) => { el.textContent = text; el.classList.toggle("bad", bad); };
  // Accounts are email addresses. Only the part before the @ is ever shown on the page.
  const shortName = (email) => String(email || "").split("@")[0] || "Player";

  function setMode(make) {
    creating = make;
    $("loginTitle").textContent = make ? "Create an account" : "Log in";
    $("loginLead").textContent = make ? "Comments show the part of your email before the @ as your name." : "Log in to post comments.";
    $("loginGo").textContent = make ? "Create account" : "Log in";
    $("swapText").textContent = make ? "Already have an account?" : "No account yet?";
    $("swapBtn").textContent = make ? "Log in" : "Create one";
    $("password").autocomplete = make ? "new-password" : "current-password";
    say(loginNote, "");
  }
  function openLogin(then = null) { afterLogin = then; setMode(false); login.showModal(); $("email").focus(); }

  $("loginBtn").addEventListener("click", () => openLogin());
  $("swapBtn").addEventListener("click", () => setMode(!creating));

  const REASONS = {
    "auth/invalid-email": "That doesn't look like an email address.",
    "auth/user-not-found": "There's no account with that email. Create one below.",
    "auth/wrong-password": "That password isn't right. Try again.",
    "auth/invalid-credential": "That email and password don't match an account.",
    "auth/invalid-login-credentials": "That email and password don't match an account.",
    "auth/email-already-in-use": "There's already an account with that email. Log in instead.",
    "auth/weak-password": "Use at least 6 characters for the password.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.",
    "auth/network-request-failed": "Couldn't reach the server. Check your connection and try again.",
  };
  const OFFLINE = "Comments and accounts couldn't load. Check your connection or turn off any ad blocker, then refresh the page.";

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!auth) return say(loginNote, OFFLINE, true);
    const email = $("email").value.trim(), password = $("password").value, go = $("loginGo");
    go.disabled = true; say(loginNote, "");
    try {
      await (creating ? auth.createUserWithEmailAndPassword(email, password) : auth.signInWithEmailAndPassword(email, password));
      loginForm.reset(); login.close();
      afterLogin?.(); afterLogin = null;
    } catch (err) {
      console.error(err);
      say(loginNote, REASONS[err.code] || (creating ? "The account couldn't be created. Try again." : "Logging in didn't work. Try again."), true);
    } finally { go.disabled = false; }
  });

  $("logoutBtn").addEventListener("click", () => auth?.signOut().catch(console.error));

  function showUser(u) {
    user = u;
    $("loginBtn").hidden = !!u; $("logoutBtn").hidden = !u; $("who").hidden = !u;
    $("who").textContent = u ? shortName(u.email) : "";
    $("commentBtn").textContent = u ? "Post comment" : "Log in to comment";
  }

  const box = $("commentText");
  $("commentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!user) return openLogin(() => box.focus());
    const text = box.value.trim(), btn = $("commentBtn");
    if (!text) { say(commentNote, "Write something first.", true); return box.focus(); }
    btn.disabled = true;
    try {
      const post = (name) => db.collection("comments").add({
        username: name, comment: text, timestamp: firebase.firestore.FieldValue.serverTimestamp(), likes: 0, uid: user.uid,
      });
      // Store only the short name. If the database insists on the full address, as older comments have, use that.
      await post(shortName(user.email)).catch((err) => { if (err.code === "permission-denied") return post(user.email); throw err; });
      count("post_comment", {});
      box.value = ""; say(commentNote, "Comment posted.");
    } catch (err) {
      console.error(err); say(commentNote, "Your comment didn't post. Try again in a moment.", true);
    } finally { btn.disabled = false; }
  });
  box.addEventListener("input", () => say(commentNote, ""));

  /* ---------- The list ---------- */

  const talk = $("talk"), talkState = $("talkState"), moreBtn = $("moreBtn"), PAGE = 6;
  const RINGS = ["#6b4dff", "#f05cc4", "#ff9a2e", "#1fa9e0"];
  const ringFor = (name) => RINGS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % RINGS.length];
  const THUMB = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 9h3.2v8H2.5zM5.7 9l3.5-6.6c1.5 0 2.3 1.1 2 2.5L10.7 8h5.1c1.2 0 2 1.1 1.7 2.2l-1.4 5.3c-.2.9-1 1.5-1.9 1.5H5.7" /></svg>';
  let showing = PAGE, stop = null, justLiked = null;

  function el(tag, cls, text) { const n = document.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n; }

  function row(id, c) {
    const li = el("li", "word"), name = shortName(c.username || "Player");
    const face = el("span", "face", [...name][0]); face.setAttribute("aria-hidden", "true"); face.style.setProperty("--ring", ringFor(name));
    const head = el("div", "word-top"), when = c.timestamp?.toDate?.();
    head.append(el("span", "word-name", name));
    const t = el("time", "word-when", when ? when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Just now");
    if (when) { t.dateTime = when.toISOString(); t.title = when.toLocaleString("en-GB"); }
    head.append(t);
    const likes = c.likes || 0, like = el("button", "like"); like.type = "button"; like.innerHTML = THUMB;
    like.append(el("span", "", likes)); like.setAttribute("aria-label", `Like ${name}'s comment. ${likes} ${likes === 1 ? "like" : "likes"}`);
    if (justLiked === id) { like.classList.add("mine", "pop"); }
    like.addEventListener("click", () => sendLike(id));
    li.dataset.id = id; li.append(face, head, el("p", "word-body", c.comment || ""), like);
    return li;
  }

  async function sendLike(id) {
    const ref = db.collection("comments").doc(id); justLiked = id;
    try {
      await db.runTransaction(async (tx) => { const d = await tx.get(ref); if (d.exists) tx.update(ref, { likes: (d.data().likes || 0) + 1 }); });
      say(commentNote, "");
    } catch (err) { console.error(err); justLiked = null; say(commentNote, "That like didn't go through. Try again.", true); }
  }

  function listen() {
    stop?.();
    // Ask for one more than we show, to know whether there are any left.
    stop = db.collection("comments").orderBy("timestamp", "desc").limit(showing + 1).onSnapshot((snap) => {
      const docs = snap.docs.slice(0, showing), focus = document.activeElement?.closest?.(".word")?.dataset.id;
      talk.replaceChildren(...docs.map((d) => row(d.id, d.data())));
      talkState.textContent = docs.length ? "" : "No comments yet. Yours could be the first.";
      moreBtn.hidden = snap.docs.length <= showing;
      if (focus) talk.querySelector(`[data-id="${CSS.escape(focus)}"] .like`)?.focus({ preventScroll: true });
    }, (err) => { console.error(err); talkState.textContent = "Comments couldn't load. Refresh the page to try again."; });
  }
  moreBtn.addEventListener("click", () => { showing += PAGE * 2; listen(); });

  try {
    firebase.initializeApp({
      apiKey: "AIzaSyBtkOSmD4meTdLdWbOfW53rM75lnYreSZo",
      authDomain: "up-to-battle.firebaseapp.com",
      projectId: "up-to-battle",
      storageBucket: "up-to-battle.appspot.com",
      messagingSenderId: "328069667156",
      appId: "1:328069667156:web:5f36cb5ee1a898b17310c1",
    });
    auth = firebase.auth(); db = firebase.firestore();
    auth.onAuthStateChanged(showUser);
    listen();
  } catch (err) { console.error(err); talkState.textContent = OFFLINE; }

  /* ---------- Ready: show the first game, or the one a shared link asks for ---------- */

  describe(picked);
  fromLink();
  setMoving(moving);
})();
