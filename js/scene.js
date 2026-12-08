/**
 * 3D Black-Gold & Emerald Particle Christmas Tree Engine (Three.js + GLSL + UnrealBloomPass)
 */
(function () {
  'use strict';

  const THREE = window.THREE;

  const TREE_BOTTOM_Y = -5.1;
  const TREE_HEIGHT = 10.6;
  const TREE_TOP_Y = TREE_BOTTOM_Y + TREE_HEIGHT;
  const BASE_RADIUS = 4.25;

  function createGlowTexture(innerColor, midColor, outerColor) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, innerColor || 'rgba(255, 250, 232, 1.0)');
    grad.addColorStop(0.24, midColor || 'rgba(244, 203, 118, 0.72)');
    grad.addColorStop(0.58, outerColor || 'rgba(214, 155, 58, 0.16)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  function createStarFlareTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, 'rgba(255, 252, 240, 1)');
    grad.addColorStop(0.2, 'rgba(249, 214, 134, 0.75)');
    grad.addColorStop(0.55, 'rgba(219, 166, 66, 0.15)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle 4-point cross flare
    ctx.save();
    ctx.translate(c, c);
    for (let i = 0; i < 2; i++) {
      ctx.rotate((Math.PI / 2) * i);
      const beam = ctx.createLinearGradient(-c, 0, c, 0);
      beam.addColorStop(0, 'rgba(255, 245, 210, 0)');
      beam.addColorStop(0.45, 'rgba(255, 242, 200, 0.35)');
      beam.addColorStop(0.5, 'rgba(255, 252, 240, 0.92)');
      beam.addColorStop(0.55, 'rgba(255, 242, 200, 0.35)');
      beam.addColorStop(1, 'rgba(255, 245, 210, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(-c, -1.6, size, 3.2);
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  function treeEnvelopeRadius(hNorm) {
    const clamped = Math.max(0, Math.min(1, hNorm));
    const cone = BASE_RADIUS * Math.pow(1 - clamped, 0.88);
    const tierPos = (clamped * 7.0) % 1.0;
    const tierFlare = 1.0 + 0.2 * Math.pow(1.0 - tierPos, 1.35) * (1.0 - clamped * 0.45);
    return cone * tierFlare;
  }

  class TreeScene {
    constructor(container, config, callbacks) {
      this.container = container;
      this.config = config;
      this.callbacks = callbacks || {};

      this.isMobile = window.innerWidth < 768 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      this.clock = new THREE.Clock();
      this.elapsed = 0;

      // Animation state
      this.phase = 'intro'; // 'intro' | 'converging' | 'ready'
      this.assembleProgress = 0;
      this.assembleStartTime = 0;
      this.assembleDuration = 3.6;
      this.assembleDoneNotified = false;
      this.climaxWave = -0.3;
      this.climaxActive = false;
      this.modalPaused = false;

      // Pointer / interaction state
      this.raycaster = new THREE.Raycaster();
      this.pointerNdc = new THREE.Vector2(-10, -10);
      this.pointerWorldTarget = new THREE.Vector3(0, 0, 0);
      this.pointerWorldCurrent = new THREE.Vector3(0, 0, 0);
      this.pointerStrengthTarget = 0;
      this.pointerStrengthCurrent = 0;
      this.hoveredOrnamentIndex = -1;
      this.hoveredTopStar = false;

      // Camera smooth focus tween
      this.cameraFocus = null;

      // Dynamic particle bursts, comet trails, and sky fireworks
      this.bursts = [];
      this.cometTrails = [];
      this.fireworks = [];

      // Ornaments
      this.ornamentEntries = [];
      this.interactiveTargets = [];

      this._initRenderer();
      this._initSceneAndLights();
      this._initBackdropAndStars();
      this._initTreeParticles();
      this._initGroundRipples();
      this._initTopStar();
      this._initOrnaments();
      this._initSnow();
      this._initPointerCone();
      this._initControlsAndEvents();

      this.updateCameraFraming(true);
      this._animate = this._animate.bind(this);
      this.rafId = requestAnimationFrame(this._animate);
    }

    _initRenderer() {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;

      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.setClearColor(0x04060d, 1);

      this.container.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x050812, 0.0155);

      this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 180);
      this.camera.position.set(0, 1.8, 18.2);

      // Post-processing with UnrealBloomPass
      this.useComposer = false;
      try {
        this.composer = new THREE.EffectComposer(this.renderer);
        const renderPass = new THREE.RenderPass(this.scene, this.camera);
        this.bloomPass = new THREE.UnrealBloomPass(
          new THREE.Vector2(w, h),
          0.46, // strength: crisp jewel-like glow without washing out foliage
          0.36, // radius
          0.42  // threshold: only golden highlights, top star, ornaments & fireworks bloom
        );
        const outputPass = new THREE.OutputPass();
        this.composer.addPass(renderPass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(outputPass);
        this.useComposer = true;
      } catch (_err) {
        this.useComposer = false;
      }
    }

    _initSceneAndLights() {
      const ambient = new THREE.AmbientLight(0xd9c7a3, 0.55);
      this.scene.add(ambient);

      this.coreLight = new THREE.PointLight(0xf6cf7c, 0.0, 22, 1.5);
      this.coreLight.position.set(0, 0.6, 0);
      this.scene.add(this.coreLight);

      this.topStarLight = new THREE.PointLight(0xffe6a8, 0.0, 18, 1.6);
      this.topStarLight.position.set(0, TREE_TOP_Y + 0.5, 0);
      this.scene.add(this.topStarLight);

      const rimLight = new THREE.DirectionalLight(0x63d6a4, 0.45);
      rimLight.position.set(-8, 10, -10);
      this.scene.add(rimLight);

      this.glowTexGold = createGlowTexture(
        'rgba(255, 250, 234, 1)',
        'rgba(244, 200, 110, 0.72)',
        'rgba(198, 138, 42, 0.14)'
      );
      this.glowTexEmerald = createGlowTexture(
        'rgba(242, 255, 248, 1)',
        'rgba(96, 232, 174, 0.72)',
        'rgba(24, 152, 98, 0.14)'
      );
      this.starFlareTex = createStarFlareTexture();
    }

    _initBackdropAndStars() {
      // Deep midnight gradient sky sphere
      const skyGeo = new THREE.SphereGeometry(95, 24, 16);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTopColor: { value: new THREE.Color(0x03050c) },
          uMidColor: { value: new THREE.Color(0x091022) },
          uBottomColor: { value: new THREE.Color(0x05070e) },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uBottomColor;
          varying vec3 vWorldPos;
          void main() {
            float h = normalize(vWorldPos).y;
            vec3 col = h >= 0.0
              ? mix(uMidColor, uTopColor, smoothstep(0.0, 0.75, h))
              : mix(uMidColor, uBottomColor, smoothstep(0.0, 0.6, -h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      this.scene.add(new THREE.Mesh(skyGeo, skyMat));

      // Distant twinkling starfield
      const starCount = this.isMobile ? 450 : 800;
      const positions = new Float32Array(starCount * 3);
      const colors = new Float32Array(starCount * 3);
      const sizes = new Float32Array(starCount);
      const phases = new Float32Array(starCount);

      const palette = [
        new THREE.Color(0xfff4d6),
        new THREE.Color(0xdbe8ff),
        new THREE.Color(0xf2cb7c),
        new THREE.Color(0xbce8d5),
      ];

      for (let i = 0; i < starCount; i++) {
        const r = 38 + Math.random() * 44;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi) * 0.75 + 4;
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

        const col = palette[i % palette.length];
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
        sizes[i] = 0.8 + Math.random() * 1.4;
        phases[i] = Math.random() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

      this.starfieldMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vColor = aColor;
            float twinkle = 0.42 + 0.58 * sin(uTime * 1.4 + aPhase);
            vAlpha = twinkle * 0.58;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(aSize * uPixelRatio * (56.0 / max(-mvPos.z, 1.0)), 1.0, 5.5);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float glow = exp(-d * d * 28.0);
            gl_FragColor = vec4(vColor, glow * vAlpha);
          }
        `,
      });

      this.starfield = new THREE.Points(geo, this.starfieldMat);
      this.scene.add(this.starfield);
    }

    _initTreeParticles() {
      const foliageCount = this.isMobile ? 6400 : 11200;
      const ribbonCount = this.isMobile ? 2600 : 4400;
      const coreCount = this.isMobile ? 450 : 750;
      const total = foliageCount + ribbonCount + coreCount;

      const positions = new Float32Array(total * 3);
      const scatterPos = new Float32Array(total * 3);
      const colors = new Float32Array(total * 3);
      const sizes = new Float32Array(total);
      const phases = new Float32Array(total);
      const heightNorms = new Float32Array(total);
      const types = new Float32Array(total);

      const cEmeraldDeep = new THREE.Color(0x0c5b3b);
      const cEmeraldMid = new THREE.Color(0x188f5b);
      const cJadeBright = new THREE.Color(0x2fc282);
      const cGoldWarm = new THREE.Color(0xebb95e);
      const cChampagne = new THREE.Color(0xfbe5b0);
      const cIvory = new THREE.Color(0xfff6e0);
      const cAmberAccent = new THREE.Color(0xf08542);
      const tmpColor = new THREE.Color();

      let idx = 0;

      const assignScatter = (i3, h) => {
        // Wide swirling galaxy nebula across deep space
        const arm = Math.random() * Math.PI * 2;
        const dist = 6.5 + Math.pow(Math.random(), 0.7) * 20.0;
        const ySpread = (Math.random() - 0.5) * 14.0 + (h - 0.5) * 3.0;
        scatterPos[i3] = Math.cos(arm) * dist;
        scatterPos[i3 + 1] = ySpread;
        scatterPos[i3 + 2] = Math.sin(arm) * dist;
      };

      // Layer A: Tiered Emerald & Champagne-Gold Pine Foliage
      for (let i = 0; i < foliageCount; i++, idx++) {
        const i3 = idx * 3;
        // Bias density slightly toward wider lower half so visual volume feels even
        const h = 1.0 - Math.sqrt(Math.random());
        const envR = treeEnvelopeRadius(h);
        const angle = Math.random() * Math.PI * 2;

        // Place more particles near outer bough shell for crisp layered silhouette
        const shellBias = Math.pow(Math.random(), 0.42);
        const r = envR * (0.28 + 0.72 * shellBias);
        // Slight bough droop at outer tips
        const droop = shellBias * 0.22 * (1.0 - h);
        const y = TREE_BOTTOM_Y + h * TREE_HEIGHT - droop;

        positions[i3] = Math.cos(angle) * r;
        positions[i3 + 1] = y;
        positions[i3 + 2] = Math.sin(angle) * r;

        assignScatter(i3, h);

        const roll = Math.random();
        if (roll < 0.46) {
          tmpColor.lerpColors(cEmeraldDeep, cEmeraldMid, Math.random());
        } else if (roll < 0.68) {
          tmpColor.lerpColors(cEmeraldMid, cJadeBright, Math.random() * 0.85);
        } else if (roll < 0.88) {
          tmpColor.lerpColors(cGoldWarm, cChampagne, Math.random());
        } else if (roll < 0.945) {
          tmpColor.copy(cIvory);
        } else {
          // Subtle warm ember/amber ornament sparks
          tmpColor.copy(cAmberAccent);
        }

        // Slightly brighten outer needle tips while keeping rich emerald saturation
        tmpColor.multiplyScalar(0.62 + 0.34 * shellBias);

        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        sizes[idx] = (roll > 0.88 ? 2.1 : 1.15) + Math.random() * 1.45;
        phases[idx] = Math.random() * Math.PI * 2;
        heightNorms[idx] = h;
        types[idx] = 0.0;
      }

      // Layer B: Double-Helix Champagne Gold Stardust Ribbons
      for (let i = 0; i < ribbonCount; i++, idx++) {
        const i3 = idx * 3;
        const strand = i % 2;
        const t = i / ribbonCount;
        const h = Math.min(0.985, Math.max(0.015, t + (Math.random() - 0.5) * 0.015));
        const turns = 3.75;
        const baseAngle = h * Math.PI * 2 * turns + strand * Math.PI;

        const envR = treeEnvelopeRadius(h) * 1.045;
        const widthJitter = (Math.random() - 0.5) * 0.32;
        const r = envR + widthJitter * 0.6;
        const y = TREE_BOTTOM_Y + h * TREE_HEIGHT + (Math.random() - 0.5) * 0.24;

        positions[i3] = Math.cos(baseAngle) * r;
        positions[i3 + 1] = y;
        positions[i3 + 2] = Math.sin(baseAngle) * r;

        assignScatter(i3, h);

        tmpColor.lerpColors(cGoldWarm, cIvory, Math.pow(Math.random(), 0.78));
        tmpColor.multiplyScalar(0.88);
        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        sizes[idx] = 1.45 + Math.random() * 1.75;
        phases[idx] = Math.random() * Math.PI * 2;
        heightNorms[idx] = h;
        types[idx] = 1.0;
      }

      // Layer C: Warm Inner Candlelight Core
      for (let i = 0; i < coreCount; i++, idx++) {
        const i3 = idx * 3;
        const h = Math.random() * 0.94;
        const maxR = BASE_RADIUS * (1.0 - h) * 0.34;
        const r = Math.random() * maxR;
        const angle = Math.random() * Math.PI * 2;

        positions[i3] = Math.cos(angle) * r;
        positions[i3 + 1] = TREE_BOTTOM_Y + h * TREE_HEIGHT;
        positions[i3 + 2] = Math.sin(angle) * r;

        assignScatter(i3, h);

        tmpColor.lerpColors(cGoldWarm, cEmeraldMid, Math.random() * 0.45);
        tmpColor.multiplyScalar(0.65);
        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        sizes[idx] = 2.0 + Math.random() * 1.8;
        phases[idx] = Math.random() * Math.PI * 2;
        heightNorms[idx] = h;
        types[idx] = 2.0;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorms, 1));
      geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));

      this.treeMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uAssemble: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uPointerWorld: { value: new THREE.Vector3(0, 0, 0) },
          uPointerActive: { value: 0 },
          uClimaxWave: { value: -0.3 },
        },
        vertexShader: `
          attribute vec3 aScatterPos;
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;
          attribute float aHeightNorm;
          attribute float aType;

          uniform float uTime;
          uniform float uAssemble;
          uniform float uPixelRatio;
          uniform vec3 uPointerWorld;
          uniform float uPointerActive;
          uniform float uClimaxWave;

          varying vec3 vColor;
          varying float vAlpha;
          varying float vSparkle;

          void main() {
            // Stagger convergence smoothly from base (0) to top (1)
            float delay = aHeightNorm * 0.42;
            float p = smoothstep(delay, delay + 0.56, uAssemble);
            float ease = 1.0 - pow(1.0 - p, 3.0);

            // Drifting cosmic nebula before convergence
            float driftAng = uTime * 0.085 + aPhase * 0.25;
            float cd = cos(driftAng);
            float sd = sin(driftAng);
            vec3 driftedScatter = vec3(
              aScatterPos.x * cd - aScatterPos.z * sd,
              aScatterPos.y + sin(uTime * 0.45 + aPhase) * 0.45,
              aScatterPos.x * sd + aScatterPos.z * cd
            );

            // Vortex spiral swirl during convergence
            float swirl = (1.0 - ease) * 7.2 * (0.4 + 0.6 * uAssemble);
            float cs = cos(swirl);
            float ss = sin(swirl);
            vec3 pos = mix(driftedScatter, position, ease);
            pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;

            // Gentle alive tree sway after assembled
            float sway = ease * 0.045 * (0.3 + aHeightNorm);
            pos.x += sin(uTime * 0.9 + aPhase + aHeightNorm * 4.0) * sway;
            pos.z += cos(uTime * 0.8 + aPhase + aHeightNorm * 3.5) * sway;

            // GPU Stardust Ripple when mouse/pointer brushes tree surface
            float rippleBoost = 0.0;
            if (uPointerActive > 0.005 && ease > 0.8) {
              vec3 diff = pos - uPointerWorld;
              float dist = length(diff);
              float radius = 1.85;
              if (dist < radius) {
                float f = (1.0 - dist / radius);
                float f2 = f * f * uPointerActive * ease;
                vec3 radial = normalize(diff + vec3(0.0001));
                vec3 tangent = normalize(vec3(-radial.z, 0.35, radial.x));
                pos += (radial * 0.32 + tangent * 0.44) * f2;
                rippleBoost = f2;
              }
            }

            // Full-tree golden climax wave when all 5 ornaments are lit
            float waveDist = abs(aHeightNorm - uClimaxWave);
            float climaxBoost = smoothstep(0.18, 0.0, waveDist) * step(0.0, uClimaxWave) * step(uClimaxWave, 1.15);

            // Twinkle & golden ribbon upward light flow
            float twinkle = 0.62 + 0.38 * sin(uTime * (1.8 + aType * 0.7) + aPhase);
            float ribbonFlow = 0.0;
            if (aType > 0.5 && aType < 1.5) {
              ribbonFlow = pow(0.5 + 0.5 * sin(aHeightNorm * 22.0 - uTime * 2.6 + aPhase * 0.3), 2.5);
            }

            vec3 col = aColor;
            col = mix(col, vec3(1.0, 0.93, 0.72), clamp(ribbonFlow * 0.55 + rippleBoost * 0.7 + climaxBoost * 0.85, 0.0, 1.0));

            float sizeMul = 1.0 + ribbonFlow * 0.28 + rippleBoost * 0.55 + climaxBoost * 0.65;
            float baseAlpha = aType > 1.5 ? 0.08 : (aType > 0.5 ? 0.52 : 0.38);
            // Slightly soften galaxy dots during intro so the invitation card reads effortlessly
            float introScale = mix(0.62, 1.0, ease);

            vColor = col;
            vAlpha = baseAlpha * twinkle * introScale * (1.0 + rippleBoost * 0.45 + climaxBoost * 0.5);
            vSparkle = clamp(ribbonFlow * 0.8 + rippleBoost + climaxBoost + (aSize > 2.6 ? 0.4 : 0.0), 0.0, 1.0);

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            float pointScale = aType > 1.5 ? 42.0 : 38.0;
            gl_PointSize = clamp(aSize * sizeMul * uPixelRatio * (pointScale / max(-mvPosition.z, 1.0)), 1.5, 16.0 * uPixelRatio);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          varying float vSparkle;

          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;

            float core = exp(-d * d * 46.0);
            float halo = exp(-d * d * 15.0) * 0.34;

            // Delicate 4-point star glint on brighter particles
            float crossH = exp(-abs(uv.y) * 32.0) * exp(-abs(uv.x) * 6.5);
            float crossV = exp(-abs(uv.x) * 32.0) * exp(-abs(uv.y) * 6.5);
            float starGlint = (crossH + crossV) * 0.32 * vSparkle;

            float intensity = core + halo + starGlint;
            vec3 finalCol = vColor * (0.78 + core * 0.48);
            gl_FragColor = vec4(finalCol, clamp(intensity * vAlpha, 0.0, 0.88));
          }
        `,
      });

      this.treePoints = new THREE.Points(geo, this.treeMaterial);
      this.scene.add(this.treePoints);
    }

    _initGroundRipples() {
      const count = this.isMobile ? 1200 : 2200;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const radii = new Float32Array(count);
      const phases = new Float32Array(count);

      const cGold = new THREE.Color(0xe5b962);
      const cIvory = new THREE.Color(0xfff1cf);
      const cEmerald = new THREE.Color(0x28a46e);
      const tmp = new THREE.Color();

      for (let i = 0; i < count; i++) {
        // Concentric rings with subtle organic scatter
        const ringIdx = i % 7;
        const baseR = 0.85 + ringIdx * 0.92;
        const r = baseR + (Math.random() - 0.5) * 0.42;
        const angle = Math.random() * Math.PI * 2;
        positions[i * 3] = Math.cos(angle) * r;
        positions[i * 3 + 1] = TREE_BOTTOM_Y - 0.15 + (Math.random() - 0.5) * 0.08;
        positions[i * 3 + 2] = Math.sin(angle) * r;

        const pick = Math.random();
        if (pick < 0.72) tmp.lerpColors(cGold, cIvory, Math.random() * 0.6);
        else tmp.lerpColors(cEmerald, cGold, Math.random() * 0.5);

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
        radii[i] = r;
        phases[i] = Math.random() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

      this.groundMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aRadius;
          attribute float aPhase;
          uniform float uTime;
          uniform float uReveal;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec3 pos = position;
            float wave = sin(aRadius * 2.1 - uTime * 1.9);
            pos.y += wave * 0.065 * uReveal;
            float fadeEdge = smoothstep(7.4, 2.2, aRadius);
            float pulse = 0.55 + 0.45 * wave;
            vColor = aColor;
            vAlpha = uReveal * fadeEdge * (0.18 + 0.32 * pulse);
            vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = clamp((1.1 + 0.9 * pulse) * uPixelRatio * (38.0 / max(-mvPos.z, 1.0)), 1.5, 9.0 * uPixelRatio);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float glow = exp(-d * d * 26.0);
            gl_FragColor = vec4(vColor, glow * vAlpha);
          }
        `,
      });

      this.groundPoints = new THREE.Points(geo, this.groundMaterial);
      this.scene.add(this.groundPoints);
    }

    _initTopStar() {
      this.topStarGroup = new THREE.Group();
      this.topStarGroup.position.set(0, TREE_TOP_Y + 0.38, 0);
      this.topStarGroup.scale.setScalar(0.001);

      const starMat = new THREE.MeshStandardMaterial({
        color: 0xffe8b0,
        emissive: 0xf4c158,
        emissiveIntensity: 1.55,
        metalness: 0.85,
        roughness: 0.16,
      });

      // Sculpted 3D octagram star built from crossed elongated crystal spikes
      const spikeGeo = new THREE.OctahedronGeometry(0.42, 0);
      const spikeV = new THREE.Mesh(spikeGeo, starMat);
      spikeV.scale.set(0.32, 1.72, 0.32);

      const spikeH = new THREE.Mesh(spikeGeo, starMat);
      spikeH.scale.set(1.52, 0.32, 0.32);

      const spikeD = new THREE.Mesh(spikeGeo, starMat);
      spikeD.scale.set(0.32, 0.32, 1.52);

      const diag1 = new THREE.Mesh(spikeGeo, starMat);
      diag1.scale.set(0.24, 1.08, 0.24);
      diag1.rotation.z = Math.PI / 4;

      const diag2 = new THREE.Mesh(spikeGeo, starMat);
      diag2.scale.set(0.24, 1.08, 0.24);
      diag2.rotation.z = -Math.PI / 4;

      this.topStarMeshGroup = new THREE.Group();
      this.topStarMeshGroup.add(spikeV, spikeH, spikeD, diag1, diag2);
      this.topStarGroup.add(this.topStarMeshGroup);

      // Delicate outer golden orbital halo ring
      const ringGeo = new THREE.TorusGeometry(0.76, 0.016, 10, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf9db93,
        transparent: true,
        opacity: 0.72,
      });
      this.topStarRing = new THREE.Mesh(ringGeo, ringMat);
      this.topStarRing.rotation.x = Math.PI * 0.36;
      this.topStarGroup.add(this.topStarRing);

      // Radiant star flare sprite
      const spriteMat = new THREE.SpriteMaterial({
        map: this.starFlareTex,
        color: 0xffe9b5,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.topStarGlow = new THREE.Sprite(spriteMat);
      this.topStarGlow.scale.set(2.8, 2.8, 1);
      this.topStarGroup.add(this.topStarGlow);

      // Invisible generous raycast target for clicking the top star to open main letter
      const hitGeo = new THREE.SphereGeometry(0.95, 12, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { kind: 'topStar' };
      this.topStarGroup.add(hitMesh);
      this.interactiveTargets.push(hitMesh);

      this.scene.add(this.topStarGroup);
    }

    _initOrnaments() {
      const ornaments = this.config.ornaments || [];
      const crystalGeo = new THREE.OctahedronGeometry(0.21, 0);
      const ringGeo = new THREE.TorusGeometry(0.34, 0.013, 8, 32);
      const hitGeo = new THREE.SphereGeometry(0.78, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });

      ornaments.forEach((item, index) => {
        const hNorm = typeof item.heightRatio === 'number' ? item.heightRatio : 0.2 + index * 0.15;
        const angleRad = ((typeof item.angleDeg === 'number' ? item.angleDeg : index * 72) * Math.PI) / 180;
        const r = treeEnvelopeRadius(hNorm) * 1.12 + 0.26;
        const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT;

        const group = new THREE.Group();
        group.position.set(Math.cos(angleRad) * r, y, Math.sin(angleRad) * r);
        group.scale.setScalar(0.001);

        const crystalMat = new THREE.MeshStandardMaterial({
          color: 0xfff1c9,
          emissive: 0xeeb64e,
          emissiveIntensity: 1.35,
          metalness: 0.78,
          roughness: 0.18,
        });
        const crystal = new THREE.Mesh(crystalGeo, crystalMat);
        crystal.scale.set(0.88, 1.28, 0.88);
        group.add(crystal);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf7d689,
          transparent: true,
          opacity: 0.78,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI * 0.42;
        group.add(ring);

        const haloMat = new THREE.SpriteMaterial({
          map: this.glowTexGold,
          color: 0xffdf99,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(1.25, 1.25, 1);
        group.add(halo);

        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = { kind: 'ornament', index };
        group.add(hitMesh);
        this.interactiveTargets.push(hitMesh);

        this.scene.add(group);
        this.ornamentEntries.push({
          index,
          item,
          angleRad,
          heightNorm: hNorm,
          basePos: group.position.clone(),
          group,
          crystal,
          crystalMat,
          ring,
          ringMat,
          halo,
          haloMat,
          lit: false,
          pulseBoost: 0,
        });
      });
    }

    _initSnow() {
      const count = this.isMobile ? 750 : 1400;
      const positions = new Float32Array(count * 3);
      const speeds = new Float32Array(count);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 32;
        positions[i * 3 + 1] = Math.random() * 24 - 8;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 32;
        speeds[i] = 0.55 + Math.random() * 0.95;
        sizes[i] = 0.9 + Math.random() * 1.5;
        phases[i] = Math.random() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

      this.snowMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
          attribute float aSpeed;
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vAlpha;
          void main() {
            vec3 pos = position;
            float fall = mod(pos.y - uTime * aSpeed + 8.0, 24.0) - 8.0;
            pos.y = fall;
            pos.x += sin(uTime * 0.55 + aPhase) * 0.75;
            pos.z += cos(uTime * 0.45 + aPhase * 1.3) * 0.55;

            float topFade = smoothstep(16.0, 11.0, pos.y);
            float botFade = smoothstep(-8.0, -4.5, pos.y);
            vAlpha = topFade * botFade * 0.36;

            vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = clamp(aSize * uPixelRatio * (34.0 / max(-mvPos.z, 1.0)), 1.2, 7.5 * uPixelRatio);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float soft = exp(-d * d * 22.0);
            gl_FragColor = vec4(0.95, 0.96, 1.0, soft * vAlpha);
          }
        `,
      });

      this.snowPoints = new THREE.Points(geo, this.snowMaterial);
      this.scene.add(this.snowPoints);
    }

    _initPointerCone() {
      // Invisible bounding cone matching tree envelope for GPU stardust ripple raycasting
      const coneGeo = new THREE.ConeGeometry(BASE_RADIUS * 1.08, TREE_HEIGHT + 0.6, 20, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
      this.pointerCone = new THREE.Mesh(coneGeo, coneMat);
      this.pointerCone.position.set(0, TREE_BOTTOM_Y + TREE_HEIGHT * 0.5, 0);
      this.scene.add(this.pointerCone);
    }

    _initControlsAndEvents() {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.055;
      this.controls.enablePan = false;
      this.controls.minDistance = 9.0;
      this.controls.maxDistance = 30.0;
      this.controls.minPolarAngle = 0.42;
      this.controls.maxPolarAngle = Math.PI * 0.56;
      this.controls.target.set(0, 0.35, 0);
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.48;
      this.controls.enabled = false; // Enabled after convergence starts

      // Cancel camera focus animation if user manually interacts
      this.controls.addEventListener('start', () => {
        this.cameraFocus = null;
      });

      const dom = this.renderer.domElement;
      let downX = 0;
      let downY = 0;
      let downTime = 0;
      let lastTapTime = 0;
      let lastTapX = 0;
      let lastTapY = 0;

      const updateNdc = (clientX, clientY) => {
        const rect = dom.getBoundingClientRect();
        this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      };

      dom.addEventListener('pointermove', (e) => {
        if (this.phase !== 'ready' || this.modalPaused) {
          this.pointerStrengthTarget = 0;
          return;
        }
        updateNdc(e.clientX, e.clientY);
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);

        // Hover highlight on ornaments & top star
        const hits = this.raycaster.intersectObjects(this.interactiveTargets, false);
        this.hoveredOrnamentIndex = -1;
        this.hoveredTopStar = false;
        if (hits.length > 0) {
          const ud = hits[0].object.userData;
          if (ud.kind === 'ornament') this.hoveredOrnamentIndex = ud.index;
          else if (ud.kind === 'topStar') this.hoveredTopStar = true;
          dom.style.cursor = 'pointer';
        } else {
          dom.style.cursor = 'grab';
        }

        // Stardust brush ripple against tree cone
        const coneHits = this.raycaster.intersectObject(this.pointerCone, false);
        if (coneHits.length > 0) {
          this.pointerWorldTarget.copy(coneHits[0].point);
          this.pointerStrengthTarget = 1.0;
        } else {
          this.pointerStrengthTarget = 0.0;
        }
      });

      dom.addEventListener('pointerleave', () => {
        this.pointerStrengthTarget = 0;
        this.hoveredOrnamentIndex = -1;
        this.hoveredTopStar = false;
      });

      dom.addEventListener('pointerdown', (e) => {
        downX = e.clientX;
        downY = e.clientY;
        downTime = performance.now();
        if (this.phase === 'ready' && !this.modalPaused) {
          dom.style.cursor = 'grabbing';
        }
      });

      dom.addEventListener('pointerup', (e) => {
        if (this.phase !== 'ready' || this.modalPaused) return;
        dom.style.cursor = 'grab';

        const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
        const elapsedMs = performance.now() - downTime;
        if (dist > 7 || elapsedMs > 450) return; // Was a drag, not a click

        updateNdc(e.clientX, e.clientY);
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        const hits = this.raycaster.intersectObjects(this.interactiveTargets, false);

        if (hits.length > 0) {
          const ud = hits[0].object.userData;
          if (ud.kind === 'ornament' && this.callbacks.onOrnamentClick) {
            this.callbacks.onOrnamentClick(ud.index);
            return;
          }
          if (ud.kind === 'topStar' && this.callbacks.onTopStarClick) {
            this.callbacks.onTopStarClick();
            return;
          }
        }

        // Detect double-tap / double-click on empty sky to launch golden firework
        const now = performance.now();
        if (now - lastTapTime < 340 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 36) {
          this.launchFireworkFromScreen(e.clientX, e.clientY);
          lastTapTime = 0;
        } else {
          lastTapTime = now;
          lastTapX = e.clientX;
          lastTapY = e.clientY;
        }
      });

      this._onResize = () => {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        const pr = Math.min(window.devicePixelRatio || 1, 2);
        this.renderer.setPixelRatio(pr);
        if (this.useComposer) {
          this.composer.setSize(w, h);
          if (this.bloomPass) this.bloomPass.resolution.set(w, h);
        }
        this.treeMaterial.uniforms.uPixelRatio.value = pr;
        this.groundMaterial.uniforms.uPixelRatio.value = pr;
        this.snowMaterial.uniforms.uPixelRatio.value = pr;
        this.starfieldMat.uniforms.uPixelRatio.value = pr;
        this.updateCameraFraming(false);
      };
      window.addEventListener('resize', this._onResize);
    }

    updateCameraFraming(immediate) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const aspect = w / Math.max(h, 1);

      let targetDist = 17.6;
      if (aspect < 0.72) {
        targetDist = 23.8;
      } else if (aspect < 1.0) {
        targetDist = 21.0;
      } else if (aspect > 1.75) {
        targetDist = 16.8;
      }

      if (immediate) {
        const dir = this.camera.position.clone().sub(this.controls.target).normalize();
        if (dir.lengthSq() < 0.001) dir.set(0, 0.1, 1).normalize();
        this.camera.position.copy(this.controls.target).addScaledVector(dir, targetDist);
      }
    }

    startConvergence() {
      if (this.phase !== 'intro') return;
      this.phase = 'converging';
      this.assembleStartTime = this.elapsed;
      this.controls.enabled = true;
    }

    setModalPaused(paused) {
      this.modalPaused = Boolean(paused);
      if (this.controls) {
        this.controls.autoRotateSpeed = paused ? 0.16 : 0.48;
      }
    }

    markOrnamentLit(index) {
      const entry = this.ornamentEntries[index];
      if (!entry) return;
      const wasLit = entry.lit;
      entry.lit = true;
      entry.pulseBoost = 1.0;

      // Transform into radiant emerald-gold starlight
      entry.crystalMat.color.setHex(0xeafff4);
      entry.crystalMat.emissive.setHex(0x4be3a2);
      entry.crystalMat.emissiveIntensity = 1.65;
      entry.ringMat.color.setHex(0x88f5c7);
      entry.haloMat.map = this.glowTexEmerald;
      entry.haloMat.color.setHex(0xbaffdf);
      entry.haloMat.needsUpdate = true;

      // Spawn golden meteor burst + comet rising into Top Star
      this._spawnBurst(entry.basePos, wasLit ? 45 : 95, 0xf7d588, 0x56e8ab);
      this._spawnCometToTopStar(entry.basePos);
    }

    triggerAllLitClimax() {
      this.climaxActive = true;
      this.climaxWave = 0.0;
      this.topStarLight.intensity = 4.2;

      // Launch 3 celebratory golden sky fireworks staggered cleanly
      const spots = [
        new THREE.Vector3(-4.6, 5.2, -3.5),
        new THREE.Vector3(4.8, 5.8, -2.8),
        new THREE.Vector3(0.4, 7.6, -4.2),
      ];
      spots.forEach((pt, idx) => {
        window.setTimeout(() => {
          this._spawnFireworkAt(pt);
          if (this.callbacks.onFireworkExplode) this.callbacks.onFireworkExplode();
        }, idx * 420);
      });
    }

    focusOrnament(index) {
      const entry = this.ornamentEntries[index];
      if (!entry) return;
      entry.pulseBoost = 1.35;

      const offset = this.camera.position.clone().sub(this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      // Desired camera azimuth directly facing the ornament's outward radial vector
      const targetTheta = Math.atan2(entry.basePos.x, entry.basePos.z);

      // Compute shortest angular delta
      let delta = targetTheta - spherical.theta;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;

      const targetPhi = THREE.MathUtils.clamp(1.48 - (entry.heightNorm - 0.5) * 0.25, 0.95, 1.62);

      this.cameraFocus = {
        startTime: this.elapsed,
        duration: 0.92,
        startTheta: spherical.theta,
        endTheta: spherical.theta + delta,
        startPhi: spherical.phi,
        endPhi: targetPhi,
        radius: spherical.radius,
      };
    }

    launchFireworkFromScreen(clientX, clientY) {
      const dom = this.renderer.domElement;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const target = new THREE.Vector3();
      this.raycaster.ray.at(19.0, target);
      target.y = THREE.MathUtils.clamp(target.y, 1.2, 8.8);
      this._spawnFireworkAt(target);
      if (this.callbacks.onFireworkExplode) this.callbacks.onFireworkExplode();
    }

    launchRandomFirework() {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * (3.2 + Math.random() * 4.5);
      const y = 3.6 + Math.random() * 4.2;
      const z = -2.0 - Math.random() * 4.5;
      this._spawnFireworkAt(new THREE.Vector3(x, y, z));
      if (this.callbacks.onFireworkExplode) this.callbacks.onFireworkExplode();
    }

    _spawnBurst(origin, count, colorHexA, colorHexB) {
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const cA = new THREE.Color(colorHexA);
      const cB = new THREE.Color(colorHexB);
      const tmp = new THREE.Color();

      for (let i = 0; i < count; i++) {
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;

        const u = Math.random();
        const v = Math.random();
        const theta = u * 2 * Math.PI;
        const phi = Math.acos(2 * v - 1);
        const speed = 1.4 + Math.random() * 3.2;

        velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
        velocities[i * 3 + 1] = Math.cos(phi) * speed + 0.65;
        velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

        tmp.lerpColors(cA, cB, Math.random());
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size: 0.24,
        map: this.glowTexGold,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const points = new THREE.Points(geo, mat);
      this.scene.add(points);
      this.bursts.push({
        points,
        geo,
        mat,
        velocities,
        age: 0,
        maxAge: 1.55,
      });
    }

    _spawnCometToTopStar(startPos) {
      const targetPos = this.topStarGroup.position.clone();
      const spriteMat = new THREE.SpriteMaterial({
        map: this.starFlareTex,
        color: 0xfff0c2,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.copy(startPos);
      sprite.scale.set(0.85, 0.85, 1);
      this.scene.add(sprite);

      this.cometTrails.push({
        sprite,
        spriteMat,
        startPos: startPos.clone(),
        targetPos,
        age: 0,
        duration: 1.1,
      });
    }

    _spawnFireworkAt(targetPos) {
      const count = 155;
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);

      const palette = [
        new THREE.Color(0xfff4d4),
        new THREE.Color(0xf4c86a),
        new THREE.Color(0xe6a13b),
        new THREE.Color(0x52e0a5),
      ];

      for (let i = 0; i < count; i++) {
        positions[i * 3] = targetPos.x;
        positions[i * 3 + 1] = targetPos.y;
        positions[i * 3 + 2] = targetPos.z;

        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 2.4 + Math.random() * 4.4;

        velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
        velocities[i * 3 + 1] = Math.cos(phi) * speed;
        velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

        const col = palette[i % palette.length];
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size: 0.30,
        map: this.glowTexGold,
        vertexColors: true,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const points = new THREE.Points(geo, mat);
      this.scene.add(points);
      this.fireworks.push({
        points,
        geo,
        mat,
        velocities,
        age: 0,
        maxAge: 2.1,
      });
    }

    _updateParticlesAndEffects(dt) {
      // Update bursts
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        b.age += dt;
        const t = b.age / b.maxAge;
        if (t >= 1) {
          this.scene.remove(b.points);
          b.geo.dispose();
          b.mat.dispose();
          this.bursts.splice(i, 1);
          continue;
        }
        const posArr = b.geo.attributes.position.array;
        const vel = b.velocities;
        const drag = Math.pow(0.96, dt * 60);
        for (let j = 0; j < posArr.length; j += 3) {
          vel[j] *= drag;
          vel[j + 1] = vel[j + 1] * drag - 1.8 * dt;
          vel[j + 2] *= drag;
          posArr[j] += vel[j] * dt;
          posArr[j + 1] += vel[j + 1] * dt;
          posArr[j + 2] += vel[j + 2] * dt;
        }
        b.geo.attributes.position.needsUpdate = true;
        b.mat.opacity = Math.pow(1 - t, 1.5);
      }

      // Update comets flying from lit ornaments to Top Star
      for (let i = this.cometTrails.length - 1; i >= 0; i--) {
        const c = this.cometTrails[i];
        c.age += dt;
        const t = Math.min(1, c.age / c.duration);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const p = new THREE.Vector3().lerpVectors(c.startPos, c.targetPos, ease);
        // Spiral arc outward slightly while rising
        const swirlR = Math.sin(ease * Math.PI) * 1.1;
        const ang = ease * Math.PI * 2.5;
        p.x += Math.cos(ang) * swirlR;
        p.z += Math.sin(ang) * swirlR;
        c.sprite.position.copy(p);
        c.spriteMat.opacity = Math.sin(ease * Math.PI) * 0.95 + 0.1;

        if (t >= 1) {
          this._spawnBurst(c.targetPos, 40, 0xfff3cc, 0xf2c25d);
          this.scene.remove(c.sprite);
          c.spriteMat.dispose();
          this.cometTrails.splice(i, 1);
        }
      }

      // Update sky fireworks
      for (let i = this.fireworks.length - 1; i >= 0; i--) {
        const fw = this.fireworks[i];
        fw.age += dt;
        const t = fw.age / fw.maxAge;
        if (t >= 1) {
          this.scene.remove(fw.points);
          fw.geo.dispose();
          fw.mat.dispose();
          this.fireworks.splice(i, 1);
          continue;
        }
        const posArr = fw.geo.attributes.position.array;
        const vel = fw.velocities;
        const drag = Math.pow(0.972, dt * 60);
        for (let j = 0; j < posArr.length; j += 3) {
          vel[j] *= drag;
          vel[j + 1] = vel[j + 1] * drag - 2.25 * dt;
          vel[j + 2] *= drag;
          posArr[j] += vel[j] * dt;
          posArr[j + 1] += vel[j + 1] * dt;
          posArr[j + 2] += vel[j + 2] * dt;
        }
        fw.geo.attributes.position.needsUpdate = true;
        fw.mat.opacity = Math.pow(1 - t, 1.45) * (0.85 + 0.15 * Math.sin(this.elapsed * 24));
      }
    }

    _updateScreenMarkers() {
      if (!this.callbacks.onMarkersUpdate) return;
      if (this.phase !== 'ready') {
        this.callbacks.onMarkersUpdate([]);
        return;
      }

      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const camDirXZ = new THREE.Vector2(this.camera.position.x, this.camera.position.z).normalize();

      const results = this.ornamentEntries.map((entry) => {
        const worldPos = entry.group.position.clone();
        const proj = worldPos.clone().project(this.camera);
        const inFront = proj.z < 1.0 && proj.z > -1.0;

        // Determine if ornament faces camera hemisphere or is behind the tree trunk
        const ornDirXZ = new THREE.Vector2(worldPos.x, worldPos.z).normalize();
        const facingDot = camDirXZ.dot(ornDirXZ);

        return {
          index: entry.index,
          x: (proj.x * 0.5 + 0.5) * w,
          y: (-proj.y * 0.5 + 0.5) * h,
          visible: inFront && facingDot > -0.22,
          backSide: facingDot <= 0.08,
          lit: entry.lit,
          hovered: this.hoveredOrnamentIndex === entry.index,
        };
      });

      this.callbacks.onMarkersUpdate(results);
    }

    _animate() {
      this.rafId = requestAnimationFrame(this._animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      // Update uniforms
      this.treeMaterial.uniforms.uTime.value = this.elapsed;
      this.groundMaterial.uniforms.uTime.value = this.elapsed;
      this.snowMaterial.uniforms.uTime.value = this.elapsed;
      this.starfieldMat.uniforms.uTime.value = this.elapsed;

      // Smooth pointer ripple uniforms
      this.pointerWorldCurrent.lerp(this.pointerWorldTarget, Math.min(1, dt * 10));
      this.pointerStrengthCurrent += (this.pointerStrengthTarget - this.pointerStrengthCurrent) * Math.min(1, dt * 7);
      this.treeMaterial.uniforms.uPointerWorld.value.copy(this.pointerWorldCurrent);
      this.treeMaterial.uniforms.uPointerActive.value = this.pointerStrengthCurrent;

      // Convergence progression
      if (this.phase === 'converging') {
        const raw = Math.min(1, (this.elapsed - this.assembleStartTime) / this.assembleDuration);
        this.assembleProgress = raw;
        this.treeMaterial.uniforms.uAssemble.value = raw;
        this.groundMaterial.uniforms.uReveal.value = THREE.MathUtils.smoothstep(raw, 0.25, 0.92);
        this.coreLight.intensity = THREE.MathUtils.smoothstep(raw, 0.35, 1.0) * 2.1;

        const starReveal = THREE.MathUtils.smoothstep(raw, 0.72, 1.0);
        const easedStar = 1 - Math.pow(1 - starReveal, 3);
        this.topStarGroup.scale.setScalar(Math.max(0.001, easedStar));
        this.topStarLight.intensity = easedStar * 2.4;

        const ornReveal = THREE.MathUtils.smoothstep(raw, 0.62, 0.98);
        this.ornamentEntries.forEach((entry) => {
          entry.group.scale.setScalar(Math.max(0.001, ornReveal));
        });

        if (raw >= 1 && !this.assembleDoneNotified) {
          this.assembleDoneNotified = true;
          this.phase = 'ready';
          this._spawnBurst(this.topStarGroup.position, 85, 0xfff4d4, 0xf2bf57);
          if (this.callbacks.onConvergeComplete) {
            this.callbacks.onConvergeComplete();
          }
        }
      }

      // Climax golden wave sweeping up the tree
      if (this.climaxActive) {
        this.climaxWave += dt * 0.48;
        this.treeMaterial.uniforms.uClimaxWave.value = this.climaxWave;
        if (this.climaxWave > 1.35) {
          this.climaxActive = false;
          this.climaxWave = -0.3;
          this.treeMaterial.uniforms.uClimaxWave.value = -0.3;
        }
      }

      // Animate Top Star
      if (this.topStarGroup.scale.x > 0.05) {
        this.topStarMeshGroup.rotation.y = this.elapsed * 0.65;
        this.topStarRing.rotation.z = -this.elapsed * 0.45;
        const pulse = 1.0 + 0.1 * Math.sin(this.elapsed * 2.6) + (this.hoveredTopStar ? 0.22 : 0);
        this.topStarGlow.scale.set(2.85 * pulse, 2.85 * pulse, 1);
      }

      // Animate 5 Easter Egg Ornaments
      this.ornamentEntries.forEach((entry) => {
        if (entry.group.scale.x <= 0.05) return;
        const floatY = Math.sin(this.elapsed * 1.8 + entry.index * 1.3) * 0.08;
        entry.group.position.y = entry.basePos.y + floatY;
        entry.crystal.rotation.y = this.elapsed * 1.1 + entry.index;
        entry.ring.rotation.z = this.elapsed * 0.95 * (entry.index % 2 === 0 ? 1 : -1);

        entry.pulseBoost = Math.max(0, entry.pulseBoost - dt * 1.35);
        const isHov = this.hoveredOrnamentIndex === entry.index;
        const breath = 1.0 + 0.14 * Math.sin(this.elapsed * 2.8 + entry.index);
        const scale = (1.28 * breath) + (isHov ? 0.45 : 0) + entry.pulseBoost * 0.8;
        entry.halo.scale.set(scale, scale, 1);
      });

      // Smooth camera focus tween
      if (this.cameraFocus) {
        const cf = this.cameraFocus;
        const t = Math.min(1, (this.elapsed - cf.startTime) / cf.duration);
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const theta = THREE.MathUtils.lerp(cf.startTheta, cf.endTheta, ease);
        const phi = THREE.MathUtils.lerp(cf.startPhi, cf.endPhi, ease);
        const sph = new THREE.Spherical(cf.radius, phi, theta);
        const pos = new THREE.Vector3().setFromSpherical(sph).add(this.controls.target);
        this.camera.position.copy(pos);
        this.camera.lookAt(this.controls.target);
        if (t >= 1) {
          this.cameraFocus = null;
        }
      } else if (this.phase !== 'intro') {
        this.controls.update();
      } else {
        // Gentle orbital drift behind the opening invitation
        const introAngle = this.elapsed * 0.07;
        const dist = this.camera.position.distanceTo(this.controls.target);
        this.camera.position.set(
          Math.sin(introAngle) * dist,
          1.8 + Math.sin(this.elapsed * 0.25) * 0.4,
          Math.cos(introAngle) * dist
        );
        this.camera.lookAt(this.controls.target);
      }

      this._updateParticlesAndEffects(dt);
      this._updateScreenMarkers();

      if (this.useComposer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }

  window.TreeScene = TreeScene;
})();
