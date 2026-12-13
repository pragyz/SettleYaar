// Talking to the online database. Every request names a trip by its code.
var Api = (function () {
  function call(fn, args) {
    return fetch(CONFIG.SUPABASE_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'apikey': CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json' },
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
    createTrip: function (name, myName) { return call('create_trip', { p_name: name, p_my_name: myName }); },
    getTrip: function (code) { return call('get_trip', { p_code: code }); },
    addFriend: function (code, name) { return call('add_friend', { p_code: code, p_name: name }); },
    removeFriend: function (code, friendId) { return call('remove_friend', { p_code: code, p_friend_id: friendId }); },
    addExpense: function (code, title, amount, paidBy, splitIds) {
      return call('add_expense', { p_code: code, p_title: title, p_amount: amount, p_paid_by: paidBy, p_split: splitIds });
    },
    deleteExpense: function (code, expenseId) { return call('delete_expense', { p_code: code, p_expense_id: expenseId }); },
    deleteTrip: function (code) { return call('delete_trip', { p_code: code }); }
  };
})();
