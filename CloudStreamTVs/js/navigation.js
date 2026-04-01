/**
 * CloudStream TV — TV Remote Navigation System
 * Handles Samsung Tizen remote control input and spatial navigation
 * Supports D-pad, Enter, Back, Play/Pause, and color buttons
 */

const Navigation = {
    // Samsung Tizen key codes
    KEY_CODES: {
        LEFT: 37,
        UP: 38,
        RIGHT: 39,
        DOWN: 40,
        ENTER: 13,
        BACK: 10009,
        EXIT: 10182,
        PLAY: 415,
        PAUSE: 19,
        STOP: 413,
        FF: 417,
        REW: 412,
        PLAY_PAUSE: 10252,
        // Standard keyboard fallbacks (for browser testing)
        ESCAPE: 27,
        SPACE: 32,
        BACKSPACE: 8,
    },

    currentFocus: null,
    focusableElements: [],
    navigationStack: [],
    currentContext: 'navbar', // 'navbar', 'content', 'modal', 'player', 'keyboard'
    isInitialized: false,

    /**
     * Initialize navigation system
     */
    init() {
        if (this.isInitialized) return;
        this.isInitialized = true;

        // Register Tizen remote keys
        this._registerTizenKeys();

        // Listen for key events
        document.addEventListener('keydown', (e) => this._handleKeyDown(e));

        console.log('[Navigation] Initialized');
    },

    /**
     * Register Samsung Tizen remote control keys
     */
    _registerTizenKeys() {
        try {
            if (typeof tizen !== 'undefined' && tizen.tvinputdevice) {
                const keys = [
                    'MediaPlay', 'MediaPause', 'MediaStop',
                    'MediaFastForward', 'MediaRewind', 'MediaPlayPause',
                    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'
                ];
                keys.forEach(key => {
                    try { tizen.tvinputdevice.registerKey(key); } catch (e) { }
                });
                console.log('[Navigation] Tizen keys registered');
            }
        } catch (e) {
            console.log('[Navigation] Not running on Tizen, using keyboard fallbacks');
        }
    },

    /**
     * Handle key down events
     */
    _handleKeyDown(e) {
        const keyCode = e.keyCode;

        // CRITICAL FIX: If we are in embed player, let the iframe handle everything EXCEPT back keys natively.
        // If we preventDefault() on ENTER, the iframe never receives the "click" event!
        var iframe = document.getElementById('embed-frame');
        if (this.currentContext === 'player' && iframe && iframe.style.display === 'block') {
            if (keyCode === this.KEY_CODES.BACK || keyCode === this.KEY_CODES.ESCAPE || keyCode === this.KEY_CODES.BACKSPACE) {
                e.preventDefault();
                this._goBack();
            }
            // Let all other keys (Enter, Up, Down, Left, Right) pass through to the iframe natively
            return;
        }

        // 🔥 ZOMBIE MODAL DETECTOR — Tizen WebKit pode perder classes CSS em re-renders
        // Se existe um modal visível e o contexto NÃO é 'modal' nem 'player', mata ele
        if (this.currentContext !== 'modal' && this.currentContext !== 'player') {
            var _zombieModal = document.getElementById('detail-modal');
            if (_zombieModal && _zombieModal.offsetParent !== null) {
                console.log('[Navigation] 🧟 Modal zumbi detectado! Contexto=' + this.currentContext + '. Matando...');
                _zombieModal.classList.add('hidden');
                _zombieModal.style.display = 'none';
            }
        }
        
        // 🔥 ZOMBIE PLAYER DETECTOR — Player overlay visível sem contexto player
        if (this.currentContext !== 'player') {
            var _zombiePlayer = document.getElementById('player-overlay');
            if (_zombiePlayer && !_zombiePlayer.classList.contains('hidden') && _zombiePlayer.offsetParent !== null) {
                console.log('[Navigation] 🧟 Player overlay zumbi detectado! Escondendo...');
                _zombiePlayer.classList.add('hidden');
                var _zombieVideo = document.getElementById('video-player');
                if (_zombieVideo && _zombieVideo.src) {
                    _zombieVideo.pause();
                    _zombieVideo.removeAttribute('src');
                    _zombieVideo.load();
                }
            }
        }

        // Prevent default browser behavior for navigation keys + BACK key
        if ([37, 38, 39, 40, 13, 32, 8, 10009].indexOf(keyCode) !== -1) {
            e.preventDefault();
        }

        switch (keyCode) {
            case this.KEY_CODES.LEFT:
                this._navigate('left');
                break;
            case this.KEY_CODES.RIGHT:
                this._navigate('right');
                break;
            case this.KEY_CODES.UP:
                this._navigate('up');
                break;
            case this.KEY_CODES.DOWN:
                this._navigate('down');
                break;
            case this.KEY_CODES.ENTER:
                this._select();
                break;
            case this.KEY_CODES.BACK:
            case this.KEY_CODES.ESCAPE:
            case this.KEY_CODES.BACKSPACE:
                this._goBack();
                break;
            case this.KEY_CODES.PLAY:
            case this.KEY_CODES.PLAY_PAUSE:
            case this.KEY_CODES.SPACE:
                this._playPause();
                break;
            case this.KEY_CODES.PAUSE:
                this._playPause();
                break;
            case this.KEY_CODES.FF:
                this._seekForward();
                break;
            case this.KEY_CODES.REW:
                this._seekBackward();
                break;
        }
    },

    /**
     * Navigate in a direction
     */
    _navigate(direction) {
        if (this.currentContext === 'player') {
            if (PlayerModule.handleNavigation(direction)) return;
            // Se retornar false, segue com a navegação espacial comum nos controles
        }

        if (this.currentContext === 'keyboard') {
            VirtualKeyboard.handleNavigation(direction);
            return;
        }
        
        // 🎬 Hero carousel: left/right muda o slide quando em botões do hero
        if (this.currentContext === 'content' && this.currentFocus) {
            var heroRow = this.currentFocus.getAttribute('data-nav-row');
            if (heroRow === 'hero' && UI.heroItems && UI.heroItems.length > 1) {
                if (direction === 'left') {
                    UI.prevHeroSlide();
                    return;
                }
                if (direction === 'right') {
                    UI.nextHeroSlide();
                    return;
                }
            }
        }

        const focusables = this._getFocusableElements();
        if (focusables.length === 0) return;

        // 🔥 Se o foco atual não existe, saiu do DOM, ou está ESCONDIDO (modal oculto), recomeça
        if (!this.currentFocus || !document.body.contains(this.currentFocus) || this.currentFocus.offsetParent === null) {
            // Acha o primeiro elemento realmente visível
            for (var i = 0; i < focusables.length; i++) {
                if (focusables[i].offsetParent !== null) {
                    this._focusElement(focusables[i]);
                    return;
                }
            }
            this._focusElement(focusables[0]);
            return;
        }

        const currentRect = this.currentFocus.getBoundingClientRect();
        let best = null;
        let bestScore = Infinity;

        // If in navbar and pressing down, move to content
        if (this.currentContext === 'navbar' && direction === 'down') {
            this.currentContext = 'content';
            const contentFocusables = this._getFocusableElements();
            if (contentFocusables.length > 0) {
                this._focusElement(contentFocusables[0]);
            }
            return;
        }

        for (const el of focusables) {
            if (el === this.currentFocus) continue;

            const elRect = el.getBoundingClientRect();
            const dx = elRect.left + elRect.width / 2 - (currentRect.left + currentRect.width / 2);
            const dy = elRect.top + elRect.height / 2 - (currentRect.top + currentRect.height / 2);

            let isValid = false;
            let score = 0;

            switch (direction) {
                case 'left':
                    isValid = dx < -10;
                    score = Math.abs(dx) + Math.abs(dy) * 50;
                    break;
                case 'right':
                    isValid = dx > 10;
                    score = Math.abs(dx) + Math.abs(dy) * 50;
                    break;
                case 'up':
                    isValid = dy < -10;
                    score = Math.abs(dx) + Math.abs(dy) * 50;
                    break;
                case 'down':
                    isValid = dy > 10;
                    score = Math.abs(dx) + Math.abs(dy) * 50;
                    break;
            }

            if (isValid && score < bestScore) {
                bestScore = score;
                best = el;
            }
        }

        if (best) {
            this._focusElement(best);
        } else if (this.currentContext === 'content' && direction === 'up') {
            // No element found above — go to navbar
            this.currentContext = 'navbar';
            var navItems = Utils.$$('.nav-item');
            var activeItem = navItems.find(function(item) { return item.classList.contains('active'); }) || navItems[0];
            if (activeItem) this._focusElement(activeItem);
        }
    },

    /**
     * Get all focusable elements in current context
     */
    _getFocusableElements() {
        let container;
        switch (this.currentContext) {
            case 'navbar':
                container = document.getElementById('topnav');
                if (!container) return [];
                return Utils.$$('.nav-item', container);
            case 'modal':
                container = document.getElementById('detail-modal');
                return Utils.$$('.focusable:not(.hidden), .episode-card, .source-item', container);
            case 'player':
                container = document.getElementById('player-controls');
                if (!container) return [];
                // Retorna somente botões visíveis e NÃO desabilitados
                return Utils.$$('.focusable:not(.disabled)', container).filter(function(el) {
                    return el.offsetParent !== null;
                });
            case 'content':
            default:
                const activePage = Utils.$('.page.active');
                if (!activePage) return [];
                return Utils.$$('.focusable, .content-card, .category-tag, .genre-tab, .settings-item.focusable, .provider-card', activePage);
        }
    },

    /**
     * Focus an element
     */
    _focusElement(el) {
        if (this.currentFocus) {
            this.currentFocus.classList.remove('focused');
        }
        this.currentFocus = el;
        el.classList.add('focused');

        // Scroll element into view
        this._scrollIntoView(el);

        // Fire custom event
        el.dispatchEvent(new CustomEvent('tvfocus', { bubbles: true }));
    },

    /**
     * Remove focus from current element
     */
    _blurCurrent() {
        if (this.currentFocus) {
            this.currentFocus.classList.remove('focused');
            this.currentFocus = null;
        }
    },

    /**
     * Scroll element into view smoothly
     */
    _scrollIntoView(el) {
        // Determine the correct scroll container
        let scrollContainer;
        if (this.currentContext === 'modal') {
            scrollContainer = document.querySelector('.modal-content');
        } else {
            scrollContainer = document.getElementById('main-content');
        }

        if (!scrollContainer) return;

        const rect = el.getBoundingClientRect();
        const containerRect = scrollContainer.getBoundingClientRect();

        // Horizontal scroll for row items
        const row = el.closest('.row-scroll');
        if (row) {
            const rowRect = row.getBoundingClientRect();
            if (rect.right > rowRect.right - 48) {
                row.scrollLeft += rect.right - rowRect.right + 200;
            } else if (rect.left < rowRect.left + 48) {
                row.scrollLeft -= rowRect.left - rect.left + 200;
            }
        }

        // Vertical scroll
        if (rect.bottom > containerRect.bottom - 50) {
            scrollContainer.scrollTop += rect.bottom - containerRect.bottom + 100;
        } else if (rect.top < containerRect.top + 50) {
            scrollContainer.scrollTop -= containerRect.top - rect.top + 100;
        }
    },

    /**
     * Select / confirm current focused element
     */
    _select() {
        if (this.currentContext === 'keyboard') {
            VirtualKeyboard.handleSelect();
            return;
        }

        if (this.currentContext === 'player') {
            if (PlayerModule.handleSelect()) return;
        }

        // 🔥 Se o foco ficou preso num elemento invisível, força re-foco
        if (this.currentFocus && this.currentFocus.offsetParent === null) {
            this.focusFirst();
            return;
        }

        if (this.currentFocus) {
            // Check for nav items
            if (this.currentFocus.classList.contains('nav-item')) {
                const page = this.currentFocus.dataset.page;
                if (page) UI.switchPage(page);
                return;
            }

            // Check for content cards
            if (this.currentFocus.classList.contains('content-card')) {
                const itemData = this.currentFocus.dataset.item;
                if (itemData) {
                    try {
                        UI.showDetail(JSON.parse(itemData));
                    } catch (e) {
                        console.error('Failed to parse card data:', e);
                    }
                }
                return;
            }

            // Check for episode cards
            if (this.currentFocus.classList.contains('episode-card')) {
                const episodeData = this.currentFocus.dataset.episode;
                if (episodeData) {
                    try {
                        const episode = JSON.parse(episodeData);
                        App.playEpisode(episode);
                    } catch (e) {
                        console.error('Failed to parse episode data:', e);
                    }
                }
                return;
            }

            // Check for source items
            if (this.currentFocus.classList.contains('source-item')) {
                const sourceData = this.currentFocus.dataset.source;
                if (sourceData) {
                    try {
                        const source = JSON.parse(sourceData);
                        PlayerModule.play(source.url, source.title);
                    } catch (e) { }
                }
                return;
            }

            // Click the element
            this.currentFocus.click();
        }
    },

    /**
     * Go back / close modal / exit player
     */
    _goBack() {
        if (this.currentContext === 'keyboard') {
            this.currentContext = 'navbar';
            var navItems = Utils.$$('.nav-item');
            var activeItem = navItems.find(function(item) { return item.classList.contains('active'); }) || navItems[0];
            if (activeItem) this._focusElement(activeItem);
            return;
        }

        if (this.currentContext === 'player') {
            // Guarda o que estava na stack ANTES de parar
            var previousContext = this.navigationStack.pop() || 'content';
            
            PlayerModule.stop();
            
            // Limpa foco do player
            this._blurCurrent();
            this.currentFocus = null;
            
            // Se o player foi aberto a partir do modal, volta pro modal
            // Se não (ex: hero play), volta pro content
            if (previousContext === 'modal') {
                // Garante que o modal está visível
                var modal = document.getElementById('detail-modal');
                if (modal) { modal.classList.remove('hidden'); modal.style.display = ''; }
                this.currentContext = 'modal';
            } else {
                // Garante que o modal NÃO está visível
                var modal = document.getElementById('detail-modal');
                if (modal) modal.classList.add('hidden');
                this.currentContext = previousContext;
            }
            
            var self = this;
            setTimeout(function() {
                console.log('[Navigation] Voltou do player. Context=' + self.currentContext);
                self.focusFirst();
            }, 200);
            return;
        }

        if (this.currentContext === 'modal') {
            // Limpa o foco ANTES de esconder o modal
            this._blurCurrent();
            this.currentFocus = null;
            UI.hideDetail();
            // UI.hideDetail() chama restoreContext() que faz pop na stack
            var self = this;
            setTimeout(function() {
                console.log('[Navigation] Voltou do modal. Context=' + self.currentContext);
                self.focusFirst();
            }, 200);
            return;
        }

        // If in content on browse page, go back to home
        if (this.currentContext === 'content') {
            var browsePage = document.getElementById('page-browse');
            if (browsePage && browsePage.classList.contains('active')) {
                UI.switchPage('home');
                return;
            }
            
            var searchPage = document.getElementById('page-search');
            if (searchPage && searchPage.classList.contains('active')) {
                this.currentContext = 'keyboard';
                VirtualKeyboard._focusKey(VirtualKeyboard.currentKeyIndex || 0);
                return;
            }
            
            this.currentContext = 'navbar';
            const activeNav = Utils.$('.nav-item.active');
            if (activeNav) this._focusElement(activeNav);
            return;
        }

        // If in navbar, show exit confirmation (never exit immediately)
        if (this.currentContext === 'navbar') {
            this._showExitConfirm();
        }
    },

    /**
     * Show exit confirmation dialog before closing the app
     */
    _showExitConfirm() {
        // Avoid double dialogs
        if (document.getElementById('exit-confirm-overlay')) return;
        
        var overlay = document.createElement('div');
        overlay.id = 'exit-confirm-overlay';
        overlay.className = 'exit-overlay';
        
        overlay.innerHTML = 
            '<div class="exit-dialog">' +
                '<div class="exit-icon">' +
                    '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
                        '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>' +
                        '<polyline points="16 17 21 12 16 7"/>' +
                        '<line x1="21" y1="12" x2="9" y2="12"/>' +
                    '</svg>' +
                '</div>' +
                '<p class="exit-title">Sair do CloudStream?</p>' +
                '<p class="exit-subtitle">Tem certeza que deseja sair do aplicativo?</p>' +
                '<div class="exit-buttons">' +
                    '<button id="exit-no" class="exit-btn exit-btn-cancel focusable focused">Cancelar</button>' +
                    '<button id="exit-yes" class="exit-btn exit-btn-confirm focusable">Sair</button>' +
                '</div>' +
            '</div>';
        
        document.body.appendChild(overlay);
        
        // Focus management
        var focusedBtn = 'no';
        var noBtn = document.getElementById('exit-no');
        var yesBtn = document.getElementById('exit-yes');
        
        function updateFocus(target) {
            noBtn.classList.remove('focused');
            yesBtn.classList.remove('focused');
            if (target === 'no') {
                noBtn.classList.add('focused');
                focusedBtn = 'no';
            } else {
                yesBtn.classList.add('focused');
                focusedBtn = 'yes';
            }
        }
        
        function closeDialog() {
            var el = document.getElementById('exit-confirm-overlay');
            if (el) el.parentNode.removeChild(el);
            document.removeEventListener('keydown', keyHandler);
        }
        
        function exitApp() {
            try {
                if (typeof tizen !== 'undefined') {
                    tizen.application.getCurrentApplication().exit();
                } else {
                    window.close();
                }
            } catch (e) { window.close(); }
        }
        
        yesBtn.onclick = exitApp;
        noBtn.onclick = closeDialog;
        
        function keyHandler(ev) {
            var key = ev.keyCode;
            ev.preventDefault();
            ev.stopPropagation();
            
            // Left/Right — switch buttons
            if (key === 37 || key === 39) {
                updateFocus(focusedBtn === 'no' ? 'yes' : 'no');
            }
            // Enter/OK
            if (key === 13) {
                if (focusedBtn === 'yes') exitApp();
                else closeDialog();
            }
            // Back/Escape
            if (key === 10009 || key === 27 || key === 8) {
                closeDialog();
            }
        }
        
        document.addEventListener('keydown', keyHandler);
    },

    /**
     * Play/pause toggle
     */
    _playPause() {
        if (this.currentContext === 'player') {
            PlayerModule.togglePlayPause();
        }
    },

    /**
     * Seek forward
     */
    _seekForward() {
        if (this.currentContext === 'player') {
            PlayerModule.seek(10);
        }
    },

    /**
     * Seek backward
     */
    _seekBackward() {
        if (this.currentContext === 'player') {
            PlayerModule.seek(-10);
        }
    },

    /**
     * Set navigation context
     */
    setContext(context) {
        if (this.currentContext !== context) {
            if (this.currentContext) {
                if (!this.contextFocusMap) this.contextFocusMap = {};
                this.contextFocusMap[this.currentContext] = this.currentFocus;
            }
            this.navigationStack.push(this.currentContext);
        }
        this.currentContext = context;
        this._blurCurrent();
    },

    /**
     * Restore previous context
     */
    restoreContext() {
        this.currentContext = this.navigationStack.pop() || 'content';
    },

    /**
     * Focus first element in current context OR restore previous context focus
     */
    focusFirst() {
        if (this.contextFocusMap && this.contextFocusMap[this.currentContext] && document.body.contains(this.contextFocusMap[this.currentContext])) {
            this._focusElement(this.contextFocusMap[this.currentContext]);
            return;
        }

        const focusables = this._getFocusableElements();
        // Skip hidden skeletons
        for(const el of focusables) {
             if(el.offsetParent !== null) {
                  this._focusElement(el);
                  return;
             }
        }
        if (focusables.length > 0) {
            this._focusElement(focusables[0]);
        }
    },

    /**
     * Focus navbar (no-op for topnav, kept for compatibility)
     */
    _expandSidebar() {
        // No-op — topnav is always visible
    },

    /**
     * Unfocus navbar (no-op for topnav)
     */
    _collapseSidebar() {
        // No-op — topnav is always visible
    },
};

/**
 * Virtual Keyboard for Search
 */
const VirtualKeyboard = {
    isVisible: false,
    currentKeyIndex: 0,
    inputText: '',
    keys: [],
    onInput: null,
    onSubmit: null,

    LAYOUT: [
        'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P',
        'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '.',
        'Z', 'X', 'C', 'V', 'B', 'N', 'M', '1', '2', '3',
        'SPACE', 'DELETE', 'SEARCH'
    ],

    COLS_PER_ROW: [10, 10, 10, 3],

    init() {
        this._buildKeyboard();
    },

    _buildKeyboard() {
        var container = document.getElementById('search-keys');
        if (!container) return;
        container.innerHTML = '';
        this.keys = [];

        var self = this;
        this.LAYOUT.forEach(function(key, index) {
            var classes = 'search-key';
            if (key === 'SPACE') classes += ' key-space';
            else if (key === 'DELETE') classes += ' key-delete';
            else if (key === 'SEARCH') classes += ' key-search';

            var label = key;
            if (key === 'SPACE') label = 'Espaço';
            else if (key === 'DELETE') label = '⌫ Apagar';
            else if (key === 'SEARCH') label = 'Buscar';

            var keyEl = document.createElement('div');
            keyEl.className = classes;
            keyEl.textContent = label;
            keyEl.dataset.key = key;
            keyEl.dataset.index = index.toString();
            keyEl.onclick = function() {
                self.currentKeyIndex = index;
                self._focusKey(index);
                self.handleSelect();
            };
            container.appendChild(keyEl);
            self.keys.push(keyEl);
        });
    },

    show(callback, submitCallback) {
        this.onInput = callback;
        this.onSubmit = submitCallback;
        this.inputText = '';
        this.currentKeyIndex = 0;
        this.isVisible = true;
        
        var display = document.getElementById('search-display-text');
        if (display) display.textContent = '';
        
        Navigation.setContext('keyboard');
        this._focusKey(0);
    },

    hide() {
        this.isVisible = false;
    },

    _focusKey(index) {
        this.keys.forEach(function(k) { k.classList.remove('focused'); });
        if (this.keys[index]) {
            this.keys[index].classList.add('focused');
            this.currentKeyIndex = index;
        }
    },

    handleNavigation(direction) {
        var currentRow = this._getRowForIndex(this.currentKeyIndex);
        var currentColInRow = this._getColInRow(this.currentKeyIndex);

        switch (direction) {
            case 'left':
                if (currentColInRow > 0) {
                    this._focusKey(this.currentKeyIndex - 1);
                }
                break;
            case 'right':
                if (currentColInRow < this.COLS_PER_ROW[currentRow] - 1) {
                    this._focusKey(this.currentKeyIndex + 1);
                } else {
                    // Move to search results
                    var results = document.querySelectorAll('#search-results .content-card');
                    if (results.length > 0) {
                        Navigation.setContext('content');
                        Navigation._focusElement(results[0]);
                    }
                }
                break;
            case 'up':
                if (currentRow > 0) {
                    var prevRowStart = this._getRowStart(currentRow - 1);
                    var prevRowCols = this.COLS_PER_ROW[currentRow - 1];
                    var targetCol = Math.min(currentColInRow, prevRowCols - 1);
                    this._focusKey(prevRowStart + targetCol);
                } else {
                    // Go to navbar
                    Navigation.currentContext = 'navbar';
                    var navItems = Utils.$$('.nav-item');
                    var activeItem = navItems.find(function(item) { return item.classList.contains('active'); }) || navItems[0];
                    if (activeItem) Navigation._focusElement(activeItem);
                }
                break;
            case 'down':
                if (currentRow < this.COLS_PER_ROW.length - 1) {
                    var nextRowStart = this._getRowStart(currentRow + 1);
                    var nextRowCols = this.COLS_PER_ROW[currentRow + 1];
                    var targetCol2 = Math.min(currentColInRow, nextRowCols - 1);
                    this._focusKey(nextRowStart + targetCol2);
                }
                break;
        }
    },

    handleSelect() {
        var key = this.LAYOUT[this.currentKeyIndex];
        if (key === 'SPACE') {
            this.inputText += ' ';
        } else if (key === 'DELETE') {
            this.inputText = this.inputText.slice(0, -1);
        } else if (key === 'SEARCH') {
            if (this.onSubmit) this.onSubmit(this.inputText);
            return;
        } else {
            this.inputText += key.toLowerCase();
        }

        var display = document.getElementById('search-display-text');
        if (display) display.textContent = this.inputText;
        if (this.onInput) this.onInput(this.inputText);
    },

    _getRowForIndex(index) {
        var count = 0;
        for (var r = 0; r < this.COLS_PER_ROW.length; r++) {
            count += this.COLS_PER_ROW[r];
            if (index < count) return r;
        }
        return this.COLS_PER_ROW.length - 1;
    },

    _getColInRow(index) {
        var row = this._getRowForIndex(index);
        return index - this._getRowStart(row);
    },

    _getRowStart(row) {
        var start = 0;
        for (var r = 0; r < row; r++) {
            start += this.COLS_PER_ROW[r];
        }
        return start;
    }
};
