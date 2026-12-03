/* Shared by the popup and the isolated renderer so controls and defaults agree. */
(() => {
  'use strict';
  const defaults = Object.freeze({
    snowDensity: 65,
    snowWind: 55,
    snowRate: 'auto',
    snowOnSurfaces: true,
    snowPointer: false
  });
  const keys = Object.keys(defaults);
  function normalize(key, value) {
    if (key === 'snowDensity' || key === 'snowWind') {
      const number = typeof value === 'string' && value.trim() ? Number(value) : value;
      if (!Number.isFinite(number)) return defaults[key];
      return Math.max(key === 'snowDensity' ? 10 : 0, Math.min(100, Math.round(number)));
    }
    if (key === 'snowRate') return ['auto', '30', '60'].includes(value) ? value : defaults[key];
    return typeof value === 'boolean' ? value : defaults[key];
  }
  globalThis.FKSnowSettings = Object.freeze({defaults, keys, normalize});
})();
