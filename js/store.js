// What this phone remembers (the trips are online; this is only a bookmark list).
// It keeps: the trips you have opened here, and which friend is "you" in each.
var Store = (function () {
  var TRIPS_KEY = 'splitwithfriends.mytrips.v2';
  var NAME_KEY = 'splitwithfriends.myname';

  function read() {
    try {
      var d = JSON.parse(localStorage.getItem(TRIPS_KEY));
      return Array.isArray(d) ? d : [];
    } catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(TRIPS_KEY, JSON.stringify(list)); } catch (e) { /* not important */ }
  }
  function find(list, code) {
    return list.filter(function (t) { return t.code === code; })[0] || null;
  }

  function myTrips() { return read(); }

  // Remembers a trip (and its look, so a home card can show before the internet answers).
  function remember(code, name, color, emoji) {
    var list = read(), t = find(list, code);
    if (!t) { t = { code: code, name: name, meId: null }; list.unshift(t); }
    t.name = name;
    if (color) t.color = color;
    if (emoji) t.emoji = emoji;
    write(list);
  }
  function forget(code) {
    write(read().filter(function (t) { return t.code !== code; }));
  }
  function setMe(code, friendId) {
    var list = read(), t = find(list, code);
    if (!t) { t = { code: code, name: '', meId: null }; list.unshift(t); }
    t.meId = friendId;
    write(list);
  }
  function getMe(code) {
    var t = find(read(), code);
    return t ? t.meId : null;
  }

  // The name used last time, so the next trip can pre-fill it.
  function getMyName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; }
  }
  function setMyName(name) {
    try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* not important */ }
  }

  return {
    myTrips: myTrips, remember: remember, forget: forget,
    setMe: setMe, getMe: getMe, getMyName: getMyName, setMyName: setMyName
  };
})();
