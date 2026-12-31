// Talking to the online database. Every request names a trip by its code.
var Api = (function () {
  // withLogin: also show the login pass (only the "my trips" requests need it).
  function call(fn, args, withLogin) {
    var passP = withLogin ? Auth.token() : Promise.resolve(null);
    return passP.then(function (pass) {
      var headers = { 'apikey': CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json' };
      if (pass) headers['Authorization'] = 'Bearer ' + pass;
      return send(fn, args, headers);
    });
  }
  function send(fn, args, headers) {
    return fetch(CONFIG.SUPABASE_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(args || {})
    }).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
        if (res.ok) return body;
        // The database's own plain messages (like "Ravi is already on this trip.") come back here.
        // Those messages say "trip"; the app says "group" everywhere.
        var plain = ((body && body.message) || 'Something went wrong. Please try again.').replace(/\bon this trip\b/g, 'in this group').replace(/\btrip\b/g, 'group');
        var err = new Error(plain);
        err.status = res.status;
        throw err;
      });
    }, function () {
      var err = new Error('Can\'t reach the internet. Check your connection and try again.');
      err.offline = true;
      throw err;
    });
  }

  return {
    createTrip: function (name, myName, color, emoji) {
      return call('create_trip', { p_name: name, p_my_name: myName, p_color: color, p_emoji: emoji });
    },
    // The trip plus its payments. If the payments tab isn't set up yet (db/001_payments.sql), the app works
    // without it. Any other failure is a real one: balances without payments would be wrong, so we don't show them.
    getTrip: function (code) {
      var paymentsP = call('get_payments', { p_code: code }).catch(function (err) {
        if (err.status === 404) return null;
        throw err;
      });
      return Promise.all([call('get_trip', { p_code: code }), paymentsP]).then(function (r) {
        if (r[0]) { r[0].payments = r[1] || []; r[0].payments_on = r[1] !== null; }
        return r[0];
      });
    },
    // method: 'cash', 'upi' or ''. If the database can't store it yet (db/002_payment_method.sql), the payment is
    // still saved, just without it. Gives back false in that case.
    addPayment: function (code, fromId, toId, amount, confirmed, method) {
      var args = { p_code: code, p_from: String(fromId), p_to: String(toId), p_amount: amount, p_confirmed: !!confirmed };
      if (!method) return call('add_payment', args).then(function () { return true; });
      return call('add_payment', Object.assign({ p_method: method }, args)).then(function () { return true; }, function (err) {
        if (err.status !== 404) throw err;
        return call('add_payment', args).then(function () { return false; });
      });
    },
    confirmPayment: function (code, id) { return call('confirm_payment', { p_code: code, p_payment_id: id }); },
    deletePayment: function (code, id) { return call('delete_payment', { p_code: code, p_payment_id: id }); },
    addFriend: function (code, name) { return call('add_friend', { p_code: code, p_name: name }); },
    removeFriend: function (code, friendId) { return call('remove_friend', { p_code: code, p_friend_id: friendId }); },
    addExpense: function (code, title, amount, paidBy, splitIds, note, bill) {
      return call('add_expense', { p_code: code, p_title: title, p_amount: amount, p_paid_by: paidBy, p_split: splitIds, p_note: note || null, p_bill: bill || null });
    },
    getBill: function (code, expenseId) { return call('get_bill', { p_code: code, p_expense_id: expenseId }); },
    getPayQr: function (code, friendId) { return call('get_pay_qr', { p_code: code, p_friend_id: friendId }); },
    getProfile: function () { return call('get_profile', {}, true); },
    saveProfile: function (name) { return call('save_profile', { p_name: name || null }, true); },
    setAvatar: function (dataUrl) { return call('set_avatar', { p_avatar: dataUrl || null }, true); },
    setPayQr: function (dataUrl) { return call('set_pay_qr', { p_qr: dataUrl || null }, true); },
    updateExpense: function (code, id, title, amount, paidBy, splitIds, note, bill, billAction) {
      return call('update_expense', { p_code: code, p_expense_id: id, p_title: title, p_amount: amount, p_paid_by: paidBy,
        p_split: splitIds, p_note: note || null, p_bill: bill || null, p_bill_action: billAction || 'keep' });
    },
    deleteExpense: function (code, expenseId) { return call('delete_expense', { p_code: code, p_expense_id: expenseId }); },
    deleteTrip: function (code) { return call('delete_trip', { p_code: code }); },
    // Only when logged in: the trips kept on this account.
    myTrips: function () { return call('my_trips', {}, true); },
    linkTrip: function (code, friendId) { return call('link_trip', { p_code: code, p_friend_id: friendId || null }, true); },
    unlinkTrip: function (code) { return call('unlink_trip', { p_code: code }, true); }
  };
})();
