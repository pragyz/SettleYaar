// Saving and loading. Version 1 keeps everything in this browser (localStorage).
// Later, only this file changes when data moves online.
var Store = (function () {
  var KEY = 'splitwithfriends.v1';

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return { trips: [] };
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.trips)) return { trips: [] };
      return data;
    } catch (e) {
      return { trips: [] };
    }
  }

  // Returns true if saved, false if the browser refused (for example private mode).
  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  // The name this person used last time, so the next trip can pre-fill it.
  var NAME_KEY = 'splitwithfriends.myname';
  function getMyName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; }
  }
  function setMyName(name) {
    try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* not important */ }
  }

  return { load: load, save: save, getMyName: getMyName, setMyName: setMyName };
})();
