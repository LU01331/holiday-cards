/**
 * UI State Controller: Connects CARD_CONFIG, CardAudio, and TreeScene
 */
(function () {
  'use strict';

  function formatTemplate(str, vars) {
    if (!str) return '';
    return String(str).replace(/\{(\w+)\}/g, (_, key) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : ''
    );
  }

  function initApp() {
    const config = window.CARD_CONFIG;
    if (!config || !window.THREE || !window.TreeScene || !window.CardAudio) {
      return;
    }

    const ornaments = Array.isArray(config.ornaments) ? config.ornaments : [];
    const totalOrnaments = ornaments.length;
    const litSet = new Set();
    let allLitCelebrated = false;
    let activeOrnamentIndex = -1;

    const isCoarsePointer =
      window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

    // DOM Elements
    const elWebgl = document.getElementById('webgl-container');
    const elMarkersLayer = document.getElementById('ornament-markers-layer');
    const elIntroOverlay = document.getElementById('intro-overlay');
    const elHudLayer = document.getElementById('hud-layer');

    const elBtnIgnite = document.getElementById('btn-ignite');
    const elBtnFirework = document.getElementById('btn-firework');
    const elBtnMusic = document.getElementById('btn-music');
    const elBtnMusicLabel = document.getElementById('btn-music-label');
    const elBtnProgress = document.getElementById('btn-progress');
    const elProgressDots = document.getElementById('progress-dots');
    const elProgressCount = document.getElementById('progress-count');
    const elBtnOpenLetter = document.getElementById('btn-open-letter');
    const elLetterPsBadge = document.getElementById('letter-ps-badge');

    const elAllLitToast = document.getElementById('all-lit-toast');
    const elBtnToastOpen = document.getElementById('btn-toast-open');
    const elBtnToastClose = document.getElementById('btn-toast-close');

    const elOrnamentModal = document.getElementById('ornament-modal');
    const elOrnamentTag = document.getElementById('ornament-tag');
    const elOrnamentStep = document.getElementById('ornament-progress-tag');
    const elOrnamentImageWrap = document.getElementById('ornament-image-wrap');
    const elOrnamentImage = document.getElementById('ornament-image');
    const elOrnamentTitle = document.getElementById('ornament-title');
    const elOrnamentContent = document.getElementById('ornament-content');
    const elBtnOrnamentNext = document.getElementById('btn-ornament-next');

    const elLetterModal = document.getElementById('letter-modal');
    const elLetterSalutation = document.getElementById('letter-salutation');
    const elLetterParagraphs = document.getElementById('letter-paragraphs');
    const elLetterPsBox = document.getElementById('letter-ps-box');
    const elLetterPsLocked = document.getElementById('letter-ps-locked');
    const elLetterPsLockedText = document.getElementById('letter-ps-locked-text');
    const elBtnPsFind = document.getElementById('btn-ps-find');
    const elLetterPsUnlocked = document.getElementById('letter-ps-unlocked');
    const elLetterPsLabel = document.getElementById('letter-ps-label');
    const elLetterPsContent = document.getElementById('letter-ps-content');
    const elLetterClosing = document.getElementById('letter-closing');
    const elLetterSender = document.getElementById('letter-sender');
    const elLetterDate = document.getElementById('letter-date');

    const baseVars = {
      recipient: config.recipientName || '老友',
      sender: config.senderName || '你的朋友',
      total: totalOrnaments,
    };

    // Populate static text from CARD_CONFIG
    document.title = formatTemplate(config.pageTitle, baseVars);
    document.getElementById('intro-badge').textContent = config.intro.badge;
    document.getElementById('intro-greeting').textContent = formatTemplate(config.intro.greeting, baseVars);
    document.getElementById('intro-subtitle').textContent = formatTemplate(config.intro.subtitle, baseVars);
    document.getElementById('btn-ignite-text').textContent = config.intro.buttonText;
    document.getElementById('intro-hint').textContent = config.intro.hintText;

    document.getElementById('hud-top-tag').textContent = formatTemplate(config.hud.topTag, baseVars);
    document.getElementById('progress-label').textContent = config.hud.progressLabel;
    document.getElementById('btn-letter-text').textContent = config.hud.letterButtonText;
    const elHudHint = document.getElementById('hud-hint');
    function updateHintText() {
      const mobileView = isCoarsePointer || window.innerWidth < 768;
      elHudHint.textContent = mobileView ? config.hud.hintMobile : config.hud.hintDesktop;
    }
    updateHintText();
    window.addEventListener('resize', updateHintText);

    document.getElementById('toast-title').textContent = config.allLitBanner.title;
    document.getElementById('toast-subtitle').textContent = config.allLitBanner.subtitle;
    elBtnToastOpen.textContent = config.allLitBanner.buttonText;

    // Populate Letter Modal content
    elLetterSalutation.textContent = formatTemplate(config.letter.salutation, baseVars);
    elLetterParagraphs.innerHTML = '';
    (config.letter.paragraphs || []).forEach((para) => {
      const p = document.createElement('p');
      p.textContent = formatTemplate(para, baseVars);
      elLetterParagraphs.appendChild(p);
    });
    elBtnPsFind.textContent = config.letter.psFindButtonText;
    elLetterPsLabel.textContent = config.letter.psUnlockedLabel;
    elLetterPsContent.textContent = formatTemplate(config.letter.psUnlockedContent, baseVars);
    elLetterClosing.textContent = config.letter.closing;
    elLetterSender.textContent = config.senderName;
    elLetterDate.textContent = config.dateText;

    // Build Progress Dots
    const dotElements = [];
    elProgressDots.innerHTML = '';
    for (let i = 0; i < totalOrnaments; i++) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      elProgressDots.appendChild(dot);
      dotElements.push(dot);
    }

    // Build Projected 3D Ornament Floating Marker Buttons
    const markerButtons = ornaments.map((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ornament-marker is-hidden';
      btn.dataset.ornamentIndex = String(idx);
      const num = String(idx + 1).padStart(2, '0');
      btn.innerHTML = `<span class="marker-glyph">✦</span><span class="marker-text">${num}</span>`;
      btn.title = item.tag || `星语 ${num}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openOrnament(idx);
      });
      elMarkersLayer.appendChild(btn);
      return btn;
    });

    // Audio & 3D Scene Instances
    const audio = new window.CardAudio(config.audio);

    const scene = new window.TreeScene(elWebgl, config, {
      onConvergeComplete: () => {
        elHudLayer.classList.remove('is-hidden');
        elHudLayer.classList.add('is-fading-in');
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            elHudLayer.classList.remove('is-fading-in');
          });
        });
      },
      onOrnamentClick: (index) => {
        openOrnament(index);
      },
      onTopStarClick: () => {
        openLetter();
      },
      onFireworkExplode: () => {
        audio.playFirework();
      },
      onMarkersUpdate: (states) => {
        if (!states || states.length === 0) {
          markerButtons.forEach((b) => b.classList.add('is-hidden'));
          return;
        }
        const modalOpen =
          !elOrnamentModal.classList.contains('is-hidden') ||
          !elLetterModal.classList.contains('is-hidden');

        states.forEach((st) => {
          const btn = markerButtons[st.index];
          if (!btn) return;
          if (!st.visible || modalOpen) {
            btn.classList.add('is-hidden');
            return;
          }
          btn.classList.remove('is-hidden');
          btn.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          btn.classList.toggle('is-lit', st.lit);
          btn.classList.toggle('is-hovered', st.hovered);
          btn.classList.toggle('is-backside', st.backSide);
          const glyph = btn.querySelector('.marker-glyph');
          if (glyph) glyph.textContent = st.lit ? '✓' : '✦';
        });
      },
    });

    function getNextUnlitIndex(afterIndex) {
      for (let offset = 1; offset <= totalOrnaments; offset++) {
        const candidate = (afterIndex + offset + totalOrnaments) % totalOrnaments;
        if (!litSet.has(candidate)) return candidate;
      }
      return -1;
    }

    function updateProgressUI() {
      const count = litSet.size;
      const allLit = count >= totalOrnaments && totalOrnaments > 0;
      elProgressCount.textContent = `${count} / ${totalOrnaments}`;

      dotElements.forEach((dot, idx) => {
        dot.classList.toggle('is-lit', litSet.has(idx));
      });

      // Sync Hidden P.S. inside Main Letter Modal
      if (allLit) {
        elLetterPsBox.classList.remove('is-locked');
        elLetterPsBox.classList.add('is-unlocked');
        elLetterPsLocked.classList.add('is-hidden');
        elLetterPsUnlocked.classList.remove('is-hidden');
        elLetterPsBadge.classList.remove('is-hidden');
        elBtnOpenLetter.classList.add('has-ps-unlocked');
      } else {
        elLetterPsBox.classList.add('is-locked');
        elLetterPsBox.classList.remove('is-unlocked');
        elLetterPsLocked.classList.remove('is-hidden');
        elLetterPsUnlocked.classList.add('is-hidden');
        elLetterPsLockedText.textContent = formatTemplate(
          config.letter.psLockedText,
          Object.assign({}, baseVars, { count })
        );
      }
    }

    function updateMusicButtonUI() {
      const muted = audio.isMuted();
      elBtnMusic.classList.toggle('is-playing', !muted);
      elBtnMusic.setAttribute('aria-pressed', String(!muted));
      elBtnMusicLabel.textContent = muted ? '已静音' : '平安夜';
    }

    function openOrnament(index) {
      const item = ornaments[index];
      if (!item) return;

      activeOrnamentIndex = index;
      const newlyLit = !litSet.has(index);
      litSet.add(index);

      scene.markOrnamentLit(index);
      scene.focusOrnament(index);
      scene.setModalPaused(true);
      audio.playOrnament(index);

      elOrnamentTag.textContent = item.tag || `星语 ${index + 1}`;
      elOrnamentStep.textContent = `${index + 1} / ${totalOrnaments}`;
      elOrnamentTitle.textContent = formatTemplate(item.title, baseVars);
      elOrnamentContent.textContent = formatTemplate(item.content, baseVars);

      // Optional photo support
      const imgPath = (item.image || '').trim();
      if (imgPath) {
        elOrnamentImage.src = imgPath;
        elOrnamentImageWrap.classList.remove('is-hidden');
        elOrnamentImage.onerror = () => {
          elOrnamentImageWrap.classList.add('is-hidden');
        };
      } else {
        elOrnamentImageWrap.classList.add('is-hidden');
        elOrnamentImage.removeAttribute('src');
      }

      const nextUnlit = getNextUnlitIndex(index);
      if (nextUnlit === -1) {
        elBtnOrnamentNext.textContent = '开启圣诞信笺 ✦';
      } else {
        elBtnOrnamentNext.textContent = '寻下一颗星语 →';
      }

      updateProgressUI();
      elOrnamentModal.classList.remove('is-hidden');

      // Check if this ornament completed all 5!
      if (newlyLit && litSet.size >= totalOrnaments && !allLitCelebrated) {
        allLitCelebrated = true;
        window.setTimeout(() => {
          audio.playAllLit();
          scene.triggerAllLitClimax();
          elAllLitToast.classList.remove('is-hidden');
        }, 380);
      }
    }

    function closeOrnamentModal() {
      elOrnamentModal.classList.add('is-hidden');
      if (elLetterModal.classList.contains('is-hidden')) {
        scene.setModalPaused(false);
      }
    }

    function openLetter() {
      elOrnamentModal.classList.add('is-hidden');
      elAllLitToast.classList.add('is-hidden');
      updateProgressUI();
      elLetterModal.classList.remove('is-hidden');
      scene.setModalPaused(true);
      audio.playLetterOpen();
    }

    function closeLetterModal() {
      elLetterModal.classList.add('is-hidden');
      if (elOrnamentModal.classList.contains('is-hidden')) {
        scene.setModalPaused(false);
      }
    }

    // Event Bindings
    elBtnIgnite.addEventListener('click', () => {
      audio.unlockAndStart();
      audio.playConverge();
      updateMusicButtonUI();

      elIntroOverlay.classList.add('is-leaving');
      scene.startConvergence();
      window.setTimeout(() => {
        elIntroOverlay.classList.add('is-hidden');
      }, 950);
    });

    elBtnFirework.addEventListener('click', () => {
      scene.launchRandomFirework();
    });

    elBtnMusic.addEventListener('click', () => {
      audio.toggleMute();
      updateMusicButtonUI();
    });

    elBtnProgress.addEventListener('click', () => {
      const nextUnlit = getNextUnlitIndex(-1);
      if (nextUnlit !== -1) {
        scene.focusOrnament(nextUnlit);
      } else {
        openLetter();
      }
    });

    elBtnOpenLetter.addEventListener('click', () => {
      openLetter();
    });

    elBtnToastOpen.addEventListener('click', () => {
      openLetter();
    });

    elBtnToastClose.addEventListener('click', () => {
      elAllLitToast.classList.add('is-hidden');
    });

    elBtnOrnamentNext.addEventListener('click', () => {
      const nextUnlit = getNextUnlitIndex(activeOrnamentIndex);
      closeOrnamentModal();
      if (nextUnlit !== -1) {
        scene.focusOrnament(nextUnlit);
      } else {
        openLetter();
      }
    });

    elBtnPsFind.addEventListener('click', () => {
      const nextUnlit = getNextUnlitIndex(-1);
      closeLetterModal();
      if (nextUnlit !== -1) {
        scene.focusOrnament(nextUnlit);
      }
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close="ornament"]').forEach((btn) => {
      btn.addEventListener('click', closeOrnamentModal);
    });
    document.querySelectorAll('[data-close="letter"]').forEach((btn) => {
      btn.addEventListener('click', closeLetterModal);
    });

    elOrnamentModal.addEventListener('click', (e) => {
      if (e.target === elOrnamentModal) closeOrnamentModal();
    });
    elLetterModal.addEventListener('click', (e) => {
      if (e.target === elLetterModal) closeLetterModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!elOrnamentModal.classList.contains('is-hidden')) closeOrnamentModal();
        if (!elLetterModal.classList.contains('is-hidden')) closeLetterModal();
      }
    });

    updateProgressUI();
    updateMusicButtonUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
