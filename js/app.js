// The screens: trips list, trip page, and the pop-up sheets.
// Trips live online (see js/api.js). This phone only remembers which trips it has opened.
(function () {
  'use strict';

  var COLORS = ['#FF6B6B', '#F7A234', '#E8576B', '#FF9F5A', '#D9503F', '#C9533D', '#F28B4B', '#E0735F'];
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
      friends: raw.friends,
      expenses: raw.expenses.map(function (e) {
        return { id: e.id, title: e.title, amount: e.amount, payerId: e.paid_by, splitIds: e.split, date: e.created_at };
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
        Store.remember(code, raw.name);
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
  function homeView() {
    var trips = Store.myTrips().map(function (t) {
      return '<a class="trip-card" href="#/t/' + esc(t.code) + '">' +
        '<div class="grow"><div class="name">' + esc(t.name || 'Trip') + '</div>' +
        '<div class="sub">Tap to open</div></div><span class="go">›</span></a>';
    }).join('');

    return '<header class="hero"><div class="hero-row"><div class="hero-text">' +
      '<p class="eyebrow">Split with friends</p><h1>Your trips</h1></div></div></header>' +
      '<form class="card roomy" data-form="new-trip" style="margin-top:20px">' +
      '<label for="trip-name" style="margin-top:0">Start a new trip</label>' +
      '<input id="trip-name" name="name" type="text" maxlength="40" placeholder="Trip name, e.g. Goa Gang" autocomplete="off">' +
      '<label for="my-name">Your name</label>' +
      '<input id="my-name" name="me" type="text" maxlength="20" placeholder="e.g. Pragya" autocomplete="off" value="' + esc(Store.getMyName()) + '">' +
      '<p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit" style="margin-top:0">Create trip</button></form>' +
      (trips
        ? '<div class="stack">' + trips + '</div>'
        : '<p class="empty">No trips on this phone yet.<br>Start one above, or open a link a friend sent you.</p>');
  }

  function messageView(title, text, buttonHtml) {
    return '<header class="hero"><div class="hero-top"><a class="back" href="#/">← Trips</a></div>' +
      '<div class="hero-row"><div class="hero-text"><h1>' + esc(title) + '</h1></div></div></header>' +
      '<div class="card roomy" style="margin-top:20px"><p style="overflow-wrap:anywhere">' + esc(text) + '</p>' +
      (buttonHtml ? '<div style="margin-top:14px">' + buttonHtml + '</div>' : '') + '</div>';
  }

  function tripView(trip) {
    var n = trip.friends.length;
    var total = Calc.total(trip);
    var bal = Calc.balances(trip);
    var each = n ? Math.round(total / n) : 0;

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
      return '<div class="row">' + avatar(trip, f) +
        '<div class="grow"><div class="name">' + label(trip, f) + '</div><div class="sub">' + verb + '</div></div>' +
        '<div class="amt ' + cls + '">' + amt + '</div></div>';
    }).join('');

    var expenseRows = trip.expenses.slice().reverse().map(function (e) {
      var payer = friendById(trip, e.payerId);
      return '<div class="expense"><div class="icon">' + iconFor(e.title) + '</div>' +
        '<div class="grow"><div class="title">' + esc(e.title) + '</div>' +
        '<div class="sub">' + (payer ? (isMe(trip, payer) ? 'You' : esc(payer.name)) : 'Someone') + ' paid · ' + niceDate(e.date) +
        ' · split ' + e.splitIds.length + '</div></div>' +
        '<div class="amt">' + rupees(e.amount) + '</div>' +
        '<button class="icon-btn" data-action="ask-delete-expense" data-id="' + esc(e.id) + '" aria-label="Delete ' + esc(e.title) + '">✕</button></div>';
    }).join('');

    return '<header class="hero">' +
      '<div class="hero-top"><a class="back" href="#/">← Trips</a></div>' +
      '<div class="hero-row"><div class="hero-text">' +
      '<p class="eyebrow">' + plural(n, 'friend') + '</p>' +
      '<h1>' + esc(trip.name) + '</h1>' +
      (n ? '<div class="avatars">' + avatars + '</div>' : '') + '</div>' +
      '<div class="total-card"><div class="label">Total spent</div><div class="big">' + rupees(total) + '</div>' +
      '<div class="sub">' + (n ? '≈ ' + rupees(each) + ' each' : 'add friends') + '</div></div></div></header>' +

      mePicker +
      '<div class="section-head"><h2>Friends</h2></div>' +
      '<div class="card"><div class="friends-row">' + friendPills +
      '<button class="pill add" data-action="open-friends">＋ ' + (n ? 'Add / remove' : 'Add friends') + '</button>' +
      '<button class="pill add" data-action="share">🔗 Share link</button></div></div>' +

      '<div class="section-head"><h2>Balances</h2>' +
      (n > 1 ? '<button class="link-btn" data-action="open-settle">Settle up</button>' : '') + '</div>' +
      '<div class="card">' + (n ? balanceRows : '<p class="empty">Add your friends to see who owes what.</p>') + '</div>' +

      '<div class="section-head"><h2>Expenses</h2></div>' +
      (trip.expenses.length
        ? '<div class="expenses">' + expenseRows + '</div>'
        : '<div class="card"><p class="empty">No expenses yet. Tap the button below to add the first one.</p></div>') +

      '<button class="danger-link" data-action="ask-delete-trip">Delete this trip</button>' +
      '<button class="fab" data-action="open-expense">＋ Add expense</button>';
  }

  function render() {
    var code = codeFromUrl();
    if (!code) {
      state.code = null; state.trip = null; state.error = null;
      appEl.innerHTML = homeView();
      return;
    }
    if (state.code !== code) {
      state.code = code; state.trip = null; state.error = null;
      loadTrip(code, false);
    }
    if (state.trip) {
      appEl.innerHTML = tripView(state.trip);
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

  function openExpense(trip) {
    if (trip.friends.length < 2) {
      openFriends(trip, 'Add at least 2 friends before adding an expense.');
      return;
    }
    var payerOpts = trip.friends.map(function (f) {
      return '<option value="' + esc(f.id) + '"' + (isMe(trip, f) ? ' selected' : '') + '>' + label(trip, f) + '</option>';
    }).join('');
    var chips = trip.friends.map(function (f) {
      return '<label class="chip"><input type="checkbox" name="split" value="' + esc(f.id) + '" checked><span>' + label(trip, f) + '</span></label>';
    }).join('');
    openSheet(sheetHead('Add expense') +
      '<form data-form="add-expense" novalidate>' +
      '<label for="exp-title">What was it for?</label>' +
      '<input id="exp-title" name="title" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Beach shack dinner">' +
      '<label for="exp-amount">Amount (whole rupees)</label>' +
      '<div class="amount-wrap"><span>₹</span><input id="exp-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0"></div>' +
      '<label for="exp-payer">Who paid?</label><select id="exp-payer" name="payer">' + payerOpts + '</select>' +
      '<fieldset><legend>Split equally between</legend><div class="chips">' + chips + '</div></fieldset>' +
      '<p class="preview" data-preview></p><p class="error" data-error></p>' +
      '<button class="btn-primary big" type="submit">Save expense</button></form>');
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

  function openSettle(trip) {
    var pays = Calc.settle(Calc.balances(trip));
    var body;
    if (pays.length === 0) {
      body = '<div class="all-settled"><div class="big">🎉</div><p>' +
        (trip.expenses.length ? 'All settled. Nobody owes anything.' : 'Nothing to settle yet. Add some expenses first.') + '</p></div>';
    } else {
      body = '<p class="hint">' + plural(pays.length, 'payment') + ' settles everything.</p>' +
        pays.map(function (p) {
          var from = friendById(trip, p.from), to = friendById(trip, p.to);
          return '<div class="pay-line">' + avatar(trip, from, 'sm') +
            '<div class="grow"><b>' + label(trip, from) + '</b> pays <b>' + label(trip, to) + '</b></div>' +
            '<div class="amt">' + rupees(p.amount) + '</div></div>';
        }).join('');
    }
    openSheet(sheetHead('Settle up') + body +
      '<button class="btn-plain" data-action="close-sheet" style="width:100%;margin-top:14px">Done</button>');
  }

  function shareLink(trip) {
    var url = location.href.split('#')[0] + '#/t/' + trip.code;
    if (navigator.share) {
      navigator.share({ title: trip.name, text: 'Join our trip "' + trip.name + '" on Split with friends', url: url })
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
    } else if (action === 'retry') {
      state.code = null; render();
    } else if (action === 'open-friends' && trip) {
      openFriends(trip);
    } else if (action === 'open-expense' && trip) {
      openExpense(trip);
    } else if (action === 'open-settle' && trip) {
      openSettle(trip);
    } else if (action === 'share' && trip) {
      shareLink(trip);
    } else if (action === 'set-me' && trip) {
      var meId = target.getAttribute('data-id');
      Store.setMe(code, meId);
      trip.meId = meId;
      var me = getFriendMe(trip);
      if (me) Store.setMyName(me.name);
      render();
    } else if (action === 'remove-friend' && trip) {
      var fid = target.getAttribute('data-id');
      var unlock = lock(target);
      Api.removeFriend(code, fid).then(function () {
        return loadTrip(code, true);
      }).then(function () {
        if (state.trip) openFriends(state.trip);
      }, function (err) {
        unlock();
        openFriends(trip, err.message);
      });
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

    if (kind === 'new-trip') {
      var name = form.elements.name.value.trim();
      var myName = form.elements.me.value.trim();
      if (!name) { setError(form, 'Give your trip a name.'); return; }
      if (!myName) { setError(form, 'Type your name so your friends know who you are.'); return; }
      setError(form, '');
      unlock = lock(form);
      Api.createTrip(name, myName).then(function (res) {
        Store.setMyName(myName);
        Store.remember(res.code, name);
        Store.setMe(res.code, res.my_friend_id);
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
      Api.addExpense(code, title, amount, form.elements.payer.value, splitIds).then(function () {
        closeSheet();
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

  window.addEventListener('hashchange', function () { closeSheet(); render(); window.scrollTo(0, 0); });
  render();
})();
