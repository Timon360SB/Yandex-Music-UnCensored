/* Decorative snowfall in viewport coordinates. Native surfaces are only measured. */
(() => {
  'use strict';
  const waveProgress = [
    '[class*="VibePlayerBarProgress_" i]', '[class*="VibePlayerBarProgressBar_" i]',
    '[class*="VibePlayerBar_progress__" i]',
    '[class*="VibePlayerBar_root__" i] :is([role="slider"],input[type="range"])',
    '[class*="VibePlayerBar_root__" i] :has(> :is([role="slider"],input[type="range"]))'
  ].join(',');
  const surfacesSelector = [
    waveProgress,
    '[data-test-id="PLAYERBAR_DESKTOP"]', '[data-testid="PLAYERBAR_DESKTOP"]',
    '[class*="PlayerBarDesktop_root__"]', '[class*="VibePlayerBar_root__"]',
    '[class*="VibePlayerbarTimecodeContent_"]', '[class*="VibePage_albumCover__"]',
    '[class*="VibePage_albumCover__"] img', '[class*="FullscreenPlayerDesktopPoster_cover__"] img',
    '[class*="PlayerBarDesktopWithBackgroundProgressBar_player__"]',
    '[class*="FullscreenPlayerDesktopPoster_cover__"]', '[class*="FullscreenPlayerDesktopControls_root__"]',
    '[class*="MainCardDesktop_root__"]', '[class*="EntityCard_root__"]',
    '[class*="VibeCardView_root__"]', '[class*="CommonTrack_root__"]',
    '[class*="SearchInput_root__"]', '[class*="PageHeader_root__"]'
  ].join(',');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = matchMedia('(forced-colors: active)');
  const {defaults,keys,normalize} = globalThis.FKSnowSettings;
  const settings = {...defaults}, changedKeys = new Set();
  const random = (min, max) => min + Math.random() * (max - min);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let deposits = new WeakMap();
  const floor = {};
  const flakes = [];
  const powder = [];
  const pointer = {time: -Infinity, x: 0, y: 0, vx: 0, vy: 0, sweep: false};
  let canvas, context, sprites, surfaces = [], width = 0, height = 0, capacity = 0, renderRatio = 0;
  let measured = [], measuredScope = null, layoutDirty = false;
  const observedSurfaces = new Set();
  const surfaceObserver = typeof ResizeObserver === 'function' ?
    new ResizeObserver(() => {layoutDirty = true; if (reducedMotion.matches && canvas) sync();}) : null;
  let frame = null, previousTime = null, lastRead = 0, suspended = false, scrolled = false;
  let clock = 0, wind = 12, spawnBudget = 0, nextPaint = 0;
  let stillFrost = true;

  function snowDensity() {
    // Two slow, different periods keep squalls from repeating on a short loop.
    return .72 + .19 * Math.sin(clock * .10 + .55) + .09 * Math.sin(clock * .23 + 1.1);
  }

  function fpsLimit() {
    if (settings.snowRate !== 'auto') return Number(settings.snowRate);
    return innerWidth * innerHeight > 3200000 ? 30 : 60;
  }

  function desiredFlakes() {
    return Math.min(290, Math.round(capacity * snowDensity() * settings.snowDensity / defaults.snowDensity));
  }

  function makeSprites() {
    return [0, 1, 2].map(depth => {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 32;
      const ink = sprite.getContext('2d');
      const gradient = ink.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, '#f7fbff');
      gradient.addColorStop(depth === 1 ? .55 : .26, depth === 2 ? '#e6f4ff66' : '#e6f4ff');
      gradient.addColorStop(1, '#c6e8ff00');
      ink.fillStyle = gradient;
      ink.fillRect(0, 0, 32, 32);
      if (depth === 2) {
        ink.translate(16, 16);
        ink.strokeStyle = '#eff9ffbd';
        ink.lineWidth = 1.15;
        ink.lineCap = 'round';
        ink.beginPath();
        for (let arm = 0; arm < 6; arm++) {
          ink.moveTo(0, 0);
          ink.lineTo(0, -13);
          ink.moveTo(-2.8, -9);
          ink.lineTo(0, -6.3);
          ink.lineTo(2.8, -9);
          ink.rotate(Math.PI / 3);
        }
        ink.stroke();
      }
      return sprite;
    });
  }

  function flake(spread = false) {
    const chance = Math.random(), depth = chance < .13 ? 2 : chance < .51 ? 1 : 0;
    return {
      depth,
      x: random(-22, width + 22),
      y: spread ? random(0, height) : random(-65, -8),
      speed: random(22, 49) * (.62 + depth * .51),
      size: random(.79, 1.56) * (.68 + depth * .88),
      alpha: random(.42, .83) * (.53 + depth * .23),
      phase: random(0, Math.PI * 2),
      angle: random(0, Math.PI * 2),
      spin: random(-.65, .65),
      vx: 0,
      vy: 0
    };
  }

  function resize() {
    const firstLayout = !width || !height;
    const changed = width !== innerWidth || height !== innerHeight;
    width = innerWidth;
    height = innerHeight;
    const ratio = Math.min(devicePixelRatio || 1, fpsLimit() === 30 ? 1.35 : 1.65, Math.sqrt(5600000 / Math.max(1, width * height)));
    if (changed || renderRatio !== ratio) {
      renderRatio = ratio;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    if (!changed) return false;
    capacity = clamp(Math.round(width * height / 10500), 50, 280);
    if (firstLayout && !reducedMotion.matches) {
      const count = desiredFlakes();
      for (let i = 0; i < count; i++) flakes.push(flake(true));
    }
    lastRead = -Infinity;
    return true;
  }

  function driftProfile(count, width, resting) {
    const profile = new Float32Array(count).fill(.07);
    const hills = Math.max(1, Math.round(width / (resting ? 118 : 76)));
    const section = width / hills;
    const step = width / (count - 1);
    for (let hill = 0; hill < hills; hill++) {
      const peak = section * (hill + random(.24, .76));
      const uphill = section * random(.30, .67);
      const downhill = section * random(.34, .71);
      const height = random(.39, 1);
      const first = Math.max(0, Math.ceil((peak - uphill) / step));
      const last = Math.min(count - 1, Math.floor((peak + downhill) / step));
      for (let i = first; i <= last; i++) {
        const offset = i * step - peak;
        const slope = 1 - Math.abs(offset) / (offset < 0 ? uphill : downhill);
        const rounded = slope * slope * (3 - 2 * slope);
        profile[i] = Math.max(profile[i], .07 + height * .93 * rounded);
      }
    }
    return profile;
  }

  function resizeDeposit(previous, width, count, resting) {
    const next = {width, snow: new Float32Array(count), settled: new Float32Array(count),
      profile: driftProfile(count, width, resting), spill: previous?.spill || 0};
    const fallen = [0,0];
    if (!previous) return {next,fallen};
    // Preserve physical width in CSS pixels. A floating ledge is anchored at
    // its centre, while the viewport floor is anchored to the left edge.
    const oldStart = resting ? 0 : -previous.width/2;
    const newStart = resting ? 0 : -width/2;
    const newEnd = newStart+width;
    const oldStep = previous.width/previous.snow.length, step = width/count;
    const covered = new Float32Array(count), profile = new Float32Array(count);
    for (let i=0;i<previous.snow.length;i++) {
      const a=oldStart+i*oldStep,b=a+oldStep;
      const first=Math.max(a,newStart),last=Math.min(b,newEnd);
      fallen[0] += Math.max(0,Math.min(b,newStart)-a)*previous.snow[i];
      fallen[1] += Math.max(0,b-Math.max(a,newEnd))*previous.snow[i];
      if (first >= last) continue;
      for (let j=Math.max(0,Math.floor((first-newStart)/step));j<count;j++) {
        const c=newStart+j*step;
        if (c>=last) break;
        const weight=Math.max(0,Math.min(last,c+step)-Math.max(first,c))/step;
        next.snow[j]+=previous.snow[i]*weight;
        next.settled[j]+=previous.settled[i]*weight;
        covered[j]+=weight;
        profile[j]+=previous.profile[i]*weight;
      }
    }
    for (let i=0;i<count;i++) next.profile[i]=next.profile[i]*Math.max(0,1-covered[i])+profile[i];
    return {next,fallen};
  }

  function surface(element, left, right, y, limit, resting = false) {
    const width = right - left;
    const count = Math.max(5, Math.ceil(width / 13));
    let deposit = deposits.get(element);
    let fallen = null;
    if (!deposit || deposit.snow.length !== count || Math.abs(deposit.width-width) >= .9) {
      const resized = resizeDeposit(deposit,width,count,resting);
      deposit = resized.next;
      fallen = resized.fallen;
      deposits.set(element, deposit);
    }
    const {snow, settled, profile} = deposit;
    return {element, left, right, y, limit, snow, settled, profile, deposit, resting, fallen, bottom:y, baseline:null};
  }

  function colorAlpha(color) {
    if (!color || color === 'transparent') return 0;
    const slashAlpha = color.split('/')[1];
    const rgbaAlpha = color.startsWith('rgba(') ? color.split(',')[3] : null;
    const alpha = (slashAlpha || rgbaAlpha)?.trim();
    return alpha ? parseFloat(alpha) / (alpha.includes('%') ? 100 : 1) : 1;
  }

  function paintedBackground(style, threshold = .09) {
    return !style.backgroundClip.includes('text') &&
      colorAlpha(style.backgroundColor) * Number(style.opacity) >= threshold;
  }

  function progressPaint(element, style) {
    const paintsTrack = layer => paintedBackground(layer, .025) ||
      (!layer.backgroundClip.includes('text') && layer.backgroundImage.includes('gradient(') &&
       (layer.backgroundImage.match(/(?:rgba?|color)\([^)]*\)/g) || [])
         .some(color => colorAlpha(color) * Number(layer.opacity) >= .025));
    if (paintsTrack(style)) return style;
    for (const selector of ['::before', '::after']) {
      const layer = getComputedStyle(element, selector);
      if (layer.content !== 'none' && layer.content !== 'normal' && layer.position === 'absolute' &&
          Math.abs(parseFloat(layer.top)) <= 3 && parseFloat(layer.width) >= element.clientWidth - 8 &&
          parseFloat(layer.height) >= element.clientHeight / 2 && paintsTrack(layer)) return layer;
    }
    return null;
  }

  function paintedCorners(style, box) {
    const resolve = (value, size) => (parseFloat(value) || 0) * (value.endsWith('%') ? size / 100 : 1);
    const [tl,tr,br,bl] = ['TopLeft','TopRight','BottomRight','BottomLeft'].map(side => {
      const [x,y=x] = style['border'+side+'Radius'].trim().split(/\s+/);
      return {x:resolve(x,box.width),y:resolve(y,box.height)};
    });
    // CSS proportionally reduces overlapping radii. Computed style can still say 999px.
    const scale = Math.min(1, box.width/(tl.x+tr.x), box.width/(bl.x+br.x),
      box.height/(tl.y+bl.y), box.height/(tr.y+br.y));
    return [tl,tr].map(({x,y})=>({x:x*scale,y:y*scale}));
  }

  function shoulderHeight(distance, {x,y}) {
    if (!x || distance >= x) return 0;
    return y * (1 - Math.sqrt(1 - (1 - clamp(distance/x,0,1)) ** 2));
  }

  function edgeAt(ledge, x) {
    if (!ledge.baseline) return ledge.y;
    const last = ledge.baseline.length - 1;
    const bin = clamp((x-ledge.left)/(ledge.right-ledge.left)*last,0,last);
    const i = Math.floor(bin);
    return ledge.baseline[i] + (ledge.baseline[Math.min(last,i+1)]-ledge.baseline[i])*(bin-i);
  }

  function readSurfaces(resized) {
    const scope = document.fullscreenElement || document.querySelector('[data-fc-fullscreen="on"]') || document;
    const candidates = [];
    for (const element of scope.querySelectorAll(surfacesSelector)) {
      const box = element.getBoundingClientRect();
      if (box.width < 52 || box.height < 18 || box.top < 3 || box.top > height - 19 || box.bottom < 0) continue;
      const style = getComputedStyle(element);
      if (style.visibility !== 'visible' || Number(style.opacity) < .15 ||
          element.checkVisibility?.({opacityProperty: true, visibilityProperty: true}) === false) continue;
      const artwork = element.tagName === 'IMG' && element.complete && element.naturalWidth > 0;
      const progress = box.width >= 180 && box.height <= 120 && box.width / box.height >= 3 &&
        element.matches(waveProgress) ? progressPaint(element, style) : null;
      if (!artwork && !progress && !paintedBackground(style)) continue;
      const [leftCorner,rightCorner] = paintedCorners(style,box);
      const [railLeft,railRight] = progress && progress!==style ? paintedCorners(progress,box) : [leftCorner,rightCorner];
      // Extend the seek bar onto its visible rounded shoulders. Other items keep a flat ledge.
      const inset = progress ? .48 : 1;
      const left = Math.max(4, box.left + Math.max(3, inset * Math.max(leftCorner.x,railLeft.x)));
      const right = Math.min(width - 4, box.right - Math.max(3, inset * Math.max(rightCorner.x,railRight.x)));
      if (right - left < 40) continue;
      const edge = x => box.top + 1 + (progress ? Math.max(
        shoulderHeight(x-box.left,leftCorner), shoulderHeight(box.right-x,rightCorner),
        shoulderHeight(x-box.left,railLeft), shoulderHeight(box.right-x,railRight)
      ) : 0);
      const visibleEdge = [.08, .3, .5, .7, .92].every(part => {
        const x = left + (right - left) * part;
        const hit = document.elementFromPoint(x,Math.min(box.bottom-1,edge(x)+5));
        return element.contains(hit) || (artwork && hit === element.parentElement && hit.matches('a,button'));
      });
      if (!visibleEdge) continue;
      candidates.push({element,left,right,box,edge,progress:Boolean(progress)});
    }
    // A wide painted rail should win over its overlapping fill or title strip.
    candidates.sort((a,b)=>Number(b.progress)-Number(a.progress)||(b.right-b.left)-(a.right-a.left));
    const next = [], transferred = new Set();
    const vanishedTracks = scope===measuredScope ? measured.filter(old=>old.progress&&!old.element.isConnected) : [];
    for (const {element,left,right,box,edge,progress} of candidates) {
      if (next.some(old => Math.abs(old.y - box.top) < 6 && Math.min(old.right, right) - Math.max(old.left, left) > 24)) continue;
      if (progress && !deposits.has(element) && vanishedTracks.length===1 && !transferred.size) {
        const previous=vanishedTracks[0];
        deposits.set(element,previous.deposit);
        transferred.add(previous.element);
      }
      const ledge = surface(element,left,right,box.top+1,clamp(box.height*.11,3.2,8.5));
      ledge.bottom = Math.min(height, box.bottom);
      ledge.progress = progress;
      if (progress) ledge.baseline = Float32Array.from(ledge.snow,(_,i)=>edge(left+(right-left)*i/(ledge.snow.length-1)));
      if (ledge.fallen && (resized||!scrolled) && settings.snowOnSurfaces && !reducedMotion.matches) {
        for (const [side,x] of [[0,left],[1,right]]) {
          const mass=ledge.fallen[side]/13;
          if (mass > .15) {
            const y = edgeAt(ledge, x);
            const fallTime = Math.sqrt((height - y) / 60) + .25;
            emitPowder(x, y, wind * .28 + (side === 0 ? -27 : 27), mass, fallTime);
          }
        }
      }
      next.push(ledge);
      if (next.length >= 38) break;
    }
    next.sort((a, b) => a.y - b.y);
    // Only actual removals drop snow. Scrolling or occlusion can hide a ledge temporarily.
    if (settings.snowOnSurfaces && !scrolled && !reducedMotion.matches) {
      for (const old of measured) {
        if (old.resting || old.element.isConnected || transferred.has(old.element)) continue;
        const samples = Math.ceil(old.snow.length / 6);
        for (let i = 0; i < old.snow.length; i += samples) {
          const x = old.left + (old.right - old.left) * i / (old.snow.length - 1);
          if (old.snow[i] > .45) emitPowder(x,edgeAt(old,x),wind*.3,old.snow[i]);
        }
      }
    }
    measured = next.slice();
    measuredScope = scope;
    if (surfaceObserver) {
      const current = new Set(next.map(ledge=>ledge.element));
      for (const element of observedSurfaces) if (!current.has(element)) {
        surfaceObserver.unobserve(element);observedSurfaces.delete(element);
      }
      for (const element of current) if (!observedSurfaces.has(element)) {
        observedSurfaces.add(element);surfaceObserver.observe(element);
      }
    }
    // The viewport bottom is the explicit ground plane, independent of page layout.
    next.push(surface(floor, 0, width, height - 1, 12, true));
    surfaces = next;
  }

  function land(flake, fromX, fromY) {
    for (const ledge of surfaces) {
      if (!ledge.resting && (!settings.snowOnSurfaces || ledge.element.isConnected === false)) continue;
      const before = fromY - edgeAt(ledge,fromX) + flake.size*.42;
      const after = flake.y - edgeAt(ledge,flake.x) + flake.size*.42;
      if (before > 0 || after < 0 || after === before) continue;
      const x = fromX + (flake.x - fromX) * -before / (after-before);
      if (x < ledge.left || x > ledge.right) continue;
      const snow = ledge.snow;
      const center = clamp(Math.floor((x - ledge.left) / (ledge.right - ledge.left) * snow.length), 0, snow.length - 1);
      for (let i = Math.max(0, center - 2); i <= Math.min(snow.length - 1, center + 2); i++) {
        const weight = [1, .53, .2][Math.abs(i - center)];
        const localCap = ledge.limit * ledge.profile[i];
        const addition = weight * (flake.mass ?? (1.3 + flake.size * .55));
        snow[i] += Math.min(Math.max(0,localCap-snow[i]),addition);
      }
      return true;
    }
    return false;
  }

  function drawDrift(ledge) {
    const {left, right, y, limit, settled, profile, resting, baseline} = ledge;
    const step = (right - left) / (settled.length - 1);
    if (step <= 0) return;
    const still = reducedMotion.matches;
    if (!still && !settled.some(mass => mass > .15)) return;
    const points = Array.from(settled, (mass, i) => {
      const frost = still && stillFrost ? (resting ? 6.5 : 2.8) * profile[i] : 0;
      const taper = resting ? 1 : Math.min(1, i / 2, (settled.length - i - 1) / 2);
      const foot=(baseline?.[i]??y)+1;
      return {x:left+i*step, y:foot-taper*Math.max(frost,mass), foot};
    });
    if (points.every(point => point.foot-point.y <= .15)) return;
    context.beginPath();
    context.moveTo(left, points[0].foot);
    context.lineTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      context.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    context.lineTo(right, points.at(-1).y);
    for (let i=points.length-1;i>=0;i--) context.lineTo(points[i].x,points[i].foot);
    context.closePath();
    const shade = context.createLinearGradient(0,y-limit,0,Math.max(points[0].foot,points.at(-1).foot)+1);
    shade.addColorStop(0, 'rgba(248,252,255,.92)');
    shade.addColorStop(.7, 'rgba(222,239,250,.80)');
    shade.addColorStop(1, 'rgba(167,203,220,.49)');
    context.fillStyle = shade;
    context.fill();
  }

  function settleDrift({snow, settled}, dt) {
    const melt = Math.exp(-dt / 90);
    const blend = 1 - Math.exp(-dt / .8);
    const maxChange = 4 * dt;
    for (let i = 0; i < snow.length; i++) {
      snow[i] *= melt;
      settled[i] += clamp((snow[i] - settled[i]) * blend, -maxChange, maxChange);
    }
  }

  function transportDrift(ledge, windSpeed, dt) {
    const strength = clamp((Math.abs(windSpeed) - 25) / 58, 0, 1);
    if (!strength || !dt) return 0;
    const {snow, profile, limit} = ledge;
    const direction = windSpeed < 0 ? -1 : 1;
    const factor = Math.min(.13, strength * 2.8 * dt);
    let escaped = 0;
    // Start at the downwind edge so transferred snow can move only one bin per step.
    for (let n = 0; n < snow.length; n++) {
      const i = direction > 0 ? snow.length - 1 - n : n;
      const next = i + direction;
      const amount = Math.max(0, snow[i] - .15) * factor;
      if (next < 0 || next >= snow.length) {
        escaped += amount;
        snow[i] -= amount;
      } else {
        const room = Math.max(0, limit * profile[next] - snow[next]);
        const moved = Math.min(amount, room);
        snow[i] -= moved;
        snow[next] += moved;
      }
    }
    return escaped;
  }

  function emitPowder(x, y, velocity, mass, minimumLifetime = 0) {
    if (x < -16 || x > width + 16 || y < 0 || y > height || mass <= 0) return;
    const count = Math.min(64 - powder.length, Math.max(1, Math.min(7, Math.ceil(mass * 2.5))));
    for (let i = 0; i < count; i++) {
      powder.push({x: x + random(-3, 3), y: y + 3, vx: velocity + random(-14, 14), vy: random(5, 34),
        size: random(.6, 1.65), mass: mass / count * .65, life: Math.max(minimumLifetime, random(.7, 2.6))});
    }
  }

  function sweepDrift(ledge) {
    if (Math.abs(pointer.y - edgeAt(ledge,pointer.x)) > 14 || pointer.x < ledge.left - 10 || pointer.x > ledge.right + 10) return;
    const {left, right, snow} = ledge;
    const step = (right - left) / (snow.length - 1);
    let removed = 0;
    for (let i = 0; i < snow.length; i++) {
      const weight = Math.max(0, 1 - Math.abs(left + i * step - pointer.x) / 26);
      const moved = snow[i] * weight * .40;
      snow[i] -= moved;
      removed += moved;
    }
    if (removed > .20) emitPowder(pointer.x,edgeAt(ledge,pointer.x),pointer.vx*.27,removed);
  }

  function pointerMove(event) {
    if (!canvas || !settings.snowPointer || reducedMotion.matches || event.pointerType !== 'mouse') return;
    const time = performance.now(), elapsed = time - pointer.time;
    const sample = event.getCoalescedEvents?.().at(-1) || event;
    const scale = elapsed > 0 && elapsed < 90 ? 1000 / Math.max(10, elapsed) : 0;
    pointer.vx = clamp((sample.clientX - pointer.x) * scale, -520, 520);
    pointer.vy = clamp((sample.clientY - pointer.y) * scale, -520, 520);
    pointer.x = sample.clientX;
    pointer.y = sample.clientY;
    pointer.time = time;
    pointer.sweep ||= Math.hypot(pointer.vx, pointer.vy) > 140;
  }

  function drawPowder(dt) {
    for (let i = powder.length - 1; i >= 0; i--) {
      const grain = powder[i], fromX = grain.x, fromY = grain.y;
      grain.life -= dt;
      grain.vx += (wind * .7 - grain.vx) * dt;
      grain.vy += 120 * dt;
      grain.x += grain.vx * dt;
      grain.y += grain.vy * dt;
      if (grain.life <= 0 || grain.x < -12 || grain.x > width + 12 || grain.y > height + 12 || land(grain, fromX, fromY)) {
        powder.splice(i, 1);
      } else {
        context.globalAlpha = Math.min(.75, grain.life);
        context.drawImage(sprites[1], grain.x, grain.y, grain.size * 3, grain.size * 3);
      }
    }
    context.globalAlpha = 1;
  }

  function drawFlake(flake) {
    if (flake.depth === 0 && measured.some(ledge =>
      flake.x > ledge.left && flake.x < ledge.right && flake.y > edgeAt(ledge,flake.x) && flake.y < ledge.bottom)) return;
    const size = flake.size * 2.65;
    context.globalAlpha = flake.alpha;
    if (flake.depth === 2) {
      context.save();
      context.translate(flake.x, flake.y);
      context.rotate(flake.angle);
      const tilt = .48 + .52 * Math.abs(Math.cos(clock * .9 + flake.phase));
      context.scale(tilt, 1);
      context.drawImage(sprites[2], -size / 2, -size / 2, size, size);
      context.restore();
    } else {
      context.drawImage(sprites[flake.depth], flake.x - size / 2, flake.y - size / 2, size, size);
    }
  }

  function paint(time) {
    const resized = resize();
    const still = reducedMotion.matches;
    if (still) flakes.length = powder.length = 0;
    if (time - lastRead >= (scrolled||layoutDirty ? 80 : 420)) {
      readSurfaces(resized);
      lastRead = time;
      scrolled = false;
      layoutDirty = false;
    }
    const dt = still || previousTime === null ? 0 : Math.min(.075, (time - previousTime) / 1000);
    previousTime = time;
    clock += dt;
    const density = snowDensity();
    const prevailingWind = 9 + 32 * Math.sin(clock * .093 + .25);
    const gust = (prevailingWind + (12 + 23 * density) * Math.sin(clock * .43) + 11 * Math.sin(clock * 1.13 + .7)) *
      settings.snowWind / defaults.snowWind;
    wind += (gust - wind) * (1 - Math.exp(-dt * 1.5));
    const targetCount = still ? 0 : desiredFlakes();
    if (flakes.length < targetCount) {
      spawnBudget += dt * (5 + capacity * .14);
      while (spawnBudget >= 1 && flakes.length < targetCount) {
        flakes.push(flake());
        spawnBudget -= 1;
      }
    } else {
      spawnBudget = 0;
    }
    context.clearRect(0, 0, width, height);
    const cursorActive = !still && settings.snowPointer && time - pointer.time < 120;
    const pointerResponse = 1 - Math.exp(-dt * 4);
    const sweep = cursorActive && pointer.sweep;
    pointer.sweep = false;
    for (const ledge of surfaces) {
      if (!ledge.resting && (!settings.snowOnSurfaces || !ledge.element.isConnected)) continue;
      const escaped = transportDrift(ledge, wind, dt);
      if (!ledge.resting && escaped > 0) {
        ledge.deposit.spill += escaped;
        if (ledge.deposit.spill >= .32) {
          const x = wind < 0 ? ledge.left : ledge.right;
          emitPowder(x,edgeAt(ledge,x),wind*.53,ledge.deposit.spill);
          ledge.deposit.spill = 0;
        }
      }
      if (sweep) sweepDrift(ledge);
      settleDrift(ledge, dt);
      drawDrift(ledge);
    }
    for (let i = flakes.length - 1; i >= 0; i--) {
      const snowflake = flakes[i], fromX = snowflake.x, fromY = snowflake.y;
      const flutter = Math.sin(clock * (1.6 + snowflake.depth * .45) + snowflake.phase);
      const influence = cursorActive ? Math.max(0, 1 - Math.hypot(snowflake.x - pointer.x, snowflake.y - pointer.y) / 106) : 0;
      snowflake.vx += ((pointer.vx * influence * .28) - snowflake.vx) * pointerResponse;
      snowflake.vy += ((pointer.vy * influence * .18) - snowflake.vy) * pointerResponse;
      snowflake.x += (wind * (.5 + snowflake.depth * .31) + flutter * (8 + snowflake.depth * 5) + snowflake.vx) * dt;
      snowflake.y += Math.max(8, snowflake.speed + flutter * 5 + snowflake.vy) * dt;
      snowflake.angle += snowflake.spin * dt;
      if ((snowflake.depth !== 0 && land(snowflake, fromX, fromY)) || snowflake.y > height + 12) {
        if (flakes.length > targetCount) flakes.splice(i, 1);
        else flakes[i] = flake();
        continue;
      }
      if (snowflake.x < -24) snowflake.x = width + 23;
      if (snowflake.x > width + 24) snowflake.x = -23;
      drawFlake(snowflake);
    }
    drawPowder(dt);
  }

  function tick(time) {
    frame = null;
    if (!canvas) return;
    const interval = 1000 / fpsLimit();
    if (time + .8 >= nextPaint || reducedMotion.matches) {
      nextPaint = !nextPaint || time - nextPaint > interval ? time + interval : nextPaint + interval;
      paint(time);
    }
    if (!reducedMotion.matches) frame = requestAnimationFrame(tick);
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previousTime = null;
    nextPaint = 0;
    if (canvas) canvas.remove();
    canvas = context = null;
    surfaces = [];
    measured = [];
    measuredScope = null;
    surfaceObserver?.disconnect();
    observedSurfaces.clear();
    flakes.length = 0;
    powder.length = 0;
    spawnBudget = 0;
  }

  function sync() {
    const root = document.documentElement;
    const host = document.fullscreenElement || document.body;
    if (!root || !host || suspended || document.hidden || forcedColors.matches ||
        root.getAttribute('data-fc-theme') !== 'on' || root.getAttribute('data-fc-stage-mode') !== 'snow') {
      stop();
      return;
    }
    if (!canvas || canvas.parentNode !== host) {
      stop();
      canvas = document.createElement('canvas');
      context = canvas.getContext('2d');
      if (!context) { stop(); return; }
      sprites ||= makeSprites();
      canvas.setAttribute('data-fc-owned', 'snow');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.inert = true;
      host.append(canvas);
      width = height = renderRatio = 0;
    }
    if (reducedMotion.matches) {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      previousTime = null;
      nextPaint = 0;
      flakes.length = 0;
      lastRead = -Infinity;
      paint(performance.now());
    } else if (frame === null) {
      if (!flakes.length) width = height = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  const observer = new MutationObserver(sync);
  function observeTheme() {
    if (document.documentElement) observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-fc-theme', 'data-fc-stage-mode']
    });
    sync();
  }
  document.addEventListener('DOMContentLoaded', observeTheme, {once: true});
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('fullscreenchange', sync);
  window.addEventListener('pointermove', pointerMove, {passive: true});
  window.addEventListener('pointerleave', () => {pointer.time = -Infinity; pointer.sweep = false;}, {passive:true});
  document.addEventListener('scroll', () => {
    if (!canvas) return;
    if (reducedMotion.matches) sync();
    else {
      scrolled = true;
      surfaces = [];
    }
  }, {capture: true, passive: true});
  window.addEventListener('resize', sync, {passive: true});
  window.addEventListener('pagehide', () => { suspended = true; stop(); });
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  reducedMotion.addEventListener('change', () => {stillFrost = true; sync();});
  forcedColors.addEventListener('change', sync);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of keys) {
      if (!Object.hasOwn(changes, key)) continue;
      changedKeys.add(key);
      settings[key] = normalize(key, changes[key].newValue);
    }
    sync();
  });
  chrome.storage.local.get(keys).then(values => {
    for (const key of keys) if (!changedKeys.has(key)) settings[key] = normalize(key, values[key]);
    sync();
  }).catch(() => {});
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== 'clear-snow' || sender.id !== chrome.runtime.id ||
        sender.url !== chrome.runtime.getURL('popup.html')) return false;
    if (canvas) {
      deposits = new WeakMap();
      surfaces = [];
      measured = [];
      powder.length = 0;
      stillFrost = false;
      lastRead = -Infinity;
      sync();
    }
    respond({ok: Boolean(canvas)});
    return false;
  });
  observeTheme();
})();
