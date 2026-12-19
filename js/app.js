/**
 * Kid Math Retro - Choi game, hoc toan.
 * EmulatorJS-based game player voi question-gate va netplay 2 nguoi.
 * @namespace KM
 */
window.KM = window.KM || {};

KM.App = (function () {
  'use strict';

  var el = function (tag, attrs, kids) {
    var n = document.createElement(tag);
    var a = attrs || {};
    Object.keys(a).forEach(function (k) {
      if (k === 'class') n.className = a[k];
      else if (k === 'text') n.textContent = a[k];
      else if (k === 'on') {
        Object.keys(a[k]).forEach(function (ev) {
          n.addEventListener(ev, a[k][ev], false);
        });
      } else if (k === 'style' && typeof a[k] === 'object') {
        Object.keys(a[k]).forEach(function (s) { n.style[s] = a[k][s]; });
      } else {
        n.setAttribute(k, a[k]);
      }
    });
    if (kids != null) {
      if (Array.isArray(kids)) kids.forEach(function (k) { append(n, k); });
      else if (kids && kids.nodeType) n.appendChild(kids);
      else n.appendChild(document.createTextNode(String(kids)));
    }
    return n;
  };

  function append(host, kids) {
    if (kids == null) return;
    if (Array.isArray(kids)) kids.forEach(function (k) { append(host, k); });
    else if (kids && kids.nodeType) host.appendChild(kids);
    else host.appendChild(document.createTextNode(String(kids)));
  }

  // State
  var currentLevel = 1;
  var currentQuestionIndex = 0;
  var currentQuestions = [];
  var currentLesson = null;
  var questionTimer = null;
  var questionTimeLeft = 300;
  var emulator = null;
  var gameRunning = false;
  var modalOpen = false;
  var wrongCount = 0;
  var questionLocked = false;
  var activeQuestion = null;
  var audio = null;
  var audioCtx = null;
  var settings = { speech: true, sfx: true };
  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  // Netplay state
  var netplayMode = 'single'; // single | host | guest
  var netplayRoomCode = '';
  var netplayPassword = '';
  var netplayRelayUrl = (window.KM_NETPLAY_RELAY || localStorage.getItem('km_netplay_relay') || 'https://kid-math-rom-relay.onrender.com').replace(/\/$/, '');
  var netplayServerUrl = (window.KM_NETPLAY_SERVER || localStorage.getItem('km_netplay_server') || 'https://kid-math-netplay.onrender.com').replace(/\/$/, '');
  var netplayGameId = 1;
  var netplayDeadline = 0;
  var netplayGuestAnswerLocked = false;
  var netplayHandlersBound = false;
  var netplayStatusEl = null;
  var netplayHostStatusEl = null;
  var gamepadButtonStates = {};
  var currentRomObjectUrl = null;
  var currentBiosObjectUrl = null;
  var selectedBiosFile = null;
  var selectedRommRom = null;
  var rommRoms = [];
  var rommPlatforms = [];
  var rommCoverUrls = [];
  var rommFilter = 'all';
  var rommSearchText = '';
  var rommConnectionStatusEl = null;
  var rommLibraryStatusEl = null;

  function isNetplayActive() {
    return netplayMode !== 'single' && window.EJS_emulator && window.EJS_emulator.isNetplay;
  }

  function netplay() {
    return window.EJS_emulator ? window.EJS_emulator.netplay : null;
  }

  function netplayOwner() {
    return netplayMode === 'host' && isNetplayActive() && window.EJS_emulator.netplay.owner;
  }

  // Question progression
  function getLessonForLevel(level) {
    var idx = (level - 1) % 21;
    var lessons = [];
    if (KM.Curriculum && KM.Curriculum.chapters) {
      KM.Curriculum.chapters.forEach(function (ch) {
        ch.lessons.forEach(function (l) { lessons.push(l); });
      });
    }
    return lessons[idx] || (lessons.length ? lessons[0] : null);
  }

  function loadQuestionsForLevel(level) {
    var lesson = getLessonForLevel(level);
    currentLesson = lesson;
    if (KM.Questions && KM.Questions.forLesson && lesson) {
      var rng = {
        int: function (min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; },
        shuffle: function (arr) { return arr.slice().sort(function () { return Math.random() - 0.5; }); },
        pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
        chance: function (prob) { return Math.random() < prob; }
      };
      currentQuestions = KM.Questions.forLesson(lesson, rng, KM.Tuning);
      currentQuestionIndex = 0;
    }
    return currentQuestions.length > 0 ? currentQuestions[0] : null;
  }

  function getCurrentQuestion() {
    if (currentQuestions.length === 0) {
      loadQuestionsForLevel(currentLevel);
    }
    if (currentQuestionIndex >= currentQuestions.length) {
      currentLevel++;
      if (currentLevel > 31) currentLevel = 1;
      loadQuestionsForLevel(currentLevel);
    }
    return currentQuestions[currentQuestionIndex] || null;
  }

  // Console auto-detect
  function detectConsole(file) {
    var name = file.name.toLowerCase();
    var ext = name.split('.').pop();
    var map = {
      'nes': 'nes', 'fds': 'nes',
      'snes': 'snes9x', 'smc': 'snes9x', 'sfc': 'snes9x', 'fig': 'snes9x',
      'gb': 'gambatte',
      'gbc': 'gambatte',
      'gba': 'mgba',
      'md': 'genesis_plus_gx', 'gen': 'genesis_plus_gx', 'bin': 'genesis_plus_gx', 'smd': 'genesis_plus_gx',
      'n64': 'mupen64plus_next', 'z64': 'mupen64plus_next', 'v64': 'mupen64plus_next',
      'cue': 'pcsx_rearmed', 'iso': 'pcsx_rearmed', 'chd': 'pcsx_rearmed', 'pbp': 'pcsx_rearmed',
      'nds': 'desmume', 'dsi': 'desmume',
      'pce': 'mednafen_pce_fast', 'sgx': 'mednafen_pce_fast',
      'ngp': 'mednafen_ngp', 'ngc': 'mednafen_ngp',
      'ws': 'mednafen_wswan', 'wsc': 'mednafen_wswan',
      'a26': 'stella', 'a78': 'prosystem',
      'col': 'bluemsx', 'msx': 'bluemsx',
      'int': 'freeintv', 'jag': 'virtualjaguar', 'lnx': 'handy',
      '32x': 'picodrive', 'scummvm': 'scummvm'
    };
    return map[ext] || null;
  }

  function hashRomFile(file, cb) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var bytes = new Uint8Array(e.target.result);
      var h = 2166136261 >>> 0;
      for (var i = 0; i < bytes.length; i++) {
        h ^= bytes[i];
        h = Math.imul(h, 16777619) >>> 0;
      }
      cb(h || 1);
    };
    reader.onerror = function () { cb(1); };
    reader.readAsArrayBuffer(file);
  }

  // Audio unlock (mobile)
  function unlockAudio() {
    if (!audioCtx) {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) {
        try { audioCtx = new Ctor(); } catch (e) { audioCtx = null; }
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    if (audio && typeof audio.unlock === 'function') audio.unlock();
  }

  function waitForEmulator(cb, attempts, fail) {
    attempts = attempts || 0;
    if (window.EJS_emulator) { cb(); return; }
    if (attempts > 150) { if (fail) fail(); return; }
    setTimeout(function () { waitForEmulator(cb, attempts + 1, fail); }, 200);
  }

  function disableWakeLock() {
    try {
      if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
        Object.defineProperty(navigator, 'wakeLock', {
          configurable: true,
          value: {
            request: function () {
              return Promise.resolve({
                release: function () {},
                addEventListener: function () {},
                removeEventListener: function () {}
              });
            }
          }
        });
      }
    } catch (e) { /* ignore */ }
  }

  // Init EmulatorJS
  function initEmulator(romFile, core, biosFile) {
    disableWakeLock();
    var container = document.getElementById('emulator-container');
    container.innerHTML = '';

    var emuDiv = document.getElementById('emulator');
    emuDiv.style.display = 'block';
    container.appendChild(emuDiv);

    window.EJS_player = '#emulator';
    window.EJS_core = core;
    window.EJS_pathtodata = 'https://cdn.emulatorjs.org/nightly/data/';
    window.EJS_startOnLoaded = true;
    window.EJS_fullscreenOnLoaded = false;
    window.EJS_volume = 0.5;
    window.EJS_touch = false;
    window.EJS_biosUrl = '';
    window.EJS_netplayServer = netplayServerUrl;
    window.EJS_netplayICEServers = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
    ];
    window.EJS_gameID = netplayGameId;

    var loadingOverlay = document.getElementById('loading-overlay');
    var loadingText = document.getElementById('loading-text');
    if (loadingOverlay) loadingOverlay.style.display = 'flex';
    if (loadingText) loadingText.textContent = 'Dang tai ROM va core...';

    var startLoader = function () {
      var script = document.createElement('script');
      script.src = 'https://cdn.emulatorjs.org/nightly/data/loader.js';
      script.onload = function () {
        waitForEmulator(function () {
          if (loadingOverlay) loadingOverlay.style.display = 'none';
          emulator = window.EJS_emulator;
          gameRunning = true;

          if (netplayMode === 'single') {
            startQuestionTimer();
          }

          if (netplayMode !== 'single') {
            startNetplayAfterLoad();
          }
        }, 0, function () {
          if (loadingText) loadingText.textContent = 'Khong tai duoc ROM. Vui long thu lai.';
        });
      };
      script.onerror = function () {
        if (loadingText) loadingText.textContent = 'Khong tai duoc EmulatorJS. Kiem tra internet.';
      };
      document.body.appendChild(script);
    };

    if (currentRomObjectUrl) URL.revokeObjectURL(currentRomObjectUrl);
    if (currentBiosObjectUrl) URL.revokeObjectURL(currentBiosObjectUrl);
    currentBiosObjectUrl = null;
    if (biosFile && URL && typeof URL.createObjectURL === 'function') {
      currentBiosObjectUrl = URL.createObjectURL(biosFile);
      window.EJS_biosUrl = currentBiosObjectUrl;
    }
    if (URL && typeof URL.createObjectURL === 'function') {
      currentRomObjectUrl = URL.createObjectURL(romFile);
      window.EJS_gameUrl = currentRomObjectUrl;
      startLoader();
    } else {
      var reader = new FileReader();
      reader.onload = function (e) {
        window.EJS_gameUrl = e.target.result;
        startLoader();
      };
      reader.readAsDataURL(romFile);
    }
  }

  // Question timer
  function startQuestionTimer() {
    if (questionTimer) clearInterval(questionTimer);
    questionTimeLeft = 300;
    questionTimer = setInterval(function () {
      if (modalOpen) return;
      questionTimeLeft--;
      updateTimerDisplay();
      if (questionTimeLeft <= 0) {
        showQuestion();
      }
    }, 1000);
  }

  function startNetplayGuestTimer() {
    if (questionTimer) clearInterval(questionTimer);
    questionTimeLeft = 300;
    questionTimer = setInterval(function () {
      if (modalOpen) return;
      var left = Math.max(0, Math.ceil((netplayDeadline - Date.now()) / 1000));
      questionTimeLeft = left;
      updateTimerDisplay();
    }, 1000);
  }

  function updateTimerDisplay() {
    var timerEl = document.getElementById('timer');
    if (timerEl) {
      var mins = Math.floor(questionTimeLeft / 60);
      var secs = questionTimeLeft % 60;
      timerEl.textContent = mins + ':' + (secs < 10 ? '0' : '') + secs;
    }
  }

  // Render a question into the modal without changing pause/timer state.
  function renderQuestion(question, hintText) {
    if (!question) return;
    activeQuestion = question;
    questionLocked = false;

    var questionText = document.getElementById('question-text');
    if (questionText) questionText.textContent = question.text || '';

    var questionSay = document.getElementById('question-say');
    if (questionSay) {
      var say = question.say && question.say !== question.text ? question.say : '';
      questionSay.textContent = say;
      questionSay.style.display = say ? 'block' : 'none';
    }

    var questionMeta = document.getElementById('question-meta');
    if (questionMeta) {
      questionMeta.textContent = 'Level ' + currentLevel + ' · Câu ' + (currentQuestionIndex + 1);
    }

    var equationEl = document.getElementById('question-equation');
    if (equationEl) {
      equationEl.innerHTML = '';
      if (question.equation && KM.Visuals && KM.Visuals.renderEquation) {
        var equationNode = KM.Visuals.renderEquation(question.equation);
        if (equationNode) equationEl.appendChild(equationNode);
      }
      equationEl.style.display = equationEl.firstChild ? 'flex' : 'none';
    }

    var visualEl = document.getElementById('question-visual');
    if (visualEl) {
      visualEl.innerHTML = '';
      if (question.visual && KM.Visuals && KM.Visuals.render) {
        var visualNode = KM.Visuals.render(question.visual);
        if (visualNode) {
          visualEl.appendChild(visualNode);
          if (question.visual.alt) visualEl.setAttribute('aria-label', question.visual.alt);
        }
      } else if (question.visual && question.visual.groups) {
        question.visual.groups.forEach(function (group) {
          var g = group.count || 0;
          var glyph = group.glyph || '🍎';
          var row = document.createElement('div');
          row.className = 'question-visual-group';
          for (var i = 0; i < g; i++) {
            var span = document.createElement('span');
            span.className = 'question-visual-item';
            span.textContent = glyph;
            row.appendChild(span);
          }
          visualEl.appendChild(row);
        });
      }
    }

    var choicesEl = document.getElementById('question-choices');
    choicesEl.innerHTML = '';
    (question.choices || []).forEach(function (choice, index) {
      var btn = el('button', {
        class: 'question-choice',
        type: 'button',
        'aria-label': choice.aria || choice.label || String(choice.value),
        on: { click: function () { answerQuestion(choice.value, question); } }
      });
      btn.dataset.value = String(choice.value);
      btn.dataset.index = String(index + 1);
      if (question.choiceRender === 'shape' && choice.shape && KM.Visuals && KM.Visuals.shapeSvg) {
        btn.appendChild(KM.Visuals.shapeSvg(choice.shape, { size: 96, label: choice.aria || choice.label }));
      } else if (choice.glyph) {
        btn.appendChild(el('span', { class: 'question-choice-glyph', text: choice.glyph, 'aria-hidden': 'true' }));
      } else if (choice.icon) {
        btn.appendChild(el('span', { class: 'question-choice-icon', text: choice.icon, 'aria-hidden': 'true' }));
      }
      if (choice.label != null) {
        btn.appendChild(el('span', { class: 'question-choice-label', text: String(choice.label) }));
      } else if (!choice.shape && !choice.glyph && !choice.icon) {
        btn.appendChild(el('span', { class: 'question-choice-label', text: String(choice.value) }));
      }
      choicesEl.appendChild(btn);
    });

    var hint = document.getElementById('question-hint');
    hint.textContent = hintText || '';
    hint.style.display = hintText ? 'block' : 'none';

    if (settings.speech && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
      var utter = new SpeechSynthesisUtterance(question.say);
      utter.lang = 'vi-VN';
      window.speechSynthesis.speak(utter);
    }
  }

  function questionKey(question) {
    return question ? (question.text + '|' + question.say + '|' + String(question.answer)) : '';
  }

  function nextDifferentQuestion(previousQuestion) {
    var previousKey = questionKey(previousQuestion);
    for (var i = 0; i < 8; i++) {
      currentQuestionIndex++;
      var q = getCurrentQuestion();
      if (!q) return q;
      if (questionKey(q) !== previousKey) return q;
    }
    return getCurrentQuestion();
  }

  // Show question modal
  function showQuestion() {
    if (netplayMode === 'guest') return;

    modalOpen = true;
    pauseGame();

    var question = getCurrentQuestion();
    if (!question) {
      currentLevel = 1;
      question = getCurrentQuestion();
    }

    var modal = document.getElementById('question-modal');
    modal.style.display = 'flex';

    wrongCount = 0;
    renderQuestion(question, '');

    if (isNetplayActive() && netplayOwner()) {
      netplayDeadline = Date.now() + 300000;
      var np = netplay();
      if (np) {
        np.sendMessage({ pause: true });
        np.sendMessage({ math: { type: 'question', question: question, level: currentLevel, deadline: netplayDeadline } });
      }
    }
  }

  function answerQuestion(value, question) {
    if (questionLocked) return;
    if (!question || question !== activeQuestion) return;

    if (netplayMode === 'guest') {
      if (netplayGuestAnswerLocked) return;
      netplayGuestAnswerLocked = true;
      var guestButtons = document.querySelectorAll('.question-choice');
      for (var gb = 0; gb < guestButtons.length; gb++) guestButtons[gb].disabled = true;
      var npGuest = netplay();
      if (npGuest) {
        npGuest.sendMessage({ math: { type: 'answer', questionKey: questionKey(question), value: value } });
      }
      return;
    }

    questionLocked = true;

    var choiceButtons = document.querySelectorAll('.question-choice');
    for (var i = 0; i < choiceButtons.length; i++) {
      choiceButtons[i].disabled = true;
    }

    var correct = (String(value) === String(question.answer));
    if (correct) {
      modalOpen = false;
      document.getElementById('question-modal').style.display = 'none';
      currentQuestionIndex++;
      currentLevel++;
      if (currentLevel > 31) currentLevel = 1;
      updateLevelDisplay();
      resumeGame();
      startQuestionTimer();
      if (audio && typeof audio.correct === 'function') audio.correct();

      if (isNetplayActive() && netplayOwner()) {
        var npCorrect = netplay();
        if (npCorrect) {
          npCorrect.sendMessage({ play: true });
          npCorrect.sendMessage({ math: { type: 'correct', level: currentLevel, timeLeft: 300 } });
        }
      }
    } else {
      wrongCount++;
      if (wrongCount >= 3) {
        currentLevel = Math.max(1, currentLevel - 1);
        loadQuestionsForLevel(currentLevel);
        wrongCount = 0;
        updateLevelDisplay();
        var newQuestion = (currentQuestions && currentQuestions.length)
          ? (currentQuestions[currentQuestionIndex] || getCurrentQuestion())
          : getCurrentQuestion();
        renderQuestion(newQuestion, 'Be dem lai tu dau nhe! 💪');

        if (isNetplayActive() && netplayOwner()) {
          var npWrong3 = netplay();
          if (npWrong3) {
            npWrong3.sendMessage({ math: { type: 'wrong', hint: 'Be dem lai tu dau nhe! 💪', question: newQuestion, level: currentLevel } });
          }
        }
      } else {
        var previousQuestion = activeQuestion;
        var newQuestion2 = nextDifferentQuestion(previousQuestion);
        if (!newQuestion2) {
          currentLevel = 1;
          newQuestion2 = getCurrentQuestion();
        }
        updateLevelDisplay();
        renderQuestion(newQuestion2, 'Thu lai nhe! Be lam duoc ma 💪');

        if (isNetplayActive() && netplayOwner()) {
          var npWrong = netplay();
          if (npWrong) {
            npWrong.sendMessage({ math: { type: 'wrong', hint: 'Thu lai nhe! Be lam duoc ma 💪', question: newQuestion2, level: currentLevel } });
          }
        }
      }
      if (audio && typeof audio.wrong === 'function') audio.wrong();
    }
  }

  function updateLevelDisplay() {
    var levelEl = document.getElementById('level');
    if (levelEl) levelEl.textContent = 'Level ' + currentLevel;
  }

  // Pause/resume game. EmulatorJS stable exposes play(), not resume().
  function pauseGame() {
    gameRunning = false;
    var emu = window.EJS_emulator;
    if (!emu) return;
    try {
      if (typeof emu.pause === 'function') emu.pause();
    } catch (e) { /* ignore */ }

    if (netplayMode === 'host' && emu.isNetplay) {
      try { emu.netplay.sendMessage({ pause: true }); } catch (e) { /* ignore */ }
    }
  }

  function resumeGame() {
    gameRunning = true;
    var emu = window.EJS_emulator;
    if (!emu) return;
    try {
      if (typeof emu.play === 'function') { emu.play(); return; }
      if (typeof emu.togglePause === 'function' && emu.paused) { emu.togglePause(); return; }
      if (emu.gameManager && typeof emu.gameManager.toggleMainLoop === 'function') {
        emu.gameManager.toggleMainLoop(1);
      }
    } catch (e) { /* ignore */ }
  }

  var selectedRomFile = null;
  var selectedConsoleCore = null;

  function getSelectedRom() {
    return selectedRomFile;
  }

  function getSelectedCore(file) {
    if (selectedConsoleCore) return selectedConsoleCore;
    return detectConsole(file);
  }

  function setRomMStatus(text, isError) {
    if (!rommConnectionStatusEl) return;
    rommConnectionStatusEl.textContent = text || '';
    rommConnectionStatusEl.classList.toggle('is-error', !!isError);
  }

  function setRomMLibraryStatus(text, isError) {
    if (!rommLibraryStatusEl) return;
    rommLibraryStatusEl.textContent = text || '';
    rommLibraryStatusEl.classList.toggle('is-error', !!isError);
  }

  function setRomMConnected(connected) {
    var loginPanel = document.getElementById('romm-login-panel');
    var libraryPanel = document.getElementById('romm-library-panel');
    if (loginPanel) loginPanel.style.display = connected ? 'none' : 'grid';
    if (libraryPanel) libraryPanel.style.display = connected ? 'flex' : 'none';
  }

  function releaseRomMCovers() {
    rommCoverUrls.forEach(function (url) {
      try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
    });
    rommCoverUrls = [];
  }

  function rommSlug(rom) {
    return String((rom && (rom.platform_fs_slug || rom.platform_slug)) || '')
      .toLowerCase().replace(/_/g, '-').trim();
  }

  function isRomMPlayStation2(rom) {
    var slug = rommSlug(rom);
    var display = String((rom && (rom.platform_display_name || rom.platform_name)) || '').toLowerCase();
    return slug === 'ps2' || slug === 'playstation-2' || slug === 'playstation2' ||
      display.indexOf('playstation 2') !== -1 || display.indexOf('playstation2') !== -1;
  }

  function isRomMPlayStation1(rom) {
    var slug = rommSlug(rom);
    var display = String((rom && (rom.platform_display_name || rom.platform_name)) || '').toLowerCase();
    return slug === 'psx' || slug === 'ps' || slug === 'playstation' ||
      slug === 'playstation-1' || display === 'playstation' ||
      display.indexOf('playstation 1') !== -1;
  }

  function rommCore(rom) {
    if (isRomMPlayStation2(rom)) return null;
    var slug = rommSlug(rom);
    var platformCores = {
      'psx': 'pcsx_rearmed',
      'ps': 'pcsx_rearmed',
      'playstation': 'pcsx_rearmed',
      'playstation-1': 'pcsx_rearmed',
      'nes': 'nes',
      'famicom': 'nes',
      'fds': 'nes',
      'snes': 'snes9x',
      'sfc': 'snes9x',
      'super-nintendo': 'snes9x',
      'gb': 'gambatte',
      'gbc': 'gambatte',
      'gba': 'mgba',
      'megadrive': 'genesis_plus_gx',
      'genesis': 'genesis_plus_gx',
      'n64': 'mupen64plus_next',
      'nds': 'desmume',
      'pce': 'mednafen_pce_fast',
      'pcengine': 'mednafen_pce_fast',
      'atari2600': 'stella',
      'atari7800': 'prosystem',
      'msx': 'bluemsx',
      'intellivision': 'freeintv',
      'jaguar': 'virtualjaguar',
      'lynx': 'handy',
      'sega32x': 'picodrive'
    };
    if (platformCores[slug]) return platformCores[slug];
    var fileName = rom && rom.fs_name;
    if (!fileName && rom) {
      fileName = (rom.fs_name_no_ext || '') +
        (rom.fs_extension ? '.' + String(rom.fs_extension).replace(/^\./, '') : '');
    }
    return fileName ? detectConsole({ name: fileName }) : null;
  }

  function rommPlatformLabel(rom) {
    return String((rom && (rom.platform_display_name || rom.platform_custom_name || rom.platform_name)) ||
      (rom && rom.platform_fs_slug) || 'Không rõ hệ máy');
  }

  function formatRomSize(size) {
    var bytes = Number(size) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  function romMatchesFilter(rom) {
    if (rommFilter === 'ps1' && !isRomMPlayStation1(rom)) return false;
    if (rommFilter === 'ps2' && !isRomMPlayStation2(rom)) return false;
    if (rommFilter === 'other' && (isRomMPlayStation1(rom) || isRomMPlayStation2(rom))) return false;
    if (!rommSearchText) return true;
    var haystack = [
      rom.name, rom.fs_name_no_ext, rom.fs_name, rom.platform_display_name,
      rom.platform_custom_name, rom.platform_fs_slug
    ].join(' ').toLowerCase();
    return haystack.indexOf(rommSearchText) !== -1;
  }

  function launchRomMGame(rom, online) {
    if (isRomMPlayStation2(rom)) {
      setRomMLibraryStatus('Game PS2 đã được RomM quản lý/lưu trên server, nhưng EmulatorJS trên trình duyệt không có core PS2. Mở RomM để tải game và chạy bằng emulator PS2 native.', true);
      return;
    }

    var core = rommCore(rom);
    if (!core) {
      setRomMLibraryStatus('Hệ máy này chưa được hỗ trợ để chơi trong browser. Bạn vẫn có thể quản lý/tải file trong RomM.', true);
      return;
    }
    if (rom && (rom.has_multiple_files || rom.has_nested_single_file)) {
      setRomMLibraryStatus('Game gồm nhiều file/đĩa. Hãy dùng RomM để chuyển thành CHD hoặc mở bằng player RomM; Kid Math hiện hỗ trợ game một file.', true);
      return;
    }

    setRomMLibraryStatus('Đang tải ' + (rom.name || rom.fs_name_no_ext || 'game') + ' từ RomM…');
    var romRequest = KM.RomM.downloadRom(rom);
    var biosRequest = isRomMPlayStation1(rom)
      ? KM.RomM.getFirmware(rom.platform_id).catch(function () { return null; })
      : Promise.resolve(null);

    Promise.all([romRequest, biosRequest]).then(function (results) {
      selectedRomFile = results[0];
      selectedBiosFile = results[1];
      selectedRommRom = rom;
      selectedConsoleCore = core;
      setRomMLibraryStatus('Đã chọn: ' + (rom.name || rom.fs_name_no_ext || selectedRomFile.name) +
        (selectedBiosFile ? ' · đã nhận BIOS từ RomM' : (isRomMPlayStation1(rom) ? ' · không tìm thấy BIOS, sẽ thử khởi chạy core' : '')));
      if (online) autoConnectOnline();
      else playSingle();
    }).catch(function (error) {
      setRomMLibraryStatus(error.message || 'Không tải được game từ RomM.', true);
    });
  }

  function renderRomMCard(rom) {
    var title = rom.name || rom.fs_name_no_ext || rom.fs_name || 'Game không tên';
    var core = rommCore(rom);
    var isPs2 = isRomMPlayStation2(rom);
    var card = el('article', { class: 'romm-game-card' });
    var cover = el('div', { class: 'romm-game-cover', 'aria-hidden': 'true' });
    cover.appendChild(el('span', { text: isPs2 ? 'PS2' : (isRomMPlayStation1(rom) ? 'PS1' : '🎮') }));
    var coverPath = rom.path_cover_small || rom.path_cover_large;
    if (coverPath) {
      KM.RomM.getCover(coverPath).then(function (blob) {
        if (!blob || !card.isConnected) return;
        var imageUrl = URL.createObjectURL(blob);
        rommCoverUrls.push(imageUrl);
        var image = el('img', { src: imageUrl, alt: '', loading: 'lazy' });
        cover.innerHTML = '';
        cover.appendChild(image);
      }).catch(function () { /* placeholder remains visible */ });
    }

    var info = el('div', { class: 'romm-game-info' }, [
      el('h3', { text: title }),
      el('p', { class: 'romm-game-platform', text: rommPlatformLabel(rom) }),
      el('p', { class: 'romm-game-size', text: formatRomSize(rom.fs_size_bytes) })
    ]);
    var actions = el('div', { class: 'romm-game-actions' });

    if (core && !isPs2 && !rom.has_multiple_files && !rom.has_nested_single_file) {
      actions.appendChild(el('button', {
        class: 'btn btn-primary',
        type: 'button',
        text: 'Chơi',
        on: { click: function () { launchRomMGame(rom, false); } }
      }));
      actions.appendChild(el('button', {
        class: 'btn btn-ghost',
        type: 'button',
        text: 'Chơi online',
        on: { click: function () { launchRomMGame(rom, true); } }
      }));
    } else {
      var explanation = isPs2
        ? 'Lưu được trong RomM · cần emulator PS2 native'
        : 'Chưa hỗ trợ trong player Kid Math';
      actions.appendChild(el('p', { class: 'romm-game-note', text: explanation }));
      actions.appendChild(el('button', {
        class: 'btn btn-ghost',
        type: 'button',
        text: 'Mở RomM',
        on: { click: function () {
          window.open(KM.RomM.getBaseUrl(), '_blank', 'noopener');
        } }
      }));
    }

    card.appendChild(cover);
    card.appendChild(info);
    card.appendChild(actions);
    return card;
  }

  function renderRomMLibrary() {
    var grid = document.getElementById('romm-game-grid');
    if (!grid) return;
    releaseRomMCovers();
    grid.innerHTML = '';
    var visible = rommRoms.filter(romMatchesFilter);
    if (!visible.length) {
      grid.appendChild(el('div', { class: 'romm-empty-state', text: 'Không tìm thấy game. Hãy thử đổi bộ lọc hoặc tải ROM lên RomM.' }));
      return;
    }
    visible.forEach(function (rom) { grid.appendChild(renderRomMCard(rom)); });
  }

  function refreshRomMLibrary() {
    if (!KM.RomM || !KM.RomM.isConnected()) return;
    setRomMLibraryStatus('Đang đồng bộ thư viện RomM…');
    var libraryRequest = KM.RomM.getLibrary();
    var platformRequest = KM.RomM.getPlatforms().catch(function () { return []; });
    Promise.all([libraryRequest, platformRequest]).then(function (results) {
      rommRoms = results[0] || [];
      rommPlatforms = results[1] || [];
      setRomMConnected(true);
      setRomMLibraryStatus(rommRoms.length + ' game trong thư viện RomM.');
      renderRomMLibrary();
      var link = document.getElementById('romm-open-server');
      if (link) link.href = KM.RomM.getBaseUrl();
    }).catch(function (error) {
      setRomMLibraryStatus(error.message || 'Không tải được thư viện RomM.', true);
      if (/401|403|hết hạn|đăng nhập/i.test(String(error.message || ''))) {
        setRomMConnected(false);
      }
    });
  }

  function setupRomMControls() {
    var urlInput = document.getElementById('romm-url');
    var savedUrl = KM.RomM.getBaseUrl();
    if (urlInput && savedUrl) urlInput.value = savedUrl;

    var form = document.getElementById('romm-connect-form');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var submit = form.querySelector('[type="submit"]');
        if (submit) submit.disabled = true;
        setRomMStatus('Đang đăng nhập RomM…');
        KM.RomM.login(
          urlInput ? urlInput.value : '',
          document.getElementById('romm-username').value,
          document.getElementById('romm-password').value
        ).then(function () {
          document.getElementById('romm-password').value = '';
          setRomMStatus('');
          setRomMConnected(true);
          refreshRomMLibrary();
        }).catch(function (error) {
          var message = error.message || 'Không đăng nhập được RomM.';
          if (/failed to fetch|networkerror|load failed/i.test(message)) {
            message += ' Kiểm tra HTTPS và ROMM_CORS_ALLOWED_ORIGINS trên RomM.';
          }
          setRomMStatus(message, true);
        }).then(function () {
          if (submit) submit.disabled = false;
        });
      });
    }

    var search = document.getElementById('romm-search');
    if (search) {
      search.addEventListener('input', function () {
        rommSearchText = String(search.value || '').trim().toLowerCase();
        renderRomMLibrary();
      });
    }

    var filter = document.getElementById('romm-filter');
    if (filter) {
      filter.addEventListener('change', function () {
        rommFilter = filter.value || 'all';
        renderRomMLibrary();
      });
    }

    var refresh = document.getElementById('romm-refresh');
    if (refresh) refresh.addEventListener('click', refreshRomMLibrary);

    var logout = document.getElementById('romm-logout');
    if (logout) {
      logout.addEventListener('click', function () {
        KM.RomM.logout();
        releaseRomMCovers();
        rommRoms = [];
        selectedRomFile = null;
        selectedBiosFile = null;
        selectedRommRom = null;
        setRomMConnected(false);
        setRomMStatus('Đã đăng xuất. Token chỉ được giữ trong phiên trình duyệt.');
        setRomMLibraryStatus('');
      });
    }

    var onlineJoin = document.getElementById('romm-online-join');
    if (onlineJoin) onlineJoin.addEventListener('click', autoConnectOnline);

    KM.RomM.restore().then(function (connected) {
      if (!connected) {
        setRomMConnected(false);
        return;
      }
      setRomMConnected(true);
      refreshRomMLibrary();
    });
  }

  function loadRom(file, core, biosFile) {
    document.getElementById('rom-picker').style.display = 'none';
    document.getElementById('game-screen').style.display = 'flex';
    document.getElementById('game-screen').classList.add('active');
    initEmulator(file, core, biosFile || selectedBiosFile);
    if (isMobile) {
      requestFullscreen();
      lockOrientation();
      document.body.classList.add('fullscreen');
    }
  }

  function requestFullscreen() {
    var elem = document.documentElement;
    if (elem.requestFullscreen) elem.requestFullscreen().catch(function () {});
    else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
    else if (elem.msRequestFullscreen) elem.msRequestFullscreen();
    if (document.body.webkitRequestFullscreen) document.body.webkitRequestFullscreen();
  }

  function lockOrientation() {
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(function () {});
    } else if (screen.lockOrientation) {
      screen.lockOrientation('landscape');
    } else if (screen.mozLockOrientation) {
      screen.mozLockOrientation('landscape');
    }
  }

  function unlockOrientation() {
    if (screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
  }

  // Keyboard support for desktop
  function setupKeyboard() {
    document.addEventListener('keydown', function (e) {
      if (!modalOpen || questionLocked) return;
      unlockAudio();
      if (/^[1-9]$/.test(e.key)) {
        var choices = document.querySelectorAll('.question-choice');
        var idx = parseInt(e.key, 10) - 1;
        if (choices[idx]) {
          choices[idx].click();
          e.preventDefault();
        }
      }
    }, false);
  }

  function setupGamepadAnswers() {
    var buttonToChoice = [0, 1, 2, 3]; // A, B, X, Y -> choice 1..4
    function poll() {
      try {
        if (modalOpen && !questionLocked && navigator.getGamepads) {
          var pads = navigator.getGamepads();
          var choices = document.querySelectorAll('.question-choice');
          for (var p = 0; p < pads.length; p++) {
            var pad = pads[p];
            if (!pad) continue;
            for (var c = 0; c < buttonToChoice.length; c++) {
              var btnIndex = buttonToChoice[c];
              var btn = pad.buttons[btnIndex];
              if (!btn) continue;
              var pressed = !!btn.pressed || (typeof btn.value === 'number' && btn.value > 0.5);
              var key = p + '-' + btnIndex;
              if (pressed && !gamepadButtonStates[key]) {
                gamepadButtonStates[key] = true;
                if (choices[c]) choices[c].click();
              } else if (!pressed) {
                gamepadButtonStates[key] = false;
              }
            }
          }
        } else {
          gamepadButtonStates = {};
        }
      } catch (e) { /* ignore */ }
      requestAnimationFrame(poll);
    }
    requestAnimationFrame(poll);
  }

  function setNetplayStatus(text) {
    if (netplayStatusEl) netplayStatusEl.textContent = text;
  }

  function setHostStatus(text) {
    if (netplayHostStatusEl) netplayHostStatusEl.textContent = 'Host: ' + text;
  }

  function testNetplayServer() {
    setNetplayStatus('Dang kiem tra server...');
    var url = netplayServerUrl + '/list?domain=' + encodeURIComponent(window.location.host) + '&game_id=' + encodeURIComponent(String(NETPLAY_AUTO_GAME_ID));
    fetch(url).then(function (res) {
      return res.text().then(function (text) {
        setNetplayStatus('Server phan hoi HTTP ' + res.status + ': ' + text.slice(0, 160));
      });
    }).catch(function (err) {
      setNetplayStatus('Server khong phan hoi: ' + err.message);
    });
  }

  function bindNetplayHandlers() {
    if (netplayHandlersBound) return;
    var np = netplay();
    if (!np || !np.socket) return;
    netplayHandlersBound = true;

    np.socket.on('data-message', function (d) {
      if (!d || !d.math) return;
      var m = d.math;

      if (m.type === 'question') {
        modalOpen = true;
        pauseGame();
        netplayGuestAnswerLocked = false;
        var modal = document.getElementById('question-modal');
        if (modal) modal.style.display = 'flex';
        wrongCount = 0;
        netplayDeadline = m.deadline || (Date.now() + 300000);
        currentLevel = m.level || currentLevel;
        updateLevelDisplay();
        renderQuestion(m.question, '');
        startNetplayGuestTimer();
      } else if (m.type === 'correct') {
        netplayGuestAnswerLocked = false;
        modalOpen = false;
        var modalCorrect = document.getElementById('question-modal');
        if (modalCorrect) modalCorrect.style.display = 'none';
        currentLevel = m.level || currentLevel;
        updateLevelDisplay();
        resumeGame();
        questionTimeLeft = m.timeLeft || 300;
        netplayDeadline = Date.now() + questionTimeLeft * 1000;
        updateTimerDisplay();
        startNetplayGuestTimer();
        if (audio && typeof audio.correct === 'function') audio.correct();
      } else if (m.type === 'wrong') {
        netplayGuestAnswerLocked = false;
        currentLevel = m.level || currentLevel;
        updateLevelDisplay();
        renderQuestion(m.question, m.hint || 'Thu lai nhe!');
      } else if (m.type === 'answer' && netplayOwner()) {
        var npHost = netplay();
        if (npHost && activeQuestion && questionKey(activeQuestion) === m.questionKey) {
          answerQuestion(m.value, activeQuestion);
        }
      }
    });
  }

  function startNetplayAfterLoad() {
    var np = netplay();
    if (!np) return;
    np.name = (netplayMode === 'host') ? 'Host' : 'Guest';
    var sid = netplayRoomCode;
    var pid = 'P-' + Math.random().toString(36).substring(2) + Date.now();
    np.playerID = pid;
    np.players = {};
    np.maxPlayers = 2;
    np.extra = {
      domain: window.location.host,
      game_id: netplayGameId,
      room_name: netplayRoomCode,
      player_name: np.name,
      userid: pid,
      sessionid: sid
    };
    np.players[pid] = np.extra;

    var finishBind = function () {
      setTimeout(bindNetplayHandlers, 1000);
      setTimeout(function () {
        if (netplayStatusEl) {
          netplayStatusEl.textContent = (netplayMode === 'host')
            ? 'Da tao phong tu dong. Dang cho nguoi choi thu 2...'
            : 'Da vao phong tu dong.';
        }
      }, 1500);
    };

    var start = function () {
      if (netplayMode === 'host') {
        np.socket.emit('open-room', { extra: np.extra, maxPlayers: 2, password: '' }, function (err) {
          if (err) {
            np.owner = false;
            np.socket.emit('join-room', { extra: np.extra, password: '' }, function (err2, users) {
              if (err2) {
                if (netplayStatusEl) netplayStatusEl.textContent = 'Netplay loi: ' + err2;
                return;
              }
              netplayMode = 'guest';
              np.players = users || np.players;
              np.roomJoined(false, netplayRoomCode, '', sid);
              setHostStatus('da ket noi voi host');
              finishBind();
            });
          } else {
            np.owner = true;
            np.roomJoined(true, netplayRoomCode, '', sid);
            setHostStatus('dang online - dang cho nguoi choi 2');
            startQuestionTimer();
            finishBind();
          }
        });
      } else {
        var tryJoin = function () {
          np.socket.emit('join-room', { extra: np.extra, password: '' }, function (err, users) {
            if (err) {
              if (netplayStatusEl) netplayStatusEl.textContent = 'Dang cho host... ' + (err || '');
              setHostStatus('chua co host, dang cho...');
              setTimeout(tryJoin, 2000);
              return;
            }
            np.owner = false;
            np.players = users || np.players;
            np.roomJoined(false, netplayRoomCode, '', sid);
            setHostStatus('da ket noi voi host');
            finishBind();
          });
        };
        tryJoin();
      }
    };

    if (np.socket && np.socket.connected) start();
    else np.startSocketIO(start);
  }

  function readBlobBase64(blob, cb) {
    if (!blob) { cb(''); return; }
    var reader = new FileReader();
    reader.onload = function (e) { cb(String(e.target.result).split(',')[1] || ''); };
    reader.onerror = function () { cb(''); };
    reader.readAsDataURL(blob);
  }

  function uploadRomToRelay(file, biosFile, cb) {
    if (!netplayRelayUrl) { cb(); return; }
    readBlobBase64(file, function (base64) {
      if (!base64) { cb(); return; }
      readBlobBase64(biosFile, function (biosBase64) {
      fetch(netplayRelayUrl + '/api/rom/' + encodeURIComponent(netplayRoomCode), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Room-Password': netplayPassword },
        body: JSON.stringify({
          romBase64: base64,
          biosBase64: biosBase64,
          fileName: file.name,
          core: selectedConsoleCore || detectConsole(file),
          gameId: netplayGameId
        })
      }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function () { cb(); }).catch(function (err) {
        setNetplayStatus('Khong upload duoc ROM: ' + err.message);
        cb();
      });
      });
    });
  }

  function downloadRomFromRelay(cb) {
    if (!netplayRelayUrl) { cb(null); return; }
    fetch(netplayRelayUrl + '/api/rom/' + encodeURIComponent(netplayRoomCode) + '?password=' + encodeURIComponent(netplayPassword))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var binary = atob(data.romBase64 || '');
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        var file = new File([bytes], data.fileName || 'rom.bin', { type: 'application/octet-stream' });
        var biosFile = null;
        if (data.biosBase64) {
          var biosBinary = atob(data.biosBase64);
          var biosBytes = new Uint8Array(biosBinary.length);
          for (var b = 0; b < biosBinary.length; b++) biosBytes[b] = biosBinary.charCodeAt(b);
          biosFile = new File([biosBytes], 'romm-bios.bin', { type: 'application/octet-stream' });
        }
        cb(file, data.core || detectConsole(file), data.gameId || netplayGameId, biosFile);
      })
      .catch(function (err) {
        setNetplayStatus('Khong tai duoc ROM: ' + err.message);
        cb(null);
      });
  }

  var NETPLAY_AUTO_GAME_ID = 999999;

  function findOpenNetplayRoom(cb) {
    var url = netplayServerUrl + '/list?domain=' + encodeURIComponent(window.location.host) + '&game_id=' + encodeURIComponent(String(NETPLAY_AUTO_GAME_ID));
    fetch(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      var keys = Object.keys(data || {});
      var openKey = null;
      keys.forEach(function (k) {
        if (!openKey && data[k] && Number(data[k].current || 0) < Number(data[k].max || 2)) {
          openKey = k;
        }
      });
      cb(openKey);
    }).catch(function () {
      cb(null);
    });
  }

  function waitForHostRoom(cb, attempts) {
    attempts = attempts || 0;
    if (attempts > 60) {
      setNetplayStatus('Khong tim thay host. Hay thu lai.');
      return;
    }
    findOpenNetplayRoom(function (code) {
      if (code) cb(code);
      else {
        setNetplayStatus('Dang tim host tu dong... (' + (attempts + 1) + ')');
        setTimeout(function () { waitForHostRoom(cb, attempts + 1); }, 2000);
      }
    });
  }

  function createHostRoomAuto(file, core) {
    netplayRoomCode = 'KM-AUTO';
    netplayPassword = '';
    netplayMode = 'host';
    netplayGameId = NETPLAY_AUTO_GAME_ID;
    uploadRomToRelay(file, selectedBiosFile, function () {
      loadRom(file, core, selectedBiosFile);
    });
  }

  function joinGuestRoomAuto(roomCode, file, core) {
    netplayRoomCode = 'KM-AUTO';
    netplayPassword = '';
    netplayMode = 'guest';
    netplayGameId = NETPLAY_AUTO_GAME_ID;
    if (netplayRelayUrl) {
      downloadRomFromRelay(function (downloadedFile, downloadedCore, gameId, downloadedBios) {
        if (!downloadedFile) return;
        if (gameId) netplayGameId = gameId;
        var finalCore = downloadedCore || core || detectConsole(downloadedFile);
        if (!finalCore) {
          setNetplayStatus('Khong nhan dien duoc console cua ROM host.');
          return;
        }
        selectedBiosFile = downloadedBios;
        loadRom(downloadedFile, finalCore, downloadedBios);
      });
    } else {
      if (!file) {
        setNetplayStatus('Không có ROM relay. Hãy kết nối RomM và chọn cùng game ở cả hai thiết bị.');
        return;
      }
      if (!core) core = detectConsole(file);
      if (!core) {
        setNetplayStatus('Khong nhan dien duoc console.');
        return;
      }
      loadRom(file, core, selectedBiosFile);
    }
  }

  function playSingle() {
    var file = getSelectedRom();
    if (!file) {
      setNetplayStatus('Chọn game trong thư viện RomM trước.');
      return;
    }
    var core = getSelectedCore(file);
    if (!core) {
      setNetplayStatus('Khong nhan dien duoc console.');
      return;
    }
    netplayMode = 'single';
    hashRomFile(file, function (id) { netplayGameId = id; loadRom(file, core, selectedBiosFile); });
  }

  function autoConnectOnline() {
    var file = getSelectedRom();
    var core = file ? getSelectedCore(file) : null;

    if (file) {
      if (!core) core = detectConsole(file);
      if (!core) {
        setNetplayStatus('Khong nhan dien duoc console.');
        return;
      }
      setNetplayStatus('Dang tim phong tu dong...');
      findOpenNetplayRoom(function (roomCode) {
        if (roomCode) {
          joinGuestRoomAuto(roomCode, file, core);
        } else {
          createHostRoomAuto(file, core);
        }
      });
    } else {
      netplayMode = 'guest';
      netplayGameId = NETPLAY_AUTO_GAME_ID;
      setNetplayStatus('Dang tim host tu dong...');
      setHostStatus('dang tim host...');
      waitForHostRoom(function (roomCode) {
        joinGuestRoomAuto(roomCode, null, null);
      });
    }
  }

  // Init
  function init() {
    var app = document.getElementById('app');
    app.innerHTML = '';

    if (KM.Audio && typeof KM.Audio.create === 'function') {
      audio = KM.Audio.create({ enabled: settings.sfx });
    }

    var romPicker = el('div', { id: 'rom-picker', class: 'screen rom-picker launcher-screen active' }, [
      el('header', { class: 'launcher-header' }, [
        el('div', { class: 'launcher-brand' }, [
          el('span', { class: 'launcher-mark', text: 'KM' }),
          el('div', {}, [
            el('h1', { text: 'Kid Math Retro' }),
            el('p', { text: 'Thư viện game RomM' })
          ])
        ]),
        el('span', { class: 'launcher-tagline', text: 'Chơi game · học toán' })
      ]),
      el('section', { id: 'romm-login-panel', class: 'romm-login-panel' }, [
        el('div', { class: 'romm-login-copy' }, [
          el('p', { class: 'launcher-eyebrow', text: 'THƯ VIỆN RIÊNG CỦA BẠN' }),
          el('h2', { text: 'Kết nối RomM để bắt đầu' }),
          el('p', { text: 'Đăng nhập vào máy chủ RomM của bạn để duyệt game và chơi ngay trong Kid Math. Mật khẩu không được lưu; token chỉ tồn tại trong phiên trình duyệt này.' })
        ]),
        el('form', { id: 'romm-connect-form', class: 'romm-connect-form' }, [
          el('label', { for: 'romm-url', text: 'Địa chỉ RomM' }),
          el('input', { id: 'romm-url', type: 'url', required: 'required', placeholder: 'https://romm.example.com', autocomplete: 'url' }),
          el('label', { for: 'romm-username', text: 'Tên đăng nhập' }),
          el('input', { id: 'romm-username', type: 'text', required: 'required', autocomplete: 'username' }),
          el('label', { for: 'romm-password', text: 'Mật khẩu RomM' }),
          el('input', { id: 'romm-password', type: 'password', required: 'required', autocomplete: 'current-password' }),
          el('button', { class: 'btn btn-primary', type: 'submit', text: 'Đăng nhập RomM' })
        ]),
        el('p', { id: 'romm-connection-status', class: 'romm-status', role: 'status', 'aria-live': 'polite' }),
        el('p', { class: 'romm-legal-note', text: 'Chỉ tải lên ROM/BIOS mà bạn có quyền sử dụng. RomM lưu file trên ổ đĩa máy chủ của bạn.' })
      ]),
      el('section', { id: 'romm-library-panel', class: 'romm-library-panel', style: { display: 'none' } }, [
        el('div', { class: 'romm-library-toolbar' }, [
          el('div', { class: 'romm-library-title' }, [
            el('p', { class: 'launcher-eyebrow', text: 'THƯ VIỆN CỦA BẠN' }),
            el('h2', { text: 'Chọn game để chơi' })
          ]),
          el('div', { class: 'romm-library-actions' }, [
            el('input', { id: 'romm-search', type: 'search', placeholder: 'Tìm game…', 'aria-label': 'Tìm game' }),
            el('select', { id: 'romm-filter', 'aria-label': 'Lọc theo hệ máy' }, [
              el('option', { value: 'all', text: 'Tất cả hệ máy' }),
              el('option', { value: 'ps1', text: 'PlayStation / PS1' }),
              el('option', { value: 'ps2', text: 'PlayStation 2' }),
              el('option', { value: 'other', text: 'Hệ máy khác' })
            ]),
            el('button', { id: 'romm-refresh', class: 'btn btn-ghost', type: 'button', text: 'Làm mới' }),
            el('a', { id: 'romm-open-server', class: 'btn btn-ghost', href: '#', target: '_blank', rel: 'noopener noreferrer', text: 'Quản lý ROM/BIOS' }),
            el('button', { id: 'romm-logout', class: 'btn btn-ghost', type: 'button', text: 'Đăng xuất' })
          ])
        ]),
        el('p', { id: 'romm-library-status', class: 'romm-status', role: 'status', 'aria-live': 'polite' }),
        el('div', { id: 'romm-game-grid', class: 'romm-game-grid' })
      ]),
      el('div', { class: 'netplay-panel launcher-netplay-panel' }, [
        el('div', {}, [
          el('h3', { text: 'Chơi online 2 người' }),
          el('p', { text: 'Chọn “Chơi online” trên một game để làm host, hoặc tham gia phòng đang mở.' })
        ]),
        el('div', { class: 'netplay-row' }, [
          el('button', { id: 'romm-online-join', class: 'btn btn-primary', type: 'button', text: 'Tham gia tự động' }),
          el('button', { class: 'btn btn-ghost', type: 'button', text: 'Kiểm tra server', on: { click: testNetplayServer } })
        ]),
        el('p', { id: 'netplay-status', class: 'netplay-status', text: '' }),
        el('p', { id: 'netplay-host-status', class: 'netplay-status', text: 'Host: chưa kết nối' }),
        el('p', { class: 'netplay-status', text: 'Netplay: ' + netplayServerUrl })
      ])
    ]);
    netplayStatusEl = romPicker.querySelector('#netplay-status');
    netplayHostStatusEl = romPicker.querySelector('#netplay-host-status');
    rommConnectionStatusEl = romPicker.querySelector('#romm-connection-status');
    rommLibraryStatusEl = romPicker.querySelector('#romm-library-status');
    app.appendChild(romPicker);

    var gameScreen = el('div', { id: 'game-screen', class: 'screen game-screen', style: { display: 'none' } }, [
      el('div', { id: 'top-bar', class: 'top-bar' }, [
        el('span', { id: 'timer', class: 'timer', text: '5:00' }),
        el('span', { id: 'level', class: 'level', text: 'Level 1' })
      ]),
      el('div', { id: 'loading-overlay', class: 'loading-overlay', style: { display: 'none' } }, [
        el('p', { id: 'loading-text', text: 'Dang tai ROM va core...' })
      ]),
      el('div', { id: 'emulator-container', class: 'emulator-container' })
    ]);
    app.appendChild(gameScreen);

    var questionModal = el('div', { id: 'question-modal', class: 'question-modal', style: { display: 'none' }, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'question-text' }, [
      el('div', { class: 'modal-card question-fullscreen-card' }, [
        el('header', { class: 'question-header' }, [
          el('span', { class: 'question-brand', text: 'Kid Math' }),
          el('span', { id: 'question-meta', class: 'question-meta' })
        ]),
        el('main', { class: 'question-content' }, [
          el('p', { id: 'question-text', class: 'question-text' }),
          el('p', { id: 'question-say', class: 'question-say', style: { display: 'none' } }),
          el('div', { id: 'question-equation', class: 'question-equation', style: { display: 'none' } }),
          el('div', { id: 'question-visual', class: 'question-visual' }),
          el('div', { id: 'question-choices', class: 'question-choices' }),
          el('p', { id: 'question-hint', class: 'question-hint', style: { display: 'none' } })
        ]),
        el('footer', { class: 'question-footer' }, [
          el('p', { class: 'question-control-hint', text: 'Chọn đáp án bằng nút A/B/X/Y, bàn phím 1–4 hoặc chạm màn hình' }),
          el('button', { class: 'btn btn-ghost question-repeat', type: 'button', text: '🔊 Nghe lại câu hỏi', on: { click: function () {
          if (activeQuestion && settings.speech && window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch (e) {}
            var utter = new SpeechSynthesisUtterance(activeQuestion.say);
            utter.lang = 'vi-VN';
            window.speechSynthesis.speak(utter);
          }
        } } })
        ])
      ])
    ]);
    app.appendChild(questionModal);

    setupRomMControls();
    setupKeyboard();
    setupGamepadAnswers();
  }

  return { init: init, showQuestion: showQuestion };
})();

document.addEventListener('DOMContentLoaded', function () {
  KM.App.init();
});
