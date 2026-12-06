/**
 * Motor de Mascote Articulado 2.5D/SVG — Prefeitinho GEL
 * Arquivo exclusivo: prefeitinho_puppet.js
 *
 * API pública em window.PrefeitinhoPuppet:
 *   - mount(containerEl)
 *   - setPose('apresentando' | 'boasvindas' | 'pode' | 'naopode')
 *   - pointAt(0 | 1 | 2 | null)
 *   - startTalking(audioElementOrNull)
 *   - pulseSpeech(durationMs)
 *   - stopTalking()
 *   - destroy()
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'prefeitinho-puppet-styles';
  var VALID_POSES = {
    apresentando: true,
    boasvindas: true,
    pode: true,
    naopode: true
  };
  var VISEMES = ['closed', 'smile', 'ah', 'oh', 'ee'];
  var SPEECH_OPEN_VISEMES = ['ah', 'oh', 'ee', 'smile'];

  var mediaSourceCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function expLerp(current, target, speed, dt) {
    var factor = 1 - Math.exp(-speed * dt);
    return current + (target - current) * factor;
  }

  function solveTwoBoneIK(sx, sy, wx, wy, L1, L2, bendDir) {
    var dx = wx - sx;
    var dy = wy - sy;
    var dist = Math.hypot(dx, dy) || 0.0001;
    var maxReach = L1 + L2 - 0.5;
    var minReach = Math.abs(L1 - L2) + 0.5;

    if (dist > maxReach) {
      dx = (dx / dist) * maxReach;
      dy = (dy / dist) * maxReach;
      dist = maxReach;
    } else if (dist < minReach) {
      dx = (dx / dist) * minReach;
      dy = (dy / dist) * minReach;
      dist = minReach;
    }

    var a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    var h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    var px = sx + (a * dx) / dist;
    var py = sy + (a * dy) / dist;
    var ex = px + bendDir * ((-h * dy) / dist);
    var ey = py + bendDir * ((h * dx) / dist);

    return {
      ex: ex,
      ey: ey,
      wx: sx + dx,
      wy: sy + dy,
      upperDeg: (Math.atan2(ey - sy, ex - sx) * 180) / Math.PI,
      foreDeg: (Math.atan2(sy + dy - ey, sx + dx - ex) * 180) / Math.PI
    };
  }

  function prefersReducedMotion() {
    try {
      return !!(
        global.matchMedia &&
        global.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (e) {
      return false;
    }
  }

  function isCrossOriginMedia(audioEl) {
    try {
      var src = audioEl.currentSrc || audioEl.src || '';
      if (!src || src.indexOf('blob:') === 0 || src.indexOf('data:') === 0) {
        return false;
      }
      if (typeof global.location !== 'undefined' && global.URL) {
        var parsed = new global.URL(src, global.location.href);
        if (parsed.origin !== global.location.origin && !audioEl.crossOrigin) {
          return true;
        }
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  function injectStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;

    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.pp-stage-root {',
      '  position: relative;',
      '  width: 100%;',
      '  height: 100%;',
      '  display: flex;',
      '  align-items: flex-end;',
      '  justify-content: center;',
      '  overflow: visible;',
      '  user-select: none;',
      '  -webkit-user-select: none;',
      '  pointer-events: none;',
      '}',
      '.pp-stage-svg {',
      '  width: 100%;',
      '  height: 100%;',
      '  max-width: 100%;',
      '  max-height: 100%;',
      '  display: block;',
      '  overflow: visible;',
      '  filter: drop-shadow(0 18px 28px rgba(2, 6, 23, 0.55));',
      '}',
      '.pp-aura-circle {',
      '  transition: fill-opacity 0.45s ease, transform 0.6s ease;',
      '  transform-origin: 200px 265px;',
      '}',
      '.pp-tablet-group {',
      '  transition: opacity 0.3s ease;',
      '}',
      '.pp-viseme { display: none; }',
      '.pp-viseme.is-active { display: block; }',
      '.pp-hand-pose { display: none; }',
      '.pp-hand-pose.is-active { display: block; }'
    ].join('\n');

    document.head.appendChild(style);
  }

  function buildPuppetMarkup() {
    return [
      '<div class="pp-stage-root" data-pp-root="true">',
      '  <svg class="pp-stage-svg" viewBox="0 0 420 520" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mascote animado Prefeitinho GEL">',
      '    <defs>',
      '      <!-- Auras por Pose -->',
      '      <radialGradient id="ppAuraSky" cx="50%" cy="48%" r="50%">',
      '        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.34"/>',
      '        <stop offset="55%" stop-color="#0284c7" stop-opacity="0.12"/>',
      '        <stop offset="100%" stop-color="#020617" stop-opacity="0"/>',
      '      </radialGradient>',
      '      <radialGradient id="ppAuraWelcome" cx="50%" cy="48%" r="50%">',
      '        <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.32"/>',
      '        <stop offset="52%" stop-color="#38bdf8" stop-opacity="0.14"/>',
      '        <stop offset="100%" stop-color="#020617" stop-opacity="0"/>',
      '      </radialGradient>',
      '      <radialGradient id="ppAuraPode" cx="50%" cy="48%" r="50%">',
      '        <stop offset="0%" stop-color="#10b981" stop-opacity="0.46"/>',
      '        <stop offset="55%" stop-color="#059669" stop-opacity="0.18"/>',
      '        <stop offset="100%" stop-color="#020617" stop-opacity="0"/>',
      '      </radialGradient>',
      '      <radialGradient id="ppAuraNaoPode" cx="50%" cy="48%" r="50%">',
      '        <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.42"/>',
      '        <stop offset="48%" stop-color="#e11d48" stop-opacity="0.22"/>',
      '        <stop offset="100%" stop-color="#020617" stop-opacity="0"/>',
      '      </radialGradient>',

      '      <!-- Sombra de Chão -->',
      '      <radialGradient id="ppFloorShadow" cx="50%" cy="50%" r="50%">',
      '        <stop offset="0%" stop-color="#000000" stop-opacity="0.65"/>',
      '        <stop offset="65%" stop-color="#020617" stop-opacity="0.28"/>',
      '        <stop offset="100%" stop-color="#020617" stop-opacity="0"/>',
      '      </radialGradient>',

      '      <!-- Pele 3D -->',
      '      <radialGradient id="ppSkinFace" cx="46%" cy="38%" r="60%">',
      '        <stop offset="0%" stop-color="#ffe1c9"/>',
      '        <stop offset="58%" stop-color="#f4be97"/>',
      '        <stop offset="100%" stop-color="#d58b60"/>',
      '      </radialGradient>',
      '      <linearGradient id="ppSkinNeck" x1="0%" y1="0%" x2="0%" y2="100%">',
      '        <stop offset="0%" stop-color="#cc8158"/>',
      '        <stop offset="55%" stop-color="#eab088"/>',
      '        <stop offset="100%" stop-color="#d89268"/>',
      '      </linearGradient>',
      '      <radialGradient id="ppSkinHand" cx="38%" cy="35%" r="65%">',
      '        <stop offset="0%" stop-color="#ffe2ca"/>',
      '        <stop offset="65%" stop-color="#f0b68c"/>',
      '        <stop offset="100%" stop-color="#ce845a"/>',
      '      </radialGradient>',
      '      <radialGradient id="ppCheekBlush" cx="50%" cy="50%" r="50%">',
      '        <stop offset="0%" stop-color="#fb7185" stop-opacity="0.34"/>',
      '        <stop offset="100%" stop-color="#fb7185" stop-opacity="0"/>',
      '      </radialGradient>',

      '      <!-- Cabelo -->',
      '      <linearGradient id="ppHairMain" x1="20%" y1="0%" x2="80%" y2="100%">',
      '        <stop offset="0%" stop-color="#374151"/>',
      '        <stop offset="32%" stop-color="#1f2937"/>',
      '        <stop offset="72%" stop-color="#111827"/>',
      '        <stop offset="100%" stop-color="#030712"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppHairShine" x1="0%" y1="0%" x2="100%" y2="20%">',
      '        <stop offset="0%" stop-color="#9ca3af" stop-opacity="0.32"/>',
      '        <stop offset="50%" stop-color="#6b7280" stop-opacity="0.12"/>',
      '        <stop offset="100%" stop-color="#111827" stop-opacity="0"/>',
      '      </linearGradient>',

      '      <!-- Terno Azul-Marinho -->',
      '      <linearGradient id="ppSuitBody" x1="15%" y1="0%" x2="85%" y2="100%">',
      '        <stop offset="0%" stop-color="#2c4e82"/>',
      '        <stop offset="45%" stop-color="#1d355b"/>',
      '        <stop offset="100%" stop-color="#0f1d36"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppSuitLapel" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#365c96"/>',
      '        <stop offset="100%" stop-color="#172c4e"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppSuitPants" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#223e6b"/>',
      '        <stop offset="60%" stop-color="#162a4b"/>',
      '        <stop offset="100%" stop-color="#0c182d"/>',
      '      </linearGradient>',

      '      <!-- Camisa & Gravata -->',
      '      <linearGradient id="ppShirt" x1="0%" y1="0%" x2="0%" y2="100%">',
      '        <stop offset="0%" stop-color="#ffffff"/>',
      '        <stop offset="75%" stop-color="#e2e8f0"/>',
      '        <stop offset="100%" stop-color="#cbd5e1"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppTie" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#60a5fa"/>',
      '        <stop offset="38%" stop-color="#2563eb"/>',
      '        <stop offset="100%" stop-color="#1e3a8a"/>',
      '      </linearGradient>',

      '      <!-- Sapatos & Cinto -->',
      '      <linearGradient id="ppLeather" x1="20%" y1="0%" x2="80%" y2="100%">',
      '        <stop offset="0%" stop-color="#9a5328"/>',
      '        <stop offset="45%" stop-color="#6b3414"/>',
      '        <stop offset="100%" stop-color="#3b1907"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppBelt" x1="0%" y1="0%" x2="0%" y2="100%">',
      '        <stop offset="0%" stop-color="#451a03"/>',
      '        <stop offset="50%" stop-color="#291205"/>',
      '        <stop offset="100%" stop-color="#170a03"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppSilver" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#f8fafc"/>',
      '        <stop offset="50%" stop-color="#94a3b8"/>',
      '        <stop offset="100%" stop-color="#475569"/>',
      '      </linearGradient>',
      '      <linearGradient id="ppGold" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#fef08a"/>',
      '        <stop offset="55%" stop-color="#eab308"/>',
      '        <stop offset="100%" stop-color="#a16207"/>',
      '      </linearGradient>',

      '      <!-- Tablet -->',
      '      <linearGradient id="ppTabletScreen" x1="0%" y1="0%" x2="100%" y2="100%">',
      '        <stop offset="0%" stop-color="#f0f9ff"/>',
      '        <stop offset="60%" stop-color="#dbeafe"/>',
      '        <stop offset="100%" stop-color="#bfdbfe"/>',
      '      </linearGradient>',

      '      <!-- Íris dos olhos -->',
      '      <radialGradient id="ppIris" cx="45%" cy="40%" r="55%">',
      '        <stop offset="0%" stop-color="#8b4d24"/>',
      '        <stop offset="65%" stop-color="#532810"/>',
      '        <stop offset="100%" stop-color="#2b1205"/>',
      '      </radialGradient>',
      '    </defs>',

      '    <!-- AURA CONTEXTUAL -->',
      '    <ellipse id="pp-aura-el" class="pp-aura-circle" cx="192" cy="260" rx="158" ry="205" fill="url(#ppAuraSky)" fill-opacity="0.95"/>',

      '    <!-- SOMBRA NO CHÃO -->',
      '    <ellipse id="pp-floor-shadow" cx="188" cy="494" rx="92" ry="18" fill="url(#ppFloorShadow)"/>',

      '    <!-- CORPO COMPLETO ARTICULADO -->',
      '    <g id="pp-character-root">',

      '      <!-- PERNAS & SAPATOS (base ancorada) -->',
      '      <g id="pp-lower-body">',
      '        <!-- Perna esquerda (viewer left) -->',
      '        <path d="M150 326 L181 326 L176 456 L149 456 Z" fill="url(#ppSuitPants)"/>',
      '        <path d="M154 330 L164 330 L161 452 L152 452 Z" fill="#ffffff" fill-opacity="0.06"/>',
      '        <!-- Sapato esquerdo -->',
      '        <g id="pp-shoe-left">',
      '          <path d="M148 453 C144 464 128 470 123 479 C121 486 127 490 144 490 L177 490 C180 490 181 483 179 472 L176 453 Z" fill="url(#ppLeather)"/>',
      '          <path d="M123 483 C124 488 128 491 144 491 L178 491 C180 491 180 487 179 485 L125 485 Z" fill="#1c0d04"/>',
      '          <ellipse cx="141" cy="474" rx="11" ry="4" transform="rotate(-14 141 474)" fill="#ffffff" fill-opacity="0.18"/>',
      '          <path d="M154 460 L164 463 M152 465 L162 468" stroke="#2c1205" stroke-width="1.6" stroke-linecap="round"/>',
      '        </g>',

      '        <!-- Perna direita (viewer right) -->',
      '        <path d="M189 326 L220 326 L223 456 L194 456 Z" fill="url(#ppSuitPants)"/>',
      '        <path d="M194 330 L204 330 L205 452 L197 452 Z" fill="#ffffff" fill-opacity="0.06"/>',
      '        <!-- Sapato direito -->',
      '        <g id="pp-shoe-right">',
      '          <path d="M193 453 L191 472 C190 483 192 490 198 490 L232 490 C248 490 253 485 250 478 C244 469 228 463 224 453 Z" fill="url(#ppLeather)"/>',
      '          <path d="M192 485 C192 488 193 491 198 491 L232 491 C246 491 251 487 250 483 L192 485 Z" fill="#1c0d04"/>',
      '          <ellipse cx="232" cy="475" rx="11" ry="4" transform="rotate(14 232 475)" fill="#ffffff" fill-opacity="0.18"/>',
      '          <path d="M208 462 L218 459 M210 467 L220 464" stroke="#2c1205" stroke-width="1.6" stroke-linecap="round"/>',
      '        </g>',

      '        <!-- Cinto & Fivela -->',
      '        <rect x="148" y="315" width="74" height="12" rx="3" fill="url(#ppBelt)"/>',
      '        <rect x="176" y="313" width="18" height="15" rx="3" fill="url(#ppSilver)" stroke="#1e293b" stroke-width="1"/>',
      '        <rect x="180" y="317" width="10" height="7" rx="1.5" fill="#1e293b"/>',
      '      </g>',

      '      <!-- TRONCO SUPERIOR (respira, gira levemente) -->',
      '      <g id="pp-upper-body">',

      '        <!-- BRAÇO DIREITO ATRÁS/NO OMBRO (camada traseira se necessário) -->',

      '        <!-- TORSO / TERNO -->',
      '        <g id="pp-torso">',
      '          <!-- Camisa branca central -->',
      '          <path d="M162 203 L208 203 L202 315 L168 315 Z" fill="url(#ppShirt)"/>',

      '          <!-- Gravata azul com pivô no nó -->',
      '          <g id="pp-tie" transform="translate(185, 212)">',
      '            <path d="M-7 10 L7 10 L10 88 L0 100 L-10 88 Z" fill="url(#ppTie)"/>',
      '            <path d="M-3 12 L2 12 L4 84 L0 93 L-4 84 Z" fill="#93c5fd" fill-opacity="0.22"/>',
      '            <!-- Nó da gravata -->',
      '            <path d="M-8 -4 Q0 -7 8 -4 L6 10 Q0 12 -6 10 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="0.8"/>',
      '          </g>',

      '          <!-- Colarinho branco -->',
      '          <path d="M167 195 L185 212 L162 222 L156 204 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9"/>',
      '          <path d="M203 195 L185 212 L208 222 L214 204 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9"/>',

      '          <!-- Paletó lado esquerdo -->',
      '          <path d="M134 214 C139 205 153 200 165 202 L176 282 L176 324 C156 324 140 321 136 314 C134 290 133 245 134 214 Z" fill="url(#ppSuitBody)"/>',
      '          <!-- Paletó lado direito -->',
      '          <path d="M236 214 C231 205 217 200 205 202 L182 282 L182 324 C208 324 228 321 234 314 C236 290 237 245 236 214 Z" fill="url(#ppSuitBody)"/>',
      '          <!-- Aba central inferior do paletó -->',
      '          <path d="M174 276 L192 276 L192 324 L174 324 Z" fill="#172b4d"/>',

      '          <!-- Lapelas -->',
      '          <path d="M165 202 L154 220 L165 227 L157 236 L178 278 L178 258 Z" fill="url(#ppSuitLapel)" stroke="#0f172a" stroke-opacity="0.35" stroke-width="0.8"/>',
      '          <path d="M205 202 L216 220 L205 227 L213 236 L184 278 L184 258 Z" fill="url(#ppSuitLapel)" stroke="#0f172a" stroke-opacity="0.35" stroke-width="0.8"/>',

      '          <!-- Bolsos da cintura -->',
      '          <rect x="142" y="286" width="23" height="5" rx="2" fill="#13233e" stroke="#3b5f99" stroke-opacity="0.45" stroke-width="0.7"/>',
      '          <rect x="206" y="286" width="23" height="5" rx="2" fill="#13233e" stroke="#3b5f99" stroke-opacity="0.45" stroke-width="0.7"/>',

      '          <!-- Botões do terno -->',
      '          <circle cx="179" cy="285" r="3.4" fill="#0f172a" stroke="#475569" stroke-width="0.8"/>',
      '          <circle cx="179" cy="304" r="3.4" fill="#0f172a" stroke="#475569" stroke-width="0.8"/>',

      '          <!-- Pin dourado na lapela -->',
      '          <circle cx="215" cy="224" r="3.8" fill="url(#ppGold)" stroke="#78350f" stroke-width="0.6"/>',
      '          <circle cx="214" cy="223" r="1.2" fill="#fef9c3"/>',

      '          <!-- Brasão verde/dourado GEL no peito -->',
      '          <g id="pp-crest" transform="translate(214, 248)">',
      '            <path d="M-9 -10 L9 -10 L9 2 C9 9 0 13 0 13 C0 13 -9 9 -9 2 Z" fill="#15803d" stroke="url(#ppGold)" stroke-width="1.8"/>',
      '            <path d="M-5 -12 L5 -12 L4 -9 L-4 -9 Z" fill="url(#ppGold)"/>',
      '            <circle cx="0" cy="-2" r="3.2" fill="#facc15"/>',
      '            <path d="M-5 4 Q0 7 5 4" stroke="#93c5fd" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
      '          </g>',
      '        </g>',

      '        <!-- PESCOÇO -->',
      '        <path d="M172 164 L198 164 L200 202 Q185 211 170 202 Z" fill="url(#ppSkinNeck)"/>',
      '        <ellipse cx="185" cy="175" rx="14" ry="7" fill="#9a502d" fill-opacity="0.32"/>',

      '        <!-- CABEÇA ARTICULADA -->',
      '        <g id="pp-head" transform="translate(185, 174)">',
      '          <!-- Orelhas -->',
      '          <g id="pp-ears">',
      '            <ellipse cx="-52" cy="-46" rx="10" ry="15" fill="#eab088" stroke="#c77e54" stroke-width="0.9"/>',
      '            <path d="M-54 -52 C-50 -50 -50 -40 -54 -39" fill="none" stroke="#b96d45" stroke-width="2" stroke-linecap="round"/>',
      '            <ellipse cx="52" cy="-46" rx="10" ry="15" fill="#eab088" stroke="#c77e54" stroke-width="0.9"/>',
      '            <path d="M54 -52 C50 -50 50 -40 54 -39" fill="none" stroke="#b96d45" stroke-width="2" stroke-linecap="round"/>',
      '          </g>',

      '          <!-- Cabelo traseiro/lateral -->',
      '          <path d="M-52 -60 C-56 -96 -34 -126 2 -128 C38 -130 56 -104 53 -60 C48 -78 36 -88 18 -90 C-14 -92 -42 -84 -52 -60 Z" fill="url(#ppHairMain)"/>',

      '          <!-- Rosto -->',
      '          <path id="pp-face-shape" d="M-49 -64 C-50 -24 -38 2 0 5 C38 2 50 -24 49 -64 C49 -95 28 -110 0 -110 C-28 -110 -49 -95 -49 -64 Z" fill="url(#ppSkinFace)"/>',

      '          <!-- Rubor suave bochechas -->',
      '          <ellipse cx="-29" cy="-34" rx="13" ry="8" fill="url(#ppCheekBlush)"/>',
      '          <ellipse cx="29" cy="-34" rx="13" ry="8" fill="url(#ppCheekBlush)"/>',

      '          <!-- OLHO ESQUERDO (viewer left) -->',
      '          <g id="pp-eye-left-wrap" transform="translate(-20, -54)">',
      '            <ellipse cx="0" cy="0" rx="13.5" ry="13" fill="#ffffff" stroke="#b97855" stroke-opacity="0.35" stroke-width="1"/>',
      '            <g id="pp-pupil-left">',
      '              <circle cx="0" cy="0.5" r="8.2" fill="url(#ppIris)"/>',
      '              <circle cx="0" cy="0.5" r="4.2" fill="#090503"/>',
      '              <circle cx="-2.6" cy="-2.6" r="2.4" fill="#ffffff"/>',
      '              <circle cx="2.5" cy="2.6" r="1.1" fill="#ffffff" fill-opacity="0.85"/>',
      '            </g>',
      '            <!-- Pálpebra para piscar -->',
      '            <ellipse id="pp-eyelid-left" cx="0" cy="-14" rx="14.5" ry="14" fill="#eab18a" opacity="0"/>',
      '            <path d="M-13 -3 C-8 -13 8 -13 13 -3" fill="none" stroke="#3e2012" stroke-width="2" stroke-linecap="round"/>',
      '          </g>',

      '          <!-- OLHO DIREITO (viewer right) -->',
      '          <g id="pp-eye-right-wrap" transform="translate(20, -54)">',
      '            <ellipse cx="0" cy="0" rx="13.5" ry="13" fill="#ffffff" stroke="#b97855" stroke-opacity="0.35" stroke-width="1"/>',
      '            <g id="pp-pupil-right">',
      '              <circle cx="0" cy="0.5" r="8.2" fill="url(#ppIris)"/>',
      '              <circle cx="0" cy="0.5" r="4.2" fill="#090503"/>',
      '              <circle cx="-2.6" cy="-2.6" r="2.4" fill="#ffffff"/>',
      '              <circle cx="2.5" cy="2.6" r="1.1" fill="#ffffff" fill-opacity="0.85"/>',
      '            </g>',
      '            <!-- Pálpebra para piscar -->',
      '            <ellipse id="pp-eyelid-right" cx="0" cy="-14" rx="14.5" ry="14" fill="#eab18a" opacity="0"/>',
      '            <path d="M-13 -3 C-8 -13 8 -13 13 -3" fill="none" stroke="#3e2012" stroke-width="2" stroke-linecap="round"/>',
      '          </g>',

      '          <!-- SOBRANCELHAS ARTICULADAS -->',
      '          <g id="pp-brow-left" transform="translate(-20, -72)">',
      '            <path d="M-12 2 Q0 -5 12 0" fill="none" stroke="#1c1917" stroke-width="5.2" stroke-linecap="round"/>',
      '          </g>',
      '          <g id="pp-brow-right" transform="translate(20, -72)">',
      '            <path d="M-12 0 Q0 -5 12 2" fill="none" stroke="#1c1917" stroke-width="5.2" stroke-linecap="round"/>',
      '          </g>',

      '          <!-- NARIZ 3D -->',
      '          <g id="pp-nose" transform="translate(0, -40)">',
      '            <path d="M-6 5 C-8 11 8 11 6 5 C4 0 -4 0 -6 5 Z" fill="#e29d76"/>',
      '            <ellipse cx="-1.5" cy="3.8" rx="3.8" ry="2.2" fill="#ffe6d4" fill-opacity="0.55"/>',
      '          </g>',

      '          <!-- BOCA COM 5 VISEMAS REAIS -->',
      '          <g id="pp-mouth-group" transform="translate(0, -17)">',
      '            <!-- 1. closed -->',
      '            <g class="pp-viseme is-active" data-viseme="closed">',
      '              <path d="M-14 0 Q0 6 14 0" fill="none" stroke="#8c422c" stroke-width="2.8" stroke-linecap="round"/>',
      '              <path d="M-6 5 Q0 7 6 5" fill="none" stroke="#cc8560" stroke-width="1.3" stroke-linecap="round"/>',
      '            </g>',
      '            <!-- 2. smile -->',
      '            <g class="pp-viseme" data-viseme="smile">',
      '              <path d="M-18 -2 Q0 14 18 -2 Q0 3 -18 -2 Z" fill="#6b1d22" stroke="#8c422c" stroke-width="1.6" stroke-linejoin="round"/>',
      '              <path d="M-15 -1 Q0 4 15 -1 Q10 4 0 4.5 Q-10 4 -15 -1 Z" fill="#ffffff"/>',
      '              <path d="M-7 6 Q0 9 7 6" fill="#e11d48" fill-opacity="0.6"/>',
      '            </g>',
      '            <!-- 3. ah -->',
      '            <g class="pp-viseme" data-viseme="ah">',
      '              <path d="M-15 -3 Q0 -5 15 -3 C16 10 9 16 0 16 C-9 16 -16 10 -15 -3 Z" fill="#581219" stroke="#8c422c" stroke-width="1.8"/>',
      '              <path d="M-12 -2 Q0 1 12 -2 L10 2 Q0 4 -10 2 Z" fill="#ffffff"/>',
      '              <ellipse cx="0" cy="11.5" rx="7.5" ry="3.8" fill="#fb7185" fill-opacity="0.8"/>',
      '            </g>',
      '            <!-- 4. oh -->',
      '            <g class="pp-viseme" data-viseme="oh">',
      '              <ellipse cx="0" cy="4" rx="8.5" ry="10.2" fill="#581219" stroke="#8c422c" stroke-width="2"/>',
      '              <path d="M-5 -2 Q0 0 5 -2 L4 1 Q0 2 -4 1 Z" fill="#ffffff" fill-opacity="0.9"/>',
      '              <ellipse cx="0" cy="10" rx="4.5" ry="2.6" fill="#fb7185" fill-opacity="0.72"/>',
      '            </g>',
      '            <!-- 5. ee -->',
      '            <g class="pp-viseme" data-viseme="ee">',
      '              <path d="M-18 -2 Q0 1 18 -2 C19 8 10 10 0 10 C-10 10 -19 8 -18 -2 Z" fill="#581219" stroke="#8c422c" stroke-width="1.8"/>',
      '              <path d="M-15 -1 Q0 1.5 15 -1 L14 3 Q0 4 -14 3 Z" fill="#ffffff"/>',
      '              <path d="M-12 6.5 Q0 7.5 12 6.5 L11 8.8 Q0 9.4 -11 8.8 Z" fill="#f1f5f9"/>',
      '            </g>',
      '          </g>',

      '          <!-- TOPETE / CABELO FRONTAL PENTEADO PARA O LADO -->',
      '          <g id="pp-hair-front">',
      '            <path d="M-51 -58 C-53 -86 -36 -110 -8 -108 C14 -107 34 -101 47 -83 C52 -75 52 -64 49 -57 C45 -72 34 -84 18 -88 C-2 -93 -28 -89 -42 -77 C-47 -72 -49 -64 -51 -58 Z" fill="url(#ppHairMain)"/>',
      '            <!-- Onda superior penteada para o lado -->',
      '            <path d="M-46 -80 C-44 -115 -18 -138 14 -134 C38 -131 53 -111 52 -82 C44 -98 25 -104 4 -103 C-16 -102 -36 -95 -46 -80 Z" fill="url(#ppHairMain)"/>',
      '            <path d="M-32 -106 C-12 -124 18 -126 36 -109" fill="none" stroke="url(#ppHairShine)" stroke-width="7" stroke-linecap="round"/>',
      '            <path d="M-24 -94 C-5 -105 16 -105 32 -95" fill="none" stroke="#9ca3af" stroke-opacity="0.22" stroke-width="2.5" stroke-linecap="round"/>',
      '            <!-- Costeletas -->',
      '            <path d="M-51 -65 L-47 -48 L-43 -62 Z" fill="#111827"/>',
      '            <path d="M51 -65 L47 -48 L43 -62 Z" fill="#111827"/>',
      '          </g>',
      '        </g>',

      '        <!-- BRAÇO ESQUERDO ARTICULADO (viewer left, com Tablet "MEU PREFEITINHO APP") -->',
      '        <g id="pp-left-arm">',
      '          <!-- Manga superior -->',
      '          <line id="pp-l-upper-shadow" x1="138" y1="220" x2="104" y2="262" stroke="#0b1528" stroke-width="26" stroke-linecap="round"/>',
      '          <line id="pp-l-upper" x1="138" y1="220" x2="104" y2="262" stroke="url(#ppSuitBody)" stroke-width="23" stroke-linecap="round"/>',
      '          <!-- Antebraço -->',
      '          <line id="pp-l-fore-shadow" x1="104" y1="262" x2="115" y2="282" stroke="#0b1528" stroke-width="23" stroke-linecap="round"/>',
      '          <line id="pp-l-fore" x1="104" y1="262" x2="115" y2="282" stroke="url(#ppSuitBody)" stroke-width="20" stroke-linecap="round"/>',
      '          <!-- Punho camisa + mão + tablet -->',
      '          <g id="pp-left-wrist-group" transform="translate(115, 282)">',
      '            <rect x="-8" y="-8" width="12" height="16" rx="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.8"/>',
      '            <!-- Tablet "MEU PREFEITINHO APP" -->',
      '            <g id="pp-tablet" class="pp-tablet-group" transform="translate(-26, -34) rotate(-14)">',
      '              <!-- Corpo do tablet -->',
      '              <rect x="-24" y="-32" width="66" height="84" rx="8" fill="#0f172a" stroke="#475569" stroke-width="1.8"/>',
      '              <rect x="-19" y="-26" width="56" height="72" rx="4" fill="url(#ppTabletScreen)"/>',
      '              <!-- Barra topo tablet -->',
      '              <rect x="-19" y="-26" width="56" height="12" rx="3" fill="#1e3a8a"/>',
      '              <circle cx="9" cy="-29" r="1.3" fill="#94a3b8"/>',
      '              <!-- Texto legível MEU PREFEITINHO APP -->',
      '              <text x="9" y="-17.5" text-anchor="middle" font-family="system-ui, sans-serif" font-size="5.6" font-weight="800" fill="#fde047" letter-spacing="0.4">MEU PREFEITINHO</text>',
      '              <!-- Prédio/Ícone + APP -->',
      '              <g transform="translate(9, 4)">',
      '                <path d="M-12 6 L12 6 L12 10 L-12 10 Z" fill="#1e40af"/>',
      '                <path d="M-9 -4 L9 -4 L9 6 L-9 6 Z" fill="#2563eb"/>',
      '                <polygon points="-11,-4 0,-12 11,-4" fill="#1e3a8a"/>',
      '                <rect x="-3" y="0" width="6" height="6" fill="#dbeafe"/>',
      '              </g>',
      '              <rect x="-13" y="19" width="44" height="10" rx="3" fill="#0284c7"/>',
      '              <text x="9" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="6.4" font-weight="900" fill="#ffffff" letter-spacing="0.9">APP</text>',
      '              <rect x="-11" y="34" width="24" height="3" rx="1.5" fill="#64748b" fill-opacity="0.55"/>',
      '              <circle cx="23" cy="35" r="4.5" fill="#10b981" fill-opacity="0.85"/>',
      '            </g>',
      '            <!-- Dedos segurando lateral do tablet -->',
      '            <g id="pp-left-hand">',
      '              <ellipse cx="4" cy="2" rx="9" ry="10" fill="url(#ppSkinHand)"/>',
      '              <rect x="-5" y="-5" width="9" height="4.2" rx="2.1" fill="#f1b78e" stroke="#cb8158" stroke-width="0.6"/>',
      '              <rect x="-6" y="0" width="10" height="4.2" rx="2.1" fill="#f1b78e" stroke="#cb8158" stroke-width="0.6"/>',
      '              <rect x="-5" y="5" width="9" height="4.2" rx="2.1" fill="#f1b78e" stroke="#cb8158" stroke-width="0.6"/>',
      '            </g>',
      '          </g>',
      '        </g>',

      '        <!-- BRAÇO DIREITO ARTICULADO (viewer right: ombro, cotovelo, pulso e mão dinâmica) -->',
      '        <g id="pp-right-arm">',
      '          <!-- Manga superior -->',
      '          <line id="pp-r-upper-shadow" x1="234" y1="220" x2="288" y2="236" stroke="#0b1528" stroke-width="26" stroke-linecap="round"/>',
      '          <line id="pp-r-upper" x1="234" y1="220" x2="288" y2="236" stroke="url(#ppSuitBody)" stroke-width="23" stroke-linecap="round"/>',
      '          <!-- Antebraço -->',
      '          <line id="pp-r-fore-shadow" x1="288" y1="236" x2="345" y2="226" stroke="#0b1528" stroke-width="23" stroke-linecap="round"/>',
      '          <line id="pp-r-fore" x1="288" y1="236" x2="345" y2="226" stroke="url(#ppSuitBody)" stroke-width="20" stroke-linecap="round"/>',

      '          <!-- Pulso + Punho da camisa + Mãos trocáveis -->',
      '          <g id="pp-right-wrist-group" transform="translate(345, 226)">',
      '            <!-- Punho branco da camisa -->',
      '            <g id="pp-right-cuff">',
      '              <rect x="-8" y="-9.5" width="13" height="19" rx="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9"/>',
      '            </g>',

      '            <!-- Mão 1: DEDO INDICADOR APONTANDO PARA A DIREITA -->',
      '            <g id="pp-hand-point" class="pp-hand-pose is-active" data-hand="point">',
      '              <!-- Palma -->',
      '              <path d="M2 -10 C12 -12 24 -9 26 0 C27 9 19 14 9 13 C3 12 0 8 2 -10 Z" fill="url(#ppSkinHand)"/>',
      '              <!-- Polegar apoiado em cima -->',
      '              <path d="M4 -8 C9 -16 19 -17 24 -12 C26 -9 22 -5 14 -6 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <!-- DEDO INDICADOR ESTENDIDO APONTANDO -->',
      '              <path d="M18 -9 L51 -8 C56 -8 57 -1 51 0 L18 1 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <ellipse cx="49" cy="-4" rx="2.5" ry="1.8" fill="#ffe6d4" fill-opacity="0.75"/>',
      '              <line x1="33" y1="-7.5" x2="33" y2="-1" stroke="#c77e54" stroke-opacity="0.4" stroke-width="1"/>',
      '              <!-- Dedos dobrados (médio, anelar, mínimo) -->',
      '              <rect x="14" y="0.5" width="13" height="5.2" rx="2.6" fill="#eba97e" stroke="#b96d45" stroke-width="0.7"/>',
      '              <rect x="13" y="5.5" width="11.5" height="4.8" rx="2.4" fill="#e59e72" stroke="#b96d45" stroke-width="0.7"/>',
      '              <rect x="11" y="10" width="9.5" height="4.4" rx="2.2" fill="#dc9266" stroke="#b96d45" stroke-width="0.7"/>',
      '            </g>',

      '            <!-- Mão 2: ACENANDO (BOAS-VINDAS) -->',
      '            <g id="pp-hand-wave" class="pp-hand-pose" data-hand="wave">',
      '              <path d="M-12 4 C-15 -10 -12 -22 0 -23 C12 -22 15 -10 12 4 C9 10 -9 10 -12 4 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <!-- Polegar -->',
      '              <path d="M-11 -2 C-20 -7 -24 -17 -19 -21 C-15 -23 -10 -16 -9 -8 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <!-- 4 dedos abertos -->',
      '              <rect x="-12" y="-44" width="5.6" height="24" rx="2.8" transform="rotate(-10 -9 -22)" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="-4.5" y="-49" width="5.8" height="28" rx="2.9" transform="rotate(-2 -1.5 -22)" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="3" y="-46" width="5.6" height="26" rx="2.8" transform="rotate(6 5.5 -22)" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="9.5" y="-39" width="5" height="21" rx="2.5" transform="rotate(14 12 -20)" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <path d="M-6 -6 Q0 -11 7 -6" fill="none" stroke="#c77e54" stroke-opacity="0.45" stroke-width="1.3" stroke-linecap="round"/>',
      '            </g>',

      '            <!-- Mão 3: JOINHA FIRME (PODE) -->',
      '            <g id="pp-hand-thumbsup" class="pp-hand-pose" data-hand="thumbsup">',
      '              <!-- Polegar para cima -->',
      '              <path d="M-5 -12 L-6 -40 C-6 -46 3 -47 5 -40 L8 -13 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.8"/>',
      '              <ellipse cx="-0.5" cy="-40" rx="2.4" ry="3.2" fill="#ffe6d4" fill-opacity="0.75"/>',
      '              <!-- Punho fechado -->',
      '              <rect x="-10" y="-14" width="24" height="26" rx="8" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.8"/>',
      '              <rect x="2" y="-12" width="14" height="6" rx="3" fill="#f3bb94" stroke="#b96d45" stroke-width="0.7"/>',
      '              <rect x="3" y="-6" width="14" height="6" rx="3" fill="#eba97e" stroke="#b96d45" stroke-width="0.7"/>',
      '              <rect x="2" y="0" width="13.5" height="6" rx="3" fill="#e59e72" stroke="#b96d45" stroke-width="0.7"/>',
      '              <rect x="0" y="6" width="12.5" height="5.5" rx="2.7" fill="#dc9266" stroke="#b96d45" stroke-width="0.7"/>',
      '            </g>',

      '            <!-- Mão 4: PARE / STOP (NÃO PODE) -->',
      '            <g id="pp-hand-stop" class="pp-hand-pose" data-hand="stop">',
      '              <path d="M-14 5 C-17 -10 -15 -24 0 -25 C15 -24 17 -10 14 5 C11 11 -11 11 -14 5 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.8"/>',
      '              <!-- Polegar firme -->',
      '              <path d="M-13 -1 C-21 -5 -26 -14 -21 -19 C-17 -22 -11 -14 -11 -7 Z" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.8"/>',
      '              <!-- Dedos juntos eretos -->',
      '              <rect x="-12.5" y="-48" width="6" height="25" rx="3" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="-5.5" y="-53" width="6" height="29" rx="3" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="1.5" y="-50" width="6" height="27" rx="3" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <rect x="8.5" y="-42" width="5.5" height="21" rx="2.7" fill="url(#ppSkinHand)" stroke="#c77e54" stroke-width="0.7"/>',
      '              <path d="M-7 -6 Q0 -11 8 -6 M-6 -14 Q0 -17 6 -14" fill="none" stroke="#c77e54" stroke-opacity="0.42" stroke-width="1.2" stroke-linecap="round"/>',
      '            </g>',

      '          </g>',
      '        </g>',

      '      </g>',
      '    </g>',
      '  </svg>',
      '</div>'
    ].join('\n');
  }

  function createEngine() {
    var state = {
      mounted: false,
      container: null,
      els: {},
      pose: 'apresentando',
      pointIndex: 1, // 0 = topo, 1 = meio, 2 = inferior, null = amplo
      isTalking: false,
      audioEl: null,
      audioCtx: null,
      analyser: null,
      freqData: null,

      // Tempos & Animação contínua
      rafId: null,
      lastTime: 0,
      time: 0,
      nextBlinkAt: 2.8,
      blinkProgress: -1, // -1 = aberto, 0..1 = piscando
      noShakeTimer: 0,
      posePopTimer: 0,

      // Fala / Visemas
      viseme: 'closed',
      syllableTimer: 0,
      syllableStep: 0,
      speechPulseTimer: 0,
      speechPulseDuration: 0.16,
      speechEnergy: 0,

      // Valores interpolados atuais (para suavidade 60fps)
      cur: {
        bodyShiftX: 0,
        bodyTiltDeg: 0,
        torsoTurnX: 3,
        headTiltDeg: 0,
        headNodY: 0,
        headShakeDeg: 0,
        eyeX: 1.5,
        eyeY: 0,
        browOffsetY: 0,
        browTiltDeg: 0,
        jawY: 0,
        tieDeg: 0,
        rWristX: 356,
        rWristY: 224,
        rHandDeg: 0,
        lWristX: 112,
        lWristY: 276,
        lHandDeg: 0,
        tabletOpacity: 1
      }
    };

    function queryElements(root) {
      return {
        root: root.querySelector('[data-pp-root]'),
        aura: root.querySelector('#pp-aura-el'),
        floorShadow: root.querySelector('#pp-floor-shadow'),
        charRoot: root.querySelector('#pp-character-root'),
        upperBody: root.querySelector('#pp-upper-body'),
        torso: root.querySelector('#pp-torso'),
        tie: root.querySelector('#pp-tie'),
        head: root.querySelector('#pp-head'),
        pupilLeft: root.querySelector('#pp-pupil-left'),
        pupilRight: root.querySelector('#pp-pupil-right'),
        eyelidLeft: root.querySelector('#pp-eyelid-left'),
        eyelidRight: root.querySelector('#pp-eyelid-right'),
        browLeft: root.querySelector('#pp-brow-left'),
        browRight: root.querySelector('#pp-brow-right'),
        mouthGroup: root.querySelector('#pp-mouth-group'),
        visemes: root.querySelectorAll('.pp-viseme'),
        lUpper: root.querySelector('#pp-l-upper'),
        lUpperShadow: root.querySelector('#pp-l-upper-shadow'),
        lFore: root.querySelector('#pp-l-fore'),
        lForeShadow: root.querySelector('#pp-l-fore-shadow'),
        lWristGroup: root.querySelector('#pp-left-wrist-group'),
        tablet: root.querySelector('#pp-tablet'),
        rUpper: root.querySelector('#pp-r-upper'),
        rUpperShadow: root.querySelector('#pp-r-upper-shadow'),
        rFore: root.querySelector('#pp-r-fore'),
        rForeShadow: root.querySelector('#pp-r-fore-shadow'),
        rWristGroup: root.querySelector('#pp-right-wrist-group'),
        rCuff: root.querySelector('#pp-right-cuff'),
        handPoses: root.querySelectorAll('.pp-hand-pose')
      };
    }

    function setActiveViseme(name) {
      var target = VISEMES.indexOf(name) >= 0 ? name : 'closed';
      if (state.viseme === target && state.els.visemes) return;
      state.viseme = target;
      if (!state.els.visemes) return;
      for (var i = 0; i < state.els.visemes.length; i++) {
        var el = state.els.visemes[i];
        if (el.getAttribute('data-viseme') === target) {
          el.classList.add('is-active');
        } else {
          el.classList.remove('is-active');
        }
      }
    }

    function setActiveHandPose(handName) {
      if (!state.els.handPoses) return;
      for (var i = 0; i < state.els.handPoses.length; i++) {
        var el = state.els.handPoses[i];
        if (el.getAttribute('data-hand') === handName) {
          el.classList.add('is-active');
        } else {
          el.classList.remove('is-active');
        }
      }
    }

    function updateAuraForPose() {
      if (!state.els.aura) return;
      var fillMap = {
        apresentando: 'url(#ppAuraSky)',
        boasvindas: 'url(#ppAuraWelcome)',
        pode: 'url(#ppAuraPode)',
        naopode: 'url(#ppAuraNaoPode)'
      };
      state.els.aura.setAttribute('fill', fillMap[state.pose] || 'url(#ppAuraSky)');
    }

    function getHandNameForPose() {
      if (state.pose === 'boasvindas') return 'wave';
      if (state.pose === 'pode') return 'thumbsup';
      if (state.pose === 'naopode') return 'stop';
      return 'point';
    }

    function setupAudioAnalyser(audioEl) {
      cleanupAudioNodes();
      if (!audioEl || typeof audioEl !== 'object') return;
      if (isCrossOriginMedia(audioEl)) return;

      try {
        var AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return;

        var cached = mediaSourceCache && mediaSourceCache.get(audioEl);
        if (cached && cached.ctx && cached.ctx.state !== 'closed') {
          state.audioCtx = cached.ctx;
          state.analyser = cached.analyser;
          state.freqData = cached.freqData;
          if (state.audioCtx.state === 'suspended' && state.audioCtx.resume) {
            state.audioCtx.resume().catch(function () {});
          }
          return;
        }

        var ctx = new AudioCtx();
        var source = ctx.createMediaElementSource(audioEl);
        var analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.45;
        source.connect(analyser);
        analyser.connect(ctx.destination);

        var freqData = new Uint8Array(analyser.frequencyBinCount);
        if (mediaSourceCache) {
          mediaSourceCache.set(audioEl, {
            ctx: ctx,
            source: source,
            analyser: analyser,
            freqData: freqData
          });
        }

        state.audioCtx = ctx;
        state.analyser = analyser;
        state.freqData = freqData;

        if (ctx.state === 'suspended' && ctx.resume) {
          ctx.resume().catch(function () {});
        }
      } catch (err) {
        // Fallback seguro para cadência silábica se CORS/WebAudio falhar
        state.analyser = null;
        state.freqData = null;
      }
    }

    function cleanupAudioNodes() {
      state.analyser = null;
      state.freqData = null;
    }

    function closeAudioContextOnDestroy() {
      if (state.audioCtx && state.audioCtx.state !== 'closed') {
        try {
          state.audioCtx.close().catch(function () {});
        } catch (e) {}
      }
      state.audioCtx = null;
      cleanupAudioNodes();
    }

    function computeAudioEnergy(dt) {
      var reduced = prefersReducedMotion();
      var measured = -1;

      if (state.analyser && state.freqData && state.audioEl && !state.audioEl.paused) {
        try {
          state.analyser.getByteFrequencyData(state.freqData);
          var sum = 0;
          var count = Math.min(24, state.freqData.length);
          for (var i = 1; i < count; i++) {
            sum += state.freqData[i];
          }
          var avg = count > 1 ? sum / (count - 1) : 0;
          if (avg > 1.5) {
            measured = clamp((avg - 4) / 72, 0, 1);
          }
        } catch (e) {
          measured = -1;
        }
      }

      if (measured >= 0) {
        state.speechEnergy = expLerp(state.speechEnergy, measured, 24, dt);
        return state.speechEnergy;
      }

      // Cadência silábica natural + pulso explícito (onboundary)
      if (state.speechPulseTimer > 0) {
        var ratio = state.speechPulseDuration > 0 ? state.speechPulseTimer / state.speechPulseDuration : 0;
        var pulseEnv = Math.sin(ratio * Math.PI);
        state.speechEnergy = Math.max(state.speechEnergy * 0.88, 0.45 + pulseEnv * 0.55);
        return clamp(state.speechEnergy, 0, 1);
      }

      // Ritmo silábico orgânico contínuo enquanto está falando
      state.syllableTimer -= dt;
      if (state.syllableTimer <= 0) {
        state.syllableTimer = reduced ? 0.22 : 0.085 + ((state.syllableStep * 37) % 10) * 0.008;
        state.syllableStep = (state.syllableStep + 1) % 16;
      }

      var wave =
        0.52 +
        0.34 * Math.sin(state.time * 17.5) +
        0.18 * Math.cos(state.time * 11.2);
      var target = clamp(wave, 0.12, 0.96);
      state.speechEnergy = expLerp(state.speechEnergy, target, 18, dt);
      return state.speechEnergy;
    }

    function updateMouthFromSpeech(dt) {
      if (state.speechPulseTimer > 0) {
        state.speechPulseTimer = Math.max(0, state.speechPulseTimer - dt);
      }

      var activeSpeech = state.isTalking || state.speechPulseTimer > 0;
      if (!activeSpeech) {
        state.speechEnergy = expLerp(state.speechEnergy, 0, 16, dt);
        var restViseme =
          state.pose === 'naopode'
            ? 'closed'
            : 'smile';
        setActiveViseme(restViseme);
        return 0;
      }

      var energy = computeAudioEnergy(dt);
      var phase = Math.floor(state.time * 11.5 + state.syllableStep) % 4;
      var viseme = 'smile';

      if (energy < 0.14) {
        viseme = 'closed';
      } else if (energy < 0.34) {
        viseme = phase % 2 === 0 ? 'smile' : 'ee';
      } else if (energy < 0.62) {
        viseme = SPEECH_OPEN_VISEMES[phase % SPEECH_OPEN_VISEMES.length];
      } else {
        viseme = phase === 1 ? 'oh' : 'ah';
      }

      setActiveViseme(viseme);
      return energy;
    }

    function getTargetsForState(t, energy) {
      var reduced = prefersReducedMotion();
      var talkAmp = state.isTalking && !reduced ? 0.45 + energy * 0.75 : 0;

      // Respiração natural e leve balanço de apresentador vivo
      var breath = reduced ? 0 : Math.sin(t * 2.1);
      var microSway = reduced ? 0 : Math.sin(t * 1.15);

      var target = {
        bodyShiftX: microSway * 2.5,
        bodyTiltDeg: microSway * 0.9,
        torsoTurnX: 0,
        headTiltDeg: microSway * 1.4,
        headNodY: breath * -1.4 + (state.isTalking && !reduced ? Math.sin(t * 9.5) * energy * 2.2 : 0),
        headShakeDeg: 0,
        eyeX: 0,
        eyeY: 0,
        browOffsetY: breath * -0.6 + (state.isTalking && !reduced ? -energy * 2.5 : 0),
        browTiltDeg: 0,
        jawY: state.isTalking ? energy * 2.1 : 0,
        tieDeg: -microSway * 2.8 - (state.isTalking && !reduced ? Math.sin(t * 6.5) * energy * 1.6 : 0),
        rWristX: 356,
        rWristY: 224,
        rHandDeg: 0,
        lWristX: 112,
        lWristY: 276,
        lHandDeg: 0,
        tabletOpacity: 1
      };

      // Olhar atento (micro-movimento sutil)
      var idleLookX = reduced ? 0 : Math.sin(t * 0.65) * 0.7;

      // Cabeça negativa suave ao entrar em 'naopode'
      if (state.noShakeTimer > 0 && !reduced) {
        var p = state.noShakeTimer / 0.85;
        target.headShakeDeg = Math.sin(p * Math.PI * 3.5) * 7.5 * p;
      }

      // Alvo de apontamento (cards 0=topo, 1=meio, 2=inferior, null=amplo)
      var pt = state.pointIndex;
      var lookRightX = pt === 0 ? 3.4 : pt === 1 ? 3.8 : pt === 2 ? 3.3 : 2.2;
      var lookRightY = pt === 0 ? -2.4 : pt === 1 ? 0.1 : pt === 2 ? 2.5 : -0.4;

      if (state.pose === 'apresentando') {
        target.bodyShiftX += 4;
        target.bodyTiltDeg += 2.2;
        target.torsoTurnX = 4;

        // Braço esquerdo segura tablet visível
        target.lWristX = 114 + (state.isTalking && !reduced ? Math.sin(t * 3.8) * 3.5 : 0);
        target.lWristY = 278 + breath * -1.5 + (state.isTalking && !reduced ? Math.cos(t * 4.4) * 3 : 0);
        target.lHandDeg = -4 + microSway * 2;
        target.tabletOpacity = 1;

        // Braço direito articulado APONTANDO PARA A DIREITA
        var jab = state.isTalking && !reduced ? Math.sin(t * 10.5) * (2.5 + energy * 5.5) : 0;
        var pulseBoost = state.speechPulseTimer > 0 && !reduced ? 4.5 : 0;

        if (pt === 0) {
          target.rWristX = 342 + jab + pulseBoost;
          target.rWristY = 172 + breath * -2 + (state.isTalking && !reduced ? Math.cos(t * 9) * 3 : 0);
          target.rHandDeg = -22 + (state.isTalking && !reduced ? Math.sin(t * 10.5) * 4 : 0);
          target.headTiltDeg = -4 + talkAmp * 1.5;
        } else if (pt === 2) {
          target.rWristX = 342 + jab + pulseBoost;
          target.rWristY = 276 + breath * -1.5 + (state.isTalking && !reduced ? Math.cos(t * 9) * 3 : 0);
          target.rHandDeg = 22 + (state.isTalking && !reduced ? Math.sin(t * 10.5) * 4 : 0);
          target.headTiltDeg = 5 + talkAmp * 1.5;
        } else if (pt === null) {
          var sweep = reduced ? 0 : Math.sin(t * 1.65);
          target.rWristX = 340 + Math.abs(sweep) * 8 + jab;
          target.rWristY = 222 + sweep * 30;
          target.rHandDeg = sweep * 14 + (state.isTalking && !reduced ? Math.sin(t * 10.5) * 3.5 : 0);
          target.headTiltDeg = sweep * 3.5;
        } else {
          // pt === 1 (meio, padrão)
          target.rWristX = 348 + jab + pulseBoost;
          target.rWristY = 224 + breath * -1.8 + (state.isTalking && !reduced ? Math.cos(t * 9) * 2.8 : 0);
          target.rHandDeg = 0 + (state.isTalking && !reduced ? Math.sin(t * 10.5) * 4.5 : 0);
          target.headTiltDeg = 1.5 + talkAmp * 1.2;
        }

        target.eyeX = lookRightX + idleLookX * 0.35;
        target.eyeY = lookRightY;
      } else if (state.pose === 'boasvindas') {
        target.torsoTurnX = 0;
        target.headTiltDeg = -2.5 + microSway * 2;
        target.browOffsetY -= 1.8;

        // Tablet visível à esquerda
        target.lWristX = 104;
        target.lWristY = 266 + breath * -2;
        target.lHandDeg = -6 + microSway * 2.5;
        target.tabletOpacity = 1;

        // Braço direito acenando continuamente (wave)
        var waveOsc = reduced ? 0 : Math.sin(t * 6.4);
        target.rWristX = 316 + waveOsc * 18;
        target.rWristY = 160 + Math.abs(waveOsc) * -8 + breath * -2;
        target.rHandDeg = 10 + waveOsc * 20;

        target.eyeX = pt !== null && pt !== undefined ? lookRightX * 0.45 : idleLookX;
        target.eyeY = pt !== null && pt !== undefined ? lookRightY * 0.4 : -0.3;
      } else if (state.pose === 'pode') {
        var celebrate = reduced ? 0 : Math.sin(t * 4.8);
        target.bodyShiftX += celebrate * 2;
        target.headTiltDeg = -4 + celebrate * 2.2;
        target.headNodY += Math.abs(celebrate) * -2.2;
        target.browOffsetY -= 3.2;
        target.browTiltDeg = -4;

        // Braço esquerdo relaxado ao lado
        target.lWristX = 122;
        target.lWristY = 322 + breath * -1.2;
        target.lHandDeg = 8;
        target.tabletOpacity = 0;

        // JOINHA firme em destaque
        target.rWristX = 308 + (state.isTalking && !reduced ? Math.sin(t * 8) * 4 : 0);
        target.rWristY = 192 + celebrate * -6 + (state.isTalking && !reduced ? -energy * 5 : 0);
        target.rHandDeg = -6 + celebrate * 5;

        target.eyeX = pt !== null && pt !== undefined ? lookRightX * 0.4 : idleLookX;
        target.eyeY = pt !== null && pt !== undefined ? lookRightY * 0.35 : -0.4;
      } else if (state.pose === 'naopode') {
        target.torsoTurnX = 0;
        target.headTiltDeg = 1.5;
        target.browOffsetY += 1.8;
        target.browTiltDeg = 8; // Expressão educativa gentil (não agressiva)

        // Braço esquerdo relaxado ao lado
        target.lWristX = 122;
        target.lWristY = 324 + breath * -1;
        target.lHandDeg = 6;
        target.tabletOpacity = 0;

        // Mão erguida em PARE (stop)
        var firmPulse = state.isTalking && !reduced ? Math.sin(t * 7.5) * energy * 4 : 0;
        target.rWristX = 304;
        target.rWristY = 180 + breath * -1.4 - firmPulse;
        target.rHandDeg = -4 + (state.isTalking && !reduced ? Math.sin(t * 7.5) * 3 : 0);

        target.eyeX = pt !== null && pt !== undefined ? lookRightX * 0.35 : idleLookX * 0.5;
        target.eyeY = pt !== null && pt !== undefined ? lookRightY * 0.3 : 0.3;
      }

      return target;
    }

    function updateBlink(dt) {
      if (state.blinkProgress >= 0) {
        state.blinkProgress += dt / 0.16; // Piscada natural rápida (~160ms)
        if (state.blinkProgress >= 1) {
          state.blinkProgress = -1;
          state.nextBlinkAt = state.time + 2.5 + Math.random() * 2.0; // 2.5s a 4.5s
        }
      } else if (state.time >= state.nextBlinkAt) {
        state.blinkProgress = 0;
      }

      var closedAmount = 0;
      if (state.blinkProgress >= 0) {
        closedAmount = Math.sin(state.blinkProgress * Math.PI);
      }

      if (state.els.eyelidLeft && state.els.eyelidRight) {
        var lidY = -14 + closedAmount * 14;
        var opacity = closedAmount > 0.05 ? clamp(closedAmount * 1.4, 0, 1) : 0;
        state.els.eyelidLeft.setAttribute('cy', lidY.toFixed(2));
        state.els.eyelidLeft.setAttribute('opacity', opacity.toFixed(2));
        state.els.eyelidRight.setAttribute('cy', lidY.toFixed(2));
        state.els.eyelidRight.setAttribute('opacity', opacity.toFixed(2));
      }
    }

    function applyTransforms(dt) {
      if (!state.mounted || !state.els.charRoot) return;

      var energy = updateMouthFromSpeech(dt);
      var target = getTargetsForState(state.time, energy);
      var c = state.cur;

      c.bodyShiftX = expLerp(c.bodyShiftX, target.bodyShiftX, 8, dt);
      c.bodyTiltDeg = expLerp(c.bodyTiltDeg, target.bodyTiltDeg, 8, dt);
      c.torsoTurnX = expLerp(c.torsoTurnX, target.torsoTurnX, 9, dt);
      c.headTiltDeg = expLerp(c.headTiltDeg, target.headTiltDeg, 10, dt);
      c.headNodY = expLerp(c.headNodY, target.headNodY, 12, dt);
      c.headShakeDeg = expLerp(c.headShakeDeg, target.headShakeDeg, 16, dt);
      c.eyeX = expLerp(c.eyeX, target.eyeX, 14, dt);
      c.eyeY = expLerp(c.eyeY, target.eyeY, 14, dt);
      c.browOffsetY = expLerp(c.browOffsetY, target.browOffsetY, 11, dt);
      c.browTiltDeg = expLerp(c.browTiltDeg, target.browTiltDeg, 10, dt);
      c.jawY = expLerp(c.jawY, target.jawY, 20, dt);
      c.tieDeg = expLerp(c.tieDeg, target.tieDeg, 9, dt);

      c.rWristX = expLerp(c.rWristX, target.rWristX, 11, dt);
      c.rWristY = expLerp(c.rWristY, target.rWristY, 11, dt);
      c.rHandDeg = expLerp(c.rHandDeg, target.rHandDeg, 12, dt);

      c.lWristX = expLerp(c.lWristX, target.lWristX, 10, dt);
      c.lWristY = expLerp(c.lWristY, target.lWristY, 10, dt);
      c.lHandDeg = expLerp(c.lHandDeg, target.lHandDeg, 10, dt);
      c.tabletOpacity = expLerp(c.tabletOpacity, target.tabletOpacity, 10, dt);

      // Pose pop sutil ao trocar de estado
      var popScale = 1;
      if (state.posePopTimer > 0) {
        state.posePopTimer = Math.max(0, state.posePopTimer - dt);
        popScale = 1 + Math.sin((state.posePopTimer / 0.28) * Math.PI) * 0.025;
      }

      // Tronco superior articulado a partir dos quadris (185, 324)
      var breathScaleY = 1 + (prefersReducedMotion() ? 0 : Math.sin(state.time * 2.1) * 0.01);
      state.els.upperBody.setAttribute(
        'transform',
        'translate(' +
          c.bodyShiftX.toFixed(2) +
          ', 0) rotate(' +
          c.bodyTiltDeg.toFixed(2) +
          ' 185 324) scale(' +
          popScale.toFixed(4) +
          ',' +
          (popScale * breathScaleY).toFixed(4) +
          ')'
      );

      // Leve giro 2.5D do torso
      state.els.torso.setAttribute('transform', 'translate(' + c.torsoTurnX.toFixed(2) + ', 0)');

      // Balanço sutil da gravata
      state.els.tie.setAttribute(
        'transform',
        'translate(185, 212) rotate(' + c.tieDeg.toFixed(2) + ')'
      );

      // Cabeça inclinável + aceno/negativa
      var totalHeadRot = c.headTiltDeg + c.headShakeDeg;
      state.els.head.setAttribute(
        'transform',
        'translate(' +
          (185 + c.torsoTurnX * 0.55).toFixed(2) +
          ', ' +
          (174 + c.headNodY).toFixed(2) +
          ') rotate(' +
          totalHeadRot.toFixed(2) +
          ')'
      );

      // Pupilas atentas
      var pupilTransform = 'translate(' + c.eyeX.toFixed(2) + ', ' + c.eyeY.toFixed(2) + ')';
      state.els.pupilLeft.setAttribute('transform', pupilTransform);
      state.els.pupilRight.setAttribute('transform', pupilTransform);

      // Sobrancelhas articuladas
      state.els.browLeft.setAttribute(
        'transform',
        'translate(-20, ' + (-72 + c.browOffsetY).toFixed(2) + ') rotate(' + (-c.browTiltDeg).toFixed(2) + ')'
      );
      state.els.browRight.setAttribute(
        'transform',
        'translate(20, ' + (-72 + c.browOffsetY).toFixed(2) + ') rotate(' + c.browTiltDeg.toFixed(2) + ')'
      );

      // Movimento sutil de mandíbula/boca ao falar
      state.els.mouthGroup.setAttribute(
        'transform',
        'translate(0, ' + (-17 + c.jawY).toFixed(2) + ')'
      );

      // Piscar natural
      updateBlink(dt);

      // IK Braço Esquerdo (ombro -> cotovelo -> pulso + tablet)
      var lShoulderX = 136 + c.torsoTurnX * 0.5;
      var lShoulderY = 220;
      var leftIK = solveTwoBoneIK(lShoulderX, lShoulderY, c.lWristX, c.lWristY, 56, 52, 1);

      state.els.lUpperShadow.setAttribute('x1', lShoulderX.toFixed(1));
      state.els.lUpperShadow.setAttribute('y1', lShoulderY.toFixed(1));
      state.els.lUpperShadow.setAttribute('x2', leftIK.ex.toFixed(1));
      state.els.lUpperShadow.setAttribute('y2', leftIK.ey.toFixed(1));
      state.els.lUpper.setAttribute('x1', lShoulderX.toFixed(1));
      state.els.lUpper.setAttribute('y1', lShoulderY.toFixed(1));
      state.els.lUpper.setAttribute('x2', leftIK.ex.toFixed(1));
      state.els.lUpper.setAttribute('y2', leftIK.ey.toFixed(1));

      state.els.lForeShadow.setAttribute('x1', leftIK.ex.toFixed(1));
      state.els.lForeShadow.setAttribute('y1', leftIK.ey.toFixed(1));
      state.els.lForeShadow.setAttribute('x2', leftIK.wx.toFixed(1));
      state.els.lForeShadow.setAttribute('y2', leftIK.wy.toFixed(1));
      state.els.lFore.setAttribute('x1', leftIK.ex.toFixed(1));
      state.els.lFore.setAttribute('y1', leftIK.ey.toFixed(1));
      state.els.lFore.setAttribute('x2', leftIK.wx.toFixed(1));
      state.els.lFore.setAttribute('y2', leftIK.wy.toFixed(1));

      state.els.lWristGroup.setAttribute(
        'transform',
        'translate(' + leftIK.wx.toFixed(1) + ', ' + leftIK.wy.toFixed(1) + ') rotate(' + c.lHandDeg.toFixed(1) + ')'
      );
      if (state.els.tablet) {
        state.els.tablet.style.opacity = c.tabletOpacity.toFixed(2);
      }

      // IK Braço Direito Articulado (ombro -> cotovelo -> pulso -> mão/dedo indicador)
      var rShoulderX = 234 + c.torsoTurnX * 0.8;
      var rShoulderY = 220;
      var rightIK = solveTwoBoneIK(rShoulderX, rShoulderY, c.rWristX, c.rWristY, 66, 62, 1);

      state.els.rUpperShadow.setAttribute('x1', rShoulderX.toFixed(1));
      state.els.rUpperShadow.setAttribute('y1', rShoulderY.toFixed(1));
      state.els.rUpperShadow.setAttribute('x2', rightIK.ex.toFixed(1));
      state.els.rUpperShadow.setAttribute('y2', rightIK.ey.toFixed(1));
      state.els.rUpper.setAttribute('x1', rShoulderX.toFixed(1));
      state.els.rUpper.setAttribute('y1', rShoulderY.toFixed(1));
      state.els.rUpper.setAttribute('x2', rightIK.ex.toFixed(1));
      state.els.rUpper.setAttribute('y2', rightIK.ey.toFixed(1));

      state.els.rForeShadow.setAttribute('x1', rightIK.ex.toFixed(1));
      state.els.rForeShadow.setAttribute('y1', rightIK.ey.toFixed(1));
      state.els.rForeShadow.setAttribute('x2', rightIK.wx.toFixed(1));
      state.els.rForeShadow.setAttribute('y2', rightIK.wy.toFixed(1));
      state.els.rFore.setAttribute('x1', rightIK.ex.toFixed(1));
      state.els.rFore.setAttribute('y1', rightIK.ey.toFixed(1));
      state.els.rFore.setAttribute('x2', rightIK.wx.toFixed(1));
      state.els.rFore.setAttribute('y2', rightIK.wy.toFixed(1));

      // Punho da camisa alinhado com o antebraço
      if (state.els.rCuff) {
        state.els.rCuff.setAttribute(
          'transform',
          'rotate(' + (rightIK.foreDeg - c.rHandDeg).toFixed(1) + ')'
        );
      }

      state.els.rWristGroup.setAttribute(
        'transform',
        'translate(' + rightIK.wx.toFixed(1) + ', ' + rightIK.wy.toFixed(1) + ') rotate(' + c.rHandDeg.toFixed(1) + ')'
      );
    }

    function tick(now) {
      if (!state.mounted) return;
      if (!state.lastTime) state.lastTime = now;
      var dt = clamp((now - state.lastTime) / 1000, 0.001, 0.08);
      state.lastTime = now;
      state.time += dt;

      applyTransforms(dt);

      if (typeof global.requestAnimationFrame === 'function') {
        state.rafId = global.requestAnimationFrame(tick);
      }
    }

    var api = {
      mount: function (containerEl) {
        var target =
          typeof containerEl === 'string' && typeof document !== 'undefined'
            ? document.querySelector(containerEl)
            : containerEl;

        if (!target) return api;

        if (state.mounted) {
          api.destroy();
        }

        injectStyles();
        target.innerHTML = buildPuppetMarkup();

        state.container = target;
        state.els = queryElements(target);
        state.mounted = true;
        state.lastTime = 0;
        state.nextBlinkAt = state.time + 2.5 + Math.random() * 1.8;
        state.blinkProgress = -1;

        updateAuraForPose();
        setActiveHandPose(getHandNameForPose());
        applyTransforms(0.016);

        if (typeof global.requestAnimationFrame === 'function') {
          state.rafId = global.requestAnimationFrame(tick);
        }

        return api;
      },

      setPose: function (pose) {
        var normalized = VALID_POSES[pose] ? pose : 'apresentando';
        var changed = state.pose !== normalized;
        state.pose = normalized;

        if (changed) {
          state.posePopTimer = prefersReducedMotion() ? 0 : 0.28;
          state.noShakeTimer = normalized === 'naopode' && !prefersReducedMotion() ? 0.85 : 0;
        }

        if (state.mounted) {
          updateAuraForPose();
          setActiveHandPose(getHandNameForPose());
        }

        return api;
      },

      pointAt: function (index) {
        if (index === null || index === undefined || index === '') {
          state.pointIndex = null;
        } else {
          var num = Number(index);
          state.pointIndex = num === 0 || num === 1 || num === 2 ? num : 1;
        }
        return api;
      },

      startTalking: function (audioElementOrNull) {
        state.isTalking = true;
        state.audioEl = audioElementOrNull || null;
        state.syllableTimer = 0;
        state.speechEnergy = Math.max(state.speechEnergy, 0.38);

        if (audioElementOrNull) {
          setupAudioAnalyser(audioElementOrNull);
        } else {
          cleanupAudioNodes();
        }

        return api;
      },

      pulseSpeech: function (durationMs) {
        var ms = typeof durationMs === 'number' && durationMs > 0 ? clamp(durationMs, 60, 600) : 160;
        state.speechPulseDuration = ms / 1000;
        state.speechPulseTimer = state.speechPulseDuration;
        state.syllableStep = (state.syllableStep + 1) % 16;
        state.speechEnergy = Math.max(state.speechEnergy, 0.72);
        return api;
      },

      stopTalking: function () {
        state.isTalking = false;
        state.audioEl = null;
        state.speechPulseTimer = 0;
        cleanupAudioNodes();
        if (state.mounted) {
          var restViseme = state.pose === 'naopode' ? 'closed' : 'smile';
          setActiveViseme(restViseme);
        }
        return api;
      },

      destroy: function () {
        if (state.rafId !== null && typeof global.cancelAnimationFrame === 'function') {
          global.cancelAnimationFrame(state.rafId);
        }
        state.rafId = null;
        state.mounted = false;
        state.isTalking = false;
        state.audioEl = null;
        state.speechPulseTimer = 0;
        closeAudioContextOnDestroy();

        if (state.container) {
          state.container.innerHTML = '';
        }
        state.container = null;
        state.els = {};
        return api;
      }
    };

    return api;
  }

  var instance = createEngine();
  if (typeof global !== 'undefined') {
    global.PrefeitinhoPuppet = instance;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = instance;
  }
})(typeof window !== 'undefined' ? window : globalThis);
