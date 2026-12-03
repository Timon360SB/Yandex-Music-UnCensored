/* Keep a decoded cover on screen while the next track's artwork loads. */
(() => {
  'use strict';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coverCSS = url => url ? 'url(' + JSON.stringify(url) + ')' : 'none';
  let root = null, host = null, displayed = '', requested = null;
  let preload = null, emptyTimer = null, ready = null, fade = null;

  function cancelLoad() {
    clearTimeout(emptyTimer);
    emptyTimer = null;
    if (!preload) return;
    const {image, timer} = preload;
    preload = null;
    clearTimeout(timer);
    image.onload = image.onerror = null;
    image.removeAttribute('src');
  }

  function finishFade(transition) {
    if (fade !== transition) return;
    fade = null;
    transition.animation.cancel();
    transition.layer.remove();
    showReady();
  }

  function showReady() {
    if (!root || ready === null || fade) return;
    const url = ready;
    ready = null;
    if (url === displayed) return;
    if (displayed && host?.isConnected && !document.hidden && !reducedMotion.matches) {
      const layer = document.createElement('div');
      layer.setAttribute('data-fc-owned', 'outgoing-wallpaper');
      layer.setAttribute('aria-hidden', 'true');
      layer.style.setProperty('--fc-outgoing-cover', coverCSS(displayed));
      host.append(layer);
      if (typeof layer.animate === 'function') {
        const animation = layer.animate([{opacity: 1}, {opacity: 0}], {
          duration: 680, easing: 'ease-in-out', fill: 'both'
        });
        const transition = fade = {layer, animation};
        animation.finished.then(() => finishFade(transition), () => finishFade(transition));
      } else {
        layer.remove();
      }
    }
    displayed = url;
    root.style.setProperty('--fc-cover', coverCSS(url));
    if (url) root.setAttribute('data-fc-has-cover', 'on');
    else root.removeAttribute('data-fc-has-cover');
  }

  function load(url, fallback) {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    const attempt = {image, timer: null};
    preload = attempt;
    function done(success) {
      if (preload !== attempt) return;
      cancelLoad();
      if (!success && fallback) {
        load(fallback, '');
        return;
      }
      ready = success ? url : '';
      showReady();
    }
    image.onload = () => {
      if (typeof image.decode === 'function') image.decode().then(() => done(true), () => done(false));
      else done(image.naturalWidth > 0);
    };
    image.onerror = () => done(false);
    attempt.timer = setTimeout(() => done(false), 3500);
    image.src = url;
  }

  function clear() {
    cancelLoad();
    ready = null;
    if (fade) finishFade(fade);
    root = host = requested = null;
    displayed = '';
  }

  function sync(nextRoot, nextHost, url, fallback) {
    if (root !== nextRoot) clear();
    root = nextRoot;
    const request = url + '\n' + fallback;
    const changed = request !== requested;
    if (changed) {
      requested = request;
      cancelLoad();
      ready = null;
    }
    if (host !== nextHost) {
      host = nextHost;
      if (fade) finishFade(fade);
    }
    if (!changed || url === displayed) return;
    if (url) {
      load(url, fallback);
    } else {
      // The player can briefly have no artwork during a track change.
      emptyTimer = setTimeout(() => { emptyTimer = null; ready = ''; showReady(); }, 2300);
    }
  }

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && fade) finishFade(fade);
  });
  globalThis.FKWallpaper = Object.freeze({sync, clear});
})();
