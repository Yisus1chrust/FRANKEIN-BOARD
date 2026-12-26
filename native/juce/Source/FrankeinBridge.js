// FRANKEIN-BOARD native bridge shim (injected by PluginEditor at document start).
//
// The web UI (src/App.tsx) calls window.__JUCE__.setParameter(id, value, smoothingMs) and
// window.__JUCE__.syncState(json). JUCE 8 only provides window.__JUCE__.backend, so without this
// shim every control change was silently dropped. Here both calls are forwarded to the native
// processor as JUCE backend events, and native -> UI hydration / host automation is applied
// through window.__FRANKEIN_WEB__.applyPreset.
(function () {
  'use strict';
  try { if (document.documentElement) document.documentElement.style.backgroundColor = '#0e1116'; } catch (e) {}
  if (window.__FRANKEIN_BRIDGE__) return;

  var MONO_HZ = [0, 80, 120, 180, 250];
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  var emit = function (name, payload) {
    try {
      var j = window.__JUCE__;
      if (j && j.backend && j.backend.emitEvent) { j.backend.emitEvent(name, payload); return true; }
    } catch (e) {}
    return false;
  };

  // Writes native APVTS values (real units, same IDs as buildApvtsMap in src/App.tsx) into a preset.
  var patch = function (rig, p) {
    if (!rig || !p) return rig;
    var g = rig.global || (rig.global = {});
    var num = function (id, key) { if (has(p, id)) g[key] = +p[id]; };
    var bool = function (id, key) { if (has(p, id)) g[key] = +p[id] > 0.5; };
    num('global.inputGainDb', 'inputGainDb');
    num('global.masterMix', 'masterMix');
    num('global.outputTrimDb', 'outputTrimDb');
    num('global.bpm', 'bpm');
    num('global.limiterCeilingDb', 'limiterCeilingDb');
    num('global.lrBalance', 'lrBalance');
    bool('global.ecoShedEnabled', 'ecoShedEnabled');
    bool('global.limiterEnabled', 'limiterEnabled');
    bool('global.dcBlockEnabled', 'dcBlockEnabled');
    if (has(p, 'global.oversampling')) g.oversampling = +p['global.oversampling'] >= 0.5 ? 'hq4x' : 'eco2x';
    if (has(p, 'global.monoBelowHz')) {
      var hz = +p['global.monoBelowHz'];
      g.monoBelowHz = MONO_HZ.indexOf(hz) >= 0 ? hz : 0;
    }
    (rig.chain || []).forEach(function (u, i) {
      var b = 'chain.' + i + '.';
      if (has(p, b + 'bypassed')) u.bypassed = +p[b + 'bypassed'] > 0.5;
      u.params = u.params || {};
      ['primary', 'tone', 'level', 'mix'].forEach(function (k) { if (has(p, b + k)) u.params[k] = +p[b + k]; });
      if (has(p, b + 'mode')) u.params.mode = Math.max(0, Math.min(2, Math.round(+p[b + 'mode'])));
    });
    return rig;
  };

  var bridge = {
    native: true,
    hydrated: false,
    pending: null,
    syncState: function (json) {
      // Until the native session has been adopted, the UI's localStorage rig must not overwrite it.
      if (!bridge.hydrated) { bridge.pending = json; return; }
      emit('frankeinSync', { json: String(json) });
    },
    setParameter: function (id, value, smoothingMs) {
      if (!bridge.hydrated) return; // the pending syncState carries the full APVTS map
      emit('frankeinSetParameter', { id: String(id), value: +value, smoothingMs: +(smoothingMs || 18) });
    },
    __applyHost: function (params) {
      var web = window.__FRANKEIN_WEB__;
      if (!web || !web.applyPreset || !web.getPreset) return false;
      web.applyPreset(patch(clone(web.getPreset()), params));
      return true;
    },
    __hydrate: function (rig, params, authoritative) {
      var web = window.__FRANKEIN_WEB__;
      if (!web || !web.applyPreset || !web.getPreset) return false; // React not mounted yet: native retries
      if (!emit('frankeinReady', { ok: true })) return false;
      if (!bridge.hydrated) {
        bridge.hydrated = true;
        if (authoritative && rig) {
          bridge.pending = null;
          web.applyPreset(patch(clone(rig), params));
        } else if (bridge.pending !== null) {
          var p = bridge.pending; bridge.pending = null;
          emit('frankeinSync', { json: String(p) });
        }
      }
      return true;
    }
  };
  window.__FRANKEIN_BRIDGE__ = bridge;

  var install = function (j) {
    if (!j || typeof j !== 'object') return j;
    try {
      j.setParameter = bridge.setParameter;
      j.syncState = bridge.syncState;
    } catch (e) {}
    return j;
  };

  // JUCE (re)assigns window.__JUCE__ in its own init script; keep the shims on whatever object it sets.
  var current = install(window.__JUCE__ || {});
  try {
    Object.defineProperty(window, '__JUCE__', {
      configurable: true,
      enumerable: true,
      get: function () { return current; },
      set: function (v) { current = install(v); }
    });
  } catch (e) {
    window.__JUCE__ = current;
  }
})();
