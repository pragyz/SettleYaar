// The screens: trips list, trip page, and the pop-up sheets.
// Trips live online (see js/api.js). This phone only remembers which trips it has opened.
(function () {
  'use strict';

  var COLORS = ['#4B4FA8', '#FF6B5B', '#12A37A', '#F5A623', '#D6407F', '#0B8A9A', '#7A4BD1', '#E0735F'];
  var TRIP_COLORS = ['indigo', 'coral', 'lime', 'marigold', 'magenta', 'peacock'];
  var TRIP_EMOJIS = ['🏖️', '🏔️', '🏕️', '🚗', '✈️', '🎉', '🍽️', '🏡'];
  var confettiDone = {};   // trips we already celebrated in this visit
  var wasOpen = {};        // trips we saw with money still owed
  var homeCache = {};      // trip code -> shaped trip, for the home cards
  var MAX_AMOUNT = 10000000;
  var REFRESH_EVERY_MS = 20000;

  // What we are showing right now
  var state = { code: null, trip: null, error: null };

  var appEl = document.getElementById('app');
  var sheetEl = document.getElementById('sheet-root');

  // ---------- small helpers ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rupees(n) { return '₹' + n.toLocaleString('en-IN'); }
  function codeFromUrl() {
    var m = location.hash.match(/^#\/t\/([\w-]+)/);
    return m ? m[1] : null;
  }
  function friendById(trip, id) {
    return trip.friends.filter(function (f) { return f.id === id; })[0] || null;
  }
  function isMe(trip, friend) { return !!friend && trip.meId === friend.id; }
  function label(trip, friend) { return esc(friend.name) + (isMe(trip, friend) ? ' (you)' : ''); }
  function getFriendMe(trip) { return friendById(trip, trip.meId); }
  function avatar(trip, friend, extra) {
    var i = trip.friends.indexOf(friend);
    if (friend.avatar) {
      return '<span class="av ' + (extra || '') + '" role="img" aria-label="' + esc(friend.name) + '" style="background:url(' + esc(friend.avatar) + ') center/cover"></span>';
    }
    return '<span class="av ' + (extra || '') + '" style="background:' + COLORS[i % COLORS.length] + '">' +
      esc(friend.name.charAt(0).toUpperCase()) + '</span>';
  }
  function iconFor(title) {
    var t = title.toLowerCase();
    var map = [
      [/villa|hotel|stay|room|resort|hostel|airbnb|rent/, '🏡'],
      [/dinner|lunch|breakfast|food|meal|cafe|restaurant|shack|snack|biryani|pizza|drink|beer/, '🍽️'],
      [/cab|taxi|uber|ola|auto|bus|train|flight|ticket|metro/, '🚕'],
      [/scooter|bike|car/, '🛵'],
      [/fuel|petrol|diesel|toll/, '⛽'],
      [/grocer|shop|market|supermarket/, '🛒'],
      [/water|sport|surf|trek|park|entry|show|museum/, '🎟️']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(t)) return map[i][1];
    return '🧾';
  }
  function niceDate(iso) {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  // Turn what the database sends into the shape the screens use.
  function shape(code, raw) {
    return {
      id: code, code: code, name: raw.name, meId: Store.getMe(code),
      color: raw.color || 'indigo', emoji: raw.emoji || '🏖️',
      friends: raw.friends,
      expenses: raw.expenses.map(function (e) {
        return { id: e.id, title: e.title, amount: e.amount, payerId: e.paid_by, splitIds: e.split, date: e.created_at, note: e.note || '', hasBill: !!e.has_bill };
      }),
      paymentsOn: !!raw.payments_on,
      payments: (raw.payments || []).map(function (p) {
        return { id: p.id, fromId: p.from, toId: p.to, amount: p.amount, confirmed: p.status === 'confirmed', date: p.created_at };
      })
    };
  }

  // Stops double taps: greys out the buttons while a request is running.
  function lock(root) {
    var btns = root.tagName === 'BUTTON' ? [root] : Array.prototype.slice.call(root.querySelectorAll('button'));
    btns.forEach(function (b) { b.disabled = true; });
    return function unlock() { btns.forEach(function (b) { b.disabled = false; }); };
  }

  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2500);
  }

  // ---------- optional login: keep trips on the account ----------
  var loginState = { step: 'email', email: '' };
  var synced = {};
  function syncLink(code) {
    if (!Auth.isLoggedIn()) return;
    var me = Store.getMe(code) || null;
    var key = code + ':' + me;
    if (synced[key]) return;
    synced[key] = true;
    Api.linkTrip(code, me).catch(function () { delete synced[key]; });
  }
  // Brings the account's trips onto this phone, and puts this phone's trips on the account.
  function syncAccount() {
    if (!Auth.isLoggedIn()) return Promise.resolve();
    return Api.myTrips().then(function (rows) {
      var have = {};
      Store.myTrips().forEach(function (t) { have[t.code] = t; });
      rows.forEach(function (r) {
        if (!have[r.code]) Store.remember(r.code, 'Trip');
        if (r.friend_id && !Store.getMe(r.code)) Store.setMe(r.code, r.friend_id);
      });
      Store.myTrips().forEach(function (t) { syncLink(t.code); });
      if (!codeFromUrl()) { render(); }
    }, function () { /* offline or pass refused: carry on without the account */ });
  }

  // ---------- loading the trip ----------
  // quiet = a background refresh: if it fails, keep showing what we have.
  function loadTrip(code, quiet) {
    return Api.getTrip(code).then(function (raw) {
      if (codeFromUrl() !== code) return;
      if (!raw) {
        state.trip = null; state.error = { notFound: true };
        Store.forget(code);
      } else {
        state.trip = shape(code, raw); state.error = null;
        Store.remember(code, raw.name, raw.color, raw.emoji);
        syncLink(code);
      }
      render();
    }, function (err) {
      if (codeFromUrl() !== code) return;
      if (quiet && state.trip) return;
      state.trip = null; state.error = { message: err.message };
      render();
    });
  }

  // ---------- screens ----------
  function statusOf(trip) {
    // What to say on a home card, and whether the trip is all settled.
    var bal = Calc.balances(trip);
    var ids = Object.keys(bal);
    var settled = trip.expenses.length > 0 && ids.every(function (id) { return bal[id] === 0; });
    if (trip.expenses.length === 0) return { text: 'No expenses yet', cls: '', settled: false };
    if (settled) return { text: 'All settled 🎉', cls: '', settled: true };
    var mine = trip.meId in bal ? bal[trip.meId] : null;
    if (mine === null) return { text: rupees(Calc.total(trip)) + ' spent', cls: '', settled: false };
    if (mine > 0) return { text: 'You\'re owed ' + rupees(mine), cls: 'pos', settled: false };
    if (mine < 0) return { text: 'You owe ' + rupees(-mine), cls: 'neg', settled: false };
    return { text: 'You\'re all square', cls: '', settled: false };
  }

  function avatarStack(trip) {
    var shown = trip.friends.slice(0, 4).map(function (f) { return avatar(trip, f); }).join('');
    var more = trip.friends.length - 4;
    return '<div class="avatars">' + shown + (more > 0 ? '<span class="av more">+' + more + '</span>' : '') + '</div>';
  }

  function groupCard(code, stub) {
    var trip = homeCache[code];
    var color = trip ? trip.color : (stub.color || 'indigo');
    var emoji = trip ? trip.emoji : (stub.emoji || '🏖️');
    var name = trip ? trip.name : (stub.name || 'Trip');
    var st = trip ? statusOf(trip) : { text: 'Loading…', cls: '', settled: false };
    return '<a class="group-card tc-' + esc(color) + (st.settled ? ' settled' : '') + '" href="#/t/' + esc(code) + '">' +
      '<div class="top"><span class="emoji">' + esc(emoji) + '</span><span class="name">' + esc(name) + '</span></div>' +
      '<div class="bottom"><span class="status-chip ' + st.cls + '">' + esc(st.text) + '</span>' +
      (trip ? avatarStack(trip) : '') + '</div></a>';
  }

  // Only the "dynamic" part of a page is redrawn when trip details arrive,
  // so a half-typed form is never wiped.
  function loadedTrips() {
    return Store.myTrips().map(function (t) { return homeCache[t.code]; }).filter(Boolean);
  }
  function miniPay(trip, p) {
    var from = friendById(trip, p.from), to = friendById(trip, p.to);
    return '<div class="mini-pay">' + avatar(trip, from, 'sm') +
      '<span class="who">' + esc(from.name) + ' pays <b>' + esc(to.name) + '</b></span>' +
      '<span class="arrow">→</span><span class="amt-pill">' + rupees(p.amount) + '</span></div>';
  }
  function allExpenses() {
    var out = [];
    loadedTrips().forEach(function (trip) {
      trip.expenses.forEach(function (e) { out.push({ trip: trip, e: e }); });
    });
    out.sort(function (a, b) { return new Date(b.e.date) - new Date(a.e.date); });
    return out;
  }
  function activityRows(items) {
    return '<div class="card act">' + items.map(function (it) {
      var payer = friendById(it.trip, it.e.payerId);
      return '<a class="act-row" href="#/t/' + esc(it.trip.code) + '"><div class="icon">' + iconFor(it.e.title) + '</div>' +
        '<div class="grow"><div class="title">' + esc(it.e.title) + '</div>' +
        '<div class="sub">Paid by ' + (payer ? (isMe(it.trip, payer) ? 'you' : esc(payer.name)) : 'someone') + ' • ' + esc(it.trip.name) + '</div></div>' +
        '<div class="amt">' + rupees(it.e.amount) + '</div><span class="go">›</span></a>';
    }).join('') + '</div>';
  }

  function dynHome() {
    var list = Store.myTrips();
    if (!list.length) {
      return '<div class="card roomy empty-home"><p><b>No trips yet.</b></p><p class="hint">Start one, or open a link a friend sent you.</p>' +
        '<a class="btn-primary big" href="#/trips" style="display:flex;align-items:center;justify-content:center;text-decoration:none">Start your first trip</a></div>';
    }
    var trips = loadedTrips();
    if (!trips.length) return '<p class="empty">Loading your trips…</p>';

    // Net across all trips, for the person on this phone
    var net = 0, known = 0, best = null;
    trips.forEach(function (t) {
      var bal = Calc.balances(t);
      if (t.meId in bal) {
        known++; net += bal[t.meId];
        if (bal[t.meId] !== 0 && (!best || Math.abs(bal[t.meId]) > Math.abs(best.v))) best = { code: t.code, v: bal[t.meId] };
      }
    });
    var label = net > 0 ? 'You\'re owed' : net < 0 ? 'You owe' : 'You\'re all square';
    var summary = '<div class="summary"><div><div class="s-label">' + label + '</div>' +
      (net !== 0 ? '<div class="s-big">' + rupees(Math.abs(net)) + '</div>' : '<div class="s-big">₹0</div>') + '</div>' +
      (best ? '<a class="btn-primary" href="#/t/' + esc(best.code) + '">Settle up →</a>' : '') + '</div>';

    var open = trips.filter(function (t) { return !statusOf(t).settled && t.expenses.length; })[0];
    var featured;
    if (open) {
      var pays = Calc.toPay(open);
      featured = '<a class="feature tc-' + esc(open.color) + '" href="#/t/' + esc(open.code) + '">' +
        '<div class="f-top"><span class="f-name">' + esc(open.name) + ' ' + esc(open.emoji) + '</span></div>' + avatarStack(open) +
        '<div class="chip-mint">≡ ' + (pays.length ? plural(pays.length, 'payment') + ' to square up' : 'Waiting for payments to be confirmed') + '</div>' +
        '<div class="mini-list">' + pays.slice(0, 3).map(function (p) { return miniPay(open, p); }).join('') + '</div></a>';
    } else {
      featured = '<div class="stack" style="padding:12px 0 0">' + groupCard(trips[0].code, trips[0]) + '</div>';
    }

    var items = allExpenses().slice(0, 4);
    var recent = '<div class="section-head" style="padding-left:0;padding-right:0"><h2>Recent activity</h2>' +
      (items.length ? '<a class="link-btn" href="#/activity">See all →</a>' : '') + '</div>' +
      (items.length ? activityRows(items) : '<div class="card"><p class="empty">No expenses yet.</p></div>');
    return summary + featured + recent;
  }

  function dynTrips() {
    var list = Store.myTrips();
    if (!list.length) return '<p class="empty">No trips on this phone yet.<br>Start one below, or open a link a friend sent you.</p>';
    var active = [], done = [];
    list.forEach(function (t) {
      var trip = homeCache[t.code];
      (trip && statusOf(trip).settled ? done : active).push(t);
    });
    var html = '';
    if (active.length) html += '<div class="stack">' + active.map(function (t) { return groupCard(t.code, t); }).join('') + '</div>';
    if (done.length) html += '<h2 class="list-title">Settled</h2><div class="stack">' + done.map(function (t) { return groupCard(t.code, t); }).join('') + '</div>';
    return html;
  }

  function dynActivity() {
    if (!Store.myTrips().length) return '<p class="empty">Nothing here yet. Start a trip first.</p>';
    if (!loadedTrips().length) return '<p class="empty">Loading…</p>';
    var items = allExpenses().slice(0, 50);
    return items.length ? activityRows(items) : '<p class="empty">No expenses yet.</p>';
  }

  function currentPage() {
    var h = location.hash;
    return h === '#/trips' ? 'trips' : h === '#/activity' ? 'activity' : h === '#/you' ? 'you' : h === '#/login' ? 'login' : 'home';
  }
  function dynHtml(page) {
    return page === 'trips' ? dynTrips() : page === 'activity' ? dynActivity() : page === 'home' ? dynHome() : (page === 'you' && Auth.isLoggedIn()) ? profileCardHtml() : '';
  }
  function renderDyn() {
    var el = document.getElementById('page-dyn');
    if (el) el.innerHTML = dynHtml(currentPage());
  }
  function loadHomeCards() {
    Store.myTrips().forEach(function (t) {
      Api.getTrip(t.code).then(function (raw) {
        if (!raw) { Store.forget(t.code); delete homeCache[t.code]; }
        else {
          homeCache[t.code] = shape(t.code, raw);
          Store.remember(t.code, raw.name, raw.color, raw.emoji);
        }
        if (!codeFromUrl()) renderDyn();
      }, function () { /* offline: keep what is on screen */ });
    });
  }

  function navHtml(active) {
    function item(href, key, icon, text) {
      return '<a class="nav-item' + (active === key ? ' on' : '') + '" href="' + href + '"><span class="ni">' + icon + '</span>' + text + '</a>';
    }
    return '<nav class="nav" aria-label="Main">' + item('#/', 'home', '⌂', 'Home') + item('#/trips', 'trips', '◎', 'Groups') +
      '<button class="nav-plus" data-action="nav-plus" aria-label="Add">＋</button>' +
      item('#/activity', 'activity', '♢', 'Activity') + item('#/you', 'you', '☺', 'You') + '</nav>';
  }

  function brandRow() {
    return '<div class="brand"><span class="logo">🤝</span><span class="brand-name">SettleKaro</span></div>';
  }

  function newTripForm() {
    var emojis = TRIP_EMOJIS.map(function (e, i) {
      return '<label class="emoji-opt"><input type="radio" name="emoji" value="' + e + '" aria-label="Picture ' + (i + 1) + '"' + (i === 0 ? ' checked' : '') + '><span>' + e + '</span></label>';
    }).join('');
    return '<form class="card roomy" data-form="new-trip" style="margin-top:22px">' +
      '<label for="trip-name" style="margin-top:0">Start a new trip</label>' +
      '<input id="trip-name" name="name" type="text" maxlength="40" placeholder="Trip name, e.g. Goa Gang" autocomplete="off">' +
      '<label for="my-name">Your name</label>' +
      '<input id="my-name" name="me" type="text" maxlength="20" placeholder="e.g. Pragya" autocomplete="off" value="' + esc(Store.getMyName()) + '">' +
      '<fieldset><legend>Pick a picture</legend><div class="pick">' + emojis + '</div></fieldset>' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit" style="margin-top:0">Create trip</button></form>';
  }

  function loginForm() {
    if (Auth.isLoggedIn()) {
      return '<div class="card roomy" style="margin-top:14px"><p><b>You are logged in</b> as ' + esc(Auth.email()) + '.</p>' +
        '<a class="btn-primary big" href="#/" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-top:12px">Go to your trips</a></div>';
    }
    if (loginState.step === 'code') {
      return '<form class="card roomy" data-form="login-code" style="margin-top:14px">' +
        '<p>We sent a code to <b style="overflow-wrap:anywhere">' + esc(loginState.email) + '</b>. It can take a minute. Check spam too.</p>' +
        '<label for="login-code">6-digit code</label>' +
        '<input id="login-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456">' +
        '<p class="error" data-error></p>' +
        '<button class="btn-primary big" type="submit" style="margin-top:0">Log in</button>' +
        '<div class="inline" style="margin-top:10px"><button class="btn-plain" type="button" data-action="login-resend" style="flex:1">Send a new code</button>' +
        '<button class="btn-plain" type="button" data-action="login-reset" style="flex:1">Different email</button></div></form>';
    }
    return '<form class="card roomy" data-form="login-email" style="margin-top:14px">' +
      '<p class="hint" style="margin-top:0">No password. We email you a 6-digit code. Logging in is optional and keeps your trips on any phone.</p>' +
      '<label for="login-email">Your email</label>' +
      '<input id="login-email" name="email" type="text" inputmode="email" autocomplete="email" placeholder="you@example.com" value="' + esc(loginState.email) + '">' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit" style="margin-top:0">Send code</button></form>';
  }

  function homeView() {
    var page = currentPage();
    var top, extra = '';
    if (page === 'home') {
      top = '<header class="top-home">' + brandRow() +
        '<h1 class="tagline">Settle up,<br>stay <u>close.</u></h1>' +
        '<p class="sub-tagline">Money sorted. Friendship untouched.</p>' +
        '<div class="art" aria-hidden="true"><span class="a1">🌴</span><span class="a2">🥥</span><span class="a3">🏖️</span><span class="a4">🌊</span><span class="a5">☀️</span></div></header>';
    } else if (page === 'trips') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Your groups</h1></header>';
      extra = newTripForm();
    } else if (page === 'activity') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Recent activity</h1></header>';
    } else if (page === 'login') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Log in</h1></header>';
      extra = loginForm();
    } else {
      top = '<header class="top-plain">' + brandRow() + '<h1>You</h1></header>';
      var account = Auth.isLoggedIn()
        ? '<div class="card roomy" style="margin-top:14px"><p><b>Logged in</b></p><p class="hint" style="margin-top:4px;overflow-wrap:anywhere">' + esc(Auth.email()) +
          '</p><p class="hint" style="margin-top:6px">Your trips are saved to your account. Log in on another phone to see them there.</p>' +
          '<button class="btn-plain" data-action="logout" style="margin-top:12px">Log out</button></div>'
        : '<div class="card roomy" style="margin-top:14px"><p><b>Keep your trips on any phone</b></p>' +
          '<p class="hint" style="margin-top:4px">Log in with your email (no password) and your trips follow you to a new phone. Friends can still open trip links without logging in.</p>' +
          '<a class="btn-primary big" href="#/login" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-top:12px">Log in</a></div>';
      var privacy = '<div class="card roomy" style="margin-top:14px"><p><b>Links are not private.</b></p>' +
        '<p class="hint" style="margin-top:6px">Anyone with a trip\'s link can see and add to that trip, whether or not they log in. Share links only with friends you trust.</p></div>';
      if (Auth.isLoggedIn()) {
        // The name form only appears when you are logged in (it saves to your profile).
        var savedName = (profileCache && profileCache.name) || Store.getMyName();
        extra = '<form class="card roomy" data-form="my-name" data-original="' + esc(savedName) + '" style="margin-top:14px"><label for="you-name" style="margin-top:0">Your name</label>' +
          '<input id="you-name" name="name" type="text" maxlength="20" autocomplete="off" value="' + esc(savedName) + '">' +
          '<p class="error" data-error></p><button class="btn-primary big" type="submit" style="margin-top:0" disabled>Update</button></form>' +
          account + privacy;
      } else {
        extra = account + privacy;
      }
    }
    return top + '<div id="page-dyn" class="page-dyn">' + dynHtml(page) + '</div>' + extra + navHtml(page);
  }

  function messageView(title, text, buttonHtml) {
    return '<div class="tc-indigo"><header class="hero"><div class="hero-top"><a class="back" href="#/">← Trips</a></div>' +
      '<div class="hero-row"><div class="hero-text"><h1>' + esc(title) + '</h1></div></div></header></div>' +
      '<div class="card roomy" style="margin-top:20px"><p style="overflow-wrap:anywhere">' + esc(text) + '</p>' +
      (buttonHtml ? '<div style="margin-top:14px">' + buttonHtml + '</div>' : '') + '</div>';
  }

  function dayLabel(iso) {
    var d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today';
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  // "You" or the person's name, for sentences.
  function nameOf(trip, id, you) {
    var f = friendById(trip, id);
    return !f ? 'someone' : isMe(trip, f) ? you : esc(f.name);
  }
  function paymentItem(trip, p) {
    return '<div class="tl-item"><div class="expense"><div class="icon">' + (p.confirmed ? '✅' : '⏳') + '</div>' +
      '<div class="grow"><div class="title">' + nameOf(trip, p.fromId, 'You') + ' paid ' + nameOf(trip, p.toId, 'you') + '</div>' +
      '<div class="sub">' + (p.confirmed ? 'Payment received' : 'Waiting for ' + nameOf(trip, p.toId, 'you') + ' to confirm') + '</div></div>' +
      '<div class="amt">' + rupees(p.amount) + '</div>' +
      '<button class="icon-btn" data-action="ask-delete-payment" data-id="' + esc(p.id) + '" aria-label="Remove this payment">✕</button></div></div>';
  }

  function timelineHtml(trip) {
    var html = '', lastDay = null;
    var items = trip.expenses.concat(trip.payments).reverse();
    items.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    items.forEach(function (e) {
      var day = dayLabel(e.date);
      if (day !== lastDay) { html += '<div class="tl-day">' + esc(day) + '</div>'; lastDay = day; }
      if (e.fromId) { html += paymentItem(trip, e); return; }
      var payer = friendById(trip, e.payerId);
      html += '<div class="tl-item"><div class="expense"><div class="icon">' + iconFor(e.title) + '</div>' +
        '<div class="grow"><div class="title">' + esc(e.title) + '</div>' +
        '<div class="sub">' + (payer ? (isMe(trip, payer) ? 'You' : esc(payer.name)) : 'Someone') + ' paid · split ' + e.splitIds.length + '</div>' +
        (e.note ? '<div class="note">' + esc(e.note) + '</div>' : '') +
        '<button class="link-btn small" data-action="how-split" data-id="' + esc(e.id) + '">How was this split?</button>' +
        (e.hasBill ? ' <button class="link-btn small" data-action="view-bill" data-id="' + esc(e.id) + '">🧾 View bill</button>' : '') + '</div>' +
        '<div class="amt">' + rupees(e.amount) + '</div>' +
        '<button class="icon-btn" data-action="edit-expense" data-id="' + esc(e.id) + '" aria-label="Edit ' + esc(e.title) + '">✎</button>' +
        '<button class="icon-btn" data-action="ask-delete-expense" data-id="' + esc(e.id) + '" aria-label="Delete ' + esc(e.title) + '">✕</button></div></div>';
    });
    return '<div class="tl">' + html + '</div>';
  }

  function tripView(trip) {
    var n = trip.friends.length;
    var total = Calc.total(trip);
    var bal = Calc.balances(trip);
    var each = n ? Math.round(total / n) : 0;
    var pays = Calc.toPay(trip);
    var waiting = trip.payments.filter(function (p) { return !p.confirmed; });
    var forMe = waiting.filter(function (p) { return p.toId === trip.meId; });
    var st = statusOf(trip);

    var avatars = trip.friends.map(function (f) { return avatar(trip, f); }).join('');
    var friendPills = trip.friends.map(function (f) {
      return '<span class="pill">' + avatar(trip, f, 'sm') + label(trip, f) + '</span>';
    }).join('');

    var mePicker = '';
    if (n > 0 && !getFriendMe(trip)) {
      mePicker = '<div class="section-head"><h2>Which one is you?</h2></div><div class="card"><div class="friends-row">' +
        trip.friends.map(function (f) {
          return '<button class="pill" data-action="set-me" data-id="' + esc(f.id) + '">' + avatar(trip, f, 'sm') + esc(f.name) + '</button>';
        }).join('') + '</div></div>';
    }

    var balanceRows = trip.friends.map(function (f) {
      var b = bal[f.id];
      var cls = b > 0 ? 'pos' : b < 0 ? 'neg' : 'zero';
      var verb = b > 0 ? 'gets back' : b < 0 ? 'owes' : 'all square';
      var amt = b === 0 ? '₹0' : (b > 0 ? '+' : '−') + rupees(Math.abs(b));
      return '<button class="row" data-action="why" data-id="' + esc(f.id) + '">' + avatar(trip, f) +
        '<div class="grow"><div class="name">' + label(trip, f) + '</div><div class="sub">' + verb + '</div>' +
        (trip.expenses.length || trip.payments.length ? '<div class="why">Why this amount?</div>' : '') + '</div>' +
        '<div class="amt ' + cls + '">' + amt + '</div></button>';
    }).join('');

    var smart = '';
    if (st.settled) {
      smart = '<div class="banner-settled">🎉 All settled. Nobody owes anything.</div>';
    } else if (forMe.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">' + nameOf(trip, forMe[0].fromId, 'You') + ' says they paid you ' + rupees(forMe[0].amount) +
        '<span class="small">Tap to confirm' + (forMe.length > 1 ? ' (' + (forMe.length - 1) + ' more waiting)' : '') + '</span></span><span class="go">›</span></button>';
    } else if (!pays.length && waiting.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">Almost settled<span class="small">' + plural(waiting.length, 'payment') +
        ' waiting to be confirmed</span></span><span class="go">›</span></button>';
    } else if (pays.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">' + plural(pays.length, 'payment') +
        ' settle everyone<span class="small">Tap to see who pays whom</span></span><span class="go">›</span></button>';
    }

    return '<div class="tc-' + esc(trip.color) + '"><header class="hero">' +
      '<div class="hero-top"><a class="back" href="#/">← Trips</a></div>' +
      '<div class="hero-row"><div class="hero-text">' +
      '<p class="eyebrow">' + esc(trip.emoji) + ' ' + plural(n, 'friend') + '</p>' +
      '<h1>' + esc(trip.name) + '</h1>' +
      (n ? '<div class="avatars">' + avatars + '</div>' : '') + '</div>' +
      '<div class="total-card"><div class="label">Total spent</div><div class="big">' + rupees(total) + '</div>' +
      '<div class="sub">' + (n ? '≈ ' + rupees(each) + ' each' : 'add friends') + '</div></div></div></header></div>' +

      mePicker + smart +
      '<div class="section-head"><h2>Friends</h2></div>' +
      '<div class="card"><div class="friends-row">' + friendPills +
      '<button class="pill add" data-action="open-friends">＋ ' + (n ? 'Add / remove' : 'Add friends') + '</button>' +
      '<button class="pill add" data-action="share">🔗 Share link</button>' +
      '<button class="pill add" data-action="share-whatsapp">💬 WhatsApp</button></div></div>' +

      '<div class="section-head"><h2>Balances</h2></div>' +
      '<div class="card">' + (n ? balanceRows : '<p class="empty">Add your friends to see who owes what.</p>') + '</div>' +

      '<div class="section-head"><h2>Timeline</h2></div>' +
      (trip.expenses.length || trip.payments.length
        ? timelineHtml(trip)
        : '<div class="card"><p class="empty">No expenses yet. Tap the button below to add the first one.</p></div>') +

      '<button class="danger-link" data-action="ask-delete-trip">Delete this trip</button>' +
      navHtml('trips');
  }

  // A short burst of confetti. Skipped for people who asked their phone for less motion.
  function confetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cols = ['#EF5B3A', '#F5A623', '#1E8E5A', '#7ED9A6', '#D6407F', '#0F1B3D'];
    for (var i = 0; i < 40; i++) {
      var p = document.createElement('div');
      p.className = 'confetti-piece';
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = cols[i % cols.length];
      p.style.animationDelay = (Math.random() * 0.5) + 's';
      p.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
      document.body.appendChild(p);
      (function (el) { setTimeout(function () { el.remove(); }, 3200); })(p);
    }
  }
  // Celebrate when a trip becomes settled while you are looking at it (once per trip state).
  function maybeCelebrate(trip) {
    var st = statusOf(trip);
    var key = trip.code + ':' + trip.expenses.length + ':' + trip.payments.length;
    if (!st.settled) { wasOpen[trip.code] = true; return; }
    if (wasOpen[trip.code] && !confettiDone[key]) { confettiDone[key] = true; confetti(); }
  }

  function render() {
    var code = codeFromUrl();
    if (!code) {
      state.code = null; state.trip = null; state.error = null;
      appEl.innerHTML = homeView();
      loadHomeCards();
      if (currentPage() === 'you') loadProfile();
      return;
    }
    if (state.code !== code) {
      state.code = code; state.trip = null; state.error = null;
      loadTrip(code, false);
    }
    if (state.trip) {
      appEl.innerHTML = tripView(state.trip);
      homeCache[code] = state.trip;
      maybeCelebrate(state.trip);
    } else if (state.error && state.error.notFound) {
      appEl.innerHTML = messageView('Trip not found',
        'This link doesn\'t match any trip. It may be mistyped, or the trip was deleted.',
        '<a class="btn-primary" style="display:inline-flex;align-items:center" href="#/">Back to your trips</a>');
    } else if (state.error) {
      appEl.innerHTML = messageView('Couldn\'t load the trip', state.error.message,
        '<button class="btn-primary" data-action="retry">Try again</button>');
    } else {
      appEl.innerHTML = messageView('Loading…', 'Getting your trip.', '');
    }
  }

  // ---------- sheets (pop-ups from the bottom) ----------
  function openSheet(html) {
    sheetEl.innerHTML = '<div class="overlay" data-action="close-sheet-bg"><div class="sheet" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
    var first = sheetEl.querySelector('input[type=text], select');
    if (first) first.focus();
  }
  function closeSheet() {
    sheetEl.innerHTML = '';
    document.body.style.overflow = '';
  }
  function sheetHead(title) {
    return '<div class="sheet-head"><h2>' + esc(title) + '</h2>' +
      '<button class="icon-btn" data-action="close-sheet" aria-label="Close">✕</button></div>';
  }

  function openFriends(trip, message) {
    var pills = trip.friends.map(function (f) {
      return '<span class="pill">' + avatar(trip, f, 'sm') + label(trip, f) +
        '<button class="icon-btn" style="width:32px;height:32px;margin-left:-4px" data-action="remove-friend" data-id="' + esc(f.id) +
        '" aria-label="Remove ' + esc(f.name) + '">✕</button></span>';
    }).join('');
    openSheet(sheetHead('Add friends') +
      '<p class="hint">Add the other people on the trip. You are already in.</p>' +
      '<form data-form="add-friend"><label for="friend-name">Friend\'s name</label>' +
      '<div class="inline"><input id="friend-name" name="name" type="text" maxlength="20" autocomplete="off" placeholder="e.g. Priya">' +
      '<button class="btn-primary" type="submit">Add</button></div>' +
      '<p class="error" data-error>' + esc(message || '') + '</p></form>' +
      (trip.friends.length ? '<div class="friends-row">' + pills + '</div>' : '') +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:10px">Done</button>');
  }

  function openExpense(trip, existing) {
    if (trip.friends.length < 2) {
      openFriends(trip, 'Add at least 2 friends before adding an expense.');
      return;
    }
    var payerOpts = trip.friends.map(function (f) {
      var pick = existing ? existing.payerId === f.id : isMe(trip, f);
      return '<option value="' + esc(f.id) + '"' + (pick ? ' selected' : '') + '>' + label(trip, f) + '</option>';
    }).join('');
    var chips = trip.friends.map(function (f) {
      var on = existing ? existing.splitIds.indexOf(f.id) !== -1 : true;
      return '<label class="chip"><input type="checkbox" name="split" value="' + esc(f.id) + '"' + (on ? ' checked' : '') + '><span>' + label(trip, f) + '</span></label>';
    }).join('');
    var editing = !!existing;
    openSheet(sheetHead(editing ? 'Edit expense' : 'Add expense') +
      '<form data-form="add-expense" novalidate' + (editing ? ' data-edit-id="' + esc(existing.id) + '"' : '') + '>' +
      '<label for="exp-title">What was it for?</label>' +
      '<input id="exp-title" name="title" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Beach shack dinner" value="' + (editing ? esc(existing.title) : '') + '">' +
      '<label for="exp-amount">Amount (whole rupees)</label>' +
      '<div class="amount-wrap"><span>₹</span><input id="exp-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="' + (editing ? existing.amount : '') + '"></div>' +
      '<label for="exp-payer">Who paid?</label><select id="exp-payer" name="payer">' + payerOpts + '</select>' +
      '<label for="exp-bill">' + (editing && existing.hasBill ? 'Replace the bill picture (optional)' : 'Bill picture (optional)') + '</label>' +
      '<input id="exp-bill" name="bill" type="file" accept="image/png,image/jpeg" class="file-input">' +
      '<p class="hint" style="margin-top:4px">PNG or JPG. We shrink it so it saves fast.' + (editing && existing.hasBill ? ' A bill is attached now; leave this empty to keep it.' : '') + '</p>' +
      (editing && existing.hasBill ? '<label class="chip" style="margin-top:8px"><input type="checkbox" name="removeBill"><span>Remove the current bill</span></label>' : '') +
      '<label for="exp-note">Note (optional)</label>' +
      '<input id="exp-note" name="note" type="text" maxlength="80" autocomplete="off" placeholder="e.g. Cash, the cab driver had no change" value="' + (editing ? esc(existing.note) : '') + '">' +
      '<fieldset><legend>Split equally between</legend><div class="chips">' + chips + '</div></fieldset>' +
      '<p class="preview" data-preview></p><p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit">' + (editing ? 'Save changes' : 'Save expense') + '</button></form>');
    if (editing) updatePreview(sheetEl.querySelector('[data-form=add-expense]'));
  }

  // An in-page "are you sure?" (not the browser's pop-up, which looks different on every phone).
  function openConfirm(message, buttonLabel, action, id) {
    openSheet(sheetHead('Are you sure?') +
      '<p style="margin-top:12px;overflow-wrap:anywhere">' + esc(message) + '</p>' +
      '<p class="error" data-error></p>' +
      '<div class="inline" style="margin-top:12px">' +
      '<button class="btn-plain" data-action="close-sheet" style="flex:1">Cancel</button>' +
      '<button class="btn-danger" data-action="' + action + '" data-id="' + esc(id) + '" style="flex:1">' + esc(buttonLabel) + '</button></div>');
  }

  function hasTrip() { return !!state.trip; }
  function openWhatsApp(text) {
    // Opens WhatsApp (app on phones, WhatsApp Web on computers) with the message ready. The person picks who gets it.
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  function tripUrl(trip) { return location.href.split('#')[0] + '#/t/' + trip.code; }

  function openSettle(trip) {
    var pays = Calc.toPay(trip);
    var waiting = trip.payments.filter(function (p) { return !p.confirmed; });
    var body = '';
    if (waiting.length) {
      body += '<h3 class="sheet-sub">Waiting to be confirmed</h3>' + waiting.map(function (p) {
        var from = friendById(trip, p.fromId), to = friendById(trip, p.toId);
        if (!from || !to) return '';
        var btns = '';
        if (isMe(trip, to)) {
          btns = '<button class="btn-plain" data-action="ask-delete-payment" data-id="' + esc(p.id) + '">Not received</button>' +
            '<button class="btn-coral" data-action="confirm-payment" data-id="' + esc(p.id) + '">Yes, I got it</button>';
        } else if (isMe(trip, from)) {
          btns = '<button class="btn-plain" data-action="ask-delete-payment" data-id="' + esc(p.id) + '">Undo</button>';
        }
        return payLine(trip, from, to, p.amount, btns, 'Waiting for ' + nameOf(trip, p.toId, 'you') + ' to confirm');
      }).join('');
    }
    if (pays.length) {
      body += (waiting.length ? '<h3 class="sheet-sub">Still to pay</h3>' : '') +
        '<p class="hint">' + plural(pays.length, 'payment') + ' settle' + (pays.length === 1 ? 's' : '') + ' everyone. This is the fewest possible.</p>' +
        (trip.paymentsOn && !getFriendMe(trip) ? '<p class="hint">To mark a payment, close this and tap your name under "Which one is you?".</p>' : '') +
        pays.map(function (p) {
          var from = friendById(trip, p.from), to = friendById(trip, p.to);
          var data = ' data-from="' + esc(p.from) + '" data-to="' + esc(p.to) + '" data-amount="' + p.amount + '"';
          var btns = '';
          if (isMe(trip, to)) {
            btns = '<button class="btn-coral" data-action="open-nudge"' + data + '>Nudge</button>' +
              (trip.paymentsOn ? '<button class="btn-plain" data-action="open-record"' + data + '>I got the money</button>' : '');
          } else if (isMe(trip, from)) {
            btns = (to.has_qr ? '<button class="btn-coral" data-action="open-pay"' + data + '>Pay</button>' : '') +
              (trip.paymentsOn ? '<button class="btn-plain" data-action="open-record"' + data + '>I\'ve paid</button>' : '');
          }
          return payLine(trip, from, to, p.amount, btns, '');
        }).join('');
    }
    if (!pays.length && !waiting.length) {
      body = '<div class="all-settled"><div class="big">🎉</div><p>' +
        (trip.expenses.length ? 'All settled. Nobody owes anything.' : 'Nothing to settle yet. Add some expenses first.') + '</p></div>';
      var key = trip.code + ':' + trip.expenses.length + ':' + trip.payments.length;
      if (trip.expenses.length && !confettiDone[key]) { confettiDone[key] = true; setTimeout(confetti, 150); }
    }
    openSheet(sheetHead('Settle smart') + body + '<p class="error" data-error></p>' +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }
  function payLine(trip, from, to, amount, btns, note) {
    return '<div class="pay-line">' + avatar(trip, from, 'sm') +
      '<div class="grow"><b>' + label(trip, from) + '</b> <span class="arrow">→</span> <b>' + label(trip, to) + '</b>' +
      (note ? '<div class="hint">' + note + '</div>' : '') + '</div>' +
      '<div class="amt">' + rupees(amount) + '</div>' + (btns ? '<div class="pay-btns">' + btns + '</div>' : '') + '</div>';
  }

  // Record a payment. The payer's entry waits for the receiver; the receiver's own entry counts at once.
  function openRecord(trip, fromId, toId, amount) {
    var from = friendById(trip, fromId), to = friendById(trip, toId);
    if (!from || !to) return;
    var mineToGet = isMe(trip, to);
    openSheet(sheetHead(mineToGet ? 'Money from ' + from.name : 'You paid ' + to.name) +
      '<p class="hint" style="margin-top:8px">' + (mineToGet
        ? 'Only save this once the money has reached you. Balances change straight away.'
        : 'This doesn\'t send any money. It tells ' + esc(to.name) + ' you paid, and balances change when they confirm.') + '</p>' +
      '<form data-form="record" novalidate data-from="' + esc(fromId) + '" data-to="' + esc(toId) + '">' +
      '<label for="rec-amount">Amount (whole rupees)</label>' +
      '<div class="amount-wrap"><span>₹</span><input id="rec-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" value="' + amount + '"></div>' +
      '<p class="hint" style="margin-top:4px">Paid only part of it? Change the amount.</p>' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit">' + (mineToGet ? 'I got the money' : 'I\'ve paid') + '</button></form>');
  }
  // After a payment changes: fetch the trip again and show the updated list.
  function reloadAndSettle(code) {
    return loadTrip(code, true).then(function () { if (state.trip) openSettle(state.trip); });
  }

  // "Why this amount?" for one person: every expense that changed their balance.
  function openWhy(trip, friendId) {
    var f = friendById(trip, friendId);
    if (!f) return;
    var lines = Calc.breakdown(trip, friendId);
    var bal = Calc.balances(trip)[friendId];
    var rows = lines.map(function (l) {
      var parts = [];
      if (l.sentTo || l.gotFrom) {
        parts.push('payment');
        l.title = l.sentTo ? 'Paid ' + friendById(trip, l.sentTo).name : 'Got money from ' + friendById(trip, l.gotFrom).name;
      } else {
        if (l.paid) parts.push('paid ' + rupees(l.paid));
        parts.push('share ' + rupees(l.share));
      }
      var cls = l.net > 0 ? 'pos' : l.net < 0 ? 'neg' : 'zero';
      return '<div class="why-line"><div class="what">' + esc(l.title) + '<small>' + parts.join(', ') + '</small></div>' +
        '<div class="num ' + cls + '">' + (l.net > 0 ? '+' : l.net < 0 ? '−' : '') + rupees(Math.abs(l.net)) + '</div></div>';
    }).join('');
    var cls = bal > 0 ? 'pos' : bal < 0 ? 'neg' : 'zero';
    var sentence = bal > 0 ? 'Others owe ' + esc(f.name) + ' this much.' : bal < 0 ? esc(f.name) + ' owes others this much.' : 'Everything evens out.';
    openSheet(sheetHead('Why this amount?') +
      '<p class="hint" style="margin-top:8px"><b>' + label(trip, f) + '</b>: each line is what they paid minus their share. Confirmed payments count too.</p>' +
      '<div style="margin-top:8px">' + (rows || '<p class="empty">No expenses involve ' + esc(f.name) + ' yet.</p>') + '</div>' +
      '<div class="why-total"><span>Total</span><span class="' + cls + '">' + (bal > 0 ? '+' : bal < 0 ? '−' : '') + rupees(Math.abs(bal)) + '</span></div>' +
      '<p class="hint" style="margin-top:6px">' + sentence + '</p>' +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }

  // "How was this split?" for one expense.
  function openHow(trip, expenseId) {
    var e = trip.expenses.filter(function (x) { return x.id === expenseId; })[0];
    if (!e) return;
    var ids = e.splitIds.filter(function (id) { return friendById(trip, id); });
    var s = Calc.shares(e.amount, ids);
    var base = ids.length ? Math.floor(e.amount / ids.length) : 0;
    var extra = ids.length ? e.amount - base * ids.length : 0;
    var payer = friendById(trip, e.payerId);
    var rows = ids.map(function (id) {
      var f = friendById(trip, id);
      return '<div class="pay-line">' + avatar(trip, f, 'sm') + '<div class="grow">' + label(trip, f) + '</div><div class="amt">' + rupees(s[id]) + '</div></div>';
    }).join('');
    openSheet(sheetHead('How was this split?') +
      '<p class="big-line">' + esc(e.title) + '</p>' +
      '<div class="math-box">' + (payer ? '<b>' + label(trip, payer) + '</b> paid ' : 'Paid ') + rupees(e.amount) +
      '.<br>' + rupees(e.amount) + ' ÷ ' + plural(ids.length, 'person') + ' = ' + (extra ? 'about ' : '') + rupees(base) + ' each' +
      (extra ? '.<br>' + plural(extra, 'person') + ' pays ₹1 extra, so the shares add up to exactly ' + rupees(e.amount) + '.' : '.') + '</div>' +
      rows +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }

  // A pay QR or a bill, fetched only when asked for (they are bigger than the rest of the trip).
  function openPicture(title, intro, fetcher, buttons) {
    openSheet(sheetHead(title) + '<p class="hint" style="margin-top:8px">' + intro + '</p>' +
      '<div class="pic-box" data-pic><p class="empty">Loading…</p></div>' + (buttons || '') +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
    fetcher().then(function (data) {
      var box = sheetEl.querySelector('[data-pic]');
      if (!box) return;
      box.innerHTML = data ? '<img class="pic" alt="' + esc(title) + '" src="' + esc(data) + '">' : '<p class="empty">Nothing to show.</p>';
    }, function (err) {
      var box = sheetEl.querySelector('[data-pic]');
      if (box) box.innerHTML = '<p class="error">' + esc(err.message) + '</p>';
    });
  }
  function openBill(trip, expenseId) {
    var e = trip.expenses.filter(function (x) { return x.id === expenseId; })[0];
    openPicture('Bill' + (e ? ': ' + e.title : ''), 'Anyone with this trip\'s link can see this picture.', function () { return Api.getBill(trip.code, expenseId); });
  }
  function openPay(trip, toId, amount) {
    var f = friendById(trip, toId);
    if (!f) return;
    openPicture('Pay ' + f.name + ' ' + rupees(amount), 'Scan this with any UPI app (GPay, PhonePe, Paytm), type ' + rupees(amount) + ', and pay.',
      function () { return Api.getPayQr(trip.code, toId); },
      trip.paymentsOn && trip.meId ? '<button class="btn-primary big" data-action="open-record" data-from="' + esc(trip.meId) + '" data-to="' + esc(toId) +
        '" data-amount="' + amount + '">I\'ve paid</button>' : '');
  }

  // ---------- my profile (logged in only) ----------
  var profileCache = null;
  function loadProfile() {
    if (!Auth.isLoggedIn()) { profileCache = null; return; }
    Api.getProfile().then(function (p) {
      profileCache = p; renderDyn();
      // If you have not typed anything yet, show the name saved on your account.
      var f = document.querySelector('[data-form=my-name]');
      if (f && p.name && f.elements.name.value === f.getAttribute('data-original')) {
        f.elements.name.value = p.name; f.setAttribute('data-original', p.name);
      }
    }, function () { /* offline */ });
  }
  function profileCardHtml() {
    var p = profileCache;
    if (!p) return '<div class="card roomy" style="margin-top:14px"><p class="empty">Loading your profile…</p></div>';
    var name = p.name || Store.getMyName() || Auth.email();
    var photo = p.avatar
      ? '<span class="av big-av" role="img" aria-label="Your photo" style="background:url(' + esc(p.avatar) + ') center/cover"></span>'
      : '<span class="av big-av" style="background:#4B4FA8">' + esc((name || '?').charAt(0).toUpperCase()) + '</span>';
    return '<div class="card roomy" style="margin-top:14px"><div class="profile-top">' + photo +
      '<div class="grow"><p><b>Your photo</b></p><p class="hint">Friends in your trips see it instead of your initial.</p></div></div>' +
      '<label class="file-btn">' + (p.avatar ? 'Change photo' : 'Add photo') + '<input type="file" accept="image/png,image/jpeg" data-upload="avatar"></label>' +
      (p.avatar ? '<button class="link-btn" data-action="remove-avatar">Remove photo</button>' : '') +
      '<p class="error" data-error="avatar"></p></div>' +
      '<div class="card roomy" style="margin-top:14px"><p><b>Your payment QR</b></p>' +
      '<p class="hint" style="margin-top:4px">Upload the QR from your UPI app (GPay, PhonePe, Paytm). Friends who owe you see a <b>Pay</b> button with this QR. Anyone with a trip link you joined could see it, so only add one you are happy to share.</p>' +
      (p.pay_qr ? '<img class="pic" alt="Your payment QR" src="' + esc(p.pay_qr) + '" style="margin-top:10px">' : '') +
      '<label class="file-btn">' + (p.pay_qr ? 'Change QR' : 'Add QR') + '<input type="file" accept="image/png,image/jpeg" data-upload="qr"></label>' +
      (p.pay_qr ? '<button class="link-btn" data-action="remove-qr">Remove QR</button>' : '') +
      '<p class="error" data-error="qr"></p></div>';
  }
  function showUploadError(kind, msg) {
    var el = document.querySelector('[data-error="' + kind + '"]');
    if (el) el.textContent = msg;
  }

  // A friendly reminder message. We only open the phone's share menu; the person sends it themselves.
  function nudgeText(tone, name, amount, tripName, url) {
    var a = rupees(amount);
    if (tone === 'quick') return 'Quick reminder: ' + a + ' for "' + tripName + '". Thanks! ' + url;
    if (tone === 'fun') return 'Hey ' + name + ', your ' + a + ' for "' + tripName + '" is feeling lonely 😄 Whenever you\'re ready! ' + url;
    return 'Hi ' + name + '! Whenever you get a chance, could you send me ' + a + ' for "' + tripName + '"? Details here: ' + url;
  }
  function openNudge(trip, fromId, amount) {
    var f = friendById(trip, fromId);
    if (!f) return;
    var first = nudgeText('gentle', f.name, amount, trip.name, tripUrl(trip));
    openSheet(sheetHead('Nudge ' + f.name) +
      '<p class="hint" style="margin-top:8px">Pick a tone. Your phone\'s share menu opens and you send it yourself. We don\'t send anything.</p>' +
      '<form data-form="nudge" data-name="' + esc(f.name) + '" data-amount="' + amount + '">' +
      '<label class="tone"><input type="radio" name="tone" value="gentle" checked><span>Gentle: "Whenever you get a chance…"</span></label>' +
      '<label class="tone"><input type="radio" name="tone" value="quick"><span>Quick reminder</span></label>' +
      '<label class="tone"><input type="radio" name="tone" value="fun"><span>Playful 😄</span></label>' +
      '<div class="msg-preview" data-msg>' + esc(first) + '</div>' +
      '<button class="btn-primary big" type="submit">Share message</button>' +
      '<button class="btn-wa" type="button" data-action="nudge-whatsapp">Send on WhatsApp</button>' +
      '<label for="nudge-email">Or send by email</label>' +
      '<div class="inline"><input id="nudge-email" name="email" type="text" inputmode="email" autocomplete="off" placeholder="friend@example.com">' +
      '</div><div class="inline" style="margin-top:8px">' +
      '<button class="btn-plain" type="button" data-action="nudge-email" style="flex:1">Open in Gmail</button></div>' +
      '<p class="error" data-error></p></form>');
  }

  function shareLink(trip) {
    var url = location.href.split('#')[0] + '#/t/' + trip.code;
    if (navigator.share) {
      navigator.share({ title: trip.name, text: 'Join our trip "' + trip.name + '" on SettleKaro', url: url })
        .catch(function () { /* the person closed the share menu */ });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { showLinkSheet(url); });
    } else {
      showLinkSheet(url);
    }
  }
  function showLinkSheet(url) {
    openSheet(sheetHead('Share link') +
      '<p class="hint">Anyone with this link can see and change this trip.</p>' +
      '<input type="text" readonly value="' + esc(url) + '" onfocus="this.select()" style="margin-top:12px">' +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }

  // ---------- actions ----------
  function setError(form, msg) {
    var el = form.querySelector('[data-error]');
    if (el) el.textContent = msg;
  }

  document.addEventListener('click', function (ev) {
    var target = ev.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var trip = state.trip;
    var code = state.code;

    if (action === 'close-sheet-bg') {
      if (ev.target === target) closeSheet(); // only a tap on the dark area, not inside the sheet
    } else if (action === 'close-sheet') {
      closeSheet();
    } else if (action === 'nav-plus') {
      if (trip && codeFromUrl()) openExpense(trip);
      else {
        var go = function () { var i = document.getElementById('trip-name'); if (i) i.focus(); };
        if (location.hash !== '#/trips') { location.hash = '#/trips'; setTimeout(go, 50); } else go();
      }
    } else if (action === 'view-bill' && trip) {
      openBill(trip, target.getAttribute('data-id'));
    } else if (action === 'open-pay' && trip) {
      openPay(trip, target.getAttribute('data-to'), parseInt(target.getAttribute('data-amount'), 10));
    } else if (action === 'open-record' && trip) {
      openRecord(trip, target.getAttribute('data-from'), target.getAttribute('data-to'), parseInt(target.getAttribute('data-amount'), 10));
    } else if (action === 'ask-delete-payment' && trip) {
      var pm = trip.payments.filter(function (p) { return p.id === target.getAttribute('data-id'); })[0];
      if (pm) {
        openConfirm('Remove the payment of ' + rupees(pm.amount) + ' from ' + friendById(trip, pm.fromId).name + ' to ' + friendById(trip, pm.toId).name +
          '? It will show as still owed.', 'Remove payment', 'do-delete-payment', pm.id);
      }
    } else if ((action === 'do-delete-payment' || action === 'confirm-payment') && trip) {
      var unlockP = lock(target);
      var payId = target.getAttribute('data-id');
      (action === 'confirm-payment' ? Api.confirmPayment(code, payId) : Api.deletePayment(code, payId)).then(function () {
        toast(action === 'confirm-payment' ? 'Payment confirmed' : 'Payment removed');
        return reloadAndSettle(code);
      }, function (err) {
        unlockP();
        setError(sheetEl, err.message);
      });
    } else if (action === 'remove-avatar') {
      Api.setAvatar(null).then(function () { if (profileCache) profileCache.avatar = null; renderDyn(); }, function (err) { showUploadError('avatar', err.message); });
    } else if (action === 'remove-qr') {
      Api.setPayQr(null).then(function () { if (profileCache) profileCache.pay_qr = null; renderDyn(); }, function (err) { showUploadError('qr', err.message); });
    } else if (action === 'share-whatsapp' && trip) {
      openWhatsApp('Join our trip "' + trip.name + '" on SettleKaro: ' + tripUrl(trip));
    } else if (action === 'nudge-whatsapp' && trip) {
      var wform = target.closest('form');
      openWhatsApp(nudgeText(wform.querySelector('input[name=tone]:checked').value, wform.getAttribute('data-name'),
        parseInt(wform.getAttribute('data-amount'), 10), trip.name, tripUrl(trip)));
    } else if (action === 'nudge-email' && trip) {
      var nform = target.closest('form');
      var email = nform.elements.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError(nform, 'Type a valid email, like friend@example.com.'); return; }
      setError(nform, '');
      var amt = parseInt(nform.getAttribute('data-amount'), 10);
      var body = nudgeText(nform.querySelector('input[name=tone]:checked').value, nform.getAttribute('data-name'), amt, trip.name, tripUrl(trip));
      // Opens a ready-written draft. The person presses send; we keep nothing.
      var subject = 'Reminder: ' + rupees(amt) + ' for ' + trip.name;
      window.open('https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(email) +
        '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body), '_blank', 'noopener');
      toast('Opening your draft…');
    } else if (action === 'logout') {
      Auth.logout().then(function () { synced = {}; render(); toast('Logged out'); });
    } else if (action === 'login-reset') {
      loginState = { step: 'email', email: '' }; render();
    } else if (action === 'login-resend') {
      var unlockR = lock(target);
      Auth.sendCode(loginState.email).then(function () { unlockR(); toast('New code sent'); },
        function (err) { unlockR(); var f = target.closest('form'); if (f) setError(f, err.message); });
    } else if (action === 'retry') {
      state.code = null; render();
    } else if (action === 'open-friends' && trip) {
      openFriends(trip);
    } else if (action === 'open-expense' && trip) {
      openExpense(trip);
    } else if (action === 'open-settle' && trip) {
      openSettle(trip);
    } else if (action === 'why' && trip) {
      openWhy(trip, target.getAttribute('data-id'));
    } else if (action === 'how-split' && trip) {
      openHow(trip, target.getAttribute('data-id'));
    } else if (action === 'open-nudge' && trip) {
      openNudge(trip, target.getAttribute('data-from'), parseInt(target.getAttribute('data-amount'), 10));
    } else if (action === 'share' && trip) {
      shareLink(trip);
    } else if (action === 'set-me' && trip) {
      var meId = target.getAttribute('data-id');
      Store.setMe(code, meId);
      trip.meId = meId;
      var me = getFriendMe(trip);
      if (me) Store.setMyName(me.name);
      syncLink(code);
      render();
    } else if (action === 'remove-friend' && trip) {
      var fid = target.getAttribute('data-id');
      if (trip.payments.some(function (p) { return p.fromId === fid || p.toId === fid; })) {
        openFriends(trip, friendById(trip, fid).name + ' is part of a payment, so they can\'t be removed.');
        return;
      }
      var unlock = lock(target);
      Api.removeFriend(code, fid).then(function () {
        return loadTrip(code, true);
      }).then(function () {
        if (state.trip) openFriends(state.trip);
      }, function (err) {
        unlock();
        openFriends(trip, err.message);
      });
    } else if (action === 'edit-expense' && trip) {
      var exE = trip.expenses.filter(function (e) { return e.id === target.getAttribute('data-id'); })[0];
      if (exE) openExpense(trip, exE);
    } else if (action === 'ask-delete-expense' && trip) {
      var ex = trip.expenses.filter(function (e) { return e.id === target.getAttribute('data-id'); })[0];
      if (ex) openConfirm('Delete the expense "' + ex.title + '" (' + rupees(ex.amount) + ')?', 'Delete expense', 'do-delete-expense', ex.id);
    } else if (action === 'do-delete-expense' && trip) {
      var unlockE = lock(target);
      Api.deleteExpense(code, target.getAttribute('data-id')).then(function () {
        closeSheet();
        return loadTrip(code, true);
      }, function (err) {
        unlockE();
        var box = sheetEl.querySelector('[data-error]');
        if (box) box.textContent = err.message;
      });
    } else if (action === 'ask-delete-trip' && trip) {
      openConfirm('Delete the trip "' + trip.name + '"? It disappears for everyone with the link, and is erased for good after 30 days.',
        'Delete trip', 'do-delete-trip', code);
    } else if (action === 'do-delete-trip') {
      var unlockT = lock(target);
      Api.deleteTrip(target.getAttribute('data-id')).then(function () {
        Store.forget(target.getAttribute('data-id'));
        closeSheet();
        if (location.hash !== '#/') location.hash = '#/'; else render();
      }, function (err) {
        unlockT();
        var box = sheetEl.querySelector('[data-error]');
        if (box) box.textContent = err.message;
      });
    }
  });

  document.addEventListener('submit', function (ev) {
    var form = ev.target.closest('[data-form]');
    if (!form) return;
    ev.preventDefault();
    var kind = form.getAttribute('data-form');
    var trip = state.trip;
    var code = state.code;
    var unlock;

    if (kind === 'login-email') {
      var em = form.elements.email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setError(form, 'Type a valid email, like you@example.com.'); return; }
      setError(form, '');
      unlock = lock(form);
      Auth.sendCode(em).then(function () {
        loginState = { step: 'code', email: em }; render();
      }, function (err) { unlock(); setError(form, err.message); });
      return;
    }
    if (kind === 'login-code') {
      var cd = form.elements.code.value.replace(/\s/g, '');
      if (!/^\d{6,8}$/.test(cd)) { setError(form, 'Type the 6-digit code from your email.'); return; }
      setError(form, '');
      unlock = lock(form);
      Auth.verify(loginState.email, cd).then(function () {
        loginState = { step: 'email', email: '' };
        synced = {};
        toast('Logged in');
        return syncAccount();
      }).then(function () { toast('Logged in. Add a photo and your payment QR if you like.'); if (location.hash === '#/you') render(); else location.hash = '#/you'; }, function (err) { unlock(); setError(form, err.message); });
      return;
    }
    if (kind === 'my-name') {
      var nm = form.elements.name.value.trim();
      if (!nm) { setError(form, 'Type your name.'); return; }
      Store.setMyName(nm); setError(form, '');
      if (Auth.isLoggedIn()) {
        Api.saveProfile(nm).then(function () {
          if (profileCache) profileCache.name = nm;
          form.setAttribute('data-original', nm);
          form.querySelector('button[type=submit]').disabled = true;
          toast('Name updated');
        }, function (err) { setError(form, err.message); });
      } else { toast('Saved'); }
      return;
    }
    if (kind === 'nudge' && trip) {
      var msg = nudgeText(form.querySelector('input[name=tone]:checked').value, form.getAttribute('data-name'),
        parseInt(form.getAttribute('data-amount'), 10), trip.name, tripUrl(trip));
      if (navigator.share) {
        navigator.share({ text: msg }).then(closeSheet, function () { /* the person closed the share menu */ });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(function () { closeSheet(); toast('Message copied. Paste it in your chat.'); },
          function () { toast('Could not copy. Select the message and copy it.'); });
      } else {
        toast('Select the message and copy it.');
      }
      return;
    }
    if (kind === 'record' && trip) {
      var rawPaid = form.elements.amount.value.trim();
      var paidAmount = /^\d+$/.test(rawPaid) ? parseInt(rawPaid, 10) : 0;
      if (rawPaid.indexOf('.') !== -1) { setError(form, 'Whole rupees only, no paise. Remove the dot and what follows.'); return; }
      if (paidAmount < 1) { setError(form, 'Enter an amount of at least ₹1.'); return; }
      if (paidAmount > MAX_AMOUNT) { setError(form, 'That amount is too large.'); return; }
      setError(form, '');
      unlock = lock(form);
      var received = form.getAttribute('data-to') === trip.meId;
      Api.addPayment(code, form.getAttribute('data-from'), form.getAttribute('data-to'), paidAmount, received).then(function () {
        toast(received ? 'Payment saved' : 'Saved. Waiting for them to confirm.');
        return reloadAndSettle(code);
      }, function (err) { unlock(); setError(form, err.message); });
      return;
    }
    if (kind === 'new-trip') {
      var name = form.elements.name.value.trim();
      var myName = form.elements.me.value.trim();
      if (!name) { setError(form, 'Give your trip a name.'); return; }
      if (!myName) { setError(form, 'Type your name so your friends know who you are.'); return; }
      setError(form, '');
      unlock = lock(form);
      var color = 'indigo'; // one look for every trip
      var emoji = form.querySelector('input[name=emoji]:checked').value;
      Api.createTrip(name, myName, color, emoji).then(function (res) {
        Store.setMyName(myName);
        Store.remember(res.code, name, color, emoji);
        Store.setMe(res.code, res.my_friend_id);
        syncLink(res.code);
        location.hash = '#/t/' + res.code;
      }, function (err) {
        unlock();
        setError(form, err.message);
      });

    } else if (kind === 'add-friend' && trip) {
      var fname = form.elements.name.value.trim();
      if (!fname) { setError(form, 'Type a name first.'); return; }
      var dup = trip.friends.some(function (f) { return f.name.toLowerCase() === fname.toLowerCase(); });
      if (dup) { setError(form, fname + ' is already on this trip.'); return; }
      setError(form, '');
      unlock = lock(form);
      Api.addFriend(code, fname).then(function () {
        return loadTrip(code, true);
      }).then(function () {
        if (state.trip) openFriends(state.trip);
      }, function (err) {
        unlock();
        setError(form, err.message);
      });

    } else if (kind === 'add-expense' && trip) {
      var title = form.elements.title.value.trim();
      var rawAmount = form.elements.amount.value.trim();
      if (rawAmount.indexOf('.') !== -1) { setError(form, 'Whole rupees only, no paise. Remove the dot and what follows.'); return; }
      var amount = /^\d+$/.test(rawAmount) ? parseInt(rawAmount, 10) : 0;
      var splitIds = Array.prototype.slice.call(form.querySelectorAll('input[name=split]:checked')).map(function (c) { return c.value; });
      if (!title) { setError(form, 'Say what the expense was for.'); return; }
      if (!amount || amount < 1) { setError(form, 'Enter an amount of at least ₹1.'); return; }
      if (amount > MAX_AMOUNT) { setError(form, 'That amount is too large.'); return; }
      if (splitIds.length === 0) { setError(form, 'Pick at least one person to split between.'); return; }
      setError(form, '');
      unlock = lock(form);
      var billFile = form.elements.bill && form.elements.bill.files && form.elements.bill.files[0];
      var editId = form.getAttribute('data-edit-id');
      var billP = billFile ? Img.bill(billFile) : Promise.resolve(null);
      billP.then(function (bill) {
        var note = form.elements.note.value.trim();
        if (editId) {
          var action = bill ? 'replace' : (form.elements.removeBill && form.elements.removeBill.checked ? 'remove' : 'keep');
          return Api.updateExpense(code, editId, title, amount, form.elements.payer.value, splitIds, note, bill, action);
        }
        return Api.addExpense(code, title, amount, form.elements.payer.value, splitIds, note, bill);
      }).then(function () {
        closeSheet();
        if (editId) toast('Expense updated');
        return loadTrip(code, true);
      }, function (err) {
        unlock();
        setError(form, err.message);
      });
    }
  });

  // Keep the amount to digits only, and show a live "each pays" hint.
  function updatePreview(form) {
    var rawAmount = form.elements.amount.value;
    var amount = /^\d+$/.test(rawAmount) ? parseInt(rawAmount, 10) : 0;
    var n = form.querySelectorAll('input[name=split]:checked').length;
    var el = form.querySelector('[data-preview]');
    if (!amount || !n) { el.textContent = ''; return; }
    var base = Math.floor(amount / n), extra = amount - base * n;
    el.textContent = extra === 0
      ? rupees(base) + ' each'
      : 'About ' + rupees(base) + ' each (' + plural(extra, 'person') + ' pays ₹1 extra so it adds up)';
  }
  document.addEventListener('input', function (ev) {
    var nameForm = ev.target.closest('[data-form=my-name]');
    if (nameForm) {
      var now = nameForm.elements.name.value.trim();
      nameForm.querySelector('button[type=submit]').disabled = !now || now === nameForm.getAttribute('data-original');
      setError(nameForm, '');
      return;
    }
    var form = ev.target.closest('[data-form=add-expense]');
    if (!form) return;
    if (ev.target.name === 'amount') {
      // Keep digits (and a dot, so a paise entry stays visible and gets refused, never silently changed).
      ev.target.value = ev.target.value.replace(/[^\d.]/g, '').slice(0, 10);
      setError(form, ev.target.value.indexOf('.') !== -1 ? 'Whole rupees only, no paise. Remove the dot and what follows.' : '');
    }
    updatePreview(form);
  });
  document.addEventListener('change', function (ev) {
    var up = ev.target.getAttribute && ev.target.getAttribute('data-upload');
    if (up) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      showUploadError(up, 'Saving…');
      (up === 'avatar' ? Img.avatar(file) : Img.qr(file)).then(function (data) {
        return (up === 'avatar' ? Api.setAvatar(data) : Api.setPayQr(data)).then(function () {
          if (profileCache) { if (up === 'avatar') profileCache.avatar = data; else profileCache.pay_qr = data; }
          renderDyn();
        });
      }).catch(function (err) { showUploadError(up, err.message); });
      return;
    }
    var nf = ev.target.closest('[data-form=nudge]');
    if (nf && hasTrip()) {
      nf.querySelector('[data-msg]').textContent = nudgeText(nf.querySelector('input[name=tone]:checked').value,
        nf.getAttribute('data-name'), parseInt(nf.getAttribute('data-amount'), 10), state.trip.name, tripUrl(state.trip));
      return;
    }
    var form = ev.target.closest('[data-form=add-expense]');
    if (form) updatePreview(form);
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') closeSheet();
  });

  // Pick up what friends added on their phones: when you come back to the page, and every 20 seconds.
  function refreshQuietly() {
    if (state.trip && state.code && !document.hidden) loadTrip(state.code, true);
  }
  document.addEventListener('visibilitychange', refreshQuietly);
  setInterval(function () { if (!sheetEl.firstChild) refreshQuietly(); }, REFRESH_EVERY_MS);

  syncAccount();
  window.addEventListener('hashchange', function () { closeSheet(); render(); window.scrollTo(0, 0); });
  render();
})();
