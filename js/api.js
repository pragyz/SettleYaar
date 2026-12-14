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
        var err = new Error((body && body.message) || 'Something went wrong. Please try again.');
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
    getTrip: function (code) { return call('get_trip', { p_code: code }); },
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
