(function () {
  'use strict';

  const { parseTocflMarkdown, renderInlineMarkdown } = window.TocflParser;

  const STORAGE_KEY = 'tocfl_reader_progress_v1';
  const PREFS_KEY = 'tocfl_reader_prefs_v1';
  const CUSTOM_LESSONS_KEY = 'tocfl_custom_lessons_v1';

  const savedPrefs = loadJson(PREFS_KEY, {});

  const state = {
    files: [], // [{ fileName, doc, isCustom }]
    activeFileIndex: 0,
    activeUnitIndex: 0,
    paragraphVisible: false,
    quizTextVisible: false,
    answers: loadJson(STORAGE_KEY, {}),
    deferredInstallPrompt: null,
    speech: {
      supported: 'speechSynthesis' in window,
      voices: [],
      selectedVoiceURI: typeof savedPrefs.selectedVoiceURI === 'string' ? savedPrefs.selectedVoiceURI : '',
      rate:
        typeof savedPrefs.rate === 'number' && !Number.isNaN(savedPrefs.rate)
          ? Math.min(2.0, Math.max(0.1, savedPrefs.rate))
          : 0.8,
      speakingSentenceIndex: -1,
      speakingKey: '',
      playingAll: false,
      activeUtterance: null,
      seq: 0,
    },
  };

  // DOM references
  const els = {};

  function cacheDom() {
    els.fileInput = document.getElementById('fileInput');
    els.openFileBtn = document.getElementById('openFileBtn');
    els.pasteMdBtn = document.getElementById('pasteMdBtn');
    els.installAppBtn = document.getElementById('installAppBtn');
    els.voiceSelect = document.getElementById('voiceSelect');
    els.voiceHelpBtn = document.getElementById('voiceHelpBtn');
    els.speedSlider = document.getElementById('speedSlider');
    els.speedValue = document.getElementById('speedValue');
    els.mobileMenuBtn = document.getElementById('mobileMenuBtn');
    els.audioToolbar = document.getElementById('audioToolbar');
    els.unitDrawer = document.getElementById('unitDrawer');
    els.drawerCloseBtn = document.getElementById('drawerCloseBtn');
    els.drawerBackdrop = document.getElementById('drawerBackdrop');
    els.brandSub = document.getElementById('brandSub');
    els.dropOverlay = document.getElementById('dropOverlay');
    els.appLayout = document.getElementById('appLayout');
    els.emptyState = document.getElementById('emptyState');
    els.emptyOpenBtn = document.getElementById('emptyOpenBtn');
    els.emptyPasteBtn = document.getElementById('emptyPasteBtn');
    els.fileSwitcherWrap = document.getElementById('fileSwitcherWrap');
    els.fileSwitcher = document.getElementById('fileSwitcher');
    els.progressLabel = document.getElementById('progressLabel');
    els.progressPercent = document.getElementById('progressPercent');
    els.progressFill = document.getElementById('progressFill');
    els.unitList = document.getElementById('unitList');
    els.mainPanel = document.getElementById('mainPanel');
    els.resetAllBtn = document.getElementById('resetAllBtn');
    els.removeCustomFileBtn = document.getElementById('removeCustomFileBtn');
    // Help modal
    els.helpModal = document.getElementById('helpModal');
    els.helpCloseBtn = document.getElementById('helpCloseBtn');
    els.helpDoneBtn = document.getElementById('helpDoneBtn');
    // Paste modal
    els.pasteModal = document.getElementById('pasteModal');
    els.pasteNameInput = document.getElementById('pasteNameInput');
    els.pasteTextInput = document.getElementById('pasteTextInput');
    els.pasteCloseBtn = document.getElementById('pasteCloseBtn');
    els.pasteCancelBtn = document.getElementById('pasteCancelBtn');
    els.pasteLoadBtn = document.getElementById('pasteLoadBtn');
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function saveAnswers() {
    saveJson(STORAGE_KEY, state.answers);
  }

  function savePrefs() {
    const activeFile = getActiveFile();
    saveJson(PREFS_KEY, {
      rate: state.speech.rate,
      selectedVoiceURI: state.speech.selectedVoiceURI,
      activeFileName: activeFile ? activeFile.fileName : '',
      activeUnitIndex: state.activeUnitIndex,
    });
  }

  function loadCustomLessons() {
    const list = loadJson(CUSTOM_LESSONS_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveCustomLesson(fileName, content) {
    const list = loadCustomLessons().filter((item) => item && item.fileName !== fileName);
    list.push({ fileName, content });
    saveJson(CUSTOM_LESSONS_KEY, list);
  }

  function deleteCustomLesson(fileName) {
    const list = loadCustomLessons().filter((item) => item && item.fileName !== fileName);
    saveJson(CUSTOM_LESSONS_KEY, list);
  }

  function getActiveFile() {
    return state.files[state.activeFileIndex] || null;
  }

  function getActiveUnit() {
    const file = getActiveFile();
    if (!file) return null;
    return file.doc.units[state.activeUnitIndex] || null;
  }

  function getUnitAnswers(fileName, unitId) {
    if (!state.answers[fileName]) state.answers[fileName] = {};
    if (!state.answers[fileName][unitId]) state.answers[fileName][unitId] = {};
    return state.answers[fileName][unitId];
  }

  function isCorrectAnswer(question, selectedLetters) {
    if (!question.answers.length) return true;
    if (selectedLetters.length !== question.answers.length) return false;
    const sortedSel = [...selectedLetters].sort().join(',');
    const sortedAns = [...question.answers].sort().join(',');
    return sortedSel === sortedAns;
  }

  function getUnitStats(fileName, unit) {
    const unitAns = getUnitAnswers(fileName, unit.id);
    const total = unit.questions.length;
    let answered = 0;
    let correct = 0;
    for (const q of unit.questions) {
      const rec = unitAns[q.number];
      if (rec && rec.submitted) {
        answered++;
        if (isCorrectAnswer(q, rec.selected || [])) correct++;
      }
    }
    const completed = total === 0 || answered === total;
    return { total, answered, correct, completed };
  }

  /* ==================== Mobile Drawer, Audio Tray & Modal ==================== */

  function openDrawer() {
    if (!els.unitDrawer) return;
    els.unitDrawer.classList.add('open');
    els.drawerBackdrop.classList.add('visible');
    els.drawerBackdrop.setAttribute('aria-hidden', 'false');
    document.body.classList.add('drawer-open');
    if (els.mobileMenuBtn) els.mobileMenuBtn.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    if (!els.unitDrawer) return;
    els.unitDrawer.classList.remove('open');
    els.drawerBackdrop.classList.remove('visible');
    els.drawerBackdrop.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('drawer-open');
    if (els.mobileMenuBtn) els.mobileMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function openHelpModal() {
    closeDrawer();
    els.helpModal.classList.add('visible');
    els.helpModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  function closeHelpModal() {
    els.helpModal.classList.remove('visible');
    els.helpModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  function openPasteModal() {
    closeDrawer();
    els.pasteNameInput.value = '';
    els.pasteTextInput.value = '';
    els.pasteModal.classList.add('visible');
    els.pasteModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    setTimeout(() => els.pasteTextInput.focus(), 60);
  }

  function closePasteModal() {
    els.pasteModal.classList.remove('visible');
    els.pasteModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  /* ==================== Speech Synthesis (Traditional Chinese Only) ==================== */

  function isTraditionalChineseVoice(voice) {
    const lang = (voice.lang || '').toLowerCase().replace(/_/g, '-');
    const name = (voice.name || '').toLowerCase();

    // Exclude Simplified Chinese and Cantonese (Hong Kong)
    if (
      /^zh-(cn|hans|sg|hk|mo|yue)\b/.test(lang) ||
      /\bcantonese\b|粵語|廣東話|hong\s*kong|香港/.test(name)
    ) {
      return false;
    }

    // Include Taiwan Mandarin / Traditional Chinese locale tags
    if (lang === 'zh-tw' || lang === 'zh-hant-tw' || lang === 'zh-hant') {
      return true;
    }

    // Include generic "zh" voices only if clearly named as Taiwan / Traditional Chinese
    if (
      lang === 'zh' &&
      /taiwan|台灣|臺灣|國語|meijia|美佳|hsiaochen|hsiaoyu|yunjhe|yating|hanhan|zhiwei/.test(name)
    ) {
      return true;
    }

    return false;
  }

  function loadVoices() {
    if (!state.speech.supported) {
      els.voiceSelect.innerHTML = '<option value="">TTS unsupported</option>';
      els.voiceSelect.disabled = true;
      return;
    }

    const allVoices = window.speechSynthesis.getVoices() || [];
    const twVoices = allVoices
      .filter(isTraditionalChineseVoice)
      .sort((a, b) => voiceScore(b) - voiceScore(a));
    state.speech.voices = twVoices;

    if (!twVoices.length) {
      state.speech.selectedVoiceURI = '';
      els.voiceSelect.innerHTML = '<option value="">繁體中文 (zh-TW)</option>';
      return;
    }

    const stillExists = twVoices.some((v) => v.voiceURI === state.speech.selectedVoiceURI);
    if (!stillExists) {
      state.speech.selectedVoiceURI = twVoices[0].voiceURI;
    }

    els.voiceSelect.innerHTML = '';
    for (const v of twVoices) {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = `${v.name} (${v.lang})`;
      if (v.voiceURI === state.speech.selectedVoiceURI) opt.selected = true;
      els.voiceSelect.appendChild(opt);
    }
  }

  function voiceScore(voice) {
    const lang = (voice.lang || '').toLowerCase().replace(/_/g, '-');
    const name = (voice.name || '').toLowerCase();
    let score = 0;
    if (lang === 'zh-tw' || lang === 'zh-hant-tw') score += 100;
    else if (lang === 'zh-hant') score += 85;
    else score += 50;
    if (name.includes('natural') || name.includes('online') || name.includes('google') || name.includes('enhanced') || name.includes('premium')) score += 15;
    if (name.includes('taiwan') || name.includes('hsiaochen') || name.includes('yunjhe') || name.includes('meijia') || name.includes('美佳') || name.includes('yating')) score += 12;
    return score;
  }

  function getSelectedVoice() {
    if (!state.speech.voices.length && state.speech.supported) {
      loadVoices();
    }
    return state.speech.voices.find((v) => v.voiceURI === state.speech.selectedVoiceURI) || null;
  }

  function stopSpeaking() {
    state.speech.seq++;
    state.speech.playingAll = false;
    state.speech.speakingSentenceIndex = -1;
    state.speech.speakingKey = '';
    state.speech.activeUtterance = null;
    if (state.speech.supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser-specific cancel errors
      }
    }
    updateSpeakingHighlight();
  }

  /**
   * Speaks text synchronously inside the user gesture so iOS Safari and Android Chrome
   * never block playback due to lost activation context.
   */
  function speakText(text, onEnd, onError) {
    if (!state.speech.supported || !text) return;
    const seq = ++state.speech.seq;

    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch {
      // Continue attempting speech
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = getSelectedVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'zh-TW';
    }
    utterance.rate = state.speech.rate;
    utterance.pitch = 1.0;

    state.speech.activeUtterance = utterance;

    utterance.onend = () => {
      if (state.speech.seq !== seq) return;
      state.speech.activeUtterance = null;
      if (onEnd) onEnd();
    };
    utterance.onerror = () => {
      if (state.speech.seq !== seq) return;
      state.speech.activeUtterance = null;
      if (onError) onError();
    };

    window.speechSynthesis.speak(utterance);
  }

  function handleSentenceClick(index) {
    const unit = getActiveUnit();
    if (!unit || !unit.sentences[index]) return;

    if (state.speech.speakingSentenceIndex === index && !state.speech.playingAll) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    state.speech.speakingSentenceIndex = index;
    state.speech.speakingKey = `sent-${index}`;
    updateSpeakingHighlight();

    speakText(
      unit.sentences[index],
      () => {
        state.speech.speakingSentenceIndex = -1;
        state.speech.speakingKey = '';
        updateSpeakingHighlight();
      },
      () => {
        state.speech.speakingSentenceIndex = -1;
        state.speech.speakingKey = '';
        updateSpeakingHighlight();
      }
    );
  }

  function handleSpeakItem(key, text) {
    if (!text) return;

    if (state.speech.speakingKey === key && !state.speech.playingAll) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    state.speech.speakingKey = key;
    updateSpeakingHighlight();

    speakText(
      text,
      () => {
        state.speech.speakingKey = '';
        updateSpeakingHighlight();
      },
      () => {
        state.speech.speakingKey = '';
        updateSpeakingHighlight();
      }
    );
  }

  function handlePlayAll() {
    const unit = getActiveUnit();
    if (!unit || !unit.sentences.length) return;

    if (state.speech.playingAll) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    state.speech.playingAll = true;

    const speakNext = (idx) => {
      if (!state.speech.playingAll || idx >= unit.sentences.length) {
        stopSpeaking();
        return;
      }
      state.speech.speakingSentenceIndex = idx;
      state.speech.speakingKey = `sent-${idx}`;
      updateSpeakingHighlight();
      speakText(
        unit.sentences[idx],
        () => speakNext(idx + 1),
        () => stopSpeaking()
      );
    };

    speakNext(0);
  }

  function speakVocabWord(rawWord) {
    const clean = String(rawWord || '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .split('/')[0]
      .trim();
    if (!clean) return;
    stopSpeaking();
    speakText(clean);
  }

  function updateSpeakingHighlight() {
    const lines = els.mainPanel.querySelectorAll('.sentence-line');
    lines.forEach((btn, idx) => {
      const isActive = idx === state.speech.speakingSentenceIndex;
      btn.classList.toggle('speaking', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    const speakables = els.mainPanel.querySelectorAll('[data-speak-key]');
    speakables.forEach((el) => {
      const isActive = el.getAttribute('data-speak-key') === state.speech.speakingKey;
      el.classList.toggle('speaking', isActive);
      el.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    const playAllBtn = document.getElementById('playAllBtn');
    if (playAllBtn) {
      playAllBtn.textContent = state.speech.playingAll ? '⏹ Stop' : '▶ Read All';
    }
  }

  function updateSpeedDisplay() {
    const formatted = `${state.speech.rate.toFixed(1)}x`;
    els.speedSlider.value = state.speech.rate.toFixed(1);
    els.speedValue.textContent = formatted;
  }

  /* ==================== File Loading ==================== */

  function addOrSwitchMarkdownFile(fileName, content, options = {}) {
    const { switchToIt = true, isCustom = false, persistCustom = false, silent = false } = options;
    const doc = parseTocflMarkdown(content, fileName);
    if (!doc.units.length) {
      if (!silent) {
        alert(`Could not find any reading units or questions in "${fileName}".`);
      }
      return false;
    }

    if (isCustom && persistCustom) {
      saveCustomLesson(fileName, content);
    }

    const existingIdx = state.files.findIndex((f) => f.fileName === fileName);
    if (existingIdx >= 0) {
      state.files[existingIdx] = { fileName, doc, isCustom: isCustom || state.files[existingIdx].isCustom };
      if (switchToIt) {
        state.activeFileIndex = existingIdx;
        state.activeUnitIndex = 0;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
      }
    } else {
      state.files.push({ fileName, doc, isCustom });
      if (switchToIt) {
        state.activeFileIndex = state.files.length - 1;
        state.activeUnitIndex = 0;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
      }
    }

    if (!silent) {
      stopSpeaking();
      savePrefs();
      renderAll();
    }
    return true;
  }

  async function handleFileList(fileList) {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;

    let loadedAny = false;
    for (let i = 0; i < picked.length; i++) {
      const f = picked[i];
      try {
        const text = await f.text();
        const ok = addOrSwitchMarkdownFile(f.name, text, {
          switchToIt: !loadedAny,
          isCustom: true,
          persistCustom: true,
        });
        if (ok) loadedAny = true;
      } catch {
        alert(`Could not read "${f.name}".`);
      }
    }

    if (loadedAny) {
      closeDrawer();
    }
  }

  async function loadInitialLessons() {
    let loadedFromServer = false;

    // When served over HTTP/HTTPS, load all lessons listed in lessons/manifest.json
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const manifestRes = await fetch('./lessons/manifest.json', { cache: 'no-cache' });
        if (manifestRes.ok) {
          const fileNames = await manifestRes.json();
          if (Array.isArray(fileNames) && fileNames.length) {
            const results = await Promise.all(
              fileNames.map(async (name) => {
                try {
                  const res = await fetch(`./lessons/${encodeURIComponent(name)}`, { cache: 'no-cache' });
                  if (!res.ok) return null;
                  return { fileName: name, content: await res.text() };
                } catch {
                  return null;
                }
              })
            );
            const valid = results.filter(Boolean);
            if (valid.length) {
              valid.forEach((item, idx) => {
                addOrSwitchMarkdownFile(item.fileName, item.content, {
                  switchToIt: idx === 0,
                  isCustom: false,
                  silent: true,
                });
              });
              loadedFromServer = true;
            }
          }
        }
      } catch {
        // Fall through to bundled lessons
      }
    }

    // Fallback (works directly via file:// or completely offline on first visit)
    if (!loadedFromServer && Array.isArray(window.TOCFL_DEFAULT_LESSONS) && window.TOCFL_DEFAULT_LESSONS.length) {
      window.TOCFL_DEFAULT_LESSONS.forEach((item, idx) => {
        addOrSwitchMarkdownFile(item.fileName, item.content, {
          switchToIt: idx === 0,
          isCustom: false,
          silent: true,
        });
      });
    }

    // Also restore any custom/pasted lessons saved on this device
    const customLessons = loadCustomLessons();
    customLessons.forEach((item) => {
      if (item && item.fileName && item.content) {
        addOrSwitchMarkdownFile(item.fileName, item.content, {
          switchToIt: false,
          isCustom: true,
          silent: true,
        });
      }
    });

    // Restore last opened lesson & unit
    if (state.files.length) {
      if (savedPrefs.activeFileName) {
        const idx = state.files.findIndex((f) => f.fileName === savedPrefs.activeFileName);
        if (idx >= 0) {
          state.activeFileIndex = idx;
          const unitCount = state.files[idx].doc.units.length;
          if (typeof savedPrefs.activeUnitIndex === 'number' && savedPrefs.activeUnitIndex >= 0 && savedPrefs.activeUnitIndex < unitCount) {
            state.activeUnitIndex = savedPrefs.activeUnitIndex;
          }
        }
      }
    }

    renderAll();
  }

  /* ==================== Rendering ==================== */

  function getLessonSummaryStats(activeFile) {
    const units = activeFile.doc.units;
    let completedUnits = 0;
    for (const u of units) {
      if (getUnitStats(activeFile.fileName, u).completed) completedUnits++;
    }
    const pct = units.length ? Math.round((completedUnits / units.length) * 100) : 0;
    return { completedUnits, totalUnits: units.length, pct };
  }

  function renderAll() {
    const activeFile = getActiveFile();

    if (!activeFile) {
      els.appLayout.style.display = 'none';
      els.emptyState.style.display = 'block';
      els.brandSub.textContent = 'Open or paste a .md lesson to begin';
      return;
    }

    els.emptyState.style.display = 'none';
    els.appLayout.style.display = 'grid';
    els.brandSub.textContent = activeFile.doc.docTitle;

    renderSidebar(activeFile);
    renderMainUnit(activeFile);
  }

  function renderSidebar(activeFile) {
    if (state.files.length > 1) {
      els.fileSwitcherWrap.style.display = 'block';
      els.fileSwitcher.innerHTML = '';
      state.files.forEach((f, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${f.isCustom ? '★ ' : ''}${f.doc.docTitle || f.fileName}`;
        if (idx === state.activeFileIndex) opt.selected = true;
        els.fileSwitcher.appendChild(opt);
      });
    } else {
      els.fileSwitcherWrap.style.display = 'none';
    }

    if (els.removeCustomFileBtn) {
      els.removeCustomFileBtn.style.display = activeFile.isCustom ? 'inline-flex' : 'none';
    }

    const { completedUnits, totalUnits, pct } = getLessonSummaryStats(activeFile);
    els.progressLabel.textContent = `Units Completed: ${completedUnits} / ${totalUnits}`;
    els.progressPercent.textContent = `${pct}%`;
    els.progressFill.style.width = `${pct}%`;

    els.unitList.innerHTML = '';
    activeFile.doc.units.forEach((unit, idx) => {
      const li = document.createElement('li');
      const stats = getUnitStats(activeFile.fileName, unit);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'unit-nav-btn' + (idx === state.activeUnitIndex ? ' active' : '');
      btn.addEventListener('click', () => {
        stopSpeaking();
        state.activeUnitIndex = idx;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
        savePrefs();
        closeDrawer();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      const mainDiv = document.createElement('div');
      mainDiv.className = 'unit-nav-main';
      mainDiv.innerHTML = `
        <div class="unit-nav-label">${escapeHtml(unit.label)}</div>
        <div class="unit-nav-title">${escapeHtml(unit.title)}</div>
        ${unit.context ? `<div class="unit-nav-ctx">${escapeHtml(unit.context)}</div>` : ''}
      `;

      btn.appendChild(mainDiv);

      if (stats.total > 0) {
        if (stats.completed) {
          const pill = document.createElement('span');
          pill.className = 'unit-status done';
          pill.textContent = `✓ ${stats.correct}/${stats.total}`;
          btn.appendChild(pill);
        } else if (stats.answered > 0) {
          const pill = document.createElement('span');
          pill.className = 'unit-status partial';
          pill.textContent = `${stats.answered}/${stats.total}`;
          btn.appendChild(pill);
        }
      }

      li.appendChild(btn);
      els.unitList.appendChild(li);
    });
  }

  function renderMainUnit(activeFile) {
    const unit = getActiveUnit();
    if (!unit) return;

    const unitAns = getUnitAnswers(activeFile.fileName, unit.id);
    const stats = getUnitStats(activeFile.fileName, unit);
    const { completedUnits, totalUnits, pct } = getLessonSummaryStats(activeFile);

    els.mainPanel.innerHTML = '';

    // 0. Mobile Quick Lesson & Progress Strip
    const mobileStrip = document.createElement('div');
    mobileStrip.className = 'mobile-unit-strip';
    mobileStrip.innerHTML = `
      <button type="button" class="mobile-unit-strip-btn" id="mobileStripOpenBtn">
        <span aria-hidden="true">☰</span>
        <span class="mobile-unit-strip-text">${escapeHtml(unit.label)} of ${totalUnits} · ${escapeHtml(activeFile.doc.docTitle)}</span>
      </button>
      <span class="mobile-unit-strip-pct">${completedUnits}/${totalUnits} (${pct}%)</span>
    `;
    mobileStrip.querySelector('#mobileStripOpenBtn').addEventListener('click', openDrawer);
    els.mainPanel.appendChild(mobileStrip);

    // 1. Unit Header Card
    const headerCard = document.createElement('section');
    headerCard.className = 'unit-header-card';
    headerCard.innerHTML = `
      <div>
        <div class="unit-badges">
          <span class="badge">${escapeHtml(unit.label)}</span>
          ${unit.context ? `<span class="badge badge-neutral">${escapeHtml(unit.context)}</span>` : ''}
          <span class="badge badge-neutral">${unit.sentences.length} sentences</span>
        </div>
        <h2 class="unit-heading">${escapeHtml(unit.title)}</h2>
      </div>
      <div class="unit-actions">
        <button type="button" class="btn btn-ghost" id="resetUnitBtn" title="Clear answers for this unit">↺ Reset Unit</button>
      </div>
    `;
    els.mainPanel.appendChild(headerCard);

    headerCard.querySelector('#resetUnitBtn').addEventListener('click', () => {
      state.answers[activeFile.fileName][unit.id] = {};
      state.paragraphVisible = false;
      state.quizTextVisible = false;
      saveAnswers();
      renderAll();
    });

    // 2. Reading Paragraph Card (One clickable line per sentence; text hidden by default)
    const readingCard = document.createElement('section');
    readingCard.className = 'card';
    readingCard.innerHTML = `
      <div class="card-head">
        <div>
          <h3 class="card-title">📖 Reading Paragraph <span class="card-hint">${
            state.paragraphVisible
              ? 'Tap any sentence to hear it spoken'
              : 'Text hidden — tap a line to listen, or reveal text'
          }</span></h3>
        </div>
        <div class="card-head-actions">
          <button type="button" class="btn" id="toggleTextBtn" aria-pressed="${state.paragraphVisible ? 'true' : 'false'}">
            ${state.paragraphVisible ? '🙈 Hide Text' : '👁 Show Text'}
          </button>
          <button type="button" class="btn" id="playAllBtn">▶ Read All</button>
        </div>
      </div>
      <div class="sentence-list" id="sentenceList"></div>
      ${
        !state.speech.supported
          ? '<div class="tts-warning">Your browser does not support Web Speech synthesis. Try Chrome, Edge, or Safari.</div>'
          : ''
      }
    `;

    const sentenceListEl = readingCard.querySelector('#sentenceList');
    unit.sentences.forEach((sentence, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'sentence-line' +
        (idx === state.speech.speakingSentenceIndex ? ' speaking' : '') +
        (state.paragraphVisible ? '' : ' text-hidden');
      btn.setAttribute('aria-label', `Speak sentence ${idx + 1}`);
      btn.innerHTML = `
        <span class="sentence-num">${String(idx + 1).padStart(2, '0')}</span>
        ${
          state.paragraphVisible
            ? `<span class="sentence-text">${escapeHtml(sentence)}</span>`
            : `<span class="sentence-masked">Sentence ${idx + 1} · Tap to listen</span>`
        }
        <span class="speaker-icon" aria-hidden="true">🔊</span>
      `;
      btn.addEventListener('click', () => handleSentenceClick(idx));
      sentenceListEl.appendChild(btn);
    });

    readingCard.querySelector('#toggleTextBtn').addEventListener('click', () => {
      state.paragraphVisible = !state.paragraphVisible;
      renderMainUnit(activeFile);
    });
    readingCard.querySelector('#playAllBtn').addEventListener('click', handlePlayAll);
    els.mainPanel.appendChild(readingCard);

    // 3. Comprehension Questionnaire Card (Questions & options hidden by default, like the paragraph)
    if (unit.questions.length > 0) {
      const quizCard = document.createElement('section');
      quizCard.className = 'card';
      quizCard.innerHTML = `
        <div class="card-head">
          <div>
            <h3 class="card-title">✏️ Comprehension Questionnaire <span class="card-hint">${
              state.quizTextVisible
                ? `Answered ${stats.answered} / ${stats.total}`
                : `Text hidden · Answered ${stats.answered} / ${stats.total}`
            }</span></h3>
          </div>
          <div class="card-head-actions quiz-head-actions">
            <button type="button" class="btn" id="toggleQuizTextBtn" aria-pressed="${state.quizTextVisible ? 'true' : 'false'}">
              ${state.quizTextVisible ? '🙈 Hide Text' : '👁 Show Text'}
            </button>
          </div>
        </div>
        <div class="question-list" id="questionList"></div>
      `;

      quizCard.querySelector('#toggleQuizTextBtn').addEventListener('click', () => {
        state.quizTextVisible = !state.quizTextVisible;
        renderMainUnit(activeFile);
      });

      const qListEl = quizCard.querySelector('#questionList');
      unit.questions.forEach((q) => {
        const qRecord = unitAns[q.number] || { selected: [], submitted: false };
        const qBlock = document.createElement('div');
        qBlock.className = 'question-block';

        const qKey = `q-${q.number}`;
        const promptBtn = document.createElement('button');
        promptBtn.type = 'button';
        promptBtn.className =
          'quiz-prompt-btn' +
          (state.quizTextVisible ? '' : ' text-hidden') +
          (state.speech.speakingKey === qKey ? ' speaking' : '');
        promptBtn.setAttribute('data-speak-key', qKey);
        promptBtn.setAttribute('aria-label', `Listen to question ${q.number}`);
        promptBtn.innerHTML = `
          <span class="quiz-prompt-num">Q${q.number}</span>
          ${
            state.quizTextVisible
              ? `<span class="quiz-prompt-text">${escapeHtml(q.prompt)}</span>`
              : `<span class="quiz-prompt-masked">Question ${q.number} · Tap to listen</span>`
          }
          <span class="speaker-icon" aria-hidden="true">🔊</span>
        `;
        promptBtn.addEventListener('click', () => handleSpeakItem(qKey, q.prompt));
        qBlock.appendChild(promptBtn);

        const optGrid = document.createElement('div');
        optGrid.className = 'option-grid';

        q.options.forEach((opt) => {
          const optRow = document.createElement('div');
          optRow.className = 'option-row';

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'option-btn' + (state.quizTextVisible ? '' : ' text-hidden');

          const isSelected = (qRecord.selected || []).includes(opt.key);
          const isRightKey = q.answers.includes(opt.key);

          if (qRecord.submitted) {
            btn.disabled = true;
            if (isRightKey) {
              btn.classList.add('is-correct');
            } else if (isSelected) {
              btn.classList.add('is-wrong');
            } else {
              btn.classList.add('dimmed');
            }
          } else if (isSelected) {
            btn.classList.add('selected');
          }

          btn.innerHTML = `
            <span class="option-key">${escapeHtml(opt.key)}</span>
            ${
              state.quizTextVisible
                ? `<span>${escapeHtml(opt.text)}</span>`
                : `<span class="option-masked">Option ${escapeHtml(opt.key)}</span>`
            }
          `;

          btn.addEventListener('click', () => {
            if (qRecord.submitted) return;

            if (q.multiSelect) {
              const currentSel = new Set(qRecord.selected || []);
              if (currentSel.has(opt.key)) currentSel.delete(opt.key);
              else currentSel.add(opt.key);
              unitAns[q.number] = { selected: Array.from(currentSel), submitted: false };
              saveAnswers();
              renderAll();
            } else {
              unitAns[q.number] = { selected: [opt.key], submitted: true };
              saveAnswers();
              renderAll();
            }
          });

          const optKey = `q-${q.number}-${opt.key}`;
          const speakBtn = document.createElement('button');
          speakBtn.type = 'button';
          speakBtn.className =
            'option-speak-btn' + (state.speech.speakingKey === optKey ? ' speaking' : '');
          speakBtn.setAttribute('data-speak-key', optKey);
          speakBtn.setAttribute('aria-label', `Listen to option ${opt.key}`);
          speakBtn.title = `Listen to option ${opt.key}`;
          speakBtn.textContent = '🔊';
          speakBtn.addEventListener('click', () => handleSpeakItem(optKey, opt.text));

          optRow.appendChild(btn);
          optRow.appendChild(speakBtn);
          optGrid.appendChild(optRow);
        });

        qBlock.appendChild(optGrid);

        if (q.multiSelect && !qRecord.submitted) {
          const row = document.createElement('div');
          row.className = 'multi-submit-row';
          const submitBtn = document.createElement('button');
          submitBtn.type = 'button';
          submitBtn.className = 'btn btn-primary';
          submitBtn.textContent = 'Check Answer';
          submitBtn.disabled = !(qRecord.selected && qRecord.selected.length);
          submitBtn.addEventListener('click', () => {
            unitAns[q.number] = { selected: qRecord.selected || [], submitted: true };
            saveAnswers();
            renderAll();
          });
          row.appendChild(submitBtn);
          qBlock.appendChild(row);
        }

        if (qRecord.submitted) {
          const correct = isCorrectAnswer(q, qRecord.selected || []);
          const reveal = document.createElement('div');
          reveal.className = 'answer-reveal ' + (correct ? 'correct' : 'wrong');
          const correctLabel = q.answers.length ? q.answers.join(', ') : 'Recorded';
          reveal.innerHTML = `
            <div class="answer-reveal-head">
              ${correct ? '✓ Correct!' : `✗ Not quite — Correct answer: ${escapeHtml(correctLabel)}`}
            </div>
            ${
              q.explanation
                ? `<div class="answer-reveal-exp">${renderInlineMarkdown(q.explanation)}</div>`
                : ''
            }
          `;
          qBlock.appendChild(reveal);
        }

        qListEl.appendChild(qBlock);
      });

      els.mainPanel.appendChild(quizCard);
    }

    // 4. Vocabulary & Grammar — LOCKED until ALL questions in this unit are answered
    if (!stats.completed) {
      const remaining = stats.total - stats.answered;
      const locked = document.createElement('section');
      locked.className = 'locked-banner';
      locked.innerHTML = `
        <div class="locked-icon">🔒</div>
        <h3>Vocabulary &amp; Grammar Locked</h3>
        <p>Answer ${remaining === 1 ? 'the remaining question' : `all ${remaining} remaining questions`} above to unlock the vocabulary list and grammar notes for this paragraph.</p>
      `;
      els.mainPanel.appendChild(locked);
    } else {
      if (stats.total > 0) {
        const bar = document.createElement('div');
        bar.className = 'completion-bar';
        bar.innerHTML = `
          <span class="completion-text">🎉 Unit Complete — Score: ${stats.correct} / ${stats.total} · Vocabulary &amp; Grammar unlocked!</span>
          ${
            state.activeUnitIndex + 1 < totalUnits
              ? '<button type="button" class="btn btn-primary" id="nextUnitInlineBtn">Next Unit →</button>'
              : ''
          }
        `;
        const nextInline = bar.querySelector('#nextUnitInlineBtn');
        if (nextInline) {
          nextInline.addEventListener('click', () => {
            stopSpeaking();
            state.activeUnitIndex++;
            state.paragraphVisible = false;
            state.quizTextVisible = false;
            savePrefs();
            renderAll();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          });
        }
        els.mainPanel.appendChild(bar);
      }

      const unlockedWrap = document.createElement('div');
      unlockedWrap.className = 'unlocked-sections';

      // Vocabulary Card
      if (unit.vocab && unit.vocab.rows.length > 0) {
        const vocabCard = document.createElement('section');
        vocabCard.className = 'card';
        vocabCard.innerHTML = `
          <div class="card-head">
            <h3 class="card-title">📚 Vocabulary Used</h3>
            <span class="card-hint">Tap any Chinese word to listen</span>
          </div>
          <div class="vocab-table-wrap">
            <table class="vocab-table">
              <thead>
                <tr>
                  ${unit.vocab.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}
                </tr>
              </thead>
              <tbody id="vocabTbody"></tbody>
            </table>
          </div>
        `;

        const tbody = vocabCard.querySelector('#vocabTbody');
        unit.vocab.rows.forEach((row) => {
          const tr = document.createElement('tr');
          row.forEach((cell, colIdx) => {
            const td = document.createElement('td');
            td.setAttribute('data-col', String(colIdx));
            if (colIdx === 0) {
              const wBtn = document.createElement('button');
              wBtn.type = 'button';
              wBtn.className = 'vocab-word-btn';
              wBtn.title = 'Tap to listen';
              wBtn.innerHTML = `<span>${escapeHtml(cell)}</span><span style="font-size:0.75rem;opacity:0.7">🔊</span>`;
              wBtn.addEventListener('click', () => speakVocabWord(cell));
              td.appendChild(wBtn);
            } else if (colIdx === 2) {
              td.innerHTML = `<span class="pos-pill">${escapeHtml(cell)}</span>`;
            } else {
              td.innerHTML = renderInlineMarkdown(cell);
            }
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });

        unlockedWrap.appendChild(vocabCard);
      }

      // Grammar Card
      if (unit.grammar && unit.grammar.length > 0) {
        const grammarCard = document.createElement('section');
        grammarCard.className = 'card';
        grammarCard.innerHTML = `
          <div class="card-head">
            <h3 class="card-title">🧩 Grammar Used</h3>
          </div>
          <div class="grammar-list" id="grammarList"></div>
        `;

        const gList = grammarCard.querySelector('#grammarList');
        unit.grammar.forEach((item) => {
          const div = document.createElement('div');
          div.className = 'grammar-item';
          const titleHtml = item.pattern
            ? `<div class="grammar-pattern">${renderInlineMarkdown(item.pattern)}</div>
               ${item.description ? `<div class="grammar-desc">${renderInlineMarkdown(item.description)}</div>` : ''}`
            : `<div class="grammar-desc">${renderInlineMarkdown(item.rawTitle)}</div>`;

          const examplesHtml = item.subItems.length
            ? `<ul class="grammar-examples">${item.subItems
                .map((sub) => `<li>${renderInlineMarkdown(sub)}</li>`)
                .join('')}</ul>`
            : '';

          div.innerHTML = titleHtml + examplesHtml;
          gList.appendChild(div);
        });

        unlockedWrap.appendChild(grammarCard);
      }

      els.mainPanel.appendChild(unlockedWrap);
    }

    // 5. Prev / Next Unit Footer Navigation
    if (totalUnits > 1) {
      const footerNav = document.createElement('div');
      footerNav.className = 'unit-footer-nav';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn';
      prevBtn.textContent = '← Previous Unit';
      prevBtn.disabled = state.activeUnitIndex === 0;
      prevBtn.addEventListener('click', () => {
        stopSpeaking();
        state.activeUnitIndex--;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
        savePrefs();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-primary';
      nextBtn.textContent = 'Next Unit →';
      nextBtn.disabled = state.activeUnitIndex >= totalUnits - 1;
      nextBtn.addEventListener('click', () => {
        stopSpeaking();
        state.activeUnitIndex++;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
        savePrefs();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      footerNav.appendChild(prevBtn);
      footerNav.appendChild(nextBtn);
      els.mainPanel.appendChild(footerNav);
    }

    updateSpeakingHighlight();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==================== PWA Registration ==================== */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration issues on unsupported local servers
      });
    });
  }

  /* ==================== Event Wiring ==================== */

  function bindEvents() {
    els.openFileBtn.addEventListener('click', () => els.fileInput.click());
    els.emptyOpenBtn.addEventListener('click', () => els.fileInput.click());
    els.pasteMdBtn.addEventListener('click', openPasteModal);
    els.emptyPasteBtn.addEventListener('click', openPasteModal);

    els.voiceHelpBtn.addEventListener('click', openHelpModal);
    els.helpCloseBtn.addEventListener('click', closeHelpModal);
    els.helpDoneBtn.addEventListener('click', closeHelpModal);
    els.helpModal.addEventListener('click', (e) => {
      if (e.target === els.helpModal) closeHelpModal();
    });

    els.pasteCloseBtn.addEventListener('click', closePasteModal);
    els.pasteCancelBtn.addEventListener('click', closePasteModal);
    els.pasteModal.addEventListener('click', (e) => {
      if (e.target === els.pasteModal) closePasteModal();
    });
    els.pasteLoadBtn.addEventListener('click', () => {
      const content = els.pasteTextInput.value.trim();
      if (!content) {
        alert('Please paste some Markdown content first.');
        return;
      }
      const titleMatch = content.match(/^#\s+(.+)$/m);
      const fallbackName = titleMatch
        ? titleMatch[1].trim().slice(0, 40) + '.md'
        : `pasted_lesson_${Date.now()}.md`;
      const rawName = els.pasteNameInput.value.trim() || fallbackName;
      const fileName = /\.md$/i.test(rawName) ? rawName : `${rawName}.md`;

      const ok = addOrSwitchMarkdownFile(fileName, content, {
        switchToIt: true,
        isCustom: true,
        persistCustom: true,
      });
      if (ok) closePasteModal();
    });

    els.mobileMenuBtn.addEventListener('click', openDrawer);
    els.drawerCloseBtn.addEventListener('click', closeDrawer);
    els.drawerBackdrop.addEventListener('click', closeDrawer);

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDrawer();
        closePasteModal();
        closeHelpModal();
      }
    });

    els.fileInput.addEventListener('change', (e) => {
      handleFileList(e.target.files);
      e.target.value = '';
    });

    els.voiceSelect.addEventListener('change', (e) => {
      state.speech.selectedVoiceURI = e.target.value;
      savePrefs();
    });

    els.speedSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (!Number.isNaN(val)) {
        state.speech.rate = Math.min(2.0, Math.max(0.1, val));
        updateSpeedDisplay();
        savePrefs();
      }
    });

    els.fileSwitcher.addEventListener('change', (e) => {
      stopSpeaking();
      state.activeFileIndex = parseInt(e.target.value, 10) || 0;
      state.activeUnitIndex = 0;
      state.paragraphVisible = false;
      state.quizTextVisible = false;
      savePrefs();
      closeDrawer();
      renderAll();
    });

    els.resetAllBtn.addEventListener('click', () => {
      const file = getActiveFile();
      if (!file) return;
      if (!confirm(`Reset all quiz answers for "${file.doc.docTitle}"?`)) return;
      state.answers[file.fileName] = {};
      state.paragraphVisible = false;
      state.quizTextVisible = false;
      saveAnswers();
      renderAll();
    });

    if (els.removeCustomFileBtn) {
      els.removeCustomFileBtn.addEventListener('click', () => {
        const file = getActiveFile();
        if (!file || !file.isCustom) return;
        if (!confirm(`Remove imported lesson "${file.fileName}" from this device?`)) return;
        stopSpeaking();
        deleteCustomLesson(file.fileName);
        state.files.splice(state.activeFileIndex, 1);
        state.activeFileIndex = Math.max(0, state.activeFileIndex - 1);
        state.activeUnitIndex = 0;
        state.paragraphVisible = false;
        state.quizTextVisible = false;
        savePrefs();
        renderAll();
      });
    }

    // Install PWA button (Android Chrome / Edge)
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (els.installAppBtn) els.installAppBtn.style.display = 'inline-flex';
    });

    if (els.installAppBtn) {
      els.installAppBtn.addEventListener('click', async () => {
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        try {
          await state.deferredInstallPrompt.userChoice;
        } catch {
          // Ignore prompt dismissal
        }
        state.deferredInstallPrompt = null;
        els.installAppBtn.style.display = 'none';
      });
    }

    // Global drag-and-drop for .md files (desktop)
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      els.dropOverlay.classList.add('visible');
    });
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) els.dropOverlay.classList.remove('visible');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      els.dropOverlay.classList.remove('visible');
      if (e.dataTransfer && e.dataTransfer.files) {
        handleFileList(e.dataTransfer.files);
      }
    });

    // Stop speech when user switches apps or locks phone screen
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopSpeaking();
    });

    if (state.speech.supported) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
      // Mobile browsers sometimes populate voices lazily without firing onvoiceschanged
      setTimeout(loadVoices, 300);
      setTimeout(loadVoices, 1000);
    }
  }

  function init() {
    cacheDom();
    updateSpeedDisplay();
    loadVoices();
    bindEvents();
    registerServiceWorker();
    loadInitialLessons();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
