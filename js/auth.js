// Optional login: email + a 6-digit code, handled by Supabase's own login service.
// Nothing here is secret. The login pass is kept in this browser only.
var Auth = (function () {
  var KEY = 'splitwithfriends.session';

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
  }
  function write(s) {
    try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) { /* not important */ }
  }

  function post(path, body, bearer) {
    var headers = { 'apikey': CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json' };
    if (bearer) headers['Authorization'] = 'Bearer ' + bearer;
    return fetch(CONFIG.SUPABASE_URL + '/auth/v1/' + path, { method: 'POST', headers: headers, body: JSON.stringify(body) })
      .then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
          if (res.ok) return data;
          var err = new Error('Something went wrong. Please try again.');
          err.status = res.status;
          err.code = data && (data.error_code || data.code);
          throw err;
        });
      }, function () {
        var err = new Error('Can\'t reach the internet. Check your connection and try again.');
        err.offline = true;
        throw err;
      });
  }

  function save(data, email) {
    write({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      email: email || (data.user && data.user.email) || ''
    });
  }

  // Asks Supabase to email a code. Creates the account the first time.
  function sendCode(email) {
    return post('otp', { email: email, create_user: true }).then(function () { return true; }, function (err) {
      if (err.status === 429 || err.code === 'over_email_send_rate_limit') {
        err.message = 'Too many codes asked for. Please wait a minute and try again.';
      } else if (!err.offline) {
        err.message = 'We could not send a code to that email. Check it and try again.';
      }
      throw err;
    });
  }

  function verify(email, code) {
    return post('verify', { type: 'email', email: email, token: code }).then(function (data) {
      save(data, email);
      return true;
    }, function (err) {
      if (!err.offline) err.message = 'That code isn\'t right, or it has expired. Check it, or ask for a new one.';
      throw err;
    });
  }

  function isLoggedIn() { return !!read(); }
  function email() { var s = read(); return s ? s.email : ''; }

  // A fresh pass, or null when logged out. Renews it quietly when it is about to run out.
  function token() {
    var s = read();
    if (!s) return Promise.resolve(null);
    if (s.expires_at - Math.floor(Date.now() / 1000) > 60) return Promise.resolve(s.access_token);
    return post('token?grant_type=refresh_token', { refresh_token: s.refresh_token }).then(function (data) {
      save(data, s.email);
      return data.access_token;
    }, function (err) {
      if (!err.offline) write(null); // the pass was refused: treat as logged out
      throw err;
    });
  }

  function logout() {
    var s = read();
    write(null);
    if (s) post('logout', {}, s.access_token).catch(function () { /* already gone is fine */ });
    return Promise.resolve();
  }

  return { sendCode: sendCode, verify: verify, isLoggedIn: isLoggedIn, email: email, token: token, logout: logout };
})();
