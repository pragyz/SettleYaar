// The screens: trips list, trip page, and the pop-up sheets.
// Trips live online (see js/api.js). This phone only remembers which trips it has opened.
(function () {
  'use strict';

  var TRIP_EMOJIS = ['🏖️', '🏔️', '🏕️', '🚗', '✈️', '🎉', '🍽️', '🏡'];
  var confettiDone = {};   // trips we already celebrated in this visit
  var wasOpen = {};        // trips we saw with money still owed
  var homeCache = {};      // trip code -> shaped trip, for the home cards
  var MAX_AMOUNT = 10000000;
  var REFRESH_EVERY_MS = 20000;

  // What we are showing right now
  var state = { code: null, trip: null, error: null };
  var filters = { people: 'all', activity: 'all' };   // which tab is picked on Home and Activity
  var pending = null;                                 // something to open once a trip has loaded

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
  function initials(name) {
    var w = String(name).trim().split(/\s+/);
    // Letters only, so "Ravi 😎" shows R and not half an emoji.
    var first = function (x) { var m = String(x || '').match(/[^\s\d!-\/:-@\[-`{-~\u2000-\u2BFF\uD800-\uDFFF\uFE0F]/); return m ? m[0] : ''; };
    return ((first(w[0]) + (w.length > 1 ? first(w[1]) : '')) || Array.from(w[0] || '?')[0]).toUpperCase();
  }
  function avatar(trip, friend, extra) {
    if (friend.avatar) {
      return '<span class="av ' + (extra || '') + '" role="img" aria-label="' + esc(friend.name) + '" style="background:url(' + esc(friend.avatar) + ') center/cover"></span>';
    }
    return '<span class="av ' + (extra || '') + '" aria-hidden="true">' + esc(initials(friend.name)) + '</span>';
  }

  // Simple line icons, drawn here so there is nothing to download.
  var ICONS = {
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    go: '<path d="M9 6l6 6-6 6"/>',
    share: '<path d="M12 15V4M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    wallet: '<path d="M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l11-3v3M16 13h.01"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M16 5.300a3 3 0 0 1 0 5.400M18 14.200c1.900.8 3 2.500 3 4.800"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    user: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-3.700 3-6 7-6s7 2.300 7 6"/>',
    check: '<circle cx="12" cy="12" r="8"/><path d="M8.500 12.200l2.400 2.400 4.600-4.800"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>',
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM10 20v-6h4v6"/>',
    food: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.500 1.500-3.500 4-3.500 8H17"/>',
    car: '<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v2.500M18 16v2.500M7.500 14h.01M16.500 14h.01"/>',
    fuel: '<path d="M5 21V4h9v17M3.500 21h12M5 10h9M14 12h2.500v5a1.500 1.500 0 0 0 3 0V9l-3-3"/>',
    cart: '<path d="M3 4h2l2.500 11h10L20 7H6"/><circle cx="9" cy="19" r="1.300"/><circle cx="16" cy="19" r="1.300"/>',
    ticket: '<path d="M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM14 7v10"/>'
  };
  function ic(name) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  function iconFor(title) {
    var t = title.toLowerCase();
    var map = [
      [/villa|hotel|stay|room|resort|hostel|airbnb|rent/, 'home'],
      [/dinner|lunch|breakfast|food|meal|cafe|restaurant|shack|snack|biryani|pizza|drink|beer/, 'food'],
      [/cab|taxi|uber|ola|auto|bus|train|flight|ticket|metro|scooter|bike|car/, 'car'],
      [/fuel|petrol|diesel|toll/, 'fuel'],
      [/grocer|shop|market|supermarket/, 'cart'],
      [/water|sport|surf|trek|park|entry|show|museum/, 'ticket']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(t)) return ic(map[i][1]);
    return ic('receipt');
  }
  // Money with its sign and colour: + you get back, − you owe.
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + rupees(Math.abs(n)); }
  function tone(n) { return n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero'; }
  function chipFor(n) {
    return n > 0 ? '<span class="tag pos">Owed to you</span>' : n < 0 ? '<span class="tag neg">You owe</span>' : '<span class="tag">All square</span>';
  }
  function tabs(which, options) {
    return '<div class="tabs" role="group">' + options.map(function (o) {
      var on = filters[which] === o[0];
      return '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" data-action="filter" data-which="' + which + '" data-value="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function sectionHead(title, note) {
    return '<div class="section-head"><h2>' + title + '</h2>' + (note ? '<span class="cap">' + note + '</span>' : '') + '</div>';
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
        return { id: p.id, fromId: p.from, toId: p.to, amount: p.amount, confirmed: p.status === 'confirmed', method: p.method || '', date: p.created_at };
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
        if (!have[r.code]) Store.remember(r.code, 'Group');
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

  function loadedTrips() {
    return Store.myTrips().map(function (t) { return homeCache[t.code]; }).filter(Boolean);
  }
  function myBalance(trip) {
    var b = Calc.balances(trip);
    return trip.meId in b ? b[trip.meId] : null;
  }
  // Across every trip: what I'm owed, what I owe, and the difference.
  function totals(trips) {
    var t = { owed: 0, owe: 0, net: 0 };
    trips.forEach(function (trip) {
      var b = myBalance(trip) || 0;
      if (b > 0) t.owed += b; else t.owe -= b;
      t.net += b;
    });
    return t;
  }

  // One row per trip on the Groups page.
  function groupRow(stub) {
    var trip = homeCache[stub.code];
    var b = trip ? myBalance(trip) : null;
    var st = trip ? statusOf(trip) : null;
    var right = !trip ? '' : st.settled ? '<span class="cap">Settled</span>'
      : b ? '<span class="amt ' + tone(b) + '">' + signed(b) + '</span>' : '<span class="cap">' + (trip.expenses.length ? (b === null ? 'Who are you?' : 'All square') : 'New') + '</span>';
    return '<a class="card list-row solo" href="#/t/' + esc(stub.code) + '"><span class="icon">' + esc(trip ? trip.emoji : (stub.emoji || '🏖️')) + '</span>' +
      '<span class="grow"><span class="title">' + esc(trip ? trip.name : (stub.name || 'Group')) + '</span>' +
      '<span class="sub">' + (trip ? plural(trip.friends.length, 'member') + ' · ' + rupees(Calc.total(trip)) + ' spent' : 'Loading…') + '</span></span>' +
      right + '<span class="go">' + ic('go') + '</span></a>';
  }

  // Everyone I still have to pay, or who still has to pay me, trip by trip.
  function peopleRows(trips) {
    var out = [];
    trips.forEach(function (trip) {
      Calc.toPay(trip).forEach(function (p) {
        if (p.from !== trip.meId && p.to !== trip.meId) return;
        var mine = p.to === trip.meId;
        out.push({ trip: trip, friend: friendById(trip, mine ? p.from : p.to), amount: mine ? p.amount : -p.amount });
      });
    });
    return out.sort(function (a, b) { return Math.abs(b.amount) - Math.abs(a.amount); });
  }

  function dynHome() {
    var list = Store.myTrips();
    if (!list.length) {
      return '<div class="card roomy welcome"><h2>No groups yet</h2><p class="hint">Start one for a trip, a flat or a dinner. Or open a link a friend sent you.</p>' +
        '<button class="btn-primary big" data-action="new-group">Start your first group</button></div>';
    }
    var trips = loadedTrips();
    if (!trips.length) return '<p class="empty">Loading your groups…</p>';
    var t = totals(trips);
    var active = trips.filter(function (x) { return !statusOf(x).settled; });
    var html = '<div class="card balance"><div class="line"><span class="cap">Net balance</span>' + chipFor(t.net) + '</div>' +
      '<div class="money">' + signed(t.net) + '</div><p class="sub">Across ' + plural(trips.length, 'group') + '</p>' +
      '<div class="halves"><div><span class="cap">You are owed</span><b class="pos">' + rupees(t.owed) + '</b></div>' +
      '<div><span class="cap">You owe</span><b class="neg">' + rupees(t.owe) + '</b></div></div>' +
      '<div class="two"><button class="btn-primary" data-action="home-split">' + ic('plus') + 'Split expense</button>' +
      '<button class="btn-plain" data-action="home-settle">Settle up</button></div></div>';

    var tiles = (active.length ? active : trips).slice(0, 5);
    html += '<div class="section-head"><h2>' + (active.length ? 'Active groups' : 'Your groups') + '</h2><a class="cap link" href="#/trips">View all</a></div>' +
      '<div class="tiles">' + tiles.map(function (trip) {
        var b = myBalance(trip);
        return '<a class="card tile" href="#/t/' + esc(trip.code) + '"><span class="line"><span class="emoji">' + esc(trip.emoji) + '</span><span class="cap">' + trip.friends.length + ' ppl</span></span>' +
          '<span class="title">' + esc(trip.name) + '</span><span class="amt ' + (b ? tone(b) : 'zero') + '">' + (b ? signed(b) : esc(statusOf(trip).text)) + '</span></a>';
      }).join('') + '<button class="tile new" data-action="new-group">' + ic('plus') + 'New group</button></div>';

    var people = peopleRows(trips);
    var shown = people.filter(function (p) { return filters.people === 'all' || (filters.people === 'owed') === (p.amount > 0); });
    html += sectionHead('People', people.length ? people.length + ' open' : '') +
      tabs('people', [['all', 'All'], ['owed', 'Owed to you'], ['owe', 'You owe']]) +
      '<div class="card list">' + (shown.length ? shown.map(function (p) {
        return '<a class="list-row" href="#/t/' + esc(p.trip.code) + '">' + avatar(p.trip, p.friend) +
          '<span class="grow"><span class="title">' + esc(p.friend.name) + '</span><span class="sub">' + esc(p.trip.name) + ' · ' + (p.amount > 0 ? 'Owes you' : 'You owe') + '</span></span>' +
          '<span class="amt ' + tone(p.amount) + '">' + signed(p.amount) + '</span></a>';
      }).join('') : '<p class="empty">Nobody here. All square.</p>') + '</div>';

    var recent = [];
    trips.forEach(function (trip) { recent = recent.concat(eventsOf(trip)); });
    recent.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    if (recent.length) {
      html += '<div class="section-head"><h2>Recent activity</h2><a class="cap link" href="#/activity">See all</a></div>' +
        '<div class="card list">' + recent.slice(0, 4).map(function (it) { return eventRow(it, false); }).join('') + '</div>';
    }
    return html;
  }

  function dynTrips() {
    var list = Store.myTrips();
    var active = [], done = [];
    list.forEach(function (t) {
      var trip = homeCache[t.code];
      (trip && statusOf(trip).settled ? done : active).push(t);
    });
    var net = totals(loadedTrips()).net;
    var html = '<div class="card balance side"><div><span class="cap">Group balances</span><div class="money ' + (net < 0 ? 'neg' : '') + '">' + signed(net) + '</div>' +
      '<p class="sub">' + active.length + ' active · ' + done.length + ' settled</p></div>' +
      '<button class="btn-primary" data-action="new-group">' + ic('plus') + 'New group</button></div>';
    if (!list.length) html += '<p class="empty">No groups on this phone yet. Tap New group to start one, or open a link a friend sent you.</p>';
    if (active.length) html += sectionHead('Active', plural(active.length, 'group')) + active.map(groupRow).join('');
    if (done.length) html += sectionHead('Settled', plural(done.length, 'group')) + done.map(groupRow).join('');
    return html;
  }

  // ---------- rows for expenses and payments (Activity and the trip page) ----------
  function eventsOf(trip) {
    return trip.expenses.map(function (e) { return { trip: trip, e: e, date: e.date }; })
      .concat(trip.payments.map(function (p) { return { trip: trip, p: p, date: p.date }; }));
  }
  function methodText(p) { return p.method === 'cash' ? ' · Cash' : p.method === 'upi' ? ' · UPI' : ''; }
  // The number on the right is what the expense means for me; the full amount is in the small line.
  function eventRow(it, onTripPage) {
    var trip = it.trip, icon, title, sub, amt, cls = '';
    if (it.p) {
      var p = it.p;
      icon = '<span class="icon ' + (p.confirmed ? 'ok' : '') + '">' + ic(p.confirmed ? 'check' : 'clock') + '</span>';
      title = nameOf(trip, p.fromId, 'You') + ' paid ' + nameOf(trip, p.toId, 'you');
      sub = (p.confirmed ? 'Payment received' : 'Waiting for ' + nameOf(trip, p.toId, 'you') + ' to confirm') + methodText(p);
      amt = rupees(p.amount);
    } else {
      var e = it.e;
      var line = trip.meId ? Calc.breakdown({ friends: trip.friends, expenses: [e] }, trip.meId)[0] : null;
      icon = '<span class="icon">' + iconFor(e.title) + '</span>';
      title = esc(e.title);
      sub = nameOf(trip, e.payerId, 'You') + ' paid ' + rupees(e.amount) + (e.hasBill ? ' · bill' : '');
      amt = !getFriendMe(trip) ? rupees(e.amount) : line ? signed(line.net) : 'Not yours';
      cls = !getFriendMe(trip) ? '' : line ? tone(line.net) : 'none';
    }
    var inner = icon + '<span class="grow"><span class="title">' + title + '</span><span class="sub">' + sub + (onTripPage ? '' : ' · ' + esc(trip.name)) + '</span>' +
      (it.e && it.e.note && onTripPage ? '<span class="sub note">' + esc(it.e.note) + '</span>' : '') + '</span><span class="amt ' + cls + '">' + amt + '</span>';
    return onTripPage
      ? '<button class="list-row" data-action="' + (it.p ? 'payment-details' : 'how-split') + '" data-id="' + esc((it.p || it.e).id) + '">' + inner + '</button>'
      : '<a class="list-row" href="#/t/' + esc(trip.code) + '">' + inner + '</a>';
  }
  // Newest first, in one card per day.
  function eventList(items, onTripPage) {
    items = items.slice().reverse();
    items.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    var days = [];
    items.slice(0, onTripPage ? 2000 : 60).forEach(function (it) {
      var day = dayLabel(it.date);
      if (!days.length || days[days.length - 1].day !== day) days.push({ day: day, rows: '' });
      days[days.length - 1].rows += eventRow(it, onTripPage);
    });
    return days.map(function (d) { return '<div class="cap day">' + esc(d.day) + '</div><div class="card list">' + d.rows + '</div>'; }).join('');
  }

  function dynActivity() {
    if (!Store.myTrips().length) return '<p class="empty">Nothing here yet. Start a group first.</p>';
    if (!loadedTrips().length) return '<p class="empty">Loading…</p>';
    var items = [];
    loadedTrips().forEach(function (trip) { items = items.concat(eventsOf(trip)); });
    items = items.filter(function (it) { return filters.activity === 'all' || (filters.activity === 'payments') === !!it.p; });
    return tabs('activity', [['all', 'All'], ['expenses', 'Expenses'], ['payments', 'Payments']]) +
      (items.length ? eventList(items, false) : '<p class="empty">Nothing here yet.</p>');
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
      return '<a class="' + (active === key ? 'on' : '') + '"' + (active === key ? ' aria-current="page"' : '') + ' href="' + href + '">' + ic(icon) + '<span>' + text + '</span></a>';
    }
    return '<nav class="nav" aria-label="Main">' + item('#/', 'home', 'home', 'Home') + item('#/trips', 'trips', 'people', 'Groups') +
      '<button class="nav-plus" data-action="nav-plus" aria-label="Add">' + ic('plus') + '</button>' +
      item('#/activity', 'activity', 'receipt', 'Activity') + item('#/you', 'you', 'user', 'You') + '</nav>';
  }

  // The logo: two linked rings, for friends who stay close.
  var LOGO = '<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#E7C059"/>' +
    '<g fill="none" stroke="#1D1704" stroke-width="3.200"><circle cx="15.500" cy="20" r="6.500"/><circle cx="24.500" cy="20" r="6.500"/></g></svg>';
  function brandRow() {
    return '<div class="brand"><a class="brand-name" href="#/">' + LOGO + 'SettleKaro</a></div>';
  }

  // A tappable row inside a pop-up menu.
  function menuRow(action, icon, title, sub, cls) {
    return '<button class="list-row ' + (cls || '') + '" data-action="' + action + '"><span class="icon">' + ic(icon) + '</span><span class="grow"><span class="title">' + title +
      '</span><span class="sub">' + sub + '</span></span><span class="go">' + ic('go') + '</span></button>';
  }
  // The + button: everything you can add from here.
  function openAdd(trip) {
    openSheet(sheetHead('Add') + '<div class="card list flat">' +
      (trip ? menuRow('open-expense', 'receipt', 'Expense', 'In ' + esc(trip.name)) + menuRow('open-friends', 'people', 'Friends', 'To ' + esc(trip.name))
        : Store.myTrips().length ? menuRow('home-split', 'receipt', 'Expense', 'Pick a group, then add it') : '') +
      menuRow('new-group', 'plus', 'New group', 'For a trip, a flat or a dinner') + '</div>');
  }
  // The three dots at the top of a group.
  function openGroupMenu(trip) {
    var me = getFriendMe(trip);
    openSheet(sheetHead(trip.name) + '<div class="card list flat">' +
      (trip.friends.length ? menuRow('change-me', 'user', me ? 'You are ' + esc(me.name) : 'Which one is you?', me ? 'Not you? Tap to change' : 'Pick your name') : '') +
      menuRow('open-friends', 'people', 'Add / remove friends', plural(trip.friends.length, 'member')) +
      menuRow('share', 'share', 'Share link', 'Anyone with the link can see and change this group') +
      menuRow('ask-delete-trip', 'bin', 'Delete group', 'For everyone. We ask you to confirm first', 'danger') + '</div>');
  }
  // Picked the wrong name, or sharing one phone: choose again.
  function openWho(trip) {
    openSheet(sheetHead('Which one is you?') +
      '<p class="hint" style="margin-top:6px">SettleKaro remembers this on this phone.' +
      (Auth.isLoggedIn() ? ' You are logged in, so it also links this name to your account and photo. To test as a friend, use a private window instead.' : '') + '</p>' +
      '<div class="friends-row">' + pickMe(trip) + '</div>');
  }
  function pickMe(trip) {
    return trip.friends.map(function (f) {
      return '<button class="pill' + (isMe(trip, f) ? ' on' : '') + '" data-action="set-me" data-id="' + esc(f.id) + '">' + avatar(trip, f, 'sm') + esc(f.name) + '</button>';
    }).join('');
  }
  function openNewGroup() { openSheet(sheetHead('New group') + newTripForm()); }

  function newTripForm() {
    var emojis = TRIP_EMOJIS.map(function (e, i) {
      return '<label class="emoji-opt"><input type="radio" name="emoji" value="' + e + '" aria-label="Picture ' + (i + 1) + '"' + (i === 0 ? ' checked' : '') + '><span>' + e + '</span></label>';
    }).join('');
    return '<form data-form="new-trip">' +
      '<label for="trip-name">Group name</label>' +
      '<input id="trip-name" name="name" type="text" maxlength="40" placeholder="e.g. Goa Gang" autocomplete="off">' +
      '<label for="my-name">Your name</label>' +
      '<input id="my-name" name="me" type="text" maxlength="20" placeholder="e.g. Pragya" autocomplete="off" value="' + esc(Store.getMyName()) + '">' +
      '<fieldset><legend>Pick a picture</legend><div class="pick">' + emojis + '</div></fieldset>' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit">Create group</button></form>';
  }

  function loginForm() {
    if (Auth.isLoggedIn()) {
      return '<div class="card roomy" style="margin-top:14px"><p><b>You are logged in</b> as ' + esc(Auth.email()) + '.</p>' +
        '<a class="btn-primary big" href="#/">Go to your groups</a></div>';
    }
    if (loginState.step === 'code') {
      return '<form class="card roomy" data-form="login-code" style="margin-top:14px">' +
        '<p>We sent a code to <b style="overflow-wrap:anywhere">' + esc(loginState.email) + '</b>. It can take a minute. Check spam too.</p>' +
        '<label for="login-code">6-digit code</label>' +
        '<input id="login-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456">' +
        '<p class="error" data-error></p>' +
        '<button class="btn-primary big" type="submit">Log in</button>' +
        '<div class="inline" style="margin-top:10px"><button class="btn-plain" type="button" data-action="login-resend" style="flex:1">Send a new code</button>' +
        '<button class="btn-plain" type="button" data-action="login-reset" style="flex:1">Different email</button></div></form>';
    }
    return '<form class="card roomy" data-form="login-email" style="margin-top:14px">' +
      '<p class="hint" style="margin-top:0">No password. We email you a 6-digit code. Logging in is optional and keeps your groups on any phone.</p>' +
      '<label for="login-email">Your email</label>' +
      '<input id="login-email" name="email" type="text" inputmode="email" autocomplete="email" placeholder="you@example.com" value="' + esc(loginState.email) + '">' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit">Send code</button></form>';
  }

  function homeView() {
    var page = currentPage();
    var top, extra = '';
    if (page === 'home') {
      top = '<header class="top-plain">' + brandRow() + '<h1 class="tagline">Settle money,<br>save <u>Relationship.</u></h1></header>';
    } else if (page === 'trips') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Your groups</h1></header>';
    } else if (page === 'activity') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Activity</h1></header>';
    } else if (page === 'login') {
      top = '<header class="top-plain">' + brandRow() + '<h1>Log in</h1></header>';
      extra = loginForm();
    } else {
      top = '<header class="top-plain">' + brandRow() + '<h1>You</h1></header>';
      var account = Auth.isLoggedIn()
        ? '<div class="card roomy" style="margin-top:14px"><p><b>Logged in</b></p><p class="hint" style="margin-top:4px;overflow-wrap:anywhere">' + esc(Auth.email()) +
          '</p><p class="hint" style="margin-top:6px">Your groups are saved to your account. Log in on another phone to see them there.</p>' +
          '<button class="btn-plain" data-action="logout" style="margin-top:12px">Log out</button></div>'
        : '<div class="card roomy" style="margin-top:14px"><p><b>Keep your groups on any phone</b></p>' +
          '<p class="hint" style="margin-top:4px">Log in with your email (no password) and your groups follow you to a new phone. Friends can still open group links without logging in.</p>' +
          '<a class="btn-primary big" href="#/login">Log in</a></div>';
      var privacy = '<div class="card roomy" style="margin-top:14px"><p><b>Links are not private.</b></p>' +
        '<p class="hint" style="margin-top:6px">Anyone with a group\'s link can see and add to that group, whether or not they log in. Share links only with friends you trust.</p></div>';
      if (Auth.isLoggedIn()) {
        // The name form only appears when you are logged in (it saves to your profile).
        var savedName = (profileCache && profileCache.name) || Store.getMyName();
        extra = '<form class="card roomy" data-form="my-name" data-original="' + esc(savedName) + '" style="margin-top:14px"><label for="you-name" style="margin-top:0">Your name</label>' +
          '<input id="you-name" name="name" type="text" maxlength="20" autocomplete="off" value="' + esc(savedName) + '">' +
          '<p class="error" data-error></p><button class="btn-primary big" type="submit" disabled>Update</button></form>' +
          account + privacy;
      } else {
        extra = account + privacy;
      }
    }
    return top + '<div id="page-dyn" class="page-dyn">' + dynHtml(page) + '</div>' + extra + navHtml(page);
  }

  function messageView(title, text, buttonHtml) {
    return '<header class="trip-top"><a class="round" href="#/trips" aria-label="Back to groups">' + ic('back') + '</a><div><h1>' + esc(title) + '</h1></div><span class="round ghost"></span></header>' +
      '<div class="card roomy" style="margin-top:20px"><p style="overflow-wrap:anywhere">' + esc(text) + '</p>' +
      (buttonHtml ? '<div style="margin-top:14px">' + buttonHtml + '</div>' : '') + '</div>';
  }

  function dayLabel(iso) {
    var d = new Date(iso), now = new Date();
    var short = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    if (d.toDateString() === now.toDateString()) return 'Today · ' + short;
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Yesterday · ' + short;
    return short;
  }

  // "You" or the person's name, for sentences.
  function nameOf(trip, id, you) {
    var f = friendById(trip, id);
    return !f ? 'someone' : isMe(trip, f) ? you : esc(f.name);
  }
  function tripView(trip) {
    var n = trip.friends.length;
    var total = Calc.total(trip);
    var mine = myBalance(trip);
    var myShare = 0;
    if (mine !== null) Calc.breakdown({ friends: trip.friends, expenses: trip.expenses }, trip.meId).forEach(function (l) { myShare += l.share; });
    var bal = Calc.balances(trip);
    var pays = Calc.toPay(trip);
    var waiting = trip.payments.filter(function (p) { return !p.confirmed; });
    var forMe = waiting.filter(function (p) { return p.toId === trip.meId; });
    var st = statusOf(trip);


    var mePicker = '';
    if (n > 0 && !getFriendMe(trip)) {
      mePicker = sectionHead('Which one is you?', '') + '<div class="card gap"><div class="friends-row">' + pickMe(trip) + '</div></div>';
    }

    var balanceRows = trip.friends.map(function (f) {
      var b = bal[f.id];
      return '<button class="list-row row" data-action="why" data-id="' + esc(f.id) + '">' + avatar(trip, f) +
        '<span class="grow"><span class="title">' + label(trip, f) + '</span><span class="sub">' + (b > 0 ? 'Gets back' : b < 0 ? 'Owes' : 'All square') +
        (trip.expenses.length || trip.payments.length ? ' · <u>why?</u>' : '') + '</span></span>' +
        '<span class="amt ' + tone(b) + '">' + signed(b) + '</span></button>';
    }).join('');

    var smart = '';
    if (st.settled) {
      smart = '<div class="banner-settled">🎉 All settled. Nobody owes anything.</div>';
    } else if (forMe.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">' + nameOf(trip, forMe[0].fromId, 'You') + ' says they paid you ' + rupees(forMe[0].amount) +
        '<span class="small">Tap to confirm' + (forMe.length > 1 ? ' (' + (forMe.length - 1) + ' more waiting)' : '') + '</span></span><span class="go">' + ic('go') + '</span></button>';
    } else if (!pays.length && waiting.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">Almost settled<span class="small">' + plural(waiting.length, 'payment') +
        ' waiting to be confirmed</span></span><span class="go">' + ic('go') + '</span></button>';
    } else if (pays.length) {
      smart = '<button class="smart" data-action="open-settle"><span class="big">' + plural(pays.length, 'payment') +
        (pays.length === 1 ? ' settles' : ' settle') + ' everyone<span class="small">Tap to see who pays whom</span></span><span class="go">' + ic('go') + '</span></button>';
    }

    return '<header class="trip-top"><a class="round" href="#/trips" aria-label="Back to groups">' + ic('back') + '</a>' +
      '<div><h1>' + esc(trip.emoji) + ' ' + esc(trip.name) + '</h1><span class="cap">' + plural(n, 'member') + '</span></div>' +
      '<button class="round" data-action="group-menu" aria-label="Group options">' + ic('more') + '</button></header>' +
      '<div class="page">' + mePicker +
      '<div class="card balance"><div class="line"><span class="cap">' + (mine === null ? 'Total spent' : 'Your group balance') + '</span>' + (mine === null ? '' : chipFor(mine)) + '</div>' +
      '<div class="money">' + (mine === null ? rupees(total) : signed(mine)) + '</div>' +
      '<p class="sub">' + (mine === null ? 'Pick your name to see your share' : 'Total spent ' + rupees(total) + ' · Your share ' + rupees(myShare)) + '</p>' +
      '<div class="two"><button class="btn-primary" data-action="open-expense">' + ic('plus') + 'Split expense</button>' +
      '<button class="btn-plain" data-action="open-settle">Settle up</button></div></div>' +
      smart +
      sectionHead('Balances', '') +
      '<div class="card list">' + (n ? balanceRows : '<p class="empty">Add your friends to see who owes what.</p>') + '</div>' +
      '<div class="friends-row"><button class="pill add" data-action="open-friends">' + ic('plus') + (n > 1 ? 'Add / remove friends' : 'Add friends') + '</button>' +
      '<button class="pill add" data-action="share">' + ic('share') + 'Share link</button>' +
      '<button class="pill add" data-action="share-whatsapp">Invite on WhatsApp</button></div>' +
      sectionHead('Expenses', trip.expenses.length ? trip.expenses.length + ' total' : '') +
      (trip.expenses.length || trip.payments.length
        ? '<p class="hint">Tap an expense to edit it, delete it or see its bill.</p>' + eventList(eventsOf(trip), true)
        : '<div class="card"><p class="empty">No expenses yet. Tap Split expense to add the first one.</p></div>') +
      '<button class="danger-link" data-action="ask-delete-trip">Delete this group</button></div>' +
      navHtml('trips');
  }

  // A short burst of confetti. Skipped for people who asked their phone for less motion.
  function confetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cols = ['#E7C059', '#F8DC84', '#34D399', '#A7F3D0', '#F87171', '#FFFFFF'];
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
      if (pending && pending.code === code) {
        var todo = pending.what; pending = null;
        if (todo === 'expense') openExpense(state.trip); else openSettle(state.trip);
      }
    } else if (state.error && state.error.notFound) {
      appEl.innerHTML = messageView('Group not found',
        'This link doesn\'t match any group. It may be mistyped, or the group was deleted.',
        '<a class="btn-primary" href="#/">Back to your groups</a>');
    } else if (state.error) {
      appEl.innerHTML = messageView('Couldn\'t load the group', state.error.message,
        '<button class="btn-primary" data-action="retry">Try again</button>');
    } else {
      appEl.innerHTML = messageView('Loading…', 'Getting your group.', '');
    }
  }

  // ---------- sheets (pop-ups from the bottom) ----------
  // The phone's back button closes an open pop-up instead of leaving the page. To do that, opening a pop-up adds one
  // spare step to the browser's history. If the pop-up was closed another way, the spare step is skipped later.
  var spare = !!(history.state && history.state.popup), spareUrl = location.href;
  window.addEventListener('popstate', function (ev) {
    var sameUrl = location.href === spareUrl;
    if (ev.state && ev.state.popup) { spare = true; spareUrl = location.href; return; }
    if (!spare) return;
    spare = false;
    if (!sameUrl) return;
    if (sheetEl.firstChild) closeSheet(); else history.back();
  });
  function openSheet(html) {
    if (!spare) { history.pushState({ popup: true }, ''); spare = true; }
    spareUrl = location.href;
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
      '<p class="hint">Add the other people in the group. You are already in.</p>' +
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
    var people = trip.friends.map(function (f) {
      var on = existing ? existing.splitIds.indexOf(f.id) !== -1 : true;
      return '<label class="check-row"><input type="checkbox" name="split" value="' + esc(f.id) + '"' + (on ? ' checked' : '') + '><i></i><span class="grow">' + label(trip, f) + '</span><span class="amt" data-share></span></label>';
    }).join('');
    var editing = !!existing;
    openSheet(sheetHead(editing ? 'Edit expense' : 'Add expense') +
      '<form data-form="add-expense" novalidate' + (editing ? ' data-edit-id="' + esc(existing.id) + '"' : '') + '>' +
      '<div class="amount-card"><label class="cap" for="exp-amount">Amount (whole rupees)</label>' +
      '<div class="amount-wrap"><span>₹</span><input id="exp-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="' + (editing ? existing.amount : '') + '"></div></div>' +
      '<label for="exp-title">What was it for?</label>' +
      '<input id="exp-title" name="title" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Beach shack dinner" value="' + (editing ? esc(existing.title) : '') + '">' +
      '<label for="exp-payer">Who paid?</label><select id="exp-payer" name="payer">' + payerOpts + '</select>' +
      '<fieldset><legend class="sr">Split equally between</legend><div class="section-head"><h2>Split with</h2><span class="cap gold" data-each></span></div>' +
      '<div class="card list">' + people + '</div></fieldset>' +
      '<p class="preview" data-preview></p>' +
      '<label for="exp-bill">' + (editing && existing.hasBill ? 'Replace the bill picture (optional)' : 'Bill picture (optional)') + '</label>' +
      '<input id="exp-bill" name="bill" type="file" accept="image/png,image/jpeg" class="file-input">' +
      '<p class="hint" style="margin-top:4px">PNG or JPG. We shrink it so it saves fast.' + (editing && existing.hasBill ? ' A bill is attached now; leave this empty to keep it.' : '') + '</p>' +
      (editing && existing.hasBill ? '<label class="chip" style="margin-top:8px"><input type="checkbox" name="removeBill"><span>Remove the current bill</span></label>' : '') +
      '<label for="exp-note">Note (optional)</label>' +
      '<input id="exp-note" name="note" type="text" maxlength="80" autocomplete="off" placeholder="e.g. Cash, the cab driver had no change" value="' + (editing ? esc(existing.note) : '') + '">' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit" data-save>' + (editing ? 'Save changes' : 'Save expense') + '</button></form>');
    updatePreview(sheetEl.querySelector('[data-form=add-expense]'));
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

  // The message the payer sends, so the other person knows to open the group and confirm.
  function paidText(trip, p) {
    return 'Hi ' + friendById(trip, p.toId).name + '! I\'ve paid you ' + rupees(p.amount) + (p.method === 'cash' ? ' in cash' : p.method === 'upi' ? ' by UPI' : '') +
      ' for "' + trip.name + '". Please open this link and tap "Yes, I got it": ' + tripUrl(trip);
  }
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
          btns = '<button class="btn-plain" data-action="ask-delete-payment" data-id="' + esc(p.id) + '">Undo</button>' +
            '<button class="btn-wa" data-action="tell-paid" data-id="' + esc(p.id) + '">Tell ' + esc(to.name) + ' on WhatsApp</button>';
        }
        return payLine(trip, from, to, p.amount, btns, 'Waiting for ' + nameOf(trip, p.toId, 'you') + ' to confirm' + methodText(p));
      }).join('');
    }
    if (pays.length) {
      body += (waiting.length ? '<h3 class="sheet-sub">Still to pay</h3>' : '') +
        '<p class="hint">' + plural(pays.length, 'payment') + ' settle' + (pays.length === 1 ? 's' : '') + ' everyone. This is the fewest possible.</p>' +
        (!trip.paymentsOn ? '<p class="hint warn">You can\'t mark payments as paid right now: this part of SettleKaro isn\'t switched on. Your balances are still right.</p>' : '') +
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
    openSheet(sheetHead('Settle up') + body + '<p class="error" data-error></p>' +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }
  function payLine(trip, from, to, amount, btns, note) {
    return '<div class="pay-line">' + avatar(trip, from, 'sm') +
      '<div class="grow"><b>' + label(trip, from) + '</b> <span class="arrow">→</span> <b>' + label(trip, to) + '</b>' +
      (note ? '<div class="hint">' + note + '</div>' : '') + '</div>' +
      '<div class="amt">' + rupees(amount) + '</div>' + (btns ? '<div class="pay-btns">' + btns + '</div>' : '') + '</div>';
  }

  // Record a payment. The payer's entry waits for the receiver; the receiver's own entry counts at once.
  function openRecord(trip, fromId, toId, amount, method) {
    var from = friendById(trip, fromId), to = friendById(trip, toId);
    if (!from || !to) return;
    var mineToGet = isMe(trip, to);
    openSheet(sheetHead(mineToGet ? 'Money from ' + from.name : 'You paid ' + to.name) +
      '<p class="hint" style="margin-top:8px">' + (mineToGet
        ? 'Only save this once the money has reached you. Balances change straight away.'
        : 'This doesn\'t send any money. It tells ' + esc(to.name) + ' you paid, and balances change when they confirm.') + '</p>' +
      '<form data-form="record" novalidate data-owed="' + amount + '" data-from="' + esc(fromId) + '" data-to="' + esc(toId) + '">' +
      '<div class="amount-card"><label class="cap" for="rec-amount">Amount (whole rupees)</label>' +
      '<div class="amount-wrap"><span>₹</span><input id="rec-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" value="' + amount + '"></div></div>' +
      '<p class="hint" style="margin-top:4px">Paid only part of it? Change the amount.</p>' +
      '<p class="hint warn" data-over hidden></p>' +
      '<fieldset><legend>How was it paid? (optional)</legend><div class="pick">' + [['cash', 'Cash'], ['upi', 'UPI']].map(function (m) {
        return '<label class="chip"><input type="radio" name="method" value="' + m[0] + '"' + (method === m[0] ? ' checked' : '') + '><span>' + m[1] + '</span></label>';
      }).join('') + '</div></fieldset>' +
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
      '.<br>' + rupees(e.amount) + ' ÷ ' + (ids.length === 1 ? '1 person' : ids.length + ' people') + ' = ' + (extra ? 'about ' : '') + rupees(base) + ' each' +
      (extra ? '.<br>' + (extra === 1 ? '1 person pays' : extra + ' people pay') + ' ₹1 extra, so the shares add up to exactly ' + rupees(e.amount) + '.' : '.') + '</div>' +
      rows + (e.note ? '<p class="hint" style="margin-top:12px;overflow-wrap:anywhere">Note: ' + esc(e.note) + '</p>' : '') +
      (e.hasBill ? '<button class="btn-plain wide" data-action="view-bill" data-id="' + esc(e.id) + '">View bill</button>' : '') +
      '<div class="two"><button class="btn-plain" data-action="edit-expense" data-id="' + esc(e.id) + '">Edit</button>' +
      '<button class="btn-plain neg" data-action="ask-delete-expense" data-id="' + esc(e.id) + '">Delete</button></div>');
  }
  function openPaymentDetails(trip, id) {
    var p = trip.payments.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (!p.confirmed) { openSettle(trip); return; }
    var from = friendById(trip, p.fromId), to = friendById(trip, p.toId);
    openSheet(sheetHead('Payment') + payLine(trip, from, to, p.amount, '', dayLabel(p.date) + methodText(p)) +
      '<div class="two"><button class="btn-plain neg" data-action="ask-delete-payment" data-id="' + esc(p.id) + '">Remove</button>' +
      '<button class="btn-plain" data-action="close-sheet">Done</button></div>');
  }
  // From Home: which trip is this expense for?
  function pickTrip() {
    var trips = loadedTrips();
    if (!trips.length) { location.hash = '#/trips'; return; }
    if (trips.length === 1) { goDo(trips[0].code, 'expense'); return; }
    openSheet(sheetHead('Which group?') + '<div class="card list flat">' + trips.map(function (t) {
      return '<button class="list-row" data-action="pick-trip" data-id="' + esc(t.code) + '"><span class="icon">' + esc(t.emoji) + '</span><span class="grow"><span class="title">' + esc(t.name) +
        '</span><span class="sub">' + plural(t.friends.length, 'member') + '</span></span><span class="go">' + ic('go') + '</span></button>';
    }).join('') + '</div>');
  }
  function goDo(code, what) { pending = { code: code, what: what }; location.hash = '#/t/' + code; }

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
    openPicture('Bill' + (e ? ': ' + e.title : ''), 'Anyone with this group\'s link can see this picture.', function () { return Api.getBill(trip.code, expenseId); });
  }
  function openPay(trip, toId, amount) {
    var f = friendById(trip, toId);
    if (!f) return;
    openPicture('Pay ' + f.name + ' ' + rupees(amount), 'Scan this with any UPI app (GPay, PhonePe, Paytm), type ' + rupees(amount) + ', and pay.',
      function () { return Api.getPayQr(trip.code, toId); },
      trip.paymentsOn && trip.meId ? '<button class="btn-primary big" data-action="open-record" data-method="upi" data-from="' + esc(trip.meId) + '" data-to="' + esc(toId) +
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
      : '<span class="av big-av">' + esc(initials(name || '?')) + '</span>';
    return '<div class="card roomy" style="margin-top:14px"><div class="profile-top">' + photo +
      '<div class="grow"><p><b>Your photo</b></p><p class="hint">Friends in your groups see it instead of your initial.</p></div></div>' +
      '<label class="file-btn">' + (p.avatar ? 'Change photo' : 'Add photo') + '<input type="file" accept="image/png,image/jpeg" data-upload="avatar"></label>' +
      (p.avatar ? '<button class="link-btn" data-action="remove-avatar">Remove photo</button>' : '') +
      '<p class="error" data-error="avatar"></p></div>' +
      '<div class="card roomy" style="margin-top:14px"><p><b>Your payment QR</b></p>' +
      '<p class="hint" style="margin-top:4px">Upload the QR from your UPI app (GPay, PhonePe, Paytm). Friends who owe you see a <b>Pay</b> button with this QR. Anyone with a group link you joined could see it, so only add one you are happy to share.</p>' +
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
      navigator.share({ title: trip.name, text: 'Join our group "' + trip.name + '" on SettleKaro', url: url })
        .catch(function () { /* the person closed the share menu */ });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { showLinkSheet(url); });
    } else {
      showLinkSheet(url);
    }
  }
  function showLinkSheet(url) {
    openSheet(sheetHead('Share link') +
      '<p class="hint">Anyone with this link can see and change this group.</p>' +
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
    } else if (action === 'filter') {
      filters[target.getAttribute('data-which')] = target.getAttribute('data-value');
      renderDyn();
    } else if (action === 'new-group') {
      openNewGroup();
    } else if (action === 'change-me' && trip) {
      openWho(trip);
    } else if (action === 'group-menu' && trip) {
      openGroupMenu(trip);
    } else if (action === 'nav-plus') {
      openAdd(codeFromUrl() ? trip : null);
    } else if (action === 'home-split') {
      pickTrip();
    } else if (action === 'pick-trip') {
      goDo(target.getAttribute('data-id'), 'expense');
    } else if (action === 'home-settle') {
      // Opens the trip where I have the most to pay or get back.
      var top = loadedTrips().filter(function (t) { return myBalance(t); }).sort(function (a, b) { return Math.abs(myBalance(b)) - Math.abs(myBalance(a)); })[0];
      if (top) goDo(top.code, 'settle'); else toast('You\'re all square');
    } else if (action === 'payment-details' && trip) {
      openPaymentDetails(trip, target.getAttribute('data-id'));
    } else if (action === 'view-bill' && trip) {
      openBill(trip, target.getAttribute('data-id'));
    } else if (action === 'open-pay' && trip) {
      openPay(trip, target.getAttribute('data-to'), parseInt(target.getAttribute('data-amount'), 10));
    } else if (action === 'open-record' && trip) {
      openRecord(trip, target.getAttribute('data-from'), target.getAttribute('data-to'), parseInt(target.getAttribute('data-amount'), 10), target.getAttribute('data-method'));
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
        if (err.offline) { setError(sheetEl, err.message); return; }
        // Someone changed it on another phone: show the latest list, with the reason.
        reloadAndSettle(code).then(function () { setError(sheetEl, err.message); });
      });
    } else if (action === 'remove-avatar') {
      Api.setAvatar(null).then(function () { if (profileCache) profileCache.avatar = null; renderDyn(); }, function (err) { showUploadError('avatar', err.message); });
    } else if (action === 'remove-qr') {
      Api.setPayQr(null).then(function () { if (profileCache) profileCache.pay_qr = null; renderDyn(); }, function (err) { showUploadError('qr', err.message); });
    } else if (action === 'share-whatsapp' && trip) {
      openWhatsApp('Join our group "' + trip.name + '" on SettleKaro: ' + tripUrl(trip));
    } else if (action === 'tell-paid' && trip) {
      var told = trip.payments.filter(function (p) { return p.id === target.getAttribute('data-id'); })[0];
      if (told) openWhatsApp(paidText(trip, told));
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
      synced = {};   // so the account always gets the latest choice, even when switching back
      syncLink(code);
      closeSheet();
      render();
      if (me) toast('You are ' + me.name);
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
      if (ex) openConfirm('Delete the expense "' + ex.title + '" (' + rupees(ex.amount) + ')?' +
        (trip.payments.length ? ' Payments already recorded will stay, so someone may be owed money back.' : ''), 'Delete expense', 'do-delete-expense', ex.id);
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
      openConfirm('Delete the group "' + trip.name + '"? It disappears for everyone with the link, and is erased for good after 30 days.',
        'Delete group', 'do-delete-trip', code);
    } else if (action === 'do-delete-trip') {
      var unlockT = lock(target);
      Api.deleteTrip(target.getAttribute('data-id')).then(function () {
        Store.forget(target.getAttribute('data-id'));
        closeSheet();
        toast('Group deleted');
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
    var send = form.querySelector('button[type=submit]');
    if (send && send.disabled) return;   // already saving: ignore a second Enter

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
      Api.addPayment(code, form.getAttribute('data-from'), form.getAttribute('data-to'), paidAmount, received, form.elements.method.value).then(function (methodSaved) {
        toast(!methodSaved ? 'Saved, but without Cash / UPI' : received ? 'Payment saved' : 'Saved. Now tell them, so they can confirm.');
        return reloadAndSettle(code);
      }, function (err) { unlock(); setError(form, err.message); });
      return;
    }
    if (kind === 'new-trip') {
      var name = form.elements.name.value.trim();
      var myName = form.elements.me.value.trim();
      if (!name) { setError(form, 'Give your group a name.'); return; }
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
      if (dup) { setError(form, fname + ' is already in this group.'); return; }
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
    var ok = amount && n;
    var base = ok ? Math.floor(amount / n) : 0, extra = ok ? amount - base * n : 0;
    var each = (extra ? '≈ ' : '') + rupees(base);
    form.querySelector('[data-each]').textContent = ok ? each + ' / person' : '';
    form.querySelector('[data-preview]').textContent = extra ? (extra === 1 ? '1 person pays' : extra + ' people pay') + ' ₹1 extra so it adds up.' : '';
    Array.prototype.forEach.call(form.querySelectorAll('.check-row'), function (row) {
      row.querySelector('[data-share]').textContent = ok && row.querySelector('input').checked ? each : '';
    });
    form.querySelector('[data-save]').textContent = (form.getAttribute('data-edit-id') ? 'Save changes' : 'Save expense') + (amount ? ' · ' + rupees(amount) : '');
  }
  document.addEventListener('input', function (ev) {
    var nameForm = ev.target.closest('[data-form=my-name]');
    if (nameForm) {
      var now = nameForm.elements.name.value.trim();
      nameForm.querySelector('button[type=submit]').disabled = !now || now === nameForm.getAttribute('data-original');
      setError(nameForm, '');
      return;
    }
    var rec = ev.target.closest('[data-form=record]');
    if (rec) {
      var over = parseInt(rec.elements.amount.value, 10) - parseInt(rec.getAttribute('data-owed'), 10);
      var box = rec.querySelector('[data-over]');
      box.hidden = !(over > 0);
      box.textContent = over > 0 ? 'That\'s ' + rupees(over) + ' more than what\'s owed. The extra will show as owed back.' : '';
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
  window.addEventListener('hashchange', function () { closeSheet(); if (pending && pending.code !== codeFromUrl()) pending = null; render(); window.scrollTo(0, 0); });
  render();
})();
