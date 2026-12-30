// The money maths. All amounts are whole rupees (no paise).
var Calc = (function () {
  // Split an amount equally. If it does not divide evenly, the first few people
  // in the list pay one extra rupee, so the shares always add up to the amount.
  function shares(amount, ids) {
    var n = ids.length, result = {};
    if (n === 0) return result;
    var base = Math.floor(amount / n);
    var extra = amount - base * n;
    ids.forEach(function (id, i) { result[id] = base + (i < extra ? 1 : 0); });
    return result;
  }

  // balance = what the person paid minus their share, plus payments sent, minus payments received.
  // Positive: gets money back. Payments count once confirmed; withWaiting also counts the waiting ones.
  function balances(trip, withWaiting) {
    var b = {};
    trip.friends.forEach(function (f) { b[f.id] = 0; });
    trip.expenses.forEach(function (e) {
      var ids = e.splitIds.filter(function (id) { return id in b; });
      if (!(e.payerId in b) || ids.length === 0) return;
      b[e.payerId] += e.amount;
      var s = shares(e.amount, ids);
      ids.forEach(function (id) { b[id] -= s[id]; });
    });
    (trip.payments || []).forEach(function (p) {
      if (!p.confirmed && !withWaiting) return;
      if (!(p.fromId in b) || !(p.toId in b)) return;
      b[p.fromId] += p.amount;
      b[p.toId] -= p.amount;
    });
    return b;
  }

  // Who still has to pay whom. Waiting payments are left out, so nobody is asked to pay twice.
  function toPay(trip) { return settle(balances(trip, true)); }

  // Fewest payments: repeatedly match the person owed most with the person who owes most.
  function settle(b) {
    var credit = [], debt = [], out = [];
    Object.keys(b).forEach(function (id) {
      if (b[id] > 0) credit.push({ id: id, amt: b[id] });
      else if (b[id] < 0) debt.push({ id: id, amt: -b[id] });
    });
    var byBiggest = function (x, y) { return y.amt - x.amt; };
    while (credit.length && debt.length) {
      credit.sort(byBiggest);
      debt.sort(byBiggest);
      var c = credit[0], d = debt[0];
      var pay = Math.min(c.amt, d.amt);
      out.push({ from: d.id, to: c.id, amount: pay });
      c.amt -= pay;
      d.amt -= pay;
      if (c.amt === 0) credit.shift();
      if (d.amt === 0) debt.shift();
    }
    return out;
  }

  // "Why this amount?": every expense (and confirmed payment) that touches one person, with what they paid,
  // what their share was, and the difference. The differences add up to their balance.
  function breakdown(trip, friendId) {
    var known = {};
    trip.friends.forEach(function (f) { known[f.id] = true; });
    var out = [];
    trip.expenses.forEach(function (e) {
      var ids = e.splitIds.filter(function (id) { return known[id]; });
      if (!known[e.payerId] || ids.length === 0) return;
      var paid = e.payerId === friendId ? e.amount : 0;
      var share = shares(e.amount, ids)[friendId] || 0;
      if (!paid && !share) return;
      out.push({ id: e.id, title: e.title, amount: e.amount, paid: paid, share: share, net: paid - share });
    });
    (trip.payments || []).forEach(function (p) {
      if (!p.confirmed || !known[p.fromId] || !known[p.toId]) return;
      if (p.fromId === friendId) out.push({ id: p.id, sentTo: p.toId, net: p.amount });
      if (p.toId === friendId) out.push({ id: p.id, gotFrom: p.fromId, net: -p.amount });
    });
    return out;
  }

  function total(trip) {
    return trip.expenses.reduce(function (sum, e) { return sum + e.amount; }, 0);
  }

  return { shares: shares, balances: balances, settle: settle, toPay: toPay, breakdown: breakdown, total: total };
})();
