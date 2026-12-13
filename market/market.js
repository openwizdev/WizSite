(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORE_WIZ = 'openwiz.market.wizes.v1';
  const STORE_CREW = 'openwiz.market.crew.v1';
  const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const SKINS = [
    { id: 'ember', name: 'Ember Coral', base: '#f0634d', hi: '#ff967d', shade: '#b73c2d' },
    { id: 'mint', name: 'Seafoam Mint', base: '#6bcbb2', hi: '#a3ecd8', shade: '#3c8f7a' },
    { id: 'cream', name: 'Cream Puff', base: '#ebd4b5', hi: '#fff1db', shade: '#ba9b75' },
    { id: 'orchid', name: 'Orchid Lilac', base: '#c78fe0', hi: '#e7c5f8', shade: '#8754a3' },
    { id: 'gold', name: 'Sunlit Gold', base: '#ebb654', hi: '#ffe08f', shade: '#b27d26' },
    { id: 'sky', name: 'Sky Azure', base: '#64b5e6', hi: '#a5dbff', shade: '#387ba8' },
    { id: 'copper', name: 'Copper Fox', base: '#df8552', hi: '#ffba8d', shade: '#9e4f28' },
    { id: 'sage', name: 'Moss Sage', base: '#8fbf76', hi: '#bee8a6', shade: '#598446' },
    { id: 'berry', name: 'Berry Rose', base: '#e26f96', hi: '#ffa8c4', shade: '#a23d62' },
    { id: 'slate', name: 'Starlight', base: '#96a5d4', hi: '#c8d4f8', shade: '#5f6ea0' },
  ];

  const PALETTES = [
    { id: 'crimson', name: 'Archmage Red', main: '#9b3329', light: '#d65341', trim: '#f2c16b', accent: '#ffe19e' },
    { id: 'builder', name: 'Workshop Ochre', main: '#c99b58', light: '#f1b24a', trim: '#754822', accent: '#ffe5a8' },
    { id: 'astro', name: 'Orbital Cream', main: '#d8c5a0', light: '#73cbb3', trim: '#4b9b86', accent: '#fff4dd' },
    { id: 'chef', name: 'Baker Ivory', main: '#e8d7bf', light: '#f6ead7', trim: '#c7883c', accent: '#fff8ec' },
    { id: 'sea', name: 'Deep Sea', main: '#24585c', light: '#48a19d', trim: '#83d7bd', accent: '#d2fff0' },
    { id: 'nebula', name: 'Mystic Plum', main: '#533569', light: '#8a5ab0', trim: '#d9afe8', accent: '#f6dcff' },
    { id: 'midnight', name: 'Night Watch', main: '#2d3756', light: '#4f6294', trim: '#e6b868', accent: '#ffebb8' },
    { id: 'forest', name: 'Pine Ranger', main: '#335941', light: '#568d67', trim: '#e2be78', accent: '#b7f0c7' },
    { id: 'copper', name: 'Forge Brass', main: '#69412b', light: '#b86b3d', trim: '#ff9c82', accent: '#ffd4b8' },
    { id: 'obsidian', name: 'Obsidian Gold', main: '#2a2623', light: '#49413b', trim: '#f2c27b', accent: '#ff8f80' },
  ];

  const HATS = [
    { id: 'curl', name: 'Classic Curl' },
    { id: 'hardhat', name: 'Builder Hat' },
    { id: 'astro', name: 'Astro Wiz' },
    { id: 'chef', name: 'Chef Toque' },
    { id: 'captain', name: 'Captain' },
    { id: 'crown', name: 'Archmage' },
    { id: 'samurai', name: 'Kabuto' },
    { id: 'alchemist', name: 'Alchemist' },
  ];

  const OUTFITS = [
    { id: 'robe', name: 'Mage Robe' },
    { id: 'overalls', name: 'Overalls' },
    { id: 'spacesuit', name: 'Space Suit' },
    { id: 'coat', name: 'Double Coat' },
    { id: 'captain', name: 'Captain Coat' },
    { id: 'cyber', name: 'Tech Vest' },
    { id: 'tunic', name: 'Scholar' },
    { id: 'tabard', name: 'Knight' },
  ];

  const EYES = [
    { id: 'classic', name: 'Curious' },
    { id: 'specs', name: 'Spectacles' },
    { id: 'stars', name: 'Starry' },
    { id: 'visor', name: 'Cyber Visor' },
    { id: 'monocle', name: 'Monocle' },
    { id: 'shades', name: 'Cool Shades' },
  ];

  const BEARDS = [
    { id: 'zig', name: 'Zig-Zag' },
    { id: 'grand', name: 'Grand Mage' },
    { id: 'stepped', name: 'Pixel Trim' },
    { id: 'fork', name: 'Twin Fork' },
    { id: 'none', name: 'Clean' },
  ];

  const PROPS = [
    { id: 'wand', name: 'Star Wand' },
    { id: 'wrench', name: 'Wrench' },
    { id: 'lantern', name: 'Lantern' },
    { id: 'orb', name: 'Crystal Orb' },
    { id: 'scroll', name: 'Runic Scroll' },
    { id: 'bolt', name: 'Spark Bolt' },
    { id: 'key', name: 'Golden Key' },
    { id: 'flask', name: 'Potion' },
    { id: 'mug', name: 'Coffee Mug' },
    { id: 'none', name: 'Wave Hi' },
  ];

  const BACKDROPS = [
    { id: 'forge', name: 'Ember Forge', c1: '#3a221d', c2: '#1b1613', glow: '#ff8f80', star: '#ffd0b5' },
    { id: 'sea', name: 'Midnight Sea', c1: '#193536', c2: '#12191a', glow: '#83d7bd', star: '#c4f5e4' },
    { id: 'nebula', name: 'Arcane Nebula', c1: '#322242', c2: '#18141f', glow: '#d9afe8', star: '#f2d9ff' },
    { id: 'workshop', name: 'Sunlit Bench', c1: '#3c2e1c', c2: '#1b1712', glow: '#f2c27b', star: '#ffe6b8' },
    { id: 'cove', name: 'Emerald Cove', c1: '#1d3629', c2: '#131b16', glow: '#7bd89c', star: '#c8f7d9' },
    { id: 'castle', name: 'Twilight Keep', c1: '#212942', c2: '#131622', glow: '#8cb4ff', star: '#d6e4ff' },
    { id: 'vault', name: 'Copper Vault', c1: '#3d281f', c2: '#1c1512', glow: '#e89b6b', star: '#ffd9bf' },
    { id: 'void', name: 'Starry Night', c1: '#26232c', c2: '#141217', glow: '#cfc6b8', star: '#f3eee8' },
  ];

  const KIND_DEFAULTS = {
    driver: { backdrop: ['sea', 'castle', 'cove'], prop: ['lantern', 'key', 'bolt', 'orb'] },
    harness: { backdrop: ['forge', 'workshop', 'vault'], prop: ['wrench', 'bolt', 'mug', 'wand'] },
    skill: { backdrop: ['nebula', 'void', 'forge'], prop: ['wand', 'scroll', 'orb', 'flask'] },
    other: { backdrop: ['workshop', 'nebula', 'sea'], prop: ['key', 'flask', 'wand', 'mug'] },
  };

  function hashStr(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
  const byId = (arr, id) => arr.find(x => x.id === id) || arr[0];

  function generateWiz(seedText, kind = 'other', salt = 0) {
    const rng = mulberry32(hashStr(`${seedText}::${salt}`));
    const pref = KIND_DEFAULTS[kind] || KIND_DEFAULTS.other;
    const usePref = salt === 0;
    return {
      skin: pick(SKINS, rng).id,
      palette: pick(PALETTES, rng).id,
      hat: pick(HATS, rng).id,
      outfit: pick(OUTFITS, rng).id,
      eyes: rng() < 0.42 ? 'classic' : pick(EYES, rng).id,
      beard: pick(BEARDS, rng).id,
      prop: usePref ? pick(pref.prop, rng) : pick(PROPS, rng).id,
      backdrop: usePref ? pick(pref.backdrop, rng) : pick(BACKDROPS, rng).id,
      seed: Math.floor(rng() * 1e9),
      name: '',
    };
  }

  function svgEl(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    for (const child of children) {
      if (child) node.append(child);
    }
    return node;
  }

  let uidCounter = 0;

  function renderWizSvg(config, { verified = false, size = 'card' } = {}) {
    const uid = `w${++uidCounter}`;
    const skin = byId(SKINS, config.skin);
    const pal = byId(PALETTES, config.palette);
    const bg = byId(BACKDROPS, config.backdrop);
    const ink = '#241712';
    const rng = mulberry32((config.seed || 42) ^ 0x9e3779b9);

    const defs = svgEl('defs', {}, [
      svgEl('radialGradient', { id: `${uid}-bg`, cx: '50%', cy: '38%', r: '72%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': bg.c1 }),
        svgEl('stop', { offset: '100%', 'stop-color': bg.c2 }),
      ]),
      svgEl('radialGradient', { id: `${uid}-glow`, cx: '50%', cy: '52%', r: '46%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': verified ? '#83d7bd' : bg.glow, 'stop-opacity': verified ? '0.34' : '0.24' }),
        svgEl('stop', { offset: '100%', 'stop-color': bg.glow, 'stop-opacity': '0' }),
      ]),
      svgEl('linearGradient', { id: `${uid}-skin`, x1: '20%', y1: '10%', x2: '85%', y2: '95%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': skin.hi }),
        svgEl('stop', { offset: '55%', 'stop-color': skin.base }),
        svgEl('stop', { offset: '100%', 'stop-color': skin.shade }),
      ]),
      svgEl('linearGradient', { id: `${uid}-hat`, x1: '15%', y1: '5%', x2: '85%', y2: '95%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': pal.light }),
        svgEl('stop', { offset: '62%', 'stop-color': pal.main }),
        svgEl('stop', { offset: '100%', 'stop-color': ink, 'stop-opacity': '0.92' }),
      ]),
      svgEl('linearGradient', { id: `${uid}-robe`, x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': pal.light }),
        svgEl('stop', { offset: '55%', 'stop-color': pal.main }),
        svgEl('stop', { offset: '100%', 'stop-color': '#1e1612' }),
      ]),
    ]);

    const bgGroup = svgEl('g', { class: 'wf-bg' }, [
      svgEl('rect', { x: 0, y: 0, width: 240, height: 170, fill: `url(#${uid}-bg)` }),
      svgEl('ellipse', { cx: 120, cy: 96, rx: 94, ry: 68, fill: `url(#${uid}-glow)` }),
      svgEl('ellipse', { cx: 120, cy: 152, rx: 46, ry: 8, fill: '#0b0907', opacity: '0.45' }),
    ]);

    for (let i = 0; i < 11; i++) {
      const sx = Math.round(14 + rng() * 212);
      const sy = Math.round(12 + rng() * 124);
      if (sx > 76 && sx < 164 && sy > 28 && sy < 146) continue;
      const r = (0.9 + rng() * 1.9).toFixed(1);
      const op = (0.28 + rng() * 0.55).toFixed(2);
      if (i % 3 === 0) {
        const s = Number(r) * 2.1;
        bgGroup.append(svgEl('path', {
          d: `M${sx} ${sy - s} L${sx + s * 0.3} ${sy - s * 0.3} L${sx + s} ${sy} L${sx + s * 0.3} ${sy + s * 0.3} L${sx} ${sy + s} L${sx - s * 0.3} ${sy + s * 0.3} L${sx - s} ${sy} L${sx - s * 0.3} ${sy - s * 0.3} Z`,
          fill: verified ? '#b7f5e1' : bg.star,
          opacity: op,
        }));
      } else {
        bgGroup.append(svgEl('circle', { cx: sx, cy: sy, r, fill: bg.star, opacity: op }));
      }
    }

    const character = svgEl('g', { class: 'wf-char' });

    // Feet
    character.append(
      svgEl('ellipse', { cx: 103, cy: 148, rx: 14, ry: 7.5, fill: skin.shade, stroke: ink, 'stroke-width': 3 }),
      svgEl('ellipse', { cx: 137, cy: 148, rx: 14, ry: 7.5, fill: skin.shade, stroke: ink, 'stroke-width': 3 }),
      svgEl('ellipse', { cx: 101, cy: 146, rx: 8, ry: 3.2, fill: skin.hi, opacity: '0.55' }),
      svgEl('ellipse', { cx: 135, cy: 146, rx: 8, ry: 3.2, fill: skin.hi, opacity: '0.55' }),
    );

    // Waving left arm & right arm
    character.append(
      svgEl('path', {
        d: 'M86 116 C70 112 62 98 67 86 C71 78 82 81 82 91 C82 98 86 102 92 104 Z',
        fill: `url(#${uid}-skin)`, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round',
      }),
      svgEl('path', {
        d: 'M152 108 C166 110 173 122 167 132 C162 138 152 134 150 125 Z',
        fill: `url(#${uid}-skin)`, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round',
      }),
    );

    // Round body / head
    character.append(
      svgEl('rect', { x: 84, y: 66, width: 72, height: 76, rx: 34, fill: `url(#${uid}-skin)`, stroke: ink, 'stroke-width': 3.2 }),
      svgEl('ellipse', { cx: 104, cy: 82, rx: 12, ry: 7, fill: '#ffffff', opacity: '0.18', transform: 'rotate(-20 104 82)' }),
    );

    // Outfit layer
    const outfitGroup = svgEl('g', { class: 'wf-outfit' });
    if (config.outfit === 'overalls') {
      outfitGroup.append(
        svgEl('path', { d: 'M90 114 H150 L155 144 H85 Z', fill: pal.main, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
        svgEl('path', { d: 'M94 106 L102 122 M146 106 L138 122', stroke: pal.trim, 'stroke-width': 5.5, 'stroke-linecap': 'round' }),
        svgEl('rect', { x: 108, y: 123, width: 24, height: 15, rx: 3, fill: pal.light, stroke: ink, 'stroke-width': 2.2 }),
        svgEl('circle', { cx: 101, cy: 120, r: 3.5, fill: pal.accent, stroke: ink, 'stroke-width': 1.8 }),
        svgEl('circle', { cx: 139, cy: 120, r: 3.5, fill: pal.accent, stroke: ink, 'stroke-width': 1.8 }),
      );
    } else if (config.outfit === 'spacesuit') {
      outfitGroup.append(
        svgEl('path', { d: 'M86 112 Q120 120 154 112 L156 144 Q120 148 84 144 Z', fill: pal.main, stroke: ink, 'stroke-width': 3 }),
        svgEl('rect', { x: 104, y: 118, width: 32, height: 16, rx: 4, fill: pal.accent, stroke: ink, 'stroke-width': 2.2 }),
        svgEl('circle', { cx: 112, cy: 126, r: 3, fill: '#ff8f80' }),
        svgEl('circle', { cx: 121, cy: 126, r: 3, fill: '#83d7bd' }),
        svgEl('rect', { x: 127, y: 123, width: 5, height: 6, rx: 1, fill: pal.trim }),
        svgEl('rect', { x: 86, y: 135, width: 68, height: 6, rx: 2, fill: pal.trim, stroke: ink, 'stroke-width': 2 }),
      );
    } else if (config.outfit === 'coat' || config.outfit === 'captain') {
      outfitGroup.append(
        svgEl('path', { d: 'M86 110 Q120 120 154 110 L159 145 Q120 149 81 145 Z', fill: `url(#${uid}-robe)`, stroke: ink, 'stroke-width': 3 }),
        svgEl('path', { d: 'M116 116 L116 146', stroke: pal.trim, 'stroke-width': 2.5 }),
        svgEl('circle', { cx: 108, cy: 125, r: 3, fill: pal.trim, stroke: ink, 'stroke-width': 1.5 }),
        svgEl('circle', { cx: 128, cy: 125, r: 3, fill: pal.trim, stroke: ink, 'stroke-width': 1.5 }),
        svgEl('circle', { cx: 108, cy: 136, r: 3, fill: pal.trim, stroke: ink, 'stroke-width': 1.5 }),
        svgEl('circle', { cx: 128, cy: 136, r: 3, fill: pal.trim, stroke: ink, 'stroke-width': 1.5 }),
      );
      if (config.outfit === 'captain') {
        outfitGroup.append(
          svgEl('rect', { x: 80, y: 107, width: 15, height: 7, rx: 3, fill: pal.trim, stroke: ink, 'stroke-width': 2 }),
          svgEl('rect', { x: 145, y: 107, width: 15, height: 7, rx: 3, fill: pal.trim, stroke: ink, 'stroke-width': 2 }),
        );
      }
    } else if (config.outfit === 'cyber') {
      outfitGroup.append(
        svgEl('path', { d: 'M85 110 Q120 118 155 110 L157 144 H83 Z', fill: '#2a282c', stroke: ink, 'stroke-width': 3 }),
        svgEl('path', { d: 'M98 114 L106 143 M142 114 L134 143', stroke: pal.trim, 'stroke-width': 3.5 }),
        svgEl('path', { d: 'M112 126 H128 M116 133 H124', stroke: pal.accent, 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
      );
    } else if (config.outfit === 'tabard') {
      outfitGroup.append(
        svgEl('path', { d: 'M85 111 Q120 119 155 111 L157 145 H83 Z', fill: pal.main, stroke: ink, 'stroke-width': 3 }),
        svgEl('path', { d: 'M105 114 H135 V145 H105 Z', fill: pal.light, stroke: ink, 'stroke-width': 2.2 }),
        svgEl('path', { d: 'M120 120 L125 129 L120 138 L115 129 Z', fill: pal.trim, stroke: ink, 'stroke-width': 1.8 }),
      );
    } else {
      // Classic embroidered Mage Robe / Scholar Tunic
      outfitGroup.append(
        svgEl('path', { d: 'M84 109 Q120 121 156 109 L162 145 Q120 150 78 145 Z', fill: `url(#${uid}-robe)`, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
        svgEl('path', { d: 'M84 111 Q120 125 156 111', fill: 'none', stroke: pal.trim, 'stroke-width': 4, 'stroke-linecap': 'round' }),
        svgEl('path', { d: 'M111 119 L108 145 M129 119 L132 145', stroke: pal.trim, 'stroke-width': 3 }),
        svgEl('circle', { cx: 120, cy: 118, r: 5.5, fill: pal.trim, stroke: ink, 'stroke-width': 2 }),
      );
    }
    character.append(outfitGroup);

    // Beard under mouth
    if (config.beard === 'zig') {
      character.append(svgEl('path', {
        d: 'M102 108 L108 119 L114 113 L120 123 L126 113 L132 119 L138 108 Z',
        fill: '#f5e8d3', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round',
      }));
    } else if (config.beard === 'grand') {
      character.append(svgEl('path', {
        d: 'M100 107 C99 124 108 134 120 138 C132 134 141 124 140 107 Z',
        fill: '#f5e8d3', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round',
      }));
    } else if (config.beard === 'stepped') {
      character.append(svgEl('path', {
        d: 'M103 108 H137 V114 H131 V119 H125 V123 H115 V119 H109 V114 H103 Z',
        fill: '#f5e8d3', stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round',
      }));
    } else if (config.beard === 'fork') {
      character.append(svgEl('path', {
        d: 'M103 108 L109 126 L120 116 L131 126 L137 108 Z',
        fill: '#f5e8d3', stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round',
      }));
    }

    // Iconic toothy OpenWiz smile
    character.append(
      svgEl('rect', { x: 101, y: 97, width: 38, height: 13, rx: 6.5, fill: '#f9eedc', stroke: ink, 'stroke-width': 2.6 }),
      svgEl('path', { d: 'M111 98 V109 M120 98 V109 M129 98 V109', stroke: ink, 'stroke-width': 2.1 }),
    );

    // Iconic touching OpenWiz eyes + pupils (track pointer!)
    const eyesGroup = svgEl('g', { class: 'wf-eyes' }, [
      svgEl('circle', { cx: 111, cy: 85, r: 10.5, fill: '#fcf3e3', stroke: ink, 'stroke-width': 2.8 }),
      svgEl('circle', { cx: 129, cy: 85, r: 10.5, fill: '#fcf3e3', stroke: ink, 'stroke-width': 2.8 }),
    ]);
    const pupils = svgEl('g', { class: 'wf-pupils' });
    if (config.eyes === 'stars') {
      const starPath = (cx, cy) => `M${cx} ${cy - 4.5} L${cx + 1.4} ${cy - 1.4} L${cx + 4.5} ${cy} L${cx + 1.4} ${cy + 1.4} L${cx} ${cy + 4.5} L${cx - 1.4} ${cy + 1.4} L${cx - 4.5} ${cy} L${cx - 1.4} ${cy - 1.4} Z`;
      pupils.append(
        svgEl('path', { d: starPath(112, 84), fill: '#e08b22', stroke: ink, 'stroke-width': 1 }),
        svgEl('path', { d: starPath(130, 84), fill: '#e08b22', stroke: ink, 'stroke-width': 1 }),
      );
    } else {
      pupils.append(
        svgEl('circle', { cx: 112.5, cy: 84, r: 3.4, fill: ink }),
        svgEl('circle', { cx: 130.5, cy: 84, r: 3.4, fill: ink }),
        svgEl('circle', { cx: 111.3, cy: 82.6, r: 1.2, fill: '#ffffff' }),
        svgEl('circle', { cx: 129.3, cy: 82.6, r: 1.2, fill: '#ffffff' }),
      );
    }
    eyesGroup.append(pupils);

    // Eyewear overlay
    if (config.eyes === 'specs') {
      eyesGroup.append(
        svgEl('circle', { cx: 111, cy: 85, r: 12.2, fill: 'none', stroke: '#f2c27b', 'stroke-width': 2.4 }),
        svgEl('circle', { cx: 129, cy: 85, r: 12.2, fill: 'none', stroke: '#f2c27b', 'stroke-width': 2.4 }),
        svgEl('path', { d: 'M122.5 85 H117.5', stroke: '#f2c27b', 'stroke-width': 2.2 }),
      );
    } else if (config.eyes === 'monocle') {
      eyesGroup.append(
        svgEl('circle', { cx: 129, cy: 85, r: 12.2, fill: 'rgba(131,215,189,0.16)', stroke: '#f2c27b', 'stroke-width': 2.4 }),
        svgEl('path', { d: 'M141 88 Q146 102 142 114', fill: 'none', stroke: '#f2c27b', 'stroke-width': 1.6, 'stroke-dasharray': '2 2' }),
      );
    } else if (config.eyes === 'visor') {
      eyesGroup.append(
        svgEl('rect', { x: 96, y: 76, width: 48, height: 18, rx: 9, fill: 'rgba(131,215,189,0.34)', stroke: '#83d7bd', 'stroke-width': 2.4 }),
        svgEl('path', { d: 'M102 82 L114 82', stroke: '#ffffff', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: '0.75' }),
      );
    } else if (config.eyes === 'shades') {
      eyesGroup.append(
        svgEl('rect', { x: 97, y: 77, width: 21, height: 15, rx: 5, fill: '#1b1816', stroke: '#f2c27b', 'stroke-width': 2 }),
        svgEl('rect', { x: 122, y: 77, width: 21, height: 15, rx: 5, fill: '#1b1816', stroke: '#f2c27b', 'stroke-width': 2 }),
        svgEl('path', { d: 'M118 83 H122 M101 81 L107 81 M126 81 L132 81', stroke: '#f2c27b', 'stroke-width': 2, 'stroke-linecap': 'round' }),
      );
    }
    character.append(eyesGroup);

    // Astronaut glass bubble if astro hat
    if (config.hat === 'astro') {
      character.append(
        svgEl('circle', { cx: 120, cy: 90, r: 34, fill: 'rgba(180,245,230,0.12)', stroke: pal.accent, 'stroke-width': 3.2 }),
        svgEl('path', { d: 'M98 73 A24 24 0 0 1 118 62', fill: 'none', stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: '0.65' }),
      );
    }

    // Hats!
    const hatGroup = svgEl('g', { class: 'wf-hat' });
    if (config.hat === 'hardhat') {
      hatGroup.append(
        svgEl('path', { d: 'M82 69 C84 42 102 32 120 32 C138 32 156 42 158 69 Z', fill: '#f2ab3c', stroke: ink, 'stroke-width': 3.2 }),
        svgEl('path', { d: 'M112 33 C112 46 112 58 112 68 M128 33 C128 46 128 58 128 68', stroke: '#b87219', 'stroke-width': 2.8 }),
        svgEl('rect', { x: 74, y: 64, width: 92, height: 11, rx: 5.5, fill: '#ffbe55', stroke: ink, 'stroke-width': 3 }),
      );
    } else if (config.hat === 'chef') {
      hatGroup.append(
        svgEl('path', { d: 'M90 66 C80 54 88 36 104 38 C108 24 128 18 144 27 C158 34 156 54 146 58 C142 59 138 55 142 50 C145 45 140 38 134 40 L146 66 Z', fill: '#f6ead7', stroke: ink, 'stroke-width': 3.2, 'stroke-linejoin': 'round' }),
        svgEl('rect', { x: 86, y: 60, width: 68, height: 12, rx: 5, fill: '#e8d7bf', stroke: ink, 'stroke-width': 3 }),
      );
    } else if (config.hat === 'captain') {
      hatGroup.append(
        svgEl('path', { d: 'M72 68 C82 40 102 32 120 34 C138 32 158 40 168 68 Q120 56 72 68 Z', fill: `url(#${uid}-hat)`, stroke: ink, 'stroke-width': 3.2, 'stroke-linejoin': 'round' }),
        svgEl('path', { d: 'M76 66 Q120 56 164 66', fill: 'none', stroke: pal.trim, 'stroke-width': 3.5 }),
        svgEl('path', { d: 'M120 43 L123 50 L130 51 L124.5 55.5 L126 62.5 L120 59 L114 62.5 L115.5 55.5 L110 51 L117 50 Z', fill: pal.trim, stroke: ink, 'stroke-width': 1.6 }),
      );
    } else if (config.hat === 'crown') {
      hatGroup.append(
        svgEl('path', { d: 'M86 68 L108 24 C118 10 144 10 152 28 C156 38 148 48 140 44 C136 42 138 34 132 31 L148 68 Z', fill: `url(#${uid}-hat)`, stroke: ink, 'stroke-width': 3.2, 'stroke-linejoin': 'round' }),
        svgEl('path', { d: 'M84 68 L90 48 L104 60 L120 44 L136 60 L150 48 L156 68 Z', fill: '#f2c27b', stroke: ink, 'stroke-width': 2.8, 'stroke-linejoin': 'round' }),
        svgEl('circle', { cx: 120, cy: 58, r: 3.5, fill: '#ff8f80', stroke: ink, 'stroke-width': 1.4 }),
      );
    } else if (config.hat === 'samurai') {
      hatGroup.append(
        svgEl('path', { d: 'M82 68 C84 42 100 32 120 32 C140 32 156 42 158 68 Z', fill: `url(#${uid}-hat)`, stroke: ink, 'stroke-width': 3.2 }),
        svgEl('path', { d: 'M74 68 Q120 60 166 68 L160 75 Q120 68 80 75 Z', fill: pal.main, stroke: ink, 'stroke-width': 2.8 }),
        svgEl('path', { d: 'M120 50 L96 24 L114 44 L120 36 L126 44 L144 24 Z', fill: '#f2c27b', stroke: ink, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }),
      );
    } else if (config.hat === 'alchemist') {
      hatGroup.append(
        svgEl('path', { d: 'M86 66 L106 26 C116 14 140 16 146 32 C149 42 140 49 134 45 L148 66 Z', fill: `url(#${uid}-hat)`, stroke: ink, 'stroke-width': 3.2 }),
        svgEl('ellipse', { cx: 120, cy: 67, rx: 46, ry: 9.5, fill: pal.main, stroke: ink, 'stroke-width': 3 }),
        svgEl('rect', { x: 96, y: 54, width: 48, height: 8, rx: 3, fill: pal.trim, stroke: ink, 'stroke-width': 2 }),
        svgEl('circle', { cx: 109, cy: 58, r: 6.5, fill: '#83d7bd', stroke: ink, 'stroke-width': 2.2 }),
        svgEl('circle', { cx: 131, cy: 58, r: 6.5, fill: '#83d7bd', stroke: ink, 'stroke-width': 2.2 }),
      );
    } else {
      // Classic iconic curled Wiz hat (also sits atop Astro bubble!)
      const dy = config.hat === 'astro' ? -6 : 0;
      hatGroup.append(
        svgEl('path', {
          d: `M88 ${67 + dy} L109 ${24 + dy} C118 ${8 + dy} 145 ${8 + dy} 153 ${26 + dy} C159 ${39 + dy} 149 ${50 + dy} 140 ${45 + dy} C134 ${42 + dy} 138 ${32 + dy} 131 ${29 + dy} C125 ${27 + dy} 121 ${32 + dy} 124 ${39 + dy} L148 ${67 + dy} Z`,
          fill: `url(#${uid}-hat)`, stroke: ink, 'stroke-width': 3.2, 'stroke-linejoin': 'round',
        }),
        svgEl('path', {
          d: `M72 ${69 + dy} Q92 ${58 + dy} 120 ${61 + dy} Q148 ${58 + dy} 168 ${69 + dy} Q148 ${79 + dy} 120 ${74 + dy} Q92 ${79 + dy} 72 ${69 + dy} Z`,
          fill: pal.light, stroke: ink, 'stroke-width': 3.2, 'stroke-linejoin': 'round',
        }),
        svgEl('path', {
          d: `M120 ${41 + dy} L122.4 ${47.4 + dy} L129 ${48 + dy} L124 ${52.2 + dy} L125.6 ${58.8 + dy} L120 ${55.4 + dy} L114.4 ${58.8 + dy} L116 ${52.2 + dy} L111 ${48 + dy} L117.6 ${47.4 + dy} Z`,
          fill: pal.trim, stroke: ink, 'stroke-width': 1.6, 'stroke-linejoin': 'round',
        }),
      );
    }
    character.append(hatGroup);

    // Held prop in left waving hand (x ~ 66, y ~ 86)
    const propGroup = svgEl('g', { class: 'wf-prop' });
    if (config.prop === 'wand') {
      propGroup.append(
        svgEl('path', { d: 'M68 92 L44 56', stroke: '#b89674', 'stroke-width': 4.5, 'stroke-linecap': 'round' }),
        svgEl('path', { d: 'M42 42 L45 50 L53 51 L47 56 L49 64 L42 60 L35 64 L37 56 L31 51 L39 50 Z', fill: '#ffd86b', stroke: ink, 'stroke-width': 2 }),
      );
    } else if (config.prop === 'wrench') {
      propGroup.append(
        svgEl('path', { d: 'M68 92 L47 61', stroke: ink, 'stroke-width': 9, 'stroke-linecap': 'round' }),
        svgEl('path', { d: 'M68 92 L47 61', stroke: '#d6cdc2', 'stroke-width': 4.8, 'stroke-linecap': 'round' }),
        svgEl('path', { d: 'M36 56 A11 11 0 1 1 55 47 L49 54 L43 49 L38 55 Z', fill: '#d6cdc2', stroke: ink, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }),
      );
    } else if (config.prop === 'lantern') {
      propGroup.append(
        svgEl('path', { d: 'M66 86 L48 76 V84', fill: 'none', stroke: '#cfc6b8', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
        svgEl('rect', { x: 39, y: 84, width: 18, height: 22, rx: 4, fill: '#ffcf70', stroke: ink, 'stroke-width': 2.4 }),
        svgEl('circle', { cx: 48, cy: 95, r: 12, fill: '#ffcf70', opacity: '0.26' }),
        svgEl('path', { d: 'M37 84 H59 M37 106 H59', stroke: ink, 'stroke-width': 3, 'stroke-linecap': 'round' }),
      );
    } else if (config.prop === 'orb') {
      propGroup.append(
        svgEl('circle', { cx: 52, cy: 76, r: 14, fill: '#83d7bd', opacity: '0.25' }),
        svgEl('circle', { cx: 52, cy: 76, r: 10.5, fill: '#d9afe8', stroke: ink, 'stroke-width': 2.4 }),
        svgEl('circle', { cx: 48.5, cy: 72.5, r: 3, fill: '#ffffff', opacity: '0.8' }),
      );
    } else if (config.prop === 'scroll') {
      propGroup.append(
        svgEl('rect', { x: 40, y: 66, width: 22, height: 28, rx: 3, fill: '#f3e5ce', stroke: ink, 'stroke-width': 2.4, transform: 'rotate(-14 51 80)' }),
        svgEl('path', { d: 'M44 74 H56 M45 80 H57 M46 86 H53', stroke: '#8f6b47', 'stroke-width': 2, 'stroke-linecap': 'round', transform: 'rotate(-14 51 80)' }),
      );
    } else if (config.prop === 'bolt') {
      propGroup.append(
        svgEl('path', { d: 'M56 50 L40 74 H50 L44 96 L64 68 H53 Z', fill: '#ffe169', stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
      );
    } else if (config.prop === 'key') {
      propGroup.append(
        svgEl('circle', { cx: 46, cy: 62, r: 8, fill: 'none', stroke: '#f2c27b', 'stroke-width': 4 }),
        svgEl('path', { d: 'M51 69 L66 90 M58 79 L64 75 M62 85 L68 81', stroke: '#f2c27b', 'stroke-width': 4, 'stroke-linecap': 'round' }),
      );
    } else if (config.prop === 'flask') {
      propGroup.append(
        svgEl('path', { d: 'M48 64 V72 L38 89 C36 93 39 96 43 96 H59 C63 96 66 93 64 89 L54 72 V64 Z', fill: '#83d7bd', stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
        svgEl('rect', { x: 45, y: 60, width: 12, height: 5, rx: 2, fill: '#cfc6b8', stroke: ink, 'stroke-width': 2 }),
        svgEl('circle', { cx: 49, cy: 86, r: 2.5, fill: '#ffffff', opacity: '0.75' }),
      );
    } else if (config.prop === 'mug') {
      propGroup.append(
        svgEl('rect', { x: 42, y: 74, width: 20, height: 21, rx: 4, fill: '#cfc6b8', stroke: ink, 'stroke-width': 2.4 }),
        svgEl('path', { d: 'M42 79 C35 79 35 89 42 89', fill: 'none', stroke: ink, 'stroke-width': 2.6 }),
        svgEl('path', { d: 'M48 68 Q46 63 49 59 M55 68 Q53 63 56 59', fill: 'none', stroke: '#f3eee8', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: '0.65' }),
      );
    }
    character.append(propGroup);

    return svgEl('svg', {
      viewBox: '0 0 240 170',
      class: `wf-svg wf-svg-${size}`,
      'aria-hidden': 'true',
      focusable: 'false',
    }, [defs, bgGroup, character]);
  }

  function loadStore(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveStore(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {}
  }

  function initMarketBazaar() {
    const root = document.querySelector('main.market');
    const cardsContainer = root?.querySelector('.market-cards');
    if (!root || !cardsContainer) return;

    const cards = [...cardsContainer.querySelectorAll('.market-card')];
    if (!cards.length) return;

    let savedWizes = loadStore(STORE_WIZ);
    let savedCrew = loadStore(STORE_CREW);
    let saltCounter = 1;
    const itemMap = new Map();

    const getWiz = (id, kind) => {
      if (savedWizes[id]) return { ...generateWiz(id, kind, 0), ...savedWizes[id] };
      return generateWiz(id, kind, 0);
    };

    const setWiz = (id, config) => {
      savedWizes[id] = config;
      saveStore(STORE_WIZ, savedWizes);
    };

    const clearWiz = id => {
      delete savedWizes[id];
      saveStore(STORE_WIZ, savedWizes);
    };

    // 1. Atmospheric Bazaar Hero Banner above filters
    const titleBar = root.querySelector('.market-title');
    const lead = root.querySelector('.lead');
    if (titleBar && lead) {
      const hero = document.createElement('section');
      hero.className = 'market-bazaar-hero';
      hero.setAttribute('aria-label', 'Wiz Bazaar');

      const copyCol = document.createElement('div');
      copyCol.className = 'bazaar-copy';
      const kicker = document.createElement('p');
      kicker.className = 'bazaar-kicker';
      kicker.textContent = 'The OpenWiz Bazaar';
      titleBar.before(hero);
      copyCol.append(kicker, titleBar, lead);

      const ctaRow = document.createElement('div');
      ctaRow.className = 'bazaar-actions';
      const rerollAll = document.createElement('button');
      rerollAll.type = 'button';
      rerollAll.className = 'bazaar-btn bazaar-roll-all';
      rerollAll.textContent = 'Infinite-gen all Wizes';
      const crewJump = document.createElement('button');
      crewJump.type = 'button';
      crewJump.className = 'bazaar-btn bazaar-crew-pill';
      crewJump.hidden = true;
      ctaRow.append(rerollAll, crewJump);
      copyCol.append(ctaRow);

      const parade = document.createElement('div');
      parade.className = 'bazaar-parade';
      parade.setAttribute('aria-hidden', 'true');
      const paradeSeeds = [
        ['bazaar-mage', 'skill', true],
        ['bazaar-boat', 'driver', true],
        ['bazaar-builder', 'harness', false],
        ['bazaar-astro', 'driver', true],
        ['bazaar-chef', 'other', false],
      ];
      const renderParade = (salt = 0) => {
        parade.replaceChildren();
        paradeSeeds.forEach(([seed, kind, ver], idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `bazaar-buddy buddy-${idx}`;
          btn.title = 'Click to generate a new Wiz';
          const cfg = generateWiz(seed, kind, salt + idx);
          btn.append(renderWizSvg(cfg, { verified: ver, size: 'parade' }));
          btn.addEventListener('click', () => {
            saltCounter += 1;
            btn.replaceChildren(renderWizSvg(generateWiz(seed, kind, saltCounter + idx * 7), { verified: ver, size: 'parade' }));
            btn.classList.remove('is-pop');
            void btn.offsetWidth;
            btn.classList.add('is-pop');
          });
          parade.append(btn);
        });
      };
      renderParade(0);

      hero.append(copyCol, parade);

      rerollAll.addEventListener('click', () => {
        saltCounter += 1;
        renderParade(saltCounter * 13);
        for (const item of itemMap.values()) {
          if (item.isOurs || !savedWizes[item.id]) {
            const next = generateWiz(item.id, item.kind, saltCounter + hashStr(item.id) % 97);
            if (savedWizes[item.id]?.name) next.name = savedWizes[item.id].name;
            item.config = next;
            if (savedWizes[item.id]) setWiz(item.id, next);
            item.refreshVisual(true);
          }
        }
        renderCrewDock();
      });
    }

    // 2. Hydrate every card with a collectible Wiz character stage + controls
    let activeModalItem = null;

    for (const card of cards) {
      const id = card.dataset.listing;
      const kind = card.dataset.kind || 'other';
      const verified = card.dataset.status === 'verified';
      const name = card.querySelector('h3')?.textContent?.trim() || id;
      const summary = card.querySelector('.market-summary')?.textContent?.trim() || '';
      const url = card.querySelector('.market-links a')?.getAttribute('href') || '';
      const publisher = [...card.querySelectorAll('dt')].find(dt => dt.textContent.trim() === 'Publisher')?.nextElementSibling?.textContent?.trim() || '';
      const isOurs = publisher === 'openwizdev' || publisher === 'jparker2006';

      const stage = document.createElement('div');
      stage.className = `market-stage-box kind-${kind}${verified ? ' is-verified' : ''}`;

      const portrait = document.createElement('div');
      portrait.className = 'market-portrait';

      const topBadges = document.createElement('div');
      topBadges.className = 'stage-badges';
      const kindBadge = document.createElement('span');
      kindBadge.className = 'stage-kind-chip';
      kindBadge.textContent = card.querySelector('.market-kicker')?.textContent?.trim() || kind;
      topBadges.append(kindBadge);
      if (verified) {
        const vChip = document.createElement('span');
        vChip.className = 'stage-ver-chip';
        vChip.textContent = 'Verified';
        topBadges.append(vChip);
      }

      const customLabel = document.createElement('span');
      customLabel.className = 'stage-wiz-name';
      customLabel.hidden = true;

      const stageTools = document.createElement('div');
      stageTools.className = 'stage-tools';
      const rollBtn = document.createElement('button');
      rollBtn.type = 'button';
      rollBtn.className = 'stage-btn stage-roll';
      rollBtn.textContent = isOurs ? 'New Wiz' : 'Roll';
      rollBtn.title = 'Infinite-generate a new Wiz for this item';
      const customBtn = document.createElement('button');
      customBtn.type = 'button';
      customBtn.className = 'stage-btn stage-customize';
      customBtn.textContent = 'Customize';
      customBtn.title = `Customize the Wiz for ${name}`;
      stageTools.append(rollBtn, customBtn);

      stage.append(portrait, topBadges, customLabel, stageTools);
      card.prepend(stage);

      // Add "Add to crew" button in card links
      const linksRow = card.querySelector('.market-links');
      const crewBtn = document.createElement('button');
      crewBtn.type = 'button';
      crewBtn.className = 'market-crew-add';
      const updateCrewBtn = () => {
        const inCrew = Boolean(savedCrew[id]);
        crewBtn.setAttribute('aria-pressed', String(inCrew));
        crewBtn.textContent = inCrew ? 'In crew' : '+ Crew';
        card.classList.toggle('is-in-crew', inCrew);
      };
      if (linksRow) {
        const firstLink = linksRow.querySelector('a');
        if (firstLink) firstLink.after(crewBtn);
        else linksRow.prepend(crewBtn);
      }

      const item = {
        id, name, summary, kind, verified, url, publisher, isOurs, card, portrait, customLabel,
        config: getWiz(id, kind),
        refreshVisual(animate = false) {
          portrait.replaceChildren(renderWizSvg(this.config, { verified: this.verified, size: 'card' }));
          customLabel.textContent = this.config.name || '';
          customLabel.hidden = !this.config.name;
          card.classList.toggle('has-custom-wiz', Boolean(savedWizes[this.id]));
          if (animate && !REDUCED) {
            portrait.classList.remove('is-pop');
            void portrait.offsetWidth;
            portrait.classList.add('is-pop');
          }
        },
      };
      item.refreshVisual(false);
      updateCrewBtn();
      itemMap.set(id, item);

      // Subtle eye tracking on hover
      if (!REDUCED) {
        stage.addEventListener('pointermove', event => {
          const pupils = portrait.querySelector('.wf-pupils');
          if (!pupils) return;
          const rect = stage.getBoundingClientRect();
          const dx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
          const dy = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
          pupils.setAttribute('transform', `translate(${(dx * 2.6).toFixed(2)} ${(dy * 2).toFixed(2)})`);
        });
        stage.addEventListener('pointerleave', () => {
          portrait.querySelector('.wf-pupils')?.removeAttribute('transform');
        });
      }

      rollBtn.addEventListener('click', () => {
        saltCounter += 1;
        const prevName = item.config.name || '';
        item.config = generateWiz(id, kind, saltCounter + Math.floor(Math.random() * 10000));
        if (prevName) item.config.name = prevName;
        setWiz(id, item.config);
        item.refreshVisual(true);
        renderCrewDock();
      });

      customBtn.addEventListener('click', () => openCustomizer(item));

      crewBtn.addEventListener('click', () => {
        if (savedCrew[id]) delete savedCrew[id];
        else savedCrew[id] = true;
        saveStore(STORE_CREW, savedCrew);
        updateCrewBtn();
        renderCrewDock();
      });
    }

    // 3. Per-Item Wiz Wardrobe / Customizer Dialog
    const dialog = document.createElement('dialog');
    dialog.className = 'wiz-forge-dialog';
    dialog.setAttribute('aria-labelledby', 'wf-dialog-title');

    const dialogInner = document.createElement('div');
    dialogInner.className = 'wf-dialog-inner';

    const header = document.createElement('div');
    header.className = 'wf-dialog-head';
    const titleWrap = document.createElement('div');
    const dialogKicker = document.createElement('p');
    dialogKicker.className = 'wf-dialog-kicker';
    dialogKicker.textContent = 'Wiz Wardrobe';
    const dialogTitle = document.createElement('h2');
    dialogTitle.id = 'wf-dialog-title';
    titleWrap.append(dialogKicker, dialogTitle);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wf-close';
    closeBtn.setAttribute('aria-label', 'Close Wiz customizer');
    closeBtn.textContent = 'Done';
    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'wf-dialog-body';

    const previewCol = document.createElement('div');
    previewCol.className = 'wf-preview-col';
    const previewStage = document.createElement('div');
    previewStage.className = 'wf-preview-stage';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 28;
    nameInput.className = 'wf-name-input';
    nameInput.placeholder = 'Name your Wiz (optional)';
    nameInput.setAttribute('aria-label', 'Custom Wiz nickname');

    const previewActions = document.createElement('div');
    previewActions.className = 'wf-preview-actions';
    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.className = 'wf-btn wf-btn-primary';
    randomBtn.textContent = 'Infinite Gen';
    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'wf-btn';
    downloadBtn.textContent = 'Save SVG';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'wf-btn wf-btn-ghost';
    resetBtn.textContent = 'Reset';
    previewActions.append(randomBtn, downloadBtn, resetBtn);
    previewCol.append(previewStage, nameInput, previewActions);

    const controlsCol = document.createElement('div');
    controlsCol.className = 'wf-controls-col';

    let draftConfig = null;
    const optionGroups = [
      { key: 'skin', label: 'Body color', items: SKINS, swatch: x => x.base },
      { key: 'palette', label: 'Outfit & hat palette', items: PALETTES, swatch: x => x.light },
      { key: 'hat', label: 'Hat', items: HATS },
      { key: 'outfit', label: 'Outfit', items: OUTFITS },
      { key: 'eyes', label: 'Eyes & flair', items: EYES },
      { key: 'beard', label: 'Beard', items: BEARDS },
      { key: 'prop', label: 'Held gear', items: PROPS },
      { key: 'backdrop', label: 'Backdrop', items: BACKDROPS, swatch: x => x.glow },
    ];

    const syncModal = (pop = false) => {
      if (!activeModalItem || !draftConfig) return;
      previewStage.replaceChildren(renderWizSvg(draftConfig, { verified: activeModalItem.verified, size: 'modal' }));
      if (pop && !REDUCED) {
        previewStage.classList.remove('is-pop');
        void previewStage.offsetWidth;
        previewStage.classList.add('is-pop');
      }
      for (const btn of controlsCol.querySelectorAll('button[data-key]')) {
        const active = draftConfig[btn.dataset.key] === btn.dataset.val;
        btn.setAttribute('aria-pressed', String(active));
      }
      activeModalItem.config = { ...draftConfig };
      setWiz(activeModalItem.id, activeModalItem.config);
      activeModalItem.refreshVisual(false);
      renderCrewDock();
    };

    for (const group of optionGroups) {
      const section = document.createElement('div');
      section.className = 'wf-group';
      const heading = document.createElement('p');
      heading.className = 'wf-group-label';
      heading.textContent = group.label;
      const list = document.createElement('div');
      list.className = group.swatch ? 'wf-swatches' : 'wf-pills';

      for (const opt of group.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.key = group.key;
        btn.dataset.val = opt.id;
        btn.setAttribute('aria-pressed', 'false');
        if (group.swatch) {
          btn.className = 'wf-swatch';
          btn.title = opt.name;
          btn.setAttribute('aria-label', opt.name);
          const dot = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
            svgEl('circle', { cx: 12, cy: 12, r: 10, fill: group.swatch(opt) }),
          ]);
          btn.append(dot);
        } else {
          btn.className = 'wf-pill';
          btn.textContent = opt.name;
        }
        btn.addEventListener('click', () => {
          draftConfig[group.key] = opt.id;
          syncModal(false);
        });
        list.append(btn);
      }
      section.append(heading, list);
      controlsCol.append(section);
    }

    body.append(previewCol, controlsCol);
    dialogInner.append(header, body);
    dialog.append(dialogInner);
    root.append(dialog);

    const openCustomizer = item => {
      activeModalItem = item;
      draftConfig = { ...item.config };
      dialogTitle.textContent = item.name;
      nameInput.value = draftConfig.name || '';
      syncModal(false);
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    };

    closeBtn.addEventListener('click', () => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
    });

    nameInput.addEventListener('input', () => {
      if (!draftConfig) return;
      draftConfig.name = nameInput.value.trim();
      syncModal(false);
    });

    randomBtn.addEventListener('click', () => {
      if (!activeModalItem) return;
      saltCounter += 1;
      const keepName = draftConfig?.name || '';
      draftConfig = generateWiz(activeModalItem.id, activeModalItem.kind, saltCounter + Math.floor(Math.random() * 1e5));
      draftConfig.name = keepName;
      syncModal(true);
    });

    resetBtn.addEventListener('click', () => {
      if (!activeModalItem) return;
      clearWiz(activeModalItem.id);
      draftConfig = generateWiz(activeModalItem.id, activeModalItem.kind, 0);
      nameInput.value = '';
      activeModalItem.config = { ...draftConfig };
      activeModalItem.refreshVisual(true);
      previewStage.replaceChildren(renderWizSvg(draftConfig, { verified: activeModalItem.verified, size: 'modal' }));
      for (const btn of controlsCol.querySelectorAll('button[data-key]')) {
        btn.setAttribute('aria-pressed', String(draftConfig[btn.dataset.key] === btn.dataset.val));
      }
      renderCrewDock();
    });

    downloadBtn.addEventListener('click', () => {
      if (!activeModalItem || !draftConfig) return;
      const svg = renderWizSvg(draftConfig, { verified: activeModalItem.verified, size: 'export' });
      svg.setAttribute('xmlns', SVG_NS);
      const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `openwiz-${activeModalItem.id}-wiz.svg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // 4. Floating "Your Wiz Crew" Shopping Dock
    const dock = document.createElement('aside');
    dock.className = 'wiz-crew-dock';
    dock.setAttribute('aria-label', 'Your selected Wiz crew');
    dock.hidden = true;

    const dockList = document.createElement('div');
    dockList.className = 'crew-avatars';
    const dockCopy = document.createElement('div');
    dockCopy.className = 'crew-meta';
    const dockActions = document.createElement('div');
    dockActions.className = 'crew-actions';
    const copyCrewBtn = document.createElement('button');
    copyCrewBtn.type = 'button';
    copyCrewBtn.className = 'wf-btn wf-btn-primary';
    copyCrewBtn.textContent = 'Copy crew';
    const clearCrewBtn = document.createElement('button');
    clearCrewBtn.type = 'button';
    clearCrewBtn.className = 'wf-btn wf-btn-ghost';
    clearCrewBtn.textContent = 'Clear';
    dockActions.append(copyCrewBtn, clearCrewBtn);
    dock.append(dockList, dockCopy, dockActions);
    root.append(dock);

    const crewJumpBtn = root.querySelector('.bazaar-crew-pill');
    if (crewJumpBtn) {
      crewJumpBtn.addEventListener('click', () => {
        dock.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'nearest' });
      });
    }

    const renderCrewDock = () => {
      const picked = Object.keys(savedCrew).map(id => itemMap.get(id)).filter(Boolean);
      dock.hidden = picked.length === 0;
      if (crewJumpBtn) {
        crewJumpBtn.hidden = picked.length === 0;
        crewJumpBtn.textContent = `Your crew (${picked.length})`;
      }
      if (!picked.length) return;
      dockList.replaceChildren();
      for (const item of picked.slice(0, 8)) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'crew-chip';
        chip.title = `${item.config.name || item.name} — click to customize`;
        chip.append(renderWizSvg(item.config, { verified: item.verified, size: 'dock' }));
        chip.addEventListener('click', () => openCustomizer(item));
        dockList.append(chip);
      }
      dockCopy.textContent = `${picked.length} ${picked.length === 1 ? 'item' : 'items'} in your factory crew`;
    };

    copyCrewBtn.addEventListener('click', async () => {
      const picked = Object.keys(savedCrew).map(id => itemMap.get(id)).filter(Boolean);
      if (!picked.length) return;
      const lines = [
        'Install OpenWiz',
        '',
        'My WizMarket crew:',
        ...picked.map(item => `- ${item.name} (${item.kind}): ${item.url}`),
      ];
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        copyCrewBtn.textContent = 'Copied crew!';
        setTimeout(() => { copyCrewBtn.textContent = 'Copy crew'; }, 1800);
      } catch {}
    });

    clearCrewBtn.addEventListener('click', () => {
      savedCrew = {};
      saveStore(STORE_CREW, savedCrew);
      for (const item of itemMap.values()) {
        item.card.classList.remove('is-in-crew');
        const btn = item.card.querySelector('.market-crew-add');
        if (btn) {
          btn.setAttribute('aria-pressed', 'false');
          btn.textContent = '+ Crew';
        }
      }
      renderCrewDock();
    });

    renderCrewDock();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMarketBazaar);
  else initMarketBazaar();
})();
