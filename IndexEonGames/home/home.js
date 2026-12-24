/* eon games home page: picking a game, comments, logging in, the logo film. Used by index.html only. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 820px)");

  $("year").textContent = new Date().getFullYear();

  /* ================================ Picking a game ================================ */

  const stage = $("top"), art = stage.querySelector(".stage-art"), iris = art.querySelector(".iris");
  const tiles = [...document.querySelectorAll(".tile")];
  const nameOf = (t) => t.querySelector(".tile-name").textContent.trim();
  const big = (t) => `home/img/${t.dataset.art}.webp`;
  let picked = tiles.find((t) => t.hasAttribute("aria-current")) || tiles[0];

  function pick(tile) {
    if (tile === picked) return;
    picked.removeAttribute("aria-current");
    picked = tile;
    tile.setAttribute("aria-current", "true");

    $("nowName").textContent = nameOf(tile);
    $("nowAbout").textContent = tile.dataset.about;
    $("nowWith").textContent = tile.dataset.with;
    $("nowVerb").textContent = `${tile.dataset.verb || "Play"} ${nameOf(tile)}`;
    $("nowPlay").href = tile.getAttribute("href");
    stage.style.setProperty("--ink", tile.dataset.ink);
    const now = $("now");
    now.classList.remove("swap"); void now.offsetWidth; now.classList.add("swap");

    const img = new Image();
    img.className = "art"; img.alt = ""; img.src = big(tile);
    img.decode().catch(() => {}).then(() => { if (picked === tile) reveal(img, tile); });
  }

  /** Opens the new picture out from the chosen tile, inside the ring from the logo. */
  function reveal(img, tile) {
    const older = [...art.querySelectorAll(".art")];
    art.insertBefore(img, iris);
    const tidy = () => older.forEach((o) => o.remove());
    if (still.matches || !img.animate) return tidy();
    const a = art.getBoundingClientRect(), t = tile.querySelector("img").getBoundingClientRect();
    const x = t.left - a.left + t.width / 2, y = t.top - a.top + t.height / 2;
    const r = Math.hypot(Math.max(x, a.width - x), Math.max(y, a.height - y)) + 40;
    const spot = { "--x": `${x}px`, "--y": `${y}px` }, open = [{ "--r": "0px" }, { "--r": `${r}px` }];
    const how = { duration: 820, easing: "cubic-bezier(.45, 0, .2, 1)" };
    iris.getAnimations().forEach((an) => an.cancel());
    for (const n of [img, iris]) {
      Object.entries(spot).forEach(([k, v]) => n.style.setProperty(k, v));
      n.classList.add("opening");
      n.animate(open, how).onfinish = () => { n.classList.remove("opening"); if (n === img) tidy(); };
    }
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
    const usable = !document.hidden && wide.matches && !$("login").open && stage.getBoundingClientRect().bottom > innerHeight / 2;
    if (usable && by && !held.move) pick(step(picked, by));
    if (usable && go && !held.go) { location.href = picked.href; }
    held = { move: !!by, go };
    requestAnimationFrame(readPad);
  }

  // Fetch the other big pictures quietly once the page has settled, so picking feels instant.
  addEventListener("load", () => {
    if (!wide.matches || navigator.connection?.saveData) return;
    (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => tiles.forEach((t) => { if (t !== picked) new Image().src = big(t); }));
  });

  /* ================================ Small-screen menu ================================ */

  const menuBtn = document.querySelector(".menu-btn"), nav = $("nav");
  const setMenu = (open) => { nav.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", open); menuBtn.textContent = open ? "Close" : "Menu"; };
  menuBtn.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

  /* ================================ Logo film ================================ */

  const film = $("film"), filmBtn = $("filmBtn");
  const loadFilm = () => { if (!film.src) film.src = film.dataset.src; };
  filmBtn.addEventListener("click", () => {
    loadFilm(); film.muted = false; film.currentTime = 0;
    film.play().catch(() => {});
    filmBtn.textContent = "Replay with sound";
  });
  if (!still.matches && "IntersectionObserver" in window) {
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect(); loadFilm(); film.play().catch(() => {});
    }, { threshold: .5 });
    seen.observe(film);
  }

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
  $("loginClose").addEventListener("click", () => login.close());
  $("swapBtn").addEventListener("click", () => setMode(!creating));
  login.addEventListener("pointerdown", (e) => { if (e.target === login) login.close(); });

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
      await db.collection("comments").add({
        username: user.email, comment: text, timestamp: firebase.firestore.FieldValue.serverTimestamp(), likes: 0, uid: user.uid,
      });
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
})();
