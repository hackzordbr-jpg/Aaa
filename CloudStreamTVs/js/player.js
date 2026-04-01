/**
 * CloudStream TV — Video Player Module
 * Handles video playback, controls, and subtitles
 * Optimized for Samsung Tizen AVPlay or HTML5 video
 */

const PlayerModule = {
    videoElement: null,
    isPlaying: false,
    isSeeking: false,
    controlsTimeout: null,
    controlsVisible: true,
    currentItem: null,
    currentSource: null,
    focusedControl: 'play-pause',
    playerControls: ['rewind', 'play-pause', 'forward'],
    playerControlIndex: 1,

    /**
     * Initialize player
     */
    init() {
        this.videoElement = document.getElementById('video-player');
        this._bindEvents();
        console.log('[Player] Initialized');
    },

    /**
     * Bind video events
     */
    _bindEvents() {
        const video = this.videoElement;
        if (!video) return;

        video.addEventListener('timeupdate', () => this._onTimeUpdate());
        video.addEventListener('loadedmetadata', () => this._onLoaded());
        video.addEventListener('play', () => this._onPlay());
        video.addEventListener('pause', () => this._onPause());
        video.addEventListener('waiting', () => this._onBuffering(true));
        video.addEventListener('canplay', () => this._onBuffering(false));
        video.addEventListener('ended', () => this._onEnded());
        video.addEventListener('error', (e) => this._onError(e));
        video.addEventListener('progress', () => this._onProgress());
    },

    /**
     * Play a video source
     */
    play(stream, title, episodeInfo) {
        // Accept either a stream object {url, referer} or a plain URL string
        var url = (typeof stream === 'object') ? stream.url : stream;
        var referer = (typeof stream === 'object') ? (stream.referer || null) : null;
        episodeInfo = episodeInfo || '';

        var streamType = (typeof stream === 'object') ? (stream.streamType || 'direct') : 'direct';

        if (!url) {
            Utils.showToast('Nenhuma URL de vídeo disponível', 'error');
            return;
        }

        // Embed URL (iframe-based)?
        // NUNCA tratar URLs do nosso proxy como embed
        var isOurProxy = url.indexOf('/api/proxy/') !== -1;
        if (!isOurProxy && (streamType === 'embed' || url.indexOf('embed') !== -1 || url.indexOf('vidsrc') !== -1 || url.indexOf('2embed') !== -1)) {
            this._playEmbed(url, title, episodeInfo);
            return;
        }

        // Direct video playback (HLS / MP4)
        this._playDirect(url, title, episodeInfo, referer);
    },

    /**
     * Play direct video URL (m3u8, mp4, etc.)
     * @param {string} url - Stream URL
     * @param {string} title - Content title
     * @param {string} episodeInfo - Episode description (for series)
     * @param {string} [referer] - HTTP Referer required by CDN (e.g. https://streameeeeee.site)
     */
    _playDirect(url, title, episodeInfo, referer) {
        var overlay = document.getElementById('player-overlay');
        overlay.classList.remove('hidden', 'avplay-active');
        overlay.style.background = '#000';

        document.getElementById('player-title').textContent = title || '';
        document.getElementById('player-episode').textContent = episodeInfo || '';

        var self = this;

        // Detecta se é HLS (incluindo URLs não-convencionais do MegaEmbed)
        var isHLS = url.indexOf('.m3u8') !== -1 ||
            url.indexOf('hls-proxy.php') !== -1 ||
            url.indexOf('master.txt') !== -1 ||
            url.indexOf('/api/proxy/m3u8') !== -1 ||
            url.indexOf('/api/cached-stream/') !== -1;

        console.log('[Player] _playDirect | isHLS=' + isHLS + ' | URL:', url.substring(0, 120));
        console.log('[Player] _playDirect | Referer:', referer || '(none)');

        // Sempre tenta AVPlay primeiro se estiver no Tizen, pois ele é otimizado para HLS
        if (typeof webapis !== 'undefined' && webapis.avplay) {
            console.log('[Player] Using AVPlay (Tizen native) for URL:', url.substring(0, 80));
            this._tryAVPlay(url, referer, isHLS);
            return;
        }

        // ── Strategy 2: HLS.js for HLS on non-AVPlay environments ──
        if (isHLS && typeof Hls !== 'undefined' && Hls.isSupported()) {
            console.log('[Player] Using HLS.js for:', url.substring(0, 80));
            var video = this.videoElement;
            video.style.display = '';
            
            // 🔥 CRÍTICO: Destroi instância anterior se existir
            if (this.hlsInstance) {
                this.hlsInstance.destroy();
                this.hlsInstance = null;
            }
            
            this.hlsInstance = new Hls({
                xhrSetup: function (xhr, xhrUrl) {
                    if (referer) xhr.setRequestHeader('Referer', referer);
                }
            });
            this.hlsInstance.loadSource(url);
            this.hlsInstance.attachMedia(video);
            this.hlsInstance.on(Hls.Events.MANIFEST_PARSED, function () {
                video.play().catch(function (e) { console.error('[HLS.js] play:', e); });
            });
            var self = this;
            this.hlsInstance.on(Hls.Events.ERROR, function (event, data) {
                if (data.fatal) {
                    console.error('[HLS.js] Fatal error:', data);
                    if (self.hlsInstance) self.hlsInstance.destroy();
                    self.hlsInstance = null;
                    self._playHTML5(url);
                }
            });
            this._showControls();
            Navigation.setContext('player');
            return;
        }

        // ── Strategy 3: HTML5 video (MP4 or if HLS.js not available) ──
        this._playHTML5(url);
    },

    /**
     * Play with HTML5 <video> tag (MP4 or native HLS support)
     */
    _playHTML5(url) {
        console.log('[Player] HTML5 play:', url.substring(0, 80));

        // Esconde o modal de detalhes pra não interferir
        var modal = document.getElementById('detail-modal');
        if (modal && !modal.classList.contains('hidden')) {
            this._wasModalOpen = true;
            modal.classList.add('hidden');
        }

        // Set context BEFORE anything to prevent Enter from triggering playItem
        Navigation.setContext('player');

        var mainContent = document.getElementById('main-content');
        if (mainContent) mainContent.style.display = 'none';
        var topnav = document.getElementById('topnav');
        if (topnav) topnav.style.display = 'none';

        var video = this.videoElement;
        video.style.display = '';
        video.removeAttribute('src');
        video.load();
        
        // Check for saved watch position and resume
        var startPosition = 0;
        if (this.currentItem && this.currentItem.id) {
            var savedPosition = StorageManager.getWatchPosition(this.currentItem.id);
            if (savedPosition && savedPosition.position > 30 && savedPosition.position < (savedPosition.duration - 30)) {
                startPosition = savedPosition.position;
                // Show resume prompt
                Utils.showToast('▶ Retomando de ' + Utils.formatTime(startPosition), 'info', 3000);
            }
        }
        
        video.src = url;
        video.load();
        
        // Start playback, seeking to saved position if available
        video.play().catch(function (err) {
            console.error('[Player] HTML5 play error:', err);
            Utils.showToast('Erro ao carregar vídeo. Tente outra fonte.', 'error');
        });
        
        // Seek to saved position after metadata loads
        if (startPosition > 0) {
            video.addEventListener('loadedmetadata', function onLoaded() {
                video.currentTime = startPosition;
                video.removeEventListener('loadedmetadata', onLoaded);
            });
        }
        
        this._showControls();
        Navigation.setContext('player');
    },

    /**
     * Play embed URL in an iframe (VidSrc, SuperEmbed, etc.)
     * Uses an iframe that receives focus so the TV remote can interact with the inner player.
     */
    _playEmbed(url, title, episodeInfo) {
        var overlay = document.getElementById('player-overlay');
        overlay.classList.remove('hidden', 'avplay-active');
        overlay.style.background = '#000';

        // Hide native video elements
        this.videoElement.style.display = 'none';

        // Hide our custom player controls and overlays (SuperEmbed has its own UI)
        var controls = document.getElementById('player-controls');
        if (controls) controls.style.display = 'none';

        var titleEl = document.getElementById('player-title');
        if (titleEl) titleEl.style.display = 'none';

        var epEl = document.getElementById('player-episode');
        if (epEl) epEl.style.display = 'none';

        var topBar = document.getElementById('player-top-bar'); // if exists
        if (topBar) topBar.style.display = 'none';

        // Also ensure the player progress/UI is not in the way
        var progressContainer = document.querySelector('.player-progress-container');
        if (progressContainer) progressContainer.style.display = 'none';

        // Create or reuse fullscreen iframe
        var iframe = document.getElementById('embed-frame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'embed-frame';
            iframe.setAttribute('allowfullscreen', 'true');
            iframe.setAttribute('webkitallowfullscreen', 'true');
            iframe.setAttribute('mozallowfullscreen', 'true');
            iframe.setAttribute('allow', 'autoplay *; fullscreen *; encrypted-media *; picture-in-picture *');
            iframe.style.cssText = 'width:100%;height:100%;border:none;position:absolute;top:0;left:0;z-index:9999;background:#000;';
            overlay.appendChild(iframe);
        }

        iframe.src = url;
        iframe.style.display = 'block';

        // Brief instruction toast
        Utils.showToast('Tentando reprodução automática. Use "Voltar" para sair.', 'info');

        // Force focus on the iframe so Tizen handles inner clicks/remote keys
        setTimeout(function () {
            if (iframe) {
                iframe.focus();
                window.focus();
            }
        }, 1500);

        // Global keydown listener to catch the "Back/Return" key when iframe is focused
        this._embedKeyHandler = function (e) {
            var keyCode = e.keyCode || e.which;
            // Catch Return (10009) or Escape (27) or Backspace (8)
            if (keyCode === 10009 || keyCode === 27 || keyCode === 8) {
                e.preventDefault();
                e.stopPropagation();
                PlayerModule.stop();
            } else if (keyCode === 13) {
                // Try to dispatch an internal click in case the iframe catches keyboard events on the backend
                var centerX = window.innerWidth / 2;
                var centerY = window.innerHeight / 2;
                var clickEvent = new MouseEvent('click', { view: window, bubbles: true, cancelable: true, clientX: centerX, clientY: centerY });
                iframe.dispatchEvent(clickEvent);
            }
        };
        window.addEventListener('keydown', this._embedKeyHandler, true);
        Navigation.setContext('player');
    },

    /**
     * Play using Samsung AVPlay (primary Tizen player)
     * Uses CUSTOM_MESSAGE to set Referer/User-Agent headers for CDN-protected streams
     * @param {string} url - Stream URL
     * @param {string} [referer] - Referer header required by CDN
     * @param {boolean} [isHLS] - Whether the stream is HLS
     */
    _tryAVPlay(url, referer, isHLS) {
        console.log('[Player] AVPlay: URL=' + url.substring(0, 120));
        console.log('[Player] AVPlay: Referer=' + (referer || 'none'));
        var self = this;
        try {
            if (typeof webapis === 'undefined' || !webapis.avplay) {
                console.warn('[Player] AVPlay not available, using HTML5');
                this._playHTML5(url);
                return;
            }

            try { webapis.avplay.stop(); } catch (e) { }
            try { webapis.avplay.close(); } catch (e) { }

            var playUrl = url;
            if (isHLS && playUrl.indexOf('COMPONENT=HLS') === -1) {
                // TV sometimes fails if |COMPONENT=HLS is omitted even when it ends with .m3u8
                playUrl += '|COMPONENT=HLS';
            }

            // 🔥 TIZEN BUG FIX: Timeout para garantir que o close() destruiu todo o estado de decodificação
            // senão a TV dá "Player_error_invalid_operation" logo no primeiro play.
            setTimeout(function () {
                try {
                    console.log('[Player] AVPlay calling open with:', playUrl);
                    webapis.avplay.open(playUrl);
                    console.log('[Player] AVPlay opened URL successfully');

                    // Force transparency again just to be sure
                    var overlay = document.getElementById('player-overlay');
                    if (overlay) {
                        overlay.classList.add('avplay-active');
                        overlay.style.backgroundColor = 'transparent';
                        overlay.style.background = 'transparent';
                    }

                    webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
                    webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN');

                    // Set native Tizen event listeners for Buffering & Progress
                    var listener = {
                        onbufferingstart: function () {
                            console.log('[Player] AVPlay: buffering started');
                            self._onBuffering(true);
                        },
                        onbufferingprogress: function (percent) {
                            console.log('[Player] AVPlay: buffering ' + percent + '%');
                            self._onBuffering(true);
                        },
                        onbufferingcomplete: function () {
                            console.log('[Player] AVPlay: buffering complete');
                            self._onBuffering(false);
                        },
                        onstreamcompleted: function () {
                            console.log('[Player] AVPlay: stream completed');
                            self._onEnded();
                        },
                        oncurrentplaytime: function (currentTime) {
                            try {
                                var current = currentTime / 1000;
                                var duration = webapis.avplay.getDuration() / 1000;
                                var progress = (current / duration) * 100;
                                document.getElementById('player-current-time').textContent = Utils.formatTime(current);
                                document.getElementById('player-duration').textContent = Utils.formatTime(duration);
                                document.getElementById('player-progress-fill').style.width = progress + '%';
                                document.getElementById('player-progress-buffered').style.width = (progress + 5) + '%';
                            } catch (e) { }
                        },
                        onerror: function (errorType) {
                            console.error('[Player] AVPlay onerror:', errorType);
                            self._onBuffering(false);
                            Utils.showToast('Erro AVPlay: ' + errorType, 'error');
                        }
                    };
                    webapis.avplay.setListener(listener);

                    // ── Set streaming property for HLS content type ──
                    // URLs não-convencionais (hls-proxy.php, api/proxy/m3u8) precisam de COOKIE/STREAMING_TYPE
                    try {
                        // Força o AVPlay a tratar como HLS adaptative streaming
                        webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', 'BITRATES=5000000');
                        console.log('[Player] AVPlay ADAPTIVE_INFO set');
                    } catch (e) {
                        console.warn('[Player] ADAPTIVE_INFO error:', e);
                    }

                    // ── Set custom HTTP headers for CDN authentication ──
                    var customMsg = 'User-Agent:Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/538.1 Chrome/122\r\n';
                    if (referer) {
                        customMsg += 'Referer:' + referer + '\r\n';
                        customMsg += 'Origin:' + referer.replace(/\/$/, '') + '\r\n';
                    }
                    try {
                        webapis.avplay.setStreamingProperty('CUSTOM_MESSAGE', customMsg);
                        console.log('[Player] AVPlay CUSTOM_MESSAGE set:', customMsg);
                    } catch (e) {
                        console.warn('[Player] CUSTOM_MESSAGE error:', e);
                    }

                    // Make overlay AND ALL parent elements transparent so AVPlay renders through
                    var overlay = document.getElementById('player-overlay');
                    if (overlay) {
                        overlay.classList.add('avplay-active');
                        overlay.style.background = 'transparent';
                    }
                    // 🔥 TIZEN: webview precisa ser transparente pro vídeo hardware aparecer
                    document.body.classList.add('avplay-mode');
                    document.documentElement.classList.add('avplay-mode');
                    document.body.style.backgroundColor = 'transparent';
                    document.documentElement.style.backgroundColor = 'transparent';

                    // Esconde UI principal pra não sobrepor vídeo
                    var modal = document.getElementById('detail-modal');
                    if (modal && !modal.classList.contains('hidden')) {
                        self._wasModalOpen = true;
                        modal.classList.add('hidden');
                    }

                    var mainContent = document.getElementById('main-content');
                    if (mainContent) mainContent.style.display = 'none';
                    var topnav = document.getElementById('topnav');
                    if (topnav) topnav.style.display = 'none';

                    self.videoElement.style.display = 'none';

                    Navigation.setContext('player');
                    self._showControls();

                    console.log('[Player] AVPlay calling prepareAsync...');
                    webapis.avplay.prepareAsync(
                        function () {
                            console.log('[Player] AVPlay prepareAsync SUCCESS ✅');
                            // Recalibrate display rect on success (fixes black screen on some firmware)
                            try {
                                webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
                            } catch (e) { }

                            self._onBuffering(false);
                            webapis.avplay.play();
                            self.isPlaying = true;
                            console.log('[Player] AVPlay playing ✅');
                            self._showControls();
                        },
                        function (err) {
                            console.error('[Player] AVPlay prepareAsync FAILED ❌:', err);
                            try { webapis.avplay.close(); } catch (e) { }
                            // Restore overlay
                            if (overlay) {
                                overlay.classList.remove('avplay-active');
                                overlay.style.background = '#000';
                            }
                            // Restore UI
                            document.body.classList.remove('avplay-mode');
                            document.documentElement.classList.remove('avplay-mode');
                            document.body.style.backgroundColor = '';
                            document.documentElement.style.backgroundColor = '';
                            if (mainContent) mainContent.style.display = '';
                            if (topnav) topnav.style.display = '';

                            self.videoElement.style.display = '';
                            Utils.showToast('AVPlay falhou: ' + (err || 'unknown') + '. Tentando Fallback...', 'warning');
                            self._playFallback(url, referer);
                        }
                    );

                } catch (e) {
                    console.error('[Player] AVPlay exception during delayed init:', e);
                    try { webapis.avplay.close(); } catch (e2) { }
                    self._playFallback(url, referer);
                }
            }, 100); // end of setTimeout

        } catch (e) {
            console.error('[Player] AVPlay synchronous exception (Provável Simulador):', e);
            try { webapis.avplay.close(); } catch (e2) { }
            // Restore UI on exception
            document.body.classList.remove('avplay-mode');
            document.documentElement.classList.remove('avplay-mode');
            document.body.style.backgroundColor = '';
            document.documentElement.style.backgroundColor = '';

            var mainContent = document.getElementById('main-content');
            if (mainContent) mainContent.style.display = '';
            var topnav = document.getElementById('topnav');
            if (topnav) topnav.style.display = '';

            var overlay = document.getElementById('player-overlay');
            if (overlay) {
                overlay.classList.remove('avplay-active');
                overlay.style.background = '#000';
            }

            this._playFallback(url, referer);
        }
    },

    /**
     * Fallback para quando o AVPlay falha (ex: rodando no PC ou Simulador Tizen)
     */
    _playFallback(url, referer) {
        var isHLS = url.indexOf('.m3u8') !== -1 || url.indexOf('cached-stream') !== -1 || url.indexOf('proxy') !== -1;
        var self = this;

        if (isHLS && typeof Hls !== 'undefined' && Hls.isSupported()) {
            console.log('[Player] Fallback: Usando HLS.js');
            var video = this.videoElement;
            video.style.display = '';

            if (this.hlsInstance) {
                this.hlsInstance.destroy();
            }

            this.hlsInstance = new Hls({
                xhrSetup: function (xhr, xhrUrl) {
                    // Note: Browser/Simulator refuses setting 'Referer' header.
                    // Our backend proxy already handles the referer, so we don't need it here.
                }
            });
            this.hlsInstance.loadSource(url);
            this.hlsInstance.attachMedia(video);
            this.hlsInstance.on(Hls.Events.MANIFEST_PARSED, function () {
                video.play().catch(function (e) { console.error('[HLS.js] play erro:', e); });
                self.isPlaying = true;
                self._showControls();
            });
            this.hlsInstance.on(Hls.Events.ERROR, function (event, data) {
                if (data.fatal) {
                    console.error('[HLS.js] Erro fatal, caindo pro HTML5 nativo:', data);
                    self.hlsInstance.destroy();
                    self._playHTML5(url);
                }
            });
        } else {
            console.warn('[Player] Fallback: HLS.js indisponível ou não suportado. Usando HTML5 Nativo');
            this.videoElement.style.display = '';
            this._playHTML5(url);
        }
    },

    /**
     * Play using Tizen AVPlay (Samsung TV native player) - kept for reference
     */
    _playTizen(url) {
        var self = this;
        try {
            // Close any previously open stream
            try { webapis.avplay.stop(); } catch (e) { }
            try { webapis.avplay.close(); } catch (e) { }

            webapis.avplay.open(url);

            // Full-screen display method — critical for image to appear
            webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN');

            // Set display rect: x, y, width, height (full 1080p)
            webapis.avplay.setDisplayRect(0, 0, 1920, 1080);

            webapis.avplay.prepareAsync(
                function () {
                    webapis.avplay.play();
                    self.isPlaying = true;
                    self._showControls();
                    Navigation.setContext('player');
                },
                function (error) {
                    console.error('[Player] AVPlay prepareAsync error:', error);
                    // Fallback to HTML5
                    try { webapis.avplay.close(); } catch (e2) { }
                    self.videoElement.style.display = '';
                    self.videoElement.src = url;
                    self.videoElement.play().catch(function (e3) {
                        console.error('[Player] HTML5 fallback error:', e3);
                        Utils.showToast('Erro no player. Tente outra fonte.', 'error');
                    });
                    self._showControls();
                    Navigation.setContext('player');
                }
            );
        } catch (e) {
            console.error('[Player] Tizen play error:', e);
            // Fallback to HTML5 if AVPlay throws
            try { webapis.avplay.close(); } catch (e2) { }
            self.videoElement.style.display = '';
            self.videoElement.src = url;
            self.videoElement.play().catch(function () { });
            self._showControls();
            Navigation.setContext('player');
        }
    },

    /**
     * Toggle play/pause
     */
    togglePlayPause() {
        // Handle Tizen AVPlay
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay) {
                var state = webapis.avplay.getState();
                if (state === 'PLAYING') {
                    webapis.avplay.pause();
                    this._onPause();
                    return;
                } else if (state === 'PAUSED' || state === 'READY') {
                    webapis.avplay.play();
                    this._onPlay();
                    return;
                }
            }
        } catch (e) { }

        // Handle HTML5 Video
        if (!this.videoElement) return;
        if (this.videoElement.paused) {
            this.videoElement.play();
        } else {
            this.videoElement.pause();
        }
    },

    /**
     * Seek relative
     */
    seek(seconds) {
        var self = this;

        // Animação visual de seek na tela
        this._showSeekFeedback(seconds);

        // Handle Tizen AVPlay
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay) {
                var state = webapis.avplay.getState();
                console.log('[Player] Seek ' + seconds + 's | AVPlay state: ' + state);

                // jumpForward/jumpBackward só funcionam em PLAYING ou PAUSED
                if (state === 'PLAYING' || state === 'PAUSED') {
                    var ms = Math.abs(seconds * 1000);
                    var successCb = function() {
                        console.log('[Player] Seek success');
                        self._showControls();
                    };
                    var errorCb = function(e) {
                        console.warn('[Player] Seek error, tentando seekTo fallback:', e);
                        try {
                            var currentMs = webapis.avplay.getCurrentTime();
                            var targetMs = currentMs + (seconds * 1000);
                            if (targetMs < 0) targetMs = 0;
                            webapis.avplay.seekTo(targetMs, successCb, function(){});
                        } catch(e2) {
                            console.error('[Player] seekTo fallback also failed:', e2);
                        }
                    };

                    if (seconds > 0) {
                        webapis.avplay.jumpForward(ms, successCb, errorCb);
                    } else {
                        webapis.avplay.jumpBackward(ms, successCb, errorCb);
                    }
                    this._showControls();
                    return;
                } else {
                    console.warn('[Player] AVPlay não está em estado seekável: ' + state);
                }
            }
        } catch (e) {
            console.warn('[Player] AVPlay seek failed:', e);
        }

        // Handle HTML5 Video
        if (!this.videoElement || !this.videoElement.duration) return;
        var newTime = Math.max(0, Math.min(this.videoElement.currentTime + seconds, this.videoElement.duration));
        this.videoElement.currentTime = newTime;
        this._showControls();
    },

    /**
     * Seek visual feedback — cinematic ripple effect
     */
    _showSeekFeedback(seconds) {
        // Remove feedback anterior
        var old = document.querySelectorAll('.seek-feedback');
        old.forEach(function(el) { el.remove(); });

        var isForward = seconds > 0;
        var overlay = document.getElementById('player-overlay');
        if (!overlay) return;

        var fb = document.createElement('div');
        fb.className = 'seek-feedback ' + (isForward ? 'seek-right' : 'seek-left');
        fb.innerHTML = '<div class="seek-circle">' +
            '<svg viewBox="0 0 24 24" fill="currentColor">' +
            (isForward
                ? '<path d="M18 13c0 3.31-2.69 6-6 6s-6-2.69-6-6 2.69-6 6-6V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2z"/>'
                : '<path d="M11.99 5V1l-5 5 5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6h-2c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>'
            ) +
            '</svg></div>' +
            '<span class="seek-seconds">' + Math.abs(seconds) + ' segundos</span>';

        overlay.appendChild(fb);
        setTimeout(function() { fb.remove(); }, 900);
    },

    /**
     * Stop playback
     */
    stop() {
        // 🔥 CRÍTICO: Destroi HLS.js PRIMEIRO — para todas as requests ao backend
        if (this.hlsInstance) {
            console.log('[Player] Destruindo HLS.js — parando todas as requests de segmento');
            try {
                this.hlsInstance.destroy();
            } catch(e) {}
            this.hlsInstance = null;
        }

        if (this.videoElement) {
            this.videoElement.pause();
            this.videoElement.removeAttribute('src');
            this.videoElement.load();
            this.videoElement.style.display = '';
        }

        // Remove global embed key handler if exists
        if (this._embedKeyHandler) {
            window.removeEventListener('keydown', this._embedKeyHandler, true);
            this._embedKeyHandler = null;
        }

        // Remove embed iframe
        const iframe = document.getElementById('embed-frame');
        if (iframe) {
            iframe.src = '';
            iframe.style.display = 'none';
        }

        // Try stop Tizen AVPlay
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay) {
                webapis.avplay.stop();
                webapis.avplay.close();
            }
        } catch (e) { }

        // Remove avplay-active class and restore background
        const overlay = document.getElementById('player-overlay');
        if (overlay) overlay.classList.remove('avplay-active');

        // 🔥 Restaura body pro estado normal
        document.body.classList.remove('avplay-mode');
        document.body.style.backgroundColor = '';
        document.documentElement.classList.remove('avplay-mode');
        document.documentElement.style.backgroundColor = '';

        var mainContent = document.getElementById('main-content');
        if (mainContent) mainContent.style.display = '';
        var topnav = document.getElementById('topnav');
        if (topnav) topnav.style.display = '';

        // 🔥 SÓ restaura o modal se ele estava aberto ANTES do player iniciar
        // (evita o bug do "modal zumbi" que aparece quando a TV volta do standby)
        if (this._wasModalOpen) {
            var modal = document.getElementById('detail-modal');
            if (modal) {
                modal.classList.remove('hidden');
                modal.style.display = '';
                setTimeout(function () {
                    var btn = modal.querySelector('#detail-play-btn, .episode-card, .focusable');
                    if (btn && Navigation) Navigation._focusElement(btn);
                }, 100);
            }
            this._wasModalOpen = false;
        }

        // Restore controls visibility and remove embed elements
        var controls = document.getElementById('player-controls');
        if (controls) {
            controls.style.display = '';
            controls.classList.remove('hidden-controls');
        }
        var titleEl = document.getElementById('player-title');
        if (titleEl) titleEl.style.display = '';

        var epEl = document.getElementById('player-episode');
        if (epEl) epEl.style.display = '';

        var progressContainer = document.querySelector('.player-progress-container');
        if (progressContainer) progressContainer.style.display = '';

        var playBtn = document.getElementById('embed-play-btn');
        if (playBtn && playBtn.parentNode) playBtn.parentNode.removeChild(playBtn);

        var exitBtn = document.getElementById('embed-exit-btn');
        if (exitBtn && exitBtn.parentNode) exitBtn.parentNode.removeChild(exitBtn);

        // Hide overlay and reset inline styles
        var overlay2 = document.getElementById('player-overlay');
        if (overlay2) {
            overlay2.classList.add('hidden');
            overlay2.style.background = '';
        }

        this.isPlaying = false;
    },

    /**
     * Show/hide controls
     */
    _showControls() {
        const controls = document.getElementById('player-controls');
        controls.classList.remove('hidden-controls');
        this.controlsVisible = true;

        // Se o foco atual não estiver nos controles limpa ele e foca o play/pause pra pessoa conseguir navegar
        if (Navigation && (!Navigation.currentFocus || !Navigation.currentFocus.closest('#player-controls'))) {
            var playBtn = document.getElementById('player-play-pause-btn');
            if (playBtn) Navigation._focusElement(playBtn);
        }

        clearTimeout(this.controlsTimeout);
        this.controlsTimeout = setTimeout(() => {
            if (this.isPlaying) {
                controls.classList.add('hidden-controls');
                this.controlsVisible = false;
            }
        }, 5000);
    },

    /**
     * Handle navigation in player context
     */
    handleNavigation(direction) {
        // Se controles JÁ ESTÃO visíveis e o foco pertence ao player-controls, deixa a Navigation espacial mover!
        if (this.controlsVisible && Navigation && Navigation.currentFocus) {
            if (Navigation.currentFocus.closest('#player-controls')) {
                this._showControls(); // renova o timeout
                return false; // Deixa Navigation._navigate() fazer a mágica espacial pelos botões
            }
        }

        // Se controles estão OCULTOS → mostra eles e foca no Play/Pause pra começar
        this._showControls();
        var playPauseBtn = document.getElementById('player-play-pause-btn');
        if (playPauseBtn && Navigation) {
            Navigation._focusElement(playPauseBtn);
        }
        return true; // Evento consumido, não faz mais nada
    },

    handleSelect() {
        // Se controles estão visíveis e temos um botão focado DENTRO dos controles → deixa .click() funcionar
        if (this.controlsVisible && Navigation && Navigation.currentFocus) {
            if (Navigation.currentFocus.closest('#player-controls')) {
                this._showControls(); // renova o timeout
                return false; // Permite que Navigation execute o .click() natural no botão focado!
            }
        }

        // Se controles estão ocultos → mostra eles E dá play/pause ao mesmo tempo
        this._showControls();
        this.togglePlayPause();
        return true;
    },

    // ===== Video Events =====
    _onTimeUpdate() {
        const video = this.videoElement;
        if (!video || !video.duration) return;

        const current = video.currentTime;
        const duration = video.duration;
        const progress = (current / duration) * 100;

        document.getElementById('player-current-time').textContent = Utils.formatTime(current);
        document.getElementById('player-duration').textContent = Utils.formatTime(duration);
        document.getElementById('player-progress-fill').style.width = `${progress}%`;

        // Save position periodically using new StorageManager API
        if (this.currentItem && Math.floor(current) % 10 === 0) {
            StorageManager.updateProgress(this.currentItem.id, current, duration);
            StorageManager.addToHistory(this.currentItem, current, duration);
        }
    },

    _onProgress() {
        const video = this.videoElement;
        if (!video || !video.buffered.length) return;

        const buffered = video.buffered.end(video.buffered.length - 1);
        const duration = video.duration;
        const bufferPercent = (buffered / duration) * 100;
        document.getElementById('player-progress-buffered').style.width = `${bufferPercent}%`;
    },

    _onLoaded() {
        document.getElementById('player-duration').textContent = Utils.formatTime(this.videoElement.duration);
        this._onBuffering(false);
    },

    _onPlay() {
        this.isPlaying = true;
        document.getElementById('play-icon').classList.add('hidden');
        document.getElementById('pause-icon').classList.remove('hidden');
        this._showControls();
    },

    _onPause() {
        this.isPlaying = false;
        document.getElementById('play-icon').classList.remove('hidden');
        document.getElementById('pause-icon').classList.add('hidden');
    },

    _onBuffering(isBuffering) {
        const loading = document.getElementById('player-loading');
        if (isBuffering) {
            loading.classList.remove('hidden');
        } else {
            loading.classList.add('hidden');
        }
    },

    _onEnded() {
        this.isPlaying = false;
        // Auto-play próximo episódio
        if (App._currentEpisode && UI.detailData && UI.detailData.seasons) {
            Utils.showToast('⏭ Próximo episódio começando...', 'info');
            setTimeout(function() {
                App.playNextEpisode();
            }, 2000);
        } else {
            Utils.showToast('Reprodução finalizada', 'info');
        }
    },

    _onError(e) {
        console.error('[Player] Video error:', e);
        this._onBuffering(false);
        Utils.showToast('Erro ao carregar vídeo', 'error');
    }
};
